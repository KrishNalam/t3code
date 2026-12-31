/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { PersonalItem, PersonalList, PersonalSection } from "@t3tools/contracts/team";
import { itemsForLater, itemsForToday, openItems } from "@t3tools/shared/personalList";
import { EllipsisIcon, PlusIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "../../lib/utils";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { commandError, ErrorNote } from "./teamDisplay";
import { teamEnvironment } from "./useTeamBoard";

/** A day with fewer planned to-dos than this gets suggestions. */
const FULL_DAY = 3;

export interface Suggestion {
  readonly title: string;
  readonly detail: string;
  /** What to do instead of adding it to Today. */
  readonly open?: () => void;
  /** The Later item it moves. */
  readonly item?: PersonalItem;
}

export const shortDay = (date: string) =>
  new Date(`${date}T00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

const newItem = (section: PersonalSection, text: string, due: string | null = null) =>
  ({ section, text, due, done: false, doneOn: null }) satisfies PersonalItem;

interface CardProps {
  readonly list: PersonalList;
  readonly environmentId: EnvironmentId;
  /** Local day as YYYY-MM-DD. */
  readonly day: string;
}

function useChange(environmentId: EnvironmentId) {
  const command = useAtomCommand(teamEnvironment.changePersonal, { reportFailure: false });
  const [error, setError] = useState<string | null>(null);
  const change = async (before: PersonalItem | null, after: PersonalItem | null) => {
    const result = await command({ environmentId, input: { before, after } });
    setError(result._tag === "Failure" ? commandError(result) : null);
    return result._tag !== "Failure";
  };
  return { change, error };
}
type Change = ReturnType<typeof useChange>["change"];

export function TodayCard({
  list,
  environmentId,
  day,
  suggestions,
  children,
}: CardProps & { suggestions: readonly Suggestion[]; children: ReactNode }) {
  const { change, error } = useChange(environmentId);
  const items = itemsForToday(list, day);
  const open = items.filter((item) => !item.done).length;
  const suggested: readonly Suggestion[] = [
    ...suggestions.filter((suggestion) => suggestion.open),
    ...itemsForLater(list, day).map((item) => ({
      title: item.text,
      detail: item.due ? `From Later, due ${shortDay(item.due)}` : "From Later",
      item,
    })),
    ...suggestions.filter((suggestion) => !suggestion.open),
  ]
    .filter(({ title }) => !items.some((item) => item.text === title))
    .slice(0, Math.max(0, FULL_DAY - open));
  return (
    <div className="flex min-h-full flex-col gap-3">
      <h3 className="text-2xl font-semibold tracking-tight text-balance">
        {open > 0
          ? `${open} to do today`
          : items.length > 0
            ? "Everything planned is done"
            : "Plan your day"}
      </h3>
      <Items items={items} change={change} day={day}>
        {(item) => (
          <MenuItem
            onClick={() =>
              void change(item, {
                ...item,
                section: "later",
                // A date that has come would bring it straight back.
                due: item.due !== null && item.due > day ? item.due : null,
              })
            }
          >
            Move to Later
          </MenuItem>
        )}
      </Items>
      <AddItem
        label="Add something for today"
        onAdd={(text) => change(null, newItem("today", text))}
      />
      <ErrorNote>{error}</ErrorNote>
      {suggested.length > 0 ? (
        <section className="flex flex-col gap-1">
          <h4 className="text-xs font-medium text-muted-foreground">Suggested</h4>
          <ul>
            {suggested.map((suggestion) => (
              <li
                key={`${suggestion.title}${suggestion.detail}`}
                className="flex items-center gap-3 py-1 text-sm"
              >
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-words" dir="auto">
                    {suggestion.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">{suggestion.detail}</span>
                </span>
                {suggestion.open ? (
                  <Button size="xs" variant="outline" onClick={suggestion.open}>
                    Open
                  </Button>
                ) : (
                  <Button
                    size="xs"
                    variant="outline"
                    aria-label={`Do today: ${suggestion.title}`}
                    onClick={() =>
                      void change(
                        suggestion.item ?? null,
                        suggestion.item
                          ? { ...suggestion.item, section: "today" }
                          : newItem("today", suggestion.title),
                      )
                    }
                  >
                    Do today
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {children}
    </div>
  );
}

export function LaterCard({
  list,
  environmentId,
  day,
  onShare,
}: CardProps & { onShare: ((item: PersonalItem) => void) | null }) {
  const { change, error } = useChange(environmentId);
  const items = itemsForLater(list, day);
  return (
    <div className="flex flex-col gap-3">
      <AddItem
        label="Add something for later"
        withDue
        onAdd={(text, due) => change(null, newItem("later", text, due))}
      />
      <ErrorNote>{error}</ErrorNote>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Anything you haven't started. With a date, it moves to Today by itself. Only you see it.
        </p>
      ) : (
        <Items items={items} change={change} day={day}>
          {(item) => (
            <>
              <MenuItem onClick={() => void change(item, { ...item, section: "today" })}>
                Do today
              </MenuItem>
              {onShare ? (
                <MenuItem onClick={() => onShare(item)}>Share with the team</MenuItem>
              ) : null}
            </>
          )}
        </Items>
      )}
    </div>
  );
}

export function GoalsCard({ list, environmentId, day }: CardProps) {
  const { change, error } = useChange(environmentId);
  const items = [
    ...openItems(list, "goals"),
    ...list.filter((item) => item.section === "goals" && item.done && item.doneOn === day),
  ];
  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          The few big things your days should add up to. Only you see them.
        </p>
      ) : (
        <Items items={items} change={change} day={day} />
      )}
      <AddItem label="Add a goal" onAdd={(text) => change(null, newItem("goals", text))} />
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

function AddItem({
  label,
  withDue = false,
  onAdd,
}: {
  label: string;
  withDue?: boolean;
  onAdd: (text: string, due: string | null) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const added = text.trim();
        if (added === "") return;
        void onAdd(added, due || null).then((saved) => {
          if (!saved) return;
          // Keeps what was typed while this saved.
          setText((current) => (current === text ? "" : current));
          setDue("");
        });
      }}
    >
      <div className="min-w-32 flex-1">
        <Input
          size="sm"
          aria-label={label}
          placeholder={label}
          maxLength={500}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      {withDue && text !== "" ? (
        <Input
          size="sm"
          type="date"
          aria-label="Due date (optional)"
          value={due}
          onChange={(event) => setDue(event.target.value)}
        />
      ) : null}
      <Button type="submit" size="icon-sm" variant="outline" aria-label="Add">
        <PlusIcon />
      </Button>
    </form>
  );
}

function Items({
  items,
  change,
  day,
  children,
}: {
  items: PersonalList;
  change: Change;
  day: string;
  /** More menu entries for an open item. */
  children?: (item: PersonalItem) => ReactNode;
}) {
  return items.length === 0 ? null : (
    <ul className="flex flex-col gap-1 text-sm">
      {items.map((item) => (
        <li key={JSON.stringify(item)} className="flex items-center gap-2">
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
            <Checkbox
              checked={item.done}
              onCheckedChange={(done) =>
                void change(item, { ...item, done, doneOn: done ? day : null })
              }
            />
            <span className="min-w-0">
              <span
                dir="auto"
                className={cn(
                  "block break-words",
                  item.done && "text-muted-foreground line-through",
                )}
              >
                {item.text}
              </span>
              {item.due && !item.done ? (
                <span
                  className={cn(
                    "block text-xs",
                    item.due < day ? "text-destructive-foreground" : "text-muted-foreground",
                  )}
                >
                  {item.due === day ? "Due today" : `Due ${shortDay(item.due)}`}
                </span>
              ) : null}
            </span>
          </label>
          <Menu>
            <MenuTrigger
              render={
                <Button variant="ghost-muted" size="icon-xs" aria-label={`More for ${item.text}`} />
              }
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              {item.done ? null : children?.(item)}
              <MenuItem onClick={() => void change(item, null)}>Remove</MenuItem>
            </MenuPopup>
          </Menu>
        </li>
      ))}
    </ul>
  );
}
