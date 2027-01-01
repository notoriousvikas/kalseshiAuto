/**
 * Shared Authoritative State & Bot Profiles for Passenger Showdown and Dash Race.
 * Single source of truth shared between physics, AI bots, player, HUD, minimap, and summary.
 */
import type { CharacterId } from "@/game/characters/characterCatalog";
import type { VehicleCustomization } from "@/types/game";
import type { CompetitiveArenaId } from "./arenas";
import { DASH_RACE_CHECKPOINTS, SHOWDOWN_STOPS } from "./roadGraph";

export type BotDrivingStyle = "aggressive" | "balanced" | "cautious" | "tactical";

export type BotBehaviorState =
  | "countdown"
  | "seek_pickup"
  | "deliver"
  | "intercept"
  | "snatch"
  | "defend"
  | "race"
  | "recover";

export interface BotProfile {
  id: string;
  name: string;
  style: BotDrivingStyle;
  driverCharId: CharacterId;
  bodyColor: string;
  roofColor: string;
  accentHex: string;
  // Behavioral differences only (NO hidden speed boosts — same VEHICLE_BASE_STATS limits!)
  reactionSec: number;
  cornerCaution: number; // 0.6..0.95 speed ratio when turning sharply
  snatchEagerness: number; // How readily bot pursues rival carrier
  evadeBias: number; // How strongly bot routes around rivals while carrying
  customization: VehicleCustomization;
}

function makeBotCust(name: string, bodyColor: string, roofColor: string): VehicleCustomization {
  return {
    name,
    bodyColor,
    roofColor,
    wheelStyle: "sport",
    hornType: "classic_peep",
    sticker: "horn_ok_please",
    accessory: "taxi_top",
  };
}

export const COMPETITIVE_BOTS: BotProfile[] = [
  {
    id: "bot-raju",
    name: "Raju",
    style: "aggressive",
    driverCharId: "raju",
    bodyColor: "#DC2626",
    roofColor: "#111827",
    accentHex: "#EF4444",
    reactionSec: 0.45,
    cornerCaution: 0.88,
    snatchEagerness: 1.0,
    evadeBias: 0.25,
    customization: makeBotCust("Raju", "#DC2626", "#111827"),
  },
  {
    id: "bot-bunty",
    name: "Bunty",
    style: "balanced",
    driverCharId: "babu",
    bodyColor: "#0284C7",
    roofColor: "#FACC15",
    accentHex: "#38BDF8",
    reactionSec: 0.72,
    cornerCaution: 0.76,
    snatchEagerness: 0.78,
    evadeBias: 0.55,
    customization: makeBotCust("Bunty", "#0284C7", "#FACC15"),
  },
  {
    id: "bot-meera",
    name: "Meera",
    style: "cautious",
    driverCharId: "priya",
    bodyColor: "#DB2777",
    roofColor: "#F8FAFC",
    accentHex: "#F472B6",
    reactionSec: 0.92,
    cornerCaution: 0.64,
    snatchEagerness: 0.55,
    evadeBias: 0.82,
    customization: makeBotCust("Meera", "#DB2777", "#F8FAFC"),
  },
  {
    id: "bot-vikram",
    name: "Vikram",
    style: "tactical",
    driverCharId: "vikram",
    bodyColor: "#7C3AED",
    roofColor: "#FACC15",
    accentHex: "#A78BFA",
    reactionSec: 0.58,
    cornerCaution: 0.8,
    snatchEagerness: 0.92,
    evadeBias: 0.9,
    customization: makeBotCust("Vikram", "#7C3AED", "#FACC15"),
  },
];

export const SHOWDOWN_DURATION_SEC = 180;
export const SHOWDOWN_PROTECTION_SEC = 5.0;
export const SHOWDOWN_SNATCH_DURATION_SEC = 1.5;
export const SHOWDOWN_SAFE_PICKUP_SPEED_MS = 6.4; // ~23 km/h — must slow down safely to board
export const SHOWDOWN_RESPAWN_DELAY_SEC = 2.6;
export const COUNTDOWN_SECONDS = 3.2;
export const DASH_RACE_TIMEOUT_SEC = 240;

export interface CompetitorSnapshot {
  id: string;
  name: string;
  accentHex: string;
  isPlayer: boolean;
  style?: BotDrivingStyle;
  state: BotBehaviorState;
  x: number;
  z: number;
  yaw: number;
  speedKmh: number;
  // Showdown stats
  earnings: number;
  deliveries: number;
  snatches: number;
  // Dash Race stats
  cpIdx: number;
  routeRemaining: number;
  finishTimeSec: number | null;
}

export type PassengerStatus = "spawning" | "waiting" | "onboard" | "delivered";

export interface SnatchSnapshot {
  attackerId: string;
  attackerName: string;
  targetId: string;
  targetName: string;
  progress: number; // 0..1
  blockedByWall: boolean;
}

export interface CompetitiveSnapshot {
  active: boolean;
  mode: "passenger_showdown" | "dash_race" | null;
  arenaId: CompetitiveArenaId;
  arenaLabel: string;
  arenaLoading: boolean;
  countdown: number; // >0 locks all 5 autos before GO!
  timeRemaining: number;
  elapsed: number;
  // Shared Showdown passenger state (strictly one passenger at a time!)
  passengerStatus: PassengerStatus;
  passengerName: string;
  passengerFare: number;
  passengerCharId: CharacterId;
  pickupPos: [number, number, number];
  pickupLabel: string;
  dropoffPos: [number, number, number];
  dropoffLabel: string;
  carrierId: string | null;
  carrierName: string | null;
  protectionRemaining: number;
  snatch: SnatchSnapshot | null;
  eventMessage: string | null;
  // Competitors (all 5 sorted by mode rank!)
  competitors: CompetitorSnapshot[];
  // Config echoed to HUD
  pickupRadius: number;
  snatchRadius: number;
  // Dash Race specific
  totalCheckpoints: number;
  playerRank: number;
  playerNextCp: number;
  nextCpLabel: string;
  nextCpPos: [number, number, number];
  playerDistToFinish: number;
  matchFinished: boolean;
}

export function createEmptySnapshot(): CompetitiveSnapshot {
  return {
    active: false,
    mode: null,
    arenaId: "south_hub",
    arenaLabel: "South City Hub",
    arenaLoading: false,
    countdown: 0,
    timeRemaining: SHOWDOWN_DURATION_SEC,
    elapsed: 0,
    passengerStatus: "spawning",
    passengerName: "",
    passengerFare: 150,
    passengerCharId: "babu",
    pickupPos: SHOWDOWN_STOPS[0].pos,
    pickupLabel: SHOWDOWN_STOPS[0].label,
    dropoffPos: SHOWDOWN_STOPS[1].pos,
    dropoffLabel: SHOWDOWN_STOPS[1].label,
    carrierId: null,
    carrierName: null,
    protectionRemaining: 0,
    snatch: null,
    eventMessage: null,
    competitors: [],
    pickupRadius: 3.0,
    snatchRadius: 4.0,
    totalCheckpoints: DASH_RACE_CHECKPOINTS.length,
    playerRank: 1,
    playerNextCp: 0,
    nextCpLabel: DASH_RACE_CHECKPOINTS[0].label,
    nextCpPos: DASH_RACE_CHECKPOINTS[0].pos,
    playerDistToFinish: 0,
    matchFinished: false,
  };
}

/** High-frequency mutable ref read inside physics/AI/cameras without causing per-frame React re-renders */
export const competitiveRef: {
  countdownActive: boolean;
  pendingPlayerSpawn: { pos: [number, number, number]; yaw: number } | null;
  playerLive: { x: number; y: number; z: number; yaw: number; speedMs: number };
  snapshot: CompetitiveSnapshot;
} = {
  countdownActive: false,
  pendingPlayerSpawn: null,
  playerLive: { x: 3.4, y: 0.08, z: -10, yaw: Math.PI, speedMs: 0 },
  snapshot: createEmptySnapshot(),
};

/** Pure helper: verify if a snatch attempt is legally allowed (distance, protection, LOS, status) */
export function canSnatchAttempt(params: {
  passengerStatus: PassengerStatus;
  carrierId: string | null;
  attackerId: string;
  protectionRemaining: number;
  distMeters: number;
  deltaY: number;
  snatchRadius: number;
  losBlocked: boolean;
}): boolean {
  if (params.passengerStatus !== "onboard") return false;
  if (!params.carrierId || params.carrierId === params.attackerId) return false;
  if (params.protectionRemaining > 0) return false;
  if (params.distMeters > params.snatchRadius) return false;
  if (Math.abs(params.deltaY) > 1.5) return false;
  if (params.losBlocked) return false;
  return true;
}

/** Pure helper: verify if an auto may board the shared waiting passenger */
export function canBoardPassenger(params: {
  passengerStatus: PassengerStatus;
  distMeters: number;
  speedMs: number;
  pickupRadius: number;
  safeSpeedMs?: number;
}): boolean {
  if (params.passengerStatus !== "waiting") return false;
  if (params.distMeters > params.pickupRadius) return false;
  const maxSpd = params.safeSpeedMs ?? SHOWDOWN_SAFE_PICKUP_SPEED_MS;
  return params.speedMs <= maxSpd;
}
