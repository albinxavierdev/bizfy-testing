export function duration(ms: number | null): string {
  if (ms === null) {
    return "…";
  }
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const RELATIVE = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
];

/** "3 hours ago", "yesterday": for the cards; the full date goes in the tooltip. */
export function ago(iso: string): string {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) {
      return RELATIVE.format(Math.round(seconds / size), unit);
    }
  }
  return "just now";
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** A stable, soft colour per person, so avatars tell people apart at a glance. */
export function avatarStyle(name: string): { background: string; color: string } {
  let hash = 0;
  for (const char of name) {
    hash = (hash * 31 + char.charCodeAt(0)) % 360;
  }
  return { background: `hsl(${hash} 75% 93%)`, color: `hsl(${hash} 55% 32%)` };
}

/** How long a run took, from its two stamps ("1 m 04 s"); still going when `endedAt` is null. */
export function span(startedAt: string, endedAt: string | null): string {
  const seconds = Math.max(
    0,
    Math.round(
      ((endedAt ? new Date(endedAt) : new Date()).getTime() - new Date(startedAt).getTime()) / 1000,
    ),
  );
  return seconds < 60
    ? `${seconds} s`
    : `${Math.floor(seconds / 60)} m ${String(seconds % 60).padStart(2, "0")} s`;
}
