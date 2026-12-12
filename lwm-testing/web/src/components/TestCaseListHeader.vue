<script setup lang="ts">
import { CASE_ROW_GRID } from "@/lib/layout";
import { cn } from "@/lib/utils";
</script>

<template>
  <div
    :class="
      cn(
        CASE_ROW_GRID,
        'hidden border-b border-ink/10 bg-ink/[0.02] py-2.5 font-mono text-[11px] uppercase tracking-[0.08em] text-ink/45 lg:grid',
      )
    "
  >
    <span>Test case</span>
    <span>Status</span>
    <span>Pass rate</span>
    <span>Last run</span>
    <span>Author</span>
    <span class="text-right">Action</span>
  </div>
</template>
