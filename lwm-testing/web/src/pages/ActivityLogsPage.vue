<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ChevronDown, ChevronRight, RefreshCw, Search } from "@lucide/vue";
import { auditEventsAnswerSchema, usersAnswerSchema } from "@shared/api";
import type { IAuditEvent, IUser } from "@shared/api";
import PageHeader from "@/components/PageHeader.vue";
import Badge from "@/components/ui/Badge.vue";
import Button from "@/components/ui/Button.vue";
import Card from "@/components/ui/Card.vue";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const { can } = useAuth();
const events = ref<IAuditEvent[]>([]);
const users = ref<IUser[]>([]);
const search = ref("");
const outcome = ref("");
const actorId = ref("");
const offset = ref(0);
const total = ref(0);
const loading = ref(true);
const problem = ref("");
const expandedId = ref<string | null>(null);
const pageSize = 50;
const isAdmin = computed(() => can("admin"));
const hasPrevious = computed(() => offset.value > 0);
const hasNext = computed(() => offset.value + events.value.length < total.value);

function formatDate(value: string): string {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function toggleExpanded(event: IAuditEvent): void {
  expandedId.value = expandedId.value === event.id ? null : event.id;
}

async function load(): Promise<void> {
  loading.value = true;
  problem.value = "";
  const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset.value) });
  if (search.value.trim()) {
    params.set("search", search.value.trim());
  }
  if (outcome.value) {
    params.set("outcome", outcome.value);
  }
  if (isAdmin.value && actorId.value) {
    params.set("actorId", actorId.value);
  }
  try {
    const answer = await api(
      "GET",
      `/api/audit-events?${params.toString()}`,
      auditEventsAnswerSchema,
    );
    events.value = answer.events;
    total.value = answer.total;
    expandedId.value = null;
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not load activity logs.";
  } finally {
    loading.value = false;
  }
}

async function applyFilters(): Promise<void> {
  offset.value = 0;
  await load();
}

async function page(direction: -1 | 1): Promise<void> {
  offset.value = Math.max(0, offset.value + direction * pageSize);
  await load();
}

onMounted(async () => {
  if (isAdmin.value) {
    try {
      users.value = (await api("GET", "/api/users", usersAnswerSchema)).users;
    } catch (error) {
      problem.value = error instanceof ApiError ? error.message : "Could not load team members.";
    }
  }
  await load();
});
</script>

<template>
  <PageHeader
    title="Activity logs"
    :text="
      isAdmin
        ? 'Review activity across your team.'
        : 'Review activity from your account and API keys.'
    "
  />

  <Card>
    <form
      class="flex flex-wrap items-center gap-3 border-b border-ink/10 px-4 py-3"
      @submit.prevent="applyFilters"
    >
      <label class="relative min-w-[220px] flex-1">
        <Search class="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40" />
        <input
          v-model="search"
          type="search"
          placeholder="Search action, person, key or resource"
          class="h-9 w-full border border-ink/15 bg-paper pl-9 pr-3 text-sm placeholder:text-ink/35 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20"
        />
      </label>
      <select
        v-model="outcome"
        class="h-9 border border-ink/15 bg-paper px-3 text-sm"
        aria-label="Filter by result"
      >
        <option value="">All results</option>
        <option value="success">Success</option>
        <option value="failed">Failed</option>
      </select>
      <select
        v-if="isAdmin"
        v-model="actorId"
        class="h-9 max-w-56 border border-ink/15 bg-paper px-3 text-sm"
        aria-label="Filter by team member"
      >
        <option value="">All team members</option>
        <option v-for="member in users" :key="member.id" :value="member.id">
          {{ member.name }}
        </option>
      </select>
      <Button type="submit" variant="outline" size="sm"><Search /> Search</Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        title="Refresh logs"
        aria-label="Refresh logs"
        @click="load"
      >
        <RefreshCw />
      </Button>
    </form>

    <p
      v-if="problem"
      role="alert"
      class="m-4 border border-fail/20 bg-fail/10 px-3 py-2 text-sm text-fail"
    >
      {{ problem }}
    </p>
    <div v-if="loading" class="px-5 py-12 text-center text-sm text-ink/50">Loading activity…</div>
    <div v-else-if="events.length === 0" class="px-5 py-12 text-center">
      <p class="font-medium">No activity found</p>
      <p class="mt-1 text-sm text-ink/50">
        Try changing the filters or check back after an action is recorded.
      </p>
    </div>
    <div v-else class="overflow-x-auto">
      <table class="w-full min-w-[920px] text-left text-sm">
        <thead class="bg-ink/[0.025] text-[11px] uppercase tracking-wide text-ink/45">
          <tr>
            <th class="w-9 px-3 py-3" />
            <th class="px-3 py-3 font-semibold">Date &amp; time</th>
            <th class="px-3 py-3 font-semibold">User action</th>
            <th class="px-3 py-3 font-semibold">Source</th>
            <th class="px-3 py-3 font-semibold">User / key</th>
            <th class="px-3 py-3 font-semibold">Item</th>
            <th class="px-3 py-3 font-semibold">Result</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-ink/10">
          <template v-for="event in events" :key="event.id">
            <tr class="cursor-pointer hover:bg-ink/[0.02]" @click="toggleExpanded(event)">
              <td class="px-3 py-3 text-ink/40">
                <ChevronDown v-if="expandedId === event.id" class="size-4" />
                <ChevronRight v-else class="size-4" />
              </td>
              <td class="whitespace-nowrap px-3 py-3 text-xs text-ink/60">
                {{ formatDate(event.createdAt) }}
              </td>
              <td class="px-3 py-3">
                <span class="font-medium">{{ event.action }}</span>
              </td>
              <td class="px-3 py-3 text-xs text-ink/60">{{ event.source ?? event.actorType }}</td>
              <td class="px-3 py-3">
                <div class="font-medium">{{ event.actorName }}</div>
                <div class="text-xs text-ink/45">
                  {{ event.machineTokenName ?? event.actorEmail ?? "System" }}
                </div>
              </td>
              <td class="px-3 py-3">
                <div class="font-medium">{{ event.resourceType }}</div>
                <div class="max-w-40 truncate text-xs text-ink/45">
                  {{ event.resourceId ?? "—" }}
                </div>
              </td>
              <td class="px-3 py-3">
                <Badge :tone="event.outcome === 'success' ? 'pass' : 'fail'">{{
                  event.outcome
                }}</Badge>
              </td>
            </tr>
            <tr v-if="expandedId === event.id" class="bg-ink/[0.02]">
              <td colspan="7" class="px-5 py-4">
                <dl class="grid gap-x-8 gap-y-3 text-xs sm:grid-cols-2 xl:grid-cols-4">
                  <div>
                    <dt class="text-ink/45">Actor type</dt>
                    <dd class="mt-1 font-medium">{{ event.actorType }}</dd>
                  </div>
                  <div>
                    <dt class="text-ink/45">Email / role</dt>
                    <dd class="mt-1 font-medium">
                      {{ event.actorEmail ?? "—" }} · {{ event.actorRole ?? "—" }}
                    </dd>
                  </div>
                  <div>
                    <dt class="text-ink/45">Request ID</dt>
                    <dd class="mt-1 break-all font-mono">{{ event.requestId ?? "—" }}</dd>
                  </div>
                  <div>
                    <dt class="text-ink/45">Resource ID</dt>
                    <dd class="mt-1 break-all font-mono">{{ event.resourceId ?? "—" }}</dd>
                  </div>
                  <div>
                    <dt class="text-ink/45">Duration</dt>
                    <dd class="mt-1 font-medium">{{ event.durationMs }} ms</dd>
                  </div>
                  <div class="sm:col-span-2 xl:col-span-4">
                    <dt class="text-ink/45">Client</dt>
                    <dd class="mt-1 break-words">{{ event.userAgent ?? "Not recorded" }}</dd>
                  </div>
                </dl>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <div
      class="flex items-center justify-between border-t border-ink/10 px-4 py-3 text-xs text-ink/55"
    >
      <span>{{
        total ? `${offset + 1}–${Math.min(offset + events.length, total)} of ${total}` : "0 entries"
      }}</span>
      <div class="flex gap-2">
        <button
          type="button"
          class="border border-ink/15 px-3 py-1.5 hover:bg-ink/5 disabled:opacity-40"
          :disabled="!hasPrevious || loading"
          @click="page(-1)"
        >
          Previous
        </button>
        <button
          type="button"
          class="border border-ink/15 px-3 py-1.5 hover:bg-ink/5 disabled:opacity-40"
          :disabled="!hasNext || loading"
          @click="page(1)"
        >
          Next
        </button>
      </div>
    </div>
  </Card>
</template>
