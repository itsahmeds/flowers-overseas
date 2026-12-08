"use client";

/**
 * One "Your days" editor (spec 024 §5.3, AC-29, AC-30; TASK-498; artboards `florist-days-*`, the
 * `.dy-edit` block): a date's number with the stepper, "Use my usual number", "Make it a day off"
 * or "Open this day again"; or the usual number itself. Each button is a submit of one server
 * action form, so it works with JavaScript off; with it on, the answer is kept beside the form
 * (`useActionState`): "Saved." as a polite status, a refusal tied to the field by
 * `aria-describedby`.
 *
 * The number is a real `<input type="number">` with `min` (what the florist already has) and
 * `max` (500); the two round buttons only nudge it. The form does not block a post on the
 * browser's own check: the server parses every field and answers in the florist's words. Every word arrives in `labels`; the refusal
 * text comes back from the server already in the florist's language.
 *
 * The admin Capacity tab (spec 024 §5.3 last row) uses the same form with admin words: the audit
 * note under the buttons, the day-off question (`confirmDayOff`) on a day with orders, and the
 * orders to reroute after such a day off. `min` travels as a hidden field so a refusal can name
 * the floor; the commands still read it themselves.
 */
import {
  type ReactElement,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";

import type { DayActionState } from "../../capacity/days-form.ts";

const IDLE: DayActionState = { status: "idle", message: "" };

export interface DayEditLabels {
  readonly label: string;
  readonly have?: string;
  readonly hint: string;
  readonly save: string;
  readonly saving: string;
  readonly useUsual?: string;
  readonly dayOff?: string;
  readonly reopen?: string;
  readonly fewer: string;
  readonly more: string;
  /** Under the buttons: where a saved change is recorded (the admin tab's audit note). */
  readonly audit?: string;
  /** Above "Open this day again": who made the day a day off. */
  readonly dayOffNote?: string;
  /** Each order an admin's day off leaves with the florist: the link's word. */
  readonly rerouteOpen?: string;
}

/**
 * The admin tab's question before a day with orders becomes a day off (spec 024 §5.2: an admin
 * may go on with a reason). A native modal `<dialog>` inside the form: the browser traps focus
 * and Escape keeps the day; its confirm button is the form's `off` submit, with the reason.
 */
export interface DayOffConfirm {
  readonly title: string;
  readonly body: string;
  readonly reason: string;
  readonly keep: string;
  readonly confirm: string;
}

export interface DayEditFormProps {
  readonly action: (
    state: DayActionState,
    formData: FormData,
  ) => Promise<DayActionState>;
  /** `null` for the usual number's form. */
  readonly date: string | null;
  /** The form's element ids start with this. */
  readonly idBase: string;
  readonly value: number;
  readonly min: number;
  /** A day off shows only "Open this day again". */
  readonly dayOff?: boolean;
  readonly labels: DayEditLabels;
  /** When set, "Make it a day off" asks first (an admin, on a day with orders). */
  readonly confirmDayOff?: DayOffConfirm;
}

const MAX = 500;
/** `REASON_MAX` of `days-form.ts`, which the server checks; not imported, so zod stays server side. */
const REASON_MAX_LENGTH = 500;

/**
 * The sheet's small pill and quiet link (`.btn.sm`, `.btn.quiet`), drawn here: a client island
 * may not pull the `@/modules/ui` barrel, whose server modules would enter the browser bundle.
 */
const PRIMARY =
  "bg-accent text-accent-ink text-ui inline-flex min-h-(--target-min) cursor-pointer items-center justify-center rounded-full border-0 px-[20px] font-bold whitespace-nowrap aria-busy:bg-accent-strong max-md:w-full";
const QUIET =
  "text-link text-ui inline-flex min-h-(--target-min) cursor-pointer items-center border-0 bg-transparent p-0 underline decoration-[1.5px] underline-offset-[5px]";

const ROUND =
  "bg-card text-ink inline-grid size-(--target-min) cursor-pointer place-items-center rounded-full border-0 text-[22px] leading-none shadow-[inset_0_0_0_1.5px_var(--color-field-edge)]";

export function DayEditForm({
  action,
  date,
  idBase,
  value,
  min,
  dayOff = false,
  labels,
  confirmDayOff,
}: DayEditFormProps): ReactElement {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (state.status === "reasonRequired" && !element.open) element.showModal();
    if (state.status === "saved" && element.open) element.close();
  }, [state]);
  const [count, setCount] = useState(String(value));
  const fieldId = `${idBase}-n`;
  const hintId = `${idBase}-hint`;
  const errorId = `${idBase}-error`;
  const refused = state.status === "refused" || state.status === "invalid";
  const nudge = (step: number) => {
    const current = Number.parseInt(count, 10);
    const base = Number.isNaN(current) ? value : current;
    setCount(String(Math.min(MAX, Math.max(min, base + step))));
  };
  const reasonId = `${idBase}-reason`;
  const reasonErrorId = `${idBase}-reason-error`;
  const answer =
    state.status === "saved" && state.reroute !== undefined ? (
      <div
        role="status"
        className="bg-butter grid gap-[8px] rounded-[10px] px-[14px] py-[10px] text-[14px] shadow-[inset_0_0_0_1px_var(--color-warning)]"
      >
        <p className="m-0">{state.message}</p>
        <ul className="m-0 grid list-none gap-[4px] p-0">
          {state.reroute.map((order) => (
            <li key={order.reference} className="flex flex-wrap gap-x-[12px]">
              <code>{order.reference}</code>
              <a className="text-link underline" href={order.href}>
                {labels.rerouteOpen}
              </a>
            </li>
          ))}
        </ul>
      </div>
    ) : state.status === "saved" ? (
      <p
        role="status"
        className="bg-ink text-paper text-ui before:bg-leaf-wash inline-flex items-center gap-[10px] justify-self-start rounded-(--radius-field) px-[16px] py-[10px] shadow-(--shadow-md) before:size-[8px] before:rounded-full before:content-['']"
      >
        {state.message}
      </p>
    ) : state.status === "error" ? (
      <p role="alert" className="text-danger m-0 text-sm font-bold">
        {state.message}
      </p>
    ) : null;

  return (
    <form action={formAction} noValidate className="grid gap-[14px]">
      {date === null ? null : <input type="hidden" name="date" value={date} />}
      <input type="hidden" name="min" value={min} />
      {dayOff ? null : (
        <div className="grid gap-[6px]">
          <label htmlFor={fieldId} className="text-ui font-bold">
            {labels.label}
          </label>
          <p id={hintId} className="text-ink-2 m-0 text-sm">
            {labels.have === undefined
              ? labels.hint
              : `${labels.have} · ${labels.hint}`}
          </p>
          <div className="flex items-center gap-[8px]">
            <button
              type="button"
              className={ROUND}
              aria-label={labels.fewer}
              aria-controls={fieldId}
              onClick={() => nudge(-1)}
            >
              <span aria-hidden="true">−</span>
            </button>
            <input
              id={fieldId}
              name="capacity"
              type="number"
              inputMode="numeric"
              min={min}
              max={MAX}
              step={1}
              required
              value={count}
              onChange={(event) => setCount(event.target.value)}
              aria-describedby={refused ? `${errorId} ${hintId}` : hintId}
              {...(refused ? { "aria-invalid": true } : {})}
              className="bg-card min-h-(--target-min) w-[96px] rounded-(--radius-field) border-[1.5px] border-(--color-field-edge) text-center text-[18px] font-bold tabular-nums"
            />
            <button
              type="button"
              className={ROUND}
              aria-label={labels.more}
              aria-controls={fieldId}
              onClick={() => nudge(1)}
            >
              <span aria-hidden="true">+</span>
            </button>
          </div>
          {refused ? (
            <p id={errorId} className="text-danger m-0 text-sm font-bold">
              {state.message}
            </p>
          ) : null}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-[16px] gap-y-[8px]">
        {dayOff && labels.dayOffNote !== undefined ? (
          <p className="text-ink-2 m-0 basis-full text-sm">
            {labels.dayOffNote}
          </p>
        ) : null}
        {dayOff ? (
          <button
            type="submit"
            name="intent"
            value="on"
            aria-busy={pending}
            className={PRIMARY}
          >
            {labels.reopen}
          </button>
        ) : (
          <button
            type="submit"
            name="intent"
            value={date === null ? "default" : "set"}
            aria-busy={pending}
            className={PRIMARY}
          >
            {pending ? labels.saving : labels.save}
          </button>
        )}
        {date !== null && !dayOff && labels.useUsual !== undefined ? (
          <button type="submit" name="intent" value="usual" className={QUIET}>
            {labels.useUsual}
          </button>
        ) : null}
        {date !== null && !dayOff && labels.dayOff !== undefined ? (
          <button
            type="submit"
            name="intent"
            value="off"
            className={QUIET}
            {...(confirmDayOff === undefined
              ? {}
              : {
                  "aria-haspopup": "dialog" as const,
                  onClick: (event) => {
                    event.preventDefault();
                    dialog.current?.showModal();
                  },
                })}
          >
            {labels.dayOff}
          </button>
        ) : null}
      </div>
      {confirmDayOff === undefined || date === null || dayOff ? null : (
        <dialog
          ref={dialog}
          aria-labelledby={`${idBase}-dialog-title`}
          className="bg-card text-ink m-auto w-[min(540px,calc(100%-32px))] rounded-[14px] border-0 p-0 shadow-[var(--shadow-md)] backdrop:bg-[var(--color-scrim)]"
        >
          <div className="grid gap-[14px] px-[24px] py-[22px]">
            <h2
              id={`${idBase}-dialog-title`}
              className="m-0 text-[22px] leading-[1.2] font-bold"
            >
              {confirmDayOff.title}
            </h2>
            <p className="m-0 text-[14px]">{confirmDayOff.body}</p>
            <div className="grid gap-[6px]">
              <label htmlFor={reasonId} className="text-ui font-bold">
                {confirmDayOff.reason}
              </label>
              <textarea
                id={reasonId}
                name="reason"
                rows={3}
                maxLength={REASON_MAX_LENGTH}
                {...(state.status === "reasonRequired"
                  ? {
                      "aria-invalid": true,
                      "aria-describedby": reasonErrorId,
                    }
                  : {})}
                className="bg-card rounded-(--radius-field) border-[1.5px] border-(--color-field-edge) p-[8px]"
              />
              {state.status === "reasonRequired" ? (
                <p
                  id={reasonErrorId}
                  className="text-danger m-0 text-sm font-bold"
                >
                  {state.message}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap justify-end gap-[12px]">
              <button
                type="button"
                className={QUIET}
                onClick={() => dialog.current?.close()}
              >
                {confirmDayOff.keep}
              </button>
              <button
                type="submit"
                name="intent"
                value="off"
                aria-busy={pending}
                className={PRIMARY}
              >
                {confirmDayOff.confirm}
              </button>
            </div>
          </div>
        </dialog>
      )}
      {labels.audit === undefined ? null : (
        <p className="text-ink-3 m-0 text-sm">{labels.audit}</p>
      )}
      {answer}
    </form>
  );
}
