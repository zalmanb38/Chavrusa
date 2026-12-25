import type { EndorsementEntry } from "@/lib/endorsements/types";

/**
 * The published endorsements. Each entry needs the endorser's recorded
 * permission and the owner's approval. See docs/endorsements.md.
 */
export const ENDORSEMENTS: EndorsementEntry[] = [
  {
    "id": "rabbi-yossi-paltiel",
    "name": "Rabbi Yossi Paltiel",
    "title": "Founder, Inside Chassidus",
    "link": { "label": "Inside Chassidus", "href": "https://insidechassidus.org/" },
    "language": "en",
    "excerpt": "Chavrusa Link is an initiative which I think is wonderful, and I support it wholeheartedly.",
    "excerptEdited": true,
    "letter": {
      "opening": "בס״ד",
      "paragraphs": [
        "We live in an age of supporting tools. Everybody's looking to find ways to make the things that we're supposed to do just a little easier, by creating a new technology, a new gadget, or some other form of support that will make it easier for us to see our lives through in a constructive way.",
        "One of the most important needs that every Yid has is to learn Torah, and to learn Torah in a consistent way, every day in fact. Learning Torah is our life, because learning Torah inspires and lifts us up, motivates us, and makes us better. It is the anchor of our lives spiritually and (even) physically, as it keeps us from prioritizing things that have no real value.",
        "For many of us, learning Torah is hard because we have a difficulty disciplining ourselves and carving out the time we need to learn productively.",
        "One of the things which is most useful in resolving that difficulty is having a Chavrusa, a study partner. There is an initiative which I think is wonderful, that I support wholeheartedly, which is called Chavrusa-Link. The concept is to help people to find study partners. Ideally, they should meet face-to-face, but if it cannot be in person, it can be over the phone. Chavrusa-Link will help you find YOUR study partner who is equal to you, (more or less), in learning, with whom you may become partners in learning for life! You'll help each other show up, you'll help each other learn, and you'll help each other grow in every way.",
        "In cases where this becomes difficult, there are other ideas that allow Chavrusa-Link to help you use your learning time in the most constructive way.",
        "I want to say Yashar koach to the initiators, and I want to suggest to everybody that they should take advantage of this.",
        "It'll be incredibly beneficial for you and equally beneficial to the person that you become a study partner with, who may end up being your best friend.",
        "This learning won’t only change your life; it’ll change the lives of all those around you beginning with your wife and family. This is the power of learning Torah."
      ],
      "closing": "With Respect,",
      "signature": [
        "Rabbi Yossi Paltiel",
        "Founder, Inside Chassidus"
      ]
    },
    "approval": {
      "status": "approved",
      "publicationPermission": true,
      "approvedBy": "Owner, confirming Rabbi Paltiel's agreement",
      "approvedAt": "2026-12-25",
      "permissionRecord": "chavrusa-coordination evidence/ENDORSEMENTS-01/PUBLICATION.md"
    },
    "featured": true,
    "order": 1
  }
];
