import { WS_METHODS } from "@t3tools/contracts/rpc";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import type * as Atom from "effect/reactivity/Atom";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { createEnvironmentRpcCommand, createEnvironmentRpcQueryAtomFamily } from "./runtime.ts";

export function createTeamEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const board = createEnvironmentRpcQueryAtomFamily(runtime, {
    label: "environment-data:team:board",
    tag: WS_METHODS.teamBoard,
    // Teammates and agents write to the board outside T3.
    refreshIntervalMs: 10_000,
  });
  const refresh = (
    { environmentId }: { readonly environmentId: EnvironmentId },
    registry: AtomRegistry.AtomRegistry,
  ) => Effect.sync(() => registry.refresh(board({ environmentId, input: {} })));
  return {
    board,
    // Refreshes after a refusal too: someone else changed the issue first.
    create: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:team:create",
      tag: WS_METHODS.teamIssueCreate,
      onSettled: refresh,
    }),
    act: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:team:act",
      tag: WS_METHODS.teamIssueAct,
      onSettled: refresh,
    }),
    publishProject: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:team:publish-project",
      tag: WS_METHODS.teamProjectPublish,
      onSettled: refresh,
    }),
    removeProject: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:team:remove-project",
      tag: WS_METHODS.teamProjectRemove,
      onSettled: refresh,
    }),
    followProject: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:team:follow-project",
      tag: WS_METHODS.teamProjectFollow,
      onSettled: refresh,
    }),
    setNightOrder: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:team:set-night-order",
      tag: WS_METHODS.teamNightOrderSet,
      onSettled: refresh,
    }),
    changePersonal: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:team:change-personal",
      tag: WS_METHODS.teamPersonalChange,
      onSettled: refresh,
    }),
    setSeen: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:team:set-seen",
      tag: WS_METHODS.teamSetSeen,
      onSettled: refresh,
    }),
    setAlertThread: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:team:set-alert-thread",
      tag: WS_METHODS.teamSetAlertThread,
      onSettled: refresh,
    }),
  };
}
