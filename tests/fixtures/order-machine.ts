/**
 * The order machine the database's `order_transition` rows are checked against (spec 002 AC-14).
 * The table is committed in `src/config/order-machine.ts`, which a page reads at render (spec 004
 * §14 A-founder-2026-10-24a item 11); this fixture is that table, so the tests and the pages read
 * one transcription.
 */
export * from "@/config/order-machine";
