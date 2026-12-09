/**
 * TASK-568 (spec 044 AC-18, the editor's cover field): choosing a cover keeps the editor's
 * unsaved text. "Attach a photo" and "Choose another photo" stash the form's typed fields in the
 * page's memory (`stashCoverDraft`); the editor, back from the picker, takes them once
 * (`takeCoverDraft`) and writes them into its fields (`restoreCoverDraft`). The server's own
 * fields (the post id, the revision it was read at, the cover the picker chose) are never stashed,
 * and a stash read at another revision is dropped rather than written over newer text.
 */
import Link from "next/link";
import { isValidElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";

import {
  coverDraftFields,
  restoreCoverDraft,
  stashCoverDraft,
  takeCoverDraft,
} from "../../src/app/admin/(signed-in)/blog/cover-draft.ts";
import { BlogCoverField } from "../../src/app/admin/(signed-in)/blog/cover-field.tsx";
import {
  blogCoverField,
  blogCoverPickerHref,
  blogEditorCopy,
} from "../../src/app/admin/(signed-in)/blog/view.tsx";

/** Every element of `node`'s tree, without rendering a component. */
function elements(node: ReactNode): { type: unknown; props: object }[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  return [node, ...elements(node.props.children)];
}

const POST = "11111111-1111-4111-8111-111111111111";
const MEDIA = "4c1e2b3a-5d6f-4a1b-8c2d-3e4f5a6b9a07";
const AT = "2026-12-09T07:00:00.000Z";

function typed(): FormData {
  const form = new FormData();
  form.set("postId", POST);
  form.set("expectedUpdatedAt", AT);
  form.set("title", "Sending flowers to Kraków");
  form.set("bodyMd", "Unsaved paragraph one.\n\nUnsaved paragraph two.");
  form.set("coverMediaId", MEDIA);
  form.set("coverAlt", "A flower market street at dusk");
  form.set("authorId", "22222222-2222-4222-8222-222222222222");
  return form;
}

describe("the editor's unsaved text across the cover picker (TASK-568)", () => {
  it("stashes the typed fields, never the post id, its revision or the cover", () => {
    expect(coverDraftFields(typed().entries())).toEqual([
      ["title", "Sending flowers to Kraków"],
      ["bodyMd", "Unsaved paragraph one.\n\nUnsaved paragraph two."],
      ["coverAlt", "A flower market street at dusk"],
      ["authorId", "22222222-2222-4222-8222-222222222222"],
    ]);
  });

  it("gives the stash back once, to the same post at the same revision", () => {
    const fields = coverDraftFields(typed().entries());
    stashCoverDraft(POST, AT, fields);
    expect(takeCoverDraft(null, null)).toBeUndefined();
    expect(takeCoverDraft(POST, AT)).toEqual(fields);
    expect(takeCoverDraft(POST, AT)).toBeUndefined();
  });

  it("keeps a new post's stash apart from a saved post's", () => {
    const fields: [string, string][] = [["title", "A new post"]];
    stashCoverDraft(null, null, fields);
    expect(takeCoverDraft(POST, null)).toBeUndefined();
    expect(takeCoverDraft(null, null)).toEqual(fields);
  });

  it("drops a stash read at an older revision instead of writing over the newer text", () => {
    stashCoverDraft(POST, AT, [["title", "Old unsaved title"]]);
    expect(takeCoverDraft(POST, "2026-12-09T08:00:00.000Z")).toBeUndefined();
    expect(takeCoverDraft(POST, AT)).toBeUndefined();
  });

  it("writes each stashed value into the field of that name, and skips a field that is gone", () => {
    const title = { value: "Saved title" };
    const body = { value: "Saved body" };
    const controls: Record<string, { value: string }> = {
      title,
      bodyMd: body,
    };
    restoreCoverDraft(
      [
        ["title", "Sending flowers to Kraków"],
        ["bodyMd", "Unsaved paragraph."],
        ["coverAlt", "A flower market street at dusk"],
      ],
      (name) => controls[name],
    );
    expect([title.value, body.value]).toEqual([
      "Sending flowers to Kraków",
      "Unsaved paragraph.",
    ]);
  });

  it("Attach a photo and Choose another photo stash on the way out, by client-side navigation", () => {
    const onPick = (): void => undefined;
    const href = blogCoverPickerHref(POST);
    const links = (cover: ReturnType<typeof blogCoverField> | null) =>
      elements(
        BlogCoverField({
          cover,
          alt: "",
          attachHref: href,
          onPick,
          copy: blogEditorCopy().cover,
          error: undefined,
          altError: undefined,
        }),
      ).filter((element) => element.type === Link);
    const empty = links(null);
    const filled = links(blogCoverField(MEDIA, undefined));
    expect([...empty, ...filled].map((link) => link.props)).toEqual([
      expect.objectContaining({ href, onClick: onPick }),
      expect.objectContaining({ href, onClick: onPick }),
    ]);
  });
});
