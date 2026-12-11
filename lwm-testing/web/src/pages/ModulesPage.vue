<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { Clock, Globe, Layers, Plus, Search } from "@lucide/vue";
import { RouterLink } from "vue-router";
import { moduleAnswerSchema, modulesAnswerSchema } from "@shared/api";
import type { IModule } from "@shared/api";
import EmptyState from "@/components/EmptyState.vue";
import Modal from "@/components/Modal.vue";
import ModuleForm from "@/components/ModuleForm.vue";
import PageHeader from "@/components/PageHeader.vue";
import UserAvatar from "@/components/UserAvatar.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import { api, ApiError } from "@/lib/api";
import { ago } from "@/lib/format";
import { useRouter } from "vue-router";

const router = useRouter();
const modules = ref<IModule[]>([]);
const loaded = ref(false);
const search = ref("");
const creating = ref(false);
const problem = ref("");
const busy = ref(false);

const shown = computed(() =>
  modules.value.filter((module) =>
    `${module.name} ${module.description}`.toLowerCase().includes(search.value.toLowerCase()),
  ),
);

function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

function share(module: IModule, count: number): string {
  return module.caseCount === 0 ? "0%" : `${(count / module.caseCount) * 100}%`;
}

async function load(): Promise<void> {
  modules.value = (await api("GET", "/api/modules", modulesAnswerSchema)).modules;
  loaded.value = true;
}

async function create(body: Record<string, unknown>): Promise<void> {
  problem.value = "";
  busy.value = true;
  try {
    const made = await api("POST", "/api/modules", moduleAnswerSchema, body);
    await router.push(`/modules/${made.module.id}`);
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not create the module.";
  } finally {
    busy.value = false;
  }
}

onMounted(load);
</script>

<template>
  <PageHeader
    title="Modules"
    text="A module is one part of an app, like CRM or Billing. Its test cases live inside it."
  >
    <Button @click="creating = true"><Plus /> New module</Button>
  </PageHeader>

  <EmptyState
    v-if="loaded && modules.length === 0"
    :icon="Layers"
    title="No modules yet"
    text="Create the first module, then add test cases to it."
  />
  <template v-else>
    <div class="mb-5 flex items-center justify-between gap-4">
      <div class="relative w-full max-w-xs">
        <Search
          class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40"
        />
        <Input v-model="search" placeholder="Search modules" class="pl-9" />
      </div>
      <span class="shrink-0 font-mono text-[11px] uppercase tracking-wide text-ink/40">
        {{ shown.length }} {{ shown.length === 1 ? "module" : "modules" }}
      </span>
    </div>

    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      <RouterLink
        v-for="module in shown"
        :key="module.id"
        :to="`/modules/${module.id}`"
        class="group flex flex-col border border-ink/10 bg-paper transition-colors hover:border-brand/50"
      >
        <div class="flex items-start gap-3 p-4">
          <span class="grid size-9 shrink-0 place-items-center bg-brand/10 text-brand">
            <Layers class="size-[18px]" :stroke-width="1.75" />
          </span>
          <div class="min-w-0 flex-1">
            <div class="truncate font-semibold group-hover:text-brand">{{ module.name }}</div>
            <div v-if="module.baseUrl" class="mt-0.5 flex items-center gap-1 text-xs text-ink/50">
              <Globe class="size-3 shrink-0" />
              <span class="truncate">{{ host(module.baseUrl) }}</span>
            </div>
            <div v-else class="mt-0.5 text-xs text-flaky">No website address yet</div>
          </div>
        </div>

        <p class="line-clamp-2 min-h-10 px-4 text-[13px] leading-5 text-ink/60">
          {{ module.description || "No description." }}
        </p>

        <div class="mt-4 px-4">
          <div class="mb-1.5 flex items-baseline justify-between text-xs">
            <span class="font-medium"
              >{{ module.caseCount }}
              {{ module.caseCount === 1 ? "test case" : "test cases" }}</span
            >
            <span v-if="module.caseCount" class="text-ink/50">
              <span class="text-pass">{{ module.passedCount }} passed</span>
              ·
              <span :class="module.failedCount ? 'text-fail' : ''"
                >{{ module.failedCount }} failing</span
              >
            </span>
          </div>
          <div class="flex h-1 overflow-hidden bg-ink/10">
            <span class="bg-pass" :style="{ width: share(module, module.passedCount) }" />
            <span class="bg-fail" :style="{ width: share(module, module.failedCount) }" />
          </div>
        </div>

        <div
          class="mt-4 flex items-center justify-between gap-2 border-t border-ink/10 bg-ink/[0.02] px-4 py-2.5 text-xs text-ink/50"
        >
          <span class="flex min-w-0 items-center gap-2">
            <UserAvatar :name="module.ownerName" />
            <span class="truncate">{{ module.ownerName }}</span>
          </span>
          <span class="inline-flex shrink-0 items-center gap-1">
            <Clock class="size-3" />
            {{ module.lastRunAt ? ago(module.lastRunAt) : "Not run yet" }}
          </span>
        </div>
      </RouterLink>
    </div>

    <p v-if="shown.length === 0" class="py-10 text-center text-sm text-ink/50">
      No module matches “{{ search }}”.
    </p>
  </template>

  <Modal
    v-if="creating"
    title="New module"
    text="Set where its tests run. You can change this later."
    @close="creating = false"
  >
    <ModuleForm :busy="busy" :problem="problem" @submit="create" @cancel="creating = false" />
  </Modal>
</template>
