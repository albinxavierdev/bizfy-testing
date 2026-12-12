<script setup lang="ts">
import type { Component } from "vue";
import Card from "@/components/ui/Card.vue";

defineProps<{ icon: Component; title: string; text: string }>();
</script>

<template>
  <Card class="flex flex-col items-center px-6 py-16 text-center">
    <span class="grid size-14 place-items-center bg-brand/10 text-brand">
      <component :is="icon" class="size-7" :stroke-width="1.75" />
    </span>
    <h2 class="mt-5 text-base font-semibold">{{ title }}</h2>
    <p class="mt-1.5 max-w-sm text-sm leading-relaxed text-ink/55">{{ text }}</p>
  </Card>
</template>
