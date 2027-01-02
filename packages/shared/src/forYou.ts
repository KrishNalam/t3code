/** What For you shows, and when it stops showing it. */
import type { TeamIssue } from "@t3tools/contracts/team";

/** Applications and team updates older than this have left For you by themselves. */
const NEWS_FOR_DAYS = 14;

/** `date` and `today` as YYYY-MM-DD. */
export const isOldNews = (date: string, today: string) =>
  Date.parse(today) - Date.parse(date) > NEWS_FOR_DAYS * 86_400_000;

/** Names one thing on For you by what it says, so it comes back only when that changes. */
export function seenKey(kind: string, text: string): string {
  let high = 0xdeadbeef;
  let low = 0x41c6ce57;
  for (const character of text.replace(/\s+/g, " ").trim()) {
    const code = character.codePointAt(0)!;
    high = Math.imul(high ^ code, 2654435761);
    low = Math.imul(low ^ code, 1597334677);
  }
  return `${kind}:${(high >>> 0).toString(36)}-${(low >>> 0).toString(36)}`;
}

/**
 * An issue comes back once it changes hands or state, or somebody is asked. A note alone doesn't
 * bring it back.
 */
export const issueSeenKey = ({ id, movedBy }: Pick<TeamIssue, "id" | "movedBy">) =>
  `issue:${id}:${movedBy}`;

export interface BriefSection {
  /** Empty for what comes before the first heading. */
  readonly title: string;
  /** Markdown, one entry for each list item, paragraph or table. */
  readonly items: readonly string[];
}

const HEADING = /^(?:#{1,6}\s+(.+?)\s*#*|\*\*([^*]+?):?\*\*:?)\s*$/;
const LIST_MARKER = /^(?:[-*+]|\d+[.)])\s+/;
const RULE = /^(?:-{3,}|\*{3,}|_{3,})\s*$/;

/** Splits an agent's Markdown report into parts that can be read and cleared one by one. */
export function parseBrief(markdown: string): readonly BriefSection[] {
  const sections: { title: string; items: string[][] }[] = [{ title: "", items: [] }];
  let item: string[] | null = null;
  // How far the lines that belong to a list item are indented. 0 outside a list.
  let indent = 0;
  let fence: string | null = null;
  let blank = false;
  const begin = (line: string, depth: number) => {
    const started = [line];
    sections.at(-1)!.items.push(started);
    item = started;
    indent = depth;
  };
  const add = (to: string[], line: string) =>
    to.push(line.replace(new RegExp(`^ {0,${indent}}`), ""));
  for (const line of markdown.split(/\r?\n/)) {
    const current = item as string[] | null;
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1] ?? null;
    if (fence !== null && current) {
      add(current, line);
      if (marker?.startsWith(fence)) fence = null;
      continue;
    }
    if (line.trim() === "") {
      blank = true;
      continue;
    }
    const heading = HEADING.exec(line);
    const bullet = LIST_MARKER.exec(line)?.[0];
    if (heading) {
      sections.push({ title: (heading[1] ?? heading[2]!).replaceAll("**", ""), items: [] });
      item = null;
    } else if (RULE.test(line)) {
      item = null;
    } else if (bullet !== undefined) {
      begin(line.slice(bullet.length).replace(/^\[[ xX]\]\s+/, ""), bullet.length);
    } else if (current && (!blank || (indent > 0 && /^\s/.test(line)))) {
      if (blank) current.push("");
      add(current, line);
    } else {
      begin(line, 0);
    }
    if (marker !== null) fence = marker;
    blank = false;
  }
  return sections
    .map(({ title, items }) => ({ title, items: items.map((lines) => lines.join("\n")) }))
    .filter(({ items }) => items.length > 0);
}

export interface SummaryPart {
  /** What the text starts with before a colon, such as "Not tried", or empty. */
  readonly label: string;
  readonly text: string;
}

/** Short enough to read at a glance. */
const LEAD_LENGTH = 160;
const LABEL = "[A-Z][\\w' -]{2,40}:\\s";
const BEFORE_LABEL = new RegExp(`(?<=[.!?)"]\\s+)(?=${LABEL})`);
const LABELLED = new RegExp(`^(?=${LABEL})([^:]+):\\s+(.+)$`, "s");
const FIRST_SENTENCE = /^(.+?[.!?])\s+(?=["'(]?[A-Z0-9])(.+)$/s;

/** An agent's long answer as its first sentence, and the rest in parts that can wait. */
export function splitSummary(summary: string): {
  readonly lead: string;
  readonly parts: readonly SummaryPart[];
} {
  const text = summary.trim();
  if (text.length <= LEAD_LENGTH && !text.includes("\n")) return { lead: text, parts: [] };
  const [first = "", ...others] = text
    .split(/\n+/)
    .flatMap((line) => line.split(BEFORE_LABEL))
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const [, lead = first, rest = ""] = FIRST_SENTENCE.exec(first) ?? [];
  return {
    lead,
    parts: [
      ...(rest ? [{ label: "", text: rest }] : []),
      ...others.map((part) => {
        const [, label = "", labelled = part] = LABELLED.exec(part) ?? [];
        return { label, text: labelled };
      }),
    ],
  };
}

export interface CalendarEntry {
  /** YYYY-MM-DD. */
  readonly date: string;
  /** `14:00` or `14:00-15:30`, or empty for the whole day. */
  readonly time: string;
  readonly title: string;
}

const CALENDAR_LINE =
  /^\s*[-*]\s+(\d{4}-\d{2}-\d{2})\s+(?:(\d{1,2}:\d{2}(?:\s*[-\u2013]\s*\d{1,2}:\d{2})?)\s+)?(.+?)\s*$/;

/** Reads `- 2027-01-04 14:00-15:30 Study limits`, one line for each entry. Other lines are ignored. */
export const parseCalendar = (markdown: string): readonly CalendarEntry[] => {
  const entries = markdown.split(/\r?\n/).flatMap((line) => {
    const [, date, time = "", title] = CALENDAR_LINE.exec(line) ?? [];
    return date && title && !Number.isNaN(Date.parse(date)) ? [{ date, time, title }] : [];
  });
  const start = ({ date, time }: CalendarEntry) =>
    `${date} ${time === "" ? "" : time.split(":")[0]!.padStart(2, "0") + time.slice(time.indexOf(":"))}`;
  return entries.sort((a, b) => start(a).localeCompare(start(b)));
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH =
  "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\b\\.?";
const DAY = "\\d{1,2}(?:st|nd|rd|th)?\\b";
const TO = "\\s*(?:[-\\u2013\\u2014,&/]|to|and|through|until)\\s*(?:and\\s+)?";
const YEAR = "(20\\d\\d)\\b";
/** `2026-11-14`. */
const ISO_DATE = /\b(20\d\d)-(\d\d)-(\d\d)\b/g;
/** `November 14, 2026`, `Nov 14–16, 2026`, `Jan 30 - Feb 1, 2027`, `November 2026`. */
const MONTH_FIRST = new RegExp(
  `\\b(${MONTH})(?:\\s*(${DAY})(?:${TO}(?:${MONTH}\\s*)?${DAY})*)?,?\\s+${YEAR}`,
  "gi",
);
/** `14 November 2026`, `14–16 Nov 2026`, `30 January to 1 February 2027`. */
const DAY_FIRST = new RegExp(
  `\\b(?:${DAY}(?:\\s+${MONTH})?${TO})*${DAY}\\s+${MONTH},?\\s+${YEAR}`,
  "gi",
);
/** Can't be placed, so it may still be ahead. Capitals only: "may" is mostly not a month. */
const UNPLACED = new RegExp(`\\b(?:${MONTH}|TBA|TBD)`);
/** Later than any day. */
const SOME_DAY = "9999";

const latest = (days: readonly string[]) => days.reduce((a, b) => (a > b ? a : b), "");

const withoutLinks = (text: string) => text.replace(/https?:\/\/[^\s)>]+/g, " ");

/** The last day a text speaks of, as YYYY-MM-DD, `SOME_DAY` when that is unclear, or "" for none. */
function lastDay(text: string): string {
  const days: string[] = [];
  const place = (found: string, year: string) => {
    // A range ends with its last month and its last day.
    const words = found.slice(0, found.lastIndexOf(year)).toLowerCase();
    const month = words.match(/[a-z]{3,}/g)?.findLast((word) => MONTHS.includes(word.slice(0, 3)));
    const day = words.match(/\d{1,2}/g)?.at(-1) ?? "31";
    const number = MONTHS.indexOf(month?.slice(0, 3) ?? "") + 1;
    days.push(`${year}-${String(number).padStart(2, "0")}-${day.padStart(2, "0")}`);
    return " ";
  };
  const rest = withoutLinks(text)
    .replace(ISO_DATE, (date: string) => {
      days.push(date);
      return " ";
    })
    // First, or "1 December 2026" would be read as "December 2026".
    .replace(DAY_FIRST, (found: string, year: string) => place(found, year))
    .replace(MONTH_FIRST, (found: string, _month, _day, year: string) => place(found, year));
  if (UNPLACED.test(rest)) days.push(SOME_DAY);
  return latest(days);
}

/** `Date: November 14, 2026` and the like: it dates what it stands beside. */
const isDateLine = (text: string) =>
  lastDay(text) !== "" &&
  !/[a-z]/i.test(
    withoutLinks(text)
      .replace(ISO_DATE, " ")
      .replace(DAY_FIRST, " ")
      .replace(MONTH_FIRST, " ")
      .replace(
        /\b(?:when|dates?|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?)\b/gi,
        " ",
      ),
  );

/**
 * Whether each item of a section about events is over: every day given for it, by itself or by its
 * section, is before `today` (YYYY-MM-DD). Without a full date it stays.
 */
export function pastEvents({ title, items }: BriefSection, today: string): readonly boolean[] {
  const section = latest([title, ...items.filter(isDateLine)].map(lastDay));
  return items.map((item) => {
    const last = latest([section, lastDay(item)]);
    return last !== "" && last < today;
  });
}
