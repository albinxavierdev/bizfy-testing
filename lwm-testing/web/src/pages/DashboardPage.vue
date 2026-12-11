<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { ArrowRight, Bot, Bug, CheckCircle2, Plus, ShieldCheck, Wrench } from "@lucide/vue";
import { dashboardAnswerSchema } from "@shared/api";
import type { IDashboard } from "@shared/api";
import IssueStatusPill from "@/components/IssueStatusPill.vue";
import SeverityTag from "@/components/SeverityTag.vue";
import StatusPill from "@/components/StatusPill.vue";
import UserAvatar from "@/components/UserAvatar.vue";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago, span, when } from "@/lib/format";
import { EVENT_LABEL, SEVERITY_STRIPE } from "@/lib/issues";
import { cn } from "@/lib/utils";

const { user } = useAuth();
const data = ref<IDashboard | null>(null);
const isAdmin = computed(() => user.value?.role === "admin");
let timer: number | undefined;

const greeting = computed(() => {
  const hour = new Date().getHours();
  const part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  return `Good ${part}, ${(user.value?.name ?? "").split(" ")[0]}`;
});

async function load(): Promise<void> {
  data.value = await api("GET", "/api/dashboard", dashboardAnswerSchema);
}

const trendMax = computed(() =>
  Math.max(1, ...(data.value?.trend ?? []).map((day) => day.passed + day.failed)),
);
const trendTotals = computed(() => ({
  passed: (data.value?.trend ?? []).reduce((sum, day) => sum + day.passed, 0),
  failed: (data.value?.trend ?? []).reduce((sum, day) => sum + day.failed, 0),
}));

function dayLabel(day: string): string {
  return new Date(`${day}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
function percent(part: number, whole: number): string {
  return whole === 0 ? "0%" : `${(part / whole) * 100}%`;
}

const kpis = computed(() => {
  const totals = data.value?.totals;
  if (!totals) {
    return [];
  }
  return [
    {
      label: "Pass rate · 7 days",
      value: totals.passRate7d === null ? "–" : `${Math.round(totals.passRate7d * 100)}%`,
      note: `${totals.runs7d} ${totals.runs7d === 1 ? "run" : "runs"} this week`,
      accent: "bg-pass",
      to: "/runs",
    },
    {
      label: "Failing test cases",
      value: String(totals.failingCases),
      note: `${totals.cases} cases in ${totals.modules} modules`,
      accent: totals.failingCases > 0 ? "bg-fail" : "bg-pass",
      to: "/tests",
    },
    {
      label: "Open issues",
      value: String(totals.openIssues),
      note: "Waiting for an admin fix",
      accent: totals.openIssues > 0 ? "bg-fail" : "bg-pass",
      to: "/issues?status=open",
    },
    {
      label: "Ready to retest",
      value: String(totals.readyToRetest),
      note:
        totals.neverRunCases > 0
          ? `${totals.neverRunCases} cases never run`
          : "Fixed, needs a team member",
      accent: "bg-brand",
      to: "/issues?status=fixed",
    },
  ];
});

onMounted(async () => {
  await load();
  timer = window.setInterval(() => void load(), 30_000);
});
onUnmounted(() => window.clearInterval(timer));
</script>

<template>
  <div v-if="data">
    <!-- Header -->
    <div class="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/40">
          {{ isAdmin ? "Admin overview" : "Team overview" }} ·
          {{
            new Date().toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })
          }}
        </p>
        <h1 class="mt-1 text-[32px] font-normal leading-tight tracking-tight">{{ greeting }}</h1>
        <p class="mt-2 max-w-2xl text-[15px] text-ink/55">
          <template v-if="isAdmin">
            {{ data.totals.openIssues }}
            {{ data.totals.openIssues === 1 ? "issue is" : "issues are" }} waiting for a fix and
            {{ data.totals.readyToRetest }}
            {{ data.totals.readyToRetest === 1 ? "is" : "are" }} waiting for a retest.
          </template>
          <template v-else>
            {{ data.totals.readyToRetest }}
            {{ data.totals.readyToRetest === 1 ? "issue is" : "issues are" }} ready for you to
            retest. You have {{ data.mine.reportedOpen }} open
            {{ data.mine.reportedOpen === 1 ? "report" : "reports" }}.
          </template>
        </p>
      </div>
      <div class="flex gap-2">
        <RouterLink
          to="/issues"
          class="inline-flex h-9 items-center gap-2 border border-ink/15 bg-paper px-4 text-sm font-medium hover:bg-ink/[0.03]"
        >
          <Bug class="size-4" /> Open issues
        </RouterLink>
        <RouterLink
          to="/tests/new"
          class="inline-flex h-9 items-center gap-2 bg-brand px-4 text-sm font-medium text-paper hover:bg-brand/90"
        >
          <Plus class="size-4" /> New test case
        </RouterLink>
      </div>
    </div>

    <!-- Headline numbers -->
    <div class="mb-6 grid gap-px border border-ink/10 bg-ink/10 sm:grid-cols-2 xl:grid-cols-4">
      <RouterLink
        v-for="kpi in kpis"
        :key="kpi.label"
        :to="kpi.to"
        class="group relative bg-paper px-5 py-4 transition-colors hover:bg-brand/[0.03]"
      >
        <span :class="cn('absolute inset-x-0 top-0 h-[3px]', kpi.accent)" />
        <div
          class="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.08em] text-ink/50"
        >
          {{ kpi.label }}
          <ArrowRight class="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
        </div>
        <div class="mt-2 text-[36px] font-normal leading-none tracking-tight">{{ kpi.value }}</div>
        <div class="mt-2 text-xs text-ink/50">{{ kpi.note }}</div>
      </RouterLink>
    </div>

    <div class="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <!-- Trend -->
      <section class="border border-ink/10 bg-paper">
        <header class="flex items-center justify-between border-b border-ink/10 px-5 py-3">
          <h2 class="text-sm font-semibold">Results, last 14 days</h2>
          <div class="flex items-center gap-4 text-xs text-ink/55">
            <span class="inline-flex items-center gap-1.5"
              ><span class="size-2 bg-pass" />Passed {{ trendTotals.passed }}</span
            >
            <span class="inline-flex items-center gap-1.5"
              ><span class="size-2 bg-fail" />Failed {{ trendTotals.failed }}</span
            >
          </div>
        </header>
        <div class="px-5 pb-4 pt-6">
          <div class="flex h-44 items-end gap-1.5 border-b border-ink/10">
            <div
              v-for="day in data.trend"
              :key="day.day"
              class="group relative flex h-full flex-1 flex-col justify-end"
              :title="`${dayLabel(day.day)}: ${day.passed} passed, ${day.failed} failed`"
            >
              <div
                class="flex w-full flex-col justify-end"
                :style="{ height: percent(day.passed + day.failed, trendMax) }"
              >
                <div
                  class="bg-fail"
                  :style="{ height: percent(day.failed, day.passed + day.failed) }"
                />
                <div
                  class="bg-pass/80 group-hover:bg-pass"
                  :style="{ height: percent(day.passed, day.passed + day.failed) }"
                />
              </div>
            </div>
          </div>
          <div class="mt-2 flex gap-1.5 font-mono text-[10px] text-ink/40">
            <span v-for="(day, index) in data.trend" :key="day.day" class="flex-1 text-center">
              {{ index % 2 === 0 ? dayLabel(day.day).replace(/ /g, " ") : "" }}
            </span>
          </div>
        </div>
      </section>

      <!-- Role-aware queue -->
      <section class="border border-ink/10 bg-paper">
        <header class="flex items-center justify-between border-b border-ink/10 px-5 py-3">
          <h2 class="flex items-center gap-2 text-sm font-semibold">
            <component
              :is="data.queue.kind === 'fix' ? Wrench : CheckCircle2"
              class="size-4 text-brand"
            />
            {{ data.queue.kind === "fix" ? "Needs your fix" : "Ready for you to retest" }}
          </h2>
          <RouterLink
            :to="`/issues?status=${data.queue.kind === 'fix' ? 'open' : 'fixed'}`"
            class="text-xs font-medium text-brand"
            >View all</RouterLink
          >
        </header>
        <RouterLink
          v-for="issue in data.queue.issues"
          :key="issue.id"
          :to="`/issues/${issue.id}`"
          class="group relative block border-b border-ink/10 py-3 pl-5 pr-4 transition-colors last:border-b-0 hover:bg-brand/[0.03]"
        >
          <span :class="cn('absolute inset-y-0 left-0 w-[3px]', SEVERITY_STRIPE[issue.severity])" />
          <div class="flex items-center gap-2">
            <span class="font-mono text-xs text-ink/40">#{{ issue.number }}</span>
            <span class="line-clamp-1 text-sm font-medium group-hover:text-brand">{{
              issue.title
            }}</span>
          </div>
          <div class="mt-1 flex items-center gap-3 text-xs text-ink/50">
            <span class="truncate">{{ issue.moduleName }} · {{ issue.caseName }}</span>
            <SeverityTag :severity="issue.severity" class="ml-auto shrink-0" />
          </div>
        </RouterLink>
        <div
          v-if="data.queue.issues.length === 0"
          class="flex flex-col items-center px-5 py-12 text-center"
        >
          <CheckCircle2 class="size-7 text-pass" :stroke-width="1.5" />
          <p class="mt-3 text-sm font-medium">All clear</p>
          <p class="mt-1 text-xs text-ink/50">
            {{
              data.queue.kind === "fix"
                ? "No open issues are waiting for a fix."
                : "Nothing is waiting for a retest."
            }}
          </p>
        </div>
      </section>
    </div>

    <div class="mt-6 grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <!-- Module health -->
      <section class="border border-ink/10 bg-paper">
        <header class="flex items-center justify-between border-b border-ink/10 px-5 py-3">
          <h2 class="text-sm font-semibold">Module health</h2>
          <RouterLink to="/modules" class="text-xs font-medium text-brand">All modules</RouterLink>
        </header>
        <RouterLink
          v-for="module in data.modules"
          :key="module.id"
          :to="`/tests?module=${module.id}`"
          class="grid items-center gap-x-4 border-b border-ink/10 px-5 py-3.5 transition-colors last:border-b-0 hover:bg-brand/[0.03] md:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_auto]"
        >
          <div class="min-w-0">
            <div class="truncate text-sm font-medium">{{ module.name }}</div>
            <div class="text-xs text-ink/50">
              {{ module.cases }} {{ module.cases === 1 ? "case" : "cases" }}
            </div>
          </div>
          <div
            class="flex h-2 w-full overflow-hidden bg-ink/10"
            :title="`${module.passing} passing, ${module.failing} failing, ${module.neverRun} not run`"
          >
            <div class="bg-pass" :style="{ width: percent(module.passing, module.cases) }" />
            <div class="bg-fail" :style="{ width: percent(module.failing, module.cases) }" />
          </div>
          <div class="flex items-center justify-end gap-3 font-mono text-[11px] text-ink/55">
            <span class="text-pass">{{ module.passing }} ok</span>
            <span :class="module.failing ? 'text-fail' : ''">{{ module.failing }} failing</span>
            <span v-if="module.openIssues" class="inline-flex items-center gap-1 text-fail"
              ><Bug class="size-3" />{{ module.openIssues }}</span
            >
          </div>
        </RouterLink>
        <p v-if="data.modules.length === 0" class="px-5 py-10 text-center text-sm text-ink/50">
          No modules yet.
        </p>
      </section>

      <!-- Failing now -->
      <section class="border border-ink/10 bg-paper">
        <header class="flex items-center justify-between border-b border-ink/10 px-5 py-3">
          <h2 class="text-sm font-semibold">Failing right now</h2>
          <span class="font-mono text-[11px] text-ink/40"
            >{{ data.totals.failingCases }} total</span
          >
        </header>
        <RouterLink
          v-for="item in data.failing"
          :key="item.caseId"
          :to="`/tests/${item.caseId}`"
          class="group block border-b border-ink/10 px-5 py-3 transition-colors last:border-b-0 hover:bg-brand/[0.03]"
        >
          <div class="line-clamp-1 text-sm font-medium group-hover:text-brand">{{ item.name }}</div>
          <div class="mt-1 flex items-center gap-3 text-xs text-ink/50">
            <span>{{ item.moduleName }}</span>
            <span :title="when(item.failedAt)">failed {{ ago(item.failedAt) }}</span>
            <span v-if="item.openIssues" class="ml-auto inline-flex items-center gap-1 text-fail"
              ><Bug class="size-3" />reported</span
            >
            <span v-else class="ml-auto text-flaky">not reported yet</span>
          </div>
        </RouterLink>
        <div
          v-if="data.failing.length === 0"
          class="flex flex-col items-center px-5 py-12 text-center"
        >
          <CheckCircle2 class="size-7 text-pass" :stroke-width="1.5" />
          <p class="mt-3 text-sm font-medium">Everything passes</p>
        </div>
      </section>
    </div>

    <div class="mt-6 grid gap-6 xl:grid-cols-2">
      <!-- Recent runs -->
      <section class="border border-ink/10 bg-paper">
        <header class="flex items-center justify-between border-b border-ink/10 px-5 py-3">
          <h2 class="text-sm font-semibold">Recent runs</h2>
          <RouterLink to="/runs" class="text-xs font-medium text-brand">All runs</RouterLink>
        </header>
        <RouterLink
          v-for="run in data.recentRuns"
          :key="run.id"
          :to="`/runs/${run.id}`"
          class="flex items-center gap-4 border-b border-ink/10 px-5 py-3 transition-colors last:border-b-0 hover:bg-brand/[0.03]"
        >
          <StatusPill :status="run.status" size="sm" />
          <span class="min-w-0 flex-1 truncate text-sm">{{ run.scope }}</span>
          <span class="hidden items-center gap-2 text-xs text-ink/50 sm:flex"
            ><UserAvatar :name="run.startedByName" />{{ run.startedByName }}</span
          >
          <span
            class="w-16 text-right font-mono text-[11px] text-ink/40"
            :title="when(run.startedAt)"
            >{{ span(run.startedAt, run.endedAt) }}</span
          >
        </RouterLink>
        <p v-if="data.recentRuns.length === 0" class="px-5 py-10 text-center text-sm text-ink/50">
          No runs yet.
        </p>
      </section>

      <!-- Activity -->
      <section class="border border-ink/10 bg-paper">
        <header class="border-b border-ink/10 px-5 py-3">
          <h2 class="text-sm font-semibold">Issue activity</h2>
        </header>
        <RouterLink
          v-for="(item, index) in data.activity"
          :key="index"
          :to="`/issues/${item.issueId}`"
          class="flex items-start gap-3 border-b border-ink/10 px-5 py-3 transition-colors last:border-b-0 hover:bg-brand/[0.03]"
        >
          <UserAvatar :name="item.actorName" />
          <div class="min-w-0 flex-1 text-sm">
            <p class="leading-5">
              <span class="mr-1.5 font-medium">{{ item.actorName }}</span>
              <Bot
                v-if="item.actorType === 'agent'"
                class="mr-1.5 inline size-3.5 text-ink/40"
                aria-label="via AI agent"
              />
              <span class="text-ink/60">{{ EVENT_LABEL[item.kind] }}</span>
            </p>
            <p class="line-clamp-1 text-xs text-ink/50">
              #{{ item.issueNumber }} {{ item.issueTitle }}
            </p>
          </div>
          <span class="shrink-0 text-xs text-ink/40" :title="when(item.createdAt)">{{
            ago(item.createdAt)
          }}</span>
        </RouterLink>
        <p v-if="data.activity.length === 0" class="px-5 py-10 text-center text-sm text-ink/50">
          No issue activity yet.
        </p>
      </section>
    </div>

    <!-- Admin only -->
    <section
      v-if="data.admin"
      class="mt-6 grid gap-px border border-ink/10 bg-ink/10 sm:grid-cols-3"
    >
      <RouterLink to="/admin" class="bg-paper px-5 py-4 hover:bg-brand/[0.03]">
        <div
          class="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink/50"
        >
          <ShieldCheck class="size-3.5" />Active members
        </div>
        <div class="mt-1 text-2xl">{{ data.admin.members }}</div>
      </RouterLink>
      <RouterLink to="/api-keys" class="bg-paper px-5 py-4 hover:bg-brand/[0.03]">
        <div class="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/50">
          Active API keys
        </div>
        <div class="mt-1 text-2xl">{{ data.admin.activeKeys }}</div>
      </RouterLink>
      <RouterLink to="/activity-logs" class="bg-paper px-5 py-4 hover:bg-brand/[0.03]">
        <div
          class="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink/50"
        >
          <Bot class="size-3.5" />AI agent actions · 7 days
        </div>
        <div class="mt-1 text-2xl">{{ data.admin.agentActions7d }}</div>
      </RouterLink>
    </section>
  </div>
</template>
