import { getPool } from "@/lib/db";
import type { PoolClient } from "pg";
import type {
  CreatePersonaFolderInput,
  DeletePersonaFolderOptions,
  PersonaFolder,
  PersonaFolderTreeNode,
  UpdatePersonaFolderInput,
} from "@/lib/types";

/**
 * Coerce BIGINT columns from node-pg into JavaScript numbers for API and UI use.
 *
 * Why: pg returns BIGINT as strings; strict integer checks and === comparisons fail otherwise.
 * How: Number() on id and parent_id after each read (safe for typical folder id magnitudes).
 */
function normalizeFolder(folder: PersonaFolder): PersonaFolder {
  return {
    ...folder,
    id: Number(folder.id),
    parent_id: folder.parent_id != null ? Number(folder.parent_id) : null,
  };
}

const FOLDER_COLUMNS = `id, name, parent_id, created_at, updated_at`;

/**
 * Load all folders ordered for stable tree construction.
 */
export async function listFolders(): Promise<PersonaFolder[]> {
  const result = await getPool().query<PersonaFolder>(
    `SELECT ${FOLDER_COLUMNS}
     FROM persona_folders
     ORDER BY name ASC`,
  );

  return result.rows.map(normalizeFolder);
}

/**
 * Build a nested folder tree from a flat list.
 *
 * Why: UI sidebar and pickers need hierarchy without recursive SQL.
 * How: Index by id, attach each node to its parent's children array.
 */
export function buildFolderTree(folders: PersonaFolder[]): PersonaFolderTreeNode[] {
  const nodes = new Map<number, PersonaFolderTreeNode>();

  for (const folder of folders) {
    nodes.set(folder.id, { ...folder, children: [] });
  }

  const roots: PersonaFolderTreeNode[] = [];

  for (const folder of folders) {
    const node = nodes.get(folder.id);
    if (!node) {
      continue;
    }

    if (folder.parent_id == null) {
      roots.push(node);
      continue;
    }

    const parent = nodes.get(folder.parent_id);
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  function sortChildren(node: PersonaFolderTreeNode) {
    node.children.sort((a, b) => a.name.localeCompare(b.name));
    for (const child of node.children) {
      sortChildren(child);
    }
  }

  roots.sort((a, b) => a.name.localeCompare(b.name));
  for (const root of roots) {
    sortChildren(root);
  }

  return roots;
}

/**
 * Fetch one folder by id for validation and detail views.
 */
export async function getFolderById(id: number): Promise<PersonaFolder | null> {
  const result = await getPool().query<PersonaFolder>(
    `SELECT ${FOLDER_COLUMNS} FROM persona_folders WHERE id = $1`,
    [id],
  );

  const row = result.rows[0];
  return row ? normalizeFolder(row) : null;
}

/**
 * Create a folder at the root or under an existing parent.
 *
 * Why: Researchers organize cohorts by project, segment, or study wave.
 * How: Inserts row; unique indexes enforce sibling name uniqueness.
 */
export async function createFolder(
  input: CreatePersonaFolderInput,
): Promise<PersonaFolder> {
  const name = input.name.trim();
  if (!name) {
    throw new Error("Folder name is required");
  }

  const parentId = input.parent_id ?? null;
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    if (parentId != null) {
      // Lock the parent so a delete of that folder waits until this insert
      // commits and then sees the new child in its subtree.
      const parent = await client.query<{ id: number }>(
        `SELECT id FROM persona_folders WHERE id = $1 FOR UPDATE`,
        [parentId],
      );
      if (!parent.rows[0]) {
        throw new Error("Parent folder not found");
      }
    }

    const result = await client.query<PersonaFolder>(
      `INSERT INTO persona_folders (name, parent_id)
       VALUES ($1, $2)
       RETURNING ${FOLDER_COLUMNS}`,
      [name, parentId],
    );
    await client.query("COMMIT");
    return normalizeFolder(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code: string }).code === "23505"
    ) {
      throw new Error("A folder with this name already exists here");
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Rename a folder while keeping its place in the hierarchy.
 *
 * Why: Researchers refine cohort labels as studies evolve.
 * How: Updates name only; sibling unique indexes enforce collisions.
 */
export async function updateFolder(
  folderId: number,
  input: UpdatePersonaFolderInput,
): Promise<PersonaFolder | null> {
  const name = input.name.trim();
  if (!name) {
    throw new Error("Folder name is required");
  }

  const existing = await getFolderById(folderId);
  if (!existing) {
    return null;
  }

  try {
    const result = await getPool().query<PersonaFolder>(
      `UPDATE persona_folders
       SET name = $2, updated_at = NOW()
       WHERE id = $1
       RETURNING ${FOLDER_COLUMNS}`,
      [folderId, name],
    );

    return normalizeFolder(result.rows[0]);
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code: string }).code === "23505"
    ) {
      throw new Error("A folder with this name already exists here");
    }
    throw error;
  }
}

/**
 * Collect folder ids for a folder and all of its descendants.
 *
 * Why: Delete and persona moves operate on the whole subtree, not one row.
 * How: Recursive CTE walks parent_id links downward from the target folder.
 */
async function getFolderSubtreeIds(
  folderId: number,
  executor: Pick<PoolClient, "query"> = getPool(),
): Promise<number[]> {
  const result = await executor.query<{ id: number }>(
    `WITH RECURSIVE subtree AS (
       SELECT id
       FROM persona_folders
       WHERE id = $1
       UNION ALL
       SELECT child.id
       FROM persona_folders child
       INNER JOIN subtree parent ON child.parent_id = parent.id
     )
     SELECT id FROM subtree`,
    [folderId],
  );

  return result.rows.map((row) => Number(row.id));
}

/**
 * Delete a folder and its subfolders (CASCADE).
 *
 * Why: Folder removal should optionally remove or preserve personas filed inside.
 * How: In one transaction, either soft-deletes personas in the subtree or moves
 * them to the deleted folder's parent (unfiled when already at the root), then
 * deletes the folder row so child folders cascade away.
 */
export async function deleteFolder(
  folderId: number,
  options: DeletePersonaFolderOptions = { deletePersonas: false },
): Promise<boolean> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const folderResult = await client.query<PersonaFolder>(
      `SELECT ${FOLDER_COLUMNS}
       FROM persona_folders
       WHERE id = $1
       FOR UPDATE`,
      [folderId],
    );
    const folder = folderResult.rows[0]
      ? normalizeFolder(folderResult.rows[0])
      : null;
    if (!folder) {
      await client.query("ROLLBACK");
      return false;
    }

    // Re-read after locking until no new child can appear. Inserts lock the
    // parent FOR UPDATE, so once every known folder is locked the subtree is stable.
    let subtreeIds = await getFolderSubtreeIds(folderId, client);
    for (;;) {
      await client.query(
        `SELECT id FROM persona_folders WHERE id = ANY($1::bigint[]) FOR UPDATE`,
        [subtreeIds],
      );
      const lockedIds = await getFolderSubtreeIds(folderId, client);
      const sameSize = lockedIds.length === subtreeIds.length;
      const sameMembers = lockedIds.every((id) => subtreeIds.includes(id));
      subtreeIds = lockedIds;
      if (sameSize && sameMembers) break;
    }

    if (options.deletePersonas) {
      // Never soft-delete personas that belong to an existing study.
      await client.query(
        `UPDATE personas
         SET is_active = FALSE, updated_at = NOW()
         WHERE is_active = TRUE
           AND folder_id = ANY($1::bigint[])
           AND NOT EXISTS (
             SELECT 1
             FROM session_personas
             WHERE session_personas.persona_id = personas.id
           )`,
        [subtreeIds],
      );
    } else {
      await client.query(
        `UPDATE personas
         SET folder_id = $2, updated_at = NOW()
         WHERE is_active = TRUE
           AND folder_id = ANY($1::bigint[])`,
        [subtreeIds, folder.parent_id],
      );
    }

    const deleteResult = await client.query<{ id: number }>(
      `DELETE FROM persona_folders WHERE id = $1 RETURNING id`,
      [folderId],
    );

    await client.query("COMMIT");

    return deleteResult.rowCount !== null && deleteResult.rowCount > 0;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Flatten a folder tree into options for a select, with indentation by depth.
 */
export function flattenFolderTree(
  nodes: PersonaFolderTreeNode[],
  depth = 0,
): Array<{ folder: PersonaFolder; depth: number }> {
  const flat: Array<{ folder: PersonaFolder; depth: number }> = [];

  for (const node of nodes) {
    flat.push({ folder: node, depth });
    flat.push(...flattenFolderTree(node.children, depth + 1));
  }

  return flat;
}
