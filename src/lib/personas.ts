import { getPool } from "@/lib/db";
import type {
  Persona,
  PersonaAttribute,
  PersonaWithAttributes,
} from "@/lib/types";

/**
 * Load active personas with their multi-value attributes for display and prompting.
 */
export async function listPersonas(): Promise<PersonaWithAttributes[]> {
  const personasResult = await getPool().query<Persona>(
    `SELECT *
     FROM personas
     WHERE is_active = TRUE
     ORDER BY name ASC`,
  );

  if (personasResult.rows.length === 0) {
    return [];
  }

  const personaIds = personasResult.rows.map((persona) => persona.id);
  const attributesResult = await getPool().query<PersonaAttribute>(
    `SELECT *
     FROM persona_attributes
     WHERE persona_id = ANY($1::bigint[])
     ORDER BY category ASC, attribute ASC`,
    [personaIds],
  );

  const attributesByPersona = new Map<number, PersonaAttribute[]>();
  for (const attribute of attributesResult.rows) {
    const existing = attributesByPersona.get(attribute.persona_id) ?? [];
    existing.push(attribute);
    attributesByPersona.set(attribute.persona_id, existing);
  }

  return personasResult.rows.map((persona) => ({
    ...persona,
    attributes: attributesByPersona.get(persona.id) ?? [],
  }));
}

/**
 * Fetch a single persona and attributes by id for API detail views and prompts.
 */
export async function getPersonaById(
  id: number,
): Promise<PersonaWithAttributes | null> {
  const personaResult = await getPool().query<Persona>(
    `SELECT * FROM personas WHERE id = $1`,
    [id],
  );

  const persona = personaResult.rows[0];
  if (!persona) {
    return null;
  }

  const attributesResult = await getPool().query<PersonaAttribute>(
    `SELECT *
     FROM persona_attributes
     WHERE persona_id = $1
     ORDER BY category ASC, attribute ASC`,
    [id],
  );

  return {
    ...persona,
    attributes: attributesResult.rows,
  };
}

/**
 * Load multiple personas by id — used when simulating a research session cohort.
 */
export async function getPersonasByIds(
  ids: number[],
): Promise<PersonaWithAttributes[]> {
  if (ids.length === 0) {
    return [];
  }

  const personasResult = await getPool().query<Persona>(
    `SELECT *
     FROM personas
     WHERE id = ANY($1::bigint[])
     ORDER BY name ASC`,
    [ids],
  );

  const attributesResult = await getPool().query<PersonaAttribute>(
    `SELECT *
     FROM persona_attributes
     WHERE persona_id = ANY($1::bigint[])
     ORDER BY category ASC, attribute ASC`,
    [ids],
  );

  const attributesByPersona = new Map<number, PersonaAttribute[]>();
  for (const attribute of attributesResult.rows) {
    const existing = attributesByPersona.get(attribute.persona_id) ?? [];
    existing.push(attribute);
    attributesByPersona.set(attribute.persona_id, existing);
  }

  return personasResult.rows.map((persona) => ({
    ...persona,
    attributes: attributesByPersona.get(persona.id) ?? [],
  }));
}

/**
 * Serialize persona context into a prompt block the model can role-play from.
 */
export function buildPersonaPromptContext(
  persona: PersonaWithAttributes,
): string {
  const attributeLines = persona.attributes.map(
    (attribute) => `- ${attribute.category}: ${attribute.attribute}`,
  );

  return [
    `Name: ${persona.name}`,
    persona.age != null ? `Age: ${persona.age}` : null,
    persona.gender ? `Gender: ${persona.gender}` : null,
    persona.occupation ? `Occupation: ${persona.occupation}` : null,
    persona.location ? `Location: ${persona.location}` : null,
    persona.education ? `Education: ${persona.education}` : null,
    persona.income_bracket ? `Income: ${persona.income_bracket}` : null,
    persona.marital_status ? `Marital status: ${persona.marital_status}` : null,
    persona.tech_savviness ? `Tech savviness: ${persona.tech_savviness}` : null,
    persona.backstory ? `Backstory: ${persona.backstory}` : null,
    persona.motivations ? `Motivations: ${persona.motivations}` : null,
    persona.biases ? `Biases: ${persona.biases}` : null,
    persona.communication_style
      ? `Communication style: ${persona.communication_style}`
      : null,
    attributeLines.length > 0 ? "Attributes:" : null,
    ...attributeLines,
  ]
    .filter(Boolean)
    .join("\n");
}
