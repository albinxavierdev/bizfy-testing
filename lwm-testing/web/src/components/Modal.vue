<script setup lang="ts">
import { X } from "@lucide/vue";

defineProps<{ title: string; text?: string }>();
defineEmits<{ close: [] }>();
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 backdrop-blur-sm sm:py-12"
      @mousedown.self="$emit('close')"
      @keydown.esc="$emit('close')"
    >
      <div
        role="dialog"
        aria-modal="true"
        class="w-full max-w-xl rounded-2xl bg-paper border border-ink/10 shadow-xl shadow-ink/10"
      >
        <div class="flex items-start justify-between gap-4 border-b border-ink/10 px-6 py-5">
          <div>
            <h2 class="text-lg font-semibold tracking-tight">{{ title }}</h2>
            <p v-if="text" class="mt-1 text-sm text-ink/55">{{ text }}</p>
          </div>
          <button
            type="button"
            class="grid size-8 shrink-0 place-items-center rounded-lg text-ink/50 hover:bg-ink/5 hover:text-ink"
            aria-label="Close"
            @click="$emit('close')"
          >
            <X class="size-4" />
          </button>
        </div>
        <slot />
      </div>
    </div>
  </Teleport>
</template>
