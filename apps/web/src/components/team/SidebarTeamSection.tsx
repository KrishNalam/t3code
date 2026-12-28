/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { teamQueue } from "@t3tools/client-runtime/team-workspace";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { ActivityIcon, CircleDotIcon, PackageIcon, SunIcon } from "lucide-react";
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
import { teamSearchFromUrl, type TeamView } from "./teamSearch";
import { useTeamWorkspace } from "./useTeamWorkspace";

const ITEMS = [
  { view: "briefing", label: "Briefing", icon: SunIcon },
  { view: "issues", label: "Team issues", icon: CircleDotIcon },
  { view: "projects", label: "Shared projects", icon: PackageIcon },
  { view: "activity", label: "Activity", icon: ActivityIcon },
] as const satisfies readonly { view: TeamView; label: string; icon: unknown }[];

export function SidebarTeamSection() {
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const [workspace] = useTeamWorkspace();
  const [expanded, setExpanded] = useLocalStorage("t3code.teamSection", true, Schema.Boolean);
  const activeView = useLocation({
    select: ({ pathname, search }) =>
      /^\/team\/?$/.test(pathname) ? (teamSearchFromUrl(search).view ?? "briefing") : null,
  });
  const counts: Partial<Record<TeamView, number>> = {
    briefing: teamQueue(workspace).length,
    issues: workspace.issues.filter((issue) => issue.status !== "done").length,
  };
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
