<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { RouterLink } from "vue-router";
import {
  ArrowLeft,
  ClipboardList,
  Globe,
  KeyRound,
  Play,
  Plus,
  Settings2,
  Trash2,
} from "@lucide/vue";
import {
  moduleAnswerSchema,
  okAnswerSchema,
  runStartedAnswerSchema,
  testCasesAnswerSchema,
} from "@shared/api";
import type { IModule, ITestCase } from "@shared/api";
import EmptyState from "@/components/EmptyState.vue";
import Modal from "@/components/Modal.vue";
import ModuleForm from "@/components/ModuleForm.vue";
import TestCaseCard from "@/components/TestCaseCard.vue";
import TestCaseListHeader from "@/components/TestCaseListHeader.vue";
import UserAvatar from "@/components/UserAvatar.vue";
import Button from "@/components/ui/Button.vue";
import { api, ApiError } from "@/lib/api";
import { ago } from "@/lib/format";

const route = useRoute();
const router = useRouter();
const moduleId = computed(() => String(route.params.id));
const module = ref<IModule | null>(null);
const cases = ref<ITestCase[]>([]);
const editing = ref(false);
const problem = ref("");
const busy = ref(false);
let timer: number | undefined;

const anyRunning = computed(() => cases.value.some((testCase) => testCase.running));

async function load(): Promise<void> {
  module.value = (await api("GET", `/api/modules/${moduleId.value}`, moduleAnswerSchema)).module;
  cases.value = (
    await api("GET", `/api/cases?moduleId=${moduleId.value}`, testCasesAnswerSchema)
  ).cases;
}

async function start(body: { caseId: string } | { moduleId: string }): Promise<void> {
  problem.value = "";
  try {
    const started = await api("POST", "/api/runs", runStartedAnswerSchema, body);
    await router.push(`/runs/${started.run.id}`);
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not start the run.";
  }
}

async function save(body: Record<string, unknown>): Promise<void> {
  problem.value = "";
  busy.value = true;
  try {
    module.value = (
      await api("POST", `/api/modules/${moduleId.value}`, moduleAnswerSchema, body)
    ).module;
    editing.value = false;
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not save the module.";
  } finally {
    busy.value = false;
  }
}

async function remove(): Promise<void> {
  if (
    !module.value ||
    !window.confirm(`Delete "${module.value.name}" and its ${cases.value.length} test cases?`)
  ) {
    return;
  }
  await api("POST", `/api/modules/${moduleId.value}/delete`, okAnswerSchema, {});
  await router.push("/modules");
}

onMounted(async () => {
  await load();
  timer = window.setInterval(() => {
    if (anyRunning.value) {
      void load();
    }
  }, 3000);
});
onUnmounted(() => window.clearInterval(timer));
</script>

<template>
  <template v-if="module">
    <RouterLink
      to="/modules"
      class="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink/55 hover:text-brand"
    >
      <ArrowLeft class="size-4" /> All modules
    </RouterLink>

    <div class="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0">
        <h1 class="text-[26px] font-semibold tracking-tight">{{ module.name }}</h1>
        <p v-if="module.description" class="mt-1.5 text-[15px] text-ink/55">
          {{ module.description }}
        </p>
        <div class="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink/60">
          <a
            v-if="module.baseUrl"
            :href="module.baseUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1.5 hover:text-brand"
          >
            <Globe class="size-4" /> {{ module.baseUrl }}
          </a>
          <span v-else class="inline-flex items-center gap-1.5 text-flaky"
            ><Globe class="size-4" /> No website address yet</span
          >
          <span v-if="module.hasLogin" class="inline-flex items-center gap-1.5">
            <KeyRound class="size-4" /> Signs in to run
          </span>
          <span class="inline-flex items-center gap-2">
            <UserAvatar :name="module.ownerName" /> Created by {{ module.ownerName }},
            {{ ago(module.createdAt) }}
          </span>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button v-if="module.canManage" variant="outline" @click="editing = true"
          ><Settings2 /> Settings</Button
        >
        <Button v-if="module.canManage" variant="outline" @click="remove"><Trash2 /> Delete</Button>
        <Button :disabled="cases.length === 0 || anyRunning" @click="start({ moduleId: module.id })"
          ><Play /> Run all</Button
        >
      </div>
    </div>

    <div class="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
      <div
        v-for="tile in [
          { label: 'Test cases', value: module.caseCount, tone: 'text-ink' },
          { label: 'Passing', value: module.passedCount, tone: 'text-pass' },
          { label: 'Failing', value: module.failedCount, tone: 'text-fail' },
          { label: 'Not run yet', value: module.neverRunCount, tone: 'text-ink/60' },
        ]"
        :key="tile.label"
        class="rounded-card border border-ink/10 bg-paper p-5 shadow-[0_1px_2px_rgba(23,23,43,0.04)]"
      >
        <div class="text-sm text-ink/55">{{ tile.label }}</div>
        <div class="mt-1 text-3xl font-semibold tracking-tight" :class="tile.tone">
          {{ tile.value }}
        </div>
      </div>
    </div>

    <p
      v-if="problem"
      role="alert"
      class="mb-5 rounded-lg border border-fail/20 bg-fail/10 px-4 py-3 text-sm font-medium text-fail"
    >
      {{ problem }}
    </p>

    <div class="mb-4 flex items-center justify-between">
      <h2 class="text-base font-semibold">Test cases</h2>
      <RouterLink :to="`/tests/new?module=${module.id}`">
        <Button><Plus /> New test case</Button>
      </RouterLink>
    </div>

    <EmptyState
      v-if="cases.length === 0"
      :icon="ClipboardList"
      title="No test cases in this module yet"
      text="Add the first one. Each test case is a short YAML file you can check and run here."
    />
    <div v-else class="border border-ink/10 bg-paper">
      <TestCaseListHeader />
      <TestCaseCard
        v-for="testCase in cases"
        :key="testCase.id"
        :test-case="testCase"
        @run="start({ caseId: testCase.id })"
      />
    </div>

    <Modal
      v-if="editing"
      title="Module settings"
      text="Where the tests of this module run and how they sign in."
      @close="editing = false"
    >
      <ModuleForm
        :module="module"
        :busy="busy"
        :problem="problem"
        @submit="save"
        @cancel="editing = false"
      />
    </Modal>
  </template>
</template>
