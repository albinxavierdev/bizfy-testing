<script setup lang="ts">
import { onMounted, ref } from "vue";
import { UserPlus, UserX, UserCheck } from "@lucide/vue";
import { createUserBodySchema, userAnswerSchema, usersAnswerSchema } from "@shared/api";
import type { IUser } from "@shared/api";
import Badge from "@/components/ui/Badge.vue";
import Button from "@/components/ui/Button.vue";
import Card from "@/components/ui/Card.vue";
import Input from "@/components/ui/Input.vue";
import Label from "@/components/ui/Label.vue";
import PageHeader from "@/components/PageHeader.vue";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const { user: me } = useAuth();
const users = ref<IUser[]>([]);
const form = ref({ name: "", email: "", password: "" });
const problem = ref("");
const busy = ref(false);

async function load(): Promise<void> {
  users.value = (await api("GET", "/api/users", usersAnswerSchema)).users;
}

async function create(): Promise<void> {
  problem.value = "";
  const parsed = createUserBodySchema.safeParse(form.value);
  if (!parsed.success) {
    problem.value = parsed.error.issues.map((issue) => issue.message).join(". ");
    return;
  }
  busy.value = true;
  try {
    await api("POST", "/api/users", userAnswerSchema, parsed.data);
    form.value = { name: "", email: "", password: "" };
    await load();
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not create the account.";
  } finally {
    busy.value = false;
  }
}

async function toggle(target: IUser): Promise<void> {
  problem.value = "";
  try {
    await api(
      "POST",
      `/api/users/${target.id}/${target.disabled ? "enable" : "disable"}`,
      userAnswerSchema,
      {},
    );
    await load();
  } catch (error) {
    problem.value = error instanceof ApiError ? error.message : "Could not change the account.";
  }
}

onMounted(load);
</script>

<template>
  <PageHeader title="Admin" text="Create accounts for your team members." />

  <div class="grid gap-6 lg:grid-cols-5">
    <Card class="lg:col-span-3">
      <div class="border-b border-ink/10 px-6 py-4 font-semibold">Accounts</div>
      <ul class="divide-y divide-ink/10">
        <li
          v-for="account in users"
          :key="account.id"
          class="flex items-center justify-between gap-4 px-6 py-3.5"
        >
          <div class="min-w-0">
            <div
              class="truncate font-medium"
              :class="account.disabled && 'text-ink/40 line-through'"
            >
              {{ account.name }}
            </div>
            <div class="truncate text-xs text-ink/50">{{ account.email }}</div>
          </div>
          <div class="flex items-center gap-2">
            <Badge :tone="account.role === 'admin' ? 'brand' : 'ink'">{{
              account.role === "admin" ? "Admin" : "Team member"
            }}</Badge>
            <Badge v-if="account.disabled" tone="fail">Disabled</Badge>
            <Button
              v-if="account.id !== me?.id && account.role !== 'admin'"
              variant="outline"
              size="sm"
              @click="toggle(account)"
            >
              <component :is="account.disabled ? UserCheck : UserX" />
              {{ account.disabled ? "Enable" : "Disable" }}
            </Button>
          </div>
        </li>
      </ul>
    </Card>

    <Card class="lg:col-span-2">
      <form class="space-y-4 p-6" @submit.prevent="create">
        <div class="font-semibold">New account</div>
        <div>
          <Label for="name">Name</Label>
          <Input id="name" v-model="form.name" />
        </div>
        <div>
          <Label for="new-email">Email</Label>
          <Input id="new-email" v-model="form.email" type="email" autocomplete="off" />
        </div>
        <div>
          <Label for="new-password">Password</Label>
          <Input
            id="new-password"
            v-model="form.password"
            type="password"
            autocomplete="new-password"
            placeholder="At least 10 characters"
          />
        </div>
        <p class="rounded-lg bg-ink/[0.03] px-3 py-2 text-xs text-ink/60">
          New accounts are team members. They can create modules and test cases and run them.
        </p>
        <p
          v-if="problem"
          role="alert"
          class="rounded-lg border border-fail/20 bg-fail/10 px-3 py-2 text-sm font-medium text-fail"
        >
          {{ problem }}
        </p>
        <Button type="submit" class="w-full" :disabled="busy"><UserPlus /> Create account</Button>
      </form>
    </Card>
  </div>
</template>
