"use client";

/**
 * @purpose The blog post form island: the fields, the rule refusals beside each field, the save button (044 AC-5, AC-6)
 * @spec 044
 *
 * Artboard `admin-blog-edit-*` "Writing" (spec 044 §2.3, §5.3; TASK-323). The form posts to
 * `saveBlogPostAction` in a transition, so a refused save keeps the typed text on screen and shows
 * each refused rule beside its field with its rule id; a saved one redirects. Without JavaScript
 * it posts normally. Every word arrives in `copy`; nothing here reaches the database.
 */
import { type ReactElement, useActionState, useEffect, useRef } from "react";

import {
  AdminField,
  adminControlClass,
  adminFieldAria,
} from "@/modules/ui/admin/AdminData";
import { adminButtonClass } from "@/modules/ui/admin/AdminControls";

import { saveBlogPostAction } from "./actions";
import {
  coverDraftFields,
  restoreCoverDraft,
  stashCoverDraft,
  takeCoverDraft,
} from "./cover-draft";
import {
  BlogCoverField,
  type BlogCoverCopy,
  type BlogCoverFieldView,
} from "./cover-field";
import type { BlogFormError, BlogFormState } from "./form-types";

export interface BlogEditorValues {
  readonly postId: string | null;
  readonly expectedUpdatedAt: string | null;
  readonly slug: string;
  readonly slugLocked: boolean;
  readonly title: string;
  readonly excerpt: string;
  readonly bodyMd: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly countries: string;
  readonly occasions: string;
  readonly honestyAllow: string;
  /** The attached cover, or `null`; posted as `coverMediaId`. */
  readonly cover: BlogCoverFieldView | null;
  readonly coverAlt: string;
  /** The cover picker, which returns here with the chosen asset. */
  readonly coverAttachHref: string;
}

export interface BlogEditorCopy {
  readonly fields: Readonly<
    Record<
      | "title"
      | "slug"
      | "excerpt"
      | "bodyMd"
      | "seoTitle"
      | "seoDescription"
      | "countries"
      | "occasions"
      | "author"
      | "honestyAllow",
      { readonly label: string; readonly hint: string }
    >
  >;
  readonly cover: BlogCoverCopy;
  readonly slugLocked: string;
  readonly save: string;
  readonly saveHint: string;
  readonly refused: string;
}

export interface BlogAuthorOption {
  readonly id: string;
  readonly name: string;
}

function errorText(
  errors: readonly BlogFormError[],
  field: string,
): string | undefined {
  const own = errors.filter((error) => error.field === field);
  return own.length === 0
    ? undefined
    : own.map((error) => `${error.text} (${error.rule})`).join(" ");
}

/** The text control named `name` in `form`, if there is one. */
function controlOf(
  form: HTMLFormElement,
  name: string,
): { value: string } | undefined {
  const item = form.elements.namedItem(name);
  return item instanceof HTMLInputElement ||
    item instanceof HTMLTextAreaElement ||
    item instanceof HTMLSelectElement
    ? item
    : undefined;
}

export function BlogEditorForm({
  values,
  copy,
  authors,
}: {
  readonly values: BlogEditorValues;
  readonly copy: BlogEditorCopy;
  /** The authors a new post may be by; absent on an existing post. */
  readonly authors?: readonly BlogAuthorOption[];
}): ReactElement {
  const [state, action, pending] = useActionState<BlogFormState, FormData>(
    saveBlogPostAction,
    null,
  );
  const errors = state?.errors ?? [];
  // Back from the cover picker: the text typed before leaving (`./cover-draft.ts`, TASK-568).
  const formRef = useRef<HTMLFormElement>(null);
  const { postId, expectedUpdatedAt } = values;
  useEffect(() => {
    const form = formRef.current;
    const draft = takeCoverDraft(postId, expectedUpdatedAt);
    if (form !== null && draft !== undefined) {
      restoreCoverDraft(draft, (name) => controlOf(form, name));
    }
  }, [postId, expectedUpdatedAt]);
  const stashForPicker = (): void => {
    const form = formRef.current;
    if (form === null) return;
    stashCoverDraft(
      postId,
      expectedUpdatedAt,
      coverDraftFields(new FormData(form).entries()),
    );
  };
  const field = (
    name: keyof BlogEditorCopy["fields"],
    control: (aria: ReturnType<typeof adminFieldAria>) => ReactElement,
  ): ReactElement => {
    const error = errorText(errors, name);
    const id = `blog-${name}`;
    return (
      <AdminField
        id={id}
        label={copy.fields[name].label}
        hint={copy.fields[name].hint}
        error={error}
        full
      >
        {control(adminFieldAria(id, copy.fields[name].hint, error))}
      </AdminField>
    );
  };
  const input = (
    name: keyof BlogEditorValues & keyof BlogEditorCopy["fields"],
    extra: { readonly readOnly?: boolean } = {},
  ): ReactElement =>
    field(name, (aria) => (
      <input
        {...aria}
        id={`blog-${name}`}
        name={name}
        defaultValue={values[name]}
        readOnly={extra.readOnly}
        className={adminControlClass(aria["aria-invalid"] === true)}
      />
    ));
  const area = (
    name: keyof BlogEditorValues & keyof BlogEditorCopy["fields"],
    rows: number,
  ): ReactElement =>
    field(name, (aria) => (
      <textarea
        {...aria}
        id={`blog-${name}`}
        name={name}
        rows={rows}
        defaultValue={values[name]}
        className={`${adminControlClass(aria["aria-invalid"] === true)} min-h-[72px] py-[8px] font-mono`}
      />
    ));

  return (
    <form ref={formRef} action={action} className="grid gap-[16px]">
      {values.postId === null ? null : (
        <input type="hidden" name="postId" value={values.postId} />
      )}
      {values.expectedUpdatedAt === null ? null : (
        <input
          type="hidden"
          name="expectedUpdatedAt"
          value={values.expectedUpdatedAt}
        />
      )}
      {state === null ? null : (
        <p role="alert" className="text-danger text-[14px] font-bold">
          {copy.refused}
        </p>
      )}
      {input("title")}
      {input("slug", { readOnly: values.slugLocked })}
      {values.slugLocked ? (
        <p className="text-ink-3 text-[13px]">{copy.slugLocked}</p>
      ) : null}
      {area("excerpt", 3)}
      {area("bodyMd", 18)}
      {input("seoTitle")}
      {area("seoDescription", 2)}
      {input("countries")}
      {input("occasions")}
      {authors === undefined
        ? null
        : field("author", (aria) => (
            <select
              {...aria}
              id="blog-author"
              name="authorId"
              className={adminControlClass(aria["aria-invalid"] === true)}
            >
              {authors.map((author) => (
                <option key={author.id} value={author.id}>
                  {author.name}
                </option>
              ))}
            </select>
          ))}
      <BlogCoverField
        cover={values.cover}
        alt={values.coverAlt}
        attachHref={values.coverAttachHref}
        onPick={stashForPicker}
        copy={copy.cover}
        error={errorText(errors, "coverMediaId")}
        altError={errorText(errors, "coverAlt")}
      />
      {area("honestyAllow", 3)}
      <div className="flex flex-wrap items-center gap-[12px]">
        <button
          type="submit"
          className={adminButtonClass(pending ? "busy" : "primary")}
          aria-disabled={pending}
        >
          {copy.save}
        </button>
        <span className="text-ink-3 text-[13px]">{copy.saveHint}</span>
      </div>
    </form>
  );
}
