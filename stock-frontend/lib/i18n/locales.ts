export const LOCALES = ["en", "am", "om"] as const;

export type AppLocale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = "en";

export const LOCALE_STORAGE_KEY = "csolve.locale";

export const LOCALE_OPTIONS: Array<{
  value: AppLocale;
  code: string;
  label: string;
  nativeLabel: string;
}> = [
  { value: "en", code: "EN", label: "English", nativeLabel: "English" },
  { value: "am", code: "AM", label: "Amharic", nativeLabel: "አማርኛ" },
  { value: "om", code: "OM", label: "Afan Oromo", nativeLabel: "Afaan Oromoo" },
];

export function isAppLocale(value: string): value is AppLocale {
  return (LOCALES as readonly string[]).includes(value);
}
