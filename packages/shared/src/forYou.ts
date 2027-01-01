/** What For you shows, and when it stops showing it. */

/** Applications older than this have left For you by themselves. */
const APPLIED_FOR_DAYS = 14;

/** `date` and `today` as YYYY-MM-DD. */
export const isOldApplication = (date: string, today: string) =>
  Date.parse(today) - Date.parse(date) > APPLIED_FOR_DAYS * 86_400_000;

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
