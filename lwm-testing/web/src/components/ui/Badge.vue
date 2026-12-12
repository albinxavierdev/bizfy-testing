<script setup lang="ts">
import { cn } from "@/lib/utils";

defineProps<{ tone?: "brand" | "ink" | "pass" | "fail" | "flaky" }>();

const TONES = {
  brand: "bg-brand/10 text-brand",
  ink: "bg-ink/8 text-ink",
  pass: "bg-pass/10 text-pass",
  fail: "bg-fail/10 text-fail",
  flaky: "bg-flaky/10 text-flaky",
};
</script>

<template>
  <span
    :class="
      cn(
        'inline-flex items-center gap-1 px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide',
        TONES[tone ?? 'brand'],
      )
    "
  >
    <slot />
  </span>
</template>
