import type { ReactElement } from "react";

import ReviewsHeader from "../../-reviews/page";

/**
 * The header of the reviews page's parameter route, `/{locale}/_query/-reviews` (`?page=`,
 * `?stars=`; spec 043 §5.3 A; spec 022a §6; TASK-373, TASK-539): the bare page's header.
 */
export default function ReviewsQueryHeader({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<ReactElement> {
  return ReviewsHeader({ params });
}
