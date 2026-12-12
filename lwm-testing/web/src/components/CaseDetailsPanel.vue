<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import { Bug, FileText, History, Plus } from "@lucide/vue";
import {
  CASE_LIFECYCLES,
  CASE_PRIORITIES,
  caseVersionsAnswerSchema,
  issuesAnswerSchema,
} from "@shared/api";
import type { ICaseVersion, IIssue, ITestCase, TCaseLifecycle, TCasePriority } from "@shared/api";
import IssueStatusPill from "@/components/IssueStatusPill.vue";
import ReportIssueModal from "@/components/ReportIssueModal.vue";
import SeverityTag from "@/components/SeverityTag.vue";
import Input from "@/components/ui/Input.vue";
import Label from "@/components/ui/Label.vue";
import { api } from "@/lib/api";
import { ago, duration, when } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface ICaseMeta {
  description: string;
  preconditions: string;
  expectedResult: string;
  notes: string;
  priority: TCasePriority;
  lifecycle: TCaseLifecycle;
  // Typed as "login, smoke"; split on save.
  tags: string;
  referenceUrl: string;
  changeNote: string;
}

const meta = defineModel<ICaseMeta>({ required: true });
const props = defineProps<{ saved: ITestCase | null; canEdit: boolean }>();

type TTab = "details" | "history" | "issues";
const tab = ref<TTab>("details");
const versions = ref<ICaseVersion[]>([]);
const issues = ref<IIssue[]>([]);
const reporting = ref(false);

async function loadRelated(): Promise<void> {
  if (!props.saved) {
    return;
  }
  const id = props.saved.id;
  versions.value = (
    await api("GET", `/api/cases/${id}/versions`, caseVersionsAnswerSchema)
  ).versions;
  issues.value = (await api("GET", `/api/issues?caseId=${id}`, issuesAnswerSchema)).issues;
}

function reported(): void {
  reporting.value = false;
  void loadRelated();
  tab.value = "issues";
}

/** The fields that differ from the version before it, so history reads as a list of changes. */
function changes(index: number): string[] {
  const current = versions.value[index];
  const before = versions.value[index + 1];
  if (!before) {
    return [];
  }
  const names: [string, boolean][] = [
    ["name", current.name !== before.name],
    ["YAML", current.yaml !== before.yaml],
    ["description", current.description !== before.description],
    ["preconditions", current.preconditions !== before.preconditions],
    ["expected result", current.expectedResult !== before.expectedResult],
    ["notes", current.notes !== before.notes],
    ["priority", current.priority !== before.priority],
    ["status", current.lifecycle !== before.lifecycle],
    ["tags", current.tags.join() !== before.tags.join()],
    ["reference", current.referenceUrl !== before.referenceUrl],
  ];
  return names.filter(([, differs]) => differs).map(([name]) => name);
}

const TABS: { id: TTab; label: string; icon: typeof FileText }[] = [
  { id: "details", label: "Details", icon: FileText },
  { id: "history", label: "Version history", icon: History },
  { id: "issues", label: "Issues", icon: Bug },
];

const FIELD =
  "block w-full resize-none border border-ink/15 bg-paper px-3 py-2.5 text-sm placeholder:text-ink/40 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:bg-ink/[0.03]";

watch(
  () => props.saved?.id,
  () => void loadRelated(),
);
watch(
  () => props.saved?.version,
  () => void loadRelated(),
);
onMounted(loadRelated);
</script>

<template>
  <section class="mt-6 border border-ink/10 bg-paper">
    <div class="flex items-stretch justify-between border-b border-ink/10">
      <div class="flex">
        <button
          v-for="item in TABS"
          :key="item.id"
          type="button"
          :disabled="item.id !== 'details' && !saved"
          :class="
            cn(
              'flex h-12 items-center gap-2 border-b-2 px-5 text-sm transition-colors disabled:opacity-40',
              tab === item.id
                ? 'border-brand font-medium text-brand'
                : 'border-transparent text-ink/60 hover:text-ink',
            )
          "
          @click="tab = item.id"
        >
          <component :is="item.icon" class="size-4" />
          {{ item.label }}
          <span v-if="item.id === 'history' && saved" class="font-mono text-[11px] text-ink/40"
            >v{{ saved.version }}</span
          >
          <span
            v-if="item.id === 'issues' && saved && saved.openIssues > 0"
            class="bg-fail px-1.5 font-mono text-[11px] text-paper"
            >{{ saved.openIssues }}</span
          >
        </button>
      </div>
      <button
        v-if="saved"
        type="button"
        class="flex items-center gap-2 border-l border-ink/10 px-5 text-sm font-medium text-ink/70 transition-colors hover:bg-ink/[0.03] hover:text-brand"
        @click="reporting = true"
      >
        <Bug class="size-4" /> Report issue
      </button>
    </div>

    <!-- Details: what the case is for, in the team's words. -->
    <div v-if="tab === 'details'" class="grid gap-6 p-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div class="space-y-5">
        <div>
          <Label for="m-description">Description</Label>
          <textarea
            id="m-description"
            v-model="meta.description"
            rows="3"
            :disabled="!canEdit"
            maxlength="2000"
            placeholder="What this test proves, in one or two sentences."
            :class="FIELD"
          />
        </div>
        <div class="grid gap-5 md:grid-cols-2">
          <div>
            <Label for="m-pre">Preconditions</Label>
            <textarea
              id="m-pre"
              v-model="meta.preconditions"
              rows="3"
              :disabled="!canEdit"
              maxlength="2000"
              placeholder="Account, data or state it needs."
              :class="FIELD"
            />
          </div>
          <div>
            <Label for="m-expected">Expected result</Label>
            <textarea
              id="m-expected"
              v-model="meta.expectedResult"
              rows="3"
              :disabled="!canEdit"
              maxlength="2000"
              placeholder="What a passing run shows."
              :class="FIELD"
            />
          </div>
        </div>
        <div>
          <Label for="m-notes">Notes</Label>
          <textarea
            id="m-notes"
            v-model="meta.notes"
            rows="3"
            :disabled="!canEdit"
            maxlength="5000"
            placeholder="Known quirks, flaky areas, links to a design, anything the next person should know."
            :class="FIELD"
          />
        </div>
      </div>

      <div class="space-y-5">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <Label for="m-priority">Priority</Label>
            <select
              id="m-priority"
              v-model="meta.priority"
              :disabled="!canEdit"
              class="h-9 w-full border border-ink/15 bg-paper px-3 text-sm focus-visible:border-brand focus-visible:outline-none disabled:bg-ink/[0.03]"
            >
              <option v-for="option in CASE_PRIORITIES" :key="option" :value="option">
                {{ option[0].toUpperCase() + option.slice(1) }}
              </option>
            </select>
          </div>
          <div>
            <Label for="m-lifecycle">Status</Label>
            <select
              id="m-lifecycle"
              v-model="meta.lifecycle"
              :disabled="!canEdit"
              class="h-9 w-full border border-ink/15 bg-paper px-3 text-sm focus-visible:border-brand focus-visible:outline-none disabled:bg-ink/[0.03]"
            >
              <option v-for="option in CASE_LIFECYCLES" :key="option" :value="option">
                {{ option[0].toUpperCase() + option.slice(1) }}
              </option>
            </select>
          </div>
        </div>
        <div>
          <Label for="m-tags">Tags</Label>
          <Input id="m-tags" v-model="meta.tags" placeholder="login, smoke, billing" />
        </div>
        <div>
          <Label for="m-ref">Reference link</Label>
          <Input id="m-ref" v-model="meta.referenceUrl" placeholder="https://… ticket or spec" />
        </div>
        <div>
          <Label for="m-change">What changed in this save?</Label>
          <Input
            id="m-change"
            v-model="meta.changeNote"
            placeholder="Shown in the version history"
          />
        </div>

        <dl v-if="saved" class="grid grid-cols-2 gap-px border border-ink/10 bg-ink/10 text-sm">
          <div class="bg-paper px-3 py-2.5">
            <dt class="font-mono text-[10px] uppercase tracking-wide text-ink/45">Runs</dt>
            <dd class="mt-0.5 font-medium">{{ saved.stats.runs }}</dd>
          </div>
          <div class="bg-paper px-3 py-2.5">
            <dt class="font-mono text-[10px] uppercase tracking-wide text-ink/45">Pass rate</dt>
            <dd class="mt-0.5 font-medium">
              {{
                saved.stats.runs
                  ? `${Math.round((saved.stats.passed / saved.stats.runs) * 100)}%`
                  : "–"
              }}
            </dd>
          </div>
          <div class="bg-paper px-3 py-2.5">
            <dt class="font-mono text-[10px] uppercase tracking-wide text-ink/45">Average time</dt>
            <dd class="mt-0.5 font-medium">
              {{ saved.stats.averageMs === null ? "–" : duration(saved.stats.averageMs) }}
            </dd>
          </div>
          <div class="bg-paper px-3 py-2.5">
            <dt class="font-mono text-[10px] uppercase tracking-wide text-ink/45">Last failure</dt>
            <dd class="mt-0.5 font-medium">
              {{ saved.stats.lastFailedAt ? ago(saved.stats.lastFailedAt) : "Never" }}
            </dd>
          </div>
        </dl>
      </div>
    </div>

    <!-- History: every save is kept. -->
    <ol v-else-if="tab === 'history'" class="divide-y divide-ink/10">
      <li
        v-for="(version, index) in versions"
        :key="version.version"
        class="grid gap-3 px-6 py-4 md:grid-cols-[72px_minmax(0,1fr)_auto]"
      >
        <span
          class="font-mono text-sm font-medium"
          :class="index === 0 ? 'text-brand' : 'text-ink/50'"
          >v{{ version.version }}</span
        >
        <div class="min-w-0">
          <div class="text-sm font-medium">{{ version.changeNote || "Saved" }}</div>
          <div class="mt-1 flex flex-wrap gap-1.5">
            <span
              v-for="name in changes(index)"
              :key="name"
              class="bg-ink/5 px-1.5 py-0.5 font-mono text-[11px] text-ink/60"
              >{{ name }}</span
            >
            <span
              v-if="index === versions.length - 1"
              class="bg-ink/5 px-1.5 py-0.5 font-mono text-[11px] text-ink/60"
              >first version</span
            >
          </div>
        </div>
        <div class="text-xs text-ink/50 md:text-right" :title="when(version.createdAt)">
          {{ version.changedByName }}<br />{{ ago(version.createdAt) }}
        </div>
      </li>
    </ol>

    <!-- Issues of this case. -->
    <div v-else>
      <RouterLink
        v-for="issue in issues"
        :key="issue.id"
        :to="`/issues/${issue.id}`"
        class="flex items-center gap-4 border-b border-ink/10 px-6 py-3.5 transition-colors last:border-b-0 hover:bg-brand/[0.03]"
      >
        <span class="font-mono text-xs text-ink/40">#{{ issue.number }}</span>
        <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ issue.title }}</span>
        <SeverityTag :severity="issue.severity" />
        <IssueStatusPill :status="issue.status" size="sm" />
      </RouterLink>
      <p
        v-if="issues.length === 0"
        class="flex items-center justify-center gap-2 px-6 py-10 text-sm text-ink/50"
      >
        No issues for this test case.
        <button
          type="button"
          class="inline-flex items-center gap-1 font-medium text-brand"
          @click="reporting = true"
        >
          <Plus class="size-3.5" />Report one
        </button>
      </p>
    </div>

    <ReportIssueModal
      v-if="reporting && saved"
      :case-id="saved.id"
      :case-name="saved.name"
      :run-id="saved.lastRun?.status === 'failed' ? saved.lastRun.runId : null"
      @close="reporting = false"
      @created="reported"
    />
  </section>
</template>
