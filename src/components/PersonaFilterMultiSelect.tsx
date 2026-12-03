"use client";

import { useEffect, useId, useRef, useState } from "react";

interface PersonaFilterMultiSelectProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
}

const triggerClassName =
  "mt-1 flex w-full items-center justify-between gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2 text-left text-sm text-stone-900 transition hover:border-stone-400 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100 dark:hover:border-stone-500";

/**
 * Checkbox dropdown for choosing multiple values on one structured persona field.
 * Empty selection means "all values" for that field.
 */
export function PersonaFilterMultiSelect({
  label,
  options,
  selected,
  onChange,
}: PersonaFilterMultiSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  function toggleOption(option: string) {
    if (selected.includes(option)) {
      onChange(selected.filter((value) => value !== option));
      return;
    }

    onChange([...selected, option]);
  }

  function getTriggerLabel(): string {
    if (selected.length === 0) {
      return `${label}: All`;
    }

    return `${label}: ${selected.length === 1 ? selected[0] : selected.join(", ")}`;
  }

  return (
    <div ref={containerRef} className="relative block text-sm">
      <span className="font-medium text-stone-700 dark:text-stone-300">{label}</span>
      <div className="flex items-center gap-1">
        <button
          ref={triggerRef}
          type="button"
          aria-label={`Filter by ${label}. Current selection: ${selected.length ? selected.join(", ") : "All"}`}
          aria-expanded={isOpen}
          aria-controls={listboxId}
          onClick={() => setIsOpen((open) => !open)}
          className={`${triggerClassName} min-w-0 flex-1`}
        >
          <span className="truncate">{getTriggerLabel()}</span>
          <span
            aria-hidden
            className={`shrink-0 text-stone-500 transition-transform duration-200 dark:text-stone-400 ${
              isOpen ? "rotate-180" : "rotate-0"
            }`}
          >
            ▾
          </span>
        </button>
        {selected.length > 0 ? (
          <button
            type="button"
            aria-label={`Clear ${label} filter`}
            title={`Clear ${label}`}
            onClick={() => onChange([])}
            className="mt-1 inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-stone-300 bg-white text-sm text-stone-600 hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700"
          >
            ×
          </button>
        ) : null}
      </div>

      {isOpen ? (
          <div
            id={listboxId}
            role="group"
            aria-label={label}
          className="custom-scrollbar absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-stone-200 bg-white p-2 shadow-lg transition dark:border-stone-700 dark:bg-stone-900"
        >
          {options.map((option) => {
            const isSelected = selected.includes(option);

            return (
              <label
                key={option}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-stone-800 hover:bg-stone-50 dark:text-stone-200 dark:hover:bg-stone-800"
              >
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleOption(option)}
                  className="size-4 shrink-0 accent-orange-600"
                />
                <span className="truncate">{option}</span>
              </label>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
