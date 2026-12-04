import type { ProseDoc } from "@/lib/prose";

export const fr: ProseDoc = {
  title: "Conseils de sécurité",
  blocks: [
    { type: "h2", text: "Étudier ensemble en toute sécurité" },
    { type: "p", text: "Trouver un chavrusa, c’est l’occasion d’étudier avec une nouvelle personne. Prenez votre temps et choisissez ce qui vous convient à tous les deux." },
    {
      type: "ul",
      items: [
        "**Faites d’abord connaissance.** Si possible, échangez brièvement par appel vidéo ou téléphonique avant votre première rencontre en personne.",
        "**Rencontrez-vous dans un lieu public.** Pour votre première rencontre en personne, choisissez une synagogue, un beit midrash ou un autre lieu public où d’autres personnes sont présentes. Attendez de mieux vous connaître avant de vous retrouver chez l’un ou chez l’autre.",
        "**Parlez de vos projets à un proche.** Dites à un ami ou à un membre de votre famille où vous allez et quand vous pensez rentrer.",
        "**Protégez votre vie privée.** Ne partagez que les informations que vous êtes à l’aise de communiquer. Gardez pour vous votre adresse personnelle, vos informations financières et les autres renseignements sensibles.",
        "**Si quelque chose vous met mal à l’aise, vous pouvez agir.** Vous pouvez mettre fin à la conversation ou partir à tout moment. Utilisez « Signaler » pour nous informer d’un comportement inapproprié, ou « Bloquer » si vous ne souhaitez plus être contacté par cette personne.",
      ],
    },
    { type: "p", text: "En cas de danger immédiat, contactez directement les services d’urgence locaux plutôt que de compter sur la fonction de signalement du site." },
  ],
};
