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
});
export type ITestCase = z.infer<typeof testCaseSchema>;
export const saveTestCaseBodySchema = z.object({
  moduleId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  yaml: z.string().min(1).max(200_000),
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
    .default(["modules:read", "cases:read", "runs:read"]),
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
