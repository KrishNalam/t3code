import { EXAMPLE_TEAM_WORKSPACE, TeamWorkspace } from "@t3tools/client-runtime/team-workspace";

import { useLocalStorage } from "../../hooks/useLocalStorage";

/** The one place that knows where team data lives: examples kept in this browser for now. */
export function useTeamWorkspace() {
  return useLocalStorage("t3code.teamWorkspace", EXAMPLE_TEAM_WORKSPACE, TeamWorkspace);
}
