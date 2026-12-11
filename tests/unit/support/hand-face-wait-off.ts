/**
 * `src/modules/ui/product/HandFaceWait.ts` taken out: the same two exports, doing nothing. The
 * product island is weighed with this in its place to measure spec 042 idea 2's bytes apart from
 * TASK-650's Caveat wait (`tests/unit/interactions-budget.test.ts`). Its own few bytes stay in the
 * idea 2 figure, so the swap can only over-state idea 2, never hide it.
 */
export function useHandFaceWait(): void {
  // Nothing: the wait is TASK-650's, weighed on its own.
}

export function letHandFaceIn(): void {
  // Nothing, as above.
}
