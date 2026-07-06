import { NextResponse } from "next/server";

import { buildFolderTree, createFolder, listFolders } from "@/lib/folders";

/**
 * List all persona folders as a flat list and nested tree.
 */
export async function GET() {
  try {
    const folders = await listFolders();
    return NextResponse.json({
      folders,
      tree: buildFolderTree(folders),
    });
  } catch (error) {
    console.error("Failed to list folders:", error);
    return NextResponse.json(
      { error: "Failed to load folders" },
      { status: 500 },
    );
  }
}

/**
 * Create a folder at the root or under a parent folder.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      parentId?: number | null;
    };

    const name = body.name?.trim() ?? "";
    if (!name) {
      return NextResponse.json(
        { error: "Folder name is required" },
        { status: 400 },
      );
    }

    // Coerce parentId — JSON may carry BIGINT folder ids as strings from the client.
    let parentId: number | null = body.parentId ?? null;
    if (parentId != null) {
      parentId = Number(parentId);
      if (!Number.isInteger(parentId) || parentId < 1) {
        return NextResponse.json(
          { error: "Invalid parent folder id" },
          { status: 400 },
        );
      }
    }

    const folder = await createFolder({ name, parent_id: parentId });
    return NextResponse.json({ folder }, { status: 201 });
  } catch (error) {
    console.error("Failed to create folder:", error);

    const message =
      error instanceof Error ? error.message : "Failed to create folder";

    if (
      message.includes("required") ||
      message.includes("not found") ||
      message.includes("already exists")
    ) {
      return NextResponse.json({ error: message }, { status: 400 });
    }

    return NextResponse.json(
      { error: "Failed to create folder" },
      { status: 500 },
    );
  }
}
