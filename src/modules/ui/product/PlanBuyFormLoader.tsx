"use client";
/**
 * @purpose The plan buy form's lazy boundary: the one `import()` of `PlanBuyForm`
 * @spec 049
 *
 * TASK-566. The `[segment]/[child]` route serves the plan page beside every corridor and country
 * page, and a static import of the form put its chunk in the script set of every one of them.
 * Behind `React.lazy` the chunk is requested only where this loader renders.
 *
 * No `Suspense` here, on purpose: the server render waits for the form, so every radio is in the
 * HTML (the form is complete without JavaScript, `PlanBuyForm.tsx`), and hydration waits for the
 * chunk instead of showing a fallback.
 */
import { lazy } from "react";

import type { PlanBuyFormProps } from "./PlanBuyForm.tsx";

const Form = lazy(async () =>
  import("./PlanBuyForm.tsx").then((module) => ({
    default: module.PlanBuyForm,
  })),
);

export function PlanBuyFormLoader(props: PlanBuyFormProps) {
  return <Form {...props} />;
}
