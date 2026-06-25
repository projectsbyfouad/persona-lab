import { NextResponse } from "next/server";

import { deletePersona, getPersonaById } from "@/lib/personas";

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
