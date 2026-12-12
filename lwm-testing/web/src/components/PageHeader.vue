<script setup lang="ts">
defineProps<{ title: string; text?: string }>();
</script>

<template>
  <div class="mb-8 flex items-start justify-between gap-4">
    <div>
      <h1 class="text-[32px] font-normal leading-tight tracking-tight">{{ title }}</h1>
      <p v-if="text" class="mt-2 max-w-2xl text-[15px] text-ink/55">{{ text }}</p>
    </div>
    <div class="flex items-center gap-2 pt-1"><slot /></div>
  </div>
</template>
