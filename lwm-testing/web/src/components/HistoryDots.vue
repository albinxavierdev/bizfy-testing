<script setup lang="ts">
import type { TCaseResultStatus } from "@shared/api";
import { cn } from "@/lib/utils";

defineProps<{ history: TCaseResultStatus[] }>();

const TONE: Record<TCaseResultStatus, string> = {
  passed: "bg-pass",
  failed: "bg-fail",
  flaky: "bg-flaky",
  interrupted: "bg-flaky/50",
  skipped: "bg-ink/20",
};
</script>

<template>
  <div class="flex items-center gap-1" aria-label="Recent results, oldest first">
    <span
      v-for="(status, index) in history"
      :key="index"
      :title="status"
      :class="cn('h-4 w-1.5 rounded-full', TONE[status])"
    />
    <span v-if="history.length === 0" class="text-xs text-ink/40">No history yet</span>
  </div>
</template>
