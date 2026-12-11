/**
 * Spec 051 Appendix B as a fixture: the 2027 date of every dated occasion row of the 21 new
 * destinations (AC-11, T-11; TASK-659). Read by `tests/unit/guide-calendar-depth.test.ts`, which
 * holds every row of `seed/data/occasion-country.json` with a computable rule, for a country listed
 * here, to the date below; the content tasks write the rows (TASK-666 to TASK-670), the checking
 * pass may correct a row, and a corrected row changes this table in the same PR.
 *
 * Common to all 21 (Appendix B): `valentines` 14 Feb, `christmas` 25 Dec, `new_year` 1 Jan,
 * `easter` Western Easter (28 Mar 2027), or Orthodox Easter (2 May 2027) for BG, CY and GR.
 */

/** occasion key -> `YYYY-MM-DD` in 2027. */
export type DatedOccasions2027 = Readonly<Record<string, string>>;

const COMMON = {
  valentines: "2027-02-14",
  new_year: "2027-01-01",
  christmas: "2027-12-25",
} as const;
const WESTERN = { ...COMMON, easter: "2027-03-28" } as const;
const ORTHODOX = { ...COMMON, easter: "2027-05-02" } as const;

export const APPENDIX_B_2027: Readonly<Record<string, DatedOccasions2027>> = {
  AT: {
    ...WESTERN,
    mothers_day: "2027-05-09",
    fathers_day: "2027-06-13",
    all_saints: "2027-11-01",
  },
  BE: {
    ...WESTERN,
    mothers_day: "2027-05-09",
    fathers_day: "2027-06-13",
    all_saints: "2027-11-01",
    muguet: "2027-05-01",
  },
  BG: { ...ORTHODOX, womens_day: "2027-03-08" },
  HR: {
    ...WESTERN,
    mothers_day: "2027-05-09",
    fathers_day: "2027-03-19",
    womens_day: "2027-03-08",
    all_saints: "2027-11-01",
  },
  CY: { ...ORTHODOX, mothers_day: "2027-05-09", fathers_day: "2027-06-20" },
  CZ: {
    ...WESTERN,
    mothers_day: "2027-05-09",
    fathers_day: "2027-06-20",
    womens_day: "2027-03-08",
    teachers_day: "2027-03-28",
  },
  DK: { ...WESTERN, mothers_day: "2027-05-09", fathers_day: "2027-06-05" },
  EE: {
    ...WESTERN,
    mothers_day: "2027-05-09",
    fathers_day: "2027-11-14",
    womens_day: "2027-03-08",
    teachers_day: "2027-10-05",
  },
  FI: { ...WESTERN, mothers_day: "2027-05-09", fathers_day: "2027-11-14" },
  GR: { ...ORTHODOX, mothers_day: "2027-05-09", fathers_day: "2027-06-20" },
  HU: {
    ...WESTERN,
    mothers_day: "2027-05-02",
    fathers_day: "2027-06-20",
    womens_day: "2027-03-08",
    all_saints: "2027-11-01",
    teachers_day: "2027-06-06",
  },
  IE: { ...WESTERN, mothers_day: "2027-03-07", fathers_day: "2027-06-20" },
  LV: {
    ...WESTERN,
    mothers_day: "2027-05-09",
    fathers_day: "2027-09-12",
    womens_day: "2027-03-08",
    teachers_day: "2027-10-03",
  },
  LT: {
    ...WESTERN,
    mothers_day: "2027-05-02",
    fathers_day: "2027-06-06",
    womens_day: "2027-03-08",
    all_saints: "2027-11-01",
    teachers_day: "2027-10-05",
  },
  LU: {
    ...WESTERN,
    mothers_day: "2027-05-09",
    fathers_day: "2027-10-03",
    all_saints: "2027-11-01",
  },
  MT: { ...WESTERN, mothers_day: "2027-05-09", fathers_day: "2027-06-20" },
  PT: {
    ...WESTERN,
    mothers_day: "2027-05-02",
    fathers_day: "2027-03-19",
    all_saints: "2027-11-01",
  },
  SK: {
    ...WESTERN,
    mothers_day: "2027-05-09",
    fathers_day: "2027-06-20",
    womens_day: "2027-03-08",
    all_saints: "2027-11-01",
    teachers_day: "2027-03-28",
  },
  SI: {
    ...WESTERN,
    mothers_day: "2027-03-25",
    fathers_day: "2027-06-20",
    womens_day: "2027-03-08",
    all_saints: "2027-11-01",
  },
  SE: { ...WESTERN, mothers_day: "2027-05-30", fathers_day: "2027-11-14" },
  GB: { ...WESTERN, mothers_day: "2027-03-07", fathers_day: "2027-06-20" },
};

/** Spec 051 Appendix B's `promoStartOffsetDays` note, per key (0 for undated rows). */
const PROMO: Readonly<Record<string, number>> = {
  valentines: 14,
  mothers_day: 14,
  easter: 14,
  all_saints: 14,
  christmas: 21,
};

const UNOBSERVED = {
  ruleType: "none",
  rule: { kind: "none" },
  observed: false,
  indexableOverride: null,
  promoStartOffsetDays: 0,
} as const;

function dated(
  occasionKey: string,
  rule: Record<string, unknown> & { kind: string },
): Record<string, unknown> {
  return {
    occasionKey,
    countryIso2: "HU",
    ruleType: rule.kind,
    rule,
    observed: true,
    indexableOverride: null,
    promoStartOffsetDays: PROMO[occasionKey] ?? 7,
  };
}

/**
 * Hungary's 18 rows as Appendix B lists them: a guide-only destination's calendar, written the
 * way TASK-670 will write it, so the depth and date assertions run on real rows before the
 * content lands. `mothersDayN` is the red case of T-11: Anyák napja on the second Sunday.
 */
export function hungaryRows(mothersDayN = 1): readonly unknown[] {
  return [
    dated("valentines", { kind: "fixed", month: 2, day: 14 }),
    dated("womens_day", { kind: "fixed", month: 3, day: 8 }),
    dated("mothers_day", {
      kind: "nth_weekday",
      month: 5,
      weekday: 7,
      n: mothersDayN,
    }),
    dated("fathers_day", { kind: "nth_weekday", month: 6, weekday: 7, n: 3 }),
    { occasionKey: "grandparents_day", countryIso2: "HU", ...UNOBSERVED },
    dated("easter", { kind: "easter_offset", days: 0 }),
    dated("all_saints", { kind: "fixed", month: 11, day: 1 }),
    dated("christmas", { kind: "fixed", month: 12, day: 25 }),
    dated("new_year", { kind: "fixed", month: 1, day: 1 }),
    {
      occasionKey: "name_day",
      countryIso2: "HU",
      ruleType: "none",
      rule: { kind: "none" },
      observed: true,
      indexableOverride: null,
      promoStartOffsetDays: 0,
    },
    dated("teachers_day", { kind: "nth_weekday", month: 6, weekday: 7, n: 1 }),
    ...[
      "sant_jordi",
      "fete_des_grands_meres",
      "muguet",
      "konfirmation",
      "student",
      "omatag",
      "17_mai",
    ].map((occasionKey) => ({ occasionKey, countryIso2: "HU", ...UNOBSERVED })),
  ];
}
