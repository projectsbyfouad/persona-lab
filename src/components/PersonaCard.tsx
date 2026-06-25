"use client";

import { useState } from "react";

import { PersonaDetailModal } from "@/components/PersonaDetailModal";
import type { PersonaWithAttributes } from "@/lib/types";

interface PersonaCardProps {
  persona: PersonaWithAttributes;
}

export function PersonaCard({ persona }: PersonaCardProps) {
  const [showDetails, setShowDetails] = useState(false);
  const topAttributes = persona.attributes.slice(0, 4);

  return (
    <>
      <article className="flex flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-stone-900">{persona.name}</h3>
            <p className="mt-1 text-sm text-stone-500">
              {[persona.age, persona.occupation, persona.location]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {persona.tech_savviness ? (
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
              {persona.tech_savviness}
            </span>
          ) : null}
        </div>

        {persona.backstory ? (
          <p className="mt-4 line-clamp-3 text-sm leading-6 text-stone-600">
            {persona.backstory}
          </p>
        ) : (
          <p className="mt-4 text-sm italic text-stone-400">
            No backstory yet — enrich via OpenAI or seed data.
          </p>
        )}

        {topAttributes.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2">
            {topAttributes.map((attribute) => (
              <li
                key={attribute.id}
                className="rounded-full bg-stone-100 px-3 py-1 text-xs text-stone-700"
              >
                {attribute.attribute}
              </li>
            ))}
          </ul>
        ) : null}

        <button
          type="button"
          onClick={() => setShowDetails(true)}
          className="mt-4 w-full rounded-full border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 transition hover:border-stone-300 hover:bg-stone-50"
        >
          View full profile
        </button>
      </article>

      {showDetails ? (
        <PersonaDetailModal
          persona={persona}
          onClose={() => setShowDetails(false)}
        />
      ) : null}
    </>
  );
}
