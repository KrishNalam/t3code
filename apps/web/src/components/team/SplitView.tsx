/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../../lib/utils";
import { Button } from "../ui/button";

/** A list beside what is selected in it. Without room for both, one at a time. */
export function SplitView({
  toolbar,
  list,
  detail,
  detailOpen,
  onBack,
}: {
  toolbar?: ReactNode;
  list: ReactNode;
  detail: ReactNode;
  /** Whether the person chose the item, rather than it being the first in the list. */
  detailOpen: boolean;
  onBack: () => void;
}) {
  return (
    <div className="@container/split flex min-h-0 flex-1">
      <div
        className={cn(
          "min-h-0 w-full shrink-0 flex-col @3xl/split:flex @3xl/split:w-2/5 @3xl/split:max-w-xl @3xl/split:border-e",
          detailOpen ? "hidden" : "flex",
        )}
      >
        {toolbar ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 py-2">{toolbar}</div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">{list}</div>
      </div>
      <div
        className={cn(
          "@container/detail min-h-0 min-w-0 flex-1 overflow-y-auto @3xl/split:block",
          detailOpen ? "block" : "hidden",
        )}
      >
        <div className="px-3 pt-2 @3xl/split:hidden">
          <Button size="sm" variant="ghost" onClick={onBack}>
            <ArrowLeftIcon aria-hidden />
            Back to the list
          </Button>
        </div>
        <div className="px-4 py-5 @2xl/detail:px-8">{detail}</div>
      </div>
    </div>
  );
}

/** What is worked on beside what happened, once there is room. */
export function DetailColumns({ children, aside }: { children: ReactNode; aside: ReactNode }) {
  return (
    <div className="grid gap-x-10 gap-y-6 text-sm @4xl/detail:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
      <div className="flex min-w-0 flex-col gap-6">{aside}</div>
    </div>
  );
}

export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

export function ListGroup({
  title,
  count,
  expanded,
  onToggle,
  action,
  children,
}: {
  title: string;
  count: number;
  expanded: boolean;
  onToggle: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="sticky top-0 z-1 flex items-center gap-1 bg-background pt-2 pb-1">
        <h2 className="min-w-0 flex-1 text-xs font-medium text-muted-foreground">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={onToggle}
            className="flex min-h-7 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-left hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <ChevronRightIcon
              aria-hidden
              className={cn("size-3.5 shrink-0", expanded ? "rotate-90" : "rtl:rotate-180")}
            />
            <span className="truncate" dir="auto">
              {title}
            </span>
            <span className="font-normal tabular-nums">{count}</span>
          </button>
        </h2>
        {action}
      </div>
      {expanded ? <ul>{children}</ul> : null}
    </section>
  );
}

export function ListRow({
  leading,
  title,
  trailing,
  selected = false,
  wrap = false,
  onClick,
  action,
}: {
  leading?: ReactNode;
  title: string;
  trailing?: ReactNode;
  selected?: boolean;
  /** Gives a long title a second line. */
  wrap?: boolean;
  onClick: () => void;
  /** A button of its own, after the row. */
  action?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={onClick}
        className={cn(
          "flex min-h-8 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-md px-2 py-1 text-left text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          selected ? "bg-accent" : "hover:bg-accent/50",
        )}
      >
        {leading}
        <span
          className={cn("min-w-0 flex-1", wrap ? "line-clamp-2 break-words" : "truncate")}
          dir="auto"
        >
          {title}
        </span>
        {trailing}
      </button>
      {action}
    </li>
  );
}
