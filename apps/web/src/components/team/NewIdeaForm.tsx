/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoard } from "@t3tools/contracts/team";
import { useSearch } from "@tanstack/react-router";
import { useId, useState } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { DialogFooter, DialogHeader, DialogPanel, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { commandError, ErrorNote, Field, NO_PROJECT, teamProjectNames } from "./teamDisplay";
import { teamEnvironment } from "./useTeamBoard";

const ANYONE = "";
const NONE = "";
/** Not a possible name: names are trimmed. */
const OTHER_PROJECT = " other";
const TITLE_LENGTH = 120;

/** Reports an empty name while no project is chosen. */
export function ProjectPicker({
  board,
  initial,
  onChange,
}: {
  board: TeamBoard;
  initial: string;
  onChange: (project: string) => void;
}) {
  const id = useId();
  const names = teamProjectNames(board);
  const [choice, setChoice] = useState(
    () => names.find((name) => name.toLowerCase() === initial.toLowerCase()) ?? NONE,
  );
  return (
    <>
      <Field id={`${id}-project`} label="Project">
        <Select
          value={choice}
          onValueChange={(next) => {
            setChoice(next ?? NONE);
            onChange(next === OTHER_PROJECT ? "" : (next ?? NONE));
          }}
        >
          <SelectTrigger id={`${id}-project`} size="sm" className="w-auto">
            <SelectValue>
              {choice === NONE ? NO_PROJECT : choice === OTHER_PROJECT ? "Another project" : choice}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value={NONE}>{NO_PROJECT}</SelectItem>
            {names.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
            <SelectItem value={OTHER_PROJECT}>Another project</SelectItem>
          </SelectPopup>
        </Select>
      </Field>
      {choice === OTHER_PROJECT ? (
        <Field id={`${id}-other`} label="Project name">
          <Input
            id={`${id}-other`}
            maxLength={60}
            onChange={(event) => onChange(event.target.value.trim())}
          />
        </Field>
      ) : null}
    </>
  );
}

export function NewIdeaForm({
  board,
  environmentId,
  initialTitle,
  onCreated,
}: {
  board: TeamBoard;
  environmentId: EnvironmentId;
  initialTitle: string;
  onCreated: () => void;
}) {
  const id = useId();
  const create = useAtomCommand(teamEnvironment.create, { reportFailure: false });
  const currentProject = useSearch({ from: "/_chat/team" }).project ?? "";
  const [title, setTitle] = useState(initialTitle.slice(0, TITLE_LENGTH));
  const [acceptance, setAcceptance] = useState("");
  const [project, setProject] = useState(
    () =>
      teamProjectNames(board).find((name) => name.toLowerCase() === currentProject.toLowerCase()) ??
      "",
  );
  const [workIn, setWorkIn] = useState("");
  const [assignee, setAssignee] = useState(ANYONE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isIssue = project !== "" && acceptance.trim() !== "";
  const submit = async () => {
    setSaving(true);
    setError(null);
    const input = {
      title: title.trim(),
      acceptance,
      project,
      workIn: project ? workIn : "",
      assignee: assignee || null,
    };
    const result = await create({ environmentId, input });
    setSaving(false);
    if (result._tag === "Failure") setError(commandError(result));
    else onCreated();
  };
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim() !== "" && !saving) void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>New idea</DialogTitle>
        <p className="text-sm text-muted-foreground">
          Everyone on the team sees this. Anything personal belongs in For you.
        </p>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4">
          <Field id={`${id}-title`} label="What's the idea?">
            <Input
              id={`${id}-title`}
              value={title}
              maxLength={TITLE_LENGTH}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Field>
          <ProjectPicker board={board} initial={project} onChange={setProject} />
          <Field id={`${id}-acceptance`} label="Done when (optional)">
            <Textarea
              id={`${id}-acceptance`}
              value={acceptance}
              maxLength={2000}
              onChange={(event) => setAcceptance(event.target.value)}
              placeholder="What a teammate should see when they check it"
            />
          </Field>
          {project ? (
            <Field id={`${id}-work`} label="Where to work (optional)">
              <Input
                id={`${id}-work`}
                value={workIn}
                maxLength={300}
                onChange={(event) => setWorkIn(event.target.value)}
                placeholder="Branch, folder or link"
              />
            </Field>
          ) : null}
          <Select value={assignee} onValueChange={(next) => setAssignee(next ?? ANYONE)}>
            <SelectTrigger size="sm" className="w-auto" aria-label="Assign to">
              <SelectValue>{assignee || "Anyone can claim it"}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value={ANYONE}>Anyone can claim it</SelectItem>
              {board.members.map((member) => (
                <SelectItem key={member} value={member}>
                  {member}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <p className="text-xs text-muted-foreground">
            {isIssue
              ? "Saved as an issue, ready to be picked up."
              : "Saved as a rough idea until it has a project and a finish."}
          </p>
          <ErrorNote>{error}</ErrorNote>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button type="submit" disabled={saving || title.trim() === ""}>
          {isIssue ? "Add issue" : "Add rough idea"}
        </Button>
      </DialogFooter>
    </form>
  );
}
