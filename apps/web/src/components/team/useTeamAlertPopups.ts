/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { TeamBoard, TeamIssueStatus } from "@t3tools/contracts/team";
import { followedNews, teamAlerts } from "@t3tools/shared/teamBoard";
import { useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { useEffect, useEffectEvent } from "react";

import {
  readLocalStorageValue,
  useLocalStorage,
  writeLocalStorageValue,
} from "../../hooks/useLocalStorage";
import { toastManager } from "../ui/toast";

const SeenEventId = Schema.NullOr(Schema.Number);

export const useTeamPopupsEnabled = () =>
  useLocalStorage("t3code.teamPopups", true, Schema.Boolean);

const TITLES: Record<TeamIssueStatus, string> = {
  open: "",
  done: "",
  assigned: "Assigned to you",
  inProgress: "Sent back to you",
  blocked: "Your agent is blocked",
  review: "Needs your check",
};

/** Shows each issue that starts waiting on the viewer once per device, also after a restart. */
export function useTeamAlertPopups(board: TeamBoard | null) {
  const navigate = useNavigate();
  const [enabled] = useTeamPopupsEnabled();
  const show = useEffectEvent((current: TeamBoard) => {
    const key = `t3code.teamAlertsSeen:${current.name}`;
    const newest = current.events[0]?.id ?? 0;
    const seen = readLocalStorageValue(key, null, SeenEventId);
    if (seen === newest) return;
    writeLocalStorageValue<number | null, number | null>(key, newest, null, SeenEventId);
    // A device that has never shown this board starts from now.
    if (seen === null || !enabled) return;
    const waiting = teamAlerts(current).filter(({ event }) => event.id > seen);
    const news = followedNews(current).filter(({ event }) => event.id > seen);
    const alerts = waiting.length > 0 ? waiting : news;
    const first = alerts[0];
    if (!first) return;
    const single = alerts.length === 1;
    const title = single
      ? waiting.length === 0
        ? `New in ${first.issue.project}`
        : first.issue.asked === current.viewer
          ? "You were asked about this"
          : TITLES[first.issue.status]
      : waiting.length > 0
        ? `${alerts.length} issues are waiting on you`
        : `${alerts.length} new ideas in projects you follow`;
    const body = single ? first.issue.title : alerts.map(({ issue }) => issue.title).join("\n");
    const open = () =>
      void navigate({
        to: "/team",
        search: single
          ? { view: "issues", issue: first.issue.id }
          : { view: waiting.length > 0 ? "you" : "issues" },
      });

    if (
      !document.hasFocus() &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
    ) {
      try {
        const notification = new Notification(title, { body, tag: `team-${current.name}` });
        notification.addEventListener("click", () => {
          notification.close();
          window.focus();
          void window.desktopBridge?.revealWindow().catch(() => undefined);
          open();
        });
        return;
      } catch {
        // Some browsers expose Notification but only allow it from a service worker.
      }
    }
    const toastId = toastManager.add({
      type: "warning",
      title,
      description: body,
      data: { hideCopyButton: true },
      actionProps: {
        children: "Open",
        onClick: () => {
          toastManager.close(toastId);
          open();
        },
      },
    });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- raises toasts and system notifications as the live board changes
  useEffect(() => {
    if (board) show(board);
  }, [board]);
}
