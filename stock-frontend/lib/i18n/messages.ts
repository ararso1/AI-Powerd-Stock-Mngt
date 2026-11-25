import type { AppLocale } from "./locales";

type MessageTree = {
  language: string;
  openMenu: string;
  nav: {
    sections: {
      overview: string;
      coffeeStock: string;
      money: string;
      partners: string;
      admin: string;
    };
    items: {
      dashboard: string;
      aiAdvice: string;
      marketPrices: string;
      reports: string;
      approvals: string;
      coffeeLots: string;
      processing: string;
      exports: string;
      stock: string;
      moveStock: string;
      purchases: string;
      sales: string;
      outstanding: string;
      expenses: string;
      cashBank: string;
      locations: string;
      suppliers: string;
      customers: string;
      peopleHr: string;
      roles: string;
    };
  };
};

const en: MessageTree = {
  language: "Language",
  openMenu: "Open menu",
  nav: {
    sections: {
      overview: "Overview",
      coffeeStock: "Coffee & stock",
      money: "Money",
      partners: "Partners",
      admin: "Admin",
    },
    items: {
      dashboard: "Dashboard",
      aiAdvice: "AI advice",
      marketPrices: "Market prices",
      reports: "Reports",
      approvals: "Approvals",
      coffeeLots: "Coffee lots",
      processing: "Processing",
      exports: "Exports",
      stock: "Stock",
      moveStock: "Move stock",
      purchases: "Purchases",
      sales: "Sales",
      outstanding: "Outstanding",
      expenses: "Expenses",
      cashBank: "Cash & bank",
      locations: "Locations",
      suppliers: "Suppliers",
      customers: "Customers",
      peopleHr: "People & HR",
      roles: "Roles",
    },
  },
};

const am: MessageTree = {
  language: "ቋንቋ",
  openMenu: "ምናሌ ክፈት",
  nav: {
    sections: {
      overview: "አጠቃላይ እይታ",
      coffeeStock: "ቡና እና ክምችት",
      money: "ገንዘብ",
      partners: "አጋሮች",
      admin: "አስተዳደር",
    },
    items: {
      dashboard: "ዳሽቦርድ",
      aiAdvice: "የ AI ምክር",
      marketPrices: "የገበያ ዋጋዎች",
      reports: "ሪፖርቶች",
      approvals: "ፈቃዶች",
      coffeeLots: "የቡና ሎቶች",
      processing: "ማቀነባበር",
      exports: "ኤክስፖርት",
      stock: "ክምችት",
      moveStock: "ክምችት ማስተላለፍ",
      purchases: "ግዢዎች",
      sales: "ሽያጮች",
      outstanding: "ያልተከፈለ",
      expenses: "ወጪዎች",
      cashBank: "ጥሬ ገንዘብ እና ባንክ",
      locations: "ቦታዎች",
      suppliers: "አቅራቢዎች",
      customers: "ደንበኞች",
      peopleHr: "ሰዎች እና HR",
      roles: "ሚናዎች",
    },
  },
};

const om: MessageTree = {
  language: "Afaan",
  openMenu: "Menyu banuu",
  nav: {
    sections: {
      overview: "Ilaalcha waliigalaa",
      coffeeStock: "Bunaa fi kuusaa",
      money: "Qabeenya",
      partners: "Michuuwwan",
      admin: "Bulchiinsa",
    },
    items: {
      dashboard: "Daashboordii",
      aiAdvice: "Gorsa AI",
      marketPrices: "Gatii gabaa",
      reports: "Gabaasawwan",
      approvals: "Hayyama",
      coffeeLots: "Lootoota bunaa",
      processing: "Adeemsa",
      exports: "Alatti erguu",
      stock: "Kuusaa",
      moveStock: "Kuusaa sochoosu",
      purchases: "Bittaa",
      sales: "Gurgurtaa",
      outstanding: "Kan hin kaffalamne",
      expenses: "Baasii",
      cashBank: "Qarshii fi baankii",
      locations: "Bakkeewwan",
      suppliers: "Dhiyeessitoota",
      customers: "Maamiltoota",
      peopleHr: "Namoota fi HR",
      roles: "Gahee",
    },
  },
};

export const MESSAGES: Record<AppLocale, MessageTree> = {
  en,
  am,
  om,
};

export type MessageKey =
  | "language"
  | "openMenu"
  | `nav.sections.${keyof MessageTree["nav"]["sections"]}`
  | `nav.items.${keyof MessageTree["nav"]["items"]}`;

export function getMessage(locale: AppLocale, key: MessageKey): string {
  const tree = MESSAGES[locale] ?? MESSAGES.en;
  if (key === "language" || key === "openMenu") return tree[key];
  if (key.startsWith("nav.sections.")) {
    const section = key.slice("nav.sections.".length) as keyof MessageTree["nav"]["sections"];
    return tree.nav.sections[section] ?? MESSAGES.en.nav.sections[section];
  }
  if (key.startsWith("nav.items.")) {
    const item = key.slice("nav.items.".length) as keyof MessageTree["nav"]["items"];
    return tree.nav.items[item] ?? MESSAGES.en.nav.items[item];
  }
  return key;
}

/** Map sidebar href → translation key for nav item labels. */
export const NAV_ITEM_MESSAGE_KEY: Record<string, MessageKey> = {
  "/dashboard": "nav.items.dashboard",
  "/insights": "nav.items.aiAdvice",
  "/market-prices": "nav.items.marketPrices",
  "/reports": "nav.items.reports",
  "/approvals": "nav.items.approvals",
  "/lots": "nav.items.coffeeLots",
  "/process-runs": "nav.items.processing",
  "/exports": "nav.items.exports",
  "/inventory": "nav.items.stock",
  "/stock-transfers": "nav.items.moveStock",
  "/purchases": "nav.items.purchases",
  "/sales": "nav.items.sales",
  "/credits": "nav.items.outstanding",
  "/expenses": "nav.items.expenses",
  "/banks": "nav.items.cashBank",
  "/locations": "nav.items.locations",
  "/suppliers": "nav.items.suppliers",
  "/customers": "nav.items.customers",
  "/users": "nav.items.peopleHr",
  "/roles": "nav.items.roles",
};
