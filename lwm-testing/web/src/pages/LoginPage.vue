<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { Check } from "@lucide/vue";
import Logo from "@/components/Logo.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import Label from "@/components/ui/Label.vue";
import { ApiError } from "@/lib/api";
import { signIn } from "@/lib/auth";

const router = useRouter();
const email = ref("");
const password = ref("");
const problem = ref("");
const busy = ref(false);

async function submit(): Promise<void> {
  problem.value = "";
  busy.value = true;
  try {
    await signIn(email.value, password.value);
    await router.push("/");
  } catch (error) {
    problem.value =
      error instanceof ApiError ? error.message : "Enter a valid email and your password.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="grid h-full lg:grid-cols-2">
    <section
      class="relative hidden flex-col justify-between overflow-hidden border-r border-ink/10 bg-brand/[0.04] p-14 lg:flex"
    >
      <div
        class="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-brand/10 blur-3xl"
      />
      <div
        class="pointer-events-none absolute -bottom-32 -left-16 size-96 rounded-full bg-brand/10 blur-3xl"
      />
      <Logo class="relative" />
      <div class="relative">
        <h2 class="max-w-md text-4xl font-semibold leading-tight tracking-tight">
          Write a test in YAML.<br /><span class="text-brand">Run it with one click.</span>
        </h2>
        <ul class="mt-10 space-y-4 text-ink/70">
          <li
            v-for="line in [
              'Modules hold your test cases',
              'Secrets stay with the admin',
              'Live results for every run',
            ]"
            :key="line"
            class="flex items-center gap-3"
          >
            <span class="grid size-5 place-items-center rounded-full bg-brand text-paper">
              <Check class="size-3" :stroke-width="3" />
            </span>
            {{ line }}
          </li>
        </ul>
      </div>
      <p class="relative text-sm text-ink/40">End-to-end testing for the whole team</p>
    </section>

    <section class="flex items-center justify-center p-8">
      <form class="w-full max-w-sm" @submit.prevent="submit">
        <div class="mb-10 lg:hidden"><Logo /></div>
        <h1 class="text-2xl font-semibold tracking-tight">Sign in</h1>
        <p class="mt-1 text-ink/60">Use the account your admin created for you.</p>

        <div class="mt-8 space-y-4">
          <div>
            <Label for="email">Email</Label>
            <Input
              id="email"
              v-model="email"
              type="email"
              autocomplete="username"
              placeholder="you@company.com"
            />
          </div>
          <div>
            <Label for="password">Password</Label>
            <Input
              id="password"
              v-model="password"
              type="password"
              autocomplete="current-password"
            />
          </div>
          <p
            v-if="problem"
            role="alert"
            class="rounded-lg border border-ink/15 bg-ink/5 px-3 py-2 text-sm font-medium"
          >
            {{ problem }}
          </p>
          <Button type="submit" size="lg" class="w-full" :disabled="busy">
            {{ busy ? "Signing in…" : "Sign in" }}
          </Button>
        </div>
      </form>
    </section>
  </div>
</template>
