<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { ClipboardList, Plus, Search } from "@lucide/vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { modulesAnswerSchema, runStartedAnswerSchema, testCasesAnswerSchema } from "@shared/api";
import type { IModule, ITestCase } from "@shared/api";
import EmptyState from "@/components/EmptyState.vue";
import PageHeader from "@/components/PageHeader.vue";
import TestCaseCard from "@/components/TestCaseCard.vue";
import TestCaseListHeader from "@/components/TestCaseListHeader.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import { api, ApiError } from "@/lib/api";

const route = useRoute();
const router = useRouter();
const modules = ref<IModule[]>([]);
const cases = ref<ITestCase[]>([]);
const loaded = ref(false);
const search = ref("");
const problem = ref("");
const moduleId = computed(() => (typeof route.query.module === "string" ? route.query.module : ""));
let timer: number | undefined;

const shown = computed(() =>
  cases.value.filter(
    (testCase) =>
      (moduleId.value === "" || testCase.moduleId === moduleId.value) &&
      `${testCase.name} ${testCase.ownerName}`.toLowerCase().includes(search.value.toLowerCase()),
  ),
);

async function load(): Promise<void> {
  modules.value = (await api("GET", "/api/modules", modulesAnswerSchema)).modules;
  cases.value = (await api("GET", "/api/cases", testCasesAnswerSchema)).cases;
  loaded.value = true;
}

async function pick(id: string): Promise<void> {
  await router.replace({ path: "/tests", query: id ? { module: id } : {} });
}

async function run(testCase: ITestCase): Promise<void> {
  problem.value = "";
  try {
    const started = await api("POST", "/api/runs", runStartedAnswerSchema, { caseId: testCase.id });
    await router.push(`/runs/${started.run.id}`);
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not start the run.";
  }
}

onMounted(async () => {
  await load();
  timer = window.setInterval(() => {
    if (cases.value.some((testCase) => testCase.running)) {
      void load();
    }
  }, 3000);
});
onUnmounted(() => window.clearInterval(timer));
</script>

<template>
  <PageHeader title="Test cases" text="Every test case across all modules.">
    <RouterLink :to="`/tests/new${moduleId ? `?module=${moduleId}` : ''}`">
      <Button :disabled="modules.length === 0"><Plus /> New test case</Button>
    </RouterLink>
  </PageHeader>

  <section v-if="!(loaded && shown.length === 0)" class="border border-ink/10 bg-paper">
    <div class="flex flex-wrap items-center gap-3 border-b border-ink/10 px-5 py-3">
      <div class="relative w-full max-w-xs">
        <Search
          class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40"
        />
        <Input v-model="search" placeholder="Search by name or author" class="pl-9" />
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="option in [{ id: '', name: 'All modules' }, ...modules]"
          :key="option.id"
          type="button"
          class="h-8 border px-3 text-[13px] transition-colors"
          :class="
            moduleId === option.id
              ? 'border-brand bg-brand/10 font-medium text-brand'
              : 'border-ink/15 bg-paper text-ink/70 hover:bg-ink/5'
          "
          @click="pick(option.id)"
        >
          {{ option.name }}
        </button>
      </div>
      <span class="ml-auto font-mono text-[11px] uppercase tracking-wide text-ink/40">
        {{ shown.length }} {{ shown.length === 1 ? "case" : "cases" }}
      </span>
    </div>

    <p
      v-if="problem"
      role="alert"
      class="border-b border-fail/20 bg-fail/10 px-5 py-3 text-sm font-medium text-fail"
    >
      {{ problem }}
    </p>

    <TestCaseListHeader />

    <TestCaseCard
      v-for="testCase in shown"
      :key="testCase.id"
      :test-case="testCase"
      @run="run(testCase)"
    />
  </section>

  <section v-else-if="problem">
    <p
      role="alert"
      class="mb-5 border border-fail/20 bg-fail/10 px-4 py-3 text-sm font-medium text-fail"
    >
      {{ problem }}
    </p>
  </section>

  <EmptyState
    v-if="loaded && shown.length === 0"
    :icon="ClipboardList"
    title="No test cases here"
    :text="
      modules.length === 0
        ? 'Create a module first, then add test cases to it.'
        : 'Nothing matches. Create one with New test case.'
    "
  />
</template>
