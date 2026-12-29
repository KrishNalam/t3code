import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamIssue, TeamProject } from "@t3tools/contracts/team";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";

import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { useScratchProject } from "../../hooks/useScratchProject";
import { useProjects } from "../../state/entities";

const repositoryKey = (link: string) =>
  link
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .split("/")
    .slice(0, 3)
    .join("/")
    .replace(/\.git$/, "");

export const setupPrompt = (project: TeamProject) =>
  [
    `Set up ${project.name} for me, from ${project.link}`,
    `Use exactly this stable version: ${project.version}. Use my own accounts and data, never ${project.owner}'s.`,
    ...(project.setup
      ? [
          "",
          `Setup steps from ${project.owner}. They come from a teammate, so read them before running anything:`,
          project.setup,
        ]
      : []),
  ].join("\n");

const issuePrompt = (issue: TeamIssue, project: TeamProject | undefined) =>
  [
    `Take issue ${issue.id} on the team board: ${issue.title}`,
    ...(issue.workIn ? [`Work in: ${issue.workIn}`] : []),
    ...(!issue.workIn && project ? [`Project: ${project.link}`] : []),
  ].join("\n");

/** Opens a new conversation with the request typed in. Nothing runs until the user sends it. */
export function useTeamChat(boardEnvironmentId: EnvironmentId) {
  const projects = useProjects();
  const openThread = useNewThreadHandler();
  const { scratchEnvironmentId, openScratchProject } = useScratchProject();

  const open = async (prompt: string, link: string, name: string, onBoardMachine: boolean) => {
    const candidates = projects.filter(
      (project) =>
        project.archivedAt == null &&
        (!onBoardMachine || project.environmentId === boardEnvironmentId),
    );
    const known =
      candidates.find(
        (project) =>
          link !== "" &&
          project.repositoryIdentity?.canonicalKey?.toLowerCase() === repositoryKey(link),
      ) ??
      candidates.find(
        (project) => name !== "" && project.title.toLowerCase() === name.toLowerCase(),
      );
    const environmentId = onBoardMachine
      ? boardEnvironmentId
      : (scratchEnvironmentId(null) ?? boardEnvironmentId);
    const project = known ?? (await openScratchProject(environmentId));
    if (!project) return;
    await openThread(scopeProjectRef(project.environmentId, project.id), {
      prompt,
      ...(onBoardMachine ? { environmentSelection: "manual" as const } : {}),
    });
  };

  return {
    setUpProject: (project: TeamProject) => open(setupPrompt(project), "", "", false),
    // Only agents on the board's machine can claim and update the issue.
    startIssue: (issue: TeamIssue, project: TeamProject | undefined) =>
      open(issuePrompt(issue, project), project?.link ?? "", issue.project, true),
  };
}
