/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoard, TeamProject } from "@t3tools/contracts/team";
import { findTeamProject, teamProjectStage } from "@t3tools/shared/teamBoard";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useId, useState } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { FollowProject } from "./FollowProject";
import { DetailSection, ListRow } from "./SplitView";
import {
  commandError,
  ErrorNote,
  Field,
  LinkOrPath,
  PROJECT_STAGE,
  splitTitle,
  StatusDot,
} from "./teamDisplay";
import { teamEnvironment } from "./useTeamBoard";
import { useTeamChat } from "./useTeamChat";

const KINDS = ["App", "Browser add-on", "Scheduled agent", "Tool", "Other"];

type Audience = "personal" | "workspace";
const AUDIENCE_NAMES: Record<Audience, string> = { personal: "Personal", workspace: "Workspace" };
const other = (audience: Audience): Audience =>
  audience === "personal" ? "workspace" : "personal";

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const audienceOf = (project: TeamProject): Audience => (project.private ? "personal" : "workspace");

function audienceText(board: TeamBoard, audience: Audience): string {
  const others = board.members.filter((member) => member !== board.viewer);
  return audience === "personal" || others.length === 0
    ? "Only you"
    : `You and ${new Intl.ListFormat("en").format(others)}`;
}

/** Switches one of the viewer's own projects between personal and the workspace in one click. */
function MoveProject({
  project,
  board,
  environmentId,
}: {
  project: TeamProject;
  board: TeamBoard;
  environmentId: EnvironmentId;
}) {
  const publish = useAtomCommand(teamEnvironment.publishProject, { reportFailure: false });
  const [moving, setMoving] = useState(false);
  if (project.owner !== board.viewer) return null;
  const { name, about, kind, link, version, setup } = project;
  const move = async (to: Audience, undoing = false) => {
    const input = { name, about, kind, link, version, setup, private: to === "personal" };
    const result = await publish({ environmentId, input });
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: `${name} wasn't moved`,
        description: commandError(result),
      });
      return;
    }
    toastManager.add({
      type: "success",
      title: `${name} is now in ${AUDIENCE_NAMES[to]}`,
      description: `Who can see it: ${audienceText(board, to)}`,
      ...(undoing
        ? {}
        : { actionProps: { children: "Undo", onClick: () => void move(other(to), true) } }),
    });
  };
  const to = other(audienceOf(project));
  return (
    <Button
      size="sm"
      variant="outline"
      className="relative"
      disabled={moving}
      onClick={async () => {
        setMoving(true);
        await move(to);
        setMoving(false);
      }}
    >
      {`Move to ${AUDIENCE_NAMES[to]}`}
    </Button>
  );
}

export function TeamProjects({
  board,
  environmentId,
  onPublish,
}: {
  board: TeamBoard;
  environmentId: EnvironmentId;
  onPublish: (project: TeamProject | null) => void;
}) {
  const navigate = useNavigate();
  const chosenName = useSearch({ from: "/_chat/team" }).project ?? "";
  const show = (project: string | null) =>
    void navigate({ to: "/team", search: { view: "projects", ...(project ? { project } : {}) } });
  const [preferred, setPreferred] = useState<Audience>("personal");
  const seenBy = (audience: Audience) =>
    board.projects.filter((project) => audienceOf(project) === audience);
  const chosen =
    findTeamProject(seenBy(preferred), chosenName) ?? findTeamProject(board.projects, chosenName);
  const audience = chosen ? audienceOf(chosen) : preferred;
  const shown = seenBy(audience);
  const groups = [
    {
      title: "Working projects",
      projects: shown.filter((project) => teamProjectStage(project) !== "notStarted"),
    },
    {
      title: "Not started",
      projects: shown.filter((project) => teamProjectStage(project) === "notStarted"),
    },
  ].filter(({ projects }) => projects.length > 0);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center gap-3">
        <ToggleGroup
          aria-label="Whose projects"
          value={[audience]}
          onValueChange={([next]) => {
            if (next !== "personal" && next !== "workspace") return;
            setPreferred(next);
            if (chosen) show(null);
          }}
        >
          <Toggle value="personal">{`Personal · ${seenBy("personal").length}`}</Toggle>
          <Toggle value="workspace">{`Workspace · ${seenBy("workspace").length}`}</Toggle>
        </ToggleGroup>
        <p className="text-sm text-muted-foreground">
          {`Who can see these: ${audienceText(board, audience)}`}
        </p>
      </div>
      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No projects here yet. Add one, or move one here from the other group.
        </p>
      ) : (
        groups.map(({ title, projects }) => (
          <section key={title} className="flex flex-col gap-2">
            <h2 className="text-sm font-medium">{`${title} · ${projects.length}`}</h2>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3">
              {projects.map((project) => (
                <ProjectCard
                  key={project.name}
                  project={project}
                  board={board}
                  environmentId={environmentId}
                  onOpen={() => {
                    setPreferred(audience);
                    show(project.name);
                  }}
                />
              ))}
            </ul>
          </section>
        ))
      )}
      <Dialog open={chosen !== undefined} onOpenChange={(open) => !open && show(null)}>
        <DialogPopup>
          {chosen ? (
            <ProjectDetail
              key={`${audience}:${chosen.name}`}
              project={chosen}
              board={board}
              environmentId={environmentId}
              onUpdate={() => {
                setPreferred(audience);
                show(null);
                onPublish(chosen);
              }}
              onRemoved={() => show(null)}
            />
          ) : null}
        </DialogPopup>
      </Dialog>
    </div>
  );
}

function ProjectCard({
  project,
  board,
  environmentId,
  onOpen,
}: {
  project: TeamProject;
  board: TeamBoard;
  environmentId: EnvironmentId;
  onOpen: () => void;
}) {
  const { setUpProject } = useTeamChat(environmentId);
  const stage = teamProjectStage(project);
  const open = openIssues(board, project).length;
  const facts = [
    project.owner === board.viewer ? null : `By ${project.owner}`,
    open > 0 ? `${open} open ${open === 1 ? "idea" : "ideas"}` : null,
  ].filter(Boolean);
  return (
    <li className="relative flex flex-col gap-2 rounded-lg border p-4 text-sm hover:bg-accent/50">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 break-words font-medium" dir="auto">
          <button
            type="button"
            onClick={onOpen}
            className="cursor-pointer text-start after:absolute after:inset-0 after:rounded-lg focus-visible:outline-hidden focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          >
            {project.name}
          </button>
        </h3>
        {stage === "notStarted" ? null : (
          <Badge variant={PROJECT_STAGE[stage].variant}>
            {project.version || PROJECT_STAGE[stage].label}
          </Badge>
        )}
        {project.kind ? <Badge variant="outline">{project.kind}</Badge> : null}
        {project.private ? null : (
          <span className="relative ms-auto">
            <FollowProject board={board} environmentId={environmentId} project={project.name} />
          </span>
        )}
      </div>
      {project.about ? (
        <p className="line-clamp-3 break-words text-muted-foreground" dir="auto">
          {project.about}
        </p>
      ) : null}
      {facts.length > 0 ? (
        <p className="text-xs text-muted-foreground">{facts.join(" · ")}</p>
      ) : null}
      {project.link ? (
        <span className="relative max-w-full self-start truncate text-xs text-muted-foreground">
          <LinkOrPath value={project.link} />
        </span>
      ) : null}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {stage === "ready" ? (
          <Button
            size="sm"
            variant="outline"
            className="relative"
            onClick={() => void setUpProject(project)}
          >
            Set up with an agent
          </Button>
        ) : null}
        <MoveProject project={project} board={board} environmentId={environmentId} />
      </div>
    </li>
  );
}

const openIssues = (board: TeamBoard, project: TeamProject) =>
  board.issues.filter((issue) => issue.status !== "done" && sameName(issue.project, project.name));

function ProjectDetail({
  project,
  board,
  environmentId,
  onUpdate,
  onRemoved,
}: {
  project: TeamProject;
  board: TeamBoard;
  environmentId: EnvironmentId;
  onUpdate: () => void;
  onRemoved: () => void;
}) {
  const navigate = useNavigate();
  const { setUpProject } = useTeamChat(environmentId);
  const remove = useAtomCommand(teamEnvironment.removeProject, { reportFailure: false });
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const issues = openIssues(board, project);
  const mine = project.owner === board.viewer;
  const stage = teamProjectStage(project);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{project.name}</DialogTitle>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant={PROJECT_STAGE[stage].variant}>
            {project.version || PROJECT_STAGE[stage].label}
          </Badge>
          {[project.kind, `By ${mine ? "you" : project.owner}`].filter(Boolean).join(" · ")}
        </p>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-5 text-sm">
          {project.about ? (
            <p className="break-words" dir="auto">
              {project.about}
            </p>
          ) : null}
          <DetailSection title="Who can see it">
            <span className="flex flex-wrap items-center justify-between gap-2">
              {audienceText(board, audienceOf(project))}
              <MoveProject project={project} board={board} environmentId={environmentId} />
            </span>
          </DetailSection>
          {project.link ? (
            <DetailSection title="Where it is">
              <LinkOrPath value={project.link} />
            </DetailSection>
          ) : null}
          {issues.length > 0 ? (
            <DetailSection title={`Open ideas · ${issues.length}`}>
              <ul className="-mx-2">
                {issues.map((issue) => (
                  <ListRow
                    key={issue.id}
                    leading={<StatusDot issue={issue} />}
                    title={splitTitle(issue.title).heading}
                    onClick={() =>
                      void navigate({ to: "/team", search: { view: "issues", issue: issue.id } })
                    }
                  />
                ))}
              </ul>
            </DetailSection>
          ) : null}
          {project.setup ? (
            <DetailSection title="Setup steps">
              <p className="whitespace-pre-wrap break-words" dir="auto">
                {project.setup}
              </p>
            </DetailSection>
          ) : null}
          <DetailSection title="Last updated">
            {new Date(project.publishedAtMs).toLocaleDateString(undefined, { dateStyle: "medium" })}
          </DetailSection>
          <ErrorNote>{error}</ErrorNote>
        </div>
      </DialogPanel>
      <DialogFooter>
        {mine ? (
          <>
            <Button
              variant="ghost"
              onClick={async () => {
                if (!confirming) return setConfirming(true);
                const result = await remove({ environmentId, input: { name: project.name } });
                setConfirming(false);
                if (result._tag === "Failure") setError(commandError(result));
                else onRemoved();
              }}
              onBlur={() => setConfirming(false)}
            >
              {confirming ? "Really remove it?" : "Remove"}
            </Button>
            <Button variant="outline" onClick={onUpdate}>
              Update
            </Button>
          </>
        ) : null}
        {stage === "ready" ? (
          <Button onClick={() => void setUpProject(project)}>Set up with an agent</Button>
        ) : null}
      </DialogFooter>
    </>
  );
}

export function PublishProjectForm({
  board,
  environmentId,
  project,
  onPublished,
}: {
  board: TeamBoard;
  environmentId: EnvironmentId;
  project: TeamProject | null;
  onPublished: () => void;
}) {
  const id = useId();
  const publish = useAtomCommand(teamEnvironment.publishProject, { reportFailure: false });
  const [name, setName] = useState(project?.name ?? "");
  const [about, setAbout] = useState(project?.about ?? "");
  const [kind, setKind] = useState(project?.kind || KINDS[0]!);
  const [link, setLink] = useState(project?.link ?? "");
  const [version, setVersion] = useState(project?.version ?? "");
  const [setup, setSetup] = useState(project?.setup ?? "");
  const [audience, setAudience] = useState<Audience>(project ? audienceOf(project) : "personal");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taken = project ? undefined : findTeamProject(board.projects, name);
  const linkMissing = version.trim() !== "" && link.trim() === "";
  const ready = name.trim() !== "" && !linkMissing && !taken && !saving;
  const audienceOption = (option: Audience) =>
    `${AUDIENCE_NAMES[option]}: ${audienceText(board, option)}`;
  const submit = async () => {
    setSaving(true);
    setError(null);
    const input = {
      name: name.trim(),
      about,
      kind,
      link: link.trim(),
      version: version.trim(),
      setup,
      private: audience === "personal",
    };
    const result = await publish({ environmentId, input });
    setSaving(false);
    if (result._tag === "Failure") setError(commandError(result));
    else onPublished();
  };
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{project ? `Update ${project.name}` : "Add a project"}</DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4">
          {project ? null : (
            <Field id={`${id}-name`} label="Name">
              <Input
                id={`${id}-name`}
                value={name}
                maxLength={60}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
          )}
          <Field id={`${id}-version`} label="Stable version (empty while in progress)">
            <Input
              id={`${id}-version`}
              value={version}
              maxLength={60}
              onChange={(event) => setVersion(event.target.value)}
              placeholder="A release, tag or commit you know works"
            />
          </Field>
          <Field id={`${id}-link`} label="Where it is (empty if not started)">
            <Input
              id={`${id}-link`}
              value={link}
              maxLength={300}
              onChange={(event) => setLink(event.target.value)}
              placeholder="GitHub link or folder"
            />
          </Field>
          <Field id={`${id}-about`} label="What it does">
            <Input
              id={`${id}-about`}
              value={about}
              maxLength={200}
              onChange={(event) => setAbout(event.target.value)}
            />
          </Field>
          <Field id={`${id}-setup`} label="How to set it up">
            <Textarea
              id={`${id}-setup`}
              value={setup}
              maxLength={2000}
              onChange={(event) => setSetup(event.target.value)}
              placeholder="What a teammate or their agent has to do. No passwords or keys."
            />
          </Field>
          <Select value={audience} onValueChange={(next) => next && setAudience(next)}>
            <SelectTrigger size="sm" className="w-auto" aria-label="Who can see it">
              <SelectValue>{audienceOption(audience)}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {(["personal", "workspace"] as const).map((option) => (
                <SelectItem key={option} value={option}>
                  {audienceOption(option)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <Select value={kind} onValueChange={(next) => setKind(next ?? KINDS[0]!)}>
            <SelectTrigger size="sm" className="w-auto" aria-label="Kind of project">
              <SelectValue>{kind}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {KINDS.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <ErrorNote>
            {taken
              ? `${taken.name} was already added by ${taken.owner === board.viewer ? "you. Use Update on it instead" : taken.owner}.`
              : linkMissing
                ? "A stable version needs a place to get it."
                : error}
          </ErrorNote>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button type="submit" disabled={!ready}>
          {project ? "Save" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}
