<script setup lang="ts">
import { computed } from "vue";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

const variants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-brand text-paper hover:bg-brand/90",
        outline: "border border-ink/15 bg-paper text-ink hover:border-ink/25 hover:bg-ink/[0.03]",
        ghost: "text-ink hover:bg-ink/5",
      },
      size: { default: "h-9 px-4", sm: "h-8 px-3", lg: "h-11 px-6 text-base" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

const props = withDefaults(
  defineProps<{
    variant?: "default" | "outline" | "ghost";
    size?: "default" | "sm" | "lg";
    type?: "button" | "submit";
  }>(),
  { variant: "default", size: "default", type: "button" },
);
const classes = computed(() => cn(variants({ variant: props.variant, size: props.size })));
</script>

<template>
  <button :type="type" :class="classes"><slot /></button>
</template>
