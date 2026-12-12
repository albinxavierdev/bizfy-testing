<script setup lang="ts">
import { ref } from "vue";
import { Check, KeyRound, ShieldCheck } from "@lucide/vue";
import { createModuleBodySchema, updateModuleBodySchema } from "@shared/api";
import type { IModule } from "@shared/api";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import Label from "@/components/ui/Label.vue";

const props = defineProps<{ module?: IModule; busy?: boolean; problem?: string }>();
const emit = defineEmits<{ submit: [body: Record<string, unknown>]; cancel: [] }>();

const form = ref({
  name: props.module?.name ?? "",
  slug: props.module?.slug ?? "",
  description: props.module?.description ?? "",
  baseUrl: props.module?.baseUrl ?? "",
  loginEmail: props.module?.loginEmail ?? "",
  loginPassword: "",
  loginPath: props.module?.loginPath ?? "/login",
  loginSubmit: props.module?.loginSubmit ?? "Sign in",
  loginDone: props.module?.loginDone ?? "/dashboard",
  device: props.module?.device ?? null,
  expectTimeoutSeconds: props.module?.expectTimeoutSeconds ?? null,
  waitNetworkIdle: props.module?.waitNetworkIdle ?? false,
});
const local = ref("");

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function onName(value: string): void {
  const follows = form.value.slug === slugify(form.value.name);
  form.value.name = value;
  if (!props.module && follows) {
    form.value.slug = slugify(value);
  }
}

function submit(): void {
  local.value = "";
  const schema = props.module ? updateModuleBodySchema : createModuleBodySchema;
  const parsed = schema.safeParse(form.value);
  if (!parsed.success) {
    local.value = parsed.error.issues.map((issue) => issue.message).join(". ");
    return;
  }
  if (
    parsed.data.loginEmail !== "" &&
    parsed.data.loginPassword === "" &&
    !props.module?.hasLogin
  ) {
    local.value = "Add the password for this login.";
    return;
  }
  emit("submit", parsed.data);
}
</script>

<template>
  <form class="space-y-5 px-6 py-6" @submit.prevent="submit">
    <div class="grid gap-4 sm:grid-cols-2">
      <div>
        <Label for="m-name">Module name</Label>
        <Input
          id="m-name"
          :model-value="form.name"
          placeholder="CRM"
          @update:model-value="onName"
        />
      </div>
      <div>
        <Label for="m-slug">Short name</Label>
        <Input id="m-slug" v-model="form.slug" placeholder="crm" :disabled="Boolean(module)" />
      </div>
    </div>
    <div>
      <Label for="m-desc">Description</Label>
      <Input id="m-desc" v-model="form.description" placeholder="Contacts, deals and pipelines" />
    </div>
    <div>
      <Label for="m-url">Website address</Label>
      <Input id="m-url" v-model="form.baseUrl" placeholder="https://app.example.com" />
      <p class="mt-1 text-xs text-ink/50">The tests of this module open pages on this site.</p>
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      <div>
        <Label for="m-expect">Wait for the page (seconds)</Label>
        <Input
          id="m-expect"
          type="number"
          placeholder="15"
          :model-value="String(form.expectTimeoutSeconds ?? '')"
          @update:model-value="
            (value) => (form.expectTimeoutSeconds = value === '' ? null : Number(value))
          "
        />
        <p class="mt-1 text-xs text-ink/50">How long a check waits. Raise it for a slow site.</p>
      </div>
      <label class="flex items-start gap-2 pt-6 text-sm">
        <input v-model="form.waitNetworkIdle" type="checkbox" class="mt-1" />
        <span>Wait for the page to settle after opening it</span>
      </label>
    </div>

    <div class="rounded-xl border border-ink/10 bg-ink/[0.02] p-4">
      <div class="mb-3 flex items-center gap-2 text-sm font-semibold">
        <KeyRound class="size-4 text-brand" /> Test account
        <span class="font-normal text-ink/45">(optional)</span>
      </div>
      <div v-if="module?.serverAccount && form.loginEmail === ''" class="mb-3 text-xs text-ink/60">
        Currently signs in with the server account <b>{{ module.serverAccount }}</b>. Fill the
        fields below to use your own.
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div>
          <Label for="m-email">Login email</Label>
          <Input id="m-email" v-model="form.loginEmail" type="email" autocomplete="off" />
        </div>
        <div>
          <Label for="m-pass">Password</Label>
          <Input
            id="m-pass"
            v-model="form.loginPassword"
            type="password"
            autocomplete="new-password"
            :placeholder="module?.loginEmail ? 'Leave empty to keep' : ''"
          />
        </div>
      </div>
      <p class="mt-3 flex items-start gap-1.5 text-xs text-ink/50">
        <ShieldCheck class="mt-0.5 size-3.5 shrink-0" /> The password is stored encrypted and is
        never shown again, not even to you.
      </p>
      <details class="mt-3 text-sm">
        <summary class="cursor-pointer text-xs font-medium text-ink/60">Login page details</summary>
        <div class="mt-3 grid gap-4 sm:grid-cols-3">
          <div>
            <Label for="m-lp">Login page</Label><Input id="m-lp" v-model="form.loginPath" />
          </div>
          <div>
            <Label for="m-ls">Button text</Label><Input id="m-ls" v-model="form.loginSubmit" />
          </div>
          <div>
            <Label for="m-ld">After login</Label><Input id="m-ld" v-model="form.loginDone" />
          </div>
        </div>
      </details>
    </div>

    <p
      v-if="local || problem"
      role="alert"
      class="rounded-lg border border-fail/20 bg-fail/10 px-3 py-2 text-sm font-medium text-fail"
    >
      {{ local || problem }}
    </p>
    <div class="flex justify-end gap-2">
      <Button variant="outline" @click="$emit('cancel')">Cancel</Button>
      <Button type="submit" :disabled="busy"
        ><Check /> {{ module ? "Save changes" : "Create module" }}</Button
      >
    </div>
  </form>
</template>
