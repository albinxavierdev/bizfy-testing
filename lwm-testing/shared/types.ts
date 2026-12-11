import type { ILiveTest, INoticeKind, IStepKind, IYamlLocation } from "../engine/types";

/** What a run looks like, rebuilt from its live events (shared/reducer.ts). */

export type ITestStatus =
  "queued" | "running" | "passed" | "failed" | "flaky" | "skipped" | "interrupted" | "timedOut";

export interface IStepState {
  stepId: string;
  parentId: string | null;
  depth: number;
  title: string;
  kind: IStepKind;
  yaml: IYamlLocation | null;
  // "interrupted": the run was stopped while the step went.
  status: "running" | "passed" | "failed" | "interrupted";
  startedAt: string;
  ms: number | null;
  error: string | null;
  note: string | null;
}

export interface ITestShot {
  path: string;
  stepId: string | null;
  seq: number;
}

export interface ITestError {
  message: string;
  yaml: IYamlLocation | null;
}

/** One test as shown: its latest attempt. */
export interface ITestState extends ILiveTest {
  status: ITestStatus;
  retry: number;
  lane: number | null;
  startedAt: string | null;
  ms: number | null;
  steps: IStepState[];
  currentStepId: string | null;
  // The latest screenshot (relative to the run folder) and the seq it came with: the file is
  // overwritten per step, so the seq tells a browser to load it again.
  shot: string | null;
  shotVersion: number | null;
  shots: ITestShot[];
  errors: ITestError[];
  annotations: { type: string; description: string | null }[];
  attachments: { name: string; path: string }[];
}

/** How often one kind of notice came in a run, and the latest one. */
export interface INoticeSummary {
  count: number;
  firstAt: string;
  lastAt: string;
  lastMessage: string;
  lastTestId: string;
}

export type IRunPhase = "starting" | "running" | "passed" | "failed" | "timedout" | "interrupted";

export interface IRunCounts {
  total: number;
  queued: number;
  running: number;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  interrupted: number;
}

export interface IRunState {
  runId: string | null;
  env: string | null;
  profile: string | null;
  workers: number;
  phase: IRunPhase;
  order: string[];
  tests: Record<string, ITestState>;
  // Worker lane → the test running in it now.
  lanes: Record<string, string | null>;
  counts: IRunCounts;
  startedAt: string | null;
  endedAt: string | null;
  ms: number | null;
  runErrors: string[];
  notices: Record<INoticeKind, INoticeSummary | null>;
  lastSeq: number;
  lastEventAt: string | null;
}
