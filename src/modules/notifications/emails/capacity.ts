/**
 * The founder's capacity emails (spec 024 §5.2 "Ops alert templates", §8 "Logs and PII"; AC-25,
 * AC-26, AC-33; TASK-499), in the layout's founder frame:
 *
 *  - **A2 `capacity-threshold`**: a `live` destination's date reaching 80 % or 100 % of its
 *    effective capacity, sent once per (country, date, threshold) by `capacity.watch` (the
 *    pipeline's `notification_delivery` key `job:capacity.watch:{iso2}:{date}:{threshold}`).
 *    Country, date, held, effective capacity and the admin link.
 *  - **A3 `peak-readiness`**: one peak date of a `live` destination exactly 14 or 3 days ahead,
 *    sent by `peak.readiness` (`job:peak.readiness:{iso2}:{date}:{lead}`). Each eligible
 *    florist's capacity that day and whether it set it, the cap, held and effective capacity, and
 *    a flag when nothing can be booked or no florist set its capacity.
 *
 * Countries, dates, counts and florist shop codes only: no order, postcode, town, name, email,
 * phone or card message is read. The facts are read at send time from the job key, so a retried
 * email reports the numbers of the moment it leaves. English only, from the admin catalogue,
 * handed in as `OpsCopy` with the admin country link.
 */
import { z } from "zod";

import { PEAK_READINESS_LEAD_DAYS } from "@/config/peak-capacity";
import { formatDate, formatRegionName } from "@/modules/i18n";
import {
  type PeakReadinessFacts,
  dayCapacityIn,
  peakReadinessFactsIn,
} from "@/modules/geo";

import type {
  NotificationRenderInput,
  RenderedNotification,
} from "../templates";
import {
  notificationTemplate,
  registerNotificationTemplate,
} from "../templates";

import {
  type Block,
  button,
  emailDocument,
  facts,
  heading,
  note,
  numeric,
  paragraph,
} from "./layout";
import { type OpsCopy, opsFooterText, opsFrame } from "./ops";

/** The founder's words and the admin country page, handed in by the worker. */
export interface CapacityCopy extends OpsCopy {
  /** `/admin/countries/{iso2}` (spec 012b): where capacity and the calendar are edited. */
  readonly countryHref: (iso2: string) => string;
}

const Iso2 = z.string().regex(/^[A-Z]{2}$/u);
const Day = z.iso.date();

/** A2's facts: a destination date, the threshold reached, held and effective capacity. */
export const CapacityThresholdFactsSchema = z
  .object({
    iso2: Iso2,
    date: Day,
    threshold: z.union([z.literal(80), z.literal(100)]),
    held: z.number().int().nonnegative(),
    effective: z.number().int().nonnegative(),
  })
  .strict();
export type CapacityThresholdFacts = z.infer<
  typeof CapacityThresholdFactsSchema
>;

/** A calendar day as "14 Feb 2027": the day itself, no zone shift. */
function calendarDay(day: string): string {
  return formatDate(new Date(`${day}T12:00:00Z`), "en", "dayMonthYear", "UTC");
}

interface Row {
  readonly label: string;
  readonly text: string;
  readonly value?: ReturnType<typeof numeric>;
}

/** One founder email from its parts: the HTML and the plain-text part say the same. */
function founderEmail(
  copy: CapacityCopy,
  parts: {
    readonly subject: string;
    readonly preheader: string;
    readonly title: string;
    readonly lead: string;
    readonly rows: readonly Row[];
    readonly flags: readonly string[];
    readonly link: string;
  },
): RenderedNotification {
  const open = copy.t("emails.ops.capacity.open");
  const blocks: Block[] = [
    heading(parts.title),
    paragraph("body", parts.lead),
    ...parts.flags.map((flag) => note(flag)),
    facts(
      parts.rows.map((row) => ({
        label: row.label,
        value: row.value ?? row.text,
      })),
    ),
    button(open, parts.link),
  ];
  const html = emailDocument({
    locale: "en",
    subject: parts.subject,
    preheader: parts.preheader,
    frame: opsFrame(copy),
    blocks,
  });
  const textPart = [
    parts.title,
    parts.lead,
    ...parts.flags,
    parts.rows.map((row) => `${row.label}: ${row.text}`).join("\n"),
    `${open}:\n${parts.link}`,
    opsFooterText(copy),
  ].join("\n\n");
  return { subject: parts.subject, html, text: `${textPart}\n` };
}

/** A2 from its facts (spec 024 AC-25). */
export function renderCapacityThreshold(
  input: CapacityThresholdFacts,
  copy: CapacityCopy,
  siteOrigin: string,
): RenderedNotification {
  const { t } = copy;
  const at = CapacityThresholdFactsSchema.parse(input);
  const values = {
    country: formatRegionName(at.iso2, "en"),
    date: calendarDay(at.date),
    percent: String(at.threshold),
    held: String(at.held),
    effective: String(at.effective),
  };
  return founderEmail(copy, {
    subject: t("emails.ops.capacity.threshold.subject", values),
    preheader: t("emails.ops.capacity.threshold.preheader", values),
    title: t("emails.ops.capacity.threshold.heading", values),
    lead: t(
      at.threshold === 100
        ? "emails.ops.capacity.threshold.leadFull"
        : "emails.ops.capacity.threshold.leadFilling",
    ),
    flags: [],
    rows: [
      { label: t("emails.ops.capacity.country"), text: values.country },
      { label: t("emails.ops.capacity.date"), text: values.date },
      {
        label: t("emails.ops.capacity.held"),
        text: values.held,
        value: numeric(values.held),
      },
      {
        label: t("emails.ops.capacity.effective"),
        text: values.effective,
        value: numeric(values.effective),
      },
    ],
    link: new URL(copy.countryHref(at.iso2), siteOrigin).toString(),
  });
}

/** A3 from its facts (spec 024 AC-26). */
export function renderPeakReadiness(
  input: PeakReadinessFacts,
  lead: number,
  copy: CapacityCopy,
  siteOrigin: string,
): RenderedNotification {
  const { t } = copy;
  const values = {
    country: formatRegionName(input.iso2, "en"),
    date: calendarDay(input.date),
    days: String(lead),
    held: String(input.held),
    effective: String(input.effective),
    count: String(input.florists.length),
  };
  const flags = [
    ...(input.effective === 0
      ? [t("emails.ops.capacity.readiness.flagNoCapacity")]
      : []),
    ...(input.florists.some((florist) => florist.overrideSet)
      ? []
      : [t("emails.ops.capacity.readiness.flagNoOverride")]),
  ];
  const floristRows: Row[] =
    input.florists.length === 0
      ? [
          {
            label: t("emails.ops.capacity.readiness.florists"),
            text: t("emails.ops.capacity.readiness.noFlorists"),
          },
        ]
      : input.florists.map((florist) => ({
          label: florist.code,
          text: t(
            florist.overrideSet
              ? "emails.ops.capacity.readiness.floristSet"
              : "emails.ops.capacity.readiness.floristDefault",
            { capacity: String(florist.capacity) },
          ),
        }));
  return founderEmail(copy, {
    subject: t("emails.ops.capacity.readiness.subject", values),
    preheader: t("emails.ops.capacity.readiness.preheader", values),
    title: t("emails.ops.capacity.readiness.heading", values),
    lead: t(
      flags.length === 0
        ? "emails.ops.capacity.readiness.leadReady"
        : "emails.ops.capacity.readiness.leadAct",
    ),
    flags,
    rows: [
      { label: t("emails.ops.capacity.country"), text: values.country },
      { label: t("emails.ops.capacity.date"), text: values.date },
      {
        label: t("emails.ops.capacity.readiness.cap"),
        text:
          input.orderCap === null
            ? t("emails.ops.capacity.readiness.noCap")
            : String(input.orderCap),
      },
      { label: t("emails.ops.capacity.held"), text: values.held },
      { label: t("emails.ops.capacity.effective"), text: values.effective },
      ...floristRows,
    ],
    link: new URL(copy.countryHref(input.iso2), siteOrigin).toString(),
  });
}

/** `{iso2}:{date}:{n}`, the job key of A2 (n the threshold) and A3 (n the lead in days). */
export function parseCapacityJobId(jobId: string): {
  readonly iso2: string;
  readonly date: string;
  readonly n: number;
} {
  const [iso2, date, n] = jobId.split(":");
  return {
    iso2: Iso2.parse(iso2),
    date: Day.parse(date),
    n: z.coerce.number().int().positive().parse(n),
  };
}

function jobIdOf(input: NotificationRenderInput, code: string): string {
  if (input.jobId === undefined || input.jobId === null) {
    throw new Error(`EMAIL_FACTS_MISSING: ${code} has no destination date`);
  }
  return input.jobId;
}

/** The registered renderer of A2: the date's `live` capacity at send time. */
export async function renderCapacityThresholdNotification(
  input: NotificationRenderInput,
  copy: CapacityCopy,
  siteOrigin: string,
): Promise<RenderedNotification> {
  const key = parseCapacityJobId(jobIdOf(input, "A2"));
  const [day] = await dayCapacityIn(input.executor, {
    countryIso: key.iso2,
    from: key.date,
    to: key.date,
    mode: "live",
  });
  if (day === undefined) {
    throw new Error(
      "EMAIL_FACTS_MISSING: A2's destination date has no capacity",
    );
  }
  return renderCapacityThreshold(
    {
      iso2: key.iso2,
      date: key.date,
      threshold: key.n === 100 ? 100 : 80,
      held: day.held,
      effective: day.effective,
    },
    copy,
    siteOrigin,
  );
}

/** The registered renderer of A3. */
export async function renderPeakReadinessNotification(
  input: NotificationRenderInput,
  copy: CapacityCopy,
  siteOrigin: string,
): Promise<RenderedNotification> {
  const key = parseCapacityJobId(jobIdOf(input, "A3"));
  if (!PEAK_READINESS_LEAD_DAYS.some((lead) => lead === key.n)) {
    throw new Error("EMAIL_FACTS_MISSING: A3's lead is not a digest day");
  }
  return renderPeakReadiness(
    await peakReadinessFactsIn(input.executor, key.iso2, key.date),
    key.n,
    copy,
    siteOrigin,
  );
}

/** Registers A2 and A3 with the pipeline, once. */
export function registerCapacityEmailTemplates(
  copy: CapacityCopy,
  siteOrigin: () => string = () =>
    process.env["NEXT_PUBLIC_SITE_URL"] ?? "http://localhost:3000",
): void {
  if (notificationTemplate("capacity-threshold") === undefined) {
    registerNotificationTemplate("capacity-threshold", (input) =>
      renderCapacityThresholdNotification(input, copy, siteOrigin()),
    );
  }
  if (notificationTemplate("peak-readiness") === undefined) {
    registerNotificationTemplate("peak-readiness", (input) =>
      renderPeakReadinessNotification(input, copy, siteOrigin()),
    );
  }
}
