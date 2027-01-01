const TEAM_VIEWS = ["you", "issues", "projects", "updates"] as const;
export type TeamView = (typeof TEAM_VIEWS)[number];
export const DEFAULT_TEAM_VIEW: TeamView = "you";

export interface TeamSearch {
  readonly view?: TeamView;
  readonly issue?: number;
  readonly project?: string;
  /** Teammates' own issues too. */
  readonly everyone?: true;
}

export function teamSearchFromUrl(search: Record<string, unknown>): TeamSearch {
  const view = TEAM_VIEWS.find((candidate) => candidate === search.view);
  const issue = Number(search.issue);
  return {
    ...(view ? { view } : {}),
    ...(Number.isInteger(issue) && issue > 0 ? { issue } : {}),
    ...(typeof search.project === "string" && search.project ? { project: search.project } : {}),
    ...(search.everyone === true ? { everyone: true } : {}),
  };
}
