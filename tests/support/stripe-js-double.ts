/**
 * A double of Stripe.js for the browser suites (spec 013 §14 A-founder-2026-10-25a T-62; TASK-422):
 * served in place of `https://js.stripe.com/v3/` by `routeStripeJsDouble`, so a `test` checkout
 * runs without Stripe. Only what the express panel uses: `Stripe(key)`, `elements()`,
 * `elements.create('expressCheckout')` with `on` and `mount`, `submit`, `confirmPayment`.
 *
 * The element behaves as Stripe's does where layout is concerned: it mounts an empty frame, and
 * after `delayMs` it sizes the frame to its ready buttons (54 px each, G4; stacked with a 10 px
 * gap under 768 px, one row from there, as the boards draw) and fires `ready` with
 * `availablePaymentMethods`. No ready wallet leaves the frame empty and reports none.
 */
import type { BrowserContext, Page } from "@playwright/test";

export interface StripeDoubleConfig {
  /** Which wallets the element reports ready (`applePay`, `googlePay`, `link`). */
  readonly wallets: Readonly<Record<string, boolean>>;
  /** How long Stripe.js takes to report, in ms. */
  readonly delayMs: number;
}

const SCRIPT = `(() => {
  const config = window.__foStripeDouble || { wallets: {}, delayMs: 300 };
  window.__foStripeLoads = (window.__foStripeLoads || 0) + 1;
  window.Stripe = function () {
    return {
      elements() {
        return {
          create(type) {
            const handlers = {};
            return {
              on(name, handler) { handlers[name] = handler; },
              mount(target) {
                const host = typeof target === "string" ? document.querySelector(target) : target;
                const frame = document.createElement("div");
                frame.setAttribute("data-fo-stripe-double", type);
                frame.style.display = "grid";
                frame.style.gap = "10px";
                frame.style.height = "0px";
                host.appendChild(frame);
                setTimeout(() => {
                  const ready = Object.keys(config.wallets).filter((key) => config.wallets[key]);
                  const wide = window.matchMedia("(min-width: 768px)").matches;
                  frame.style.gridTemplateColumns = wide ? "repeat(" + Math.max(1, ready.length) + ", 1fr)" : "1fr";
                  for (const key of ready) {
                    const button = document.createElement("i");
                    button.setAttribute("data-fo-stripe-button", key);
                    button.style.display = "block";
                    button.style.height = "54px";
                    button.style.borderRadius = "27px";
                    button.style.background = "#000";
                    frame.appendChild(button);
                  }
                  frame.style.height = "auto";
                  if (handlers.ready) {
                    handlers.ready({
                      availablePaymentMethods: ready.length === 0 ? undefined : config.wallets,
                    });
                  }
                }, config.delayMs);
              },
            };
          },
          submit: () => Promise.resolve({}),
        };
      },
      confirmPayment: () => Promise.resolve({}),
    };
  };
})();`;

/** Serves the double for every Stripe.js request of `target`, with `config`. */
export async function routeStripeJsDouble(
  target: Page | BrowserContext,
  config: StripeDoubleConfig,
): Promise<void> {
  await target.addInitScript((value) => {
    (window as unknown as { __foStripeDouble: unknown }).__foStripeDouble =
      value;
  }, config);
  await target.route("https://js.stripe.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript; charset=utf-8",
      body: SCRIPT,
    }),
  );
}
