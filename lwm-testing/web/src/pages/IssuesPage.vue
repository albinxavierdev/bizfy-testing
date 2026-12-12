<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { Bug, Layers, MessageSquare, RotateCcw, Search } from "@lucide/vue";
import { issuesAnswerSchema, modulesAnswerSchema } from "@shared/api";
import type { IIssue, IModule, TIssueStatus } from "@shared/api";
import EmptyState from "@/components/EmptyState.vue";
import IssueStatusPill from "@/components/IssueStatusPill.vue";
import PageHeader from "@/components/PageHeader.vue";
import SeverityTag from "@/components/SeverityTag.vue";
import UserAvatar from "@/components/UserAvatar.vue";
import Input from "@/components/ui/Input.vue";
import { api } from "@/lib/api";
import { ago, when } from "@/lib/format";
import { ISSUE_STATUS_HINT, ISSUE_STATUS_LABEL, SEVERITY_STRIPE } from "@/lib/issues";
import { cn } from "@/lib/utils";

const route = useRoute();
const router = useRouter();
const issues = ref<IIssue[]>([]);
const modules = ref<IModule[]>([]);
const counts = ref({ open: 0, fixed: 0, closed: 0 });
const loaded = ref(false);
const search = ref("");

const status = computed<TIssueStatus | "">(() => {
  const value = route.query.status;
  return value === "open" || value === "fixed" || value === "closed" ? value : "";
});
const moduleId = computed(() => (typeof route.query.module === "string" ? route.query.module : ""));

const TABS: { id: TIssueStatus; accent: string }[] = [
  { id: "open", accent: "bg-fail" },
  { id: "fixed", accent: "bg-brand" },
  { id: "closed", accent: "bg-pass" },
];

async function load(): Promise<void> {
  const query = new URLSearchParams();
  if (status.value) {
    query.set("status", status.value);
  }
  if (moduleId.value) {
    query.set("moduleId", moduleId.value);
  }
  if (search.value.trim()) {
    query.set("search", search.value.trim());
  }
  const answer = await api("GET", `/api/issues?${query.toString()}`, issuesAnswerSchema);
  issues.value = answer.issues;
  counts.value = answer.counts;
  loaded.value = true;
}

async function go(next: { status?: string; module?: string }): Promise<void> {
  const query: Record<string, string> = {};
  const nextStatus = "status" in next ? next.status : status.value;
  const nextModule = "module" in next ? next.module : moduleId.value;
  if (nextStatus) {
    query.status = nextStatus;
  }
  if (nextModule) {
    query.module = nextModule;
  }
  await router.replace({ path: "/issues", query });
}

let debounce: number | undefined;
watch(search, () => {
  window.clearTimeout(debounce);
  debounce = window.setTimeout(() => void load(), 250);
});
watch(
  () => route.fullPath,
  () => void load(),
);
onMounted(async () => {
  modules.value = (await api("GET", "/api/modules", modulesAnswerSchema)).modules;
  await load();
});
</script>

<template>
  <PageHeader
    title="Open issues"
    text="Failed tests the team has reported. An admin fixes them, the team retests, and the whole history is kept."
  />

  <!-- The three states are the filter and the summary at once. -->
  <div class="mb-6 grid gap-px border border-ink/10 bg-ink/10 sm:grid-cols-3">
    <button
      v-for="tab in TABS"
      :key="tab.id"
      type="button"
      :class="
        cn(
          'relative bg-paper px-5 py-4 text-left transition-colors hover:bg-ink/[0.02]',
          status === tab.id && 'bg-brand/[0.04]',
        )
      "
      @click="go({ status: status === tab.id ? '' : tab.id })"
    >
      <span
        :class="
          cn('absolute inset-x-0 top-0 h-[3px]', tab.accent, status !== tab.id && 'opacity-40')
        "
      />
      <div class="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/50">
        {{ ISSUE_STATUS_LABEL[tab.id] }}
      </div>
      <div class="mt-1 text-[32px] font-normal leading-none tracking-tight">
        {{ counts[tab.id] }}
      </div>
      <div class="mt-2 text-xs text-ink/50">{{ ISSUE_STATUS_HINT[tab.id] }}</div>
    </button>
  </div>

  <section class="border border-ink/10 bg-paper">
    <div class="flex flex-wrap items-center gap-3 border-b border-ink/10 px-5 py-3">
      <div class="relative w-full max-w-xs">
        <Search
          class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40"
        />
        <Input v-model="search" placeholder="Search title or test case" class="pl-9" />
      </div>
      <select
        :value="moduleId"
        class="h-9 border border-ink/15 bg-paper px-3 text-[13px] text-ink/80 focus-visible:border-brand focus-visible:outline-none"
        aria-label="Filter by module"
        @change="go({ module: ($event.target as HTMLSelectElement).value })"
      >
        <option value="">All modules</option>
        <option v-for="module in modules" :key="module.id" :value="module.id">
          {{ module.name }}
        </option>
      </select>
      <span class="ml-auto font-mono text-[11px] uppercase tracking-wide text-ink/40">
        {{ issues.length }} {{ issues.length === 1 ? "issue" : "issues" }}
      </span>
    </div>

    <RouterLink
      v-for="issue in issues"
      :key="issue.id"
      :to="`/issues/${issue.id}`"
      class="group relative grid items-center gap-x-4 gap-y-1 border-b border-ink/10 py-4 pl-6 pr-5 transition-colors last:border-b-0 hover:bg-brand/[0.03] md:grid-cols-[minmax(0,3fr)_minmax(0,1.2fr)_auto]"
    >
      <span :class="cn('absolute inset-y-0 left-0 w-[3px]', SEVERITY_STRIPE[issue.severity])" />
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <span class="font-mono text-xs text-ink/40">#{{ issue.number }}</span>
          <span class="line-clamp-1 font-medium group-hover:text-brand">{{ issue.title }}</span>
        </div>
        <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink/50">
          <span class="inline-flex items-center gap-1"
            ><Layers class="size-3.5" />{{ issue.moduleName }}</span
          >
          <span class="line-clamp-1">{{ issue.caseName }}</span>
          <span v-if="issue.reopenCount > 0" class="inline-flex items-center gap-1 text-flaky">
            <RotateCcw class="size-3.5" />reopened {{ issue.reopenCount }}×
          </span>
          <span v-if="issue.commentCount > 0" class="inline-flex items-center gap-1">
            <MessageSquare class="size-3.5" />{{ issue.commentCount }}
          </span>
        </div>
      </div>
      <div class="flex items-center gap-2 text-xs text-ink/55" :title="when(issue.createdAt)">
        <UserAvatar :name="issue.reportedByName" />
        <span class="min-w-0">
          <span class="block truncate">{{ issue.reportedByName }}</span>
          <span class="block text-ink/40">{{ ago(issue.createdAt) }}</span>
        </span>
      </div>
      <div class="flex items-center gap-4 md:justify-end">
        <SeverityTag :severity="issue.severity" />
        <IssueStatusPill :status="issue.status" size="sm" />
      </div>
    </RouterLink>

    <p v-if="loaded && issues.length === 0" class="px-5 py-12 text-center text-sm text-ink/50">
      {{ status === "open" ? "Nothing is open. Nice." : "No issues match." }}
    </p>
  </section>

  <EmptyState
    v-if="loaded && counts.open + counts.fixed + counts.closed === 0 && !search && !moduleId"
    class="mt-6"
    :icon="Bug"
    title="No issues reported yet"
    text="When a test fails and the cause is a real problem, open its test case and choose Report issue."
  />
</template>
