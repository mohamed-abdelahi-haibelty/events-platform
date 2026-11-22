/**
 * The agency's method and rates, shown beside each support request so it is handled
 * the usual way. Edited here, in the administrators' language (French); there is no
 * pricing engine: rates are a reference for the person handling the request.
 */
export const AGENCY_METHOD = {
  lang: "fr",
  steps: [
    {
      title: "1. Qualifier",
      text: "Lire la demande, vérifier l’événement concerné et attribuer un responsable le jour même.",
    },
    {
      title: "2. Contacter",
      text: "Appeler ou écrire par le moyen préféré de l’organisateur, au moment indiqué, sous 48 heures ouvrées.",
    },
    {
      title: "3. Proposer",
      text: "Envoyer une proposition écrite (périmètre, calendrier, prix) hors plateforme, puis fixer une relance.",
    },
    {
      title: "4. Conclure",
      text: "Passer la demande à « Acceptée » ou « Sans suite », puis la clôturer une fois la prestation terminée.",
    },
  ],
  rates: [
    {
      kind: "communication",
      text: "Grille tarifaire communication de l’agence (à renseigner dans ce fichier).",
    },
    {
      kind: "organization",
      text: "Grille tarifaire organisation de l’agence (à renseigner dans ce fichier).",
    },
    {
      kind: "sponsorship",
      text: "Grille tarifaire recherche de sponsors de l’agence (à renseigner dans ce fichier).",
    },
  ],
  /** Devis et factures sont établis hors plateforme. */
  note: "Devis et factures sont établis hors plateforme. Aucune donnée d’inscrit n’est utilisée.",
} as const;
