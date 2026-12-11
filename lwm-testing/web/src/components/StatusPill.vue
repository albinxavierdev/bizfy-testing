<script setup lang="ts">
import { computed } from "vue";
import {
  CheckCircle2,
  CircleDashed,
  Loader2,
  MinusCircle,
  TriangleAlert,
  XCircle,
} from "@lucide/vue";
import { cn } from "@/lib/utils";

const props = defineProps<{ status: string; size?: "sm" | "md" }>();

// Green passed, red failed, amber flaky or stopped, purple running, grey not run yet.
const LOOK: Record<string, { label: string; icon: unknown; tone: string; spin?: boolean }> = {
  passed: { label: "Passed", icon: CheckCircle2, tone: "bg-pass/10 text-pass ring-pass/20" },
  running: {
    label: "Running",
    icon: Loader2,
    tone: "bg-brand/10 text-brand ring-brand/20",
    spin: true,
  },
  queued: { label: "Queued", icon: CircleDashed, tone: "bg-ink/5 text-ink/60 ring-ink/10" },
  failed: { label: "Failed", icon: XCircle, tone: "bg-fail/10 text-fail ring-fail/20" },
  error: { label: "Error", icon: XCircle, tone: "bg-fail/10 text-fail ring-fail/20" },
  timedOut: { label: "Timed out", icon: XCircle, tone: "bg-fail/10 text-fail ring-fail/20" },
  flaky: { label: "Flaky", icon: TriangleAlert, tone: "bg-flaky/10 text-flaky ring-flaky/25" },
  skipped: { label: "Skipped", icon: MinusCircle, tone: "bg-ink/5 text-ink/60 ring-ink/10" },
  interrupted: {
    label: "Stopped",
    icon: MinusCircle,
    tone: "bg-flaky/10 text-flaky ring-flaky/25",
  },
  never: { label: "Not run yet", icon: CircleDashed, tone: "bg-ink/5 text-ink/55 ring-ink/10" },
};
const look = computed(
  () => LOOK[props.status] ?? { label: props.status, icon: CircleDashed, tone: LOOK.never.tone },
);
</script>

<template>
  <span
    :class="
      cn(
        'inline-flex items-center gap-1.5 rounded-full font-medium ring-1 ring-inset',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        look.tone,
      )
    "
  >
    <component :is="look.icon" :class="cn('size-3.5', look.spin && 'animate-spin')" />
    {{ look.label }}
  </span>
</template>
