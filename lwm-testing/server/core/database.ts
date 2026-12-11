import { Pool } from "pg";
import type { QueryResultRow } from "pg";

const MIGRATIONS: readonly string[] = [
  `CREATE TABLE users (
     id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     email         text NOT NULL UNIQUE,
     name          text NOT NULL,
     password_hash text NOT NULL,
     role          text NOT NULL CHECK (role IN ('admin', 'user')),
     disabled      boolean NOT NULL DEFAULT false,
     created_at    timestamptz NOT NULL DEFAULT now()
   );
   CREATE TABLE sessions (
     token_hash text PRIMARY KEY,
     user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at timestamptz NOT NULL
   );
   CREATE INDEX sessions_user_idx ON sessions(user_id);`,
  `CREATE TABLE modules (
     id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     slug        text NOT NULL UNIQUE,
     name        text NOT NULL,
     description text NOT NULL DEFAULT '',
     created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
     created_at  timestamptz NOT NULL DEFAULT now()
   );
   CREATE TABLE environments (
     id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     name          text NOT NULL UNIQUE,
     base_url      text NOT NULL,
     credentials   text,
     login_path    text NOT NULL DEFAULT '/login',
     login_submit  text NOT NULL DEFAULT 'Sign in',
     login_done    text NOT NULL DEFAULT '/dashboard',
     device        text,
     allowed_tiers text[] NOT NULL DEFAULT '{smoke,regression}',
     admin_only    boolean NOT NULL DEFAULT false,
     created_at    timestamptz NOT NULL DEFAULT now()
   );
   CREATE TABLE test_cases (
     id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     module_id  uuid NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
     name       text NOT NULL,
     yaml       text NOT NULL,
     owner_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     updated_at timestamptz NOT NULL DEFAULT now(),
     created_at timestamptz NOT NULL DEFAULT now(),
     UNIQUE (module_id, name)
   );
   CREATE TABLE runs (
     id               text PRIMARY KEY,
     environment_id   uuid REFERENCES environments(id) ON DELETE SET NULL,
     environment_name text NOT NULL,
     scope            text NOT NULL,
     status           text NOT NULL,
     started_by       uuid REFERENCES users(id) ON DELETE SET NULL,
     started_by_name  text NOT NULL,
     started_at       timestamptz NOT NULL DEFAULT now(),
     ended_at         timestamptz,
     error            text
   );
   CREATE INDEX runs_started_idx ON runs(started_at DESC);`,
  `CREATE UNIQUE INDEX users_single_admin ON users(role) WHERE role = 'admin';
   ALTER TABLE modules
     ADD COLUMN base_url            text NOT NULL DEFAULT '',
     ADD COLUMN server_account      text,
     ADD COLUMN login_email         text,
     ADD COLUMN login_password_enc  text,
     ADD COLUMN login_path          text NOT NULL DEFAULT '/login',
     ADD COLUMN login_submit        text NOT NULL DEFAULT 'Sign in',
     ADD COLUMN login_done          text NOT NULL DEFAULT '/dashboard',
     ADD COLUMN device              text;
   UPDATE modules SET
     base_url = e.base_url, server_account = e.credentials, login_path = e.login_path,
     login_submit = e.login_submit, login_done = e.login_done, device = e.device
   FROM (SELECT * FROM environments ORDER BY created_at LIMIT 1) e;
   ALTER TABLE test_cases ADD COLUMN updated_by uuid REFERENCES users(id) ON DELETE SET NULL;
   UPDATE test_cases SET updated_by = owner_id;
   ALTER TABLE runs
     DROP COLUMN environment_id,
     DROP COLUMN environment_name,
     ADD COLUMN module_id uuid REFERENCES modules(id) ON DELETE SET NULL,
     ADD COLUMN case_id   uuid REFERENCES test_cases(id) ON DELETE SET NULL;
   DROP TABLE environments;
   CREATE TABLE case_results (
     id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     case_id         uuid NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
     run_id          text NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
     status          text NOT NULL,
     ms              integer,
     started_by_name text NOT NULL,
     started_at      timestamptz NOT NULL
   );
   CREATE INDEX case_results_case_idx ON case_results(case_id, started_at DESC);`,
  `CREATE TABLE machine_tokens (
     id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     name          text NOT NULL,
     token_hash    text NOT NULL UNIQUE,
     user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at    timestamptz,
     revoked_at    timestamptz,
     last_used_at  timestamptz,
     created_at    timestamptz NOT NULL DEFAULT now()
   );
   CREATE INDEX machine_tokens_user_idx ON machine_tokens(user_id);

   CREATE TABLE audit_events (
     id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     actor_type    text NOT NULL CHECK (actor_type IN ('human', 'agent', 'system')),
     actor_id      uuid,
     actor_name    text NOT NULL,
     action        text NOT NULL,
     resource_type text NOT NULL,
     resource_id   text,
     request_id    text,
     outcome       text NOT NULL,
     created_at    timestamptz NOT NULL DEFAULT now()
   );
   CREATE INDEX audit_events_created_idx ON audit_events(created_at DESC);`,
  `CREATE TABLE idempotency_records (
     key_hash      text NOT NULL,
     scope         text NOT NULL,
     operation     text NOT NULL,
     request_hash  text NOT NULL,
     status_code   integer NOT NULL,
     response_body text NOT NULL,
     created_at    timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (key_hash, scope)
   );
   CREATE INDEX idempotency_created_idx ON idempotency_records(created_at);`,
  `ALTER TABLE machine_tokens
     ADD COLUMN scopes text[] NOT NULL DEFAULT '{modules:read,modules:write,cases:read,cases:write,runs:read,runs:start,runs:stop}',
     ADD COLUMN use_count bigint NOT NULL DEFAULT 0;
   ALTER TABLE audit_events
     ADD COLUMN machine_token_id uuid REFERENCES machine_tokens(id) ON DELETE SET NULL,
     ADD COLUMN machine_token_name text,
     ADD COLUMN source text,
     ADD COLUMN user_agent text;
   CREATE INDEX audit_events_actor_idx ON audit_events(actor_id, created_at DESC);`,
  `ALTER TABLE audit_events
     ADD COLUMN duration_ms integer NOT NULL DEFAULT 0;`,
  `ALTER TABLE machine_tokens
      ALTER COLUMN scopes SET DEFAULT '{modules:read,modules:write,modules:delete,cases:read,cases:write,cases:delete,runs:read,runs:start,runs:stop}';`,
  `ALTER TABLE modules
     ADD COLUMN expect_timeout_seconds integer,
     ADD COLUMN wait_network_idle boolean NOT NULL DEFAULT false;`,
  `ALTER TABLE test_cases
     ADD COLUMN description     text NOT NULL DEFAULT '',
     ADD COLUMN notes           text NOT NULL DEFAULT '',
     ADD COLUMN preconditions   text NOT NULL DEFAULT '',
     ADD COLUMN expected_result text NOT NULL DEFAULT '',
     ADD COLUMN priority        text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
     ADD COLUMN lifecycle       text NOT NULL DEFAULT 'active' CHECK (lifecycle IN ('draft', 'active', 'deprecated')),
     ADD COLUMN tags            text[] NOT NULL DEFAULT '{}',
     ADD COLUMN reference_url   text NOT NULL DEFAULT '',
     ADD COLUMN version         integer NOT NULL DEFAULT 1;
   CREATE TABLE test_case_versions (
     case_id         uuid NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
     version         integer NOT NULL,
     name            text NOT NULL,
     yaml            text NOT NULL,
     description     text NOT NULL,
     notes           text NOT NULL,
     preconditions   text NOT NULL,
     expected_result text NOT NULL,
     priority        text NOT NULL,
     lifecycle       text NOT NULL,
     tags            text[] NOT NULL,
     reference_url   text NOT NULL,
     change_note     text NOT NULL DEFAULT '',
     changed_by_name text NOT NULL,
     created_at      timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (case_id, version)
   );
   INSERT INTO test_case_versions
     (case_id, version, name, yaml, description, notes, preconditions, expected_result,
      priority, lifecycle, tags, reference_url, change_note, changed_by_name, created_at)
   SELECT c.id, 1, c.name, c.yaml, c.description, c.notes, c.preconditions, c.expected_result,
      c.priority, c.lifecycle, c.tags, c.reference_url, 'Existing case', COALESCE(u.name, 'Former member'), c.updated_at
   FROM test_cases c LEFT JOIN users u ON u.id = c.owner_id;`,
  `CREATE TABLE issues (
     id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     number           serial NOT NULL UNIQUE,
     case_id          uuid REFERENCES test_cases(id) ON DELETE SET NULL,
     case_name        text NOT NULL,
     module_id        uuid REFERENCES modules(id) ON DELETE SET NULL,
     module_name      text NOT NULL,
     title            text NOT NULL,
     description      text NOT NULL DEFAULT '',
     severity         text NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
     status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fixed', 'closed')),
     run_id           text REFERENCES runs(id) ON DELETE SET NULL,
     failed_step      text NOT NULL DEFAULT '',
     reported_by      uuid REFERENCES users(id) ON DELETE SET NULL,
     reported_by_name text NOT NULL,
     fixed_by_name    text,
     fixed_at         timestamptz,
     fix_note         text NOT NULL DEFAULT '',
     fixed_in_version integer,
     closed_at        timestamptz,
     reopen_count     integer NOT NULL DEFAULT 0,
     created_at       timestamptz NOT NULL DEFAULT now(),
     updated_at       timestamptz NOT NULL DEFAULT now()
   );
   CREATE INDEX issues_status_idx ON issues(status, updated_at DESC);
   CREATE INDEX issues_case_idx ON issues(case_id);
   CREATE TABLE issue_events (
     id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     issue_id     uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
     kind         text NOT NULL,
     actor_id     uuid REFERENCES users(id) ON DELETE SET NULL,
     actor_name   text NOT NULL,
     actor_type   text NOT NULL CHECK (actor_type IN ('human', 'agent')),
     note         text NOT NULL DEFAULT '',
     run_id       text,
     case_version integer,
     created_at   timestamptz NOT NULL DEFAULT now()
   );
   CREATE INDEX issue_events_issue_idx ON issue_events(issue_id, created_at);
   UPDATE machine_tokens SET scopes = scopes || '{issues:read}';
   ALTER TABLE machine_tokens
     ALTER COLUMN scopes SET DEFAULT '{modules:read,modules:write,modules:delete,cases:read,cases:write,cases:delete,runs:read,runs:start,runs:stop,issues:read,issues:write,issues:resolve}';`,
];

export class Database {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  async query<TRow extends QueryResultRow>(text: string, values: unknown[] = []): Promise<TRow[]> {
    const result = await this.pool.query<TRow>(text, values);
    return result.rows;
  }

  /** Applies the migrations that have not run yet, each in its own transaction. */
  async migrate(): Promise<void> {
    await this.pool.query(
      "CREATE TABLE IF NOT EXISTS migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const applied = await this.query<{ version: number }>("SELECT version FROM migrations");
    const done = new Set(applied.map((row) => row.version));
    for (const [index, sql] of MIGRATIONS.entries()) {
      const version = index + 1;
      if (done.has(version)) {
        continue;
      }
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO migrations (version) VALUES ($1)", [version]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
