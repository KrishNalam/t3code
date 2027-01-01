/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { TeamBoard, TeamIssue, TeamIssueStatus } from "@t3tools/contracts/team";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  findTeamProject,
  isOnBoard,
  isRoughIdea,
  type teamProjectStage,
  teamUser,
} from "@t3tools/shared/teamBoard";
import type { CSSProperties, ReactNode } from "react";

import { cn } from "../../lib/utils";
import { Badge } from "../ui/badge";
import { Label } from "../ui/label";

export const STATUS = {
  open: { label: "Open", variant: "outline" },
  assigned: { label: "Assigned", variant: "secondary" },
  inProgress: { label: "In progress", variant: "info" },
  blocked: { label: "Blocked", variant: "error" },
  review: { label: "Needs check", variant: "warning" },
  done: { label: "Done", variant: "success" },
} as const satisfies Record<TeamIssueStatus, { label: string; variant: string }>;

const DOTS: Record<TeamIssueStatus, string> = {
  open: "border-muted-foreground/60",
  assigned: "border-muted-foreground bg-muted-foreground/40",
  inProgress: "border-info bg-info",
  blocked: "border-destructive bg-destructive",
  review: "border-warning bg-warning",
  done: "border-success bg-success",
};

/** The status as a color, for lists where a word on every row would be noise. */
export function StatusDot({ issue }: { issue: TeamIssue }) {
  return (
    <span
      role="img"
      aria-label={STATUS[issue.status].label}
      className={cn(
        "size-2.5 shrink-0 rounded-full border-2",
        DOTS[issue.status],
        isRoughIdea(issue) && "border-dashed",
      )}
    />
  );
}

/** Agents often put a whole description in the title. */
export function splitTitle(title: string): { readonly heading: string; readonly body: string } {
  const [heading = "", ...rest] = title.trim().split("\n");
  return { heading, body: rest.join("\n").trim() };
}

export const PROJECT_STAGE = {
  ready: { label: "Ready to use", variant: "success" },
  inProgress: { label: "In progress", variant: "info" },
  notStarted: { label: "Not started", variant: "outline" },
} as const satisfies Record<
  ReturnType<typeof teamProjectStage>,
  { label: string; variant: string }
>;

export const NO_PROJECT = "No project yet";

/** With `viewer`, that person's own agents are "Your agent". */
export const displayName = (identity: string, viewer?: string) =>
  !identity.includes("/")
    ? identity
    : teamUser(identity) === viewer
      ? "Your agent"
      : `${teamUser(identity)}'s agent`;

/** The time for today, the date for any other day. */
export function shortEventTime(atMs: number): string {
  const at = new Date(atMs);
  return at.toDateString() === new Date().toDateString()
    ? at.toLocaleTimeString(undefined, { timeStyle: "short" })
    : at.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export const formatEventTime = (atMs: number) =>
  new Date(atMs).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function commandError(result: Parameters<typeof squashAtomCommandFailure>[0]): string {
  const failure = squashAtomCommandFailure(result);
  return failure instanceof Error ? failure.message : "The change wasn't saved.";
}

/** Projects teammates can see: public ones, and names that only issues use. */
export function teamProjectNames(board: TeamBoard): readonly string[] {
  const names = new Map<string, string>();
  for (const project of board.projects) {
    if (isOnBoard(project, board)) names.set(project.name.toLowerCase(), project.name);
  }
  for (const { project } of board.issues) {
    if (project && !names.has(project.toLowerCase())) names.set(project.toLowerCase(), project);
  }
  return [...names.values()].toSorted((a, b) => a.localeCompare(b));
}

export const projectLabel = (board: TeamBoard, name: string) =>
  findTeamProject(board.projects, name)?.name ?? name;

const TAG_COLORS = ["#2563eb", "#16a34a", "#d97706", "#db2777", "#7c3aed", "#0891b2", "#dc2626"];

function tagColor(name: string): string {
  let hash = 0;
  for (const character of name.toLowerCase()) hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
  return TAG_COLORS[hash % TAG_COLORS.length]!;
}

/** The same project always gets the same color. */
export function ProjectTag({ name }: { name: string }) {
  return name ? (
    <Badge variant="label" style={{ "--label": tagColor(name) } as CSSProperties}>
      {name}
    </Badge>
  ) : (
    <Badge variant="outline">{NO_PROJECT}</Badge>
  );
}

/** A web address opens; a branch or folder is only shown. */
export function LinkOrPath({ value }: { value: string }) {
  return /^https?:\/\//i.test(value) ? (
    <a
      href={value}
      target="_blank"
      rel="noreferrer"
      dir="ltr"
      className="break-all underline underline-offset-2 hover:text-foreground"
    >
      {value.replace(/^https?:\/\//i, "")}
    </a>
  ) : (
    <code dir="ltr" className="break-all text-xs">
      {value}
    </code>
  );
}

export function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

export function ErrorNote({ children }: { children: string | null }) {
  return children === null ? null : (
    <p role="alert" className="text-xs text-destructive-foreground">
      {children}
    </p>
  );
}
