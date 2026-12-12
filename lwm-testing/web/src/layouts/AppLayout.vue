<script setup lang="ts">
import { computed, ref } from "vue";
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import {
  Bug,
  ClipboardList,
  ChevronRight,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  ScrollText,
  ShieldCheck,
} from "@lucide/vue";
import type { Component } from "vue";
import type { TAccess } from "@shared/access";
import Logo from "@/components/Logo.vue";
import { signOut, useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

interface INavGroup {
  label: string;
  items: INavItem[];
}

interface INavItem {
  to: string;
  label: string;
  icon: Component;
  access: TAccess;
}

const NAV: INavGroup[] = [
  {
    label: "Testing",
    items: [
      { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, access: "user" },
      { to: "/modules", label: "Modules", icon: Layers, access: "user" },
      { to: "/tests", label: "Test cases", icon: ClipboardList, access: "user" },
      { to: "/runs", label: "Runs", icon: Play, access: "user" },
      { to: "/issues", label: "Open issues", icon: Bug, access: "user" },
    ],
  },
  {
    label: "Integrations",
    items: [
      { to: "/api-keys", label: "API keys", icon: KeyRound, access: "user" },
      { to: "/activity-logs", label: "Activity logs", icon: ScrollText, access: "user" },
    ],
  },
  {
    label: "Workspace",
    items: [{ to: "/admin", label: "Admin", icon: ShieldCheck, access: "admin" }],
  },
];

const route = useRoute();
const router = useRouter();
const { user, can } = useAuth();
const collapsed = ref(false);
const groups = computed(() =>
  NAV.map((group) => ({ ...group, items: group.items.filter((item) => can(item.access)) })).filter(
    (group) => group.items.length > 0,
  ),
);
const section = computed(() => String(route.meta.title ?? ""));
const initials = computed(() =>
  (user.value?.name ?? "")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase(),
);

async function leave(): Promise<void> {
  await signOut();
  await router.push("/login");
}
</script>

<template>
  <div class="flex h-full flex-col bg-paper">
    <header class="flex h-14 shrink-0 items-stretch border-b border-ink/10 bg-paper">
      <div
        :class="
          cn(
            'flex shrink-0 items-center border-r border-ink/10 px-4 transition-[width]',
            collapsed ? 'w-14 justify-center px-0' : 'w-52',
          )
        "
      >
        <Logo v-if="!collapsed" />
        <span v-else class="text-[15px] font-semibold text-brand">L</span>
      </div>

      <nav class="flex min-w-0 flex-1 items-center gap-2 px-6 text-sm" aria-label="Breadcrumb">
        <span class="text-ink/50">Workspace</span>
        <ChevronRight class="size-3.5 text-ink/30" />
        <span class="truncate font-medium">{{ section }}</span>
      </nav>

      <div class="flex items-stretch text-sm">
        <RouterLink
          to="/tests/new"
          class="flex items-center gap-2 border-l border-ink/10 px-5 font-medium text-ink/80 transition-colors hover:bg-ink/[0.03] hover:text-ink"
        >
          <Plus class="size-4 text-ink/50" /> New test case
        </RouterLink>
        <div class="flex items-center gap-2.5 border-l border-ink/10 px-5">
          <span
            class="grid size-7 shrink-0 place-items-center rounded-full bg-brand/10 text-[11px] font-semibold text-brand"
          >
            {{ initials }}
          </span>
          <div class="hidden leading-tight sm:block">
            <div class="max-w-40 truncate text-[13px] font-medium">{{ user?.name }}</div>
            <div class="text-[11px] text-ink/50">
              {{ user?.role === "admin" ? "Admin" : "Team member" }}
            </div>
          </div>
        </div>
        <button
          type="button"
          class="flex items-center gap-2 border-l border-ink/10 px-5 text-ink/60 transition-colors hover:bg-ink/[0.03] hover:text-ink"
          title="Sign out"
          aria-label="Sign out"
          @click="leave"
        >
          <LogOut class="size-4" />
        </button>
      </div>
    </header>

    <div class="flex min-h-0 flex-1">
      <aside
        :class="
          cn(
            'flex shrink-0 flex-col border-r border-ink/10 bg-paper transition-[width]',
            collapsed ? 'w-14' : 'w-52',
          )
        "
      >
        <nav class="flex flex-1 flex-col overflow-y-auto px-3 py-4">
          <div v-for="group in groups" :key="group.label" class="mb-5">
            <p
              v-if="!collapsed"
              class="px-3 pb-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink/40"
            >
              {{ group.label }}
            </p>
            <div v-else class="mx-3 mb-2 border-t border-ink/10" />
            <RouterLink
              v-for="item in group.items"
              :key="item.to"
              :to="item.to"
              custom
              v-slot="{ href, navigate, isActive }"
            >
              <a
                :href="href"
                :title="collapsed ? item.label : undefined"
                :class="
                  cn(
                    'group flex h-9 items-center gap-3 px-3 text-sm transition-colors',
                    collapsed && 'justify-center px-0',
                    isActive
                      ? 'bg-brand/10 font-medium text-brand'
                      : 'text-ink/70 hover:bg-ink/5 hover:text-ink',
                  )
                "
                @click="navigate"
              >
                <component
                  :is="item.icon"
                  :class="
                    cn(
                      'size-4 shrink-0 transition-colors',
                      isActive ? 'text-brand' : 'text-ink/40 group-hover:text-ink/70',
                    )
                  "
                  :stroke-width="1.75"
                />
                <span v-if="!collapsed">{{ item.label }}</span>
              </a>
            </RouterLink>
          </div>
        </nav>

        <div class="border-t border-ink/10 px-3 py-2">
          <button
            type="button"
            :class="
              cn(
                'flex h-9 w-full items-center gap-3 px-3 text-[13px] text-ink/50 transition-colors hover:bg-ink/5 hover:text-ink',
                collapsed && 'justify-center px-0',
              )
            "
            :aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
            @click="collapsed = !collapsed"
          >
            <component
              :is="collapsed ? PanelLeftOpen : PanelLeftClose"
              class="size-4"
              :stroke-width="1.75"
            />
            <span v-if="!collapsed">Collapse</span>
          </button>
        </div>
      </aside>

      <main class="min-w-0 flex-1 overflow-y-auto bg-ink/[0.015]">
        <div class="w-full px-6 py-6">
          <RouterView />
        </div>
      </main>
    </div>
  </div>
</template>
