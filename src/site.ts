// Facts shown on every page. The legal identity must match the ARCA
// monotributo certificate exactly (Meta business verification compares them):
// keep "Monti Gatti Leo" in this form, never reordered or accented.

export const SITE_URL = "https://underthing.dev";

export const LEGAL = {
  brand: "underthing",
  name: "Monti Gatti Leo",
  cuit: "20-34880219-5",
  // ARCA activity 620100 (provincial 620102).
  activity: {
    es: "servicios de consultores en informática y suministro de programas",
    en: "software consulting and supply",
  },
  country: "Argentina",
  // The owner chose not to publish a street address.
  address: undefined as string | undefined,
} as const;

export const CONTACT = {
  // Cloudflare Email Routing forwards it to the owner's inbox.
  email: "hola@underthing.dev" as string | undefined,
  // The owner chose not to publish a phone number.
  phone: undefined as string | undefined,
};

export const LAST_UPDATED = {
  iso: "2026-11-06",
  es: "6 de noviembre de 2026",
  en: "November 6, 2026",
};

export type Lang = "es" | "en";

// Each page and its translation. Drives hreflang links, the language switch
// and the sitemap.
export const ROUTES = {
  home: { es: "/", en: "/en" },
  privacy: { es: "/privacidad", en: "/en/privacy" },
  deletion: { es: "/eliminacion-de-datos", en: "/en/data-deletion" },
} as const;

export type RouteKey = keyof typeof ROUTES;
