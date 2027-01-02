/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { arrayMove } from "@dnd-kit/sortable";
import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

/** Every card For you can show. `team` cards need a team board. */
export const FOR_YOU_CARDS = {
  today: { title: "Today", about: "Your to-dos for the day, with suggestions" },
  todos: { title: "Later", about: "To-dos you haven't started" },
  goals: { title: "Goals", about: "The big things your days add up to" },
  calendar: { title: "Calendar", about: "The week ahead" },
  waiting: { title: "Waiting on you", about: "Issues that need your check or answer", team: true },
  brief: { title: "Dreaming", about: "Last night's work and the Outbox brief" },
  apply: { title: "Jobs to apply to", about: "Postings your agents picked" },
  applied: { title: "Applied", about: "Applications of the last two weeks" },
  agents: {
    title: "Your agents are working on",
    about: "Issues your agents have claimed",
    team: true,
  },
  hackathons: { title: "Hackathons", about: "Upcoming events" },
  projects: { title: "Your projects", about: "Opens the latest conversation of each" },
  scheduled: { title: "Scheduled agents", about: "What runs by itself, and when it last did" },
  alerts: {
    title: "Notifications",
    about: "Which conversation hears about new issues",
    team: true,
  },
  free: { title: "Free to claim", about: "Issues nobody has started", team: true },
  updates: { title: "Team updates", about: "What teammates finished", team: true },
} as const satisfies Record<string, { title: string; about: string; team?: true }>;
export type ForYouCardId = keyof typeof FOR_YOU_CARDS;
export const FOR_YOU_CARD_IDS = Object.keys(FOR_YOU_CARDS) as readonly ForYouCardId[];

const CardSize = Schema.Literals(["small", "wide", "tall", "large"]);
export type ForYouCardSize = typeof CardSize.Type;
export interface ForYouCard {
  readonly id: ForYouCardId;
  readonly size: ForYouCardSize;
}

const DEFAULT_CARDS: readonly ForYouCard[] = [
  { id: "today", size: "large" },
  { id: "todos", size: "tall" },
  { id: "waiting", size: "tall" },
  { id: "goals", size: "small" },
  { id: "calendar", size: "small" },
  { id: "brief", size: "wide" },
  { id: "apply", size: "small" },
  { id: "applied", size: "small" },
  { id: "hackathons", size: "small" },
  { id: "agents", size: "small" },
  { id: "scheduled", size: "small" },
];

/** Cards that layouts saved before they existed can't have left out on purpose. */
const ADDED_LATER: readonly ForYouCardId[] = ["calendar"];

// Plain ids, so a card that a later version drops doesn't throw away the whole layout.
const SavedCard = Schema.Struct({
  id: Schema.String,
  size: CardSize,
  removed: Schema.optionalKey(Schema.Boolean),
});
const SavedCards = Schema.Array(SavedCard);

/** Which cards this device shows, in order. */
export function useForYouLayout() {
  const [stored, setSaved] = useLocalStorage<typeof SavedCards.Type, typeof SavedCards.Encoded>(
    "for-you:desktop-cards",
    DEFAULT_CARDS,
    SavedCards,
  );
  const saved = withNewCards(stored);
  const cards = saved.flatMap(({ id, size, removed }): readonly ForYouCard[] =>
    isCardId(id) && !removed ? [{ id, size }] : [],
  );
  return {
    cards,
    add: (id: ForYouCardId) => {
      const card = [...saved, ...DEFAULT_CARDS].find((known) => known.id === id);
      setSaved([...saved.filter((other) => other.id !== id), { id, size: card?.size ?? "small" }]);
    },
    remove: (id: ForYouCardId) =>
      setSaved(saved.map((card) => (card.id === id ? { ...card, removed: true } : card))),
    resize: (id: ForYouCardId, size: ForYouCardSize) =>
      setSaved(saved.map((card) => (card.id === id ? { ...card, size } : card))),
    /** Puts one card where another one is. */
    move: (id: ForYouCardId, target: ForYouCardId) => {
      const from = saved.findIndex((card) => card.id === id);
      const to = saved.findIndex((card) => card.id === target);
      if (from !== -1 && to !== -1) setSaved(arrayMove([...saved], from, to));
    },
    reset: () => setSaved(DEFAULT_CARDS),
  };
}

const isCardId = (id: string): id is ForYouCardId => Object.hasOwn(FOR_YOU_CARDS, id);

function withNewCards(saved: typeof SavedCards.Type): typeof SavedCards.Type {
  const missing = DEFAULT_CARDS.filter(
    ({ id }) => ADDED_LATER.includes(id) && !saved.some((card) => card.id === id),
  );
  return missing.reduce(
    (cards, card) => cards.toSpliced(DEFAULT_CARDS.indexOf(card), 0, card),
    saved,
  );
}
