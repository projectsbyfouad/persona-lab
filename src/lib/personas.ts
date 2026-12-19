import { ApiError } from "@/lib/api-validation";
import { getPool } from "@/lib/db";
import type {
  CreatePersonaInput,
  Persona,
  PersonaAttribute,
  PersonaTag,
  PersonaWithAttributes,
} from "@/lib/types";

const PERSONA_COLUMNS = `id, name, age, gender, occupation, location, education, income_bracket, marital_status, tech_savviness, backstory, motivations, biases, communication_style, is_active, created_at, updated_at`;
const ATTRIBUTE_COLUMNS = `id, persona_id, category, attribute, created_at`;

function normalizePersona(persona: Persona): Persona {
  return {
    ...persona,
    id: Number(persona.id),
  };
}

interface PersonaTagJoinRow {
  persona_id: string | number;
  id: string | number;
  name: string;
  created_at: Date | string;
}

async function loadTagsForPersonas(
  personaIds: number[],
): Promise<Map<number, PersonaTag[]>> {
  const tagsByPersona = new Map<number, PersonaTag[]>();
  if (personaIds.length === 0) {
    return tagsByPersona;
  }

  const result = await getPool().query<PersonaTagJoinRow>(
    `SELECT pt.persona_id, t.id, t.name, t.created_at
     FROM persona_tags pt
     INNER JOIN tags t ON t.id = pt.tag_id
     WHERE pt.persona_id = ANY($1::bigint[])
     ORDER BY LOWER(t.name) ASC, t.id ASC`,
    [personaIds],
  );

  for (const row of result.rows) {
    const personaId = Number(row.persona_id);
    const existing = tagsByPersona.get(personaId) ?? [];
    existing.push({
      id: Number(row.id),
      name: row.name,
      created_at:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
    });
    tagsByPersona.set(personaId, existing);
  }

  return tagsByPersona;
}

function normalizeAttribute(attribute: PersonaAttribute): PersonaAttribute {
  return {
    ...attribute,
    id: Number(attribute.id),
    persona_id: Number(attribute.persona_id),
  };
}

/**
 * Load active personas with their multi-value attributes for display and prompting.
 */
export async function listPersonas(): Promise<PersonaWithAttributes[]> {
  const personasResult = await getPool().query<Persona>(
    `SELECT ${PERSONA_COLUMNS}
     FROM personas
     WHERE is_active = TRUE
     ORDER BY name ASC`,
  );

  if (personasResult.rows.length === 0) {
    return [];
  }

  const personaIds = personasResult.rows.map((persona) => Number(persona.id));
  const [attributesResult, tagsByPersona] = await Promise.all([
    getPool().query<PersonaAttribute>(
      `SELECT ${ATTRIBUTE_COLUMNS}
       FROM persona_attributes
       WHERE persona_id = ANY($1::bigint[])
       ORDER BY category ASC, attribute ASC`,
      [personaIds],
    ),
    loadTagsForPersonas(personaIds),
  ]);

  const attributesByPersona = new Map<number, PersonaAttribute[]>();
  for (const row of attributesResult.rows) {
    const attribute = normalizeAttribute(row);
    const existing = attributesByPersona.get(attribute.persona_id) ?? [];
    existing.push(attribute);
    attributesByPersona.set(attribute.persona_id, existing);
  }

  return personasResult.rows.map((row) => {
    const persona = normalizePersona(row);
    return {
      ...persona,
      attributes: attributesByPersona.get(persona.id) ?? [],
      tags: tagsByPersona.get(persona.id) ?? [],
    };
  });
}

/**
 * Fetch a single active persona and attributes by id for API detail views and prompts.
 */
export async function getPersonaById(
  id: number,
): Promise<PersonaWithAttributes | null> {
  const personaResult = await getPool().query<Persona>(
    `SELECT ${PERSONA_COLUMNS} FROM personas WHERE id = $1 AND is_active = TRUE`,
    [id],
  );

  const row = personaResult.rows[0];
  if (!row) {
    return null;
  }

  const persona = normalizePersona(row);
  const [attributesResult, tagsByPersona] = await Promise.all([
    getPool().query<PersonaAttribute>(
      `SELECT ${ATTRIBUTE_COLUMNS}
       FROM persona_attributes
       WHERE persona_id = $1
       ORDER BY category ASC, attribute ASC`,
      [id],
    ),
    loadTagsForPersonas([id]),
  ]);

  return {
    ...persona,
    attributes: attributesResult.rows.map(normalizeAttribute),
    tags: tagsByPersona.get(id) ?? [],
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
    `SELECT ${PERSONA_COLUMNS}
     FROM personas
     WHERE id = ANY($1::bigint[])
     ORDER BY name ASC`,
    [ids],
  );

  const [attributesResult, tagsByPersona] = await Promise.all([
    getPool().query<PersonaAttribute>(
      `SELECT ${ATTRIBUTE_COLUMNS}
       FROM persona_attributes
       WHERE persona_id = ANY($1::bigint[])
       ORDER BY category ASC, attribute ASC`,
      [ids],
    ),
    loadTagsForPersonas(ids),
  ]);

  const attributesByPersona = new Map<number, PersonaAttribute[]>();
  for (const row of attributesResult.rows) {
    const attribute = normalizeAttribute(row);
    const existing = attributesByPersona.get(attribute.persona_id) ?? [];
    existing.push(attribute);
    attributesByPersona.set(attribute.persona_id, existing);
  }

  return personasResult.rows.map((row) => {
    const persona = normalizePersona(row);
    return {
      ...persona,
      attributes: attributesByPersona.get(persona.id) ?? [],
      tags: tagsByPersona.get(persona.id) ?? [],
    };
  });
}

/**
 * Insert one persona and optional attributes in a single transaction.
 */
export async function createPersona(
  input: CreatePersonaInput,
): Promise<PersonaWithAttributes> {
  const [persona] = await createPersonasBulk([input]);
  return persona;
}

/** Update a persona profile and replace its attributes atomically. */
export async function updatePersonaProfile(
  personaId: number,
  input: CreatePersonaInput,
): Promise<PersonaWithAttributes | null> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query<Persona>(
      `UPDATE personas
       SET name = $2, age = $3, gender = $4, occupation = $5, location = $6,
           education = $7, income_bracket = $8, marital_status = $9,
           tech_savviness = $10, backstory = $11, motivations = $12,
           biases = $13, communication_style = $14, updated_at = NOW()
       WHERE id = $1 AND is_active = TRUE
       RETURNING ${PERSONA_COLUMNS}`,
      [
        personaId,
        input.name,
        input.age ?? null,
        input.gender ?? null,
        input.occupation ?? null,
        input.location ?? null,
        input.education ?? null,
        input.income_bracket ?? null,
        input.marital_status ?? null,
        input.tech_savviness ?? null,
        input.backstory ?? null,
        input.motivations ?? null,
        input.biases ?? null,
        input.communication_style ?? null,
      ],
    );
    if (!updated.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    await client.query(`DELETE FROM persona_attributes WHERE persona_id = $1`, [
      personaId,
    ]);
    const attributes: PersonaAttribute[] = [];
    for (const attribute of input.attributes ?? []) {
      const attributeResult = await client.query<PersonaAttribute>(
        `INSERT INTO persona_attributes (persona_id, category, attribute)
         VALUES ($1, $2, $3)
         ON CONFLICT (persona_id, category, attribute) DO NOTHING
         RETURNING ${ATTRIBUTE_COLUMNS}`,
        [personaId, attribute.category, attribute.attribute],
      );
      if (attributeResult.rows[0]) {
        attributes.push(normalizeAttribute(attributeResult.rows[0]));
      }
    }

    const tagsResult = await client.query<PersonaTagJoinRow>(
      `SELECT pt.persona_id, t.id, t.name, t.created_at
       FROM persona_tags pt
       INNER JOIN tags t ON t.id = pt.tag_id
       WHERE pt.persona_id = $1
       ORDER BY LOWER(t.name) ASC, t.id ASC`,
      [personaId],
    );
    const tags: PersonaTag[] = tagsResult.rows.map((row) => ({
      id: Number(row.id),
      name: row.name,
      created_at:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
    }));

    await client.query("COMMIT");
    return {
      ...normalizePersona(updated.rows[0]),
      attributes,
      tags,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export interface CreatePersonasBulkOptions {
  tagIds?: number[];
  /**
   * Optional transactional validator invoked under an advisory lock against all
   * currently active personas before inserting.
   *
   * Why: Prevents concurrent bulk-save requests from passing duplicate-identity
   * checks against a stale read and inserting duplicate personas.
   */
  validateAgainstExisting?: (
    existing: Array<{ name: string; occupation: string | null }>,
  ) => CreatePersonaInput[];
}

/**
 * Insert multiple personas atomically — all succeed or none are persisted.
 *
 * Why: Bulk generation should not leave partial cohorts in the library on failure,
 * and concurrent saves must not bypass duplicate-persona validation.
 * How: One transaction; optional advisory lock + uniqueness validation, shared
 * locks on referenced tags in ascending ID order, then persona/attribute/tag inserts.
 */
export async function createPersonasBulk(
  inputs: CreatePersonaInput[],
  options?: CreatePersonasBulkOptions,
): Promise<PersonaWithAttributes[]> {
  if (inputs.length === 0) {
    return [];
  }

  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    let validatedInputs = inputs;
    if (options?.validateAgainstExisting) {
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
        ["personas:create"],
      );
      const existingResult = await client.query<{
        name: string;
        occupation: string | null;
      }>(
        `SELECT name, occupation
         FROM personas
         WHERE is_active = TRUE`,
      );
      validatedInputs = options.validateAgainstExisting(existingResult.rows);
    }

    // Lock all referenced tags in ascending ID order so concurrent DELETE /api/tags/:id
    // cannot remove a tag mid-transaction or leave silently dropped tag assignments.
    const allRequestedTagIds = Array.from(
      new Set(
        validatedInputs.flatMap((input) =>
          (input.tagIds ?? options?.tagIds ?? []).filter(
            (id) => Number.isInteger(id) && id > 0,
          ),
        ),
      ),
    ).sort((a, b) => a - b);

    if (allRequestedTagIds.length > 0) {
      const lockedTags = await client.query<{ id: number }>(
        `SELECT id
         FROM tags
         WHERE id = ANY($1::bigint[])
         ORDER BY id ASC
         FOR SHARE`,
        [allRequestedTagIds],
      );
      if (lockedTags.rows.length !== allRequestedTagIds.length) {
        throw new ApiError(400, "One or more selected tags could not be found");
      }
    }

    const created: PersonaWithAttributes[] = [];

    for (const input of validatedInputs) {
      const tagIds = Array.from(
        new Set(
          (input.tagIds ?? options?.tagIds ?? []).filter(
            (id) => Number.isInteger(id) && id > 0,
          ),
        ),
      );

      const personaResult = await client.query<Persona>(
        `INSERT INTO personas (
           name, age, gender, occupation, location, education,
           income_bracket, marital_status, tech_savviness,
           backstory, motivations, biases, communication_style
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING ${PERSONA_COLUMNS}`,
        [
          input.name,
          input.age ?? null,
          input.gender ?? null,
          input.occupation ?? null,
          input.location ?? null,
          input.education ?? null,
          input.income_bracket ?? null,
          input.marital_status ?? null,
          input.tech_savviness ?? null,
          input.backstory ?? null,
          input.motivations ?? null,
          input.biases ?? null,
          input.communication_style ?? null,
        ],
      );

      const persona = normalizePersona(personaResult.rows[0]);
      const attributes: PersonaAttribute[] = [];

      for (const attribute of input.attributes ?? []) {
        const attributeResult = await client.query<PersonaAttribute>(
          `INSERT INTO persona_attributes (persona_id, category, attribute)
           VALUES ($1, $2, $3)
           ON CONFLICT (persona_id, category, attribute) DO NOTHING
           RETURNING ${ATTRIBUTE_COLUMNS}`,
          [persona.id, attribute.category, attribute.attribute],
        );

        if (attributeResult.rows[0]) {
          attributes.push(normalizeAttribute(attributeResult.rows[0]));
        }
      }

      let tags: PersonaTag[] = [];
      if (tagIds.length > 0) {
        await client.query(
          `INSERT INTO persona_tags (persona_id, tag_id)
           SELECT $1, id FROM tags WHERE id = ANY($2::bigint[])
           ON CONFLICT (persona_id, tag_id) DO NOTHING`,
          [persona.id, tagIds],
        );

        const tagsResult = await client.query<{
          id: string | number;
          name: string;
          created_at: Date | string;
        }>(
          `SELECT t.id, t.name, t.created_at
           FROM tags t
           INNER JOIN persona_tags pt ON pt.tag_id = t.id
           WHERE pt.persona_id = $1
           ORDER BY LOWER(t.name) ASC, t.id ASC`,
          [persona.id],
        );
        tags = tagsResult.rows.map((row) => ({
          id: Number(row.id),
          name: row.name,
          created_at:
            row.created_at instanceof Date
              ? row.created_at.toISOString()
              : String(row.created_at),
        }));
      }

      created.push({ ...persona, attributes, tags });
    }

    await client.query("COMMIT");
    return created;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Soft-delete a persona by marking it inactive.
 *
 * Why: Personas assigned to an existing study (research session) cannot be
 * deleted so study rosters and history stay intact. Locking the persona row
 * FOR UPDATE prevents a TOCTOU race with concurrent session creation or
 * session-persona addition (which acquire FOR SHARE on the persona row).
 * How: Locks the persona row inside a transaction, rejects if already inactive
 * or referenced by session_personas, then marks is_active = FALSE.
 */
export async function deletePersona(
  personaId: number,
): Promise<{
  deleted: boolean;
  blockedBySessions: boolean;
  affectedSessions: number;
}> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");

    const personaResult = await client.query<{ id: number; is_active: boolean }>(
      `SELECT id, is_active
       FROM personas
       WHERE id = $1
       FOR UPDATE`,
      [personaId],
    );

    const persona = personaResult.rows[0];
    if (!persona || !persona.is_active) {
      await client.query("ROLLBACK");
      return {
        deleted: false,
        blockedBySessions: false,
        affectedSessions: 0,
      };
    }

    const usageResult = await client.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM session_personas
       WHERE persona_id = $1`,
      [personaId],
    );
    const affectedSessions = usageResult.rows[0]?.count ?? 0;

    if (affectedSessions > 0) {
      await client.query("ROLLBACK");
      return {
        deleted: false,
        blockedBySessions: true,
        affectedSessions,
      };
    }

    await client.query(
      `UPDATE personas
       SET is_active = FALSE, updated_at = NOW()
       WHERE id = $1`,
      [personaId],
    );

    await client.query("COMMIT");
    return {
      deleted: true,
      blockedBySessions: false,
      affectedSessions: 0,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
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
