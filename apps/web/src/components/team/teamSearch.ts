const TEAM_VIEWS = ["briefing", "issues", "projects", "activity"] as const;
export type TeamView = (typeof TEAM_VIEWS)[number];

export interface TeamSearch {
  readonly view?: TeamView;
  readonly issue?: number;
}

export function teamSearchFromUrl(search: Record<string, unknown>): TeamSearch {
  const view = TEAM_VIEWS.find((candidate) => candidate === search.view);
  const issue = Number(search.issue);
  return {
    ...(view ? { view } : {}),
    ...(Number.isInteger(issue) && issue > 0 ? { issue } : {}),
  };
}
