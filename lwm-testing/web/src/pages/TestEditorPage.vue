<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
  CheckCircle2,
  Loader2,
  Play,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "@lucide/vue";
import {
  aiDraftAnswerSchema,
  modulesAnswerSchema,
  okAnswerSchema,
  runStartedAnswerSchema,
  saveTestCaseBodySchema,
  testCaseAnswerSchema,
  validateAnswerSchema,
} from "@shared/api";
import type { IModule, ITestCase } from "@shared/api";
import PageHeader from "@/components/PageHeader.vue";
import Button from "@/components/ui/Button.vue";
import Card from "@/components/ui/Card.vue";
import Input from "@/components/ui/Input.vue";
import Label from "@/components/ui/Label.vue";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import YamlEditor from "@/components/YamlEditor.vue";
import CaseDetailsPanel from "@/components/CaseDetailsPanel.vue";
import type { ICaseMeta } from "@/components/CaseDetailsPanel.vue";
import UserAvatar from "@/components/UserAvatar.vue";

const route = useRoute();
const router = useRouter();
const { user } = useAuth();

const caseId = computed(() => (route.params.id === "new" ? null : String(route.params.id)));
const modules = ref<IModule[]>([]);
const saved = ref<ITestCase | null>(null);
const form = ref({
  moduleId: typeof route.query.module === "string" ? route.query.module : "",
  name: "",
  yaml: "",
});
const meta = ref<ICaseMeta>({
  description: "",
  preconditions: "",
  expectedResult: "",
  notes: "",
  priority: "medium",
  lifecycle: "active",
  tags: "",
  referenceUrl: "",
  changeNote: "",
});
const check = ref<{ ok: boolean; message: string | null; tests: string[] } | null>(null);
const problem = ref("");
const busy = ref(false);
const prompt = ref("");
const generating = ref(false);
interface IChatMessage {
  from: "user" | "ai";
  text: string;
  at: string;
  failed?: boolean;
}
const chat = ref<IChatMessage[]>([]);

function now(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const canEdit = computed(
  () =>
    saved.value === null || user.value?.role === "admin" || saved.value.ownerId === user.value?.id,
);

async function load(): Promise<void> {
  modules.value = (await api("GET", "/api/modules", modulesAnswerSchema)).modules;
  if (form.value.moduleId === "") {
    form.value.moduleId = modules.value[0]?.id ?? "";
  }
  if (caseId.value) {
    const loaded = (await api("GET", `/api/cases/${caseId.value}`, testCaseAnswerSchema)).case;
    saved.value = loaded;
    form.value = { moduleId: loaded.moduleId, name: loaded.name, yaml: loaded.yaml };
    meta.value = {
      description: loaded.description,
      preconditions: loaded.preconditions,
      expectedResult: loaded.expectedResult,
      notes: loaded.notes,
      priority: loaded.priority,
      lifecycle: loaded.lifecycle,
      tags: loaded.tags.join(", "),
      referenceUrl: loaded.referenceUrl,
      changeNote: "",
    };
  }
}

async function validate(): Promise<void> {
  problem.value = "";
  check.value = await api("POST", "/api/cases/validate", validateAnswerSchema, {
    yaml: form.value.yaml,
  });
}

async function save(): Promise<ITestCase | null> {
  problem.value = "";
  const parsed = saveTestCaseBodySchema.safeParse({
    ...form.value,
    description: meta.value.description,
    preconditions: meta.value.preconditions,
    expectedResult: meta.value.expectedResult,
    notes: meta.value.notes,
    priority: meta.value.priority,
    lifecycle: meta.value.lifecycle,
    tags: meta.value.tags
      .split(/[,\s]+/)
      .map((tag) => tag.trim())
      .filter((tag) => tag !== ""),
    referenceUrl: meta.value.referenceUrl.trim(),
    changeNote: meta.value.changeNote,
  });
  if (!parsed.success) {
    problem.value =
      form.value.name.trim() === ""
        ? "Give the test case a name."
        : (parsed.error.issues[0]?.message ?? "Choose a module and write the YAML.");
    return null;
  }
  busy.value = true;
  try {
    const result = caseId.value
      ? await api("POST", `/api/cases/${caseId.value}`, testCaseAnswerSchema, parsed.data)
      : await api("POST", "/api/cases", testCaseAnswerSchema, parsed.data);
    saved.value = result.case;
    meta.value.changeNote = "";
    check.value = null;
    if (!caseId.value) {
      await router.replace(`/tests/${result.case.id}`);
    }
    return result.case;
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not save.";
    return null;
  } finally {
    busy.value = false;
  }
}

async function run(): Promise<void> {
  const target = canEdit.value ? await save() : saved.value;
  if (!target) {
    return;
  }
  try {
    const started = await api("POST", "/api/runs", runStartedAnswerSchema, {
      caseId: target.id,
    });
    await router.push(`/runs/${started.run.id}`);
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not start the run.";
  }
}

async function remove(): Promise<void> {
  if (!caseId.value || !window.confirm("Delete this test case?")) {
    return;
  }
  await api("POST", `/api/cases/${caseId.value}/delete`, okAnswerSchema, {});
  await router.push("/tests");
}

async function generate(): Promise<void> {
  problem.value = "";
  if (!form.value.moduleId) {
    problem.value = "Choose a module first.";
    return;
  }
  generating.value = true;
  const asked = prompt.value;
  chat.value.push({ from: "user", text: asked, at: now() });
  try {
    const result = await api("POST", "/api/cases/ai/draft", aiDraftAnswerSchema, {
      prompt: prompt.value,
      moduleId: form.value.moduleId,
    });
    form.value.yaml = result.yaml;
    check.value = result.validation;
    prompt.value = "";
    chat.value.push({
      from: "ai",
      at: now(),
      failed: !result.validation.ok,
      text: result.validation.ok
        ? `Done. I wrote ${result.validation.tests.length} ${result.validation.tests.length === 1 ? "test" : "tests"} and it passes the check. Review the YAML below, then save.`
        : "I wrote a draft, but it did not pass the check. See the error under the editor.",
    });
  } catch (error) {
    const message = error instanceof ApiError ? error.message : "Could not generate the test case.";
    problem.value = message;
    chat.value.push({ from: "ai", at: now(), failed: true, text: message });
  } finally {
    generating.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="mb-5 flex flex-wrap items-center gap-3">
    <PageHeader
      class="!mb-0"
      :title="caseId ? 'Edit test case' : 'New test case'"
      text="Describe it, review the YAML, save, then run."
    />
    <div class="ml-auto flex flex-wrap items-center gap-2">
      <label for="t-module" class="text-sm font-medium text-ink/70">Module</label>
      <select
        id="t-module"
        v-model="form.moduleId"
        class="h-10 min-w-48 rounded-lg border border-ink/15 bg-paper px-3 text-sm focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
      >
        <option v-for="module in modules" :key="module.id" :value="module.id">
          {{ module.name }}
        </option>
      </select>
      <Button variant="outline" class="h-10" @click="validate"><ShieldCheck /> Check</Button>
      <Button variant="outline" class="h-10" :disabled="busy || !canEdit" @click="save">
        <Save /> Save
      </Button>
      <Button class="h-10" :disabled="busy" @click="run"><Play /> Check and run</Button>
      <Button v-if="caseId && canEdit" variant="outline" class="h-10" @click="remove">
        <Trash2 /> Delete
      </Button>
    </div>
  </div>

  <Card class="grid min-h-[40rem] overflow-hidden lg:grid-cols-[340px_minmax(0,1fr)]">
    <!-- left: prompt and details -->
    <section class="space-y-6 border-b border-ink/10 p-5 lg:border-b-0 lg:border-r">
      <div>
        <Label for="t-name" class="text-base font-semibold">Name:</Label>
        <Input id="t-name" v-model="form.name" class="mt-2" placeholder="Login works" />
        <p v-if="!canEdit" class="mt-2 text-xs text-ink/55">
          Only {{ saved?.ownerName }} or an admin can change this test case.
        </p>
      </div>

      <div>
        <div class="flex items-center justify-between">
          <Label for="ai-prompt" class="text-base font-semibold">Prompt:</Label>
          <span class="flex items-center gap-1 text-[11px] font-medium text-brand">
            <Sparkles class="size-3.5" /> AI writer
          </span>
        </div>
        <textarea
          id="ai-prompt"
          v-model="prompt"
          rows="10"
          maxlength="4000"
          placeholder="Example: Open the dashboard, find the Orders tab, and check that the heading and Add order button are visible."
          class="mt-2 block w-full resize-none rounded-lg border border-ink/15 bg-paper px-3 py-3 text-[13px] leading-5 placeholder:text-ink/35 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20"
        />
        <div class="mt-1 text-right text-[11px] text-ink/35">{{ prompt.length }} / 4000</div>
        <Button
          class="mt-2 w-full"
          :disabled="prompt.trim().length < 10 || generating || !form.moduleId"
          @click="generate"
        >
          <Loader2 v-if="generating" class="animate-spin" />
          <Sparkles v-else />
          {{ generating ? "Writing YAML…" : "Generate test case" }}
        </Button>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <div class="rounded-lg border border-ink/10 px-3 py-2.5 text-center">
          <div class="text-[13px] font-medium">Format</div>
          <div class="mt-0.5 text-[13px] text-ink/55">YAML</div>
        </div>
        <div class="rounded-lg border border-ink/10 px-3 py-2.5 text-center">
          <div class="text-[13px] font-medium">Checked</div>
          <div class="mt-0.5 text-[13px] text-ink/55">on every save</div>
        </div>
      </div>
    </section>

    <!-- right: conversation, editor, result -->
    <section class="flex min-w-0 flex-col">
      <div class="flex h-12 items-center justify-between border-b border-ink/10 px-5">
        <div class="flex items-center gap-2 text-sm font-semibold">
          <Sparkles class="size-4 text-brand" /> Conversation
        </div>
        <span class="text-xs text-ink/40">{{ chat.length }} messages</span>
      </div>

      <div class="max-h-72 min-h-32 space-y-5 overflow-y-auto px-6 py-5">
        <p v-if="chat.length === 0" class="py-4 text-center text-sm text-ink/40">
          Ask the AI writer on the left. Its answers show here.
        </p>
        <template v-for="(message, index) in chat" :key="index">
          <div v-if="message.from === 'ai'" class="flex max-w-[78%] items-end gap-3">
            <span class="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-paper">
              <Sparkles class="size-4" />
            </span>
            <div>
              <div class="mb-1 flex items-center gap-3 text-xs font-medium text-ink/70">
                AI writer <span class="font-normal text-ink/40">{{ message.at }}</span>
              </div>
              <div
                class="flex items-start gap-2 rounded-2xl bg-ink/[0.04] px-4 py-3 text-sm leading-6"
                :class="message.failed ? 'text-fail' : ''"
              >
                <component
                  :is="message.failed ? XCircle : CheckCircle2"
                  class="mt-1 size-4 shrink-0"
                  :class="message.failed ? 'text-fail' : 'text-pass'"
                />
                <span class="whitespace-pre-wrap">{{ message.text }}</span>
              </div>
            </div>
          </div>
          <div v-else class="ml-auto flex max-w-[78%] flex-row-reverse items-end gap-3">
            <UserAvatar :name="user?.name ?? 'You'" size="md" />
            <div class="min-w-0">
              <div class="mb-1 flex items-center justify-end gap-3 text-xs font-medium text-ink/70">
                <span class="font-normal text-ink/40">{{ message.at }}</span> You
              </div>
              <div
                class="whitespace-pre-wrap rounded-2xl bg-brand/10 px-4 py-3 text-sm leading-6 break-words"
              >
                {{ message.text }}
              </div>
            </div>
          </div>
        </template>
        <div v-if="generating" class="flex items-center gap-2 text-sm text-ink/55">
          <Loader2 class="size-4 animate-spin text-brand" /> Writing YAML…
        </div>
      </div>

      <div class="flex h-10 items-center justify-between border-y border-ink/10 px-5">
        <div class="flex items-center gap-2 text-xs font-medium text-ink/55">
          <span class="size-2 rounded-full bg-pass"></span>
          test-case.yaml
        </div>
        <span class="text-xs text-ink/40">YAML</span>
      </div>
      <YamlEditor
        v-model="form.yaml"
        :readonly="!canEdit"
        class="min-h-[22rem] w-full flex-1 resize-y bg-[#fbfbfe] px-5 py-4 font-mono text-[13px] leading-6 text-ink caret-brand focus-visible:outline-none"
      />

      <div v-if="check || problem" class="space-y-3 border-t border-ink/10 p-5">
        <div v-if="check?.ok" class="flex items-start gap-3">
          <CheckCircle2 class="mt-0.5 size-5 shrink-0 text-pass" />
          <div>
            <div class="font-medium">
              Valid · {{ check.tests.length }} {{ check.tests.length === 1 ? "test" : "tests" }}
            </div>
            <ul class="mt-1 list-disc pl-5 text-sm text-ink/60">
              <li v-for="title in check.tests" :key="title">{{ title }}</li>
            </ul>
          </div>
        </div>
        <div v-else-if="check" class="flex items-start gap-3">
          <XCircle class="mt-0.5 size-5 shrink-0 text-fail" />
          <pre class="whitespace-pre-wrap font-mono text-xs font-medium leading-5 text-fail">{{
            check.message
          }}</pre>
        </div>
        <p
          v-if="problem"
          role="alert"
          class="whitespace-pre-wrap rounded-lg border border-fail/20 bg-fail/10 px-4 py-3 text-sm font-medium text-fail"
        >
          {{ problem }}
        </p>
      </div>
    </section>
  </Card>

  <CaseDetailsPanel v-model="meta" :saved="saved" :can-edit="canEdit" />
</template>
