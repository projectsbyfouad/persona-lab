import { NextResponse } from "next/server";

import { deleteFolder, getFolderById, updateFolder } from "@/lib/folders";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const folderId = Number(id);

    if (Number.isNaN(folderId)) {
      return NextResponse.json({ error: "Invalid folder id" }, { status: 400 });
    }

    const folder = await getFolderById(folderId);
    if (!folder) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

    return NextResponse.json({ folder });
  } catch (error) {
    console.error("Failed to load folder:", error);
    return NextResponse.json(
      { error: "Failed to load folder" },
      { status: 500 },
    );
  }
}

/**
 * Rename a folder.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const folderId = Number(id);

    if (Number.isNaN(folderId)) {
      return NextResponse.json({ error: "Invalid folder id" }, { status: 400 });
    }

    const body = await request.json();
    const name = typeof body.name === "string" ? body.name : "";

    const folder = await updateFolder(folderId, { name });
    if (!folder) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

    return NextResponse.json({ folder });
  } catch (error) {
    if (error instanceof Error && error.message) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    console.error("Failed to update folder:", error);
    return NextResponse.json(
      { error: "Failed to update folder" },
      { status: 500 },
    );
  }
}

/**
 * Delete a folder and its subfolders.
 *
 * Body: { deletePersonas?: boolean } — when true, soft-deletes personas in the
 * subtree; otherwise moves them to the deleted folder's parent (unfiled at root).
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const folderId = Number(id);

    if (Number.isNaN(folderId)) {
      return NextResponse.json({ error: "Invalid folder id" }, { status: 400 });
    }

    let deletePersonas = false;
    try {
      const body = await request.json();
      deletePersonas = body.deletePersonas === true;
    } catch {
      // No body is fine — default keeps personas and reparents them.
    }

    const deleted = await deleteFolder(folderId, { deletePersonas });
    if (!deleted) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete folder:", error);
    return NextResponse.json(
      { error: "Failed to delete folder" },
      { status: 500 },
    );
  }
}
