import { z } from "zod";

/** The HTTP contract: the server validates requests with these, the web app checks every answer. */

export const ROLES = ["admin", "user"] as const;
export const roleSchema = z.enum(ROLES);
export type TRole = z.infer<typeof roleSchema>;

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: roleSchema,
  disabled: z.boolean(),
  createdAt: z.string(),
});
export type IUser = z.infer<typeof userSchema>;

export const loginBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});
export type ILoginBody = z.infer<typeof loginBodySchema>;

export const createUserBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(10, "At least 10 characters").max(200),
});
export type ICreateUserBody = z.infer<typeof createUserBodySchema>;

export const meAnswerSchema = z.object({ user: userSchema });
export const usersAnswerSchema = z.object({ users: z.array(userSchema) });
export const userAnswerSchema = z.object({ user: userSchema });
export const okAnswerSchema = z.object({ ok: z.literal(true) });
export const errorAnswerSchema = z.object({ error: z.string() });

/* ---- Modules, test cases, runs ---- */

const slugSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9-]{1,39}$/, "Use lowercase letters, digits and dashes (2–40 characters)");

export const TIERS = ["smoke", "regression"] as const;
export const tierSchema = z.enum(TIERS);

export const CASE_RESULT_STATUSES = [
  "passed",
  "failed",
  "flaky",
  "skipped",
  "interrupted",
] as const;
export const caseResultStatusSchema = z.enum(CASE_RESULT_STATUSES);
export type TCaseResultStatus = z.infer<typeof caseResultStatusSchema>;

export const CASE_PRIORITIES = ["low", "medium", "high", "critical"] as const;
export const casePrioritySchema = z.enum(CASE_PRIORITIES);
export type TCasePriority = z.infer<typeof casePrioritySchema>;
export const CASE_LIFECYCLES = ["draft", "active", "deprecated"] as const;
export const caseLifecycleSchema = z.enum(CASE_LIFECYCLES);
export type TCaseLifecycle = z.infer<typeof caseLifecycleSchema>;

export const moduleSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  baseUrl: z.string(),
  // Where the tests sign in. The password is never sent; the email only to people who may change it.
  hasLogin: z.boolean(),
  loginEmail: z.string().nullable(),
  serverAccount: z.string().nullable(),
  loginPath: z.string(),
  loginSubmit: z.string(),
  loginDone: z.string(),
  device: z.string().nullable(),
  // How long an expect waits for the page, in seconds; null: the default (15).
  expectTimeoutSeconds: z.number().nullable(),
  // After every goto, wait until the page's network goes quiet.
  waitNetworkIdle: z.boolean(),
  ownerId: z.string().nullable(),
  ownerName: z.string(),
  canManage: z.boolean(),
  caseCount: z.number(),
  passedCount: z.number(),
  failedCount: z.number(),
  neverRunCount: z.number(),
  lastRunAt: z.string().nullable(),
  createdAt: z.string(),
});
export type IModule = z.infer<typeof moduleSchema>;

const moduleSettingsShape = {
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).default(""),
  baseUrl: z.union([z.literal(""), z.url()]).default(""),
  loginEmail: z.union([z.literal(""), z.string().trim().toLowerCase().email()]).default(""),
  // On an update, an empty password keeps the stored one.
  loginPassword: z.string().max(200).default(""),
  loginPath: z.string().trim().regex(/^\//, "Start with /").default("/login"),
  loginSubmit: z.string().trim().min(1).default("Sign in"),
  loginDone: z.string().trim().regex(/^\//, "Start with /").default("/dashboard"),
  device: z.string().trim().min(1).nullable().default(null),
  expectTimeoutSeconds: z.number().int().min(1).max(120).nullable().default(null),
  waitNetworkIdle: z.boolean().default(false),
};
export const createModuleBodySchema = z.object({ slug: slugSchema, ...moduleSettingsShape });
export type ICreateModuleBody = z.infer<typeof createModuleBodySchema>;
export const updateModuleBodySchema = z.object(moduleSettingsShape);
export type IUpdateModuleBody = z.infer<typeof updateModuleBodySchema>;
export const modulesAnswerSchema = z.object({ modules: z.array(moduleSchema) });
export const moduleAnswerSchema = z.object({ module: moduleSchema });

export const lastRunSchema = z.object({
  runId: z.string(),
  status: caseResultStatusSchema,
  ms: z.number().nullable(),
  startedAt: z.string(),
  startedByName: z.string(),
});
export type ILastRun = z.infer<typeof lastRunSchema>;

export const testCaseSchema = z.object({
  id: z.string(),
  moduleId: z.string(),
  moduleName: z.string(),
  name: z.string(),
  yaml: z.string(),
  tier: z.string().nullable(),
  testCount: z.number(),
  ownerId: z.string(),
  ownerName: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  updatedByName: z.string(),
  lastRun: lastRunSchema.nullable(),
  // A run covering this case is going now.
  running: z.boolean(),
  // The last results, oldest first.
  history: z.array(caseResultStatusSchema),
  // Metadata the team keeps about the case (the YAML stays the single source of what runs).
  description: z.string(),
  notes: z.string(),
  preconditions: z.string(),
  expectedResult: z.string(),
  priority: casePrioritySchema,
  lifecycle: caseLifecycleSchema,
  tags: z.array(z.string()),
  referenceUrl: z.string(),
  // Grows by one each time the case is changed; every version is kept (see the versions list).
  version: z.number(),
  // Numbers kept by the server from the stored results.
  stats: z.object({
    runs: z.number(),
    passed: z.number(),
    failed: z.number(),
    averageMs: z.number().nullable(),
    lastFailedAt: z.string().nullable(),
  }),
  openIssues: z.number(),
});
export type ITestCase = z.infer<typeof testCaseSchema>;
const caseTagSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{0,29}$/, "Tags use lowercase letters, digits and dashes");
// Metadata is optional: on an update, what is left out is kept as it is.
export const saveTestCaseBodySchema = z.object({
  moduleId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  yaml: z.string().min(1).max(200_000),
  description: z.string().trim().max(2_000).optional(),
  notes: z.string().trim().max(5_000).optional(),
  preconditions: z.string().trim().max(2_000).optional(),
  expectedResult: z.string().trim().max(2_000).optional(),
  priority: casePrioritySchema.optional(),
  lifecycle: caseLifecycleSchema.optional(),
  tags: z.array(caseTagSchema).max(12).optional(),
  referenceUrl: z.union([z.literal(""), z.url()]).optional(),
  // Why this version exists; shown in the case's history.
  changeNote: z.string().trim().max(500).optional(),
});
export type ISaveTestCaseBody = z.infer<typeof saveTestCaseBodySchema>;
// moduleId: with ?live=1, the module whose live site the targets are checked on.
export const validateBodySchema = z.object({
  yaml: z.string().max(200_000),
  moduleId: z.string().uuid().optional(),
});
export type IValidateBody = z.infer<typeof validateBodySchema>;
export const validateAnswerSchema = z.object({
  ok: z.boolean(),
  message: z.string().nullable(),
  tier: z.string().nullable(),
  tests: z.array(z.string()),
});
export const caseVersionSchema = z.object({
  version: z.number(),
  name: z.string(),
  yaml: z.string(),
  description: z.string(),
  notes: z.string(),
  preconditions: z.string(),
  expectedResult: z.string(),
  priority: casePrioritySchema,
  lifecycle: caseLifecycleSchema,
  tags: z.array(z.string()),
  referenceUrl: z.string(),
  changeNote: z.string(),
  changedByName: z.string(),
  createdAt: z.string(),
});
export type ICaseVersion = z.infer<typeof caseVersionSchema>;
export const caseVersionsAnswerSchema = z.object({ versions: z.array(caseVersionSchema) });
export const testCasesAnswerSchema = z.object({ cases: z.array(testCaseSchema) });
export const testCaseAnswerSchema = z.object({ case: testCaseSchema });

export const RUN_STATUSES = ["running", "passed", "failed", "interrupted", "error"] as const;
export const runRecordSchema = z.object({
  id: z.string(),
  scope: z.string(),
  moduleId: z.string().nullable(),
  status: z.enum(RUN_STATUSES),
  startedByName: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  error: z.string().nullable(),
  // Test cases finished in this run (none while it goes).
  caseTotal: z.number(),
  casePassed: z.number(),
  caseFailed: z.number(),
});
export type IRunRecord = z.infer<typeof runRecordSchema>;
export const startRunBodySchema = z
  .object({
    moduleId: z.string().uuid().optional(),
    caseId: z.string().uuid().optional(),
  })
  .refine((body) => (body.moduleId === undefined) !== (body.caseId === undefined), {
    message: "Choose a module or a test case to run",
  });
export type IStartRunBody = z.infer<typeof startRunBodySchema>;
export const runsAnswerSchema = z.object({ runs: z.array(runRecordSchema) });
// The run's state is built by shared/reducer.ts from its events; the web app trusts the server here.
export const runDetailAnswerSchema = z.object({
  run: runRecordSchema,
  state: z.custom<import("./types").IRunState>(
    (value) => typeof value === "object" && value !== null,
  ),
});
export const runStartedAnswerSchema = z.object({ run: runRecordSchema });

export const aiDraftBodySchema = z.object({
  prompt: z.string().trim().min(10).max(4_000),
  moduleId: z.string().uuid(),
});
export type IAiDraftBody = z.infer<typeof aiDraftBodySchema>;
export const aiDraftAnswerSchema = z.object({
  yaml: z.string().min(1),
  validation: validateAnswerSchema,
});

export const MACHINE_TOKEN_SCOPES = [
  "modules:read",
  "modules:write",
  "modules:delete",
  "cases:read",
  "cases:write",
  "cases:delete",
  "runs:read",
  "runs:start",
  "runs:stop",
  "issues:read",
  "issues:write",
  "issues:resolve",
] as const;
export const machineTokenScopeSchema = z.enum(MACHINE_TOKEN_SCOPES);
export type TMachineTokenScope = z.infer<typeof machineTokenScopeSchema>;

export const machineTokenSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  userId: z.string().uuid(),
  userName: z.string(),
  role: roleSchema,
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  lastUsedAt: z.string().nullable(),
  useCount: z.number(),
  scopes: z.array(machineTokenScopeSchema),
  createdAt: z.string(),
});
export type IMachineToken = z.infer<typeof machineTokenSchema>;

export const createMachineTokenBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  userId: z.string().uuid().optional(),
  expiresInDays: z.number().int().min(1).max(3650).optional(),
  scopes: z
    .array(machineTokenScopeSchema)
    .min(1)
    .default(["modules:read", "cases:read", "runs:read", "issues:read"]),
});
export type ICreateMachineTokenBody = z.infer<typeof createMachineTokenBodySchema>;

export const machineTokensAnswerSchema = z.object({ tokens: z.array(machineTokenSchema) });
export const machineTokenCreatedAnswerSchema = z.object({
  token: machineTokenSchema,
  secret: z.string().min(1),
});
export const machineTokenAnswerSchema = z.object({ token: machineTokenSchema });
export const machineTokenIdentitySchema = z.object({
  token: z.object({
    id: z.string().uuid(),
    name: z.string(),
    userId: z.string().uuid(),
    userName: z.string(),
    role: roleSchema,
    scopes: z.array(machineTokenScopeSchema),
  }),
});

export const auditEventSchema = z.object({
  id: z.string().uuid(),
  actorType: z.enum(["human", "agent", "system"]),
  actorId: z.string().uuid().nullable(),
  actorName: z.string(),
  actorEmail: z.string().email().nullable(),
  actorRole: roleSchema.nullable(),
  machineTokenName: z.string().nullable(),
  action: z.string(),
  resourceType: z.string(),
  resourceId: z.string().nullable(),
  requestId: z.string().nullable(),
  outcome: z.enum(["success", "failed"]),
  source: z.string().nullable(),
  userAgent: z.string().nullable(),
  durationMs: z.number().int().nonnegative(),
  createdAt: z.string(),
});
export type IAuditEvent = z.infer<typeof auditEventSchema>;

export const auditEventsQuerySchema = z.object({
  search: z.string().trim().max(100).default(""),
  actorId: z.string().uuid().optional(),
  outcome: z.enum(["success", "failed"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
export type IAuditEventsQuery = z.infer<typeof auditEventsQuerySchema>;
export const auditEventsAnswerSchema = z.object({
  events: z.array(auditEventSchema),
  total: z.number().int().nonnegative(),
});

/* ---- Open issues: a failed test, reported by a member, fixed by an admin, retested by the team ---- */

export const ISSUE_STATUSES = ["open", "fixed", "closed"] as const;
export const issueStatusSchema = z.enum(ISSUE_STATUSES);
export type TIssueStatus = z.infer<typeof issueStatusSchema>;
export const ISSUE_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export const issueSeveritySchema = z.enum(ISSUE_SEVERITIES);
export type TIssueSeverity = z.infer<typeof issueSeveritySchema>;
export const ISSUE_EVENT_KINDS = [
  "opened",
  "comment",
  "fixed",
  "retest_passed",
  "retest_failed",
  "reopened",
] as const;
export const issueEventKindSchema = z.enum(ISSUE_EVENT_KINDS);
export type TIssueEventKind = z.infer<typeof issueEventKindSchema>;

export const issueSchema = z.object({
  id: z.string(),
  number: z.number(),
  title: z.string(),
  description: z.string(),
  severity: issueSeveritySchema,
  status: issueStatusSchema,
  caseId: z.string().nullable(),
  caseName: z.string(),
  moduleId: z.string().nullable(),
  moduleName: z.string(),
  runId: z.string().nullable(),
  failedStep: z.string(),
  reportedByName: z.string(),
  fixedByName: z.string().nullable(),
  fixedAt: z.string().nullable(),
  fixNote: z.string(),
  // The case version that was current when the admin marked it fixed.
  fixedInVersion: z.number().nullable(),
  closedAt: z.string().nullable(),
  reopenCount: z.number(),
  commentCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type IIssue = z.infer<typeof issueSchema>;

export const issueEventSchema = z.object({
  id: z.string(),
  kind: issueEventKindSchema,
  actorName: z.string(),
  actorType: z.enum(["human", "agent"]),
  note: z.string(),
  runId: z.string().nullable(),
  caseVersion: z.number().nullable(),
  createdAt: z.string(),
});
export type IIssueEvent = z.infer<typeof issueEventSchema>;

export const issuesQuerySchema = z.object({
  status: issueStatusSchema.optional(),
  moduleId: z.string().uuid().optional(),
  caseId: z.string().uuid().optional(),
  search: z.string().trim().max(100).default(""),
});
export type IIssuesQuery = z.infer<typeof issuesQuerySchema>;
export const issueCountsSchema = z.object({
  open: z.number(),
  fixed: z.number(),
  closed: z.number(),
});
export const issuesAnswerSchema = z.object({
  issues: z.array(issueSchema),
  counts: issueCountsSchema,
});
export const issueAnswerSchema = z.object({
  issue: issueSchema,
  events: z.array(issueEventSchema),
});

export const createIssueBodySchema = z.object({
  caseId: z.string().uuid(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(5_000).default(""),
  severity: issueSeveritySchema.default("medium"),
  // The failing run, if there is one; the failed step is read from it when not given.
  runId: z.string().trim().min(1).max(100).optional(),
  failedStep: z.string().trim().max(300).optional(),
});
export type ICreateIssueBody = z.infer<typeof createIssueBodySchema>;
export const issueNoteBodySchema = z.object({ note: z.string().trim().min(1).max(2_000) });
export type IIssueNoteBody = z.infer<typeof issueNoteBodySchema>;
export const retestIssueBodySchema = z
  .object({
    // Give the run that retested it (the result is read from it), or state the result yourself.
    runId: z.string().trim().min(1).max(100).optional(),
    result: z.enum(["passed", "failed"]).optional(),
    note: z.string().trim().max(2_000).default(""),
  })
  .refine((body) => body.runId !== undefined || body.result !== undefined, {
    message: 'Give the "runId" of the retest, or its "result".',
  });
export type IRetestIssueBody = z.infer<typeof retestIssueBodySchema>;

/* ---- Dashboard: one read-only summary for everyone; admins get a few extra figures ---- */

export const dashboardAnswerSchema = z.object({
  totals: z.object({
    modules: z.number(),
    cases: z.number(),
    // Share of results that passed in the last 7 days; null when nothing ran.
    passRate7d: z.number().nullable(),
    runs7d: z.number(),
    openIssues: z.number(),
    readyToRetest: z.number(),
    // Cases whose latest result is a failure.
    failingCases: z.number(),
    neverRunCases: z.number(),
  }),
  // The last 14 days, oldest first, one entry per day.
  trend: z.array(z.object({ day: z.string(), passed: z.number(), failed: z.number() })),
  failing: z.array(
    z.object({
      caseId: z.string(),
      name: z.string(),
      moduleName: z.string(),
      failedAt: z.string(),
      openIssues: z.number(),
    }),
  ),
  recentRuns: z.array(runRecordSchema),
  // Admins: open issues to fix. Members: issues fixed and waiting for a retest.
  queue: z.object({ kind: z.enum(["fix", "retest"]), issues: z.array(issueSchema) }),
  mine: z.object({ reportedOpen: z.number(), runsStarted7d: z.number() }),
  modules: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      cases: z.number(),
      passing: z.number(),
      failing: z.number(),
      neverRun: z.number(),
      openIssues: z.number(),
    }),
  ),
  activity: z.array(
    z.object({
      issueId: z.string(),
      issueNumber: z.number(),
      issueTitle: z.string(),
      kind: issueEventKindSchema,
      actorName: z.string(),
      actorType: z.enum(["human", "agent"]),
      createdAt: z.string(),
    }),
  ),
  // Admin only, otherwise null.
  admin: z
    .object({ members: z.number(), activeKeys: z.number(), agentActions7d: z.number() })
    .nullable(),
});
export type IDashboard = z.infer<typeof dashboardAnswerSchema>;
