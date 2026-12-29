/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoard, TeamProject } from "@t3tools/contracts/team";
import { findTeamProject } from "@t3tools/shared/teamBoard";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { DialogFooter, DialogHeader, DialogPanel, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { commandError, ErrorNote, Field, LinkOrPath } from "./teamDisplay";
import { teamEnvironment } from "./useTeamBoard";
import { useTeamChat } from "./useTeamChat";

const KINDS = ["App", "Browser add-on", "Scheduled agent", "Tool", "Other"];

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
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        The latest stable version of everything the team shares. Work in progress stays with its
        owner and in the issues.
      </p>
      {board.projects.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border p-4 text-sm">
          <p>Nobody has shared a project yet.</p>
          <Button size="sm" onClick={() => onPublish(null)}>
            Share a project
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {board.projects.map((project) => (
            <ProjectCard
              key={project.name}
              project={project}
              board={board}
              environmentId={environmentId}
              onPublish={onPublish}
            />
          ))}
        </ul>
      )}
    </div>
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
  const [showSetup, setShowSetup] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const issues = board.issues.filter(
    (issue) => issue.status !== "done" && sameName(issue.project, project.name),
  ).length;
  const mine = project.owner === board.viewer;
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 break-words font-medium" dir="auto">
            {project.name}
          </h2>
          <Badge variant="success">{project.version}</Badge>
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
          ).toLocaleDateString(undefined, { dateStyle: "medium" })} · `}
          <LinkOrPath value={project.link} />
        </p>
      </div>
      {showSetup ? (
        <p className="whitespace-pre-wrap break-words rounded-md bg-muted/40 p-3" dir="auto">
          {project.setup}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => void setUpProject(project)}>
          Set up with an agent
        </Button>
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
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void navigate({ to: "/team", search: { view: "issues", project: project.name } })
          }
        >
          {issues === 0 ? "Issues" : `${issues} open ${issues === 1 ? "issue" : "issues"}`}
        </Button>
        {mine ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => onPublish(project)}>
              Update
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                if (!confirming) return setConfirming(true);
                const result = await remove({ environmentId, input: { name: project.name } });
                setConfirming(false);
                setError(result._tag === "Failure" ? commandError(result) : null);
              }}
              onBlur={() => setConfirming(false)}
            >
              {confirming ? "Really stop sharing?" : "Stop sharing"}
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taken = project ? undefined : findTeamProject(board.projects, name);
  const ready = [name, link, version].every((value) => value.trim() !== "") && !taken && !saving;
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
        <DialogTitle>{project ? `Update ${project.name}` : "Share a project"}</DialogTitle>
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
          <Field id={`${id}-version`} label="Stable version">
            <Input
              id={`${id}-version`}
              value={version}
              maxLength={60}
              onChange={(event) => setVersion(event.target.value)}
              placeholder="A release, tag or commit you know works"
            />
          </Field>
          <Field id={`${id}-link`} label="Where to get it">
            <Input
              id={`${id}-link`}
              value={link}
              maxLength={300}
              onChange={(event) => setLink(event.target.value)}
              placeholder="GitHub link, or a folder the team can open"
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
              ? `${taken.name} is already shared by ${taken.owner === board.viewer ? "you. Use Update on it instead" : taken.owner}.`
              : error}
          </ErrorNote>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button type="submit" disabled={!ready}>
          {project ? "Save" : "Share with the team"}
        </Button>
      </DialogFooter>
    </form>
  );
}
