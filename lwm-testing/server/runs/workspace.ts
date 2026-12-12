import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse, stringify } from "yaml";
import type { IModuleRow } from "../modules/modules.service";

export interface IWorkspaceCase {
  moduleSlug: string;
  caseId: string;
  yaml: string;
}

/** The environment name every run's config uses for the tests folder (e2e.config.yaml → tests). */
const TESTS_FOLDER = "cases";

/** The account name a module's own login uses: its variables are QA_MODULE_EMAIL / _PASSWORD. */
export const MODULE_ACCOUNT = "MODULE";

/**
 * Writes what the engine reads for one run into `<runDir>/workspace`: an e2e.config.yaml (the base
 * tiers, profiles and safety from the project's, plus the one environment, which is the module's
 * own settings) and the run's test files. The engine is pointed at it with E2E_ROOT; it never sees
 * the database. The module's slug is the environment's name, so its login session is kept per module.
 */
export function buildWorkspace(
  projectRoot: string,
  runDir: string,
  module: IModuleRow,
  cases: IWorkspaceCase[],
): string {
  const workspace = join(runDir, "workspace");
  const base: Record<string, unknown> = parse(
    readFileSync(join(projectRoot, "e2e.config.yaml"), "utf8"),
  );
  const settings: Record<string, unknown> = { base_url: module.base_url, tests: TESTS_FOLDER };
  const account = module.server_account ?? (module.login_email === null ? null : MODULE_ACCOUNT);
  if (account !== null) {
    settings.credentials = account;
    settings.login = {
      path: module.login_path,
      submit: module.login_submit,
      done: module.login_done,
    };
  }
  if (module.expect_timeout_seconds !== null) {
    settings.expect_timeout = `${module.expect_timeout_seconds}s`;
  }
  if (module.wait_network_idle) {
    settings.wait_network_idle = true;
  }
  if (module.device !== null) {
    settings.device = module.device;
  }
  const config = { ...base, environments: { [module.slug]: settings } };
  writeFile(join(workspace, "e2e.config.yaml"), stringify(config));
  for (const testCase of cases) {
    writeFile(
      join(workspace, "tests", TESTS_FOLDER, testCase.moduleSlug, `${testCase.caseId}.test.yaml`),
      testCase.yaml,
    );
  }
  return workspace;
}

function writeFile(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
