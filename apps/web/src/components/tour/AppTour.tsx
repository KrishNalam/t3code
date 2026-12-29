/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { useLocation, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { isAppModalPage, isSidebarUtilityPage } from "../sidebar/mainAppLocation";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTitle } from "../ui/popover";
import { usePortalContainer } from "../ui/portal-container";
import { useSidebar } from "../ui/sidebar";
import { useAppTourSeen } from "./appTourState";
import { TOUR_STEPS } from "./tourSteps";

const HIGHLIGHT_PADDING_PX = 4;

export function AppTour() {
  const [seen, setSeen] = useAppTourSeen();
  const location = useLocation({ select: ({ pathname, href }) => ({ pathname, href }) });
  // The conversation the tour started on, and returns to. Null until one is on screen.
  const [startHref, setStartHref] = useState<string | null>(null);
  if (seen && startHref !== null) setStartHref(null);
  if (
    !seen &&
    startHref === null &&
    !isAppModalPage(location.pathname) &&
    !isSidebarUtilityPage(location.pathname)
  ) {
    setStartHref(location.href);
  }
  if (seen || startHref === null) return null;
  return <OpenTour startHref={startHref} onFinish={() => setSeen(true)} />;
}

function OpenTour({ startHref, onFinish }: { startHref: string; onFinish: () => void }) {
  const router = useRouter();
  const container = usePortalContainer();
  const { isMobile, open: sidebarOpen, setOpen: setSidebarOpen } = useSidebar();
  const nextRef = useRef<HTMLButtonElement>(null);
  const [index, setIndex] = useState(0);
  const step = TOUR_STEPS[index] ?? TOUR_STEPS[0];
  const rect = useElementRect(step.target);
  const isLast = index === TOUR_STEPS.length - 1;

  const showPage = (page: (typeof step)["page"]) => {
    if (page === step.page) return;
    if (page === "team") void router.navigate({ to: "/team", search: { view: "briefing" } });
    else router.history.push(startHref);
  };
  const goTo = (nextIndex: number) => {
    const next = TOUR_STEPS[nextIndex];
    if (!next) return;
    if (!isMobile && !sidebarOpen) setSidebarOpen(true);
    showPage(next.page);
    setIndex(nextIndex);
  };
  const finish = () => {
    showPage("conversation");
    onFinish();
  };

  return (
    <>
      {createPortal(
        <div aria-hidden className="fixed inset-0 z-[120]">
          <div
            className="size-full bg-black/40"
            style={rect ? { clipPath: aroundRect(rect) } : undefined}
          />
          {rect ? (
            <div
              className="absolute rounded-lg ring-2 ring-primary"
              style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
            />
          ) : null}
        </div>,
        container ?? document.body,
      )}
      <Popover
        open
        // The dimmed layer already blocks the page.
        modal="trap-focus"
        onOpenChange={(_, { reason }) => {
          // A stray click beside the card must not end the tour for good.
          if (reason === "escape-key" || reason === "imperative-action") finish();
        }}
      >
        <PopoverPopup
          anchor={{ getBoundingClientRect: () => rect ?? windowCenter() }}
          side={step.side ?? "bottom"}
          sideOffset={12}
          width="md"
          initialFocus={nextRef}
        >
          <div className="flex flex-col gap-3">
            <PopoverTitle>{step.title}</PopoverTitle>
            <p className="text-sm text-muted-foreground">{step.body}</p>
            <div className="flex items-center gap-2">
              <span className="flex-1 text-xs text-muted-foreground tabular-nums">
                {index + 1} of {TOUR_STEPS.length}
              </span>
              {isLast ? null : (
                <Button size="sm" variant="ghost" onClick={finish}>
                  Skip
                </Button>
              )}
              {index > 0 ? (
                <Button size="sm" variant="outline" onClick={() => goTo(index - 1)}>
                  Back
                </Button>
              ) : null}
              <Button ref={nextRef} size="sm" onClick={() => (isLast ? finish() : goTo(index + 1))}>
                {isLast ? "Done" : index === 0 ? "Show me" : "Next"}
              </Button>
            </div>
          </div>
        </PopoverPopup>
      </Popover>
    </>
  );
}

/** Follows an element that may appear late, move or resize. Null while it isn't on screen. */
function useElementRect(selector: string | undefined): DOMRect | null {
  const [measured, setMeasured] = useState<{ selector: string; rect: DOMRect | null } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures DOM that other components own
  useEffect(() => {
    if (selector === undefined) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const rect = visibleRect(document.querySelector(selector));
      setMeasured((previous) =>
        previous?.selector === selector && sameRect(previous.rect, rect)
          ? previous
          : { selector, rect },
      );
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    schedule();
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    // Catches the sidebar and page transitions, which move elements without changing the DOM.
    document.addEventListener("transitionend", schedule);
    return () => {
      cancelAnimationFrame(frame);
      mutations.disconnect();
      window.removeEventListener("resize", schedule);
      document.removeEventListener("transitionend", schedule);
    };
  }, [selector]);
  return measured !== null && measured.selector === selector ? measured.rect : null;
}

/** Read on each use, so the card stays in view when the window is resized. */
const windowCenter = () => new DOMRect(window.innerWidth / 2, window.innerHeight / 3, 0, 0);

/** Everything except the rect. */
function aroundRect({ left, top, right, bottom }: DOMRect) {
  return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px, ${left}px ${top}px)`;
}

function visibleRect(element: Element | null): DOMRect | null {
  if (element === null) return null;
  const { left, top, right, bottom } = element.getBoundingClientRect();
  const x = Math.max(left - HIGHLIGHT_PADDING_PX, 0);
  const y = Math.max(top - HIGHLIGHT_PADDING_PX, 0);
  const width = Math.min(right + HIGHLIGHT_PADDING_PX, window.innerWidth) - x;
  const height = Math.min(bottom + HIGHLIGHT_PADDING_PX, window.innerHeight) - y;
  const isVisible = right > left && bottom > top && width > 0 && height > 0;
  return isVisible ? new DOMRect(x, y, width, height) : null;
}

function sameRect(a: DOMRect | null, b: DOMRect | null) {
  if (a === null || b === null) return a === b;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}
