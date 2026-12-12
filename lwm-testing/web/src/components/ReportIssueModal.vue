<script setup lang="ts">
import { ref } from "vue";
import { Bug, Loader2 } from "@lucide/vue";
import { ISSUE_SEVERITIES, issueAnswerSchema } from "@shared/api";
import type { IIssue, TIssueSeverity } from "@shared/api";
import Modal from "@/components/Modal.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import Label from "@/components/ui/Label.vue";
import { api, ApiError } from "@/lib/api";
import { SEVERITY_LABEL } from "@/lib/issues";
import { cn } from "@/lib/utils";

const props = defineProps<{
  caseId: string;
  caseName: string;
  // The run that failed; attached so the admin can open it from the issue.
  runId?: string | null;
}>();
const emit = defineEmits<{ close: []; created: [issue: IIssue] }>();

const title = ref("");
const description = ref("");
const severity = ref<TIssueSeverity>("medium");
const problem = ref("");
const busy = ref(false);

async function submit(): Promise<void> {
  problem.value = "";
  busy.value = true;
  try {
    const answer = await api("POST", "/api/issues", issueAnswerSchema, {
      caseId: props.caseId,
      title: title.value,
      description: description.value,
      severity: severity.value,
      runId: props.runId ?? undefined,
    });
    emit("created", answer.issue);
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not report the issue.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Modal
    title="Report an issue"
    :text="`${caseName}${runId ? ' · the latest run is attached' : ''}`"
    @close="emit('close')"
  >
    <form class="space-y-5 px-6 py-5" @submit.prevent="submit">
      <div>
        <Label for="issue-title">What is wrong?</Label>
        <Input
          id="issue-title"
          v-model="title"
          placeholder="Status filter does not list closed chats"
        />
      </div>
      <div>
        <Label for="issue-description">Details</Label>
        <textarea
          id="issue-description"
          v-model="description"
          rows="5"
          placeholder="What you expected, what happened, and anything that helps the admin find the cause."
          class="block w-full resize-none border border-ink/15 bg-paper px-3 py-2.5 text-sm placeholder:text-ink/40 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
        />
      </div>
      <div>
        <Label>How urgent is it?</Label>
        <div class="grid grid-cols-4 gap-2">
          <button
            v-for="option in ISSUE_SEVERITIES"
            :key="option"
            type="button"
            :class="
              cn(
                'h-9 border text-[13px] transition-colors',
                severity === option
                  ? 'border-brand bg-brand/10 font-medium text-brand'
                  : 'border-ink/15 text-ink/70 hover:bg-ink/5',
              )
            "
            @click="severity = option"
          >
            {{ SEVERITY_LABEL[option] }}
          </button>
        </div>
      </div>
      <p
        v-if="problem"
        role="alert"
        class="border border-fail/20 bg-fail/10 px-4 py-3 text-sm font-medium text-fail"
      >
        {{ problem }}
      </p>
      <div class="flex justify-end gap-2 border-t border-ink/10 pt-4">
        <Button variant="outline" @click="emit('close')">Cancel</Button>
        <Button type="submit" :disabled="busy || title.trim().length < 3">
          <Loader2 v-if="busy" class="animate-spin" />
          <Bug v-else />
          Report issue
        </Button>
      </div>
    </form>
  </Modal>
</template>
