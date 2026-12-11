<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { ChevronRight, Clock, Play, Search, Timer } from "@lucide/vue";
import { RouterLink } from "vue-router";
import { runsAnswerSchema } from "@shared/api";
import type { IRunRecord } from "@shared/api";
import EmptyState from "@/components/EmptyState.vue";
import PageHeader from "@/components/PageHeader.vue";
import StatusPill from "@/components/StatusPill.vue";
import UserAvatar from "@/components/UserAvatar.vue";
import Card from "@/components/ui/Card.vue";
import { api } from "@/lib/api";
import { ago, avatarStyle, initials, span, when } from "@/lib/format";
import { cn } from "@/lib/utils";

const runs = ref<IRunRecord[]>([]);
const loaded = ref(false);
const filter = ref("all");
let timer: number | undefined;

const FILTERS = [
  { id: "all", label: "All" },
  { id: "running", label: "Running" },
  { id: "passed", label: "Passed" },
  { id: "failed", label: "Failed" },
];
const BAR: Record<string, string> = {
  passed: "bg-pass",
  failed: "bg-fail",
  error: "bg-fail",
  running: "bg-brand",
  interrupted: "bg-flaky",
};
const query = ref("");

function moduleOf(scope: string): string {
  return scope.split(/\s[>›]\s/)[0] ?? scope;
}
function caseOf(scope: string): string {
  return scope
    .split(/\s[>›]\s/)
    .slice(1)
    .join(" › ");
}
function dayLabel(iso: string): string {
  const days = Math.floor(
    (new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000,
  );
  if (days <= 0) {
    return "Today";
  }
  return days === 1
    ? "Yesterday"
    : new Date(iso).toLocaleDateString(undefined, { dateStyle: "long" });
}

const shown = computed(() =>
  runs.value.filter((run) => {
    const text = `${run.scope} ${run.startedByName}`.toLowerCase();
    return (
      text.includes(query.value.trim().toLowerCase()) &&
      (filter.value === "all" ||
        run.status === filter.value ||
        (filter.value === "failed" && run.status === "error"))
    );
  }),
);
const groups = computed(() => {
  const out: { label: string; runs: IRunRecord[] }[] = [];
  for (const run of shown.value) {
    const label = dayLabel(run.startedAt);
    const last = out[out.length - 1];
    if (last && last.label === label) {
      last.runs.push(run);
    } else {
      out.push({ label, runs: [run] });
    }
  }
  return out;
});
const trend = computed(() => runs.value.slice(0, 20).reverse());
const people = computed(() => {
  const counts = new Map<string, number>();
  for (const run of runs.value) {
    counts.set(run.startedByName, (counts.get(run.startedByName) ?? 0) + 1);
  }
  return [...counts.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5);
});
const stats = computed(() => {
  const finished = runs.value.filter((run) => run.status !== "running");
  const passed = finished.filter((run) => run.status === "passed").length;
  return [
    { label: "Runs", value: String(runs.value.length), tone: "text-ink" },
    {
      label: "Running now",
      value: String(runs.value.length - finished.length),
      tone: "text-brand",
    },
    { label: "Passed", value: String(passed), tone: "text-pass" },
    {
      label: "Pass rate",
      value: finished.length ? `${Math.round((passed / finished.length) * 100)}%` : "–",
      tone: "text-ink",
    },
  ];
});

async function load(): Promise<void> {
  runs.value = (await api("GET", "/api/runs", runsAnswerSchema)).runs;
  loaded.value = true;
}

onMounted(() => {
  void load();
  timer = window.setInterval(load, 3000);
});
onUnmounted(() => window.clearInterval(timer));
</script>

<template>
  <PageHeader title="Runs" text="Every run, newest first. Open one to see each test and step." />

  <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
    <Card>
      <div class="flex flex-wrap items-center gap-3 border-b border-ink/10 px-5 py-4">
        <h2 class="mr-auto text-lg font-semibold">Recent runs</h2>
        <label class="relative">
          <Search class="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40" />
          <input
            v-model="query"
            type="search"
            placeholder="Search module, test or person"
            class="h-9 w-64 border border-ink/15 bg-paper pl-9 pr-3 text-sm placeholder:text-ink/35 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20"
          />
        </label>
        <div class="flex border border-ink/15">
          <button
            v-for="option in FILTERS"
            :key="option.id"
            type="button"
            :class="
              cn(
                'h-9 border-r border-ink/15 px-3.5 text-sm font-medium transition-colors last:border-r-0',
                filter === option.id ? 'bg-brand text-paper' : 'bg-paper hover:bg-ink/5',
              )
            "
            @click="filter = option.id"
          >
            {{ option.label }}
          </button>
        </div>
      </div>

      <div
        v-if="shown.length"
        class="hidden grid-cols-[minmax(0,1fr)_110px_170px_120px_24px] gap-4 border-b border-ink/10 bg-ink/[0.02] px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink/45 md:grid"
      >
        <span>Run</span>
        <span>Duration</span>
        <span>Tests</span>
        <span>Result</span>
        <span />
      </div>

      <EmptyState
        v-if="loaded && shown.length === 0"
        :icon="Play"
        title="No runs here"
        text="Open a module or test case and press Run."
        class="border-0 shadow-none"
      />

      <section v-for="group in groups" :key="group.label">
        <h3
          class="border-b border-ink/10 bg-ink/[0.02] px-5 py-1.5 text-xs font-semibold text-ink/55"
        >
          {{ group.label }}
          <span class="font-normal text-ink/35">· {{ group.runs.length }}</span>
        </h3>
        <RouterLink
          v-for="run in group.runs"
          :key="run.id"
          :to="`/runs/${run.id}`"
          class="group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-ink/10 px-5 py-4 transition-colors last:border-b-0 hover:bg-brand/[0.035] md:grid-cols-[minmax(0,1fr)_110px_170px_120px_24px]"
        >
          <span
            :class="
              cn(
                'absolute inset-y-0 left-0 w-0.5 opacity-0 group-hover:opacity-100',
                BAR[run.status] ?? 'bg-ink/20',
              )
            "
          />
          <div class="flex min-w-0 items-center gap-4">
            <span
              :style="avatarStyle(moduleOf(run.scope))"
              class="grid size-11 shrink-0 place-items-center text-base font-semibold"
            >
              {{ initials(moduleOf(run.scope)).slice(0, 1) }}
            </span>
            <div class="min-w-0">
              <div class="truncate font-semibold group-hover:text-brand">
                {{ caseOf(run.scope) || run.scope }}
              </div>
              <div class="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink/50">
                <span class="font-medium text-ink/65">{{ moduleOf(run.scope) }}</span>
                <span>·</span>
                <span class="inline-flex items-center gap-1.5">
                  <UserAvatar :name="run.startedByName" /> {{ run.startedByName }}
                </span>
                <span>·</span>
                <span class="inline-flex items-center gap-1" :title="when(run.startedAt)">
                  <Clock class="size-3" /> {{ ago(run.startedAt) }}
                </span>
              </div>
            </div>
          </div>

          <div class="hidden text-sm md:block">
            <div class="text-[11px] text-ink/45">Duration</div>
            <div class="inline-flex items-center gap-1 font-medium">
              <Timer class="size-3.5 text-ink/40" /> {{ span(run.startedAt, run.endedAt) }}
            </div>
          </div>

          <div class="hidden md:block">
            <template v-if="run.caseTotal">
              <div class="mb-1.5 flex justify-between text-xs">
                <span class="font-medium text-pass">{{ run.casePassed }} passed</span>
                <span :class="run.caseFailed ? 'font-medium text-fail' : 'text-ink/40'">
                  {{ run.caseFailed }} failed
                </span>
              </div>
              <div class="flex h-1.5 bg-ink/10">
                <span
                  class="bg-pass"
                  :style="{ width: `${(run.casePassed / run.caseTotal) * 100}%` }"
                />
                <span
                  class="bg-fail"
                  :style="{ width: `${(run.caseFailed / run.caseTotal) * 100}%` }"
                />
              </div>
            </template>
            <span v-else class="text-xs text-ink/40">No results yet</span>
          </div>

          <div><StatusPill :status="run.status" /></div>
          <ChevronRight class="hidden size-4 text-ink/30 group-hover:text-brand md:block" />
        </RouterLink>
      </section>
    </Card>

    <aside class="space-y-5">
      <Card class="p-5">
        <div class="mb-4 grid grid-cols-2 gap-px bg-ink/10">
          <div v-for="tile in stats" :key="tile.label" class="bg-paper p-3">
            <div class="text-xs text-ink/55">{{ tile.label }}</div>
            <div class="mt-0.5 text-2xl font-semibold tracking-tight" :class="tile.tone">
              {{ tile.value }}
            </div>
          </div>
        </div>
      </Card>

      <Card class="p-5">
        <div class="flex items-baseline justify-between">
          <h2 class="font-semibold">Last {{ trend.length }} runs</h2>
          <span class="text-xs text-ink/40">oldest → newest</span>
        </div>
        <div class="mt-4 flex h-14 items-end gap-1">
          <span
            v-for="run in trend"
            :key="run.id"
            :title="`${run.scope}: ${run.status}`"
            :class="cn('flex-1', BAR[run.status] ?? 'bg-ink/20')"
            :style="{ height: run.status === 'running' ? '45%' : '100%' }"
          />
        </div>
        <p class="mt-3 text-xs leading-5 text-ink/50">
          Green passed, red failed, amber stopped, purple running.
        </p>
      </Card>

      <Card class="p-5">
        <h2 class="font-semibold">Who runs the most</h2>
        <ul class="mt-3 divide-y divide-ink/10">
          <li
            v-for="[name, count] in people"
            :key="name"
            class="flex items-center gap-3 py-2.5 text-sm"
          >
            <UserAvatar :name="name" />
            <span class="flex-1 truncate">{{ name }}</span>
            <span class="text-ink/50">{{ count }} {{ count === 1 ? "run" : "runs" }}</span>
          </li>
        </ul>
      </Card>
    </aside>
  </div>
</template>
