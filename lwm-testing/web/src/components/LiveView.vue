<script setup lang="ts">
import { computed } from "vue";
import { CheckCircle2, Loader2, MonitorPlay, XCircle } from "@lucide/vue";
import type { ITestState } from "@shared/types";
import { duration } from "@/lib/format";
import { cn } from "@/lib/utils";

const props = defineProps<{
  runId: string;
  test: ITestState;
  testNumber: number;
  testTotal: number;
}>();

const steps = computed(() => props.test.steps);
const current = computed(
  () => steps.value.find((step) => step.stepId === props.test.currentStepId) ?? steps.value.at(-1),
);
const done = computed(() => steps.value.filter((step) => step.status === "passed").length);
const url = computed(() =>
  props.test.shot
    ? `/api/runs/${props.runId}/shot?path=${encodeURIComponent(props.test.shot)}&v=${props.test.shotVersion ?? 0}`
    : null,
);
</script>

<template>
  <section class="mb-6 overflow-hidden rounded-card border border-brand/25 bg-paper">
    <div
      class="flex items-center justify-between gap-3 border-b border-ink/10 bg-brand/[0.04] px-5 py-3"
    >
      <div class="flex min-w-0 items-center gap-2.5 text-sm font-semibold">
        <span class="relative flex size-2.5">
          <span
            class="absolute inline-flex size-full animate-ping rounded-full bg-fail opacity-60"
          />
          <span class="relative inline-flex size-2.5 rounded-full bg-fail" />
        </span>
        Live view
        <span class="truncate font-normal text-ink/55"
          >· Test {{ testNumber }} of {{ testTotal }}: {{ test.title }}</span
        >
      </div>
      <MonitorPlay class="size-4 shrink-0 text-brand" />
    </div>

    <div class="grid gap-6 p-5 lg:grid-cols-5">
      <!-- The browser, as a window: the newest screenshot, replaced after every step. -->
      <div class="lg:col-span-3">
        <div class="overflow-hidden rounded-xl border border-ink/15 bg-ink/[0.03] shadow-sm">
          <div class="flex items-center gap-1.5 border-b border-ink/10 bg-paper px-3 py-2">
            <span class="size-2.5 rounded-full bg-fail/60" />
            <span class="size-2.5 rounded-full bg-flaky/60" />
            <span class="size-2.5 rounded-full bg-pass/60" />
            <span
              class="ml-3 flex-1 truncate rounded-md bg-ink/[0.05] px-3 py-1 text-xs text-ink/50"
            >
              {{ current?.title ?? "Starting…" }}
            </span>
          </div>
          <img v-if="url" :src="url" alt="What the test sees right now" class="block w-full" />
          <div v-else class="grid aspect-video place-items-center text-sm text-ink/45">
            <span class="flex items-center gap-2"
              ><Loader2 class="size-4 animate-spin text-brand" /> Waiting for the first
              screenshot…</span
            >
          </div>
        </div>
      </div>

      <!-- Where it is in the test. -->
      <div class="lg:col-span-2">
        <div class="mb-2 flex items-baseline justify-between text-sm">
          <span class="font-semibold"
            >Step {{ Math.min(done + 1, Math.max(steps.length, 1)) }} of
            {{ Math.max(steps.length, 1) }}</span
          >
          <span class="text-xs text-ink/50">{{ duration(test.ms) }}</span>
        </div>
        <div class="mb-4 h-1.5 overflow-hidden rounded-full bg-ink/8">
          <div
            class="h-full rounded-full bg-brand transition-all"
            :style="{ width: `${(done / Math.max(steps.length, 1)) * 100}%` }"
          />
        </div>
        <ol class="max-h-72 space-y-1 overflow-y-auto pr-1">
          <li
            v-for="step in steps"
            :key="step.stepId"
            :class="
              cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px]',
                step.status === 'running' && 'bg-brand/10 font-medium text-brand',
                step.status === 'failed' && 'bg-fail/10 text-fail',
              )
            "
          >
            <CheckCircle2 v-if="step.status === 'passed'" class="size-4 shrink-0 text-pass" />
            <XCircle v-else-if="step.status === 'failed'" class="size-4 shrink-0" />
            <Loader2 v-else-if="step.status === 'running'" class="size-4 shrink-0 animate-spin" />
            <span v-else class="size-4 shrink-0 rounded-full border border-ink/20" />
            <span class="min-w-0 flex-1 truncate font-mono">{{ step.title }}</span>
            <span v-if="step.ms !== null" class="shrink-0 text-xs tabular-nums text-ink/45">{{
              duration(step.ms)
            }}</span>
          </li>
          <li v-if="steps.length === 0" class="px-3 py-2 text-sm text-ink/50">Opening the page…</li>
        </ol>
      </div>
    </div>
  </section>
</template>
