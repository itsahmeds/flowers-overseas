/**
 * The registry data spec 004 §14 A-founder-2026-10-24a item 13 excludes from the "no country in
 * code" scan (AC-73; TASK-398): the catalogue datasets, the country registry and generated files.
 * Tests and `messages/` live outside `src/`. Its own module, free of any registry import, so the
 * new-country fixture's runner can read it while the registry it patched is half-applied.
 */
export const REGISTRY_DATA: readonly RegExp[] = [
  /^src\/config\/catalogue\/[^/]+\.data\.ts$/u,
  /^src\/config\/countries[^/]*\.ts$/u,
  /\.generated\.tsx?$|(?:^|\/)generated\//u,
];
