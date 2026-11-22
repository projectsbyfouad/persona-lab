"use client";

import { useEffect } from "react";

let lockCount = 0;
let savedOverflow = "";

/**
 * Reference-counted body scroll lock for modals and mobile drawers.
 *
 * Why: Multiple overlays (e.g. mobile menu + confirm dialog) can mount at once;
 * independent `document.body.style.overflow` writes clobber each other on close.
 * How: Tracks active locks in a module counter and restores the original value
 * only when the last overlay releases its lock.
 */
export function useBodyScrollLock(isLocked: boolean): void {
  useEffect(() => {
    if (!isLocked) {
      return;
    }

    if (lockCount === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    lockCount += 1;

    return () => {
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount === 0) {
        document.body.style.overflow = savedOverflow;
      }
    };
  }, [isLocked]);
}
