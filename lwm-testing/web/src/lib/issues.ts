import type { TIssueEventKind, TIssueSeverity, TIssueStatus } from "@shared/api";

/** How the team names the three states: the words say whose turn it is. */
export const ISSUE_STATUS_LABEL: Record<TIssueStatus, string> = {
  open: "Open",
  fixed: "Ready to retest",
  closed: "Verified",
};

export const ISSUE_STATUS_HINT: Record<TIssueStatus, string> = {
  open: "Waiting for an admin to fix it",
  fixed: "Fixed. Waiting for a team member to retest it",
  closed: "Retested and passing",
};

export const SEVERITY_LABEL: Record<TIssueSeverity, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

/** A coloured bar down the row's edge: how urgent it is, before a word is read. */
export const SEVERITY_STRIPE: Record<TIssueSeverity, string> = {
  low: "bg-ink/15",
  medium: "bg-ink/40",
  high: "bg-flaky",
  critical: "bg-fail",
};

export const EVENT_LABEL: Record<TIssueEventKind, string> = {
  opened: "reported this issue",
  comment: "commented",
  fixed: "marked it fixed",
  retest_passed: "retested it: passed, issue verified",
  retest_failed: "retested it: failed, issue reopened",
  reopened: "reopened it",
};
