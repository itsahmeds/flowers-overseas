/**
 * A fixture registry of 28 destinations for `corridor:check` (spec 051 T-09, T-10; TASK-659).
 *
 * The committed registry holds seven until TASK-658 adds the 21 rows; the gate is built against
 * this fixture so it is right at 28 before the data lands. Slugs and the `de`/`pl` names are
 * Appendix C's; the English names are the catalogue's proposed ones. The vocabulary entries for
 * the 20 other new destinations are **fixtures, not the content tasks' entries**: they are here so
 * the "the 14 committed files pass unchanged" assertion meets every adjective a real entry is
 * likely to carry. GB's entry is the committed one.
 */
import {
  COUNTRY_VOCABULARY,
  type CorridorCheckDestination,
  type CountryVocabulary,
  CountryVocabularySchema,
} from "../../../scripts/corridor-check.ts";
import { COUNTRIES } from "../../../src/config/countries.ts";

interface NewDestination {
  readonly iso2: string;
  readonly slugs: { en: string; de: string; pl: string };
  readonly names: { en: string; de: string; pl: string };
}

/** The 21 of spec 051 §2.1, Appendix C. */
export const NEW_DESTINATIONS: readonly NewDestination[] = [
  {
    iso2: "AT",
    slugs: { en: "austria", de: "oesterreich", pl: "austria" },
    names: { en: "Austria", de: "Österreich", pl: "Austria" },
  },
  {
    iso2: "BE",
    slugs: { en: "belgium", de: "belgien", pl: "belgia" },
    names: { en: "Belgium", de: "Belgien", pl: "Belgia" },
  },
  {
    iso2: "BG",
    slugs: { en: "bulgaria", de: "bulgarien", pl: "bulgaria" },
    names: { en: "Bulgaria", de: "Bulgarien", pl: "Bułgaria" },
  },
  {
    iso2: "HR",
    slugs: { en: "croatia", de: "kroatien", pl: "chorwacja" },
    names: { en: "Croatia", de: "Kroatien", pl: "Chorwacja" },
  },
  {
    iso2: "CY",
    slugs: { en: "cyprus", de: "zypern", pl: "cypr" },
    names: { en: "Cyprus", de: "Zypern", pl: "Cypr" },
  },
  {
    iso2: "CZ",
    slugs: { en: "czech-republic", de: "tschechien", pl: "czechy" },
    names: { en: "Czech Republic", de: "Tschechien", pl: "Czechy" },
  },
  {
    iso2: "DK",
    slugs: { en: "denmark", de: "daenemark", pl: "dania" },
    names: { en: "Denmark", de: "Dänemark", pl: "Dania" },
  },
  {
    iso2: "EE",
    slugs: { en: "estonia", de: "estland", pl: "estonia" },
    names: { en: "Estonia", de: "Estland", pl: "Estonia" },
  },
  {
    iso2: "FI",
    slugs: { en: "finland", de: "finnland", pl: "finlandia" },
    names: { en: "Finland", de: "Finnland", pl: "Finlandia" },
  },
  {
    iso2: "GR",
    slugs: { en: "greece", de: "griechenland", pl: "grecja" },
    names: { en: "Greece", de: "Griechenland", pl: "Grecja" },
  },
  {
    iso2: "HU",
    slugs: { en: "hungary", de: "ungarn", pl: "wegry" },
    names: { en: "Hungary", de: "Ungarn", pl: "Węgry" },
  },
  {
    iso2: "IE",
    slugs: { en: "ireland", de: "irland", pl: "irlandia" },
    names: { en: "Ireland", de: "Irland", pl: "Irlandia" },
  },
  {
    iso2: "LV",
    slugs: { en: "latvia", de: "lettland", pl: "lotwa" },
    names: { en: "Latvia", de: "Lettland", pl: "Łotwa" },
  },
  {
    iso2: "LT",
    slugs: { en: "lithuania", de: "litauen", pl: "litwa" },
    names: { en: "Lithuania", de: "Litauen", pl: "Litwa" },
  },
  {
    iso2: "LU",
    slugs: { en: "luxembourg", de: "luxemburg", pl: "luksemburg" },
    names: { en: "Luxembourg", de: "Luxemburg", pl: "Luksemburg" },
  },
  {
    iso2: "MT",
    slugs: { en: "malta", de: "malta", pl: "malta" },
    names: { en: "Malta", de: "Malta", pl: "Malta" },
  },
  {
    iso2: "PT",
    slugs: { en: "portugal", de: "portugal", pl: "portugalia" },
    names: { en: "Portugal", de: "Portugal", pl: "Portugalia" },
  },
  {
    iso2: "SK",
    slugs: { en: "slovakia", de: "slowakei", pl: "slowacja" },
    names: { en: "Slovakia", de: "Slowakei", pl: "Słowacja" },
  },
  {
    iso2: "SI",
    slugs: { en: "slovenia", de: "slowenien", pl: "slowenia" },
    names: { en: "Slovenia", de: "Slowenien", pl: "Słowenia" },
  },
  {
    iso2: "SE",
    slugs: { en: "sweden", de: "schweden", pl: "szwecja" },
    names: { en: "Sweden", de: "Schweden", pl: "Szwecja" },
  },
  {
    iso2: "GB",
    slugs: {
      en: "united-kingdom",
      de: "grossbritannien",
      pl: "wielka-brytania",
    },
    names: {
      en: "United Kingdom",
      de: "Vereinigtes Königreich",
      pl: "Wielka Brytania",
    },
  },
];

/** The committed seven plus the 21, each new one `demo` with its guide unpublished (§2.1). */
export function registry28(
  published: readonly string[] = [],
): readonly CorridorCheckDestination[] {
  return [
    ...COUNTRIES.map((country) => ({
      iso2: country.iso2,
      status: country.status,
      guidePublished: country.guidePublished,
      slugs: country.slugs,
    })),
    ...NEW_DESTINATIONS.map((country) => ({
      iso2: country.iso2,
      status: "demo",
      guidePublished: published.includes(country.iso2),
      slugs: {
        en: country.slugs.en,
        "en-gb": country.slugs.en,
        de: country.slugs.de,
        pl: country.slugs.pl,
      },
    })),
  ];
}

/** The committed catalogue names with the 21 added, per locale (`en-gb` inherits `en`). */
export function names28(
  committed: ReadonlyMap<string, ReadonlyMap<string, string>>,
): ReadonlyMap<string, ReadonlyMap<string, string>> {
  const column = { en: "en", de: "de", pl: "pl" } as const;
  return new Map(
    [...committed].map(([locale, localeNames]) => {
      const key = column[locale as keyof typeof column] as
        keyof NewDestination["names"] | undefined;
      return [
        locale,
        new Map([
          ...localeNames,
          ...(key === undefined
            ? []
            : NEW_DESTINATIONS.map(
                (country) => [country.iso2, country.names[key]] as const,
              )),
        ]),
      ];
    }),
  );
}

/** Vocabulary fixtures for the 20 new destinations other than GB (see the header). */
const FIXTURE_ENTRIES = {
  AT: {
    adjectives: ["austrian"],
    language: ["german", "german-speaking"],
    currency: ["euro", "eur"],
    cities: ["vienna", "wien", "graz", "linz", "salzburg", "innsbruck"],
    customs: ["muttertag", "allerheiligen"],
  },
  BE: {
    adjectives: ["belgian", "flemish", "walloon"],
    language: ["dutch", "french", "german"],
    currency: ["euro", "eur"],
    cities: ["brussels", "antwerp", "ghent", "liège", "bruges"],
    customs: ["toussaint", "muguet"],
  },
  BG: {
    adjectives: ["bulgarian"],
    language: ["bulgarian"],
    currency: ["euro", "eur"],
    cities: ["sofia", "plovdiv", "varna", "burgas"],
    customs: ["trifon zarezan", "martenitsa", "name day"],
  },
  HR: {
    adjectives: ["croatian"],
    language: ["croatian"],
    currency: ["euro", "eur"],
    cities: ["zagreb", "split", "rijeka", "osijek"],
    customs: ["svi sveti"],
  },
  CY: {
    adjectives: ["cypriot"],
    language: ["greek", "english"],
    currency: ["euro", "eur"],
    cities: ["nicosia", "limassol", "larnaca", "paphos"],
    customs: ["clean monday", "kataklysmos", "name day"],
  },
  CZ: {
    adjectives: ["czech"],
    language: ["czech"],
    currency: ["koruna", "czk"],
    cities: ["prague", "praha", "brno", "ostrava", "plzeň"],
    customs: ["památka zesnulých", "name day"],
  },
  DK: {
    adjectives: ["danish"],
    language: ["danish"],
    currency: ["krone", "kroner", "dkk"],
    cities: ["copenhagen", "aarhus", "odense", "aalborg"],
    customs: ["fars dag", "konfirmation"],
  },
  EE: {
    adjectives: ["estonian"],
    language: ["estonian"],
    currency: ["euro", "eur"],
    cities: ["tallinn", "tartu", "narva", "pärnu"],
    customs: ["sõbrapäev", "jaanipäev"],
  },
  FI: {
    adjectives: ["finnish"],
    language: ["finnish", "swedish"],
    currency: ["euro", "eur"],
    cities: ["helsinki", "espoo", "tampere", "turku"],
    customs: ["ystävänpäivä", "juhannus"],
  },
  GR: {
    adjectives: ["greek", "hellenic"],
    language: ["greek"],
    currency: ["euro", "eur"],
    cities: ["athens", "thessaloniki", "patras", "heraklion"],
    customs: ["protomagia", "name day"],
  },
  HU: {
    adjectives: ["hungarian", "magyar"],
    language: ["hungarian"],
    currency: ["forint", "huf"],
    cities: ["budapest", "debrecen", "szeged", "pécs"],
    customs: ["anyák napja", "mindenszentek", "pedagógusnap"],
  },
  IE: {
    adjectives: ["irish"],
    language: ["irish", "english"],
    currency: ["euro", "eur"],
    cities: ["dublin", "cork", "galway", "limerick"],
    customs: ["mothering sunday", "eircode"],
  },
  LV: {
    adjectives: ["latvian"],
    language: ["latvian"],
    currency: ["euro", "eur"],
    cities: ["riga", "daugavpils", "liepāja", "jelgava"],
    customs: ["jāņi", "name day"],
  },
  LT: {
    adjectives: ["lithuanian"],
    language: ["lithuanian"],
    currency: ["euro", "eur"],
    cities: ["vilnius", "kaunas", "klaipėda", "šiauliai"],
    customs: ["vėlinės", "joninės"],
  },
  LU: {
    adjectives: ["luxembourgish"],
    language: ["luxembourgish", "french", "german"],
    currency: ["euro", "eur"],
    cities: ["esch-sur-alzette", "differdange", "dudelange"],
    customs: ["allerhellgen"],
  },
  MT: {
    adjectives: ["maltese"],
    language: ["maltese", "english"],
    currency: ["euro", "eur"],
    cities: ["valletta", "birkirkara", "mosta", "sliema"],
    customs: ["festa", "festas"],
  },
  PT: {
    adjectives: ["portuguese"],
    language: ["portuguese"],
    currency: ["euro", "eur"],
    cities: ["lisbon", "lisboa", "porto", "braga", "coimbra"],
    customs: ["santo antónio", "dia da mãe"],
  },
  SK: {
    adjectives: ["slovak"],
    language: ["slovak"],
    currency: ["euro", "eur"],
    cities: ["bratislava", "košice", "prešov", "žilina"],
    customs: ["dušičky", "name day"],
  },
  SI: {
    adjectives: ["slovenian", "slovene"],
    language: ["slovenian", "slovene"],
    currency: ["euro", "eur"],
    cities: ["ljubljana", "maribor", "celje", "koper"],
    customs: ["gregorjevo"],
  },
  SE: {
    adjectives: ["swedish"],
    language: ["swedish"],
    currency: ["krona", "kronor", "sek"],
    cities: ["stockholm", "gothenburg", "göteborg", "malmö", "uppsala"],
    customs: ["midsommar", "alla helgons dag", "lucia"],
  },
} as const;

/** The committed vocabulary (the seven and GB) plus the 20 fixture entries. */
export const VOCABULARY_28: CountryVocabulary = CountryVocabularySchema.parse({
  ...COUNTRY_VOCABULARY,
  ...FIXTURE_ENTRIES,
});

/** The priced set the committed pricing data holds today: the seven (spec 051 §2.1). */
export const PRICED_SEVEN: readonly string[] = COUNTRIES.map(
  (country) => country.iso2,
);
