import { Global, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { AuthController } from "../auth/auth.controller";
import { AuthService } from "../auth/auth.service";
import { AccessGuard } from "../common/access";
import { ErrorFilter } from "../common/error.filter";
import { loadConfig } from "../config";
import type { IConfig } from "../config";
import { CasesController } from "../cases/cases.controller";
import { CasesService } from "../cases/cases.service";
import { AiDraftService } from "../cases/ai-draft.service";
import { ModulesController } from "../modules/modules.controller";
import { ModulesService } from "../modules/modules.service";
import { SnapshotService } from "../modules/snapshot.service";
import { RunsController } from "../runs/runs.controller";
import { RunsService } from "../runs/runs.service";
import { SystemController } from "../system/system.controller";
import { UsersController } from "../users/users.controller";
import { UsersService } from "../users/users.service";
import { Database } from "./database";
import { Secrets } from "./secrets";
import { CONFIG } from "./tokens";
import { MachineTokensService } from "../auth/machine-tokens.service";
import { MachineTokensController } from "../users/machine-tokens.controller";
import { MutationProtection } from "../common/mutation-protection";
import { AuditEventsController } from "../users/audit-events.controller";
import { AuditEventsService } from "../users/audit-events.service";
import { DashboardController } from "../dashboard/dashboard.controller";
import { DashboardService } from "../dashboard/dashboard.service";
import { IssuesController } from "../issues/issues.controller";
import { IssuesService } from "../issues/issues.service";
import { IntegrationsController } from "../system/integrations.controller";

@Global()
@Module({
  controllers: [
    AuthController,
    UsersController,
    ModulesController,
    CasesController,
    RunsController,
    SystemController,
    MachineTokensController,
    AuditEventsController,
    IntegrationsController,
    IssuesController,
    DashboardController,
  ],
  providers: [
    { provide: CONFIG, useFactory: (): IConfig => loadConfig() },
    {
      provide: Database,
      useFactory: (config: IConfig): Database => new Database(config.databaseUrl),
      inject: [CONFIG],
    },
    {
      provide: Secrets,
      useFactory: (config: IConfig): Secrets => new Secrets(config.dataDir, config.secretsKey),
      inject: [CONFIG],
    },
    AuthService,
    UsersService,
    ModulesService,
    SnapshotService,
    CasesService,
    RunsService,
    AiDraftService,
    MachineTokensService,
    AuditEventsService,
    IssuesService,
    DashboardService,
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_FILTER, useClass: ErrorFilter },
    { provide: APP_INTERCEPTOR, useClass: MutationProtection },
  ],
  exports: [CONFIG, Database, AuthService, UsersService, RunsService],
})
export class CoreModule {}
