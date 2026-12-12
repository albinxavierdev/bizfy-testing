import { createRouter, createWebHistory } from "vue-router";
import AppLayout from "@/layouts/AppLayout.vue";
import { loadSession, useAuth } from "@/lib/auth";
import AdminPage from "@/pages/AdminPage.vue";
import ActivityLogsPage from "@/pages/ActivityLogsPage.vue";
import ApiKeysPage from "@/pages/ApiKeysPage.vue";
import DashboardPage from "@/pages/DashboardPage.vue";
import IssueDetailPage from "@/pages/IssueDetailPage.vue";
import IssuesPage from "@/pages/IssuesPage.vue";
import ModuleDetailPage from "@/pages/ModuleDetailPage.vue";
import ModulesPage from "@/pages/ModulesPage.vue";
import RunDetailPage from "@/pages/RunDetailPage.vue";
import RunsPage from "@/pages/RunsPage.vue";
import TestEditorPage from "@/pages/TestEditorPage.vue";
import TestsPage from "@/pages/TestsPage.vue";
import LoginPage from "@/pages/LoginPage.vue";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/login", component: LoginPage, meta: { title: "Sign in", public: true } },
    {
      path: "/",
      component: AppLayout,
      redirect: "/dashboard",
      children: [
        { path: "dashboard", component: DashboardPage, meta: { title: "Dashboard" } },
        { path: "modules", component: ModulesPage, meta: { title: "Modules" } },
        { path: "modules/:id", component: ModuleDetailPage, meta: { title: "Module" } },
        { path: "tests", component: TestsPage, meta: { title: "Test cases" } },
        { path: "tests/:id", component: TestEditorPage, meta: { title: "Test case" } },
        { path: "runs", component: RunsPage, meta: { title: "Runs" } },
        { path: "runs/:id", component: RunDetailPage, meta: { title: "Run" } },
        { path: "issues", component: IssuesPage, meta: { title: "Open issues" } },
        { path: "issues/:id", component: IssueDetailPage, meta: { title: "Issue" } },
        { path: "api-keys", component: ApiKeysPage, meta: { title: "API keys" } },
        { path: "activity-logs", component: ActivityLogsPage, meta: { title: "Activity logs" } },
        { path: "admin", component: AdminPage, meta: { title: "Admin", access: "admin" } },
      ],
    },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});

router.beforeEach(async (to) => {
  const auth = useAuth();
  if (!auth.loaded.value) {
    await loadSession();
  }
  if (to.meta.public) {
    return auth.user.value ? "/" : true;
  }
  if (!auth.user.value) {
    return "/login";
  }
  if (to.meta.access === "admin" && !auth.can("admin")) {
    return "/";
  }
  return true;
});
