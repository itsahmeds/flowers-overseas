"use client";
/**
 * @purpose The business form's lazy boundary: the one `import()` of `BusinessForm`
 * @spec 048
 *
 * TASK-566. The `[segment]` route serves the business page beside the destinations hub, the
 * occasions index and the info pages, and a static import of the form put its chunk in the script
 * set of every one of them (2 751 B of Lighthouse script transfer on the hub, which never mounts
 * it). Behind `React.lazy` the chunk is requested only where this loader renders.
 *
 * No `Suspense` here, on purpose: the server render waits for the form, so the form is in the
 * HTML (with JavaScript off it posts and re-renders server-side, `BusinessForm.tsx`), and
 * hydration waits for the chunk instead of showing a fallback.
 */
import { lazy } from "react";

import type { BusinessFormProps } from "./BusinessForm.tsx";

const Form = lazy(async () =>
  import("./BusinessForm.tsx").then((module) => ({
    default: module.BusinessForm,
  })),
);

export function BusinessFormLoader(props: BusinessFormProps) {
  return <Form {...props} />;
}
