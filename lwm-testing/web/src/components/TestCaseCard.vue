<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import { Bug, Clock, FileCode2, Layers, Play, Timer } from "@lucide/vue";
import type { ITestCase } from "@shared/api";
import HistoryDots from "@/components/HistoryDots.vue";
import StatusPill from "@/components/StatusPill.vue";
import UserAvatar from "@/components/UserAvatar.vue";
import { ago, duration, when } from "@/lib/format";
import { CASE_ROW_GRID } from "@/lib/layout";
import { cn } from "@/lib/utils";

const props = defineProps<{ testCase: ITestCase; busy?: boolean }>();
defineEmits<{ run: [] }>();

const status = computed(() =>
  props.testCase.running ? "running" : (props.testCase.lastRun?.status ?? "never"),
);
// The stripe on the row's edge says the last result before a word is read.
const STRIPE: Record<string, string> = {
  passed: "bg-pass",
  failed: "bg-fail",
  flaky: "bg-flaky",
  interrupted: "bg-flaky",
  running: "bg-brand",
};
const PRIORITY_TONE: Record<string, string> = {
  critical: "text-fail",
  high: "text-flaky",
};

const passRate = computed(() => {
  const { runs, passed } = props.testCase.stats;
  return runs === 0 ? null : Math.round((passed / runs) * 100);
});
</script>

<template>
  <article
    :class="
      cn(
        CASE_ROW_GRID,
        'group relative gap-y-3 border-b border-ink/10 py-4 transition-colors last:border-b-0 hover:bg-brand/[0.03]',
      )
    "
  >
    <span :class="cn('absolute inset-y-0 left-0 w-[3px]', STRIPE[status] ?? 'bg-ink/10')" />

    <!-- Test case: name, then where it lives and what it is -->
    <div class="min-w-0">
      <RouterLink
        :to="`/tests/${testCase.id}`"
        class="line-clamp-1 text-[15px] font-medium after:absolute after:inset-0 group-hover:text-brand"
      >
        {{ testCase.name }}
      </RouterLink>
      <p v-if="testCase.description" class="mt-0.5 line-clamp-1 text-[13px] text-ink/55">
        {{ testCase.description }}
      </p>
      <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink/50">
        <span class="inline-flex items-center gap-1"
          ><Layers class="size-3.5" />{{ testCase.moduleName }}</span
        >
        <span v-if="testCase.tier" class="inline-flex items-center gap-1"
          ><FileCode2 class="size-3.5" />{{ testCase.tier }} · {{ testCase.testCount }}
          {{ testCase.testCount === 1 ? "test" : "tests" }}</span
        >
        <span
          v-if="testCase.priority === 'high' || testCase.priority === 'critical'"
          :class="cn('font-mono text-[11px] uppercase', PRIORITY_TONE[testCase.priority])"
          >{{ testCase.priority }}</span
        >
        <span
          v-if="testCase.openIssues > 0"
          class="inline-flex items-center gap-1 font-medium text-fail"
          ><Bug class="size-3.5" />{{ testCase.openIssues }}
          {{ testCase.openIssues === 1 ? "issue" : "issues" }}</span
        >
        <span
          v-for="tag in testCase.tags.slice(0, 3)"
          :key="tag"
          class="bg-ink/5 px-1.5 py-px font-mono text-[11px] text-ink/60"
          >{{ tag }}</span
        >
      </div>
    </div>

    <!-- Status -->
    <div><StatusPill :status="status" size="sm" /></div>

    <!-- Pass rate: the recent runs and the share that passed -->
    <div class="space-y-1.5">
      <HistoryDots :history="testCase.history" />
      <div class="text-xs text-ink/50">
        <template v-if="passRate !== null"
          ><span class="font-medium text-ink/75">{{ passRate }}%</span> of {{ testCase.stats.runs }}
          {{ testCase.stats.runs === 1 ? "run" : "runs" }}</template
        >
        <template v-else>No runs yet</template>
      </div>
    </div>

    <!-- Last run -->
    <div
      v-if="testCase.lastRun"
      class="space-y-1 text-xs text-ink/55"
      :title="when(testCase.lastRun.startedAt)"
    >
      <div class="flex items-center gap-1.5">
        <Clock class="size-3.5 text-ink/35" />{{ ago(testCase.lastRun.startedAt) }}
      </div>
      <div class="flex items-center gap-1.5">
        <Timer class="size-3.5 text-ink/35" />{{ duration(testCase.lastRun.ms) }}
      </div>
    </div>
    <div v-else class="text-xs text-ink/40">Never run</div>

    <!-- Author -->
    <div
      class="flex min-w-0 items-center gap-2.5 text-xs"
      :title="`Created ${when(testCase.createdAt)}`"
    >
      <UserAvatar :name="testCase.ownerName" />
      <div class="min-w-0 leading-tight">
        <div class="truncate font-medium text-ink/80">{{ testCase.ownerName }}</div>
        <div class="truncate text-ink/45">
          {{
            testCase.updatedAt !== testCase.createdAt
              ? `Edited ${ago(testCase.updatedAt)}`
              : `Created ${ago(testCase.createdAt)}`
          }}
        </div>
      </div>
    </div>

    <!-- Action -->
    <div class="flex justify-end">
      <button
        type="button"
        class="relative z-10 inline-flex h-8 items-center gap-1.5 border border-ink/15 bg-paper px-3 text-xs font-medium transition-colors hover:border-brand hover:bg-brand hover:text-paper disabled:opacity-50"
        :disabled="busy || testCase.running"
        @click.stop.prevent="$emit('run')"
      >
        <Play class="size-3.5" /> Run
      </button>
    </div>
  </article>
</template>
