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
import { GripVerticalIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { observeResize } from "../../lib/observeResize";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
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
import { ScrollArea } from "../ui/scroll-area";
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

/**
 * A card is as tall as what's in it, up to a limit by size; past that it scrolls. In a single
 * column the sizes make no difference.
 */
const LOW = "@2xl:max-h-[max(20rem,calc((100dvh-var(--workspace-topbar-height))/2))]";
const HIGH = "@2xl:max-h-[max(20rem,calc(100dvh-var(--workspace-topbar-height)-2rem))]";
const SIZES: Record<ForYouCardSize, { label: string; className: string }> = {
  small: { label: "Small", className: LOW },
  wide: { label: "Wide", className: cn("@2xl:col-span-2", LOW) },
  tall: { label: "Tall", className: HIGH },
  large: { label: "Large", className: cn("@2xl:col-span-2", HIGH) },
};
const SIZE_OPTIONS = Object.keys(SIZES) as readonly ForYouCardSize[];

/** The grid's row height, `auto-rows-[4px]`, and the space below a card, in pixels. */
const ROW = 4;
const GAP = 12;

/** Gives a card the rows its own height needs, so cards of any height pack without empty space. */
function fitRows(card: HTMLElement) {
  const fit = () => {
    card.style.gridRowEnd = `span ${Math.ceil((card.offsetHeight + GAP) / ROW)}`;
  };
  fit();
  return observeResize(card, fit);
}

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
  const available = FOR_YOU_CARD_IDS.filter(usable);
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
              Tick the cards you want. Drag a card by its handle to move it. Saved on this device.
            </p>
            <Button size="sm" variant="outline" onClick={layout.reset}>
              Reset layout
            </Button>
          </div>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-x-6 gap-y-3">
            {available.map((id) => (
              <li key={id}>
                <label className="flex cursor-pointer items-start gap-2.5">
                  <Checkbox
                    checked={ids.includes(id)}
                    onCheckedChange={(shown) => (shown ? layout.add(id) : layout.remove(id))}
                  />
                  <span className="min-w-0">
                    <span className="block">{FOR_YOU_CARDS[id].title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {FOR_YOU_CARDS[id].about}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ) : cards.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No cards here. Choose Customize to add some.
        </p>
      ) : null}
      <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragEnd={handleDragEnd}>
        {/* Cards differ in size, so they only move once dropped. */}
        <SortableContext items={ids} strategy={() => null}>
          <div className="grid auto-rows-[4px] grid-flow-dense grid-cols-1 items-start gap-x-3 @2xl:grid-cols-2 @4xl:grid-cols-3 @min-[68rem]:grid-cols-4 @min-[100rem]:grid-cols-5 @min-[125rem]:grid-cols-6">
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
  const attach = (element: HTMLElement | null) => {
    setNodeRef(element);
    if (element) return fitRows(element);
  };
  return (
    <section
      ref={attach}
      aria-label={name}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={cn(
        "flex max-h-[80dvh] min-w-0 flex-col overflow-hidden rounded-xl border bg-card",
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
      <ScrollArea className="flex h-auto flex-col" scrollFade chainVerticalScroll observeContent>
        <div inert={customizing} className={cn("px-4 pt-1 pb-4", customizing && "opacity-60")}>
          {content.body}
        </div>
      </ScrollArea>
    </section>
  );
}
