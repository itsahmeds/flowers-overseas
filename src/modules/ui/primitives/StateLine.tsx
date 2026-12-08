/**
 * `StateLine` — a destination's state as one quiet line: a dot and the words (the round-2
 * `.state-q`; `wireframes/all-destinations-*.dc.html`, `home-*.dc.html`). The dot is success green
 * for a live state and ink-subtle otherwise, and is `aria-hidden`: the words carry the meaning.
 * The destinations hub's rows and caption and the home's Destinations caption share it (spec 043
 * §5.3 C; TASK-291).
 */
import type { ReactElement } from "react";

export interface StateLineProps {
  readonly text: string;
  readonly live: boolean;
  /** `span` inside a row, `p` as a block's caption. */
  readonly as?: "span" | "p";
  readonly className?: string;
  /** A test or styling hook, such as `{ "data-fo-hub-state-caption": "" }`. */
  readonly hook?: Readonly<Record<`data-${string}`, string>>;
}

export function StateLine({
  text,
  live,
  as: Tag = "span",
  className = "",
  hook,
}: StateLineProps): ReactElement {
  return (
    <Tag
      className={`text-ink-muted m-0 inline-flex items-center gap-[8px] text-sm ${className}`.trim()}
      {...(hook ?? {})}
    >
      <span
        aria-hidden="true"
        className={`size-[8px] flex-none rounded-full ${live ? "bg-success" : "bg-ink-subtle"}`}
      />
      {text}
    </Tag>
  );
}
