/**
 * @purpose A `vi.mock` factory body for `file-review.generated.json`: the committed ledger plus a fixture's approvals (spec 012b §2.9)
 *
 * For a test that mocks a content corpus at module level and needs one of its files approved for
 * its exact (fixture) text. It imports nothing that reads the generated index, so the factory
 * cannot recurse into the module it mocks.
 */
import {
  type FileSubjectKind,
  fileTextHash,
} from "../../../src/modules/i18n/attestation.ts";

export interface IndexApproval {
  readonly kind: FileSubjectKind;
  readonly path: string;
  readonly locale: string;
  readonly text: string;
}

interface IndexModule {
  readonly default: { readonly version: 1; readonly heads: readonly unknown[] };
}

export function indexWithApprovals(
  original: IndexModule,
  approvals: readonly IndexApproval[],
): IndexModule {
  return {
    default: {
      ...original.default,
      heads: [
        ...original.default.heads,
        ...approvals.map((approval) => [
          approval.kind,
          approval.path,
          approval.locale,
          fileTextHash(approval.kind, approval.text),
          null,
          "approved",
          "admin",
          "2026-10-25",
        ]),
      ],
    },
  };
}
