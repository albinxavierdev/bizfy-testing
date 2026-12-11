<script setup lang="ts">
import type { TIssueSeverity } from "@shared/api";
import { SEVERITY_LABEL, SEVERITY_STRIPE } from "@/lib/issues";

defineProps<{ severity: TIssueSeverity }>();
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wide text-ink/70"
  >
    <span :class="['size-2', SEVERITY_STRIPE[severity]]" />
    {{ SEVERITY_LABEL[severity] }}
  </span>
</template>
