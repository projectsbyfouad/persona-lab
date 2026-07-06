import { getPool } from "@/lib/db";
import type {
  CreatePersonaFolderInput,
  PersonaFolder,
  PersonaFolderTreeNode,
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

/**
 * Load all folders ordered for stable tree construction.
 */
export async function listFolders(): Promise<PersonaFolder[]> {
  const result = await getPool().query<PersonaFolder>(
    `SELECT *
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
    `SELECT * FROM persona_folders WHERE id = $1`,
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

  if (parentId != null) {
    const parent = await getFolderById(parentId);
    if (!parent) {
      throw new Error("Parent folder not found");
    }
  }

  try {
    const result = await getPool().query<PersonaFolder>(
      `INSERT INTO persona_folders (name, parent_id)
       VALUES ($1, $2)
       RETURNING *`,
      [name, parentId],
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
 * Delete a folder and its subfolders (CASCADE). Personas in deleted folders become unfiled.
 */
export async function deleteFolder(folderId: number): Promise<boolean> {
  const result = await getPool().query<{ id: number }>(
    `DELETE FROM persona_folders WHERE id = $1 RETURNING id`,
    [folderId],
  );

  return result.rowCount !== null && result.rowCount > 0;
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
