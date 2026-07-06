import { NextResponse } from "next/server";

import { deleteFolder, getFolderById } from "@/lib/folders";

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
 * Delete a folder and its subfolders. Personas in deleted folders become unfiled.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const folderId = Number(id);

    if (Number.isNaN(folderId)) {
      return NextResponse.json({ error: "Invalid folder id" }, { status: 400 });
    }

    const deleted = await deleteFolder(folderId);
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
