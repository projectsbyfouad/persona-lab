"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useBodyScrollLock } from "@/lib/scroll-lock";

const LG_BREAKPOINT_MEDIA = "(min-width: 1024px)";

/**
 * Whether the viewport is below Tailwind's `lg` breakpoint (mobile/tablet).
 */
function useIsMobileThreadLayout(): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useLayoutEffect(() => {
    const mediaQuery = window.matchMedia(LG_BREAKPOINT_MEDIA);
    const sync = () => setIsMobile(!mediaQuery.matches);
    sync();
    mediaQuery.addEventListener("change", sync);
    return () => mediaQuery.removeEventListener("change", sync);
  }, []);

  return isMobile;
}

interface ResearchThreadDrawerShellProps {
  children: ReactNode;
}

/**
 * Full-viewport thread drawer on small screens; inline grid column from `lg` up.
 */
export function ResearchThreadDrawerShell({
  children,
}: ResearchThreadDrawerShellProps) {
  const isMobileLayout = useIsMobileThreadLayout();
  const [hasEntered, setHasEntered] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useBodyScrollLock(isMobileLayout);

  useEffect(() => {
    const frameId = requestAnimationFrame(() => setHasEntered(true));
    return () => {
      cancelAnimationFrame(frameId);
      setHasEntered(false);
    };
  }, []);

  useEffect(() => {
    if (!isMobileLayout) {
      return;
    }
    panelRef.current?.focus();
  }, [isMobileLayout]);

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-modal={isMobileLayout}
      aria-labelledby="research-thread-panel-heading"
      className={`fixed inset-0 z-[60] flex min-h-0 flex-col bg-white pt-[env(safe-area-inset-top)] outline-none motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out dark:bg-stone-900 max-lg:shadow-2xl max-lg:pb-[env(safe-area-inset-bottom)] lg:static lg:z-auto lg:h-full lg:max-h-full lg:min-h-0 lg:min-w-0 lg:bg-transparent lg:pt-0 lg:shadow-none lg:pb-0 ${
        hasEntered ? "max-lg:translate-x-0" : "max-lg:translate-x-full"
      }`}
    >
      {children}
    </div>
  );
}