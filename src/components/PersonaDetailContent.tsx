import type { AttributeCategory, PersonaWithAttributes } from "@/lib/types";
import { formatEducation } from "@/lib/persona-education";
import { formatPersonaField } from "@/lib/persona-format";
import { formatDateTime } from "@/lib/date-format";
import { HighlightedText } from "@/components/HighlightedText";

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
  searchQuery?: string;
  headingId?: string;
}

interface DetailFieldProps {
  label: string;
  value: string;
  searchQuery?: string;
}

/** Label plus rounded value container matching the master-detail panel style. */
function DetailField({ label, value, searchQuery = "" }: DetailFieldProps) {
  return (
    <div>
      <p className="text-xs font-medium text-stone-500 dark:text-stone-400">{label}</p>
      <div className="mt-1 rounded-xl bg-stone-100 px-3 py-2.5 text-sm leading-6 text-stone-900 dark:bg-stone-800 dark:text-stone-100">
        <HighlightedText query={searchQuery}>{value}</HighlightedText>
      </div>
    </div>
  );
}

/**
 * Renders the full persona profile for the right-hand detail pane.
 * Field set mirrors `buildPersonaPromptContext` so the UI matches what the
 * LLM sees during research sessions.
 */
export function PersonaDetailContent({
  persona,
  searchQuery = "",
  headingId,
}: PersonaDetailContentProps) {
  const demographics = [
    { label: "Age", value: persona.age?.toString() },
    { label: "Gender", value: formatPersonaField("gender", persona.gender) },
    { label: "Occupation", value: persona.occupation },
    { label: "Location", value: formatPersonaField("location", persona.location) },
    { label: "Education", value: formatEducation(persona.education) || null },
    { label: "Income", value: formatPersonaField("income_bracket", persona.income_bracket) },
    { label: "Marital status", value: formatPersonaField("marital_status", persona.marital_status) },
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
        <h3 id={headingId} className="text-2xl font-semibold text-stone-900 dark:text-stone-100">
          <HighlightedText query={searchQuery}>{persona.name}</HighlightedText>
        </h3>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          <HighlightedText query={searchQuery}>
            {[persona.occupation, formatPersonaField("location", persona.location)].filter(Boolean).join(" · ")}
          </HighlightedText>
        </p>
        <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
          Last updated {formatDateTime(persona.updated_at)}
        </p>
      </header>

      {demographics.length > 0 ? (
        <section className="space-y-3">
          <h4 className="text-sm font-medium text-stone-700 dark:text-stone-300">Demographics</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            {demographics.map((field) => (
              <DetailField key={field.label} label={field.label} value={field.value} searchQuery={searchQuery} />
            ))}
          </div>
        </section>
      ) : null}

      {narrativeSections.map((section) => (
        <section key={section.label}>
          <DetailField label={section.label} value={section.value} searchQuery={searchQuery} />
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
                      <HighlightedText query={searchQuery}>{tag}</HighlightedText>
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
