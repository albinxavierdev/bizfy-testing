import type { IRunRecord } from "../../shared/api";
import type { IRunCounts, IRunState, IStepState, ITestState } from "../../shared/types";

const MAX_ERROR_LINES = 12;
const MAX_ERROR_CHARS = 1200;
const FAILED_STATUSES = new Set(["failed", "timedOut", "flaky"]);

export interface IFailedTestSummary {
  title: string;
  status: string;
  /** The YAML step that failed (its words), or null when the failure is outside a step. */
  failedStep: string | null;
  /** The line in the test case's YAML, or null. */
  yamlLine: number | null;
  error: string;
  /** The error's own lines that name the page (locator, expected, received, call log). */
  hints: string[];
}

export interface IRunSummary {
  run: IRunRecord;
  phase: IRunState["phase"];
  counts: IRunCounts;
  runErrors: string[];
  tests: { title: string; status: string; ms: number | null }[];
  failed: IFailedTestSummary[];
}

const HINT_PATTERN =
  /locator|getBy|expected|received|waiting for|resolved to|strict mode|element\(s\)|not visible|timeout/i;

function firstLines(message: string): string {
  return message.split("\n").slice(0, MAX_ERROR_LINES).join("\n").slice(0, MAX_ERROR_CHARS);
}

function hintLines(message: string): string[] {
  return message
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && HINT_PATTERN.test(line))
    .slice(0, 8);
}

/** The deepest failed yaml step: that is the one the author wrote. */
function failedStepOf(test: ITestState): IStepState | undefined {
  return [...test.steps].reverse().find((step) => step.status === "failed" && step.yaml !== null);
}

function failureOf(test: ITestState): IFailedTestSummary {
  const step = failedStepOf(test);
  const message = test.errors[0]?.message ?? step?.error ?? "No error message was recorded.";
  return {
    title: test.title,
    status: test.status,
    failedStep: step?.title ?? null,
    yamlLine: step?.yaml?.line ?? test.errors[0]?.yaml?.line ?? null,
    error: firstLines(message),
    hints: hintLines(message),
  };
}

/** A run in a few lines: status, counts and, per failed test, the step, line and error. */
export function summarizeRun(run: IRunRecord, state: IRunState): IRunSummary {
  const tests = state.order.map((id) => state.tests[id]).filter((test) => test !== undefined);
  return {
    run,
    phase: state.phase,
    counts: state.counts,
    runErrors: state.runErrors.map(firstLines),
    tests: tests.map((test) => ({ title: test.title, status: test.status, ms: test.ms })),
    failed: tests.filter((test) => FAILED_STATUSES.has(test.status)).map(failureOf),
  };
}
