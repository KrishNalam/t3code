/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoardResult } from "@t3tools/contracts/team";
import { parseBrief, seenKey } from "@t3tools/shared/forYou";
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
  readonly set: ((key: string, seen: boolean) => void) | null;
  readonly error: string | null;
}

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
        ? (key, seen) =>
            void command({ environmentId, input: { keys: [key], seen } }).then((saved) =>
              setError(saved._tag === "Failure" ? commandError(saved) : null),
            )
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
}: {
  sections: readonly SeenSection[];
  seen: SeenItems;
  empty: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = sections
    .map(({ title, rows }) => ({
      title,
      rows: showAll ? rows : rows.filter((row) => !isCleared(seen, row)),
    }))
    .filter(({ rows }) => rows.length > 0);
  const cleared = sections.flatMap(({ rows }) => rows).filter((row) => isCleared(seen, row)).length;
  return (
    <div className="flex flex-col gap-4">
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
      {shown.map(({ title, rows }) => (
        <section key={`${title} ${rows[0]?.key}`} className="flex flex-col gap-1">
          {title ? (
            <h4 className="text-xs font-medium text-muted-foreground" dir="auto">
              {title}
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
                      onClick={() => seen.set?.(row.key, !isSeen)}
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
      {cleared > 0 ? (
        <span>
          <Button
            size="xs"
            variant="ghost-muted"
            aria-expanded={showAll}
            onClick={() => setShowAll(!showAll)}
          >
            {showAll ? "Hide cleared" : `Show ${cleared} cleared`}
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/** An agent's Markdown report as short sections, each line cleared on its own. */
export function BriefSections({
  kind,
  text,
  seen,
  empty,
}: {
  /** Keeps equal lines of different reports apart. */
  kind: string;
  text: string;
  seen: SeenItems;
  empty: string;
}) {
  const sections = parseBrief(text).map(({ title, items }) => ({
    title,
    // The same line twice in a section is one thing to clear.
    rows: [...new Set(items)].map((item) => ({
      key: seenKey(kind, `${title} ${item}`),
      label: item.slice(0, 60),
      body: <ChatMarkdown cwd={undefined} text={item} />,
    })),
  }));
  return <SeenSections sections={sections} seen={seen} empty={empty} />;
}
