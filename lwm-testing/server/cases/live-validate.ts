import { z } from "zod";
import { containsPlaceholder } from "../../engine/normalize";
import { locate } from "../../engine/locate";
import { LOCATOR_KEYS, TARGET_SHAPE } from "../../engine/schema";
import type { IActionStep, IStepNode, ITarget, ITestSuite } from "../../engine/types";
import type { ILiveSession } from "../modules/snapshot.service";
import type { Page } from "@playwright/test";

export interface ILiveProblem {
  test: string;
  /** The line in the YAML, or null. */
  line: number | null;
  step: string;
  problem: string;
}

export interface ILiveCheck {
  /** Targets looked up on the live page. */
  checked: number;
  /** Steps after the first one that changes the page: their targets cannot be known without doing it. */
  uncheckedSteps: number;
  problems: ILiveProblem[];
}

const TARGET_WAIT_MS = 6_000;
const SETTLE_MS = 8_000;
/** Steps whose argument is a target (or has the target's keys) that we only look up. */
const LOOKUP_KEYWORDS = new Set([
  "click",
  "click_if_visible",
  "fill",
  "press",
  "append",
  "expect",
  "expect_visible",
]);
/** Steps that only read the page: the walk goes on past them. */
const READ_ONLY_KEYWORDS = new Set([
  "expect",
  "expect_visible",
  "expect_hidden",
  "expect_url",
  "expect_no_errors",
  "expect_fits_width",
]);

const lookupTargetSchema = z.object(TARGET_SHAPE);

function asTarget(args: unknown): ITarget | null {
  const parsed = lookupTargetSchema.safeParse(args);
  if (!parsed.success) {
    return null;
  }
  return LOCATOR_KEYS.some((key) => parsed.data[key] !== undefined) ? parsed.data : null;
}

/** An `expect` that asserts absence (visible: false, count: 0) is right when nothing is found. */
function expectsAbsence(args: unknown): boolean {
  if (typeof args !== "object" || args === null) {
    return false;
  }
  const record: Record<string, unknown> = { ...args };
  return record.visible === false || record.count === 0;
}

function hasCount(args: unknown): boolean {
  return typeof args === "object" && args !== null && "count" in args;
}

async function settle(page: Page, waitNetworkIdle: boolean): Promise<void> {
  await page.waitForLoadState("domcontentloaded").catch(() => undefined);
  await page
    .waitForLoadState("networkidle", { timeout: waitNetworkIdle ? SETTLE_MS * 2 : SETTLE_MS })
    .catch(() => undefined);
}

async function checkTarget(page: Page, step: IActionStep, test: string): Promise<ILiveProblem[]> {
  const target = asTarget(step.args);
  if (target === null || containsPlaceholder(step.args) || expectsAbsence(step.args)) {
    return [];
  }
  const found = locate(page, target);
  const line = step.location.line;
  const present = await found
    .first()
    .waitFor({ state: "attached", timeout: TARGET_WAIT_MS })
    .then(() => true)
    .catch(() => false);
  if (!present) {
    return [
      {
        test,
        line,
        step: step.location.label,
        problem: "Nothing on the page matches this target. See inspect_page for the real names.",
      },
    ];
  }
  const matches = await found.count();
  if (matches > 1 && !hasCount(step.args)) {
    return [
      {
        test,
        line,
        step: step.location.label,
        problem: `${matches} elements match: the step fails in strict mode. Narrow it (name, has_text, in, nth).`,
      },
    ];
  }
  return [];
}

async function walk(
  session: ILiveSession,
  steps: IStepNode[],
  test: string,
): Promise<{ checked: number; unchecked: number; problems: ILiveProblem[] }> {
  const page = await session.open();
  const problems: ILiveProblem[] = [];
  let checked = 0;
  for (const [index, node] of steps.entries()) {
    if (node.kind !== "action" || node.when !== undefined || node.unless !== undefined) {
      return { checked, unchecked: steps.length - index, problems };
    }
    if (node.keyword === "goto" && typeof node.args === "string") {
      if (containsPlaceholder(node.args)) {
        return { checked, unchecked: steps.length - index, problems };
      }
      const address = new URL(node.args, `${session.base}/`);
      if (address.origin !== new URL(session.base).origin) {
        return { checked, unchecked: steps.length - index, problems };
      }
      await page.goto(address.href, { waitUntil: "domcontentloaded" }).catch(() => undefined);
      await settle(page, session.waitNetworkIdle);
      continue;
    }
    if (LOOKUP_KEYWORDS.has(node.keyword)) {
      checked += 1;
      problems.push(...(await checkTarget(page, node, test)));
    }
    if (!READ_ONLY_KEYWORDS.has(node.keyword)) {
      // The first step that changes the page ends what can be known without doing it.
      return { checked, unchecked: steps.length - index - 1, problems };
    }
  }
  return { checked, unchecked: 0, problems };
}

/** Looks up each target of the steps up to the first one that changes the page. Nothing is clicked. */
export async function liveCheck(session: ILiveSession, suite: ITestSuite): Promise<ILiveCheck> {
  const result: ILiveCheck = { checked: 0, uncheckedSteps: 0, problems: [] };
  for (const testCase of suite.cases) {
    const outcome = await walk(session, testCase.steps, testCase.title);
    result.checked += outcome.checked;
    result.uncheckedSteps += outcome.unchecked;
    result.problems.push(...outcome.problems);
  }
  return result;
}
