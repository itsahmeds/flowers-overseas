/**
 * `copy/stem-count-offered` (TASK-534, QA-09 of `docs/audits/qa-2026-12-08.md`): catalogue copy
 * may only name a stem count that is on sale.
 *
 * The sizes are the source of truth (`src/config/catalogue/tiers.data.ts`, projected into
 * `seed/data/product-tiers.json`). When spec 005 §14 A-founder-2026-10-14c made every count odd,
 * the tiers moved (roses 12/18/24 to 11/15/21, lilies 5/8/12 to 5/9/15, ...) and 38 descriptions
 * kept the old numbers, so a buyer read "eighteen stems" above a picker offering 11, 15 and 21.
 * This rule makes that drift a `seed:check` failure:
 *
 *  - a **product** row may name only its own tiers' stem counts;
 *  - a **category** or **occasion** row (a hub intro) may name only a count some product in it is
 *    sold in, by the same membership `productsInCategory` gives the listing;
 *  - an entity with no stem tier (an arrangement, a plant, a funeral piece) is not checked: its
 *    picker offers sizes, not counts.
 *
 * Numbers are read as words in the row's own language (English, German, or Polish in the
 * nominative and the genitive, which is how a count follows "od", "do" and "po"), and as digits
 * beside a stem noun. Numbers below {@link STEM_COUNT_FLOOR} are
 * composition, not size ("two shades", "three or four heads to a stem", "one helium balloon"), and
 * are not read.
 *
 * Pure and I/O-free: `pnpm check:no-db` covers it (spec 006 AC-1).
 */
import type {
  CategoryData,
  ProductData,
  ProductTierGroup,
} from "../src/config/catalogue/schemas.ts";
import type { SeedCopy } from "./schema/copy.ts";

/** The smallest number read as a stem count; below it a number describes composition. */
export const STEM_COUNT_FLOOR = 5;

/** The fields of a copy row a buyer or a search engine reads. */
const STEM_COUNT_FIELDS = [
  "descriptionMd",
  "seoTitle",
  "seoDescription",
] as const;

type Lexicon = ReadonlyMap<string, number>;

const EN_UNITS = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];
const EN_TEENS = [
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const EN_TENS = ["twenty", "thirty", "forty", "fifty"];

const DE_UNITS = [
  "eins",
  "zwei",
  "drei",
  "vier",
  "fünf",
  "sechs",
  "sieben",
  "acht",
  "neun",
];
const DE_TEENS = [
  "zehn",
  "elf",
  "zwölf",
  "dreizehn",
  "vierzehn",
  "fünfzehn",
  "sechzehn",
  "siebzehn",
  "achtzehn",
  "neunzehn",
];
const DE_TENS = ["zwanzig", "dreißig", "vierzig", "fünfzig"];

/** Polish numerals in the nominative and in the genitive ("od pięciu do dwudziestu jeden"). */
const PL_CASES = [
  {
    units: [
      "jeden",
      "dwa",
      "trzy",
      "cztery",
      "pięć",
      "sześć",
      "siedem",
      "osiem",
      "dziewięć",
    ],
    teens: [
      "dziesięć",
      "jedenaście",
      "dwanaście",
      "trzynaście",
      "czternaście",
      "piętnaście",
      "szesnaście",
      "siedemnaście",
      "osiemnaście",
      "dziewiętnaście",
    ],
    tens: ["dwadzieścia", "trzydzieści", "czterdzieści", "pięćdziesiąt"],
  },
  {
    units: [
      "jeden",
      "dwóch",
      "trzech",
      "czterech",
      "pięciu",
      "sześciu",
      "siedmiu",
      "ośmiu",
      "dziewięciu",
    ],
    teens: [
      "dziesięciu",
      "jedenastu",
      "dwunastu",
      "trzynastu",
      "czternastu",
      "piętnastu",
      "szesnastu",
      "siedemnastu",
      "osiemnastu",
      "dziewiętnastu",
    ],
    tens: ["dwudziestu", "trzydziestu", "czterdziestu", "pięćdziesięciu"],
  },
] as const;

/** One to fifty-nine as words: units, teens, tens and every tens-plus-unit compound. */
function numberWords(
  units: readonly string[],
  teens: readonly string[],
  tens: readonly string[],
  compound: (ten: string, unit: string, unitValue: number) => string,
): [string, number][] {
  const words: [string, number][] = [
    ...units.map((word, index): [string, number] => [word, index + 1]),
    ...teens.map((word, index): [string, number] => [word, index + 10]),
  ];
  tens.forEach((ten, tenIndex) => {
    const base = (tenIndex + 2) * 10;
    words.push([ten, base]);
    units.forEach((unit, unitIndex) => {
      words.push([compound(ten, unit, unitIndex + 1), base + unitIndex + 1]);
    });
  });
  return words;
}

/** Number words by language. A row is read in its own language only: Polish "ten" means "this". */
const LEXICONS: ReadonlyMap<string, Lexicon> = new Map([
  [
    "en",
    new Map(
      numberWords(EN_UNITS, EN_TEENS, EN_TENS, (ten, unit) => `${ten}-${unit}`),
    ),
  ],
  [
    "de",
    new Map(
      numberWords(
        DE_UNITS,
        DE_TEENS,
        DE_TENS,
        (ten, unit, value) => `${value === 1 ? "ein" : unit}und${ten}`,
      ),
    ),
  ],
  [
    "pl",
    new Map(
      PL_CASES.flatMap(({ units, teens, tens }) =>
        numberWords(units, teens, tens, (ten, unit) => `${ten} ${unit}`),
      ),
    ),
  ],
]);

/** A digit is a count only beside a stem noun; elsewhere it is a date ("8 March", "23 April"). */
const STEM_NOUN = String.raw`(?:stems?|heads?|Stiele?n?|Blüten|łodyg\p{L}*|główek)(?!\p{L})`;

/**
 * Longest word first, so "twenty-four" wins over "twenty" and "achtzehn" over "acht". A word
 * followed by a hyphenated ordinal ("twenty-third") is a date, not a count.
 */
function numberPattern(lexicon: Lexicon): RegExp {
  const words = [...lexicon.keys()]
    .sort((a, b) => b.length - a.length)
    .join("|");
  return new RegExp(
    String.raw`(?<![\p{L}\p{N}])(\d+(?=\s+${STEM_NOUN})|${words})(?![\p{L}\p{N}]|-\p{L}+(?:st|nd|rd|th)(?!\p{L}))`,
    "giu",
  );
}

const READERS: ReadonlyMap<string, { lexicon: Lexicon; pattern: RegExp }> =
  new Map(
    [...LEXICONS].map(([language, lexicon]) => [
      language,
      { lexicon, pattern: numberPattern(lexicon) },
    ]),
  );

/** Every number at or above {@link STEM_COUNT_FLOOR} a text in `locale` names, in order. */
export function stemCountsNamedIn(
  text: string,
  locale: string,
): readonly number[] {
  const reader = READERS.get(locale.split("-")[0] ?? "") ?? READERS.get("en");
  if (reader === undefined) return [];
  return [...text.matchAll(reader.pattern)]
    .map(
      ([, token = ""]) =>
        reader.lexicon.get(token.toLowerCase()) ?? Number(token),
    )
    .filter((value) => value >= STEM_COUNT_FLOOR);
}

/** The stem counts a set of products is sold in, ascending. */
function offeredCounts(
  skus: readonly string[],
  tiersBySku: ReadonlyMap<string, readonly number[]>,
): readonly number[] {
  const counts = new Set(skus.flatMap((sku) => tiersBySku.get(sku) ?? []));
  return [...counts].sort((a, b) => a - b);
}

export interface StemCountInput {
  readonly products: readonly ProductData[];
  readonly tierGroups: readonly ProductTierGroup[];
  readonly categories: readonly Pick<CategoryData, "key" | "kind">[];
  /** The products a category lists (`productsInCategory`), injected to keep one definition. */
  readonly productsInCategory: (
    products: readonly ProductData[],
    category: Pick<CategoryData, "key" | "kind">,
  ) => readonly ProductData[];
}

export interface StemCountProblem {
  readonly key: string;
  readonly field: (typeof STEM_COUNT_FIELDS)[number];
  readonly named: number;
  readonly offered: readonly number[];
}

/** The stem counts each copy row may name, by `entity:key`; absent means "not checked". */
export function offeredStemCounts(
  input: StemCountInput,
): ReadonlyMap<string, readonly number[]> {
  const tiersBySku = new Map(
    input.tierGroups.map((group) => [
      group.sku,
      group.tiers.flatMap((tier) =>
        typeof tier.stems === "number" ? [tier.stems] : [],
      ),
    ]),
  );
  const offered = new Map<string, readonly number[]>();
  const add = (key: string, skus: readonly string[]): void => {
    const counts = offeredCounts(skus, tiersBySku);
    if (counts.length > 0) offered.set(key, counts);
  };
  for (const product of input.products)
    add(`product:${product.sku}`, [product.sku]);
  for (const category of input.categories) {
    add(
      `category:${category.key}`,
      input
        .productsInCategory(input.products, category)
        .map((product) => product.sku),
    );
  }
  const occasionKeys = new Set(
    input.products.flatMap((product) => product.occasions),
  );
  for (const occasion of occasionKeys) {
    add(
      `occasion:${occasion}`,
      input.products
        .filter((product) => product.occasions.includes(occasion))
        .map((product) => product.sku),
    );
  }
  return offered;
}

/** Each count a row names that its entity is not sold in: one problem per field and count. */
export function stemCountProblems(
  rows: readonly SeedCopy[],
  offered: ReadonlyMap<string, readonly number[]>,
): readonly StemCountProblem[] {
  return rows.flatMap((row) => {
    const allowed = offered.get(`${row.entity}:${row.key}`);
    if (allowed === undefined) return [];
    return STEM_COUNT_FIELDS.flatMap((field) =>
      [...new Set(stemCountsNamedIn(row[field] ?? "", row.locale))]
        .filter((named) => !allowed.includes(named))
        .map((named) => ({
          key: `${row.entity}:${row.key}`,
          field,
          named,
          offered: allowed,
        })),
    );
  });
}
