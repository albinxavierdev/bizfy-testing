<script setup lang="ts">
import { computed } from "vue";
import { avatarStyle, initials } from "@/lib/format";

const props = defineProps<{ name: string; size?: "sm" | "md" }>();
const style = computed(() => avatarStyle(props.name));
</script>

<template>
  <span
    :style="style"
    :title="name"
    class="inline-grid shrink-0 place-items-center rounded-full font-semibold"
    :class="size === 'md' ? 'size-9 text-xs' : 'size-6 text-[10px]'"
  >
    {{ initials(name) }}
  </span>
</template>
