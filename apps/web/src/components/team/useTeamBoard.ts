import { useAtomValue } from "@effect/atom-react";
import { createTeamEnvironmentAtoms } from "@t3tools/client-runtime/state/team";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import { connectionAtomRuntime } from "../../connection/runtime";
import { environmentPresentations } from "../../state/presentation";
import { useEnvironmentQuery } from "../../state/query";

export const teamEnvironment = createTeamEnvironmentAtoms(connectionAtomRuntime);

/**
 * The connected environment whose machine has a team board. The desktop app's own server usually
 * has none, so its first answer is only used while no other machine offers one.
 */
const boardEnvironmentIdAtom = Atom.make((get) => {
  const capable = [...get(environmentPresentations.serverConfigsAtom)].flatMap(([id, config]) =>
    config.environment.capabilities.teamBoard === true ? [id] : [],
  );
  const withBoard = capable.find((environmentId) => {
    const result = get(teamEnvironment.board({ environmentId, input: {} }));
    return AsyncResult.getOrElse(result, () => null)?.board != null;
  });
  return withBoard ?? capable[0] ?? null;
}).pipe(Atom.withLabel("team:board-environment"));

export function useTeamBoard() {
  const environmentId = useAtomValue(boardEnvironmentIdAtom);
  const query = useEnvironmentQuery(
    environmentId === null ? null : teamEnvironment.board({ environmentId, input: {} }),
  );
  return { environmentId, query };
}
