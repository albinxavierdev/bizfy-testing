<script setup lang="ts">
import { computed, ref } from "vue";
import { Check, Copy } from "@lucide/vue";
import { MCP_CLIENTS, PLACEHOLDER_KEY, PLACEHOLDER_URL } from "@/lib/mcp-clients";
import { cn } from "@/lib/utils";

const props = defineProps<{ url: string | null; apiKey?: string }>();

const selectedId = ref(MCP_CLIENTS[0]?.id ?? "");
const copied = ref(false);
const problem = ref("");

const client = computed(() => MCP_CLIENTS.find((item) => item.id === selectedId.value));
const snippet = computed(
  () => client.value?.snippet(props.url || PLACEHOLDER_URL, props.apiKey || PLACEHOLDER_KEY) ?? "",
);
const usesPlaceholder = computed(() => !props.apiKey || !props.url);

function select(id: string): void {
  selectedId.value = id;
  copied.value = false;
  problem.value = "";
}

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(snippet.value);
    copied.value = true;
    window.setTimeout(() => (copied.value = false), 2000);
  } catch {
    problem.value = "Clipboard access was denied. Select the text and copy it by hand.";
  }
}
</script>

<template>
  <div>
    <div class="flex flex-wrap gap-1.5" role="tablist" aria-label="MCP client">
      <button
        v-for="item in MCP_CLIENTS"
        :key="item.id"
        type="button"
        role="tab"
        :aria-selected="item.id === selectedId"
        :class="
          cn(
            'flex h-9 items-center gap-2 border px-3 text-[13px] transition-colors',
            item.id === selectedId
              ? 'border-brand bg-brand/10 font-medium text-brand'
              : 'border-ink/15 bg-paper text-ink/70 hover:bg-ink/5 hover:text-ink',
          )
        "
        @click="select(item.id)"
      >
        <img :src="item.logo" :alt="item.name" class="size-4 object-contain" />
        {{ item.name }}
      </button>
    </div>

    <div v-if="client" class="mt-3 border border-ink/10">
      <div
        class="flex items-center justify-between gap-3 border-b border-ink/10 bg-ink/[0.025] px-3 py-2"
      >
        <span class="min-w-0 truncate text-xs text-ink/55">{{ client.where }}</span>
        <button
          type="button"
          class="flex h-7 shrink-0 items-center gap-1.5 border border-ink/15 bg-paper px-2.5 text-xs font-medium transition-colors hover:border-brand hover:text-brand"
          @click="copy"
        >
          <component :is="copied ? Check : Copy" class="size-3.5" />
          {{ copied ? "Copied" : client.kind === "command" ? "Copy command" : "Copy config" }}
        </button>
      </div>
      <pre
        class="overflow-x-auto p-3 font-mono text-xs leading-relaxed"
        :class="client.kind === 'command' ? 'whitespace-pre-wrap break-all' : ''"
        >{{ snippet }}</pre>
    </div>

    <p v-if="problem" role="alert" class="mt-2 text-xs text-fail">{{ problem }}</p>
    <p v-if="client?.note" class="mt-2 text-xs text-ink/55">{{ client.note }}</p>
    <p v-if="usesPlaceholder" class="mt-1 text-xs text-ink/55">
      <template v-if="!apiKey"
        >Replace <code class="bg-ink/5 px-1">YOUR_API_KEY</code> with a key you create below.
      </template>
      <template v-if="!url">The MCP address is not set by your administrator yet.</template>
    </p>
  </div>
</template>
