/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  PersonalItem,
  TeamBoard,
  TeamIssue,
  TeamIssueStatus,
  TeamProject,
} from "@t3tools/contracts/team";
import { concernsViewer, isRoughIdea, nestTeamSteps, teamQueue } from "@t3tools/shared/teamBoard";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { LayoutGridIcon, MoonIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { isElectron } from "~/env";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogPopup } from "../ui/dialog";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SidebarInset } from "../ui/sidebar";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { FollowProject } from "./FollowProject";
import { ForYou } from "./ForYou";
import { NewIdeaForm } from "./NewIdeaForm";
import { NightOrder, type NightOrderDraft, nightPlace } from "./NightOrder";
import { ListGroup, ListRow, SplitView } from "./SplitView";
import {
  NO_PROJECT,
  projectLabel,
  splitTitle,
  STATUS,
  StatusDot,
  teamProjectNames,
} from "./teamDisplay";
import { PublishProjectForm, TeamProjects } from "./TeamProjects";
import { TeamIssueDetail } from "./TeamIssueDetail";
import { DEFAULT_TEAM_VIEW, type TeamView } from "./teamSearch";
import { TeamUpdates } from "./TeamUpdates";
import { teamEnvironment, useTeamBoard } from "./useTeamBoard";

const VIEW_TITLES: Record<TeamView, string> = {
  you: "For you",
  issues: "Ideas",
  projects: "Projects",
  updates: "Updates",
};

const ISSUE_FILTERS = [
  { value: "active", label: "All" },
  { value: "issues", label: "Issues" },
  { value: "rough", label: "Rough ideas" },
  { value: "done", label: "Done" },
  { value: "order", label: "Night order" },
] as const;
type IssueFilter = (typeof ISSUE_FILTERS)[number]["value"];

const FILTERS: Record<IssueFilter, (issue: TeamIssue) => boolean> = {
  active: (issue) => issue.status !== "done",
  issues: (issue) => issue.status !== "done" && !isRoughIdea(issue),
  rough: isRoughIdea,
  done: (issue) => issue.status === "done",
  order: (issue) => issue.status !== "done",
};

/** From most to least in need of someone. */
const STATUS_ORDER: readonly TeamIssueStatus[] = [
  "review",
  "blocked",
  "inProgress",
  "assigned",
  "open",
  "done",
];

export function TeamPage() {
  const view = useSearch({ from: "/_chat/team" }).view ?? DEFAULT_TEAM_VIEW;
  const [creating, setCreating] = useState<{ from: PersonalItem | null } | null>(null);
  const changePersonal = useAtomCommand(teamEnvironment.changePersonal);
  const [customizing, setCustomizing] = useState(false);
  const [publishing, setPublishing] = useState<{ project: TeamProject | null } | null>(null);
  const { environmentId, query } = useTeamBoard();
  const board = query.data?.board ?? null;
  const boardView =
    board && environmentId && view !== "you" ? (
      <BoardView
        board={board}
        environmentId={environmentId}
        view={view}
        onPublish={(project) => setPublishing({ project })}
      />
    ) : null;
  return (
    <SidebarInset
      {...workspaceAreaProps("team", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <WorkspacePageHeader electron={isElectron} className="border-b">
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{VIEW_TITLES[view]}</h1>
          {view === "you" ? (
            <Button
              size="sm"
              variant={customizing ? "default" : "outline"}
              aria-pressed={customizing}
              onClick={() => setCustomizing(!customizing)}
            >
              <LayoutGridIcon aria-hidden />
              {customizing ? "Done" : "Customize"}
            </Button>
          ) : null}
          {!board || view === "updates" || (view === "you" && customizing) ? null : view ===
            "projects" ? (
            <Button size="sm" onClick={() => setPublishing({ project: null })}>
              <PlusIcon aria-hidden />
              Add a project
            </Button>
          ) : (
            <Button size="sm" onClick={() => setCreating({ from: null })}>
              <PlusIcon aria-hidden />
              New idea
            </Button>
          )}
        </WorkspacePageHeader>
        {query.error ? (
          <div
            className="flex flex-wrap items-center gap-3 border-b px-4 py-2 text-sm"
            role="alert"
          >
            <p className="min-w-48 flex-1">
              {query.error}
              {board ? " What you see may be out of date." : ""}
            </p>
            <Button size="sm" variant="outline" onClick={query.refresh}>
              Try again
            </Button>
          </div>
        ) : null}
        {board || query.error ? null : (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            {environmentId === null || query.isSuccess
              ? "No team board on your connected machines. Connect the one your Treehouse team uses in Settings, under Environments."
              : "Loading the board…"}
          </p>
        )}
        {boardView}
        {view === "you" ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4 scrollbar-gutter-stable">
            <ForYou
              board={board}
              environmentId={environmentId}
              result={query.data}
              customizing={customizing}
              onShare={(item) => setCreating({ from: item })}
            />
          </div>
        ) : null}
      </div>
      {board && environmentId ? (
        <Dialog open={creating !== null} onOpenChange={(open) => !open && setCreating(null)}>
          <DialogPopup>
            <NewIdeaForm
              board={board}
              environmentId={environmentId}
              initialTitle={creating?.from?.text ?? ""}
              onCreated={() => {
                const shared = creating?.from;
                setCreating(null);
                if (shared) {
                  void changePersonal({ environmentId, input: { before: shared, after: null } });
                }
              }}
            />
          </DialogPopup>
        </Dialog>
      ) : null}
      {board && environmentId ? (
        <Dialog open={publishing !== null} onOpenChange={(open) => !open && setPublishing(null)}>
          <DialogPopup>
            <PublishProjectForm
              board={board}
              environmentId={environmentId}
              project={publishing?.project ?? null}
              onPublished={() => setPublishing(null)}
            />
          </DialogPopup>
        </Dialog>
      ) : null}
    </SidebarInset>
  );
}

const ALL_PROJECTS = "";

function BoardView({
  board,
  environmentId,
  view,
  onPublish,
}: {
  board: TeamBoard;
  environmentId: EnvironmentId;
  view: Exclude<TeamView, "you">;
  onPublish: (project: TeamProject | null) => void;
}) {
  const navigate = useNavigate();
  const everyone = useSearch({ from: "/_chat/team" }).everyone === true;
  switch (view) {
    case "issues":
      return <Ideas board={board} environmentId={environmentId} />;
    case "projects":
      return <TeamProjects board={board} environmentId={environmentId} onPublish={onPublish} />;
    case "updates":
      return (
        <div className="flex min-h-0 flex-1 flex-col items-start gap-3 overflow-y-auto p-4">
          <ScopeSwitch
            everyone={everyone}
            onChange={(next) =>
              void navigate({
                to: "/team",
                search: { view, ...(next ? { everyone: true } : {}) },
              })
            }
          />
          <div className="w-full">
            <TeamUpdates board={board} everyone={everyone} />
          </div>
        </div>
      );
  }
}

/** Whose issues a page shows. The choice is in the address, so links and Back keep it. */
function ScopeSwitch({
  everyone,
  disabled = false,
  onChange,
}: {
  everyone: boolean;
  disabled?: boolean;
  onChange: (everyone: boolean) => void;
}) {
  return (
    <ToggleGroup
      aria-label="Whose"
      disabled={disabled}
      value={[everyone ? "everyone" : "me"]}
      onValueChange={([next]) => next && onChange(next === "everyone")}
    >
      <Toggle value="me">For me</Toggle>
      <Toggle value="everyone">Everyone</Toggle>
    </ToggleGroup>
  );
}

function Ideas({ board, environmentId }: { board: TeamBoard; environmentId: EnvironmentId }) {
  const navigate = useNavigate();
  const search = useSearch({ from: "/_chat/team" });
  const project = search.project ?? ALL_PROJECTS;
  const everyone = search.everyone === true;
  const [filter, setFilter] = useState<IssueFilter>("active");
  const ordering = filter === "order";
  const [orderDraft, setOrderDraft] = useState<NightOrderDraft>(null);
  /** Projects the person opened or closed, against how the page starts out. */
  const [toggled, setToggled] = useState<readonly string[]>([]);
  const show = (next: { issue?: number | null; project?: string; everyone?: boolean }) => {
    const only = next.project ?? project;
    void navigate({
      to: "/team",
      search: {
        view: "issues",
        ...(next.issue ? { issue: next.issue } : {}),
        ...(only ? { project: only } : {}),
        ...((next.everyone ?? everyone) ? { everyone: true } : {}),
      },
    });
  };
  const chosen = board.issues.find((issue) => issue.id === search.issue);
  const matching = board.issues.filter(
    (issue) =>
      // An opened issue stays in the list after an action moves it out of the filter.
      issue === chosen ||
      (FILTERS[filter](issue) &&
        (project === ALL_PROJECTS ||
          (project === NO_PROJECT
            ? issue.project === ""
            : issue.project.toLowerCase() === project.toLowerCase()))),
  );
  const shown = matching.filter(
    (issue) => everyone || issue === chosen || concernsViewer(issue, board),
  );
  const { main, steps } = nestTeamSteps(shown);
  const hidden = nestTeamSteps(matching).main.length - main.length;
  const waiting = new Set(teamQueue(board));
  const groups = [...Map.groupBy(main, (issue) => projectLabel(board, issue.project))]
    .map(([name, issues]) => ({
      name,
      issues: issues.toSorted(
        (a, b) =>
          Number(waiting.has(b)) - Number(waiting.has(a)) ||
          STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status),
      ),
    }))
    .toSorted((a, b) => Number(!a.name) - Number(!b.name) || a.name.localeCompare(b.name));
  // Everyone's issues are too many to scroll past, so only the projects show at first.
  const startsOpen = !everyone || project !== ALL_PROJECTS || groups.length === 1;
  const isExpanded = (name: string) => startsOpen !== toggled.includes(name);
  const selected =
    chosen ?? (ordering ? undefined : groups.find(({ name }) => isExpanded(name))?.issues[0]);
  return (
    <SplitView
      toolbar={
        <>
          <ScopeSwitch
            everyone={everyone && !ordering}
            disabled={ordering}
            onChange={(next) => {
              setToggled([]);
              show({ everyone: next });
            }}
          />
          <ToggleGroup
            aria-label="Filter ideas"
            value={[filter]}
            onValueChange={(value) => {
              const next = ISSUE_FILTERS.find((option) => option.value === value[0]);
              if (!next) return;
              setFilter(next.value);
              if (chosen) show({});
            }}
          >
            {ISSUE_FILTERS.filter(
              ({ value }) => value !== "order" || board.nightOrder !== undefined,
            ).map((option) => (
              <Toggle key={option.value} value={option.value}>
                {option.label}
              </Toggle>
            ))}
          </ToggleGroup>
          <Select
            disabled={ordering}
            value={project}
            onValueChange={(next) => {
              setToggled([]);
              show({ project: next ?? ALL_PROJECTS });
            }}
          >
            <SelectTrigger size="sm" className="w-auto" aria-label="Project">
              <SelectValue>{project || "All projects"}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value={ALL_PROJECTS}>All projects</SelectItem>
              {teamProjectNames(board).map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
              <SelectItem value={NO_PROJECT}>{NO_PROJECT}</SelectItem>
            </SelectPopup>
          </Select>
        </>
      }
      list={
        ordering ? (
          <NightOrder
            board={board}
            environmentId={environmentId}
            draft={orderDraft}
            onDraft={setOrderDraft}
            selected={chosen}
            onOpen={(issue) => show({ issue })}
          />
        ) : (
          <>
            {groups.length === 0 ? (
              <p className="px-2 py-3 text-sm text-muted-foreground">
                {everyone ? "Nothing here." : "Nothing here that involves you."}
              </p>
            ) : (
              groups.map(({ name, issues }) => (
                <ListGroup
                  key={name}
                  title={name || NO_PROJECT}
                  count={issues.length}
                  expanded={isExpanded(name)}
                  onToggle={() =>
                    setToggled(
                      toggled.includes(name)
                        ? toggled.filter((other) => other !== name)
                        : [...toggled, name],
                    )
                  }
                  action={
                    name ? (
                      <FollowProject board={board} environmentId={environmentId} project={name} />
                    ) : null
                  }
                >
                  {issues.map((issue) => (
                    <ListRow
                      key={issue.id}
                      leading={<StatusDot issue={issue} />}
                      title={splitTitle(issue.title).heading}
                      trailing={
                        <RowNote
                          issue={issue}
                          place={nightPlace(issue, board)?.place}
                          waiting={waiting.has(issue)}
                          steps={steps.get(issue.id)?.length ?? 0}
                        />
                      }
                      selected={issue === selected}
                      onClick={() => show({ issue: issue.id })}
                    />
                  ))}
                </ListGroup>
              ))
            )}
            {!everyone && hidden > 0 ? (
              <div className="flex flex-wrap items-center gap-2 px-2 pt-4 text-xs text-muted-foreground">
                <span>{`${hidden} more from teammates`}</span>
                <Button size="xs" variant="ghost" onClick={() => show({ everyone: true })}>
                  Show everyone's
                </Button>
              </div>
            ) : null}
          </>
        )
      }
      detail={
        selected ? (
          <TeamIssueDetail
            key={selected.id}
            issue={selected}
            board={board}
            environmentId={environmentId}
            onOpen={(issue) => show({ issue })}
          />
        ) : null
      }
      detailOpen={chosen !== undefined}
      onBack={() => show({})}
    />
  );
}

function RowNote({
  issue,
  place,
  waiting,
  steps,
}: {
  issue: TeamIssue;
  /** In the viewer's night order. */
  place: number | undefined;
  waiting: boolean;
  steps: number;
}) {
  return (
    <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
      {place === undefined ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                role="img"
                aria-label={`Number ${place} in your night order`}
                className="flex items-center gap-0.5 tabular-nums"
              />
            }
          >
            <MoonIcon aria-hidden className="size-3" />
            {place}
          </TooltipTrigger>
          <TooltipPopup>{`Number ${place} in your night order`}</TooltipPopup>
        </Tooltip>
      )}
      {steps > 0 ? `${steps} ${steps === 1 ? "step" : "steps"}` : null}
      {waiting ? (
        <Badge variant="warning">Waiting on you</Badge>
      ) : (
        <span>{isRoughIdea(issue) ? "Rough idea" : STATUS[issue.status].label}</span>
      )}
    </span>
  );
}
