"use client";

/**
 * `MotionIsland` — the one client module the approved motions need (spec 004 §14 A24 clause 9 (d),
 * AC-44, AC-25; TASK-194; `docs/design/system/motion.dc.html`).
 *
 * It renders nothing (`null`, so the header that mounts it keeps its server box, AC-7), adds no
 * dependency and only toggles attributes; every motion itself is CSS in `src/app/globals.css`, and
 * every rule that moves or hides something sits inside `prefers-reduced-motion: no-preference`, so
 * the media query, not this file, is the reduced-motion gate. It is written for bytes, because it
 * ships on every locale document inside AC-25's 131 072 B (the cost per motion is in
 * `docs/tasks/TASK-194.md`):
 *
 *  - **Motion 1, the route-loading bloom.** A plain click on a link to another page of this site
 *    (same origin, no new tab, no download, no modifier, not a jump inside this page) arms a
 *    150 ms timer; if the next document has not replaced this one by then, `<html data-fo-nav>`
 *    plays the header logo's bloom and the 2 px bar. The server's HTML never carries it, so no
 *    first load, reload, JavaScript-off load or `?page=2` response paints a loader (A24 (f)).
 *  - **Motion 3, the pending button** (every primary action, TASK-283). On a form's submit, its
 *    `data-fo-pending` button takes `aria-busy="true"` and `disabled` in the next task (the
 *    submission has already read the form by then); a `data-fo-pending` link the click above lets
 *    through takes `aria-busy="true"` and `aria-disabled="true"` (a link has no `disabled`), and
 *    plays instead of motion 1's header bloom, one flourish at a time. All of it comes off on
 *    `pageshow`, when the back/forward cache brings the page back.
 *  - **The chooser's history replace** (spec 004 §14 A-founder-2026-10-24a item 3, AC-79;
 *    TASK-385). A `form[data-fo-choose]` submit becomes `location.replace()` of the same GET, its
 *    submitter's `to` included, so the chooser leaves the history. The pending button is the
 *    submitter when it carries `data-fo-pending`. With the module not loaded the GET is native and
 *    Back shows the chooser again, which never forwards on its own.
 *  - **The remembered country** (spec 004 §14 A-founder-2026-10-24a item 3, AC-80, AC-81;
 *    TASK-391): `../shop/remembered-country.ts`. On a country page an existing `fo_dest` follows
 *    the URL's country; on a country-less page with `fo_dest` set, one cached document fills the
 *    cards' reserved price boxes, the chooser links and the "Sending to" line. Both act only on
 *    an existing `fo_dest`, so the module is imported only while the cookie is set (TASK-649): a
 *    first visit, and every Lighthouse run, fetches none of it.
 *  - **The header panels' hover and dismissal** (spec 004 §14 A-founder-2026-10-24a item 5, AC-101;
 *    TASK-384): `../layout/mega-hover.ts`. Hover intent opens a menu item's panel for a mouse;
 *    `Esc`, focus leaving and a click outside close any panel of the group, the selector's too.
 *  - **Motion 4, the sentence's shimmer.** 800 ms after load, once, unless the form was touched.
 *  - **The open phone Menu** (spec 004 §14 A-founder-2026-10-19c clause 3, AC-47; TASK-282). A tap
 *    on its scrim closes it; `Tab` and `Shift+Tab` keep focus inside it and its summary. On the
 *    page that holds `#send` (the home), Send flowers closes it and, at every
 *    width, Send flowers scrolls the sentence letter in below the sticky header and moves focus to
 *    its first choice instead of jumping to the anchor. With the module not loaded, the `<details>`
 *    and the `#send` link work natively (the scrim is not drawn without it, `globals.css`).
 *  - **Motion 10's close half and `Esc`** for the phone Menu (spec 004 AC-47; was `MenuEscape`,
 *    TASK-195; the close, TASK-283). A click on an open Menu's summary, or `Esc` (focus back on
 *    the summary), marks it `data-fo-closing`: the panel fades and rises out on the transition
 *    `globals.css` gives it, and the `<details>` closes when that transition ends (at once when
 *    nothing runs). `display` never transitions (AC-44), so the open state is held until then.
 *  - **The delivery countdown** (spec 004 §14 A-founder-2026-10-24a item 10, AC-110; TASK-393):
 *    `../shop/countdown.ts`. Where a country card or the product page's price block carries
 *    `data-fo-slots`, "Order within {duration} for delivery tomorrow" shows while it is true in
 *    both the country's and the visitor's zone, re-judged by one 60 s timer.
 *  - **The header's basket count** (spec 010 §14 A-founder-2026-10-22 D10, AC-71; TASK-349).
 *    `../basket/basket-count.ts` reads `fo_basket` and fills the Basket link's reserved slot and
 *    name. It rides in this chunk, which every page already loads after the paint, instead of a
 *    request of its own.
 *  - **Motion 11 and 12.** `<html data-fo-motion>` first; then only sections and not-yet-loaded
 *    images whose top is at or below the first viewport's foot take their `pending` start state,
 *    and each plays once (`in`). Nothing in the first viewport is ever hidden, and without
 *    JavaScript nothing is (A24 (g)).
 *  - **Motion 14, the photo morph** (spec 042 §5.3.1; TASK-307), behind its build-time switch
 *    (`interactions.morph`): the same plain click, on a product card's link, arms `./morph.ts`,
 *    whose `pageswap` handler names that card's photograph and nothing else.
 */
import { useEffect } from "react";

import { interactions } from "@/config/interactions";

import { fillBasketCount } from "../basket/basket-count.ts";
import { armMegaMenu } from "../layout/mega-hover.ts";
import { startCountdown } from "../shop/countdown.ts";
import { DEST_COOKIE } from "../shop/dest-cookie.ts";
import { armMorph } from "./morph.ts";

export function MotionIsland(): null {
  useEffect(() => {
    const d = document;
    // The header's basket count (spec 010 D10, AC-71), after the paint like everything here.
    fillBasketCount(d);
    // The remembered country (spec 004 item 3, AC-80, AC-81; TASK-391): the URL rule on a country
    // page, the price and link fill on a country-less one. Both act only on an existing `fo_dest`,
    // so the module is imported only while it is set (TASK-649): a cookieless load fetches none.
    if (DEST_COOKIE.test(d.cookie)) {
      void import("../shop/remembered-country.ts")
        .then(async (remembered) => remembered.rememberCountry(d))
        .catch(() => undefined);
    }
    // The header panels' hover intent, Esc and click-outside (spec 004 item 5, AC-101; TASK-384).
    armMegaMenu(d);
    // The delivery countdown (spec 004 item 10, AC-110; TASK-393): one 60 s timer, only on a page
    // whose cards or price block carry slots.
    startCountdown(d);
    const root = d.documentElement;
    const here = location;
    const fold = innerHeight;
    const busy = "aria-busy";
    const pending = "[data-fo-pending]";
    const closing = "data-fo-closing";
    const openMenu = "details[data-fo-menu][open]";
    let timer = 0;
    let touched = false;
    // Motion 14 (spec 042 §5.3.1; TASK-307): the card a plain click activated, for `pageswap`.
    const morph = interactions.morph ? armMorph(d) : undefined;

    // Motion 10's close: hold the Menu open until its panel's transition ends.
    const close = (menu: HTMLDetailsElement): void => {
      if (menu.hasAttribute(closing)) return;
      menu.setAttribute(closing, "");
      void Promise.allSettled(
        (
          menu.querySelector("[data-fo-menu-panel]")?.getAnimations?.() ?? []
        ).map((animation) => animation.finished),
      ).then(() => {
        menu.open = false;
        menu.removeAttribute(closing);
      });
    };

    d.addEventListener("click", (event) => {
      const target = event.target as Element;
      const summary = target.closest?.("details[data-fo-menu][open]>summary");
      if (summary) {
        event.preventDefault();
        close(summary.parentElement as HTMLDetailsElement);
        return;
      }
      const scrim = target.closest?.("[data-fo-menu-scrim]");
      if (scrim) {
        close(scrim.parentElement as HTMLDetailsElement);
        return;
      }
      const link = target.closest?.("a");
      // Send flowers on the home: the Menu closes, the letter comes in under the header and its
      // first choice takes focus (with its ring) rather than the page jumping to the anchor. On any
      // other page it is a link to the home's `#send`: the next document replaces this one, and the
      // open Menu holds motion 3's pending bloom on it until then.
      if (link?.hash === "#send") {
        const form =
          link.pathname === here.pathname && d.getElementById("send");
        if (form) {
          for (const menu of d.querySelectorAll<HTMLDetailsElement>(openMenu)) {
            close(menu);
          }
          event.preventDefault();
          const card = form.closest("[data-fo-hero-card]");
          const letter =
            card && getComputedStyle(card).display !== "contents" ? card : form;
          const header = d.querySelector("[data-fo-header]");
          const under =
            header && getComputedStyle(header).position === "sticky"
              ? header.getBoundingClientRect().height
              : 0;
          scrollTo({
            top: scrollY + letter.getBoundingClientRect().top - under - 16,
          });
          form.querySelector<HTMLElement>("select,input,button")?.focus({
            preventScroll: true,
            focusVisible: true,
          } as FocusOptions);
          return;
        }
      }
      if (
        !link ||
        event.button ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.defaultPrevented ||
        (link.target && link.target !== "_self") ||
        link.hasAttribute("download") ||
        link.origin !== here.origin ||
        (link.hash &&
          link.pathname === here.pathname &&
          link.search === here.search)
      ) {
        return;
      }
      morph?.(link.closest("[data-fo-product-card]") ? link : null);
      if (link.matches(pending)) {
        setTimeout(() => {
          link.setAttribute(busy, "true");
          link.setAttribute("aria-disabled", "true");
        });
        return;
      }
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        root.setAttribute("data-fo-nav", "pending");
      }, 150);
    });

    d.addEventListener("submit", (event) => {
      const form = event.target as HTMLFormElement;
      const { submitter } = event;
      const button = submitter?.matches(pending)
        ? submitter
        : form.querySelector(`button${pending}`);
      if (event.defaultPrevented) return;
      if (button) {
        setTimeout(() => {
          button.setAttribute(busy, "true");
          button.setAttribute("disabled", "");
        });
      }
      // The chooser's GET replaces the chooser in the history (spec 004 §14 A-founder-2026-10-24a
      // item 3, AC-79): Back from the page it answers returns to the page the visitor came from.
      if (form.matches("[data-fo-choose]")) {
        event.preventDefault();
        here.replace(
          `${form.action}?${new URLSearchParams(new FormData(form, submitter) as unknown as string[][]).toString()}`,
        );
      }
    });

    addEventListener("pageshow", () => {
      clearTimeout(timer);
      root.removeAttribute("data-fo-nav");
      for (const action of d.querySelectorAll(pending)) {
        action.removeAttribute(busy);
        action.removeAttribute(
          action.tagName === "A" ? "aria-disabled" : "disabled",
        );
      }
    });

    d.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        for (const menu of d.querySelectorAll<HTMLDetailsElement>(openMenu)) {
          close(menu);
          menu.querySelector("summary")?.focus();
        }
      }
      // Focus stays inside the open Menu and its summary (WCAG 2.4.3); `Esc` above always leaves.
      const menu = d.querySelector(`${openMenu}:not([${closing}])`);
      if (event.key === "Tab" && menu) {
        const stops = [
          ...menu.querySelectorAll<HTMLElement>(
            "summary,a[href],button,select,input",
          ),
        ].filter((stop) => stop.getClientRects().length);
        const active = d.activeElement;
        const edge = event.shiftKey ? stops[0] : stops.at(-1);
        if (stops.length && (!menu.contains(active) || active === edge)) {
          event.preventDefault();
          (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
        }
      }
    });

    const sentence = d.querySelector("form[data-fo-sentence]");
    if (sentence) {
      for (const type of ["pointerdown", "focusin", "keydown"]) {
        sentence.addEventListener(type, () => (touched = true));
      }
      setTimeout(() => {
        if (!touched) sentence.setAttribute("data-fo-shimmer", "");
      }, 800);
    }

    root.setAttribute("data-fo-motion", "");
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.setAttribute("data-fo-reveal", "in");
          observer.unobserve(entry.target);
        }
      }
    });
    for (const element of d.querySelectorAll(
      "[data-fo-reveal],img[data-fo-fade]",
    )) {
      if (
        element.getBoundingClientRect().top < fold ||
        (element as HTMLImageElement).complete
      ) {
        continue;
      }
      if (element.tagName === "IMG") {
        element.setAttribute("data-fo-fade", "pending");
        const show = (): void => element.setAttribute("data-fo-fade", "in");
        element.addEventListener("load", show);
        element.addEventListener("error", show);
      } else {
        element.setAttribute("data-fo-reveal", "pending");
        observer.observe(element);
      }
    }
  }, []);
  return null;
}
