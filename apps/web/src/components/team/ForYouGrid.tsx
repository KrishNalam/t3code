/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVerticalIcon, PlusIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import {
  FOR_YOU_CARD_IDS,
  FOR_YOU_CARDS,
  type ForYouCard,
  type ForYouCardId,
  type ForYouCardSize,
  useForYouLayout,
} from "./forYouLayout";

export interface CardContent {
  /** Replaces the card's usual title. */
  readonly title?: string;
  readonly count?: number;
  readonly badge?: ReactNode;
  readonly action?: { readonly label: string; readonly onClick: () => void };
  readonly accent?: boolean;
  readonly body: ReactNode;
}

const SIZES: Record<ForYouCardSize, { label: string; className: string }> = {
  small: { label: "Small", className: "" },
  wide: { label: "Wide", className: "@2xl:col-span-2" },
  tall: { label: "Tall", className: "@2xl:row-span-2" },
  large: { label: "Large", className: "@2xl:col-span-2 @2xl:row-span-2" },
};
const SIZE_OPTIONS = Object.keys(SIZES) as readonly ForYouCardSize[];

export function ForYouGrid({
  content,
  hasBoard,
  customizing,
}: {
  content: Record<ForYouCardId, CardContent>;
  hasBoard: boolean;
  customizing: boolean;
}) {
  const layout = useForYouLayout();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const usable = (id: ForYouCardId) => hasBoard || !("team" in FOR_YOU_CARDS[id]);
  const cards = layout.cards.filter((card) => usable(card.id));
  const ids = cards.map((card) => card.id);
  const hidden = FOR_YOU_CARD_IDS.filter((id) => usable(id) && !ids.includes(id));
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const from = ids.find((id) => id === active.id);
    const to = ids.find((id) => id === over?.id);
    if (from && to) layout.move(from, to);
  };
  return (
    <div className="@container flex flex-col gap-4">
      {customizing ? (
        <section
          aria-label="Customize For you"
          className="flex flex-col gap-3 rounded-xl border border-dashed p-4 text-sm"
        >
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-48 flex-1 text-muted-foreground">
              Drag a card by its handle to move it. Saved on this device.
            </p>
            <Button size="sm" variant="outline" onClick={layout.reset}>
              Reset layout
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hidden.length === 0 ? (
              <p className="text-muted-foreground">Every card is on the page.</p>
            ) : (
              hidden.map((id) => (
                <Button
                  key={id}
                  size="sm"
                  variant="outline"
                  aria-label={`Add ${FOR_YOU_CARDS[id].title}`}
                  onClick={() => layout.add(id)}
                >
                  <PlusIcon aria-hidden />
                  {FOR_YOU_CARDS[id].title}
                </Button>
              ))
            )}
          </div>
        </section>
      ) : cards.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No cards here. Choose Customize to add some.
        </p>
      ) : null}
      <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragEnd={handleDragEnd}>
        {/* Cards differ in size, so they only move once dropped. */}
        <SortableContext items={ids} strategy={() => null}>
          <div className="grid grid-cols-1 gap-3 @2xl:auto-rows-[max(12rem,calc((100dvh-var(--workspace-topbar-height)-3.5rem)/3))] @2xl:grid-flow-dense @2xl:grid-cols-2 @4xl:grid-cols-3 @5xl:grid-cols-4">
            {cards.map((card, index) => (
              <GridCard
                key={card.id}
                card={card}
                content={content[card.id]}
                customizing={customizing}
                previous={ids[index - 1]}
                next={ids[index + 1]}
                onMove={(target) => layout.move(card.id, target)}
                onResize={(size) => layout.resize(card.id, size)}
                onRemove={() => layout.remove(card.id)}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

function GridCard({
  card,
  content,
  customizing,
  previous,
  next,
  onMove,
  onResize,
  onRemove,
}: {
  card: ForYouCard;
  content: CardContent;
  customizing: boolean;
  previous: ForYouCardId | undefined;
  next: ForYouCardId | undefined;
  onMove: (target: ForYouCardId) => void;
  onResize: (size: ForYouCardSize) => void;
  onRemove: () => void;
}) {
  const { listeners, setNodeRef, setActivatorNodeRef, transform, isDragging, isOver } = useSortable(
    { id: card.id, disabled: !customizing },
  );
  const name = FOR_YOU_CARDS[card.id].title;
  return (
    <section
      ref={setNodeRef}
      aria-label={name}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={cn(
        "flex max-h-112 min-w-0 flex-col overflow-hidden rounded-xl border bg-card @2xl:max-h-none",
        content.accent && "bg-accent/40",
        SIZES[card.size].className,
        isDragging && "relative z-10 bg-background shadow-lg",
        isOver && !isDragging && "ring-2 ring-ring",
      )}
    >
      <header className="flex min-h-11 shrink-0 items-center gap-2 px-4 pt-2">
        {customizing ? (
          <span
            ref={setActivatorNodeRef}
            {...listeners}
            aria-hidden
            className="-ms-1.5 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground hover:text-foreground active:cursor-grabbing"
          >
            <GripVerticalIcon className="size-4" />
          </span>
        ) : null}
        <h2 className="min-w-0 truncate text-sm font-medium">
          {customizing ? name : (content.title ?? name)}
        </h2>
        {content.count ? (
          <span className="text-xs text-muted-foreground tabular-nums">{content.count}</span>
        ) : null}
        {content.badge}
        <span className="ms-auto flex shrink-0 items-center gap-0.5">
          {customizing ? (
            <>
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      size="icon-xs"
                      variant="ghost-muted"
                      aria-label={`Size and position of ${name}`}
                    />
                  }
                >
                  <SlidersHorizontalIcon />
                </MenuTrigger>
                <MenuPopup align="end">
                  <MenuRadioGroup
                    value={card.size}
                    onValueChange={(value) => {
                      const size = SIZE_OPTIONS.find((option) => option === value);
                      if (size) onResize(size);
                    }}
                  >
                    <MenuGroupLabel>Size</MenuGroupLabel>
                    {SIZE_OPTIONS.map((size) => (
                      <MenuRadioItem key={size} value={size}>
                        {SIZES[size].label}
                      </MenuRadioItem>
                    ))}
                  </MenuRadioGroup>
                  <MenuSeparator />
                  <MenuGroup>
                    <MenuItem disabled={!previous} onClick={() => previous && onMove(previous)}>
                      Move earlier
                    </MenuItem>
                    <MenuItem disabled={!next} onClick={() => next && onMove(next)}>
                      Move later
                    </MenuItem>
                  </MenuGroup>
                </MenuPopup>
              </Menu>
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={`Remove ${name}`}
                onClick={onRemove}
              >
                <XIcon />
              </Button>
            </>
          ) : content.action ? (
            <Button size="xs" variant="ghost-muted" onClick={content.action.onClick}>
              {content.action.label}
            </Button>
          ) : null}
        </span>
      </header>
      <div
        inert={customizing}
        className={cn("min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-4", customizing && "opacity-60")}
      >
        {content.body}
      </div>
    </section>
  );
}
