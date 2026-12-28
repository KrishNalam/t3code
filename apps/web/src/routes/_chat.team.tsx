import { createFileRoute } from "@tanstack/react-router";

import { TeamPage } from "../components/team/TeamPage";
import { teamSearchFromUrl } from "../components/team/teamSearch";

export const Route = createFileRoute("/_chat/team")({
  validateSearch: teamSearchFromUrl,
  component: TeamPage,
});
