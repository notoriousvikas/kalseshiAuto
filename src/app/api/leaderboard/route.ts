import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  autoName: string;
  mode: "sawaari_challenge" | "kalesh_race" | "free_roam" | "passenger_showdown" | "dash_race";
  score: number;
  ridesCompleted: number;
  createdAt: string;
}

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "leaderboard.json");

async function readEntries(): Promise<LeaderboardEntry[]> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeEntries(entries: LeaderboardEntry[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(entries, null, 2), "utf8");
}

export async function GET() {
  const entries = await readEntries();
  const sorted = [...entries].sort((a, b) => b.score - a.score).slice(0, 20);
  const mongoConfigured = Boolean(process.env.MONGODB_URI);

  return NextResponse.json({
    entries: sorted,
    storage: mongoConfigured ? "mongodb_configured_local_fallback" : "local_json",
    mongoConfigured,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const playerName = String(body.playerName || "Babu Bhaiya").slice(0, 24);
    const autoName = String(body.autoName || "Babu Bhaiya Express").slice(0, 28);
    const validModes = new Set([
      "sawaari_challenge",
      "kalesh_race",
      "free_roam",
      "passenger_showdown",
      "dash_race",
    ]);
    const mode = (validModes.has(body.mode) ? body.mode : "free_roam") as LeaderboardEntry["mode"];
    const score = Math.max(0, Math.round(Number(body.score) || 0));
    const ridesCompleted = Math.max(0, Math.round(Number(body.ridesCompleted) || 0));

    if (score <= 0) {
      return NextResponse.json({ ok: false, error: "Score must be > 0" }, { status: 400 });
    }

    const entries = await readEntries();
    const entry: LeaderboardEntry = {
      id: `lb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      playerName,
      autoName,
      mode,
      score,
      ridesCompleted,
      createdAt: new Date().toISOString(),
    };
    entries.push(entry);
    entries.sort((a, b) => b.score - a.score);
    await writeEntries(entries.slice(0, 50));

    return NextResponse.json({ ok: true, entry });
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }
}
