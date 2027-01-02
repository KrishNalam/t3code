/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import type { PersonalItem, TeamBoard, TeamBoardResult, TeamIssue } from "@t3tools/contracts/team";
import { isOldNews, issueSeenKey, seenKey } from "@t3tools/shared/forYou";
import { itemsForLater } from "@t3tools/shared/personalList";
import { concernsViewer, findTeamProject, teamQueue, teamUser } from "@t3tools/shared/teamBoard";
import { useNavigate } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { type ReactNode, useState, useSyncExternalStore } from "react";

import { cn } from "../../lib/utils";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { environmentAtomList, environmentIdsKey } from "../../state/environmentAtomList";
import { useEnvironments } from "../../state/environments";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { CalendarCard } from "./CalendarCard";
import { DreamReport } from "./DreamReport";
import { type CardContent, ForYouGrid } from "./ForYouGrid";
import type { ForYouCardId } from "./forYouLayout";
import { GoalsCard, LaterCard, shortDay, type Suggestion, TodayCard } from "./PersonalCards";
import {
  BriefSections,
  isCleared,
  type SeenItems,
  type SeenRow,
  SeenSections,
  useSeenItems,
} from "./SeenRows";
import { TeamAlertSettings } from "./TeamAlertSettings";
import { formatEventTime, splitTitle, STATUS, StatusDot, teamProjectNames } from "./teamDisplay";
import { UpdatesForYou } from "./TeamUpdates";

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
  onShare,
}: {
  board: TeamBoard | null;
  environmentId: EnvironmentId | null;
  result: TeamBoardResult | null;
  customizing: boolean;
  /** Puts a private to-do on the board, once the person has filled in the rest. */
  onShare: (item: PersonalItem) => void;
}) {
  const navigate = useNavigate();
  const projects = useProjects();
  const shells = useQuietThreadShells();
  const day = useSyncExternalStore(subscribeDay, localDay);
  const { daily, otherRuns } = useScheduledRuns();
  const briefing = result?.briefing;
  const seen = useSeenItems(environmentId, result);
  const applied = (briefing?.applications ?? []).map(({ date, company, role }) => ({
    key: seenKey("applied", date + company + role),
    label: company,
    old: isOldNews(date, day),
    body: (
      <JobLine
        title={company}
        detail={role}
        trailing={<span className="text-xs text-muted-foreground">{shortDay(date)}</span>}
      />
    ),
  }));
  const jobs = (briefing?.toApply ?? []).map((job) => ({
    ...job,
    key: seenKey("apply", job.company + job.role),
  }));
  const toApply = jobs.filter((job) => !isCleared(seen, job));

  const showIssue = (issue: number) =>
    void navigate({ to: "/team", search: { view: "issues", issue } });
  const issueRow = (issue: TeamIssue) => ({
    issue,
    key: issueSeenKey(issue),
    label: splitTitle(issue.title).heading,
    body: (
      <button
        type="button"
        onClick={() => showIssue(issue.id)}
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-0.5 text-left hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <StatusDot issue={issue} />
        <span className="line-clamp-2 min-w-0 flex-1 break-words" dir="auto">
          {splitTitle(issue.title).heading}
        </span>
      </button>
    ),
  });
  const openThread = (environmentId: EnvironmentId, threadId: ThreadId) =>
    void navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
  const openSchedule = () => void navigate({ to: "/settings/scheduled-tasks" });

  const queue = (board ? teamQueue(board) : []).map(issueRow);
  const agentsWork = (board?.issues ?? []).filter(
    (issue) =>
      issue.status === "inProgress" &&
      issue.assignee !== null &&
      issue.assignee !== board?.viewer &&
      teamUser(issue.assignee) === board?.viewer,
  );
  const personal =
    environmentId && result?.personal ? { list: result.personal, environmentId, day } : null;
  const noList = (
    <Hint>
      {result ? "Your list can't be read. The machine it's on may need an update." : "Loading…"}
    </Hint>
  );
  const suggestions: readonly Suggestion[] = [
    // One is enough: the rest have their own card, and would leave no room for anything else.
    ...queue
      .filter((row) => !isCleared(seen, row))
      .slice(0, 1)
      .map(({ issue }) => ({
        title: splitTitle(issue.title).heading,
        detail: `Waiting on you: #${issue.id}, ${STATUS[issue.status].label.toLowerCase()}`,
        open: () => showIssue(issue.id),
      })),
    ...toApply.map(({ company, role }) => ({ title: `Apply to ${company}`, detail: role })),
  ];
  const free = board
    ? board.issues.filter((issue) => issue.status === "open" && concernsViewer(issue, board))
    : [];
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
  const issueCard = (issues: readonly SeenRow[], empty: string): CardContent => ({
    count: issues.filter((row) => !isCleared(seen, row)).length,
    body: <SeenSections seen={seen} empty={empty} sections={[{ title: "", rows: issues }]} />,
  });

  const content: Record<ForYouCardId, CardContent> = {
    today: {
      title: new Date(`${day}T00:00`).toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
      }),
      accent: true,
      body: personal ? (
        <TodayCard {...personal} suggestions={suggestions}>
          {briefing?.today ? (
            <BriefSections
              kind="today"
              text={briefing.today}
              seen={seen}
              empty="You've been through today's note."
            />
          ) : null}
        </TodayCard>
      ) : (
        noList
      ),
    },
    todos: {
      count: personal ? itemsForLater(personal.list, day).length : 0,
      body: personal ? <LaterCard {...personal} onShare={board ? onShare : null} /> : noList,
    },
    goals: { body: personal ? <GoalsCard {...personal} /> : noList },
    calendar: { body: <CalendarCard text={briefing?.calendar ?? ""} day={day} /> },
    waiting: issueCard(queue, "Nothing is waiting on you."),
    agents: issueCard(agentsWork.map(issueRow), "None of your agents are on an issue right now."),
    free: issueCard(free.map(issueRow), "No issues are free to claim."),
    brief: {
      badge: daily?.task.lastRunStatus === "failed" ? <Badge variant="error">Failed</Badge> : null,
      body: (
        <DreamingCard
          night={
            result?.dreaming && environmentId ? (
              <DreamReport
                report={result.dreaming}
                day={day}
                seen={seen}
                onOpenThread={(threadId) => openThread(environmentId, threadId)}
                onOpenIssue={showIssue}
              />
            ) : (
              <Hint>
                Agents work through your ideas and to-dos overnight. Their report shows up here.
              </Hint>
            )
          }
          brief={
            daily?.threadId ? (
              <Report
                key={`${daily.completedAt}${daily.threadId}`}
                environmentId={daily.environmentId}
                threadId={daily.threadId}
                task={daily.task}
                seen={seen}
              />
            ) : (
              <Hint>
                {daily
                  ? "It hasn't run yet."
                  : "Connect the machine running Daily Brief to see your latest Outbox report."}
              </Hint>
            )
          }
          briefRanAt={daily?.task.lastRunAt ?? null}
          onOpenBrief={() =>
            daily?.threadId ? openThread(daily.environmentId, daily.threadId) : openSchedule()
          }
        />
      ),
    },
    apply: {
      count: toApply.length,
      body: (
        <SeenSections
          seen={seen}
          empty="Nothing left to apply to."
          sections={[
            {
              title: "",
              rows: jobs.map(({ key, company, role, link }) => ({
                key,
                label: company,
                body: (
                  <JobLine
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
                ),
              })),
            },
          ]}
        />
      ),
    },
    applied: {
      count: applied.filter((row) => !isCleared(seen, row)).length,
      body: (
        <SeenSections
          seen={seen}
          empty="Nothing new in the last two weeks."
          sections={[{ title: "", rows: applied }]}
        />
      ),
    },
    hackathons: {
      body: briefing?.hackathons ? (
        <BriefSections
          kind="hackathons"
          text={briefing.hackathons}
          seen={seen}
          empty="No hackathons coming up."
          eventsOn={day}
        />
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
      body: board ? <UpdatesForYou board={board} day={day} seen={seen} /> : null,
    },
  };

  return <ForYouGrid content={content} hasBoard={board !== null} customizing={customizing} />;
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

/** What ran overnight: the agents' work, and the Outbox brief. */
function DreamingCard({
  night,
  brief,
  briefRanAt,
  onOpenBrief,
}: {
  night: ReactNode;
  brief: ReactNode;
  briefRanAt: string | null;
  onOpenBrief: () => void;
}) {
  const [shown, setShown] = useState<"night" | "brief">("night");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          aria-label="Which report"
          value={[shown]}
          onValueChange={([next]) => {
            if (next === "night" || next === "brief") setShown(next);
          }}
        >
          <Toggle value="night">Overnight work</Toggle>
          <Toggle value="brief">Outbox brief</Toggle>
        </ToggleGroup>
        {shown === "brief" ? (
          <span className="ms-auto flex items-center gap-1 text-xs text-muted-foreground">
            {briefRanAt ? formatEventTime(Date.parse(briefRanAt)) : null}
            <Button size="xs" variant="ghost-muted" onClick={onOpenBrief}>
              {briefRanAt ? "Open conversation" : "Schedule"}
            </Button>
          </span>
        ) : null}
      </div>
      {shown === "night" ? night : brief}
    </div>
  );
}

function Report({
  environmentId,
  threadId,
  task,
  seen,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  task: ScheduledTask;
  seen: SeenItems;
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
    <BriefSections
      kind="brief"
      text={report.text}
      seen={seen}
      empty="You've been through all of it."
    />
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

function Rows({ empty, children }: { empty: string; children: readonly ReactNode[] }) {
  return children.length === 0 ? <Hint>{empty}</Hint> : <ul className="-mx-2">{children}</ul>;
}

function JobLine({
  title,
  detail,
  trailing,
}: {
  title: string;
  detail: string;
  trailing: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="min-w-0 flex-1">
        <span className="block break-words">{title}</span>
        <span className="block text-xs break-words text-muted-foreground">{detail}</span>
      </span>
      <span className="shrink-0">{trailing}</span>
    </div>
  );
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

function localDay() {
  // Canada writes dates as YYYY-MM-DD.
  return new Date().toLocaleDateString("en-CA");
}
function subscribeDay(refresh: () => void) {
  const timer = setInterval(refresh, 60000);
  return () => clearInterval(timer);
}
