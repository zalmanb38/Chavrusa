import type { ProseDoc } from "@/lib/prose";

export const en: ProseDoc = {
  title: "Safety Guidelines",
  blocks: [
    { type: "h2", text: "Learning together, safely" },
    { type: "p", text: "Finding a Chavrusa is a chance to learn with someone new. Take your time and choose what feels comfortable for both of you." },
    {
      type: "ul",
      items: [
        "**Get acquainted first.** When practical, have a brief video or phone conversation before your first in-person meeting.",
        "**Meet in a public place.** For your first in-person meeting, choose a shul, Beis Medrash, or another public place where others are present. Save meetings in private homes for when you know each other better.",
        "**Tell someone your plans.** Let a friend or family member know where you’re going and when you expect to be back.",
        "**Protect your privacy.** Share only what you’re comfortable sharing. Keep your home address, financial information, and other sensitive details private.",
        "**Speak up if something feels off.** You can end a conversation or leave a meeting at any time. Use Report to let us know about inappropriate behavior, or Block if you don’t want further contact.",
      ],
    },
    { type: "p", text: "If you’re in immediate danger, contact local emergency services directly rather than relying on the site’s reporting feature." },
  ],
};
