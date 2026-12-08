/**
 * Spec 013 AC-41, the rendered half of step 3 and the source scan (T-41; TASK-265). The
 * confirmation states' rendered scan and the held-card injection are in
 * `payment-confirmation.test.tsx`, beside the renderer's fixture harness.
 *
 *  - step 3 in `test`, ready and declined, rendered from its own components with the real
 *    catalogues in `en-gb`, `en`, `de` and `pl`: the pre-contract block (one and two deliveries),
 *    the panel's server HTML with its title and processor line, the pay button with the formatted
 *    amount, and the decline region with every `payments.error.*` message: zero `relayMatches`;
 *  - every string literal, template part and JSX text in `src/modules/ui/checkout/payment/` (what
 *    a buyer could be shown; comments are for developers): zero `relayMatches`.
 *
 * `RELAY_PATTERNS` and `relayMatches` are `src/config/honesty.ts`'s; this file keeps no list.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

import { createTranslator } from "next-intl";

import { relayMatches } from "../../src/config/honesty.ts";
import type { LocaleCode } from "../../src/config/locales.ts";
import { formatMoney, loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import { PAYMENT_ERROR_KEYS } from "../../src/modules/payments/decline.ts";
import { PayButton } from "../../src/modules/ui/checkout/payment/PayButton.tsx";
import { PaymentErrorNotice } from "../../src/modules/ui/checkout/payment/PaymentErrorNotice.tsx";
import { PaymentPanel } from "../../src/modules/ui/checkout/payment/PaymentPanel.tsx";
import { PreContractBlock } from "../../src/modules/ui/checkout/payment/PreContractBlock.tsx";

vi.mock("next-intl/server", () => ({
  getTranslations: ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace?: string;
  }) =>
    Promise.resolve(
      createTranslator({
        locale,
        messages: loadMessages(locale, MESSAGE_NAMESPACES),
        ...(namespace === undefined ? {} : { namespace }),
      } as Parameters<typeof createTranslator>[0]),
    ),
}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("../../src/app/[locale]/(checkout)/checkout/pay-actions.ts", () => ({
  payStepAction: vi.fn(),
  payDeclinedAction: vi.fn(),
}));

const { preContractRows } =
  await import("../../src/app/[locale]/(checkout)/_views/PayStep.tsx");

type Translate = (key: string, values?: Record<string, unknown>) => string;

const LOCALES: readonly LocaleCode[] = ["en-gb", "en", "de", "pl"];
const TOTAL = { amountMinor: 4590, currency: "GBP" as const };

function translator(locale: LocaleCode): Translate {
  return createTranslator({
    locale,
    messages: loadMessages(locale, MESSAGE_NAMESPACES),
  } as Parameters<typeof createTranslator>[0]) as unknown as Translate;
}

/** Visible text: inline tags vanish, block tags separate words. */
function text(html: string): string {
  return html
    .replace(/<\/?(?:b|em|strong|button|a|bdi|span)\b[^>]*>/gu, "")
    .replace(/<[^>]+>/gu, " ")
    .replace(/&#x27;/gu, "'")
    .replace(/&amp;/gu, "&")
    .replace(/&quot;/gu, '"')
    .replace(/\s+/gu, " ")
    .trim();
}

/** Step 3 in `test` mode, ready (no message) or declined (`message`), as its server HTML. */
function stepThree(locale: LocaleCode, message: string | null): string {
  const t = translator(locale);
  const items = [
    {
      name: "Amber Hour",
      details: ["18 stems"],
      date: "2026-10-16",
      city: "Kraków",
    },
    {
      name: "Vistula Red",
      details: ["24 stems"],
      date: "2026-10-17",
      city: "Warszawa",
    },
  ];
  const payLabel = t("checkout.legal.payButton", {
    amount: formatMoney(TOTAL, locale),
  });
  return renderToStaticMarkup(
    <main>
      <p>{t("payments.step.testLabel")}</p>
      <PaymentPanel
        declined={vi.fn()}
        load={vi.fn()}
        locale={locale}
        messageKeys={{
          generic: "payments.error.generic",
          unavailable: "payments.error.unavailable",
        }}
        messages={{}}
        pay={vi.fn()}
        payLabel={payLabel}
        pendingLabel={t("payments.step.submitting")}
        preparation={{
          elementOptions: {
            mode: "payment",
            amountMinor: TOTAL.amountMinor,
            currency: "gbp",
            methodTypes: ["card"],
            captureMethod: "automatic",
          },
          publishableKey: "pk_test_fixture",
          stripeLocale: "en-GB",
        }}
        processedBy={t("payments.step.processedBy")}
        seenTotal={TOTAL}
        title={t("payments.step.payTitle")}
      >
        {[items.slice(0, 1), items].map((list) => (
          <PreContractBlock
            draftLabel={t("payments.step.draftLabel")}
            key={list.length}
            links={[]}
            rows={preContractRows(t, list, TOTAL as never, locale)}
            title={t("payments.step.preContractTitle")}
          />
        ))}
      </PaymentPanel>
      <PaymentErrorNotice message={message} />
      <PayButton
        label={payLabel}
        pending={false}
        pendingLabel={t("payments.step.submitting")}
      />
    </main>,
  );
}

/** Every string literal, template part and JSX text of a source file, in order. */
function sourceTexts(name: string, source: string): string[] {
  const file = ts.createSourceFile(
    name,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      out.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

/** `state › pattern › sentence` for every relay match in `body`. */
function findings(state: string, body: string, locale: string): string[] {
  return relayMatches(body, locale).map(
    (match) => `${state} › ${match.id} › ${match.sentence}`,
  );
}

describe("relay language on step 3, rendered (spec 013 AC-41, T-41)", () => {
  it.each(LOCALES)(
    "%s: ready and every declined message → zero matches",
    (locale) => {
      const t = translator(locale);
      const ready = text(stepThree(locale, null));
      expect(ready).toContain(t("payments.step.preContractTitle"));
      const all = [
        ...findings("ready", ready, locale),
        ...PAYMENT_ERROR_KEYS.flatMap((key) => {
          const body = text(stepThree(locale, t(key)));
          expect(body).toContain(t(key));
          return findings(key, body, locale);
        }),
      ];
      expect(all).toEqual([]);
    },
  );

  it("a decline sentence naming a florist's acceptance turns the case red", () => {
    const body = text(
      stepThree("en-gb", "We hold your card until a florist accepts it."),
    );
    expect(findings("declined", body, "en-gb")).not.toEqual([]);
  });
});

describe("relay language in src/modules/ui/checkout/payment/ (spec 013 AC-41, T-41)", () => {
  const directory = resolve(process.cwd(), "src/modules/ui/checkout/payment");
  const files = readdirSync(directory).filter((name) => /\.tsx?$/u.test(name));

  it("scans the module's every source file", () => {
    expect(files).toContain("PaymentPanel.tsx");
    expect(files).toContain("PreContractBlock.tsx");
  });

  it.each(files)("%s → zero matches", (name) => {
    const source = readFileSync(join(directory, name), "utf8");
    expect(findings(name, sourceTexts(name, source).join("\n"), "en")).toEqual(
      [],
    );
  });

  it("a relay sentence in a component's JSX turns the scan red", () => {
    const source =
      "export const X = () => <p>Your florist accepts the order first.</p>;";
    expect(
      findings("X.tsx", sourceTexts("X.tsx", source).join("\n"), "en"),
    ).not.toEqual([]);
  });
});
