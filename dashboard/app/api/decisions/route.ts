import { NextResponse } from "next/server";

import { fetchDecisions } from "@/lib/server/data";

export const dynamic = "force-dynamic";

export async function GET() {
  const { decisions, error } = await fetchDecisions();
  return NextResponse.json({ decisions, error });
}
