import { NextResponse } from "next/server";

import { parsePositiveIntId } from "@/lib/api-validation";
import { deleteTag } from "@/lib/tags";

/** Delete a tag by id. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const tagId = parsePositiveIntId(id);
    if (tagId === null) {
      return NextResponse.json({ error: "Invalid tag id" }, { status: 400 });
    }

    const deleted = await deleteTag(tagId);
    if (!deleted) {
      return NextResponse.json({ error: "Tag not found" }, { status: 404 });
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Failed to delete tag:", error);
    return NextResponse.json(
      { error: "Failed to delete tag" },
      { status: 500 },
    );
  }
}
