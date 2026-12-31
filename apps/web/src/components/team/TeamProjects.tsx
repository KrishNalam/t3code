/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoard, TeamProject } from "@t3tools/contracts/team";
import { findTeamProject, teamProjectStage } from "@t3tools/shared/teamBoard";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useId, useState } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { DialogFooter, DialogHeader, DialogPanel, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { DetailColumns, DetailSection, ListGroup, ListRow, SplitView } from "./SplitView";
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

const AUDIENCES = ["Private: only you", "Public: everyone on the team"] as const;

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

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
  const [preferred, setPreferred] = useState<"private" | "public">("private");
  const mine = board.projects.filter((project) => project.private);
  const everyones = board.projects.filter((project) => !project.private);
  const chosen =
    findTeamProject(preferred === "private" ? mine : everyones, chosenName) ??
    findTeamProject(board.projects, chosenName);
  const audience = chosen ? (chosen.private ? "private" : "public") : preferred;
  const shown = audience === "private" ? mine : everyones;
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
  const selected = chosen ?? groups[0]?.projects[0];
  const audienceSwitch = (
    <div className="flex flex-col gap-1.5 px-2 pb-3">
      <ToggleGroup
        aria-label="Who can see these projects"
        value={[audience]}
        onValueChange={([next]) => {
          if (next !== "private" && next !== "public") return;
          setPreferred(next);
          show(null);
        }}
      >
        <Toggle value="private">{`Private · ${mine.length}`}</Toggle>
        <Toggle value="public">{`Public · ${everyones.length}`}</Toggle>
      </ToggleGroup>
      <p className="text-xs text-muted-foreground">
        {audience === "private" ? "Only you can see these." : "Everyone on the team can see these."}
      </p>
    </div>
  );
  return (
    <SplitView
      list={
        <>
          {audienceSwitch}
          {groups.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">
              No projects here yet. One without a link waits under Not started.
            </p>
          ) : (
            groups.map(({ title, projects }) => (
              <ListGroup key={title} title={title} count={projects.length}>
                {projects.map((project) => (
                  <ListRow
                    key={project.name}
                    title={project.name}
                    trailing={
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {[openIssues(board, project).length || null, project.kind || null]
                          .map((part) => (typeof part === "number" ? `${part} open` : part))
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    }
                    selected={project === selected}
                    onClick={() => show(project.name)}
                  />
                ))}
              </ListGroup>
            ))
          )}
        </>
      }
      detail={
        selected ? (
          <ProjectDetail
            key={`${selected.private}:${selected.name}`}
            project={selected}
            board={board}
            environmentId={environmentId}
            onPublish={onPublish}
          />
        ) : null
      }
      detailOpen={chosen !== undefined}
      onBack={() => show(null)}
    />
  );
}

const openIssues = (board: TeamBoard, project: TeamProject) =>
  board.issues.filter((issue) => issue.status !== "done" && sameName(issue.project, project.name));

function ProjectDetail({
  project,
  board,
  environmentId,
  onPublish,
}: {
  project: TeamProject;
  board: TeamBoard;
  environmentId: EnvironmentId;
  onPublish: (project: TeamProject) => void;
}) {
  const navigate = useNavigate();
  const { setUpProject } = useTeamChat(environmentId);
  const remove = useAtomCommand(teamEnvironment.removeProject, { reportFailure: false });
  const publish = useAtomCommand(teamEnvironment.publishProject, { reportFailure: false });
  const [confirming, setConfirming] = useState<"remove" | "public" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const issues = openIssues(board, project);
  const mine = project.owner === board.viewer;
  const stage = teamProjectStage(project);
  return (
    <article className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant={PROJECT_STAGE[stage].variant}>
            {project.version || PROJECT_STAGE[stage].label}
          </Badge>
          {[project.kind, `By ${mine ? "you" : project.owner}`].filter(Boolean).join(" · ")}
        </p>
        <h2 className="text-lg font-semibold tracking-tight break-words" dir="auto">
          {project.name}
        </h2>
        {project.about ? (
          <p className="max-w-prose text-sm break-words" dir="auto">
            {project.about}
          </p>
        ) : null}
      </header>
      <div className="flex flex-wrap items-center gap-2">
        {stage === "ready" ? (
          <Button size="sm" onClick={() => void setUpProject(project)}>
            Set up with an agent
          </Button>
        ) : null}
        {mine ? (
          <>
            <Button size="sm" variant="outline" onClick={() => onPublish(project)}>
              Update
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                if (project.private && confirming !== "public") return setConfirming("public");
                const { name, about, kind, link, version, setup } = project;
                const input = {
                  name,
                  about,
                  kind,
                  link,
                  version,
                  setup,
                  private: !project.private,
                };
                const result = await publish({ environmentId, input });
                setConfirming(null);
                setError(result._tag === "Failure" ? commandError(result) : null);
              }}
              onBlur={() => setConfirming(null)}
            >
              {!project.private
                ? "Make private"
                : confirming === "public"
                  ? "Really show it to everyone?"
                  : "Make public"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                if (confirming !== "remove") return setConfirming("remove");
                const result = await remove({ environmentId, input: { name: project.name } });
                setConfirming(null);
                setError(result._tag === "Failure" ? commandError(result) : null);
              }}
              onBlur={() => setConfirming(null)}
            >
              {confirming === "remove" ? "Really remove it?" : "Remove"}
            </Button>
          </>
        ) : null}
      </div>
      <ErrorNote>{error}</ErrorNote>
      <DetailColumns
        aside={
          <>
            {project.link ? (
              <DetailSection title="Where it is">
                <LinkOrPath value={project.link} />
              </DetailSection>
            ) : null}
            <DetailSection title="Last updated">
              {new Date(project.publishedAtMs).toLocaleDateString(undefined, {
                dateStyle: "medium",
              })}
            </DetailSection>
          </>
        }
      >
        <DetailSection title={`Open ideas · ${issues.length}`}>
          {issues.length === 0 ? (
            <p className="text-muted-foreground">None right now.</p>
          ) : (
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
          )}
        </DetailSection>
        {project.setup ? (
          <DetailSection title="Setup steps">
            <p className="max-w-prose whitespace-pre-wrap break-words" dir="auto">
              {project.setup}
            </p>
          </DetailSection>
        ) : null}
      </DetailColumns>
    </article>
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
  const [audience, setAudience] = useState(AUDIENCES[project && !project.private ? 1 : 0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taken = project ? undefined : findTeamProject(board.projects, name);
  const linkMissing = version.trim() !== "" && link.trim() === "";
  const ready = name.trim() !== "" && !linkMissing && !taken && !saving;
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
      private: audience === AUDIENCES[0],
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
              <SelectValue>{audience}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {AUDIENCES.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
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
