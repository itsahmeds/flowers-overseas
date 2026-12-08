"use client";

/**
 * Removes the footer face's hold once React has hydrated the document (TASK-429; the reason is
 * in `./footerFace.ts`). An effect runs after the hydrating commit, which is after the first
 * paint, so the sign-off's Fraunces 300 italic is requested only then. Renders nothing.
 */
import { useEffect } from "react";

import { FOOTER_FACE_ATTRIBUTE } from "./footerFace";

export function FooterFaceRelease(): null {
  useEffect(() => {
    document.documentElement.removeAttribute(FOOTER_FACE_ATTRIBUTE);
  }, []);
  return null;
}
