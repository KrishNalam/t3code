/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoardResult } from "@t3tools/contracts/team";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useId, useState } from "react";

import { useQuietThreadShells } from "../../state/entities";
import { useAtomCommand } from "../../state/use-atom-command";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { teamEnvironment } from "./useTeamBoard";
import { useTeamPopupsEnabled } from "./useTeamAlertPopups";

const NOBODY = "";
const MAX_CHOICES = 30;

export function TeamAlertSettings({
  environmentId,
  result,
}: {
  environmentId: EnvironmentId;
  result: TeamBoardResult;
}) {
  const popupsId = useId();
  const [popups, setPopups] = useTeamPopupsEnabled();
  const shells = useQuietThreadShells();
  const setAlertThread = useAtomCommand(teamEnvironment.setAlertThread, { reportFailure: false });
  const [error, setError] = useState<string | null>(null);
  const { alertThread } = result;
  const choices = shells
    .filter((shell) => result.alertEnvironmentIds.includes(shell.environmentId))
    .toSorted((a, b) => Number(b.updatedAt) - Number(a.updatedAt))
    .slice(0, MAX_CHOICES);
  const key = (thread: { readonly environmentId: string; readonly threadId: string }) =>
    `${thread.environmentId}:${thread.threadId}`;
  const selected = alertThread ? key(alertThread) : NOBODY;
  const selectedTitle = shells.find(
    (shell) => key({ environmentId: shell.environmentId, threadId: shell.id }) === selected,
  )?.title;

  const choose = async (value: string) => {
    const shell = choices.find(
      (choice) => key({ environmentId: choice.environmentId, threadId: choice.id }) === value,
    );
    setError(null);
    const outcome = await setAlertThread({
      environmentId,
      input: {
        thread: shell ? { environmentId: shell.environmentId, threadId: shell.id } : null,
      },
    });
    if (outcome._tag !== "Failure") return;
    const failure = squashAtomCommandFailure(outcome);
    setError(failure instanceof Error ? failure.message : "The setting wasn't saved.");
  };

  return (
    <section className="flex flex-col gap-3 text-sm">
      <p className="text-muted-foreground">When something is waiting on you:</p>
      <div className="flex items-center gap-3">
        <Label htmlFor={popupsId} className="min-w-0 flex-1">
          Show a notification on this device
        </Label>
        <Switch id={popupsId} checked={popups} onCheckedChange={setPopups} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-48 flex-1">
          <p className="font-medium">Tell a conversation</p>
          <p className="text-xs text-muted-foreground">
            Its agent passes the news on, which uses some of that agent's allowance.
          </p>
        </div>
        <Select value={selected} onValueChange={(value) => void choose(value ?? NOBODY)}>
          <SelectTrigger size="sm" className="w-auto max-w-72" aria-label="Conversation to tell">
            <SelectValue>
              {selected === NOBODY
                ? "None"
                : (selectedTitle ?? "A conversation you can't see here")}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value={NOBODY}>None</SelectItem>
            {choices.map((shell) => {
              const value = key({ environmentId: shell.environmentId, threadId: shell.id });
              return (
                <SelectItem key={value} value={value}>
                  {shell.title}
                </SelectItem>
              );
            })}
          </SelectPopup>
        </Select>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive-foreground">
          {error}
        </p>
      ) : null}
    </section>
  );
}
