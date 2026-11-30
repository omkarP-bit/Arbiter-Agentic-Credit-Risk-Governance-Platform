import { NextResponse } from "next/server";

import { fetchDrift } from "@/lib/server/data";

export const dynamic = "force-dynamic";

export async function GET() {
  const { snapshots, error } = await fetchDrift();
  return NextResponse.json({ snapshots, error });
}
