/**
 * Persona tag data access and assignment helpers.
 *
 * Why: Tags provide flat, many-to-many manual organization for personas across
 * the library, bulk generation, and research session pickers.
 */
import { query, withTransaction } from "./db";
import type { PersonaTag } from "./types";

interface TagRow {
  id: string | number;
  name: string;
  created_at: Date | string;
}

function normalizeTag(row: TagRow): PersonaTag {
  return {
    id: Number(row.id),
    name: row.name,
    created_at:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
  };
}

/** List all tags ordered alphabetically (case-insensitive). */
export async function listTags(): Promise<PersonaTag[]> {
  const result = await query<TagRow>(
    `SELECT id, name, created_at
     FROM tags
     ORDER BY LOWER(name) ASC, id ASC`,
  );
  return result.rows.map(normalizeTag);
}

/**
 * Create a tag or return the existing tag if a case-insensitive match exists.
 *
 * Why: Prevents duplicate tags like "Healthcare" and "healthcare" while keeping
 * inline tag creation smooth in the UI.
 */
export async function createTag(rawName: string): Promise<PersonaTag> {
  const name = rawName.trim();
  if (!name) {
    throw new Error("Tag name is required");
  }
  if (name.length > 50) {
    throw new Error("Tag name must be 50 characters or fewer");
  }

  const existing = await query<TagRow>(
    `SELECT id, name, created_at
     FROM tags
     WHERE LOWER(name) = LOWER($1)
     LIMIT 1`,
    [name],
  );
  if (existing.rows[0]) {
    return normalizeTag(existing.rows[0]);
  }

  const inserted = await query<TagRow>(
    `INSERT INTO tags (name)
     VALUES ($1)
     RETURNING id, name, created_at`,
    [name],
  );
  return normalizeTag(inserted.rows[0]);
}

/** Delete a tag by id. Persona associations are removed via ON DELETE CASCADE. */
export async function deleteTag(id: number): Promise<boolean> {
  const result = await query(`DELETE FROM tags WHERE id = $1`, [id]);
  return (result.rowCount ?? 0) > 0;
}

/**
 * Replace all tags assigned to a persona.
 *
 * Why: Manual tag assignment in the UI submits the complete desired tag set.
 * How: Runs inside a transaction to delete old links and insert the new ones.
 */
export async function setPersonaTags(
  personaId: number,
  tagIds: number[],
): Promise<PersonaTag[]> {
  const uniqueTagIds = Array.from(
    new Set(tagIds.filter((id) => Number.isInteger(id) && id > 0)),
  );

  return withTransaction(async (client) => {
    const personaCheck = await client.query(
      `SELECT id FROM personas WHERE id = $1`,
      [personaId],
    );
    if (personaCheck.rowCount === 0) {
      throw new Error("Persona not found");
    }

    await client.query(`DELETE FROM persona_tags WHERE persona_id = $1`, [
      personaId,
    ]);

    if (uniqueTagIds.length > 0) {
      await client.query(
        `INSERT INTO persona_tags (persona_id, tag_id)
         SELECT $1, id FROM tags WHERE id = ANY($2::bigint[])
         ON CONFLICT (persona_id, tag_id) DO NOTHING`,
        [personaId, uniqueTagIds],
      );
    }

    const result = await client.query<TagRow>(
      `SELECT t.id, t.name, t.created_at
       FROM tags t
       INNER JOIN persona_tags pt ON pt.tag_id = t.id
       WHERE pt.persona_id = $1
       ORDER BY LOWER(t.name) ASC, t.id ASC`,
      [personaId],
    );
    return result.rows.map(normalizeTag);
  });
}
