/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { issueSeenKey } from "@t3tools/shared/forYou";
import { concernsViewer, nestTeamSteps, teamQueue } from "@t3tools/shared/teamBoard";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { BoxIcon, HistoryIcon, InboxIcon, LightbulbIcon } from "lucide-react";
import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebarMobile,
} from "../ui/sidebar";
import { DEFAULT_TEAM_VIEW, teamSearchFromUrl, type TeamView } from "./teamSearch";
import { useTeamAlertPopups } from "./useTeamAlertPopups";
import { useTeamBoard } from "./useTeamBoard";

const ITEMS = [
  { view: "you", label: "For you", icon: InboxIcon },
  { view: "issues", label: "Ideas", icon: LightbulbIcon },
  { view: "projects", label: "Projects", icon: BoxIcon },
  { view: "updates", label: "Updates", icon: HistoryIcon },
] as const satisfies readonly { view: TeamView; label: string; icon: unknown }[];

export function SidebarTeamSection({ hidden }: { hidden: boolean }) {
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const result = useTeamBoard().query.data;
  const board = result?.board ?? null;
  const seen = new Set(result?.seen);
  useTeamAlertPopups(board);
  const [expanded, setExpanded] = useLocalStorage("t3code.teamSection", true, Schema.Boolean);
  const activeView = useLocation({
    select: ({ pathname, search }) =>
      /^\/team\/?$/.test(pathname) ? (teamSearchFromUrl(search).view ?? DEFAULT_TEAM_VIEW) : null,
  });
  const counts: Partial<Record<TeamView, number>> = board
    ? {
        you: teamQueue(board).filter((issue) => !seen.has(issueSeenKey(issue))).length,
        issues: nestTeamSteps(
          board.issues.filter((issue) => issue.status !== "done" && concernsViewer(issue, board)),
        ).main.length,
      }
    : {};
  if (hidden) return null;
  return (
    <SidebarGroup className="shrink-0">
      <CollapsibleSectionHeader expanded={expanded} onClick={() => setExpanded(!expanded)}>
        Team workspace
      </CollapsibleSectionHeader>
      {expanded ? (
        <SidebarMenu>
          {ITEMS.map(({ view, label, icon: Icon }) => (
            <SidebarMenuItem key={view}>
              <SidebarMenuButton
                size="sm"
                isActive={activeView === view}
                aria-current={activeView === view ? "page" : undefined}
                onClick={() => {
                  if (isMobile) setOpenMobile(false);
                  void navigate({ to: "/team", search: { view } });
                }}
              >
                <Icon aria-hidden />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {counts[view] ? <span className="tabular-nums">{counts[view]}</span> : null}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      ) : null}
    </SidebarGroup>
  );
}
