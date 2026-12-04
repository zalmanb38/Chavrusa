export type SafetyDoc = {
  /** Page title: the small label on the card, the tab title and the footer link. */
  title: string;
  headline: string;
  intro: string;
  items: { title: string; body: string }[];
};
