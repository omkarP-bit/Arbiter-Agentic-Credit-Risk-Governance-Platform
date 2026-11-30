import { NextResponse } from "next/server";

import { fetchModels } from "@/lib/server/data";

export const dynamic = "force-dynamic";

export async function GET() {
  const { models, error } = await fetchModels();
  return NextResponse.json({ models, error });
}
