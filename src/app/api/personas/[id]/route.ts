import { NextResponse } from "next/server";

import { deletePersona, getPersonaById, movePersonaToFolder } from "@/lib/personas";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const personaId = Number(id);

    if (Number.isNaN(personaId)) {
      return NextResponse.json({ error: "Invalid persona id" }, { status: 400 });
    }

    const persona = await getPersonaById(personaId);
    if (!persona) {
      return NextResponse.json({ error: "Persona not found" }, { status: 404 });
    }

    return NextResponse.json({ persona });
  } catch (error) {
    console.error("Failed to load persona:", error);
    return NextResponse.json(
      { error: "Failed to load persona" },
      { status: 500 },
    );
  }
}

/**
 * Update persona fields — currently supports moving between folders.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const personaId = Number(id);

    if (Number.isNaN(personaId)) {
      return NextResponse.json({ error: "Invalid persona id" }, { status: 400 });
    }

    const body = (await request.json()) as { folderId?: number | null };

    if (!("folderId" in body)) {
      return NextResponse.json(
        { error: "folderId is required" },
        { status: 400 },
      );
    }

    const folderId = body.folderId ?? null;

    if (
      folderId != null &&
      (!Number.isInteger(folderId) || folderId < 1)
    ) {
      return NextResponse.json(
        { error: "Invalid folder id" },
        { status: 400 },
      );
    }

    const persona = await movePersonaToFolder(personaId, folderId);
    if (!persona) {
      return NextResponse.json({ error: "Persona not found" }, { status: 404 });
    }

    return NextResponse.json({ persona });
  } catch (error) {
    console.error("Failed to update persona:", error);

    const message =
      error instanceof Error ? error.message : "Failed to update persona";

    if (message.includes("not found")) {
      return NextResponse.json({ error: message }, { status: 400 });
    }

    return NextResponse.json(
      { error: "Failed to update persona" },
      { status: 500 },
    );
  }
}

/**
 * Soft-delete a persona from the library.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const personaId = Number(id);

    if (Number.isNaN(personaId)) {
      return NextResponse.json({ error: "Invalid persona id" }, { status: 400 });
    }

    const deleted = await deletePersona(personaId);
    if (!deleted) {
      return NextResponse.json({ error: "Persona not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete persona:", error);
    return NextResponse.json(
      { error: "Failed to delete persona" },
      { status: 500 },
    );
  }
}
