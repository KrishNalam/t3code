import type { PersonalItem, PersonalList, PersonalSection } from "@t3tools/contracts/team";

/**
 * One person's private to-dos and goals, as Markdown their agents can read and write too:
 * `- [ ] Shopify interview (due 2027-01-10)` under `## Goals`, `## Today` or `## Later`.
 */
const HEADINGS: Record<PersonalSection, string> = {
  goals: "Goals",
  today: "Today",
  later: "Later",
};
const SECTIONS = Object.keys(HEADINGS) as readonly PersonalSection[];
const ITEM =
  /^[-*] (?:\[([ xX])\] )?(.+?)(?: \(due (\d{4}-\d{2}-\d{2})\))?(?: \(done (\d{4}-\d{2}-\d{2})\))?\s*$/;

/** Every line with what it holds. Lines that hold nothing are kept as they are. */
function readLines(text: string) {
  let section: PersonalSection | null = null;
  return (text === "" ? [] : text.replace(/\n$/, "").split(/\r?\n/)).map((line) => {
    const heading = /^#+\s+(.+?)\s*$/.exec(line)?.[1]?.toLowerCase();
    if (heading !== undefined) {
      section = SECTIONS.find((candidate) => HEADINGS[candidate].toLowerCase() === heading) ?? null;
      return { line, section, item: null };
    }
    const match = section === null ? null : ITEM.exec(line);
    if (section === null || !match) return { line, section, item: null };
    const [, box, title = "", due, doneOn] = match;
    const done = box?.toLowerCase() === "x" || doneOn !== undefined;
    const item: PersonalItem = {
      section,
      text: title,
      due: due ?? null,
      done,
      doneOn: doneOn ?? null,
    };
    return { line, section, item };
  });
}

/** A line written twice counts once. */
export function parsePersonalList(text: string): PersonalList {
  const items = readLines(text).flatMap(({ item }) => (item ? [item] : []));
  return items.filter((item, index) => items.findIndex((other) => sameItem(other, item)) === index);
}

function itemLine({ section, text, due, done, doneOn }: PersonalItem): string {
  return [
    section === "goals" && !done ? "-" : `- [${done ? "x" : " "}]`,
    text.replace(/\s+/g, " ").trim(),
    ...(due ? [`(due ${due})`] : []),
    ...(done && doneOn ? [`(done ${doneOn})`] : []),
  ].join(" ");
}

const sameItem = (a: PersonalItem, b: PersonalItem) =>
  a.section === b.section &&
  a.text === b.text &&
  a.due === b.due &&
  a.done === b.done &&
  a.doneOn === b.doneOn;

/**
 * Adds (`before` null), removes (`after` null) or replaces one item. Null when `before` is no
 * longer in the file, because an agent or another device changed it first.
 */
export function changePersonalList(
  text: string,
  before: PersonalItem | null,
  after: PersonalItem | null,
): string | null {
  const lines = readLines(text);
  const at = before ? lines.findIndex(({ item }) => item !== null && sameItem(item, before)) : -1;
  if (before && at === -1) return null;
  const output = lines.map(({ line }) => line);
  if (before && after && before.section === after.section) {
    output[at] = itemLine(after);
  } else {
    if (after) {
      const last = lines.findLastIndex(
        ({ section, line }) => section === after.section && line.trim() !== "",
      );
      if (last === -1) {
        output.push(
          ...(output.length ? [""] : []),
          `## ${HEADINGS[after.section]}`,
          itemLine(after),
        );
      } else {
        output[last] += `\n${itemLine(after)}`;
      }
    }
    if (before) output.splice(at, 1);
  }
  return `${output.join("\n")}\n`;
}

export const openItems = (list: PersonalList, section: PersonalSection) =>
  list.filter((item) => item.section === section && !item.done);

/** `today` as YYYY-MM-DD. Later items join on the day they are due; finished ones stay until midnight. */
export function itemsForToday(list: PersonalList, today: string): PersonalList {
  const isDue = (item: PersonalItem) => item.due !== null && item.due <= today;
  const planned = list.filter(
    (item) =>
      item.section !== "goals" &&
      (item.done ? item.doneOn === today : item.section === "today" || isDue(item)),
  );
  return planned.sort((a, b) => Number(a.done) - Number(b.done));
}

/** What is left in Later, soonest due first. */
export function itemsForLater(list: PersonalList, today: string): PersonalList {
  return openItems(list, "later")
    .filter((item) => item.due === null || item.due > today)
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
}
