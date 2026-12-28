import { createTeamEnvironmentAtoms } from "@t3tools/client-runtime/state/team";

import { connectionAtomRuntime } from "../../connection/runtime";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";

export const teamEnvironment = createTeamEnvironmentAtoms(connectionAtomRuntime);

/** The board of the machine this T3 runs on. */
export function useTeamBoard() {
  const environmentId = usePrimaryEnvironmentId();
  const query = useEnvironmentQuery(
    environmentId === null ? null : teamEnvironment.board({ environmentId, input: {} }),
  );
  return { environmentId, query };
}
