import { NextResponse } from "next/server";

import { listPersonas } from "@/lib/personas";

export async function GET() {
  try {
    const personas = await listPersonas();
    return NextResponse.json({ personas });
  } catch (error) {
    console.error("Failed to list personas:", error);
    return NextResponse.json(
      { error: "Failed to load personas" },
      { status: 500 },
    );
  }
}
