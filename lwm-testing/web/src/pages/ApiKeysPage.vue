<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { Copy, KeyRound, Link2, Plus, ShieldCheck, Trash2, TriangleAlert } from "@lucide/vue";
import {
  createMachineTokenBodySchema,
  machineTokenAnswerSchema,
  machineTokenCreatedAnswerSchema,
  machineTokensAnswerSchema,
  MACHINE_TOKEN_SCOPES,
} from "@shared/api";
import type { IMachineToken, TMachineTokenScope } from "@shared/api";
import { z } from "zod";
import McpClientConnect from "@/components/McpClientConnect.vue";
import Modal from "@/components/Modal.vue";
import PageHeader from "@/components/PageHeader.vue";
import Badge from "@/components/ui/Badge.vue";
import Button from "@/components/ui/Button.vue";
import Card from "@/components/ui/Card.vue";
import Input from "@/components/ui/Input.vue";
import Label from "@/components/ui/Label.vue";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago } from "@/lib/format";

const SCOPE_LABELS: Record<TMachineTokenScope, string> = {
  "modules:read": "View modules",
  "modules:write": "Create and edit modules",
  "modules:delete": "Delete modules",
  "cases:read": "View test cases",
  "cases:write": "Create and edit test cases",
  "cases:delete": "Delete test cases",
  "runs:read": "View runs",
  "runs:start": "Start runs",
  "runs:stop": "Stop runs",
  "issues:read": "View open issues",
  "issues:write": "Report, comment on and retest issues",
  "issues:resolve": "Mark issues fixed (admin keys only)",
};

const SCOPE_GROUPS: { name: string; scopes: TMachineTokenScope[] }[] = [
  { name: "Modules", scopes: ["modules:read", "modules:write", "modules:delete"] },
  { name: "Test cases", scopes: ["cases:read", "cases:write", "cases:delete"] },
  { name: "Runs", scopes: ["runs:read", "runs:start", "runs:stop"] },
  { name: "Issues", scopes: ["issues:read", "issues:write", "issues:resolve"] },
];

const SCOPE_VERBS: Record<TMachineTokenScope, string> = {
  "modules:read": "View",
  "modules:write": "Edit",
  "modules:delete": "Delete",
  "cases:read": "View",
  "cases:write": "Edit",
  "cases:delete": "Delete",
  "runs:read": "View",
  "runs:start": "Start",
  "runs:stop": "Stop",
  "issues:read": "View",
  "issues:write": "Report",
  "issues:resolve": "Resolve",
};

interface IAccessRow {
  group: string;
  verbs: string[];
}

/** One row per resource: the verbs this key may use ("View · Edit"), empty when none. */
function accessOf(token: IMachineToken): IAccessRow[] {
  return SCOPE_GROUPS.map((group) => ({
    group: group.name,
    verbs: group.scopes
      .filter((scope) => token.scopes.includes(scope))
      .map((scope) => SCOPE_VERBS[scope]),
  }));
}

function isFullAccess(token: IMachineToken): boolean {
  return MACHINE_TOKEN_SCOPES.every((scope) => token.scopes.includes(scope));
}

const tokens = ref<IMachineToken[]>([]);
const { user: me } = useAuth();
const form = ref({
  name: "",
  expiresInDays: "90",
  scopes: ["modules:read", "cases:read", "runs:read"] as TMachineTokenScope[],
});
const secret = ref("");
const problem = ref("");
const copied = ref(false);
const busy = ref(false);
const creating = ref(false);
const loading = ref(true);
const mcpUrl = ref<string | null>(null);

const activeTokens = computed(() => tokens.value.filter((token) => statusOf(token) === "Active"));
const recentUses = computed(() => tokens.value.reduce((sum, token) => sum + token.useCount, 0));
const expiringSoon = computed(
  () =>
    activeTokens.value.filter((token) => {
      if (!token.expiresAt) {
        return false;
      }
      const remaining = Date.parse(token.expiresAt) - Date.now();
      return remaining <= 30 * 24 * 60 * 60 * 1000;
    }).length,
);

function statusOf(token: IMachineToken): "Active" | "Expired" | "Revoked" {
  if (token.revokedAt) {
    return "Revoked";
  }
  if (token.expiresAt && Date.parse(token.expiresAt) <= Date.now()) {
    return "Expired";
  }
  return "Active";
}

function statusTone(token: IMachineToken): "pass" | "fail" | "ink" {
  const status = statusOf(token);
  return status === "Active" ? "pass" : status === "Revoked" ? "fail" : "ink";
}

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "Never";
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    const [tokenAnswer, integration] = await Promise.all([
      api("GET", "/api/machine-tokens", machineTokensAnswerSchema),
      api("GET", "/api/integrations/mcp", z.object({ url: z.string().url().nullable() })),
    ]);
    tokens.value = tokenAnswer.tokens;
    mcpUrl.value = integration.url;
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not load API keys.";
  } finally {
    loading.value = false;
  }
}

async function createToken(): Promise<void> {
  problem.value = "";
  secret.value = "";
  const parsed = createMachineTokenBodySchema.safeParse({
    name: form.value.name,
    expiresInDays: form.value.expiresInDays ? Number(form.value.expiresInDays) : undefined,
    scopes: form.value.scopes,
  });
  if (!parsed.success) {
    problem.value = parsed.error.issues.map((issue) => issue.message).join(". ");
    return;
  }
  busy.value = true;
  try {
    const answer = await api(
      "POST",
      "/api/machine-tokens",
      machineTokenCreatedAnswerSchema,
      parsed.data,
    );
    secret.value = answer.secret;
    creating.value = false;
    form.value = {
      name: "",
      expiresInDays: "90",
      scopes: ["modules:read", "cases:read", "runs:read"],
    };
    await load();
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not create the API key.";
  } finally {
    busy.value = false;
  }
}

async function revokeToken(token: IMachineToken): Promise<void> {
  if (!window.confirm(`Revoke API key "${token.name}"?`)) {
    return;
  }
  problem.value = "";
  try {
    await api("POST", `/api/machine-tokens/${token.id}/revoke`, machineTokenAnswerSchema, {});
    await load();
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not revoke the API key.";
  }
}

async function copySecret(): Promise<void> {
  try {
    await navigator.clipboard.writeText(secret.value);
    copied.value = true;
  } catch {
    problem.value = "Clipboard access was denied. Select and copy the key manually.";
  }
}

onMounted(load);
</script>

<template>
  <PageHeader
    title="API keys"
    :text="
      me?.role === 'admin'
        ? 'Manage API keys for your team.'
        : 'Create and manage the keys your agents use to connect.'
    "
  >
    <Button @click="creating = true"><Plus /> Create API key</Button>
  </PageHeader>

  <div class="mb-5 grid gap-3 sm:grid-cols-3">
    <Card class="p-4">
      <div class="text-xs font-medium text-ink/50">Active keys</div>
      <div class="mt-1 text-2xl font-semibold">{{ activeTokens.length }}</div>
    </Card>
    <Card class="p-4">
      <div class="text-xs font-medium text-ink/50">Recorded calls</div>
      <div class="mt-1 text-2xl font-semibold">{{ recentUses }}</div>
    </Card>
    <Card class="p-4">
      <div class="text-xs font-medium text-ink/50">Expiring in 30 days</div>
      <div class="mt-1 text-2xl font-semibold" :class="expiringSoon ? 'text-flaky' : ''">
        {{ expiringSoon }}
      </div>
    </Card>
  </div>

  <Card class="mb-5">
    <div class="border-b border-ink/10 px-5 py-4">
      <h2 class="font-semibold">Connect an MCP client</h2>
      <p class="mt-1 text-sm text-ink/55">
        Create a key with only the actions the agent needs, then pick your AI agent and copy its
        setup.
      </p>
    </div>
    <div class="grid gap-6 p-5 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
      <div class="flex flex-col gap-3">
        <div class="text-xs font-medium text-ink/50">MCP endpoint</div>
        <div
          v-if="mcpUrl"
          class="flex items-start gap-2 border border-ink/10 bg-ink/[0.025] px-3 py-2.5"
        >
          <Link2 class="mt-0.5 size-4 shrink-0 text-brand" />
          <code class="min-w-0 break-all text-sm">{{ mcpUrl }}</code>
        </div>
        <div v-else class="flex items-start gap-2.5 border border-flaky/30 bg-flaky/10 px-3 py-2.5">
          <TriangleAlert class="mt-0.5 size-4 shrink-0 text-flaky" />
          <div class="text-sm">
            <div class="font-medium text-ink">Not configured</div>
            <div class="mt-0.5 text-xs leading-relaxed text-ink/60">
              Ask your administrator to set the MCP address.
            </div>
          </div>
        </div>
        <p class="text-xs leading-relaxed text-ink/55">
          Your agent sends the key as a Bearer token. It acts as you, with only the actions you
          allowed.
        </p>
      </div>
      <McpClientConnect :url="mcpUrl" />
    </div>
  </Card>

  <div>
    <Card class="min-w-0">
      <div class="flex items-center gap-3 border-b border-ink/10 px-5 py-4">
        <KeyRound class="size-4 text-brand" />
        <h2 class="font-semibold">{{ me?.role === "admin" ? "Team keys" : "Your keys" }}</h2>
      </div>
      <div
        v-if="problem"
        role="alert"
        class="m-4 border border-fail/20 bg-fail/10 px-3 py-2 text-sm text-fail"
      >
        {{ problem }}
      </div>
      <div v-if="loading" class="px-5 py-10 text-center text-sm text-ink/50">Loading keys…</div>
      <div v-else-if="tokens.length === 0" class="px-5 py-12 text-center">
        <KeyRound class="mx-auto size-6 text-ink/30" />
        <p class="mt-3 font-medium">No API keys yet</p>
        <p class="mt-1 text-sm text-ink/50">Create a key to connect an agent.</p>
      </div>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[640px] text-left text-sm">
          <thead class="border-b border-ink/10 bg-ink/[0.025]">
            <tr class="font-mono text-[11px] uppercase tracking-wide text-ink/45">
              <th class="px-5 py-2.5 font-medium">Key</th>
              <th class="px-4 py-2.5 font-medium">Access</th>
              <th class="px-4 py-2.5 font-medium">Activity</th>
              <th class="px-4 py-2.5 font-medium">Status</th>
              <th class="px-5 py-2.5" />
            </tr>
          </thead>
          <tbody class="divide-y divide-ink/10">
            <tr v-for="token in tokens" :key="token.id" class="align-middle hover:bg-ink/[0.02]">
              <td class="px-5 py-4">
                <div class="font-medium">{{ token.name }}</div>
                <div class="mt-0.5 text-xs text-ink/45">
                  {{ token.userName ?? "You" }}
                </div>
              </td>
              <td class="px-4 py-4">
                <Badge v-if="isFullAccess(token)" tone="brand">Full access</Badge>
                <dl v-else class="grid grid-cols-[64px_auto] gap-x-3 gap-y-1 text-xs">
                  <template v-for="row in accessOf(token)" :key="row.group">
                    <dt class="text-ink/45">{{ row.group }}</dt>
                    <dd :class="row.verbs.length ? 'font-medium text-ink' : 'text-ink/30'">
                      {{ row.verbs.length ? row.verbs.join(" · ") : "No access" }}
                    </dd>
                  </template>
                </dl>
              </td>
              <td class="whitespace-nowrap px-4 py-4 text-xs">
                <div class="font-medium tabular-nums">
                  {{ token.useCount }} {{ token.useCount === 1 ? "call" : "calls" }}
                </div>
                <div class="mt-0.5 text-ink/50" :title="formatDate(token.lastUsedAt)">
                  {{ token.lastUsedAt ? `Used ${ago(token.lastUsedAt)}` : "Never used" }}
                </div>
              </td>
              <td class="whitespace-nowrap px-4 py-4 text-xs">
                <Badge :tone="statusTone(token)">{{ statusOf(token) }}</Badge>
                <div class="mt-1.5 text-ink/50">
                  {{
                    token.expiresAt
                      ? `Expires ${new Date(token.expiresAt).toLocaleDateString()}`
                      : "No expiry"
                  }}
                </div>
              </td>
              <td class="px-5 py-4 text-right">
                <Button
                  v-if="!token.revokedAt"
                  variant="outline"
                  size="sm"
                  @click="revokeToken(token)"
                >
                  <Trash2 /> Revoke
                </Button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  </div>

  <Modal
    v-if="creating"
    title="Create API key"
    text="Give the key only the actions your agent needs."
    @close="creating = false"
  >
    <form class="space-y-4 p-6" @submit.prevent="createToken">
      <div>
        <Label for="key-name">Key name</Label>
        <Input
          id="key-name"
          v-model="form.name"
          placeholder="Claude Code · laptop"
          autocomplete="off"
        />
      </div>
      <div>
        <Label for="key-expiry">Expiration</Label>
        <select
          id="key-expiry"
          v-model="form.expiresInDays"
          class="h-10 w-full border border-ink/15 bg-paper px-3 text-sm"
        >
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
          <option value="365">1 year</option>
          <option value="">Never</option>
        </select>
      </div>
      <fieldset class="space-y-3">
        <legend class="mb-2 text-sm font-medium">Allowed actions</legend>
        <div v-for="group in SCOPE_GROUPS" :key="group.name" class="border border-ink/10 p-3">
          <div class="mb-2 text-xs font-semibold text-ink/60">{{ group.name }}</div>
          <label
            v-for="scope in group.scopes"
            :key="scope"
            class="flex items-center gap-2 py-1 text-sm"
          >
            <input
              v-model="form.scopes"
              type="checkbox"
              :value="scope"
              class="size-4 accent-brand"
            />
            {{ SCOPE_LABELS[scope] }}
          </label>
        </div>
      </fieldset>
      <p
        class="flex gap-2 border border-ink/10 bg-ink/[0.025] p-3 text-xs leading-relaxed text-ink/60"
      >
        <ShieldCheck class="mt-0.5 size-4 shrink-0 text-brand" /> The key is shown once. Start with
        only the actions this agent needs.
      </p>
      <div class="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" @click="creating = false">Cancel</Button>
        <Button type="submit" :disabled="busy || form.scopes.length === 0">
          <Plus /> {{ busy ? "Creating…" : "Create key" }}
        </Button>
      </div>
    </form>
  </Modal>

  <div v-if="secret" class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
    <Card class="max-h-full w-full max-w-2xl overflow-y-auto p-6">
      <h2 class="text-lg font-semibold">Copy your API key</h2>
      <p class="mt-2 text-sm text-ink/60">
        This secret cannot be viewed again. Pick your agent below: its setup already contains the
        key.
      </p>
      <div class="mt-4 flex items-stretch gap-2">
        <code class="min-w-0 flex-1 break-all border border-ink/15 bg-ink/[0.03] p-3 text-sm">{{
          secret
        }}</code>
        <Button variant="outline" class="h-auto" @click="copySecret">
          <Copy /> {{ copied ? "Copied" : "Copy key" }}
        </Button>
      </div>
      <div class="mt-5">
        <McpClientConnect :url="mcpUrl" :api-key="secret" />
      </div>
      <div class="mt-5 flex justify-end">
        <Button
          @click="
            secret = '';
            copied = false;
          "
          >Done</Button
        >
      </div>
    </Card>
  </div>
</template>
