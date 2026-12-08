/**
 * @purpose GET /admin/subscriptions/[id]: one plan, its schedule, payment, history and actions
 * @spec 049
 *
 * `subscriptions.manage` (admin). Opening the page writes one `audit_log` row
 * `subscription.viewed` (spec 049 §2 "Admin", AC-24). The schedule lists each delivery's date,
 * original date, state, linked order (to spec 012's order page), amount and refund; the payment
 * its captured and refunded amounts; the history every `subscription_event` with its actor. The
 * actions: move a scheduled delivery (`?delivery=` picks which; the first scheduled by default),
 * cancel one delivery (`?confirm=delivery&delivery=`, a confirm naming its refund) and cancel the
 * plan (`?confirm=plan`, a confirm naming what stops, the refund and what still arrives). No
 * buyer or recipient contact data is read. Artboard `admin-subscriptions-desktop.dc.html`.
 */
import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { z } from "zod";

import { PLAN_LEAD_DAYS } from "@/config/plans";
import { SearchParamsSchema } from "@/lib/boundary";
import {
  adminRequestId,
  adminT,
  logAdminRead,
  requireAdminPage,
} from "@/modules/admin";
import { formatDate, formatList, formatMoney } from "@/modules/i18n";
import {
  type AdminPlanDelivery,
  type AdminSubscriptionDetail,
  type CancelReview,
  adminPlanDetail,
} from "@/modules/subscriptions";
import {
  AdminButton,
  AdminRefusal,
  AdminToast,
} from "@/modules/ui/admin/AdminControls";
import {
  AdminCell,
  AdminChip,
  AdminRow,
  AdminTable,
  AdminTableLink,
  adminControlClass,
} from "@/modules/ui/admin/AdminData";
import {
  AdminBackLink,
  AdminCard,
  AdminKeyValues,
  AdminRecordColumns,
  AdminRecordHead,
} from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../frame";
import {
  cancelPlanAction,
  cancelPlanDeliveryAction,
  movePlanDeliveryAction,
} from "../actions";
import { PLANS_BASE, PlanStatusChip, deliveryState, planDay } from "../view";

const RESULTS = [
  "moved",
  "deliveryCancelled",
  "planCancelled",
  "same_date",
  "outside_neighbours",
  "within_lead",
  "not_standard",
  "not_scheduled",
  "plan_not_active",
  "not_cancellable",
  "not_found",
  "noRefunds",
  "other",
] as const;
const DONE: ReadonlySet<string> = new Set([
  "moved",
  "deliveryCancelled",
  "planCancelled",
]);

const QuerySchema = z.object({
  result: z.enum(RESULTS).optional().catch(undefined),
  confirm: z.enum(["plan", "delivery"]).optional().catch(undefined),
  delivery: z.uuid().optional().catch(undefined),
});

type Detail = AdminSubscriptionDetail;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function moneyOf(plan: Detail, amountMinor: number): string {
  return formatMoney({ amountMinor, currency: plan.currency }, "en");
}

/** A delivery that may still be cancelled from here: not cancelled, not delivered. */
function cancellable(delivery: AdminPlanDelivery): boolean {
  if (delivery.status === "cancelled") return false;
  return (
    delivery.order === null ||
    !["delivered", "closed", "cancelled"].includes(delivery.order.projection)
  );
}

function PlanIdField({ plan }: { readonly plan: Detail }): ReactElement {
  return <input type="hidden" name="plan" value={plan.id} />;
}

function Schedule({ plan }: { readonly plan: Detail }): ReactElement {
  const columns = [
    { key: "seq", label: adminT("admin.plan.schedule.seq") },
    { key: "date", label: adminT("admin.plan.schedule.date") },
    { key: "original", label: adminT("admin.plan.schedule.original") },
    { key: "state", label: adminT("admin.plan.schedule.state") },
    { key: "order", label: adminT("admin.plan.schedule.order") },
    { key: "amount", label: adminT("admin.plan.schedule.amount") },
    { key: "refund", label: adminT("admin.plan.schedule.refund") },
  ];
  return (
    <AdminTable
      columns={columns}
      caption={adminT("admin.plan.schedule.heading")}
    >
      {plan.schedule.map((delivery) => (
        <AdminRow key={delivery.id}>
          <AdminCell nowrap>{delivery.seq}</AdminCell>
          <AdminCell nowrap>{planDay(delivery.date)}</AdminCell>
          <AdminCell nowrap>{planDay(delivery.originalDate)}</AdminCell>
          <AdminCell nowrap>{deliveryState(delivery)}</AdminCell>
          <AdminCell nowrap>
            {delivery.order === null ? (
              adminT("admin.plan.none")
            ) : (
              <AdminTableLink href={`/admin/orders/${delivery.order.id}`}>
                {delivery.order.reference}
              </AdminTableLink>
            )}
          </AdminCell>
          <AdminCell nowrap>{moneyOf(plan, delivery.amountMinor)}</AdminCell>
          <AdminCell nowrap>
            {delivery.refund === null
              ? adminT("admin.plan.none")
              : moneyOf(plan, delivery.refund.amountMinor)}
          </AdminCell>
        </AdminRow>
      ))}
    </AdminTable>
  );
}

function History({
  plan,
  zone,
}: {
  readonly plan: Detail;
  readonly zone: string;
}): ReactElement {
  if (plan.events.length === 0) {
    return (
      <p className="text-ink-3 text-[14px]">
        {adminT("admin.plan.history.empty")}
      </p>
    );
  }
  return (
    <ol className="grid gap-[6px] text-[14px]">
      {plan.events.map((event) => (
        <li key={event.seq} className="flex flex-wrap gap-x-[8px]">
          <span className="text-ink-3 tabular-nums">
            {formatDate(event.at, "en", "dayMonthTime", zone)}
          </span>
          <code className="font-bold">{event.type}</code>
          {event.deliverySeq === null ? null : (
            <span>
              {adminT("admin.plan.history.delivery", {
                seq: event.deliverySeq,
              })}
            </span>
          )}
          {event.fromDate === null || event.toDate === null ? null : (
            <span>
              {adminT("admin.plan.history.moved", {
                from: planDay(event.fromDate),
                to: planDay(event.toDate),
              })}
            </span>
          )}
          <code className="text-ink-3">{event.actor}</code>
        </li>
      ))}
    </ol>
  );
}

/** The bounds sentence of the move form, from the delivery's neighbours. */
function moveHint(plan: Detail, delivery: AdminPlanDelivery): string {
  const live = plan.schedule.filter((row) => row.status !== "cancelled");
  const after = live.filter((row) => row.seq < delivery.seq).at(-1);
  const before = live.find((row) => row.seq > delivery.seq);
  const window =
    after !== undefined && before !== undefined
      ? adminT("admin.plan.move.between", {
          after: planDay(after.date),
          before: planDay(before.date),
        })
      : after !== undefined
        ? adminT("admin.plan.move.after", { date: planDay(after.date) })
        : before !== undefined
          ? adminT("admin.plan.move.before", { date: planDay(before.date) })
          : "";
  return `${window} ${adminT("admin.plan.move.lead", { days: PLAN_LEAD_DAYS })}`.trim();
}

function MoveForm({
  plan,
  delivery,
}: {
  readonly plan: Detail;
  readonly delivery: AdminPlanDelivery;
}): ReactElement {
  const id = `plan-move-${delivery.seq}`;
  return (
    <form action={movePlanDeliveryAction} className="grid gap-[8px]">
      <PlanIdField plan={plan} />
      <input type="hidden" name="delivery" value={delivery.id} />
      <label htmlFor={id} className="text-ink-3 text-[13px] font-bold">
        {adminT("admin.plan.move.label", { k: delivery.seq })}
      </label>
      <input
        id={id}
        name="date"
        type="date"
        required
        defaultValue={delivery.date}
        aria-describedby={`${id}-hint`}
        className={adminControlClass(false)}
      />
      <p id={`${id}-hint`} className="text-ink-3 text-[13px]">
        {moveHint(plan, delivery)}
      </p>
      <div>
        <AdminButton>{adminT("admin.plan.move.button")}</AdminButton>
      </div>
    </form>
  );
}

function CancelDeliveryConfirm({
  plan,
  delivery,
}: {
  readonly plan: Detail;
  readonly delivery: AdminPlanDelivery;
}): ReactElement {
  const amount = moneyOf(plan, delivery.amountMinor);
  return (
    <form action={cancelPlanDeliveryAction} className="grid gap-[8px]">
      <PlanIdField plan={plan} />
      <input type="hidden" name="delivery" value={delivery.id} />
      <p className="text-[14px]">
        {adminT("admin.plan.cancelDelivery.confirm", {
          k: delivery.seq,
          amount,
        })}
      </p>
      <div className="flex flex-wrap gap-[8px]">
        <AdminButton tone="danger">
          {adminT("admin.plan.cancelDelivery.button", {
            k: delivery.seq,
            amount,
          })}
        </AdminButton>
        <a
          href={`${PLANS_BASE}/${plan.id}`}
          className="text-link self-center text-[14px] font-bold"
        >
          {adminT("admin.plan.cancelPlan.keep")}
        </a>
      </div>
    </form>
  );
}

function CancelPlanConfirm({
  plan,
  review,
}: {
  readonly plan: Detail;
  readonly review: CancelReview;
}): ReactElement {
  const amount = moneyOf(plan, review.amountMinor);
  const seqs = (values: readonly number[]) =>
    formatList(values.map(String), "en");
  return (
    <form action={cancelPlanAction} className="grid gap-[8px]">
      <PlanIdField plan={plan} />
      <p className="text-[14px]">
        {review.deliveries.length === 0
          ? adminT("admin.plan.cancelPlan.nothing")
          : adminT("admin.plan.cancelPlan.confirm", {
              list: seqs(review.deliveries.map((row) => row.seq)),
              amount,
            })}
      </p>
      {review.stillArriving.length === 0 ? null : (
        <p className="text-ink-3 text-[14px]">
          {adminT("admin.plan.cancelPlan.stillArriving", {
            list: seqs(review.stillArriving),
          })}
        </p>
      )}
      <div className="flex flex-wrap gap-[8px]">
        <AdminButton tone="danger">
          {adminT("admin.plan.cancelPlan.button", { amount })}
        </AdminButton>
        <a
          href={`${PLANS_BASE}/${plan.id}`}
          className="text-link self-center text-[14px] font-bold"
        >
          {adminT("admin.plan.cancelPlan.keep")}
        </a>
      </div>
    </form>
  );
}

function Actions({
  plan,
  query,
  review,
}: {
  readonly plan: Detail;
  readonly query: z.infer<typeof QuerySchema>;
  readonly review: CancelReview | null;
}): ReactElement {
  if (plan.status !== "active") {
    return (
      <p className="text-ink-3 text-[14px]">
        {adminT("admin.plan.actions.none")}
      </p>
    );
  }
  const scheduled = plan.schedule.filter((row) => row.status === "scheduled");
  const chosen =
    scheduled.find((row) => row.id === query.delivery) ?? scheduled[0];
  const toCancel =
    query.confirm === "delivery"
      ? plan.schedule.find(
          (row) => row.id === query.delivery && cancellable(row),
        )
      : undefined;
  const base = `${PLANS_BASE}/${plan.id}`;
  return (
    <div className="grid gap-[20px]">
      {chosen === undefined ? null : <MoveForm plan={plan} delivery={chosen} />}
      <section className="grid gap-[8px]">
        <h3 className="text-[15px] font-bold">
          {adminT("admin.plan.cancelDelivery.heading")}
        </h3>
        {toCancel === undefined ? (
          <ul className="flex flex-wrap gap-[8px] text-[14px]">
            {plan.schedule.filter(cancellable).map((row) => (
              <li key={row.id}>
                <a
                  className="text-link font-bold"
                  href={`${base}?confirm=delivery&delivery=${row.id}`}
                >
                  {adminT("admin.plan.cancelDelivery.open", { k: row.seq })}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <CancelDeliveryConfirm plan={plan} delivery={toCancel} />
        )}
      </section>
      <section className="grid gap-[8px]">
        <h3 className="text-[15px] font-bold">
          {adminT("admin.plan.cancelPlan.heading")}
        </h3>
        {review === null ? (
          <a
            className="text-link text-[14px] font-bold"
            href={`${base}?confirm=plan`}
          >
            {adminT("admin.plan.cancelPlan.open")}
          </a>
        ) : (
          <CancelPlanConfirm plan={plan} review={review} />
        )}
      </section>
    </div>
  );
}

export default async function AdminSubscriptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("subscriptions.manage");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const raw = SearchParamsSchema.parse(await searchParams);
  const query = QuerySchema.parse({
    result: first(raw["result"]),
    confirm: first(raw["confirm"]),
    delivery: first(raw["delivery"]),
  });
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const found = await adminPlanDetail(actor, id, query.confirm === "plan");
  if (found === null) notFound();
  await logAdminRead(actor, "subscription", found.detail.id);
  const plan = found.detail;
  const zone = session.timeZone;
  const refunded = plan.payment?.refundedMinor ?? 0;
  return (
    <AdminFrame session={session} current="subscriptions">
      <div className="grid gap-[16px] md:gap-[20px]">
        <AdminBackLink href={PLANS_BASE}>
          {adminT("admin.plan.back")}
        </AdminBackLink>
        <AdminRecordHead
          display
          title={plan.reference}
          sub={
            <>
              <PlanStatusChip status={plan.status} />
              {plan.mode === "test" ? (
                <AdminChip tone="plain">{adminT("admin.plan.test")}</AdminChip>
              ) : null}
              <span>
                {adminT("admin.plan.summary", {
                  sku: plan.sku,
                  tier: plan.tierKey,
                  n: plan.deliveries,
                  city: plan.city ?? plan.countryIso,
                })}
              </span>
            </>
          }
        />
        {query.result === undefined ? null : DONE.has(query.result) ? (
          <AdminToast>
            {adminT("admin.plan.result", { result: query.result })}
          </AdminToast>
        ) : (
          <AdminRefusal>
            {adminT("admin.plan.result", { result: query.result })}
          </AdminRefusal>
        )}
        <p className="text-ink-3 text-[13px]">{adminT("admin.plan.viewed")}</p>
        <AdminRecordColumns
          main={
            <>
              <AdminCard title={adminT("admin.plan.payment.heading")}>
                <AdminKeyValues
                  items={
                    plan.payment === null || plan.payment.capturedAt === null
                      ? [
                          {
                            key: "none",
                            label: adminT("admin.plan.payment.heading"),
                            value: adminT("admin.plan.payment.none"),
                          },
                        ]
                      : [
                          {
                            key: "captured",
                            label: adminT("admin.plan.column.total"),
                            value: adminT("admin.plan.payment.captured", {
                              amount: moneyOf(plan, plan.payment.capturedMinor),
                              date: formatDate(
                                plan.payment.capturedAt,
                                "en",
                                "dayMonthTime",
                                zone,
                              ),
                            }),
                          },
                          {
                            key: "refunded",
                            label: adminT("admin.plan.schedule.refund"),
                            value: adminT("admin.plan.payment.refunded", {
                              amount: moneyOf(plan, refunded),
                            }),
                          },
                        ]
                  }
                />
              </AdminCard>
              <AdminCard title={adminT("admin.plan.schedule.heading")}>
                <Schedule plan={plan} />
              </AdminCard>
              <AdminCard title={adminT("admin.plan.history.heading")}>
                <History plan={plan} zone={zone} />
              </AdminCard>
            </>
          }
          aside={
            <AdminCard title={adminT("admin.plan.actions.heading")}>
              <Actions plan={plan} query={query} review={found.review} />
            </AdminCard>
          }
        />
      </div>
    </AdminFrame>
  );
}
