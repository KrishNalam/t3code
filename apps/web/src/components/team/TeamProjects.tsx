/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoard, TeamProject } from "@t3tools/contracts/team";
import { findTeamProject, teamProjectStage } from "@t3tools/shared/teamBoard";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { DialogFooter, DialogHeader, DialogPanel, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { commandError, ErrorNote, Field, LinkOrPath, PROJECT_STAGE } from "./teamDisplay";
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
  const [audience, setAudience] = useState<"private" | "public">("private");
  const mine = board.projects.filter((project) => project.private);
  const everyones = board.projects.filter((project) => !project.private);
  const shown = audience === "private" ? mine : everyones;
  const planned = shown.filter((project) => teamProjectStage(project) === "notStarted");
  const started = shown.filter((project) => teamProjectStage(project) !== "notStarted");
  const cards = (projects: readonly TeamProject[]) => (
    <ul className="flex flex-col gap-3">
      {projects.map((project) => (
        <ProjectCard
          key={`${project.private}:${project.name}`}
          project={project}
          board={board}
          environmentId={environmentId}
          onPublish={onPublish}
        />
      ))}
    </ul>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <ToggleGroup
          aria-label="Who can see these projects"
          value={[audience]}
          onValueChange={([next]) => {
            if (next === "private" || next === "public") setAudience(next);
          }}
        >
          <Toggle value="private">{`Private · ${mine.length}`}</Toggle>
          <Toggle value="public">{`Public · ${everyones.length}`}</Toggle>
        </ToggleGroup>
        <p className="text-sm text-muted-foreground">
          {audience === "private"
            ? "Only you can see these."
            : "Everyone on the team can see these."}
        </p>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">{`Working projects · ${started.length}`}</h2>
        {started.length === 0 ? (
          <p className="text-sm text-muted-foreground">No projects here yet.</p>
        ) : (
          cards(started)
        )}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">{`Not started · ${planned.length}`}</h2>
        {planned.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing planned. Add a project without a link and it waits here.
          </p>
        ) : (
          cards(planned)
        )}
      </section>
    </>
  );
}

function ProjectCard({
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
  const [showSetup, setShowSetup] = useState(false);
  const [confirming, setConfirming] = useState<"remove" | "public" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const issues = board.issues.filter(
    (issue) => issue.status !== "done" && sameName(issue.project, project.name),
  ).length;
  const mine = project.owner === board.viewer;
  const stage = teamProjectStage(project);
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 break-words font-medium" dir="auto">
            {project.name}
          </h3>
          {stage === "notStarted" ? null : (
            <Badge variant={PROJECT_STAGE[stage].variant}>
              {project.version || PROJECT_STAGE[stage].label}
            </Badge>
          )}
          {project.kind ? <Badge variant="outline">{project.kind}</Badge> : null}
        </div>
        {project.about ? (
          <p className="break-words" dir="auto">
            {project.about}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          {`By ${mine ? "you" : project.owner} · Updated ${new Date(
            project.publishedAtMs,
          ).toLocaleDateString(undefined, { dateStyle: "medium" })}`}
          {project.link ? (
            <>
              {" · "}
              <LinkOrPath value={project.link} />
            </>
          ) : null}
        </p>
      </div>
      {showSetup ? (
        <p className="whitespace-pre-wrap break-words rounded-md bg-muted/40 p-3" dir="auto">
          {project.setup}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {stage === "ready" ? (
          <Button size="sm" onClick={() => void setUpProject(project)}>
            Set up with an agent
          </Button>
        ) : null}
        {project.setup ? (
          <Button
            size="sm"
            variant="outline"
            aria-expanded={showSetup}
            onClick={() => setShowSetup(!showSetup)}
          >
            {showSetup ? "Hide setup steps" : "Setup steps"}
          </Button>
        ) : null}
        {project.private && issues === 0 ? null : (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void navigate({ to: "/team", search: { view: "issues", project: project.name } })
            }
          >
            {issues === 0 ? "Issues" : `${issues} open ${issues === 1 ? "issue" : "issues"}`}
          </Button>
        )}
        {mine ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => onPublish(project)}>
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
    </li>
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
