"use client";

import type { PersonaWithAttributes } from "@/lib/types";

interface PersonaProfileNameButtonProps {
  persona: PersonaWithAttributes;
  onOpenProfile: (personaId: number) => void;
  className?: string;
}

/**
 * Opens the session persona profile panel when the display name is activated.
 *
 * Why: Profile details stay hidden until explicitly requested (not tied to thread tabs).
 */
export function PersonaProfileNameButton({
  persona,
  onOpenProfile,
  className = "",
}: PersonaProfileNameButtonProps) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpenProfile(persona.id);
      }}
      className={`font-inherit text-inherit underline-offset-2 transition hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${className}`}
    >
      {persona.name}
    </button>
  );
}