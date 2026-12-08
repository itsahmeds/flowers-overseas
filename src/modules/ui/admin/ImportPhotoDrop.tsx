"use client";

/**
 * The bulk upload's photo step island (spec 012b §14.8, §14.10 "client islands only for the
 * upload progress and the photo drop"; AC-48; TASK-320).
 *
 * The form is server-rendered and works without JavaScript: one file posts to
 * `POST /admin/api/catalogue/import/[id]/photos`, which answers a plain post with a `303` back
 * to the photo step. With JavaScript, several files are chosen at once and sent one by one with
 * `Accept: application/json`; the count checked is announced in a polite live region and each
 * file is listed as added (with its SKU) or not added (with the reason). File names stay in the
 * browser: they are shown here, never put in a URL. Words arrive as props.
 */
import { type FormEvent, type ReactElement, useState } from "react";

import { adminButtonClass } from "./AdminControls";

/** The photo route's JSON answer; a body of another shape is listed as not added. */
interface PhotoAnswer {
  readonly ok?: boolean;
  readonly sku?: string;
  readonly reason?: string;
}

/**
 * Whether a parsed body is a photo answer. A plain guard rather than zod: zod may not reach a
 * client graph (spec 004 §13 Q13, `tests/unit/client-message-graph.test.ts`).
 */
export function isPhotoAnswer(value: unknown): value is PhotoAnswer {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const { ok, sku, reason } = value as Record<string, unknown>;
  return (
    (ok === undefined || typeof ok === "boolean") &&
    (sku === undefined || typeof sku === "string") &&
    (reason === undefined || typeof reason === "string")
  );
}

interface Outcome {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

export function ImportPhotoDrop({
  action,
  labels,
  reasons,
}: {
  readonly action: string;
  readonly labels: {
    readonly choose: string;
    readonly hint: string;
    readonly submit: string;
    /** "{done} / {total} files checked". */
    readonly progress: string;
    readonly added: string;
    readonly refused: string;
  };
  /** The sentence of each refusal code. */
  readonly reasons: Readonly<Record<string, string>>;
}): ReactElement {
  const [outcomes, setOutcomes] = useState<readonly Outcome[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    const input = event.currentTarget.elements.namedItem("file");
    if (!(input instanceof HTMLInputElement) || input.files === null) return;
    const files = [...input.files];
    setBusy(true);
    const done: Outcome[] = [];
    for (const file of files) {
      const body = new FormData();
      body.set("file", file);
      let outcome: Outcome = {
        name: file.name,
        ok: false,
        detail: reasons["network"] ?? "",
      };
      try {
        const response = await fetch(action, {
          method: "POST",
          body,
          headers: { Accept: "application/json" },
        });
        const answer: unknown = await response.json();
        if (!isPhotoAnswer(answer)) throw new Error("shape");
        outcome =
          answer.ok === true
            ? { name: file.name, ok: true, detail: answer.sku ?? "" }
            : {
                name: file.name,
                ok: false,
                detail: reasons[answer.reason ?? ""] ?? answer.reason ?? "",
              };
      } catch {
        // A network failure or a page that is not JSON: listed as not added.
      }
      done.push(outcome);
      setOutcomes([...done]);
      setStatus(
        labels.progress
          // Counts below a thousand: the same digits in every admin locale.
          .replace("{done}", String(done.length))
          .replace("{total}", String(files.length)),
      );
    }
    setBusy(false);
  };

  const added = outcomes.filter((item) => item.ok);
  const refused = outcomes.filter((item) => !item.ok);
  return (
    <form
      action={action}
      method="post"
      encType="multipart/form-data"
      onSubmit={(event) => {
        void submit(event);
      }}
      aria-busy={busy}
      className="grid gap-[12px]"
    >
      <label className="grid gap-[4px] text-[14px]">
        <span className="font-bold">{labels.choose}</span>
        <input
          type="file"
          name="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          required
        />
        <span className="text-ink-3 text-[13px]">{labels.hint}</span>
      </label>
      <div>
        <button
          type="submit"
          disabled={busy}
          className={adminButtonClass(busy ? "busy" : "ink")}
        >
          {labels.submit}
        </button>
      </div>
      <p role="status" aria-live="polite" className="text-ink-2 text-[14px]">
        {status}
      </p>
      {added.length > 0 ? (
        <section className="grid gap-[4px]">
          <h3 className="text-[15px] font-bold">{labels.added}</h3>
          <ul className="grid gap-[2px] text-[14px]">
            {added.map((item) => (
              <li key={`ok-${item.name}`} className="[overflow-wrap:anywhere]">
                <code>{item.name}</code> {item.detail}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {refused.length > 0 ? (
        <section className="grid gap-[4px]">
          <h3 className="text-danger text-[15px] font-bold">
            {labels.refused}
          </h3>
          <ul className="grid gap-[2px] text-[14px]">
            {refused.map((item) => (
              <li key={`no-${item.name}`} className="[overflow-wrap:anywhere]">
                <code>{item.name}</code> {item.detail}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </form>
  );
}
