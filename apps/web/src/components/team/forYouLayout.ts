/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { arrayMove } from "@dnd-kit/sortable";
import * as Schema from "effect/Schema";
import { useState } from "react";

import { readLocalStorageValue, useLocalStorage } from "../../hooks/useLocalStorage";

/** Every card For you can show. `team` cards need a team board. */
export const FOR_YOU_CARDS = {
  today: { title: "Today" },
  todos: { title: "Later" },
  goals: { title: "Goals" },
  waiting: { title: "Waiting on you", team: true },
  brief: { title: "Outbox brief" },
  apply: { title: "Jobs to apply to" },
  applied: { title: "Applied" },
  agents: { title: "Your agents are working on", team: true },
  hackathons: { title: "Hackathons" },
  projects: { title: "Your projects" },
  scheduled: { title: "Scheduled agents" },
  alerts: { title: "Notifications", team: true },
  free: { title: "Free to claim", team: true },
  updates: { title: "Team updates", team: true },
} as const satisfies Record<string, { title: string; team?: true }>;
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
  { id: "goals", size: "small" },
  { id: "waiting", size: "wide" },
  { id: "brief", size: "large" },
  { id: "apply", size: "small" },
  { id: "applied", size: "small" },
  { id: "agents", size: "wide" },
  { id: "hackathons", size: "small" },
  { id: "projects", size: "small" },
  { id: "scheduled", size: "small" },
  { id: "alerts", size: "small" },
  { id: "free", size: "wide" },
];

// Plain ids, so a card that a later version drops doesn't throw away the whole layout.
const SavedCards = Schema.Array(Schema.Struct({ id: Schema.String, size: CardSize }));
const isKnown = (card: {
  readonly id: string;
  readonly size: ForYouCardSize;
}): card is ForYouCard => Object.hasOwn(FOR_YOU_CARDS, card.id);

/** A layout saved before Goals existed gets the card once. After that it can be removed. */
function initialCards(): typeof SavedCards.Type {
  const earlier = readLocalStorageValue("for-you:cards", [], SavedCards);
  if (earlier.length === 0) return DEFAULT_CARDS;
  const at = earlier.findIndex((card) => card.id === "todos") + 1;
  return [...earlier.slice(0, at), { id: "goals", size: "small" }, ...earlier.slice(at)];
}

/** Which cards this device shows, in order. */
export function useForYouLayout() {
  const [initial] = useState(initialCards);
  const [saved, setSaved] = useLocalStorage("for-you:cards-2", initial, SavedCards);
  const cards = saved.filter(isKnown);
  return {
    cards,
    add: (id: ForYouCardId) =>
      setSaved([
        ...cards.filter((card) => card.id !== id),
        DEFAULT_CARDS.find((card) => card.id === id) ?? { id, size: "small" },
      ]),
    remove: (id: ForYouCardId) => setSaved(cards.filter((card) => card.id !== id)),
    resize: (id: ForYouCardId, size: ForYouCardSize) =>
      setSaved(cards.map((card) => (card.id === id ? { id, size } : card))),
    /** Puts one card where another one is. */
    move: (id: ForYouCardId, target: ForYouCardId) => {
      const from = cards.findIndex((card) => card.id === id);
      const to = cards.findIndex((card) => card.id === target);
      if (from !== -1 && to !== -1) setSaved(arrayMove(cards, from, to));
    },
    reset: () => setSaved(DEFAULT_CARDS),
  };
}
