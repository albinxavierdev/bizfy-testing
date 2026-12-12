<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import {
  ArrowLeft,
  Bot,
  BadgeCheck,
  Bug,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Play,
  RotateCcw,
  Wrench,
  XCircle,
} from "@lucide/vue";
import type { Component } from "vue";
import { issueAnswerSchema, runStartedAnswerSchema, testCaseAnswerSchema } from "@shared/api";
import type { IIssue, IIssueEvent, TIssueEventKind } from "@shared/api";
import IssueStatusPill from "@/components/IssueStatusPill.vue";
import SeverityTag from "@/components/SeverityTag.vue";
import UserAvatar from "@/components/UserAvatar.vue";
import Button from "@/components/ui/Button.vue";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago, when } from "@/lib/format";
import { EVENT_LABEL, ISSUE_STATUS_HINT } from "@/lib/issues";
import { cn } from "@/lib/utils";

const route = useRoute();
const router = useRouter();
const { user } = useAuth();
const issue = ref<IIssue | null>(null);
const events = ref<IIssueEvent[]>([]);
const note = ref("");
const problem = ref("");
const busy = ref(false);
const id = computed(() => String(route.params.id));
const isAdmin = computed(() => user.value?.role === "admin");

const EVENT_ICON: Record<TIssueEventKind, { icon: Component; tone: string }> = {
  opened: { icon: Bug, tone: "bg-fail/10 text-fail" },
  comment: { icon: MessageSquare, tone: "bg-ink/5 text-ink/60" },
  fixed: { icon: Wrench, tone: "bg-brand/10 text-brand" },
  retest_passed: { icon: BadgeCheck, tone: "bg-pass/10 text-pass" },
  retest_failed: { icon: XCircle, tone: "bg-fail/10 text-fail" },
  reopened: { icon: RotateCcw, tone: "bg-flaky/10 text-flaky" },
};

async function load(): Promise<void> {
  const answer = await api("GET", `/api/issues/${id.value}`, issueAnswerSchema);
  issue.value = answer.issue;
  events.value = answer.events;
}

async function act(action: string, body: Record<string, unknown>): Promise<void> {
  problem.value = "";
  busy.value = true;
  try {
    const answer = await api("POST", `/api/issues/${id.value}/${action}`, issueAnswerSchema, body);
    issue.value = answer.issue;
    events.value = answer.events;
    note.value = "";
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "That did not work.";
  } finally {
    busy.value = false;
  }
}

/** Starts a run of the failing case: the retest. Come back and use its result when it ends. */
async function retestRun(): Promise<void> {
  if (!issue.value?.caseId) {
    return;
  }
  problem.value = "";
  try {
    const started = await api("POST", "/api/runs", runStartedAnswerSchema, {
      caseId: issue.value.caseId,
    });
    await router.push(`/runs/${started.run.id}`);
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not start the run.";
  }
}

/** Takes the case's newest run as the retest: the server checks it started after the fix. */
async function retestWithLatestRun(): Promise<void> {
  if (!issue.value?.caseId) {
    return;
  }
  const latest = (await api("GET", `/api/cases/${issue.value.caseId}`, testCaseAnswerSchema)).case
    .lastRun;
  if (!latest) {
    problem.value = "This test case has not been run yet.";
    return;
  }
  await act("retest", { runId: latest.runId, note: note.value });
}

onMounted(load);
</script>

<template>
  <RouterLink
    to="/issues"
    class="mb-5 inline-flex items-center gap-1.5 text-[13px] text-ink/55 hover:text-brand"
  >
    <ArrowLeft class="size-4" /> All issues
  </RouterLink>

  <template v-if="issue">
    <header class="mb-6 border border-ink/10 bg-paper">
      <div class="flex flex-wrap items-start justify-between gap-4 px-6 py-5">
        <div class="min-w-0">
          <div class="mb-2 flex items-center gap-3">
            <span class="font-mono text-xs text-ink/40">ISSUE #{{ issue.number }}</span>
            <IssueStatusPill :status="issue.status" />
            <SeverityTag :severity="issue.severity" />
          </div>
          <h1 class="text-[28px] font-normal leading-tight tracking-tight">{{ issue.title }}</h1>
          <p class="mt-2 text-sm text-ink/55">{{ ISSUE_STATUS_HINT[issue.status] }}</p>
        </div>
      </div>
      <!-- The path an issue takes, always in view. -->
      <ol class="grid border-t border-ink/10 text-[13px] sm:grid-cols-3">
        <li
          v-for="(step, index) in [
            { label: 'Reported', done: true, by: issue.reportedByName, at: issue.createdAt },
            {
              label: 'Fixed by admin',
              done: issue.status !== 'open',
              by: issue.fixedByName,
              at: issue.fixedAt,
            },
            {
              label: 'Verified by retest',
              done: issue.status === 'closed',
              by: null,
              at: issue.closedAt,
            },
          ]"
          :key="step.label"
          :class="
            cn('flex items-center gap-3 px-6 py-3', index > 0 && 'sm:border-l sm:border-ink/10')
          "
        >
          <CheckCircle2 v-if="step.done" class="size-4 shrink-0 text-pass" />
          <span v-else class="size-4 shrink-0 rounded-full border border-ink/25" />
          <span :class="step.done ? 'font-medium' : 'text-ink/45'">{{ step.label }}</span>
          <span
            v-if="step.done && step.at"
            class="ml-auto text-xs text-ink/45"
            :title="when(step.at)"
          >
            {{ step.by ? `${step.by} · ` : "" }}{{ ago(step.at) }}
          </span>
        </li>
      </ol>
    </header>

    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div class="min-w-0 space-y-6">
        <section v-if="issue.description" class="border border-ink/10 bg-paper px-6 py-5">
          <h2 class="mb-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink/45">
            Details
          </h2>
          <p class="whitespace-pre-wrap text-sm leading-6">{{ issue.description }}</p>
          <p
            v-if="issue.failedStep"
            class="mt-4 border-l-2 border-fail bg-fail/5 px-3 py-2 font-mono text-xs text-fail"
          >
            Failed at: {{ issue.failedStep }}
          </p>
        </section>

        <!-- Action panel: only what this person may do right now. -->
        <section class="border border-ink/10 bg-paper">
          <div
            class="border-b border-ink/10 px-6 py-3 font-mono text-[11px] uppercase tracking-[0.08em] text-ink/45"
          >
            {{
              issue.status === "open" ? "Resolve" : issue.status === "fixed" ? "Retest" : "Closed"
            }}
          </div>
          <div class="space-y-4 px-6 py-5">
            <textarea
              v-model="note"
              rows="3"
              :placeholder="
                issue.status === 'open' && isAdmin
                  ? 'What was changed in the code? The team reads this before retesting.'
                  : 'Add a note or comment'
              "
              class="block w-full resize-none border border-ink/15 bg-paper px-3 py-2.5 text-sm placeholder:text-ink/40 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
            />
            <p
              v-if="problem"
              role="alert"
              class="border border-fail/20 bg-fail/10 px-4 py-3 text-sm font-medium text-fail"
            >
              {{ problem }}
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <Button
                v-if="issue.status === 'open' && isAdmin"
                :disabled="busy || note.trim() === ''"
                @click="act('fix', { note })"
              >
                <Loader2 v-if="busy" class="animate-spin" /><Wrench v-else /> Mark as fixed
              </Button>
              <template v-if="issue.status === 'fixed'">
                <Button variant="outline" :disabled="!issue.caseId" @click="retestRun"
                  ><Play /> Run the retest</Button
                >
                <Button :disabled="busy || !issue.caseId" @click="retestWithLatestRun">
                  <CheckCircle2 /> Use the latest run
                </Button>
                <Button
                  variant="outline"
                  :disabled="busy"
                  @click="act('retest', { result: 'passed', note })"
                >
                  Passed (manual)
                </Button>
                <Button
                  variant="outline"
                  :disabled="busy"
                  @click="act('retest', { result: 'failed', note })"
                >
                  <XCircle /> Still failing
                </Button>
              </template>
              <Button
                v-if="issue.status !== 'open'"
                variant="ghost"
                :disabled="busy || note.trim() === ''"
                @click="act('reopen', { note })"
              >
                <RotateCcw /> Reopen
              </Button>
              <Button
                variant="ghost"
                class="ml-auto"
                :disabled="busy || note.trim() === ''"
                @click="act('comment', { note })"
              >
                <MessageSquare /> Comment
              </Button>
            </div>
            <p v-if="issue.status === 'open' && !isAdmin" class="text-xs text-ink/50">
              Only an admin can mark an issue fixed. You can comment while you wait.
            </p>
          </div>
        </section>

        <!-- The history: nothing here is ever deleted. -->
        <section class="border border-ink/10 bg-paper px-6 py-5">
          <h2 class="mb-5 font-mono text-[11px] uppercase tracking-[0.08em] text-ink/45">
            History
          </h2>
          <ol
            class="relative space-y-6 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-ink/10"
          >
            <li v-for="event in events" :key="event.id" class="relative flex gap-4">
              <span
                :class="
                  cn(
                    'relative z-10 grid size-8 shrink-0 place-items-center rounded-full',
                    EVENT_ICON[event.kind].tone,
                  )
                "
              >
                <component :is="EVENT_ICON[event.kind].icon" class="size-4" />
              </span>
              <div class="min-w-0 flex-1 pt-1">
                <div class="flex flex-wrap items-center gap-x-2 text-sm">
                  <span class="font-medium">{{ event.actorName }}</span>
                  <span
                    v-if="event.actorType === 'agent'"
                    class="inline-flex items-center gap-1 bg-ink/5 px-1.5 font-mono text-[10px] uppercase text-ink/60"
                  >
                    <Bot class="size-3" /> via AI agent
                  </span>
                  <span class="text-ink/60">{{ EVENT_LABEL[event.kind] }}</span>
                  <span class="ml-auto text-xs text-ink/40" :title="when(event.createdAt)">{{
                    ago(event.createdAt)
                  }}</span>
                </div>
                <p
                  v-if="event.note"
                  class="mt-2 whitespace-pre-wrap border border-ink/10 bg-ink/[0.02] px-4 py-3 text-sm leading-6"
                >
                  {{ event.note }}
                </p>
                <div
                  v-if="event.runId || event.caseVersion"
                  class="mt-2 flex gap-3 font-mono text-[11px] text-ink/45"
                >
                  <RouterLink
                    v-if="event.runId"
                    :to="`/runs/${event.runId}`"
                    class="hover:text-brand"
                    >run {{ event.runId.slice(0, 8) }}</RouterLink
                  >
                  <span v-if="event.caseVersion">test case v{{ event.caseVersion }}</span>
                </div>
              </div>
            </li>
          </ol>
        </section>
      </div>

      <aside class="space-y-px border border-ink/10 bg-ink/10 self-start">
        <dl class="divide-y divide-ink/10 bg-paper text-sm">
          <div class="px-5 py-3">
            <dt class="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/45">Test case</dt>
            <dd class="mt-1">
              <RouterLink
                v-if="issue.caseId"
                :to="`/tests/${issue.caseId}`"
                class="font-medium hover:text-brand"
                >{{ issue.caseName }}</RouterLink
              >
              <span v-else class="text-ink/50">{{ issue.caseName }} (deleted)</span>
              <div class="text-xs text-ink/50">{{ issue.moduleName }}</div>
            </dd>
          </div>
          <div class="px-5 py-3">
            <dt class="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/45">
              Reported by
            </dt>
            <dd class="mt-1 flex items-center gap-2">
              <UserAvatar :name="issue.reportedByName" />{{ issue.reportedByName }}
            </dd>
          </div>
          <div v-if="issue.runId" class="px-5 py-3">
            <dt class="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/45">
              Failing run
            </dt>
            <dd class="mt-1">
              <RouterLink
                :to="`/runs/${issue.runId}`"
                class="font-mono text-[13px] hover:text-brand"
                >{{ issue.runId.slice(0, 12) }}</RouterLink
              >
            </dd>
          </div>
          <div v-if="issue.fixedInVersion" class="px-5 py-3">
            <dt class="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/45">
              Fixed at test case version
            </dt>
            <dd class="mt-1">v{{ issue.fixedInVersion }}</dd>
          </div>
          <div class="px-5 py-3">
            <dt class="font-mono text-[11px] uppercase tracking-[0.08em] text-ink/45">Reopened</dt>
            <dd class="mt-1">
              {{
                issue.reopenCount === 0
                  ? "Never"
                  : `${issue.reopenCount} time${issue.reopenCount === 1 ? "" : "s"}`
              }}
            </dd>
          </div>
        </dl>
      </aside>
    </div>
  </template>
</template>
