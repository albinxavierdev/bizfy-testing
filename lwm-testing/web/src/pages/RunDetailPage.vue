<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { RouterLink, useRoute } from "vue-router";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  MinusCircle,
  Square,
  Timer,
  TriangleAlert,
  XCircle,
} from "@lucide/vue";
import { okAnswerSchema, runDetailAnswerSchema } from "@shared/api";
import type { IRunRecord } from "@shared/api";
import type { IRunState, IStepState, ITestState } from "@shared/types";
import LiveView from "@/components/LiveView.vue";
import StatusPill from "@/components/StatusPill.vue";
import UserAvatar from "@/components/UserAvatar.vue";
import Button from "@/components/ui/Button.vue";
import { api } from "@/lib/api";
import { ago, duration, when } from "@/lib/format";
import { cn } from "@/lib/utils";

const route = useRoute();
const id = String(route.params.id);
const run = ref<IRunRecord | null>(null);
const state = ref<IRunState | null>(null);
const open = ref<Record<string, boolean>>({});
const tab = ref<"all" | "failed" | "passed">("all");
let timer: number | undefined;

const live = computed(() => run.value?.status === "running");
const tests = computed<ITestState[]>(() => {
  const current = state.value;
  return current ? current.order.flatMap((testId) => current.tests[testId] ?? []) : [];
});
const isBad = (test: ITestState): boolean => ["failed", "timedOut", "flaky"].includes(test.status);
const failing = computed(() => tests.value.filter(isBad));
const visible = computed(() =>
  tests.value.filter((test) =>
    tab.value === "all" ? true : tab.value === "failed" ? isBad(test) : test.status === "passed",
  ),
);
const TABS = computed(() => [
  { id: "all" as const, label: "All", count: tests.value.length },
  { id: "failed" as const, label: "Failed", count: failing.value.length },
  {
    id: "passed" as const,
    label: "Passed",
    count: tests.value.filter((t) => t.status === "passed").length,
  },
]);

/** The test the browser is on now: the live view follows it. */
const watching = computed(() => {
  const running = tests.value.filter(
    (test) => test.status === "running" && test.steps.length + 1 > 0,
  );
  return running.at(-1) ?? null;
});

const counts = computed(() => state.value?.counts);
const total = computed(() => Math.max(counts.value?.total ?? 0, 1));
const tiles = computed(() => [
  { label: "Tests", value: String(counts.value?.total ?? 0), tone: "text-ink" },
  { label: "Passed", value: String(counts.value?.passed ?? 0), tone: "text-pass" },
  { label: "Failed", value: String(counts.value?.failed ?? 0), tone: "text-fail" },
  { label: "Flaky", value: String(counts.value?.flaky ?? 0), tone: "text-flaky" },
  { label: "Duration", value: duration(state.value?.ms ?? null), tone: "text-ink" },
]);

/** Each worker's row of tests across the run: where and how long each ran. */
const lanes = computed(() => {
  const timed = tests.value.filter((test) => test.startedAt);
  if (timed.length === 0) {
    return {
      rows: [] as { lane: number; items: { test: ITestState; left: number; width: number }[] }[],
      seconds: 0,
    };
  }
  const begin = Math.min(...timed.map((test) => new Date(test.startedAt ?? 0).getTime()));
  const end = Math.max(
    ...timed.map(
      (test) => new Date(test.startedAt ?? 0).getTime() + (test.ms ?? Date.now() - begin),
    ),
  );
  const span = Math.max(end - begin, 1);
  const byLane = new Map<number, { test: ITestState; left: number; width: number }[]>();
  for (const test of timed) {
    const start = new Date(test.startedAt ?? 0).getTime();
    const item = {
      test,
      left: ((start - begin) / span) * 100,
      width: Math.max(((test.ms ?? Date.now() - start) / span) * 100, 0.8),
    };
    byLane.set(test.lane ?? 0, [...(byLane.get(test.lane ?? 0) ?? []), item]);
  }
  return {
    rows: [...byLane.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([lane, items]) => ({ lane, items })),
    seconds: Math.round(span / 1000),
  };
});

const slowest = computed(() =>
  tests.value
    .flatMap((test) => test.steps.map((step) => ({ test, step })))
    .filter((entry) => entry.step.ms !== null)
    .sort((a, b) => (b.step.ms ?? 0) - (a.step.ms ?? 0))
    .slice(0, 6),
);
const slowestMs = computed(() => Math.max(slowest.value[0]?.step.ms ?? 1, 1));

const TEST_TONE: Record<string, string> = {
  passed: "bg-pass",
  failed: "bg-fail",
  timedOut: "bg-fail",
  flaky: "bg-flaky",
  running: "bg-brand animate-pulse",
};

function firstError(test: ITestState): string | null {
  return test.errors[0]?.message ?? test.steps.find((step) => step.error)?.error ?? null;
}

const STEP_ICON = {
  passed: [CheckCircle2, "text-pass"],
  failed: [XCircle, "text-fail"],
  running: [Loader2, "text-brand animate-spin"],
  interrupted: [MinusCircle, "text-flaky"],
} as const;

async function load(): Promise<void> {
  const detail = await api("GET", `/api/runs/${id}`, runDetailAnswerSchema);
  run.value = detail.run;
  state.value = detail.state;
  if (!live.value) {
    window.clearInterval(timer);
  }
}

async function stop(): Promise<void> {
  await api("POST", `/api/runs/${id}/stop`, okAnswerSchema, {});
  await load();
}

function toggle(test: ITestState): void {
  open.value[test.testId] = !isOpen(test);
}
function isOpen(test: ITestState): boolean {
  return open.value[test.testId] ?? (isBad(test) || test.status === "running");
}

/** Where a step sits on its test's timeline, as percentages. */
function bar(test: ITestState, step: IStepState): { left: string; width: string } {
  const start = test.startedAt ? new Date(test.startedAt).getTime() : 0;
  const whole = Math.max(test.ms ?? Date.now() - start, 1);
  const left = Math.min(
    Math.max(((new Date(step.startedAt).getTime() - start) / whole) * 100, 0),
    99,
  );
  const width = Math.max(((step.ms ?? 0) / whole) * 100, 1.2);
  return { left: `${left}%`, width: `${Math.min(width, 100 - left)}%` };
}

function shotUrl(test: ITestState): string | null {
  return test.shot
    ? `/api/runs/${id}/shot?path=${encodeURIComponent(test.shot)}&v=${test.shotVersion ?? 0}`
    : null;
}

onMounted(async () => {
  await load();
  if (live.value) {
    timer = window.setInterval(load, 1000);
  }
});
onUnmounted(() => window.clearInterval(timer));
</script>

<template>
  <template v-if="run && state">
    <RouterLink
      to="/runs"
      class="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink/55 hover:text-brand"
    >
      <ArrowLeft class="size-4" /> All runs
    </RouterLink>

    <div class="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="text-[26px] font-semibold tracking-tight">{{ run.scope }}</h1>
          <StatusPill :status="run.status" />
        </div>
        <div class="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-ink/60">
          <span class="inline-flex items-center gap-2"
            ><UserAvatar :name="run.startedByName" /> {{ run.startedByName }}</span
          >
          <span class="inline-flex items-center gap-1.5" :title="when(run.startedAt)"
            ><Clock class="size-4" /> {{ ago(run.startedAt) }}</span
          >
          <span class="inline-flex items-center gap-1.5"
            ><Timer class="size-4" /> {{ duration(state.ms) }}</span
          >
          <span class="font-mono text-xs text-ink/40">{{ run.id }}</span>
        </div>
      </div>
      <Button v-if="live" variant="outline" @click="stop"><Square /> Stop run</Button>
    </div>

    <LiveView
      v-if="live && watching"
      :run-id="id"
      :test="watching"
      :test-number="tests.indexOf(watching) + 1"
      :test-total="tests.length"
    />

    <!-- Outcome: one bar, then the numbers. -->
    <section
      class="mb-6 rounded-card border border-ink/10 bg-paper p-6 shadow-[0_1px_2px_rgba(23,23,43,0.04)]"
    >
      <div class="flex h-2.5 overflow-hidden rounded-full bg-ink/8">
        <span
          class="bg-pass transition-all"
          :style="{ width: `${((counts?.passed ?? 0) / total) * 100}%` }"
        />
        <span
          class="bg-flaky transition-all"
          :style="{ width: `${((counts?.flaky ?? 0) / total) * 100}%` }"
        />
        <span
          class="bg-fail transition-all"
          :style="{ width: `${((counts?.failed ?? 0) / total) * 100}%` }"
        />
        <span
          class="bg-brand/60 animate-pulse transition-all"
          :style="{ width: `${((counts?.running ?? 0) / total) * 100}%` }"
        />
      </div>
      <div class="mt-5 grid grid-cols-2 gap-6 sm:grid-cols-5">
        <div v-for="tile in tiles" :key="tile.label">
          <div class="text-sm text-ink/55">{{ tile.label }}</div>
          <div class="mt-0.5 text-3xl font-semibold tracking-tight" :class="tile.tone">
            {{ tile.value }}
          </div>
        </div>
      </div>
    </section>

    <p
      v-if="run.error"
      class="mb-6 whitespace-pre-wrap rounded-lg border border-fail/20 bg-fail/10 px-4 py-3 font-mono text-xs text-fail"
    >
      {{ run.error }}
    </p>
    <p
      v-else-if="live && tests.length === 0"
      class="mb-6 flex items-center gap-2 text-sm text-ink/55"
    >
      <Loader2 class="size-4 animate-spin text-brand" /> Starting the browser…
    </p>

    <!-- What failed, up front. -->
    <section
      v-if="failing.length"
      class="mb-6 rounded-card border border-fail/20 bg-fail/[0.04] p-5"
    >
      <div class="mb-3 flex items-center gap-2 font-semibold text-fail">
        <TriangleAlert class="size-4" /> What needs a look ({{ failing.length }})
      </div>
      <ul class="space-y-2">
        <li
          v-for="test in failing"
          :key="test.testId"
          class="rounded-lg bg-paper px-4 py-3 text-sm ring-1 ring-fail/15"
        >
          <div class="font-medium">{{ test.title }}</div>
          <div
            v-if="firstError(test)"
            class="mt-1 line-clamp-2 whitespace-pre-wrap font-mono text-xs text-fail/90"
          >
            {{ firstError(test) }}
          </div>
        </li>
      </ul>
    </section>

    <div v-if="tests.length" class="mb-6 grid gap-6 lg:grid-cols-5">
      <section
        class="rounded-card border border-ink/10 bg-paper p-6 shadow-[0_1px_2px_rgba(23,23,43,0.04)] lg:col-span-3"
      >
        <div class="mb-4 flex items-baseline justify-between">
          <h2 class="font-semibold">Timeline</h2>
          <span class="text-xs text-ink/45"
            >each row is a browser worker · {{ lanes.seconds }} s</span
          >
        </div>
        <div class="space-y-2.5">
          <div v-for="row in lanes.rows" :key="row.lane" class="flex items-center gap-3">
            <span class="w-6 text-xs text-ink/40">w{{ row.lane + 1 }}</span>
            <div class="relative h-6 flex-1 rounded-md bg-ink/[0.04]">
              <span
                v-for="item in row.items"
                :key="item.test.testId"
                :title="`${item.test.title} · ${duration(item.test.ms)}`"
                :class="
                  cn(
                    'absolute inset-y-0 border-r border-paper',
                    TEST_TONE[item.test.status] ?? 'bg-ink/20',
                  )
                "
                :style="{ left: `${item.left}%`, width: `${item.width}%` }"
              />
            </div>
          </div>
        </div>
      </section>

      <section
        class="rounded-card border border-ink/10 bg-paper p-6 shadow-[0_1px_2px_rgba(23,23,43,0.04)] lg:col-span-2"
      >
        <h2 class="mb-4 font-semibold">Slowest steps</h2>
        <ul class="space-y-3">
          <li v-for="entry in slowest" :key="entry.step.stepId">
            <div class="flex justify-between gap-3 text-xs">
              <span class="truncate font-mono text-ink/80">{{ entry.step.title }}</span>
              <span class="shrink-0 tabular-nums text-ink/50">{{ duration(entry.step.ms) }}</span>
            </div>
            <div class="mt-1 h-1.5 rounded-full bg-ink/[0.06]">
              <div
                class="h-full rounded-full bg-brand/60"
                :style="{ width: `${((entry.step.ms ?? 0) / slowestMs) * 100}%` }"
              />
            </div>
          </li>
        </ul>
      </section>
    </div>

    <div v-if="tests.length" class="mb-4 flex gap-2">
      <button
        v-for="option in TABS"
        :key="option.id"
        type="button"
        :class="
          cn(
            'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
            tab === option.id
              ? 'border-brand bg-brand/10 text-brand'
              : 'border-ink/15 bg-paper hover:bg-ink/5',
          )
        "
        @click="tab = option.id"
      >
        {{ option.label }} <span class="ml-1 text-ink/40">{{ option.count }}</span>
      </button>
    </div>

    <div class="space-y-3">
      <article
        v-for="test in visible"
        :key="test.testId"
        class="relative overflow-hidden rounded-card border border-ink/10 bg-paper shadow-[0_1px_2px_rgba(23,23,43,0.04)]"
      >
        <span :class="cn('absolute inset-y-0 left-0 w-1', TEST_TONE[test.status] ?? 'bg-ink/20')" />
        <button
          type="button"
          class="flex w-full items-center justify-between gap-4 py-4 pl-6 pr-5 text-left"
          @click="toggle(test)"
        >
          <div class="min-w-0">
            <div class="truncate font-semibold">{{ test.title }}</div>
            <div class="mt-0.5 text-xs text-ink/50">
              {{ test.suite }} · {{ test.steps.length }} steps · {{ duration(test.ms) }}
              <span v-if="test.retry > 0" class="text-flaky"> · retried {{ test.retry }}×</span>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-3">
            <StatusPill :status="test.status" size="sm" />
            <ChevronDown
              :class="cn('size-4 text-ink/40 transition-transform', isOpen(test) && 'rotate-180')"
            />
          </div>
        </button>

        <div v-if="isOpen(test)" class="grid gap-6 border-t border-ink/10 px-6 py-5 lg:grid-cols-5">
          <ol class="space-y-3 lg:col-span-3">
            <li v-for="step in test.steps" :key="step.stepId">
              <div class="flex items-center gap-2.5 text-sm">
                <component
                  :is="STEP_ICON[step.status][0]"
                  :class="cn('size-4 shrink-0', STEP_ICON[step.status][1])"
                />
                <span class="min-w-0 flex-1 truncate font-mono text-[13px]">{{ step.title }}</span>
                <span class="shrink-0 text-xs tabular-nums text-ink/50">{{
                  duration(step.ms)
                }}</span>
              </div>
              <div class="ml-6 mt-1.5 h-1 rounded-full bg-ink/[0.06]">
                <div
                  class="relative h-full rounded-full"
                  :class="
                    step.status === 'failed'
                      ? 'bg-fail'
                      : step.status === 'running'
                        ? 'bg-brand'
                        : 'bg-pass/70'
                  "
                  :style="bar(test, step)"
                />
              </div>
              <pre
                v-if="step.error"
                class="ml-6 mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-fail/5 p-3 font-mono text-xs text-fail"
                >{{ step.error }}</pre>
            </li>
          </ol>
          <div class="lg:col-span-2">
            <div class="mb-2 text-xs font-medium text-ink/50">Last screenshot</div>
            <img
              v-if="shotUrl(test)"
              :src="shotUrl(test) ?? ''"
              alt="Screenshot of the last step"
              class="w-full rounded-lg border border-ink/10"
            />
            <div
              v-else
              class="grid h-32 place-items-center rounded-lg bg-ink/[0.03] text-xs text-ink/40"
            >
              No screenshot
            </div>
          </div>
        </div>
      </article>
    </div>
  </template>
</template>
