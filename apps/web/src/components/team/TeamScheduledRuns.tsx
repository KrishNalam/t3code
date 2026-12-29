/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { type ReactNode, useSyncExternalStore } from "react";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { Input } from "../ui/input";
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { useNavigate } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import type { TeamBoard, TeamBoardResult } from "@t3tools/contracts/team";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { teamQueue } from "@t3tools/shared/teamBoard";
import { useEnvironmentQuery } from "../../state/query";
import { orchestrationEnvironment } from "../../state/orchestration";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { teamProjectNames } from "./teamDisplay";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { environmentAtomList, environmentIdsKey } from "../../state/environmentAtomList";
import { useEnvironments } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { Badge } from "../ui/badge";
import { formatEventTime } from "./teamDisplay";

const scheduledTasksAtom = environmentAtomList("team-scheduled-tasks", (environmentId) =>
  serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
);

/** How long after its start a run's own conversation can appear. */
const RUN_THREAD_WINDOW_MS = 2 * 60_000;

/** The viewer's day: to-dos, issues, latest Outbox brief, applications, projects and scheduled agents. */
export function TeamScheduledRuns({
  board,
  briefing,
  children,
}: {
  board: TeamBoard | null;
  briefing: TeamBoardResult["briefing"];
  /** The viewer's issues, right under the summary. */
  children?: ReactNode;
}) {
  const projects = useProjects();
  const queue = board ? teamQueue(board) : [];
  const first = queue[0];
  const navigate = useNavigate();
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
  const names = new Set([
    ...(board ? teamProjectNames(board) : []),
    ...projects.map((p) => p.title).filter((name) => !/^(no project|daily brief)$/i.test(name)),
  ]);
  const otherRuns = runs.filter((run) => run !== daily);
  const applications = briefing?.applications ?? [];
  const toApply = briefing?.toApply ?? [];
  const hacks = [...names].filter((name) => /hackathon|hacks\b/i.test(name));
  const day = useSyncExternalStore(subscribeDay, localDay);
  const date = new Date(day).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  return (
    <>
      <section className="flex flex-col items-start gap-3 rounded-xl border border-success/20 bg-success/5 p-5">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-success-foreground">
          Daily briefing · {date}
        </p>
        <h2 className="text-2xl font-semibold tracking-tight">
          {!board
            ? "Your day"
            : !first
              ? "You're caught up on issues"
              : queue.length === 1
                ? "1 issue needs your attention"
                : queue.length + " issues need your attention"}
        </h2>
        {first && (
          <>
            <p className="text-sm">
              {first.title}
              {first.project && " · " + first.project}
            </p>
            <Button
              size="sm"
              onClick={() =>
                void navigate({ to: "/team", search: { view: "you", issue: first.id } })
              }
            >
              Open #{first.id} →
            </Button>
          </>
        )}
        <Today key={day} day={day} />
        {briefing?.today && <ChatMarkdown cwd={undefined} text={briefing.today} />}
      </section>
      {children}
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            Outbox brief
            {daily?.task.lastRunStatus === "failed" ? <Badge variant="error">Failed</Badge> : null}
          </h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void (daily?.threadId
                ? navigate({
                    to: "/$environmentId/$threadId",
                    params: { environmentId: daily.environmentId, threadId: daily.threadId },
                  })
                : navigate({ to: "/settings/scheduled-tasks" }))
            }
          >
            {daily?.threadId ? "Open conversation" : "Scheduled tasks"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {!daily
            ? "Connect the machine running Daily Brief to see your latest Outbox report."
            : [
                daily.task.lastRunAt &&
                  "Last run " + new Date(daily.task.lastRunAt).toLocaleString(),
                daily.task.nextRunAt &&
                  "Next run " + new Date(daily.task.nextRunAt).toLocaleString(),
              ]
                .filter(Boolean)
                .join(" · ")}
        </p>
        {daily?.threadId && (
          <Report
            key={String(source?.latestRun?.completedAt) + daily.threadId}
            environmentId={daily.environmentId}
            threadId={daily.threadId}
            task={daily.task}
          />
        )}
      </section>
      <section className="flex min-w-0 flex-col gap-2">
        <h2 className="text-sm font-medium">Jobs to apply to · {toApply.length}</h2>
        {toApply.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing left to apply to.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {toApply.map(({ company, role, link }) => (
              <li key={company + role} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <JobTitle company={company} role={role} />
                {link ? (
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 underline underline-offset-2"
                    aria-label={`Open the ${company} posting`}
                  >
                    Open posting
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex min-w-0 flex-col gap-2">
        <h2 className="text-sm font-medium">Applied · {applications.length}</h2>
        {applications.length === 0 ? (
          <p className="text-sm text-muted-foreground">No applications recorded.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {applications.map(({ date: applied, company, role }) => (
              <li
                key={applied + company + role}
                className="flex items-center gap-3 px-3 py-2.5 text-sm"
              >
                <JobTitle company={company} role={role} />
                <span className="shrink-0 text-xs text-muted-foreground">{shortDay(applied)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex min-w-0 flex-col gap-2 text-sm">
        <h2 className="font-medium">Hackathons</h2>
        {briefing?.hackathons ? (
          <ChatMarkdown cwd={undefined} text={briefing.hackathons} />
        ) : (
          <p className="text-muted-foreground">
            {hacks.join(" · ") || "No hackathons recorded yet."}
          </p>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Your projects · {names.size}</h2>
        <div className="flex flex-wrap gap-2">
          {[...names].sort().map((name) => (
            <Button
              key={name}
              variant="outline"
              size="sm"
              onClick={() => {
                const project = projects.find((p) => p.title === name);
                const latest =
                  project &&
                  shells
                    .filter(
                      (t) =>
                        t.projectId === project.id && t.environmentId === project.environmentId,
                    )
                    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
                void (latest
                  ? navigate({
                      to: "/$environmentId/$threadId",
                      params: { environmentId: latest.environmentId, threadId: latest.id },
                    })
                  : navigate({ to: "/team", search: { view: "issues", project: name } }));
              }}
            >
              {name}
            </Button>
          ))}
        </div>
      </section>
      {otherRuns.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">Your scheduled agents</h2>
          <ul className="divide-y overflow-hidden rounded-lg border">
            {otherRuns.map(({ environmentId, task, threadId }) => (
              <li key={`${environmentId}:${task.id}`}>
                <button
                  type="button"
                  onClick={() =>
                    void (threadId === null
                      ? navigate({ to: "/settings/scheduled-tasks" })
                      : navigate({
                          to: "/$environmentId/$threadId",
                          params: { environmentId, threadId },
                        }))
                  }
                  className="flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words" dir="auto">
                      {task.title}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {task.lastRunAt
                        ? `Last run ${formatEventTime(Date.parse(task.lastRunAt))}`
                        : task.nextRunAt
                          ? `First run ${formatEventTime(Date.parse(task.nextRunAt))}`
                          : "Hasn't run yet"}
                    </span>
                  </span>
                  {task.lastRunStatus === "failed" ? <Badge variant="error">Failed</Badge> : null}
                  <span className="text-xs text-muted-foreground">
                    {threadId === null ? "Schedule" : "Open latest"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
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
    <div className="max-h-[55vh] overflow-auto rounded-lg border p-4 text-sm">
      <ChatMarkdown text={report.text} cwd={undefined} />
    </div>
  ) : (
    <p className="text-sm text-muted-foreground">
      {query.error ??
        (query.isPending ? "Loading brief…" : "No completed report found for this run.")}
    </p>
  );
}

function JobTitle({ company, role }: { company: string; role: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block break-words">{company}</span>
      <span className="block break-words text-xs text-muted-foreground">{role}</span>
    </span>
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
function Today({ day }: { day: string }) {
  const [todos, setTodos] = useLocalStorage("briefing:todos:" + day, [], TodoList);
  return (
    <div className="w-full space-y-2 text-sm">
      <h3 className="font-medium">Today’s to-do list</h3>
      {todos.map((todo, i) => (
        <div key={todo.text} className="flex items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2">
            <input
              type="checkbox"
              checked={todo.done}
              onChange={() =>
                setTodos((list) =>
                  list.map((item, index) => (index === i ? { ...item, done: !item.done } : item)),
                )
              }
            />
            <span
              className={
                todo.done ? "break-words text-muted-foreground line-through" : "break-words"
              }
            >
              {todo.text}
            </span>
          </label>
          <Button
            variant="ghost"
            size="sm"
            aria-label={"Remove " + todo.text}
            onClick={() => setTodos((list) => list.filter((_, index) => index !== i))}
          >
            Remove
          </Button>
        </div>
      ))}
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
          aria-label="New to-do"
          placeholder="Add something for today"
          maxLength={500}
        />
        <Button type="submit" size="sm" variant="outline">
          Add
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">Saved on this device for today.</p>
    </div>
  );
}
