/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoard, TeamIssue } from "@t3tools/contracts/team";
import { canOrderTeamIssue } from "@t3tools/shared/teamBoard";
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { ListRow } from "./SplitView";
import { commandError, ErrorNote, splitTitle, STATUS, StatusDot } from "./teamDisplay";
import { teamEnvironment } from "./useTeamBoard";

/** Where the night's checks of finished work stand between the issues. */
const CHECKS = "checks";
type Entry = number | typeof CHECKS;
/** An order that is being changed and isn't saved yet. */
export type NightOrderDraft = readonly Entry[] | null;

const savedEntries = ({ nightOrder }: TeamBoard): readonly Entry[] => [
  ...(nightOrder?.beforeChecks ?? []),
  CHECKS,
  ...(nightOrder?.afterChecks ?? []),
];

/** An issue's place in the saved order, leaving out finished ones. Null without one. */
export function nightPlace(issue: TeamIssue, board: TeamBoard) {
  const entries = savedEntries(board);
  const open = entries.filter((entry) =>
    board.issues.some((other) => other.id === entry && canOrderTeamIssue(other, board)),
  );
  const index = open.indexOf(issue.id);
  return index === -1
    ? null
    : { place: index + 1, beforeChecks: entries.indexOf(issue.id) < entries.indexOf(CHECKS) };
}

const headingOf = (issue: TeamIssue) => splitTitle(issue.title).heading;

/** The viewer's open issues in the order Dreaming works through them. */
export function NightOrder({
  board,
  environmentId,
  draft,
  onDraft,
  selected,
  onOpen,
}: {
  board: TeamBoard;
  environmentId: EnvironmentId;
  draft: NightOrderDraft;
  onDraft: (draft: NightOrderDraft) => void;
  selected: TeamIssue | undefined;
  onOpen: (issue: number) => void;
}) {
  const setNightOrder = useAtomCommand(teamEnvironment.setNightOrder, { reportFailure: false });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const issues = new Map(
    board.issues
      .filter((issue) => canOrderTeamIssue(issue, board))
      .map((issue) => [issue.id, issue]),
  );
  // Issues that were finished or taken by a teammate since then drop out.
  const current = (entries: readonly Entry[]) =>
    entries.filter((entry) => entry === CHECKS || issues.has(entry));
  const saved = current(savedEntries(board));
  const entries = draft === null ? saved : current(draft);
  const changed = entries.join() !== saved.join();
  const checksAt = entries.indexOf(CHECKS);
  const unordered = [...issues.values()]
    .filter((issue) => issue.status !== "review" && !entries.includes(issue.id))
    .toSorted((a, b) => a.id - b.id);

  const move = (from: number, to: number) => onDraft(arrayMove([...entries], from, to));
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const keys = entries.map(String);
    const from = keys.indexOf(String(active.id));
    const to = keys.indexOf(String(over?.id));
    if (from !== -1 && to !== -1 && from !== to) move(from, to);
  };
  const save = async () => {
    setSaving(true);
    setError(null);
    const numbers = (part: readonly Entry[]) => part.filter((entry) => entry !== CHECKS);
    const result = await setNightOrder({
      environmentId,
      input: {
        beforeChecks: numbers(entries.slice(0, checksAt)),
        afterChecks: numbers(entries.slice(checksAt)),
      },
    });
    setSaving(false);
    if (result._tag === "Failure") setError(commandError(result));
  };

  return (
    <div className="flex flex-col gap-3 pt-2">
      <p className="px-2 text-xs text-muted-foreground">
        Dreaming works on these from top to bottom. What stands above the nightly checks is done
        before finished work gets checked.
      </p>
      {changed || error !== null ? (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b bg-background px-2 py-2">
          <span className="min-w-24 flex-1 text-xs">Not saved yet</span>
          <Button
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => {
              setError(null);
              onDraft(null);
            }}
          >
            Undo changes
          </Button>
          <Button size="sm" disabled={saving || !changed} onClick={() => void save()}>
            Save order
          </Button>
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={entries.map(String)} strategy={verticalListSortingStrategy}>
          <ol aria-label="Night order" className="flex flex-col">
            {entries.map((entry, index) => {
              const issue = entry === CHECKS ? undefined : issues.get(entry);
              return (
                <OrderRow
                  key={entry}
                  id={String(entry)}
                  issue={issue}
                  place={index < checksAt ? index + 1 : index}
                  selected={issue !== undefined && issue === selected}
                  onOpen={onOpen}
                  onUp={index === 0 ? null : () => move(index, index - 1)}
                  onDown={index === entries.length - 1 ? null : () => move(index, index + 1)}
                  onRemove={() => onDraft(entries.filter((other) => other !== entry))}
                />
              );
            })}
          </ol>
        </SortableContext>
      </DndContext>
      {unordered.length > 0 ? (
        <section>
          <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">No order set</h2>
          <p className="px-2 pb-1 text-xs text-muted-foreground">
            These come after the ones above: unfinished ones first, then the oldest.
          </p>
          <ul>
            {unordered.map((issue) => (
              <ListRow
                key={issue.id}
                leading={<StatusDot issue={issue} />}
                title={headingOf(issue)}
                trailing={<OrderNote issue={issue} />}
                selected={issue === selected}
                onClick={() => onOpen(issue.id)}
                action={
                  <Button
                    size="icon-xs"
                    variant="ghost-muted"
                    aria-label={`Add ${headingOf(issue)} to the order`}
                    onClick={() => onDraft([...entries, issue.id])}
                  >
                    <PlusIcon />
                  </Button>
                }
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Says when Dreaming passes an issue over, whatever its place. */
function OrderNote({ issue }: { issue: TeamIssue }) {
  const note = issue.parked
    ? "Parked"
    : issue.status === "open"
      ? null
      : STATUS[issue.status].label;
  return note === null ? null : (
    <span className="shrink-0 text-xs text-muted-foreground">{note}</span>
  );
}

function OrderRow({
  id,
  issue,
  place,
  selected,
  onOpen,
  onUp,
  onDown,
  onRemove,
}: {
  id: string;
  /** Missing for the nightly checks. */
  issue: TeamIssue | undefined;
  place: number;
  selected: boolean;
  onOpen: (issue: number) => void;
  onUp: (() => void) | null;
  onDown: (() => void) | null;
  onRemove: () => void;
}) {
  const { listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  const name = issue ? headingOf(issue) : "the nightly checks";
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex items-center gap-1 rounded-md bg-background",
        !issue && "my-1 border border-dashed",
        isDragging && "relative z-10 shadow-md",
      )}
    >
      <span
        ref={setActivatorNodeRef}
        {...listeners}
        aria-hidden
        className="flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground hover:text-foreground active:cursor-grabbing"
      >
        <GripVerticalIcon className="size-3.5" />
      </span>
      {issue ? (
        <ul className="min-w-0 flex-1">
          <ListRow
            leading={
              <span className="w-4 shrink-0 text-end text-xs text-muted-foreground tabular-nums">
                {place}
              </span>
            }
            title={name}
            trailing={<OrderNote issue={issue} />}
            selected={selected}
            onClick={() => onOpen(issue.id)}
          />
        </ul>
      ) : (
        <span className="min-w-0 flex-1 px-2 py-1 text-xs text-muted-foreground">
          Nightly checks of finished work
        </span>
      )}
      <span className="flex shrink-0 items-center">
        <Button
          size="icon-xs"
          variant="ghost-muted"
          disabled={onUp === null}
          aria-label={`Move ${name} up`}
          onClick={() => onUp?.()}
        >
          <ArrowUpIcon />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          disabled={onDown === null}
          aria-label={`Move ${name} down`}
          onClick={() => onDown?.()}
        >
          <ArrowDownIcon />
        </Button>
        {issue ? (
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={`Take ${name} out of the order`}
            onClick={onRemove}
          >
            <XIcon />
          </Button>
        ) : (
          <span aria-hidden className="size-7 sm:size-6" />
        )}
      </span>
    </li>
  );
}
