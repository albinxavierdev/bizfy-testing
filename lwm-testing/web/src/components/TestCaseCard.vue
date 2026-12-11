<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import { Clock, FileCode2, Layers, Play, Timer } from "@lucide/vue";
import type { ITestCase } from "@shared/api";
import HistoryDots from "@/components/HistoryDots.vue";
import StatusPill from "@/components/StatusPill.vue";
import UserAvatar from "@/components/UserAvatar.vue";
import { ago, duration, when } from "@/lib/format";
import { cn } from "@/lib/utils";

const props = defineProps<{ testCase: ITestCase; busy?: boolean }>();
defineEmits<{ run: [] }>();

const status = computed(() =>
  props.testCase.running ? "running" : (props.testCase.lastRun?.status ?? "never"),
);
// The stripe on the card's edge says the last result before a word is read.
const STRIPE: Record<string, string> = {
  passed: "bg-pass",
  failed: "bg-fail",
  flaky: "bg-flaky",
  interrupted: "bg-flaky",
  running: "bg-brand",
};
</script>

<template>
  <article
    class="group relative grid items-center gap-x-4 gap-y-2 border-b border-ink/10 py-4 pl-6 pr-5 transition-colors last:border-b-0 hover:bg-brand/[0.03] md:grid-cols-[minmax(0,2.4fr)_minmax(0,1.5fr)_minmax(0,1.3fr)_auto]"
  >
    <span :class="cn('absolute inset-y-0 left-0 w-[3px]', STRIPE[status] ?? 'bg-ink/10')" />

    <div class="min-w-0">
      <RouterLink
        :to="`/tests/${testCase.id}`"
        class="line-clamp-1 font-medium after:absolute after:inset-0 group-hover:text-brand"
      >
        {{ testCase.name }}
      </RouterLink>
      <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink/50">
        <span class="inline-flex items-center gap-1"
          ><Layers class="size-3.5" />{{ testCase.moduleName }}</span
        >
        <span v-if="testCase.tier" class="inline-flex items-center gap-1"
          ><FileCode2 class="size-3.5" />{{ testCase.tier }} · {{ testCase.testCount }}
          {{ testCase.testCount === 1 ? "test" : "tests" }}</span
        >
      </div>
    </div>

    <div class="space-y-1.5">
      <div class="flex items-center gap-2">
        <StatusPill :status="status" size="sm" />
        <HistoryDots :history="testCase.history" />
      </div>
      <div
        v-if="testCase.lastRun"
        class="flex items-center gap-3 text-xs text-ink/50"
        :title="when(testCase.lastRun.startedAt)"
      >
        <span class="inline-flex items-center gap-1"
          ><Clock class="size-3" />{{ ago(testCase.lastRun.startedAt) }}</span
        >
        <span class="inline-flex items-center gap-1"
          ><Timer class="size-3" />{{ duration(testCase.lastRun.ms) }}</span
        >
      </div>
      <div v-else class="text-xs text-ink/40">Never run</div>
    </div>

    <div
      class="flex min-w-0 items-center gap-2 text-xs text-ink/55"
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

    <button
      type="button"
      class="relative z-10 inline-flex h-8 shrink-0 items-center gap-1.5 border border-ink/15 bg-paper px-3 text-xs font-medium transition-colors hover:border-brand hover:bg-brand hover:text-paper disabled:opacity-50"
      :disabled="busy || testCase.running"
      @click.stop.prevent="$emit('run')"
    >
      <Play class="size-3.5" /> Run
    </button>
  </article>
</template>
