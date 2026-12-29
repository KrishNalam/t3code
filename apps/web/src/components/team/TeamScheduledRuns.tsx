/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { useNavigate } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { useQuietThreadShells } from "../../state/entities";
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

/** The viewer's own scheduled agents, such as a daily brief, with their last conversation. */
export function TeamScheduledRuns() {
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
  if (runs.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">Your scheduled agents</h2>
      <ul className="divide-y overflow-hidden rounded-lg border">
        {runs.map(({ environmentId, task, threadId }) => (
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
  );
}
