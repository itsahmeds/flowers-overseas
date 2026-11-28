/**
 * @purpose The one-number order form of the product page (core rank) and the country page (sort weight)
 * @spec 004
 *
 * Spec 004 §14 A-founder-2026-10-24a item 12 (TASK-396). A card with the current value, one
 * labelled number field and its save button for a person with `catalogue.edit`; the value as
 * text for everyone else. The outcome of the last save arrives in the query as a code: a toast
 * for a save, the field's error for a refusal.
 */
import type { ReactElement, ReactNode } from "react";

import { AdminButton, AdminToast } from "@/modules/ui/admin/AdminControls";
import {
  AdminField,
  AdminNote,
  adminControlClass,
  adminFieldAria,
} from "@/modules/ui/admin/AdminData";
import { AdminCard } from "@/modules/ui/admin/AdminRecord";

export function OrderNumberCard({
  title,
  value,
  mayEdit,
  action,
  hidden,
  field,
  saved,
  error,
}: {
  readonly title: string;
  /** The current value, as the card's text. */
  readonly value: string;
  readonly mayEdit: boolean;
  readonly action: (formData: FormData) => Promise<void>;
  /** The form's hidden inputs: which product or country. */
  readonly hidden: ReactNode;
  readonly field: {
    readonly id: string;
    readonly name: string;
    readonly label: string;
    readonly hint: string;
    readonly defaultValue: string;
    readonly min: number;
    readonly max: number;
    readonly save: string;
  };
  /** The toast of a save, when the last save succeeded. */
  readonly saved?: string | undefined;
  /** The field error of a refused save. */
  readonly error?: string | undefined;
}): ReactElement {
  return (
    <AdminCard title={title}>
      <p className="text-[14px]">{value}</p>
      {saved === undefined ? null : <AdminToast>{saved}</AdminToast>}
      {mayEdit ? (
        <form action={action} className="grid gap-[10px]">
          {hidden}
          <AdminField
            id={field.id}
            label={field.label}
            hint={field.hint}
            error={error}
          >
            <input
              id={field.id}
              name={field.name}
              type="number"
              inputMode="numeric"
              min={field.min}
              max={field.max}
              step={1}
              defaultValue={field.defaultValue}
              className={adminControlClass(error !== undefined)}
              {...adminFieldAria(field.id, field.hint, error)}
            />
          </AdminField>
          <div className="flex justify-end">
            <AdminButton>{field.save}</AdminButton>
          </div>
        </form>
      ) : (
        <AdminNote>{field.hint}</AdminNote>
      )}
    </AdminCard>
  );
}
