import { ConflictException, BadRequestException, Inject, Injectable } from "@nestjs/common";
import { chromium } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import type { IConfig } from "../config";
import { CONFIG } from "../core/tokens";
import { ModulesService } from "./modules.service";
import type { IModuleRow } from "./modules.service";

export interface IPageSnapshot {
  url: string;
  title: string;
  /** The page's accessibility tree as YAML: role "name" lines, the same names a test targets. */
  snapshot: string;
  truncated: boolean;
}

export interface ILiveSession {
  base: string;
  waitNetworkIdle: boolean;
  open: () => Promise<Page>;
}

interface ICredentials {
  email: string;
  password: string;
}

const NAVIGATION_TIMEOUT_MS = 45_000;
const SETTLE_TIMEOUT_MS = 10_000;
const MAX_SNAPSHOT_CHARS = 60_000;
/** A path on the module's own site: no scheme, no host. */
const SITE_PATH = /^\/(?!\/)[^\s]*$/;

@Injectable()
export class SnapshotService {
  private busy = false;

  constructor(
    private readonly modules: ModulesService,
    @Inject(CONFIG) private readonly config: IConfig,
  ) {}

  /** Signs in with the module's account (when it has one), opens `path` and reads the page. */
  async snapshot(moduleId: string, path: string): Promise<IPageSnapshot> {
    if (!SITE_PATH.test(path)) {
      throw new BadRequestException('"path" must start with a single "/", like /inbox.');
    }
    const module = await this.modules.row(moduleId);
    if (module.base_url === "") {
      throw new BadRequestException("This module has no website address yet.");
    }
    return this.take(module, path);
  }

  private credentials(module: IModuleRow): ICredentials | null {
    if (module.server_account !== null) {
      const email = this.config.qaVariables[`QA_${module.server_account}_EMAIL`];
      const password = this.config.qaVariables[`QA_${module.server_account}_PASSWORD`];
      return email && password ? { email, password } : null;
    }
    const password = this.modules.password(module);
    return module.login_email !== null && password !== null
      ? { email: module.login_email, password }
      : null;
  }

  /**
   * Runs `work` in a browser signed in as the module's account. One at a time: a browser is heavy
   * and every sign-in is a real login on the module's site.
   */
  async withSession<T>(moduleId: string, work: (session: ILiveSession) => Promise<T>): Promise<T> {
    const module = await this.modules.row(moduleId);
    if (module.base_url === "") {
      throw new BadRequestException("This module has no website address yet.");
    }
    if (this.busy) {
      throw new ConflictException("Another live page check is going. Try again shortly.");
    }
    this.busy = true;
    let browser: Browser | undefined;
    try {
      browser = await chromium.launch();
      const context = await browser.newContext();
      context.setDefaultTimeout(NAVIGATION_TIMEOUT_MS);
      const base = module.base_url.replace(/\/$/, "");
      const credentials = this.credentials(module);
      if (credentials !== null) {
        await this.signIn(await context.newPage(), module, base, credentials);
      }
      return await work({
        base,
        waitNetworkIdle: module.wait_network_idle,
        open: async () => context.newPage(),
      });
    } finally {
      await browser?.close();
      this.busy = false;
    }
  }

  private async take(module: IModuleRow, path: string): Promise<IPageSnapshot> {
    return this.withSession(module.id, async ({ base, open }) => {
      const page = await open();
      await page.goto(`${base}${path}`, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: SETTLE_TIMEOUT_MS }).catch(() => {
        // A page that never goes quiet is still read as it is.
      });
      const full = await page.locator("body").ariaSnapshot();
      return {
        url: page.url(),
        title: await page.title(),
        snapshot: full.slice(0, MAX_SNAPSHOT_CHARS),
        truncated: full.length > MAX_SNAPSHOT_CHARS,
      };
    });
  }

  /** The same sign-in the engine's login setup does (engine/auth.setup.ts). */
  private async signIn(
    page: Page,
    module: IModuleRow,
    base: string,
    credentials: ICredentials,
  ): Promise<void> {
    const appOrigin = new URL(base).origin;
    await page.goto(new URL(module.login_path, `${base}/`).href);
    await page.waitForLoadState("networkidle", { timeout: SETTLE_TIMEOUT_MS }).catch(() => {
      // The form may still be usable.
    });
    await page.locator("input[type=email]").fill(credentials.email);
    const formUrl = page.url();
    await page.locator("input[type=password]").fill(credentials.password);
    const submit =
      module.login_submit === ""
        ? page.locator("button[type=submit]")
        : page.getByRole("button", { name: module.login_submit, exact: true });
    await submit.click();
    await page.waitForURL(
      (url) =>
        url.origin === appOrigin &&
        url.href !== formUrl &&
        (module.login_done === "" || url.pathname.startsWith(module.login_done)),
      { timeout: NAVIGATION_TIMEOUT_MS },
    );
  }
}
