import { expect, it } from "vite-plus/test";

import { parseBrief, seenKey } from "./forYou.ts";

it("splits a report into parts without losing any of its text", () => {
  const report = `# Outbox brief

Two things need you.
Both are due this week.

## Needs action
- **Canvas quiz** closes Friday
  - 20 minutes

  [Open it](https://example.com)
- [ ] Reply to Sam

**Jobs:**
| Company | Due |
|---|---|
| SOTI | Jan 9 |

1. Run this:
   \`\`\`sh
   ## not a heading

   - not an item
   \`\`\`
`;
  expect(parseBrief(report)).toEqual([
    { title: "Outbox brief", items: ["Two things need you.\nBoth are due this week."] },
    {
      title: "Needs action",
      items: [
        "**Canvas quiz** closes Friday\n- 20 minutes\n\n[Open it](https://example.com)",
        "Reply to Sam",
      ],
    },
    {
      title: "Jobs",
      items: [
        "| Company | Due |\n|---|---|\n| SOTI | Jan 9 |",
        "Run this:\n```sh\n## not a heading\n\n- not an item\n```",
      ],
    },
  ]);
});

it("keeps something cleared until what it says changes", () => {
  expect(seenKey("brief", "Quiz  closes\nFriday")).toBe(seenKey("brief", "Quiz closes Friday"));
  expect(seenKey("brief", "Quiz closes Friday")).not.toBe(seenKey("brief", "Quiz closes Monday"));
});
