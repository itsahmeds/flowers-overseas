/**
 * Admin choice groups: a fieldset of checkboxes (`AdminCheckboxGroup`, `.ad-checks.ad-days`) and
 * one of radios (`AdminRadioGroup`, `.ad-radios`), each with its legend, error, the schema's own
 * message and hint in the order `.ad-f` draws them, and the danger ring on the options while the
 * group is refused (`.ad-f.bad`). Drawn on `docs/design/wireframes/admin-country-edit-*.dc.html`
 * (spec 012b AC-24; TASK-305) and kept in `docs/design/system/components.dc.html`.
 *
 * Native inputs, so the groups post with JavaScript off; checked state comes from the page
 * (`defaultChecked`). 32 px rows at 1440, 44 px below 768 px; the days lay out in two columns on
 * a phone. Presentational only: every word arrives as a prop. Logical properties only.
 */
import type { ReactElement } from "react";

import { AdminFieldNotes, adminFieldAria } from "./AdminData";

export interface AdminChoice {
  readonly value: string;
  readonly label: string;
}

interface GroupProps {
  readonly id: string;
  readonly legend: string;
  readonly name: string;
  readonly choices: readonly AdminChoice[];
  readonly hint?: string | undefined;
  readonly error?: string | undefined;
  readonly schemaMessage?: string | undefined;
}

const LEGEND =
  "text-ink-3 mb-[6px] p-0 text-[12px] font-bold tracking-[0.08em] uppercase";
const OPTION =
  "flex min-h-[44px] items-center gap-[10px] text-[14px] md:min-h-[32px]";
const BAD =
  "rounded-[8px] px-[10px] py-[6px] shadow-[inset_0_0_0_1.5px_var(--color-danger)]";
const INPUT =
  "bg-card focus-visible:outline-focus m-0 size-[18px] flex-none cursor-pointer appearance-none shadow-[inset_0_0_0_1.5px_var(--color-field-edge)] focus-visible:outline-[2.5px] focus-visible:outline-offset-[3px] focus-visible:outline-solid";
/** The ticked box: the selected fill and a check (`.ad-checks li.on::before`). */
const CHECKBOX =
  "rounded-[4px] checked:bg-selected checked:bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%2024%2024%22%20fill=%22none%22%20stroke=%22white%22%20stroke-width=%223%22%20stroke-linecap=%22round%22%20stroke-linejoin=%22round%22%3E%3Cpath%20d=%22M5%2012l5%205L19%207%22/%3E%3C/svg%3E')] checked:bg-[length:14px_14px] checked:bg-center checked:bg-no-repeat checked:shadow-none";
/** The chosen radio: a 5 px selected ring (`.ad-radios li.on::before`). */
const RADIO =
  "rounded-full checked:shadow-[inset_0_0_0_5px_var(--color-selected)]";

function Group({
  id,
  legend,
  name,
  choices,
  hint,
  error,
  schemaMessage,
  type,
  checked,
  listClass,
}: GroupProps & {
  readonly type: "checkbox" | "radio";
  readonly checked: (value: string) => boolean;
  readonly listClass: string;
}): ReactElement {
  return (
    <fieldset
      id={id}
      className="col-span-full m-0 grid min-w-0 content-start gap-[4px] border-0 p-0"
      {...adminFieldAria(id, hint, error, schemaMessage)}
    >
      <legend className={LEGEND}>{legend}</legend>
      <ul className={`${listClass} ${error === undefined ? "" : BAD}`}>
        {choices.map((choice) => (
          <li key={choice.value}>
            <label className={OPTION}>
              <input
                type={type}
                name={name}
                value={choice.value}
                defaultChecked={checked(choice.value)}
                className={`${INPUT} ${type === "checkbox" ? CHECKBOX : RADIO}`}
              />
              {choice.label}
            </label>
          </li>
        ))}
      </ul>
      <AdminFieldNotes
        id={id}
        hint={hint}
        error={error}
        schemaMessage={schemaMessage}
      />
    </fieldset>
  );
}

/** Checkboxes posting every ticked value under one name (the delivery days, `.ad-days`). */
export function AdminCheckboxGroup({
  checked,
  ...props
}: GroupProps & { readonly checked: readonly string[] }): ReactElement {
  return (
    <Group
      {...props}
      type="checkbox"
      checked={(value) => checked.includes(value)}
      listClass="grid grid-cols-2 gap-x-[12px] md:flex md:flex-wrap md:gap-x-[18px] md:gap-y-[2px]"
    />
  );
}

/** Radios posting the one chosen value (the Sunday rule, `.ad-radios`); none chosen is allowed. */
export function AdminRadioGroup({
  checked,
  ...props
}: GroupProps & { readonly checked: string | undefined }): ReactElement {
  return (
    <Group
      {...props}
      type="radio"
      checked={(value) => value === checked}
      listClass="grid gap-[2px]"
    />
  );
}
