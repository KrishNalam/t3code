/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
interface TourStep {
  readonly title: string;
  readonly body: string;
  /** What to light up. The step shows in the middle of the window when it isn't on screen. */
  readonly target?: string;
  readonly side?: "top" | "right" | "bottom";
  readonly page: "conversation" | "team";
}

const SIDEBAR = '[data-slot="sidebar-container"]';

export const TOUR_STEPS: readonly [TourStep, ...TourStep[]] = [
  {
    title: "Welcome to Dream Code",
    body: "This is where you talk to coding agents and keep track of their work. Here is what everything is, in about a minute.",
    page: "conversation",
  },
  {
    title: "Your conversations",
    body: "Each row is one conversation with an agent. Agents keep working when you switch to another one.",
    target: `${SIDEBAR} [data-slot="sidebar-group"][role="presentation"]`,
    side: "right",
    page: "conversation",
  },
  {
    title: "Find one or start one",
    body: "Search your past conversations, show only some projects, or press the pencil to start a new conversation.",
    target: `${SIDEBAR} [data-slot="sidebar-group"]`,
    side: "right",
    page: "conversation",
  },
  {
    title: "Ask for something",
    body: "Say what you want in plain words. You can paste or drop in pictures and files, and send another message while the agent is still working.",
    target: '[data-slot="composer-shell"]',
    side: "top",
    page: "conversation",
  },
  {
    title: "Choose who does it",
    body: "Pick the AI model for this conversation. Stronger models suit hard work; smaller ones are quicker and use less of your allowance.",
    target: "[data-chat-provider-model-picker]",
    side: "top",
    page: "conversation",
  },
  {
    title: "Settings and more",
    body: "Settings, pull requests, GitHub issues and how much of your allowance is used. Point at an icon to see its name.",
    target: `${SIDEBAR} [data-slot="sidebar-footer"]`,
    side: "right",
    page: "conversation",
  },
  {
    title: "Team workspace",
    body: "A shared board for work that people and agents do together. Briefing shows what is waiting on you, Team issues lists the work, and Activity shows what happened.",
    target: '[data-tour="team-section"]',
    side: "right",
    page: "team",
  },
  {
    title: "Hand work to an agent",
    body: "Write an issue here, then tell an agent “take issue 12”. It claims the issue, does the work and hands it in. You then pass it or send it back.",
    target: '[data-tour="new-issue"]',
    side: "bottom",
    page: "team",
  },
  {
    title: "That’s everything",
    body: "To see this again, open Settings, then About, and choose App tour.",
    page: "conversation",
  },
];
