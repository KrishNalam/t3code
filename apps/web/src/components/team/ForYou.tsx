/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import type { TeamBoard, TeamBoardResult, TeamIssue } from "@t3tools/contracts/team";
import { findTeamProject, teamQueue, teamUser } from "@t3tools/shared/teamBoard";
import { useNavigate, useSearch } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { XIcon } from "lucide-react";
import { type ReactNode, useSyncExternalStore } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { environmentAtomList, environmentIdsKey } from "../../state/environmentAtomList";
import { useEnvironments } from "../../state/environments";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import ChatMarkdown from "../ChatMarkdown";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { type CardContent, ForYouGrid } from "./ForYouGrid";
import type { ForYouCardId } from "./forYouLayout";
import { TeamAlertSettings } from "./TeamAlertSettings";
import {
  displayName,
  formatEventTime,
  projectLabel,
  ProjectTag,
  STATUS,
  teamProjectNames,
} from "./teamDisplay";
import { TeamIssueDetail } from "./TeamIssueDetail";
import { TeamUpdates } from "./TeamUpdates";

const scheduledTasksAtom = environmentAtomList("team-scheduled-tasks", (environmentId) =>
  serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
);

/** How long after its start a run's own conversation can appear. */
const RUN_THREAD_WINDOW_MS = 2 * 60_000;

/** The viewer's day, as cards they can rearrange. */
export function ForYou({
  board,
  environmentId,
  result,
  customizing,
}: {
  board: TeamBoard | null;
  environmentId: EnvironmentId | null;
  result: TeamBoardResult | null;
  customizing: boolean;
}) {
  const navigate = useNavigate();
  const projects = useProjects();
  const shells = useQuietThreadShells();
  const day = useSyncExternalStore(subscribeDay, localDay);
  const { daily, otherRuns } = useScheduledRuns();
  const briefing = result?.briefing;
  const applications = briefing?.applications ?? [];
  const toApply = briefing?.toApply ?? [];

  const selectedId = useSearch({ from: "/_chat/team" }).issue ?? null;
  const selected = board?.issues.find((issue) => issue.id === selectedId);
  const showIssue = (issue: number | null) =>
    void navigate({ to: "/team", search: { view: "you", ...(issue ? { issue } : {}) } });
  const openThread = (environmentId: EnvironmentId, threadId: ThreadId) =>
    void navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
  const openSchedule = () => void navigate({ to: "/settings/scheduled-tasks" });

  const queue = board ? teamQueue(board) : [];
  const agentsWork = (board?.issues ?? []).filter(
    (issue) =>
      issue.status === "inProgress" &&
      issue.assignee !== null &&
      issue.assignee !== board?.viewer &&
      teamUser(issue.assignee) === board?.viewer,
  );
  const free = (board?.issues ?? []).filter((issue) => issue.status === "open");
  const names = [
    ...new Set([
      // Projects nobody has started have no link yet.
      ...(board
        ? [...board.projects.map((project) => project.name), ...teamProjectNames(board)]
        : []
      ).filter((name) => findTeamProject(board?.projects ?? [], name)?.link !== ""),
      ...projects.map((p) => p.title).filter((name) => !/^(no project|daily brief)$/i.test(name)),
    ]),
  ].toSorted((a, b) => a.localeCompare(b));
  const openProject = (name: string) => {
    const project = projects.find((p) => p.title === name);
    const latest =
      project &&
      shells
        .filter((t) => t.projectId === project.id && t.environmentId === project.environmentId)
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (latest) openThread(latest.environmentId, latest.id);
    else void navigate({ to: "/team", search: { view: "issues", project: name } });
  };
  const issueCard = (issues: readonly TeamIssue[], empty: string): CardContent => ({
    count: issues.length,
    body: (
      <IssueRows
        issues={issues}
        empty={empty}
        board={board}
        onOpen={(issue) => showIssue(issue.id)}
      />
    ),
  });

  const content: Record<ForYouCardId, CardContent> = {
    today: {
      title: new Date(day).toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
      }),
      accent: true,
      body: (
        <div className="flex min-h-full flex-col items-start gap-3">
          <h3 className="text-2xl font-semibold tracking-tight text-balance">
            {!board
              ? "Your day"
              : queue.length === 0
                ? "You're caught up on issues"
                : queue.length === 1
                  ? "1 issue needs your attention"
                  : `${queue.length} issues need your attention`}
          </h3>
          {queue[0] ? (
            <>
              <p className="text-sm break-words text-muted-foreground" dir="auto">
                {`First up: ${queue[0].title}`}
              </p>
              <Button size="sm" onClick={() => showIssue(queue[0]!.id)}>
                {`Open #${queue[0].id}`}
              </Button>
            </>
          ) : null}
          {briefing?.today ? <ChatMarkdown cwd={undefined} text={briefing.today} /> : null}
          <dl className="mt-auto flex flex-wrap gap-x-6 gap-y-2 pt-2">
            {board ? <Stat label="Agents working" value={agentsWork.length} /> : null}
            <Stat label="Jobs to apply to" value={toApply.length} />
            <Stat label="Applied" value={applications.length} />
          </dl>
        </div>
      ),
    },
    todos: { body: <Todos key={day} day={day} /> },
    waiting: issueCard(queue, "Nothing is waiting on you."),
    agents: issueCard(agentsWork, "None of your agents are on an issue right now."),
    free: issueCard(free, "No issues are free to claim."),
    brief: {
      badge: daily?.task.lastRunStatus === "failed" ? <Badge variant="error">Failed</Badge> : null,
      action: daily?.threadId
        ? {
            label: "Open conversation",
            onClick: () => openThread(daily.environmentId, daily.threadId!),
          }
        : { label: "Schedule", onClick: openSchedule },
      body: daily ? (
        <div className="flex flex-col gap-3 text-sm">
          <p className="text-xs text-muted-foreground">
            {[
              daily.task.lastRunAt &&
                `Last run ${formatEventTime(Date.parse(daily.task.lastRunAt))}`,
              daily.task.nextRunAt &&
                `Next run ${formatEventTime(Date.parse(daily.task.nextRunAt))}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {daily.threadId ? (
            <Report
              key={`${daily.completedAt}${daily.threadId}`}
              environmentId={daily.environmentId}
              threadId={daily.threadId}
              task={daily.task}
            />
          ) : null}
        </div>
      ) : (
        <Hint>Connect the machine running Daily Brief to see your latest Outbox report.</Hint>
      ),
    },
    apply: {
      count: toApply.length,
      body: (
        <Rows empty="Nothing left to apply to.">
          {toApply.map(({ company, role, link }) => (
            <Row
              key={company + role}
              title={company}
              detail={role}
              trailing={
                link ? (
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs underline underline-offset-2"
                    aria-label={`Open the ${company} posting`}
                  >
                    Open posting
                  </a>
                ) : null
              }
            />
          ))}
        </Rows>
      ),
    },
    applied: {
      count: applications.length,
      body: (
        <Rows empty="No applications recorded.">
          {applications.map(({ date, company, role }) => (
            <Row
              key={date + company + role}
              title={company}
              detail={role}
              trailing={<span className="text-xs text-muted-foreground">{shortDay(date)}</span>}
            />
          ))}
        </Rows>
      ),
    },
    hackathons: {
      body: briefing?.hackathons ? (
        <div className="text-sm">
          <ChatMarkdown cwd={undefined} text={briefing.hackathons} />
        </div>
      ) : (
        <Hint>
          {names.filter((name) => /hackathon|hacks\b/i.test(name)).join(" · ") ||
            "No hackathons recorded yet."}
        </Hint>
      ),
    },
    projects: {
      count: names.length,
      body: (
        <div className="flex flex-wrap gap-2">
          {names.map((name) => (
            <Button key={name} variant="outline" size="sm" onClick={() => openProject(name)}>
              {name}
            </Button>
          ))}
        </div>
      ),
    },
    scheduled: {
      count: otherRuns.length,
      action: { label: "Schedule", onClick: openSchedule },
      body: (
        <Rows empty="No other agents run on a schedule.">
          {otherRuns.map(({ environmentId, task, threadId }) => (
            <Row
              key={`${environmentId}:${task.id}`}
              title={task.title}
              detail={
                task.lastRunAt
                  ? `Last run ${formatEventTime(Date.parse(task.lastRunAt))}`
                  : task.nextRunAt
                    ? `First run ${formatEventTime(Date.parse(task.nextRunAt))}`
                    : "Hasn't run yet"
              }
              trailing={
                task.lastRunStatus === "failed" ? <Badge variant="error">Failed</Badge> : null
              }
              onClick={() =>
                threadId === null ? openSchedule() : openThread(environmentId, threadId)
              }
            />
          ))}
        </Rows>
      ),
    },
    alerts: {
      body:
        environmentId && result ? (
          <TeamAlertSettings environmentId={environmentId} result={result} />
        ) : null,
    },
    updates: {
      body: board ? (
        <div className="flex flex-col gap-4">
          <TeamUpdates board={board} />
        </div>
      ) : null,
    },
  };

  return (
    <>
      <ForYouGrid content={content} hasBoard={board !== null} customizing={customizing} />
      <Dialog open={selected !== undefined} onOpenChange={(open) => !open && showIssue(null)}>
        <DialogPopup>
          {selected && board && environmentId ? (
            <>
              <DialogHeader>
                <DialogTitle>{selected.title}</DialogTitle>
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {`#${selected.id} · ${selected.assignee === null ? "Free to claim" : displayName(selected.assignee)}`}
                  <ProjectTag name={projectLabel(board, selected.project)} />
                  <Badge variant={STATUS[selected.status].variant}>
                    {STATUS[selected.status].label}
                  </Badge>
                </p>
              </DialogHeader>
              <DialogPanel>
                <TeamIssueDetail
                  key={selected.id}
                  issue={selected}
                  board={board}
                  environmentId={environmentId}
                />
              </DialogPanel>
            </>
          ) : null}
        </DialogPopup>
      </Dialog>
    </>
  );
}

/** Scheduled agents on every connected machine, with the Outbox brief apart from the rest. */
function useScheduledRuns() {
  const projects = useProjects();
  const shells = useQuietThreadShells();
  const { environments } = useEnvironments();
  const ids = environments.flatMap((environment) =>
    environment.connection.phase === "connected" && environment.serverConfig !== null
      ? [environment.environmentId]
      : [],
  );
  const results = useAtomValue(scheduledTasksAtom(environmentIdsKey(ids)));
  const lastThread = (environmentId: EnvironmentId, task: ScheduledTask) => {
    if (task.threadMode !== "new_thread" && task.threadId !== null) return task.threadId;
    if (task.lastRunAt === null) return null;
    const ranAt = Date.parse(task.lastRunAt);
    return (
      shells
        .map((shell) => ({
          shell,
          delay: Date.parse(shell.createdAt) - ranAt,
        }))
        .filter(
          ({ shell, delay }) =>
            shell.environmentId === environmentId &&
            shell.projectId === task.projectId &&
            Math.abs(delay) < RUN_THREAD_WINDOW_MS,
        )
        .toSorted((a, b) => Math.abs(a.delay) - Math.abs(b.delay))[0]?.shell.id ?? null
    );
  };
  const runs = ids
    .flatMap((environmentId, index) =>
      (AsyncResult.getOrElse(results[index]!, () => null)?.tasks ?? [])
        .filter((task) => task.enabled)
        .map((task) => ({ environmentId, task, threadId: lastThread(environmentId, task) })),
    )
    .toSorted((a, b) => (b.task.lastRunAt ?? "").localeCompare(a.task.lastRunAt ?? ""));
  const daily = runs.find(
    ({ task, environmentId }) =>
      /daily brief|outbox/i.test(task.title) ||
      projects.some(
        (p) =>
          p.environmentId === environmentId &&
          p.id === task.projectId &&
          p.title.toLowerCase() === "daily brief",
      ),
  );
  const source =
    daily &&
    shells.find(
      (shell) => shell.environmentId === daily.environmentId && shell.id === daily.threadId,
    );
  return {
    daily: daily && { ...daily, completedAt: String(source?.latestRun?.completedAt) },
    otherRuns: runs.filter((run) => run !== daily),
  };
}

function Report({
  environmentId,
  threadId,
  task,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  task: ScheduledTask;
}) {
  const query = useEnvironmentQuery(
    orchestrationEnvironment.briefingMessages({
      environmentId,
      input: { threadId, fields: ["messages", "runs"] },
    }),
  );
  const messages = query.data?.messages ?? [];
  const prompt = messages.findLast(
    (message) => message.role === "user" && message.scheduledTaskId === task.id,
  );
  const run = prompt && query.data?.runs.find((candidate) => candidate.userMessageId === prompt.id);
  const report =
    run &&
    messages.findLast(
      (message) => message.role === "assistant" && message.runId === run.id && !message.streaming,
    );
  return report ? (
    <ChatMarkdown text={report.text} cwd={undefined} />
  ) : (
    <p className="text-sm text-muted-foreground">
      {query.error ??
        (query.isPending ? "Loading brief…" : "No completed report found for this run.")}
    </p>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
      <dd className="text-base font-semibold text-foreground tabular-nums">{value}</dd>
      <dt>{label}</dt>
    </div>
  );
}

function Rows({ empty, children }: { empty: string; children: readonly ReactNode[] }) {
  return children.length === 0 ? <Hint>{empty}</Hint> : <ul className="-mx-2">{children}</ul>;
}

function Row({
  title,
  detail,
  trailing,
  onClick,
}: {
  title: string;
  detail: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm break-words" dir="auto">
          {title}
        </span>
        <span className="block text-xs break-words text-muted-foreground">{detail}</span>
      </span>
      {trailing ? <span className="shrink-0">{trailing}</span> : null}
    </>
  );
  const layout = "flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left";
  return (
    <li>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={cn(
            layout,
            "cursor-pointer hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          )}
        >
          {inner}
        </button>
      ) : (
        <div className={layout}>{inner}</div>
      )}
    </li>
  );
}

function IssueRows({
  issues,
  empty,
  board,
  onOpen,
}: {
  issues: readonly TeamIssue[];
  empty: string;
  board: TeamBoard | null;
  onOpen: (issue: TeamIssue) => void;
}) {
  return (
    <Rows empty={empty}>
      {issues.map((issue) => (
        <Row
          key={issue.id}
          title={issue.title}
          detail={
            <span className="mt-0.5 flex flex-wrap items-center gap-2">
              {`#${issue.id}`}
              <ProjectTag name={board ? projectLabel(board, issue.project) : issue.project} />
            </span>
          }
          trailing={
            <Badge variant={STATUS[issue.status].variant}>{STATUS[issue.status].label}</Badge>
          }
          onClick={() => onOpen(issue)}
        />
      ))}
    </Rows>
  );
}

const shortDay = (date: string) =>
  new Date(date + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });

function localDay() {
  return new Date().toDateString();
}
function subscribeDay(refresh: () => void) {
  const timer = setInterval(refresh, 60000);
  return () => clearInterval(timer);
}

const TodoList = Schema.Array(Schema.Struct({ text: Schema.String, done: Schema.Boolean }));

function Todos({ day }: { day: string }) {
  const [todos, setTodos] = useLocalStorage("briefing:todos:" + day, [], TodoList);
  return (
    <div className="flex flex-col gap-3 text-sm">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const text = String(new FormData(form).get("todo") ?? "").trim();
          if (!text || todos.some((item) => item.text === text)) return;
          setTodos((list) => [...list, { text, done: false }]);
          form.reset();
        }}
      >
        <Input
          name="todo"
          size="sm"
          aria-label="New to-do"
          placeholder="Add something for today"
          maxLength={500}
        />
        <Button type="submit" size="sm" variant="outline">
          Add
        </Button>
      </form>
      {todos.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Starts fresh each day. Saved on this device only.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {todos.map((todo, i) => (
            <li key={todo.text} className="flex items-center gap-2">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                <Checkbox
                  checked={todo.done}
                  onCheckedChange={(done) =>
                    setTodos((list) =>
                      list.map((item, index) => (index === i ? { ...item, done } : item)),
                    )
                  }
                />
                <span
                  dir="auto"
                  className={cn(
                    "min-w-0 break-words",
                    todo.done && "text-muted-foreground line-through",
                  )}
                >
                  {todo.text}
                </span>
              </label>
              <Button
                variant="ghost-muted"
                size="icon-xs"
                aria-label={`Remove ${todo.text}`}
                onClick={() => setTodos((list) => list.filter((_, index) => index !== i))}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
