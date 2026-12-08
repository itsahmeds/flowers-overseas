/**
 * T-33 unit half (spec 012b §2.9, AC-33; TASK-303): the translations queue lists exactly the
 * subjects that are unreviewed, stale, change-requested or imported-not-re-read, with the
 * fixture's counts per kind; the deployed text it hashes; Approve and Request change reach
 * `attest()` with the deployment's text lookup; `pnpm i18n:requests` prints every open request.
 */
import { describe, expect, it } from "vitest";

import type { RequestRow } from "../../scripts/attestations-import.ts";
import { formatRequests, openRequests } from "../../scripts/i18n-requests.ts";
import {
  type AttestInput,
  fileTextHash,
} from "../../src/modules/i18n/attestation.ts";
import {
  fileTexts,
  isMachineDraftFile,
  messageTexts,
  type QueueHead,
  queueCounts,
  queueKey,
  queueOf,
  queueStatus,
  type RepositoryText,
  type RepositoryTextLookup,
} from "../../src/modules/i18n/translation-queue.ts";
import en from "../../messages/admin/en.json" with { type: "json" };
import { adminT } from "../../src/modules/admin/messages.ts";
import {
  reviewTranslation,
  translationQueue,
  TRANSLATION_PAGE_SIZE,
} from "../../src/modules/admin/translations.ts";

const text = (
  overrides: Partial<RepositoryText> & Pick<RepositoryText, "ref">,
): RepositoryText => ({
  kind: "message",
  locale: "pl",
  text: "Szukaj",
  sourceText: "Search",
  machine: false,
  ...overrides,
});

const head = (
  entry: RepositoryText,
  overrides: Partial<QueueHead> = {},
): QueueHead => ({
  decision: "approved",
  valueHash: fileTextHash(entry.kind, entry.text),
  sourceHash:
    entry.sourceText === null
      ? null
      : fileTextHash(entry.kind, entry.sourceText),
  channel: "admin",
  note: null,
  suggestedText: null,
  ...overrides,
});

describe("queueStatus: one status per subject (AC-33)", () => {
  const entry = text({ ref: "nav.search" });

  it("never reviewed: unreviewed", () => {
    expect(queueStatus(undefined, entry)).toBe("unreviewed");
  });

  it("approved in admin for the text and English served now: not listed", () => {
    expect(queueStatus(head(entry), entry)).toBeNull();
  });

  it("text changed by one character after approval: unreviewed", () => {
    expect(queueStatus(head(entry), { ...entry, text: "Szukaj!" })).toBe(
      "unreviewed",
    );
  });

  it("only the English source changed: stale", () => {
    expect(queueStatus(head(entry), { ...entry, sourceText: "Find" })).toBe(
      "stale",
    );
  });

  it("approved through the import and not re-read: imported", () => {
    expect(queueStatus(head(entry, { channel: "import" }), entry)).toBe(
      "imported",
    );
  });

  it("imported and the English changed since: stale comes first", () => {
    expect(
      queueStatus(head(entry, { channel: "import" }), {
        ...entry,
        sourceText: "Find",
      }),
    ).toBe("stale");
  });

  it("a change request on the text served now: changes_requested", () => {
    expect(
      queueStatus(
        head(entry, { decision: "changes_requested", note: "Too formal" }),
        entry,
      ),
    ).toBe("changes_requested");
  });

  it("a change request whose text has since changed: unreviewed (applied, awaiting review)", () => {
    expect(
      queueStatus(
        head(entry, { decision: "changes_requested", note: "Too formal" }),
        { ...entry, text: "Wyszukaj" },
      ),
    ).toBe("unreviewed");
  });

  it("rejected: unreviewed", () => {
    expect(queueStatus(head(entry, { decision: "rejected" }), entry)).toBe(
      "unreviewed",
    );
  });

  it("English has no source: approved in admin is not listed, never stale", () => {
    const english = text({
      ref: "nav.search",
      locale: "en",
      text: "Search",
      sourceText: null,
    });
    expect(queueStatus(head(english), english)).toBeNull();
  });
});

/** The fixture locale: `pl`, two of each status across the three kinds, and two reviewed. */
function fixture(): {
  entries: RepositoryText[];
  heads: Map<string, QueueHead>;
} {
  const entries: RepositoryText[] = [];
  const heads = new Map<string, QueueHead>();
  const add = (
    entry: RepositoryText,
    status: "none" | "unreviewed" | "stale" | "changes" | "imported",
  ): void => {
    entries.push(entry);
    if (status === "unreviewed") return;
    const base = head(entry);
    heads.set(
      queueKey(entry.kind, entry.ref),
      status === "none"
        ? base
        : status === "stale"
          ? { ...base, sourceHash: fileTextHash(entry.kind, "old English") }
          : status === "imported"
            ? { ...base, channel: "import" }
            : {
                ...base,
                decision: "changes_requested",
                note: "Use the informal form",
                suggestedText: "Szukaj teraz",
              },
    );
  };
  add(text({ ref: "a.one", machine: true }), "unreviewed");
  // RTL text, an emoji and ICU braces: hashed and listed like any other draft.
  add(
    text({ ref: "a.two", text: "مرحبا {name} 🌹", machine: true }),
    "unreviewed",
  );
  add(text({ ref: "a.three" }), "stale");
  add(text({ ref: "a.four" }), "changes");
  add(text({ ref: "a.five" }), "imported");
  add(text({ ref: "a.six" }), "none");
  const guide = (name: string): RepositoryText =>
    text({
      kind: "corridor_file",
      ref: `content/corridors/pl/${name}.md`,
      text: `---\nh1: "${name} ąęłńóśźż"\n---\nBody`,
      sourceText: `---\nh1: "${name}"\n---\nBody`,
    });
  add(guide("de-guide"), "unreviewed");
  add(guide("fr-guide"), "imported");
  add(guide("es-guide"), "none");
  const page = (name: string): RepositoryText =>
    text({
      kind: "info_page_file",
      ref: `content/pages/pl/${name}.md`,
      text: `---\nh1: "${name}"\nsource: machine\n---\n`,
      sourceText: null,
      machine: true,
    });
  add(page("about"), "changes");
  add(page("help"), "unreviewed");
  return { entries, heads };
}

describe("queueOf and queueCounts over the fixture locale (AC-33)", () => {
  it("lists exactly the waiting subjects with the fixture's counts per kind", () => {
    const { entries, heads } = fixture();
    const items = queueOf(entries, heads);
    expect(items.map((item) => item.ref)).toEqual([
      "a.one",
      "a.two",
      "a.three",
      "a.four",
      "a.five",
      "content/corridors/pl/de-guide.md",
      "content/corridors/pl/fr-guide.md",
      "content/pages/pl/about.md",
      "content/pages/pl/help.md",
    ]);
    expect(queueCounts(items)).toEqual({
      message: { changes_requested: 1, unreviewed: 2, stale: 1, imported: 1 },
      corridor_file: {
        changes_requested: 0,
        unreviewed: 1,
        stale: 0,
        imported: 1,
      },
      info_page_file: {
        changes_requested: 1,
        unreviewed: 1,
        stale: 0,
        imported: 0,
      },
    });
  });

  it("carries the open request's note and suggested text, and the hash of the text served now", () => {
    const { entries, heads } = fixture();
    const items = queueOf(entries, heads);
    const request = items.find((item) => item.ref === "a.four");
    expect(request?.request).toEqual({
      note: "Use the informal form",
      suggestedText: "Szukaj teraz",
    });
    const rtl = items.find((item) => item.ref === "a.two");
    expect(rtl?.valueHash).toBe(fileTextHash("message", "مرحبا {name} 🌹"));
    expect(rtl?.machine).toBe(true);
  });
});

describe("the deployed text", () => {
  it("messageTexts(pl): the locale's own strings beside the English value, machine drafts marked", () => {
    const entry = messageTexts("pl").find(
      (candidate) => candidate.ref === "a11y.breadcrumb",
    );
    expect(entry).toEqual({
      kind: "message",
      ref: "a11y.breadcrumb",
      locale: "pl",
      text: "Ścieżka nawigacji",
      sourceText: "Breadcrumb",
      machine: true,
    });
  });

  it("messageTexts(en): no source text, not machine", () => {
    const entry = messageTexts("en").find(
      (candidate) => candidate.ref === "a11y.breadcrumb",
    );
    expect(entry?.sourceText).toBeNull();
    expect(entry?.machine).toBe(false);
  });

  it("fileTexts: the locale's files only, each beside its English counterpart, machine from frontmatter", () => {
    const files = [
      { ref: "content/pages/en/about.md", text: "---\nh1: About\n---\n" },
      {
        ref: "content/pages/de/about.md",
        text: "---\nh1: Über uns\nsource: machine\n---\n",
      },
      { ref: "content/pages/de/press.md", text: "---\nh1: Presse\n---\n" },
    ];
    expect(fileTexts("info_page_file", files, "de")).toEqual([
      {
        kind: "info_page_file",
        ref: "content/pages/de/about.md",
        locale: "de",
        text: "---\nh1: Über uns\nsource: machine\n---\n",
        sourceText: "---\nh1: About\n---\n",
        machine: true,
      },
      {
        kind: "info_page_file",
        ref: "content/pages/de/press.md",
        locale: "de",
        text: "---\nh1: Presse\n---\n",
        sourceText: null,
        machine: false,
      },
    ]);
  });

  it("isMachineDraftFile reads only the frontmatter", () => {
    expect(isMachineDraftFile("---\nsource: machine\n---\n")).toBe(true);
    expect(isMachineDraftFile('---\nsource: "machine"\n---\n')).toBe(true);
    expect(
      isMachineDraftFile("---\nsource: human\n---\nsource: machine\n"),
    ).toBe(false);
  });
});

describe("reviewTranslation: Approve and Request change through attest() (AC-33)", () => {
  const entry = text({ ref: "nav.search" });
  const texts = (locale: string): readonly RepositoryText[] =>
    locale === "pl" ? [entry] : [];

  function recorder(): {
    calls: { input: AttestInput; lookup: RepositoryTextLookup }[];
    attest: (
      input: AttestInput,
      lookup: RepositoryTextLookup,
    ) => Promise<{ ok: true; id: string; attestedAt: string; created: true }>;
  } {
    const calls: { input: AttestInput; lookup: RepositoryTextLookup }[] = [];
    return {
      calls,
      attest: (input, lookup) => {
        calls.push({ input, lookup });
        return Promise.resolve({
          ok: true,
          id: "row",
          attestedAt: "2026-12-01T00:00:00Z",
          created: true,
        });
      },
    };
  }

  it("approve: the subject, the hash read and the deployment's text lookup", async () => {
    const fake = recorder();
    const result = await reviewTranslation(
      { userId: "00000000-0000-4000-8000-000000000001" },
      {
        kind: "message",
        ref: "nav.search",
        locale: "pl",
        decision: "approved",
        valueHash: fileTextHash("message", "Szukaj"),
      },
      { attest: fake.attest, texts },
    );
    expect(result).toEqual({ ok: true });
    expect(fake.calls[0]?.input).toEqual({
      userId: "00000000-0000-4000-8000-000000000001",
      subject: { kind: "message", ref: "nav.search", locale: "pl" },
      decision: "approved",
      valueHash: fileTextHash("message", "Szukaj"),
    });
    expect(fake.calls[0]?.lookup("message", "nav.search", "pl")).toBe(entry);
    expect(fake.calls[0]?.lookup("message", "nav.gone", "pl")).toBeUndefined();
  });

  it("request change: the note and the suggested text travel to the ledger", async () => {
    const fake = recorder();
    await reviewTranslation(
      { userId: "00000000-0000-4000-8000-000000000001" },
      {
        kind: "message",
        ref: "nav.search",
        locale: "pl",
        decision: "changes_requested",
        valueHash: fileTextHash("message", "Szukaj"),
        note: "Too formal",
        suggestedText: "Szukaj teraz",
      },
      { attest: fake.attest, texts },
    );
    expect(fake.calls[0]?.input).toMatchObject({
      decision: "changes_requested",
      note: "Too formal",
      suggestedText: "Szukaj teraz",
    });
  });

  it("a decision the queue does not offer (rejected) or a bad hash is invalid, and attest() is not called", async () => {
    const fake = recorder();
    for (const input of [
      {
        kind: "message",
        ref: "nav.search",
        locale: "pl",
        decision: "rejected",
        valueHash: fileTextHash("message", "Szukaj"),
      },
      {
        kind: "message",
        ref: "nav.search",
        locale: "pl",
        decision: "approved",
        valueHash: "not-a-hash",
      },
    ]) {
      expect(
        await reviewTranslation(
          { userId: "00000000-0000-4000-8000-000000000001" },
          input,
          { attest: fake.attest, texts },
        ),
      ).toEqual({ ok: false, reason: "invalid" });
    }
    expect(fake.calls).toHaveLength(0);
  });

  it("an attest() refusal comes back as the reason", async () => {
    const result = await reviewTranslation(
      { userId: "00000000-0000-4000-8000-000000000001" },
      {
        kind: "message",
        ref: "nav.search",
        locale: "pl",
        decision: "approved",
        valueHash: fileTextHash("message", "Szukaj"),
      },
      {
        texts,
        attest: () =>
          Promise.resolve({ ok: false, refusal: "stale_hash", status: 409 }),
      },
    );
    expect(result).toEqual({ ok: false, reason: "stale_hash" });
  });
});

describe("translationQueue: grants, heads and one page", () => {
  /** A runner whose transaction answers the grant read, then the head read. */
  function runner(
    grants: readonly string[],
    heads: readonly Record<string, unknown>[],
  ) {
    return <T>(
      _context: unknown,
      fn: (db: never) => Promise<T>,
    ): Promise<T> => {
      let call = 0;
      const db = {
        execute: () => {
          call += 1;
          return Promise.resolve(
            call === 1 ? grants.map((locale_code) => ({ locale_code })) : heads,
          );
        },
      };
      return fn(db as never);
    };
  }

  it("the fixture's counts, the reviewer's grant, the first kind with work", async () => {
    const { entries, heads } = fixture();
    const rows = [...heads.entries()].map(([key, value]) => ({
      subject_kind: key.split("|")[0],
      subject_ref: key.slice(key.indexOf("|") + 1),
      decision: value.decision,
      value_hash: value.valueHash,
      source_hash: value.sourceHash,
      channel: value.channel,
      note: value.note,
      suggested_text: value.suggestedText,
    }));
    const view = await translationQueue(
      { userId: "00000000-0000-4000-8000-000000000001" },
      { page: 1 },
      { run: runner(["pl"], rows), texts: () => entries },
    );
    expect(view.locale).toBe("pl");
    expect(view.granted).toEqual(["pl"]);
    expect(view.mayDecide).toBe(true);
    expect(view.kind).toBe("message");
    expect(view.matching).toBe(5);
    expect(view.counts.corridor_file.imported).toBe(1);
  });

  it("a locale the reviewer does not hold: shown, decisions absent", async () => {
    const view = await translationQueue(
      { userId: "00000000-0000-4000-8000-000000000001" },
      { locale: "de", page: 1 },
      {
        run: runner(["pl"], []),
        texts: () => [text({ ref: "x", locale: "de" })],
      },
    );
    expect(view.locale).toBe("de");
    expect(view.mayDecide).toBe(false);
  });

  it("pages of TRANSLATION_PAGE_SIZE, the status filter, a page past the end clamps", async () => {
    const many = Array.from({ length: TRANSLATION_PAGE_SIZE + 3 }, (_, i) =>
      text({ ref: `k.n${String(i)}` }),
    );
    const view = await translationQueue(
      { userId: "00000000-0000-4000-8000-000000000001" },
      { kind: "message", status: "unreviewed", page: 9 },
      { run: runner(["pl"], []), texts: () => many },
    );
    expect(view.pages).toBe(2);
    expect(view.page).toBe(2);
    expect(view.items.map((item) => item.ref)).toEqual([
      `k.n${String(TRANSLATION_PAGE_SIZE)}`,
      `k.n${String(TRANSLATION_PAGE_SIZE + 1)}`,
      `k.n${String(TRANSLATION_PAGE_SIZE + 2)}`,
    ]);
    const stale = await translationQueue(
      { userId: "00000000-0000-4000-8000-000000000001" },
      { kind: "message", status: "stale", page: 1 },
      { run: runner(["pl"], []), texts: () => many },
    );
    expect(stale.items).toEqual([]);
  });
});

describe("pnpm i18n:requests (AC-33)", () => {
  const subjects = [
    {
      kind: "message" as const,
      ref: "nav.search",
      locale: "pl",
      text: "Szukaj",
    },
    {
      kind: "corridor_file" as const,
      ref: "content/corridors/en/pl-guide.md",
      locale: "en",
      text: "---\nh1: Poland\n---\n",
    },
  ];
  const row = (overrides: Partial<RequestRow>): RequestRow => ({
    subject_kind: "message",
    subject_ref: "nav.search",
    locale_code: "pl",
    value_hash: fileTextHash("message", "Szukaj"),
    note: "Too formal",
    suggested_text: "Szukaj teraz",
    ...overrides,
  });

  it("prints every open request with locale, key or file, note and suggested text", () => {
    const { open, applied } = openRequests(
      [
        row({}),
        row({
          subject_kind: "corridor_file",
          subject_ref: "content/corridors/en/pl-guide.md",
          locale_code: "en",
          value_hash: fileTextHash("corridor_file", "---\nh1: Poland\n---\n"),
          note: "Name the closed Sunday\nand the cutoff",
          suggested_text: null,
        }),
      ],
      subjects,
    );
    expect(applied).toBe(0);
    expect(formatRequests(open, applied)).toBe(
      [
        "pl key nav.search\n  note: Too formal\n  suggested: Szukaj teraz",
        "en file content/corridors/en/pl-guide.md\n  note: Name the closed Sunday\n    and the cutoff",
        "i18n:requests: 2 open, 0 applied and waiting for review\n",
      ].join("\n\n"),
    );
  });

  it("a request whose text changed since, or whose key was removed, is applied, not printed", () => {
    const { open, applied } = openRequests(
      [
        row({ value_hash: fileTextHash("message", "Szukaj!") }),
        row({ subject_ref: "nav.removed" }),
      ],
      subjects,
    );
    expect(open).toEqual([]);
    expect(applied).toBe(2);
  });
});

describe("the queue's admin copy", () => {
  it("every admin.translations key formats with its values", () => {
    const keys: string[] = [];
    const walk = (tree: Record<string, unknown>, prefix: string): void => {
      for (const [key, value] of Object.entries(tree)) {
        const path = `${prefix}.${key}`;
        if (typeof value === "string") keys.push(path);
        else walk(value as Record<string, unknown>, path);
      }
    };
    walk(en.admin.translations, "admin.translations");
    expect(keys.length).toBeGreaterThan(40);
    const values = {
      language: "Polish",
      count: "3",
      key: "nav.search",
      path: "messages/pl.json",
      note: "Too formal",
      text: "Szukaj",
      page: "1",
      pages: "2",
      title: "Polish text",
      subject: "nav.search",
    };
    for (const key of keys) {
      expect(adminT(key as never, values as never), key).not.toBe(key);
    }
  });
});
