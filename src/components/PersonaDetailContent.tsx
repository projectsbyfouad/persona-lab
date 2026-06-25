import type { AttributeCategory, PersonaWithAttributes } from "@/lib/types";

/** Human-readable labels for attribute categories shown in the detail panel. */
const ATTRIBUTE_CATEGORY_LABELS: Record<AttributeCategory, string> = {
  value: "Values",
  preference: "Preferences",
  pain_point: "Pain points",
  interest: "Interests",
  trait: "Traits",
};

const ATTRIBUTE_CATEGORY_ORDER: AttributeCategory[] = [
  "value",
  "preference",
  "pain_point",
  "interest",
  "trait",
];

interface PersonaDetailContentProps {
  persona: PersonaWithAttributes;
}

/**
 * Renders the full persona profile — demographics, narrative fields, and
 * categorized attributes. Field set mirrors `buildPersonaPromptContext` so the
 * UI matches what the LLM sees during research sessions.
 */
export function PersonaDetailContent({ persona }: PersonaDetailContentProps) {
  const demographics = [
    { label: "Age", value: persona.age?.toString() },
    { label: "Gender", value: persona.gender },
    { label: "Occupation", value: persona.occupation },
    { label: "Location", value: persona.location },
    { label: "Education", value: persona.education },
    { label: "Income", value: persona.income_bracket },
    { label: "Marital status", value: persona.marital_status },
    { label: "Tech savviness", value: persona.tech_savviness },
  ].filter((field) => field.value);

  const narrativeSections = [
    { label: "Backstory", value: persona.backstory },
    { label: "Motivations", value: persona.motivations },
    { label: "Biases", value: persona.biases },
    { label: "Communication style", value: persona.communication_style },
  ].filter((section) => section.value);

  const attributesByCategory = new Map<AttributeCategory, string[]>();
  for (const attribute of persona.attributes) {
    const existing = attributesByCategory.get(attribute.category) ?? [];
    existing.push(attribute.attribute);
    attributesByCategory.set(attribute.category, existing);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold text-stone-900">{persona.name}</h3>
          <p className="mt-1 text-sm text-stone-500">
            {[persona.age, persona.occupation, persona.location]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {persona.tech_savviness ? (
          <span className="shrink-0 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
            {persona.tech_savviness}
          </span>
        ) : null}
      </div>

      {demographics.length > 0 ? (
        <section>
          <h4 className="text-sm font-medium text-stone-700">Demographics</h4>
          <dl className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2">
            {demographics.map((field) => (
              <div key={field.label}>
                <dt className="text-xs text-stone-500">{field.label}</dt>
                <dd className="text-sm text-stone-900">{field.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {narrativeSections.length > 0 ? (
        <section className="space-y-4">
          {narrativeSections.map((section) => (
            <div key={section.label}>
              <h4 className="text-sm font-medium text-stone-700">{section.label}</h4>
              <p className="mt-1 text-sm leading-6 text-stone-600">{section.value}</p>
            </div>
          ))}
        </section>
      ) : null}

      {attributesByCategory.size > 0 ? (
        <section className="space-y-4">
          <h4 className="text-sm font-medium text-stone-700">Attributes</h4>
          {ATTRIBUTE_CATEGORY_ORDER.map((category) => {
            const tags = attributesByCategory.get(category);
            if (!tags || tags.length === 0) {
              return null;
            }

            return (
              <div key={category}>
                <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
                  {ATTRIBUTE_CATEGORY_LABELS[category]}
                </p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <li
                      key={tag}
                      className="rounded-full bg-stone-100 px-3 py-1 text-xs text-stone-700"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      ) : null}
    </div>
  );
}
