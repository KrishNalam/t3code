/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoardResult } from "@t3tools/contracts/team";
import { parseBrief, pastEvents, seenKey } from "@t3tools/shared/forYou";
import { CheckIcon, Undo2Icon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "../../lib/utils";
import { useAtomCommand } from "../../state/use-atom-command";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { commandError, ErrorNote } from "./teamDisplay";
import { teamEnvironment } from "./useTeamBoard";

/** What the person has cleared from For you, kept on their server so every device agrees. */
export interface SeenItems {
  readonly has: (key: string) => boolean;
  /** Null when this server can't keep them. */
  readonly set: ((keys: readonly string[], seen: boolean) => void) | null;
  readonly error: string | null;
}

/** The most keys the server takes at once. */
const KEYS_AT_ONCE = 200;

export function useSeenItems(
  environmentId: EnvironmentId | null,
  result: TeamBoardResult | null,
): SeenItems {
  const command = useAtomCommand(teamEnvironment.setSeen, { reportFailure: false });
  const [error, setError] = useState<string | null>(null);
  const keys = new Set(result?.seen);
  return {
    has: (key) => keys.has(key),
    set:
      environmentId && result?.seen
        ? async (keys, seen) => {
            for (let at = 0; at < keys.length; at += KEYS_AT_ONCE) {
              const input = { keys: keys.slice(at, at + KEYS_AT_ONCE), seen };
              const saved = await command({ environmentId, input });
              setError(saved._tag === "Failure" ? commandError(saved) : null);
              if (saved._tag === "Failure") return;
            }
          }
        : null,
    error,
  };
}

export interface SeenRow {
  readonly key: string;
  /** What it is, for the button that clears it. */
  readonly label: string;
  /** It has left by itself. */
  readonly old?: boolean;
  readonly body: ReactNode;
}

export const isCleared = (seen: SeenItems, row: Pick<SeenRow, "key" | "old">) =>
  row.old === true || seen.has(row.key);

export interface SeenSection {
  /** Empty for rows that need no heading. */
  readonly title: string;
  readonly rows: readonly SeenRow[];
}

/** Lists whose rows leave once the person has dealt with them, and can be brought back. */
export function SeenSections({
  sections,
  seen,
  empty,
  clearAll = false,
}: {
  sections: readonly SeenSection[];
  seen: SeenItems;
  empty: string;
  /** Offers to clear every row at once, for lists of news. */
  clearAll?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = sections
    .map(({ title, rows }) => ({
      title,
      rows: showAll ? rows : rows.filter((row) => !isCleared(seen, row)),
    }))
    .filter(({ rows }) => rows.length > 0);
  const all = sections.flatMap(({ rows }) => rows);
  const left = all.filter((row) => !isCleared(seen, row)).map((row) => row.key);
  const cleared = all.length - left.length;
  return (
    <div className="flex flex-col gap-4">
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
      {shown.map(({ title, rows }) => (
        <section key={`${title} ${rows[0]?.key}`} className="flex flex-col gap-1">
          {title ? (
            <h4 className="flex items-baseline gap-2 border-b pb-1 text-sm font-medium">
              <span className="min-w-0 break-words" dir="auto">
                {title}
              </span>
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {rows.length}
              </span>
            </h4>
          ) : null}
          <ul className="divide-y divide-border/60">
            {rows.map((row) => {
              const isSeen = seen.has(row.key);
              const action = isSeen ? "Bring back" : "Got it";
              return (
                <li key={row.key} className="flex items-start gap-2 py-1.5">
                  <div
                    className={cn("min-w-0 flex-1 text-sm", isCleared(seen, row) && "opacity-60")}
                  >
                    {row.body}
                  </div>
                  {seen.set && (isSeen || !row.old) ? (
                    <Button
                      size="icon-xs"
                      variant="ghost-muted"
                      title={action}
                      aria-label={`${action}: ${row.label}`}
                      onClick={() => seen.set?.([row.key], !isSeen)}
                    >
                      {isSeen ? <Undo2Icon /> : <CheckIcon />}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <ErrorNote>{seen.error}</ErrorNote>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {clearAll && seen.set && left.length > 1 ? (
          <Button size="xs" variant="ghost-muted" onClick={() => seen.set?.(left, true)}>
            Got it all
          </Button>
        ) : null}
        {cleared > 0 ? (
          <Button
            size="xs"
            variant="ghost-muted"
            aria-expanded={showAll}
            onClick={() => setShowAll(!showAll)}
          >
            {showAll ? "Hide cleared" : `Show ${cleared} cleared`}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** An agent's Markdown report as short sections, each line cleared on its own. */
export function BriefSections({
  kind,
  text,
  seen,
  empty,
  eventsOn,
}: {
  /** Keeps equal lines of different reports apart. */
  kind: string;
  text: string;
  seen: SeenItems;
  empty: string;
  /** The local day as YYYY-MM-DD, when the lines are events that leave once they are over. */
  eventsOn?: string;
}) {
  const sections = parseBrief(text).map(({ title, items: lines }) => {
    // The same line twice in a section is one thing to clear.
    const items = [...new Set(lines)];
    const past = eventsOn === undefined ? [] : pastEvents({ title, items }, eventsOn);
    return {
      title,
      rows: items.map((item, index) => ({
        key: seenKey(kind, `${title} ${item}`),
        label: item.slice(0, 60),
        old: past[index] === true,
        body: <BriefItem text={item} />,
      })),
    };
  });
  return <SeenSections sections={sections} seen={seen} empty={empty} />;
}

/** More than about four lines in a card. */
const LONG_ITEM = 240;

/** One line of a report. A long one shows its start until it is opened. */
function BriefItem({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG_ITEM || text.split("\n").length > 5;
  const markdown = <ChatMarkdown cwd={undefined} text={text} />;
  return long ? (
    <div className="flex flex-col items-start gap-0.5">
      <div className={cn("w-full", !open && "max-h-20 overflow-hidden mask-b-from-60%")}>
        {markdown}
      </div>
      <MoreButton open={open} onToggle={() => setOpen(!open)} />
    </div>
  ) : (
    markdown
  );
}

export function MoreButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <span className="-ms-2 inline-flex">
      <Button size="xs" variant="ghost-muted" aria-expanded={open} onClick={onToggle}>
        {open ? "Show less" : "Show more"}
      </Button>
    </span>
  );
}
