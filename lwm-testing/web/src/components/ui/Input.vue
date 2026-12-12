<script setup lang="ts">
import { cn } from "@/lib/utils";

const model = defineModel<string>({ default: "" });
defineProps<{ type?: string; placeholder?: string; autocomplete?: string; id?: string }>();
</script>

<template>
  <input
    :id="id"
    v-model="model"
    :type="type ?? 'text'"
    :placeholder="placeholder"
    :autocomplete="autocomplete"
    :class="
      cn(
        'h-9 w-full border border-ink/15 bg-paper px-3 text-sm text-ink placeholder:text-ink/40 transition-colors focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
      )
    "
  />
</template>
