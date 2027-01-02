/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { parseCalendar } from "@t3tools/shared/forYou";

import { cn } from "../../lib/utils";

const DAYS_SHOWN = 7;

/** `day` is the local day as YYYY-MM-DD. */
function weekFrom(day: string) {
  return Array.from({ length: DAYS_SHOWN }, (_, index) => {
    const date = new Date(`${day}T00:00`);
    date.setDate(date.getDate() + index);
    // Canada writes dates as YYYY-MM-DD.
    return { date, key: date.toLocaleDateString("en-CA") };
  });
}

/** The next seven days, and what is planned from today on. */
export function CalendarCard({ text, day }: { text: string; day: string }) {
  const byDay = Map.groupBy(
    parseCalendar(text).filter((entry) => entry.date >= day),
    (entry) => entry.date,
  );
  return (
    <div className="flex flex-col gap-3 text-sm">
      <ol className="grid grid-cols-7 text-center" aria-label="The next seven days">
        {weekFrom(day).map(({ date, key }) => (
          <li
            key={key}
            aria-current={key === day ? "date" : undefined}
            className={cn(
              "flex flex-col items-center rounded-lg py-1.5",
              key === day && "bg-accent font-medium text-accent-foreground",
            )}
          >
            <span className="text-xs text-muted-foreground">
              {date.toLocaleDateString(undefined, { weekday: "narrow" })}
            </span>
            <span className="tabular-nums">{date.getDate()}</span>
            <span
              aria-hidden
              className={cn("mt-1 size-1 rounded-full", byDay.has(key) && "bg-primary")}
            />
          </li>
        ))}
      </ol>
      {byDay.size === 0 ? (
        <p className="text-muted-foreground">
          Nothing here yet. Your study plan shows up here once Julius is set up.
        </p>
      ) : (
        [...byDay].map(([date, entries]) => (
          <section key={date} className="flex flex-col gap-1">
            <h4 className="border-b pb-1 font-medium">
              {date === day
                ? "Today"
                : new Date(`${date}T00:00`).toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                  })}
            </h4>
            <ul className="flex flex-col gap-1">
              {[...new Set(entries.map(({ time, title }) => `${time}\n${title}`))].map((entry) => {
                const [time, title] = entry.split("\n");
                return (
                  <li key={entry} className="flex items-baseline gap-2">
                    {time ? (
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {time}
                      </span>
                    ) : null}
                    <span className="min-w-0 break-words" dir="auto">
                      {title}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
