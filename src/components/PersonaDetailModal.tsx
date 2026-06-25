"use client";

import { useEffect, useId, useRef } from "react";

import { PersonaDetailContent } from "@/components/PersonaDetailContent";
import type { PersonaWithAttributes } from "@/lib/types";

interface PersonaDetailModalProps {
  persona: PersonaWithAttributes;
  onClose: () => void;
  /** When provided, shows a select/deselect action for study creation flows. */
  isSelected?: boolean;
  onToggleSelect?: () => void;
}

/**
 * Accessible overlay for viewing a full persona profile without leaving the
 * current page. Escape and backdrop click dismiss; focus moves to the dialog
 * on open for keyboard users.
 */
export function PersonaDetailModal({
  persona,
  onClose,
  isSelected,
  onToggleSelect,
}: PersonaDetailModalProps) {
  const titleId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <button
        type="button"
        aria-label="Close persona details"
        className="absolute inset-0 bg-stone-900/40"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex max-h-[min(90vh,720px)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 id={titleId} className="text-lg font-semibold text-stone-900">
            Persona profile
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-stone-500 transition hover:bg-stone-100 hover:text-stone-700"
          >
            Close
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-5">
          <PersonaDetailContent persona={persona} />
        </div>

        {onToggleSelect ? (
          <div className="border-t border-stone-200 px-5 py-4">
            <button
              type="button"
              onClick={onToggleSelect}
              className={`w-full rounded-full px-5 py-2.5 text-sm font-medium transition ${
                isSelected
                  ? "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  : "bg-stone-900 text-white hover:bg-stone-700"
              }`}
            >
              {isSelected ? "Deselect persona" : "Select persona"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
