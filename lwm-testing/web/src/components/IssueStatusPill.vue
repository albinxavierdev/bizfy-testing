<script setup lang="ts">
import { computed } from "vue";
import { BadgeCheck, CircleDot, Wrench } from "@lucide/vue";
import type { TIssueStatus } from "@shared/api";
import { ISSUE_STATUS_LABEL } from "@/lib/issues";
import { cn } from "@/lib/utils";

const props = defineProps<{ status: TIssueStatus; size?: "sm" | "md" }>();

// Red: still broken. Purple: the ball is with the testers. Green: verified.
const LOOK = {
  open: { icon: CircleDot, tone: "bg-fail/10 text-fail ring-fail/20" },
  fixed: { icon: Wrench, tone: "bg-brand/10 text-brand ring-brand/20" },
  closed: { icon: BadgeCheck, tone: "bg-pass/10 text-pass ring-pass/20" },
} as const;
const look = computed(() => LOOK[props.status]);
</script>

<template>
  <span
    :class="
      cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium ring-1 ring-inset',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        look.tone,
      )
    "
  >
    <component :is="look.icon" class="size-3.5" />
    {{ ISSUE_STATUS_LABEL[status] }}
  </span>
</template>
