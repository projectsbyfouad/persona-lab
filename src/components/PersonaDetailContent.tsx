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

interface DetailFieldProps {
  label: string;
  value: string;
}

/** Label plus rounded value container matching the master-detail panel style. */
function DetailField({ label, value }: DetailFieldProps) {
  return (
    <div>
      <p className="text-xs font-medium text-stone-500 dark:text-stone-400">{label}</p>
      <div className="mt-1 rounded-xl bg-stone-100 px-3 py-2.5 text-sm leading-6 text-stone-900 dark:bg-stone-800 dark:text-stone-100">
        {value}
      </div>
    </div>
  );
}

/**
 * Renders the full persona profile for the right-hand detail pane.
 * Field set mirrors `buildPersonaPromptContext` so the UI matches what the
 * LLM sees during research sessions.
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
  ].filter((field): field is { label: string; value: string } =>
    Boolean(field.value),
  );

  const narrativeSections = [
    { label: "Backstory", value: persona.backstory },
    { label: "Motivations", value: persona.motivations },
    { label: "Biases", value: persona.biases },
    { label: "Communication style", value: persona.communication_style },
  ].filter((section): section is { label: string; value: string } =>
    Boolean(section.value),
  );

  const attributesByCategory = new Map<AttributeCategory, string[]>();
  for (const attribute of persona.attributes) {
    const existing = attributesByCategory.get(attribute.category) ?? [];
    existing.push(attribute.attribute);
    attributesByCategory.set(attribute.category, existing);
  }

  return (
    <div className="space-y-6">
      <header>
        <h3 className="text-2xl font-semibold text-stone-900 dark:text-stone-100">{persona.name}</h3>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {[persona.occupation, persona.location].filter(Boolean).join(" · ")}
        </p>
      </header>

      {demographics.length > 0 ? (
        <section className="space-y-3">
          <h4 className="text-sm font-medium text-stone-700 dark:text-stone-300">Demographics</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            {demographics.map((field) => (
              <DetailField key={field.label} label={field.label} value={field.value} />
            ))}
          </div>
        </section>
      ) : null}

      {narrativeSections.map((section) => (
        <section key={section.label}>
          <DetailField label={section.label} value={section.value} />
        </section>
      ))}

      {attributesByCategory.size > 0 ? (
        <section className="space-y-4">
          <h4 className="text-sm font-medium text-stone-700 dark:text-stone-300">Attributes</h4>
          {ATTRIBUTE_CATEGORY_ORDER.map((category) => {
            const tags = attributesByCategory.get(category);
            if (!tags || tags.length === 0) {
              return null;
            }

            return (
              <div key={category}>
                <p className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  {ATTRIBUTE_CATEGORY_LABELS[category]}
                </p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <li
                      key={tag}
                      className="rounded-full bg-stone-100 px-3 py-1 text-xs text-stone-700 dark:bg-stone-800 dark:text-stone-300"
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
