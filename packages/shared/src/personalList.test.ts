import type { PersonalItem } from "@t3tools/contracts/team";
import { expect, it } from "vite-plus/test";

import {
  changePersonalList,
  itemsForLater,
  itemsForToday,
  parsePersonalList,
} from "./personalList.ts";

const FILE = `# Notes an agent left
## Goals
- Land an internship

## Later
Pick these up any time:
- [ ] Interview prep (due 2027-01-10)
- [x] Old thing (done 2026-12-01)
- [ ] Renew passport
`;
const item = (
  section: PersonalItem["section"],
  text: string,
  rest: Partial<PersonalItem> = {},
) => ({
  section,
  text,
  due: null,
  done: false,
  doneOn: null,
  ...rest,
});
const texts = (list: readonly PersonalItem[]) => list.map(({ text }) => text);

it("moves an item between lists and leaves every other line alone", () => {
  const before = item("later", "Renew passport");
  const moved = changePersonalList(FILE, before, { ...before, section: "today" })!;
  expect(moved).toBe(
    `${FILE.replace("- [ ] Renew passport\n", "")}\n## Today\n- [ ] Renew passport\n`,
  );
  expect(changePersonalList(moved, before, null)).toBeNull();
});

it("reads back what it writes, from an empty file on", () => {
  const goal = item("goals", "Ship it");
  const done = item("today", "Call\nthe bank", { done: true, doneOn: "2026-12-31" });
  const text = changePersonalList(changePersonalList("", null, goal)!, null, done)!;
  expect(parsePersonalList(text)).toEqual([goal, { ...done, text: "Call the bank" }]);
});

it("brings a later item into today on its due date and keeps it there until it is done", () => {
  const list = parsePersonalList(FILE);
  expect(texts(itemsForLater(list, "2027-01-09"))).toEqual(["Interview prep", "Renew passport"]);
  expect(texts(itemsForToday(list, "2027-01-09"))).toEqual([]);
  expect(texts(itemsForToday(list, "2027-01-12"))).toEqual(["Interview prep"]);
  expect(texts(itemsForLater(list, "2027-01-12"))).toEqual(["Renew passport"]);
});
