/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoard } from "@t3tools/contracts/team";
import { isFollowed } from "@t3tools/shared/teamBoard";
import { BellIcon, BellRingIcon } from "lucide-react";

import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { teamEnvironment } from "./useTeamBoard";

/** Brings teammates' issues in a project into the viewer's own lists, with a notification for new ones. */
export function FollowProject({
  board,
  environmentId,
  project,
}: {
  board: TeamBoard;
  environmentId: EnvironmentId;
  project: string;
}) {
  const followProject = useAtomCommand(teamEnvironment.followProject);
  const followed = isFollowed(board, project);
  const Icon = followed ? BellRingIcon : BellIcon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-xs"
            variant={followed ? "secondary" : "ghost-muted"}
            aria-pressed={followed}
            aria-label={`Notifications for ${project}`}
            onClick={() =>
              void followProject({ environmentId, input: { name: project, follow: !followed } })
            }
          />
        }
      >
        <Icon aria-hidden />
      </TooltipTrigger>
      <TooltipPopup>
        {followed
          ? "On: you see everyone's ideas here and hear about new ones"
          : "Off: you only see ideas here that involve you"}
      </TooltipPopup>
    </Tooltip>
  );
}
