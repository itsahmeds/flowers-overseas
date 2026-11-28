/**
 * The header panels' hover and dismissal (spec 004 §14 A-founder-2026-10-24a item 5 "Hover needs a
 * few bytes of script", AC-101; WCAG 2.2 SC 1.4.13; TASK-384).
 *
 * Called by the header's motion module after the LCP paint (`../motion/MotionIsland.tsx`, the
 * deferred set's `motions` entry), so it adds no island and no request. Without it every panel is
 * a native `<details>` that the summary opens and closes. Every listener is on the document, so a
 * client navigation that redraws the header keeps it working. No `"use client"`: plain functions.
 *
 *  - **Hover intent, a mouse only:** resting `HOVER_OPEN_MS` on a menu item opens its panel and
 *    closes the others; the pointer inside the summary or the panel keeps it open; leaving closes
 *    it `HOVER_CLOSE_MS` later. A click on the summary of a panel the hover opened keeps it open
 *    (the click would otherwise toggle it shut under the pointer). Touch and pen never hover-open.
 *  - **Dismissal, for every panel of the group** (the six items and the "Sending to" selector):
 *    `Esc` closes it and puts focus back on its summary (the phone Menu's own `Esc` handles a panel
 *    inside it); focus moving to an element outside it, or a click outside it, closes it.
 *
 * Nothing animates, so reduced motion has nothing to remove.
 */

/** The `fo-mega` group (`MEGA_MENU_GROUP`), written here so the client chunk carries no config. */
export const OPEN_PANEL = 'details[name="fo-mega"][open]';
/** The six menu items: the only panels hover opens (the selector is a form, opened on purpose). */
const MENU_ITEM = "details[data-fo-mega]";
/** Marks a panel the hover opened, until a click on its summary keeps it. */
const HOVER_OPENED = "data-fo-hover-open";

/** Hover intent before a panel opens (AC-101 opens within 200 ms). */
export const HOVER_OPEN_MS = 150;
/** Grace after the pointer leaves before the panel closes (AC-101 closes within 500 ms). */
export const HOVER_CLOSE_MS = 300;

export function armMegaMenu(d: Document): void {
  let hovered: Element | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const openPanels = (): HTMLDetailsElement[] => [
    ...d.querySelectorAll<HTMLDetailsElement>(OPEN_PANEL),
  ];

  d.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") return;
    const item = (event.target as Element).closest?.(MENU_ITEM) ?? null;
    if (item === hovered) return;
    clearTimeout(timer);
    const left = hovered;
    hovered = item;
    timer = setTimeout(
      () => {
        if (item) {
          for (const panel of openPanels()) panel.open = panel === item;
          (item as HTMLDetailsElement).open = true;
          item.setAttribute(HOVER_OPENED, "");
        } else if (left) {
          (left as HTMLDetailsElement).open = false;
        }
      },
      item ? HOVER_OPEN_MS : HOVER_CLOSE_MS,
    );
  });

  d.addEventListener("click", (event) => {
    const target = event.target as Element;
    const panel = target.closest?.(`${MENU_ITEM}>summary`)?.parentElement as
      HTMLDetailsElement | null | undefined;
    if (panel?.open && panel.hasAttribute(HOVER_OPENED)) {
      event.preventDefault();
      panel.removeAttribute(HOVER_OPENED);
    }
    for (const open of openPanels()) {
      if (!open.contains(target)) open.open = false;
    }
  });

  d.addEventListener("focusout", (event) => {
    const panel = (event.target as Element).closest?.(OPEN_PANEL);
    const next = event.relatedTarget as Node | null;
    if (panel && next && !panel.contains(next)) {
      (panel as HTMLDetailsElement).open = false;
    }
  });

  d.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    for (const panel of openPanels()) {
      if (panel.closest("[data-fo-menu]")) continue;
      panel.open = false;
      panel.querySelector("summary")?.focus();
    }
  });
}
