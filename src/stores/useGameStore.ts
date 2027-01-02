import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  ActiveRide,
  CameraMode,
  GameMode,
  GameScreen,
  GameSettings,
  PlatformId,
  RideRequest,
  SubtitleItem,
  VehicleCustomization,
  VehicleDamage,
  VehicleTelemetry,
  VehicleUpgrades,
} from "@/types/game";
import { SAWAARI_CHALLENGE_DURATION, VEHICLE_BASE_STATS } from "@/game/config/constants";
import { CharacterId } from "@/game/characters/characterCatalog";
import { LANDMARK_STOPS, PASSENGER_NAMES, PLATFORMS } from "@/game/config/platforms";
import { memeAudioEngine } from "@/game/audio/memeAudioEngine";
import {
  CompetitiveSnapshot,
  competitiveRef,
  createEmptySnapshot,
} from "@/game/competitive/matchTypes";
import { getCachedArenaGraph, getArenaMeta, CompetitiveArenaId } from "@/game/competitive/arenas";

export interface RideBonusSummary {
  fare: number;
  baseFare: number;
  surgeMultiplier: number;
  rating: number;
  fastBonus: number;
  cleanBonus: number;
  streakBonus: number;
  kaleshBonus: number;
  total: number;
  platform: PlatformId;
  passengerName: string;
}

export interface RaceStandingEntry {
  id: string;
  name: string;
  timeSec: number | null;
  progressScore: number;
  isPlayer: boolean;
}

interface GameState {
  // Navigation & Lifecycle
  screen: GameScreen;
  mode: GameMode;
  activeModal: "none" | "garage" | "characters" | "settings" | "how_to_play" | "multiplayer" | "map" | "leaderboard";
  runId: number;
  isLoaded: boolean;
  loadProgress: number;

  // Economy & Score
  money: number;
  sessionEarnings: number;
  ridesCompleted: number;
  streak: number;
  timeRemaining: number;

  // Camera & Chaos
  cameraMode: CameraMode;
  collisionShake: number;
  crashCamTimer: number;
  kaleshMeter: number; // 0..100

  // On-Foot Exploration
  isOnFoot: boolean;
  footPosition: [number, number, number];
  footNotice: string | null;
  onFootStamina: number;
  isCrouching: boolean;
  selectedCharacter: CharacterId;
  aiDebugOpen: boolean;
  devTelemetryOpen: boolean;
  showColliderWireframes: boolean;
  pendingTeleport: { pos: [number, number, number]; yaw: number } | null;

  // Vehicle Damage
  damage: VehicleDamage;

  // Ride Booking Ecosystem
  raceCheckpointIndex: number;
  raceElapsed: number;
  racePosition: number; // 1..4
  racePrize: number;
  raceStandings: RaceStandingEntry[];
  failureReason: null | "race_timeout" | "showdown_end" | "dash_finish" | "dash_timeout";
  competitiveSnapshot: CompetitiveSnapshot;
  // Discoverable Delhi Landmarks & Events
  discoveredLandmarks: string[];
  lastDiscoveredName: string | null;
  activeMemeEvent: { kind: "cow" | "baraat" | "vip"; pos: [number, number, number]; label: string } | null;
  pendingRequest: RideRequest | null;
  activeRide: ActiveRide | null;
  subtitle: SubtitleItem | null;
  lastBonusSummary: RideBonusSummary | null;

  // Telemetry
  telemetry: VehicleTelemetry;

  // Customization & Upgrades (persisted)
  customization: VehicleCustomization;
  upgrades: VehicleUpgrades;
  settings: GameSettings;

  // Actions
  setScreen: (screen: GameScreen) => void;
  setActiveModal: (modal: GameState["activeModal"]) => void;
  startGame: (mode: GameMode) => void;
  restartGame: () => void;
  resumeGame: () => void;
  pauseGame: () => void;
  returnToMenu: () => void;
  cycleCamera: () => void;
  setCameraMode: (mode: CameraMode) => void;
  triggerCollisionShake: (intensity: number) => void;
  decayCollisionShake: (delta: number) => void;
  updateTelemetry: (partial: Partial<VehicleTelemetry>) => void;
  setLoadProgress: (progress: number) => void;
  setLoaded: (loaded: boolean) => void;
  addMoney: (amount: number) => void;
  tickTimer: (delta: number) => void;
  updateCustomization: (partial: Partial<VehicleCustomization>) => void;
  updateSettings: (partial: Partial<GameSettings>) => void;
  upgradeStat: (stat: keyof VehicleUpgrades, cost: number) => boolean;

  // Ride Booking & Kalesh Actions
  spawnRideRequest: () => void;
  acceptRideRequest: () => void;
  rejectRideRequest: (expired?: boolean) => void;
  pickupPassenger: () => void;
  completeDropoff: () => void;
  registerRideCollision: () => void;
  penalizeRideRating: (amount: number) => void;
  applyVehicleDamage: (impactSpeedMs: number) => void;
  repairVehicle: (cost: number) => boolean;
  triggerCrashCam: (duration: number) => void;
  tickCrashCam: (delta: number) => void;
  addKalesh: (amount: number) => void;
  decayKalesh: (delta: number) => void;
  setSubtitle: (item: SubtitleItem | null) => void;
  clearBonusSummary: () => void;
  // Kalesh Race State
  advanceRaceCheckpoint: () => void;
  setRacePosition: (pos: number) => void;
  setRaceStandings: (standings: RaceStandingEntry[]) => void;
  setCompetitiveSnapshot: (snap: CompetitiveSnapshot) => void;
  discoverLandmark: (id: string, label: string) => void;
  clearLastDiscovered: () => void;
  setActiveMemeEvent: (ev: GameState["activeMemeEvent"]) => void;
  setOnFoot: (onFoot: boolean, pos?: [number, number, number]) => void;
  setFootNotice: (msg: string | null) => void;
  setOnFootStamina: (stamina: number) => void;
  setCrouching: (crouching: boolean) => void;
  setSelectedCharacter: (id: CharacterId) => void;
  healVehicle: (amount: number, cost: number) => boolean;
  resetProgress: () => void;
  toggleAiDebug: () => void;
  toggleDevTelemetry: () => void;
  toggleColliderWireframes: () => void;
  requestTeleport: (pos: [number, number, number], yaw: number) => void;
  clearTeleport: () => void;
}

const DEFAULT_TELEMETRY: VehicleTelemetry = {
  speedKmh: 0,
  gear: "N",
  nitro: 100,
  isNitroActive: false,
  isBraking: false,
  isHonking: false,
  steerAngle: 0,
  position: VEHICLE_BASE_STATS.spawnPosition,
  rotationY: VEHICLE_BASE_STATS.spawnRotationY,
  district: "commercial",
  surface: "asphalt",
  isDrifting: false,
  isTipped: false,
};

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => ({
      screen: "menu",
      mode: "free_roam",
      activeModal: "none",
      runId: 1,
      isLoaded: false,
      loadProgress: 0,

      money: 500,
      sessionEarnings: 0,
      ridesCompleted: 0,
      streak: 0,
      timeRemaining: SAWAARI_CHALLENGE_DURATION,

      cameraMode: "menu",
      collisionShake: 0,
      crashCamTimer: 0,
      kaleshMeter: 0,
      isOnFoot: false,
      footPosition: [0, 0, 0],
      footNotice: null,
      onFootStamina: 100,
      isCrouching: false,
      selectedCharacter: "priya",
      aiDebugOpen: false,
      devTelemetryOpen: false,
      showColliderWireframes: false,
      pendingTeleport: null,

      discoveredLandmarks: ["connaught-place"],
      lastDiscoveredName: null,
      activeMemeEvent: null,

      raceCheckpointIndex: 0,
      raceElapsed: 0,
      racePosition: 1,
      racePrize: 0,
      raceStandings: [],
      failureReason: null,
      competitiveSnapshot: createEmptySnapshot(),

      damage: {
        health: 100,
        headlightBroken: false,
        tyreWear: 0,
      },

      pendingRequest: null,
      activeRide: null,
      subtitle: null,
      lastBonusSummary: null,

      telemetry: DEFAULT_TELEMETRY,

      customization: {
        name: "Babu Bhaiya Express",
        bodyColor: "#16A34A",
        roofColor: "#FACC15",
        wheelStyle: "classic",
        hornType: "classic_peep",
        sticker: "horn_ok_please",
        accessory: "marigold_garland",
      },

      upgrades: {
        topSpeed: 1,
        acceleration: 1,
        handling: 1,
        nitroCapacity: 1,
      },

      settings: {
        graphics: "medium",
        timeOfDay: "day",
        weather: "clear",
        masterVolume: 0.7,
        sfxVolume: 0.85,
        ambienceVolume: 0.55,
        sfxEnabled: true,
        memeVoiceEnabled: true,
        audioPack: "memes",
        subtitlesEnabled: true,
        cameraSensitivity: 1.0,
        showMinimap: true,
        pickupRadius: 3.0,
        snatchRadius: 4.0,
        competitiveArena: "south_hub",
        competitiveDurationSec: 180,
        mobileControls: "auto",
      },

      setScreen: (screen) => set({ screen }),
      setActiveModal: (activeModal) => set({ activeModal }),
      requestTeleport: (pos, yaw) =>
        set({
          pendingTeleport: { pos, yaw },
          isOnFoot: false,
          activeModal: "none",
          screen: "playing",
        }),
      clearTeleport: () => set({ pendingTeleport: null }),

      startGame: (mode) => {
        const isComp = mode === "passenger_showdown" || mode === "dash_race";
        const arenaId: CompetitiveArenaId = get().settings.competitiveArena ?? "south_hub";
        const arena = getCachedArenaGraph(arenaId);
        const meta = getArenaMeta(arenaId);
        competitiveRef.countdownActive = isComp;
        competitiveRef.pendingPlayerSpawn = null;
        const initSnap = createEmptySnapshot();
        initSnap.arenaId = arenaId;
        initSnap.arenaLabel = meta.label;
        competitiveRef.snapshot = initSnap;
        const spawnPos: [number, number, number] = isComp
          ? arena.spawnGrid[0].pos
          : VEHICLE_BASE_STATS.spawnPosition;
        const spawnYaw = isComp ? arena.spawnGrid[0].yaw : VEHICLE_BASE_STATS.spawnRotationY;
        competitiveRef.playerLive = { x: spawnPos[0], y: spawnPos[1], z: spawnPos[2], yaw: spawnYaw, speedMs: 0 };
        set((state) => ({
          mode,
          screen: "playing",
          activeModal: "none",
          cameraMode: "chase",
          runId: state.runId + 1,
          sessionEarnings: 0,
          ridesCompleted: 0,
          streak: 0,
          kaleshMeter: 0,
          isOnFoot: false,
          footNotice: null,
          discoveredLandmarks: ["connaught-place"],
          lastDiscoveredName: null,
          activeMemeEvent: null,
          raceCheckpointIndex: 0,
          raceElapsed: 0,
          racePosition: 1,
          racePrize: 0,
          raceStandings: [],
          failureReason: null,
          competitiveSnapshot: initSnap,
          damage: {
            health: 100,
            headlightBroken: false,
            tyreWear: 0,
          },
          pendingRequest: null,
          activeRide: null,
          lastBonusSummary: null,
          timeRemaining: SAWAARI_CHALLENGE_DURATION,
          telemetry: {
            ...DEFAULT_TELEMETRY,
            position: spawnPos,
            rotationY: spawnYaw,
          },
        }));
      },

      restartGame: () => {
        const mode = get().mode;
        const isComp = mode === "passenger_showdown" || mode === "dash_race";
        const arenaId: CompetitiveArenaId = get().settings.competitiveArena ?? "south_hub";
        const arena = getCachedArenaGraph(arenaId);
        const meta = getArenaMeta(arenaId);
        competitiveRef.countdownActive = isComp;
        competitiveRef.pendingPlayerSpawn = null;
        const initSnap = createEmptySnapshot();
        initSnap.arenaId = arenaId;
        initSnap.arenaLabel = meta.label;
        competitiveRef.snapshot = initSnap;
        const spawnPos: [number, number, number] = isComp
          ? arena.spawnGrid[0].pos
          : VEHICLE_BASE_STATS.spawnPosition;
        const spawnYaw = isComp ? arena.spawnGrid[0].yaw : VEHICLE_BASE_STATS.spawnRotationY;
        competitiveRef.playerLive = { x: spawnPos[0], y: spawnPos[1], z: spawnPos[2], yaw: spawnYaw, speedMs: 0 };
        set((state) => ({
          screen: "playing",
          cameraMode: "chase",
          runId: state.runId + 1,
          sessionEarnings: 0,
          ridesCompleted: 0,
          streak: 0,
          kaleshMeter: 0,
          isOnFoot: false,
          footNotice: null,
          discoveredLandmarks: ["connaught-place"],
          lastDiscoveredName: null,
          activeMemeEvent: null,
          raceCheckpointIndex: 0,
          raceElapsed: 0,
          racePosition: 1,
          racePrize: 0,
          raceStandings: [],
          failureReason: null,
          competitiveSnapshot: initSnap,
          damage: {
            health: 100,
            headlightBroken: false,
            tyreWear: 0,
          },
          pendingRequest: null,
          activeRide: null,
          lastBonusSummary: null,
          timeRemaining: SAWAARI_CHALLENGE_DURATION,
          telemetry: {
            ...DEFAULT_TELEMETRY,
            position: spawnPos,
            rotationY: spawnYaw,
          },
        }));
      },

      resumeGame: () => {
        if (get().screen === "paused") set({ screen: "playing" });
      },

      pauseGame: () => {
        if (get().screen === "playing") set({ screen: "paused" });
      },

      returnToMenu: () => {
        competitiveRef.countdownActive = false;
        competitiveRef.snapshot = createEmptySnapshot();
        set((state) => ({
          screen: "menu",
          activeModal: "none",
          cameraMode: "menu",
          pendingRequest: null,
          activeRide: null,
          isOnFoot: false,
          footNotice: null,
          kaleshMeter: 0,
          discoveredLandmarks: ["connaught-place"],
          lastDiscoveredName: null,
          activeMemeEvent: null,
          competitiveSnapshot: createEmptySnapshot(),
          runId: state.runId + 1,
          telemetry: DEFAULT_TELEMETRY,
        }));
      },

      cycleCamera: () =>
        set((state) => {
          const order: CameraMode[] = [
            "chase",
            "close_chase",
            "wide_chase",
            "first_person",
            "front_view",
          ];
          const idx = order.indexOf(state.cameraMode);
          return { cameraMode: order[(idx + 1) % order.length] };
        }),

      setCameraMode: (cameraMode) => set({ cameraMode }),

      triggerCollisionShake: (intensity) =>
        set((state) => ({
          collisionShake: Math.min(1, Math.max(state.collisionShake, intensity)),
        })),

      decayCollisionShake: (delta) =>
        set((state) => ({
          collisionShake: Math.max(0, state.collisionShake - delta * 3.5),
        })),

      updateTelemetry: (partial) =>
        set((state) => ({
          telemetry: { ...state.telemetry, ...partial },
        })),

      setLoadProgress: (loadProgress) => set({ loadProgress }),
      setLoaded: (isLoaded) => set({ isLoaded }),

      addMoney: (amount) =>
        set((state) => ({
          money: state.money + amount,
          sessionEarnings: state.sessionEarnings + amount,
        })),

      tickTimer: (delta) => {
        const state = get();
        if (state.screen !== "playing") return;

        // Tick pending request countdown
        if (state.pendingRequest) {
          const nextCountdown = state.pendingRequest.acceptCountdown - delta;
          if (nextCountdown <= 0) {
            state.rejectRideRequest(true);
          } else {
            set({
              pendingRequest: {
                ...state.pendingRequest,
                acceptCountdown: nextCountdown,
              },
            });
          }
        }

        // Tick active ride timer
        if (state.activeRide) {
          const nextElapsed = state.activeRide.elapsedSeconds + delta;
          if (nextElapsed >= state.activeRide.timeLimit) {
            memeAudioEngine.trigger("mission_fail", state.activeRide.platform);
            set({ activeRide: null, streak: 0 });
          } else {
            set({
              activeRide: {
                ...state.activeRide,
                elapsedSeconds: nextElapsed,
              },
            });
          }
        }

        // Tick Kalesh / Dash Race timer (180s timeout fail state!)
        if (state.mode === "kalesh_race") {
          const nextRaceElapsed = state.raceElapsed + delta;
          if (nextRaceElapsed >= 180) {
            memeAudioEngine.trigger("mission_fail");
            set({ raceElapsed: 180, failureReason: "race_timeout", screen: "summary" });
          } else {
            set({ raceElapsed: nextRaceElapsed });
          }
        }

        // Tick Sawaari / Gaari Challenge 5-min timer (bonus ₹250 for completing 3+ rides!)
        if (state.mode === "sawaari_challenge") {
          const next = Math.max(0, state.timeRemaining - delta);
          if (next === 0) {
            const goalBonus = state.ridesCompleted >= 3 ? 250 : 0;
            const totalSession = state.sessionEarnings + goalBonus;
            memeAudioEngine.trigger("victory");
            if (totalSession > 0 && typeof fetch !== "undefined") {
              fetch("/api/leaderboard", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  playerName: state.customization.name,
                  autoName: state.customization.name,
                  mode: "sawaari_challenge",
                  score: totalSession,
                  ridesCompleted: state.ridesCompleted,
                }),
              }).catch(() => {});
            }
            set({
              timeRemaining: 0,
              money: state.money + goalBonus,
              sessionEarnings: totalSession,
              failureReason: null,
              screen: "summary",
            });
          } else {
            set({ timeRemaining: next });
          }
        }
      },

      updateCustomization: (partial) =>
        set((state) => ({
          customization: { ...state.customization, ...partial },
        })),

      updateSettings: (partial) =>
        set((state) => ({
          settings: { ...state.settings, ...partial },
        })),

      upgradeStat: (stat, cost) => {
        const state = get();
        if (state.money < cost || state.upgrades[stat] >= 5) return false;
        set({
          money: state.money - cost,
          upgrades: {
            ...state.upgrades,
            [stat]: state.upgrades[stat] + 1,
          },
        });
        return true;
      },

      spawnRideRequest: () => {
        const state = get();
        if (state.screen !== "playing" || state.pendingRequest || state.activeRide) return;

        const platformKeys: PlatformId[] = ["lapido", "tola", "suger"];
        const platformId = platformKeys[Math.floor(Math.random() * platformKeys.length)];
        const cfg = PLATFORMS[platformId];

        // Pick a pickup stop near-ish or across the city, and a distinct dropoff stop
        const pickupIdx = Math.floor(Math.random() * LANDMARK_STOPS.length);
        let dropoffIdx = Math.floor(Math.random() * LANDMARK_STOPS.length);
        if (dropoffIdx === pickupIdx) {
          dropoffIdx = (pickupIdx + 3) % LANDMARK_STOPS.length;
        }

        const pickup = LANDMARK_STOPS[pickupIdx];
        const dropoff = LANDMARK_STOPS[dropoffIdx];
        const [px, , pz] = state.telemetry.position;

        const pickupDist = Math.round(
          Math.hypot(pickup.pos[0] - px, pickup.pos[2] - pz)
        );
        const rideDist = Math.max(
          80,
          Math.round(
            Math.hypot(dropoff.pos[0] - pickup.pos[0], dropoff.pos[2] - pickup.pos[2])
          )
        );

        const isSurge = Math.random() < cfg.surgeChance;
        const surgeMultiplier = isSurge
          ? Number((1.4 + Math.random() * 1.1).toFixed(1))
          : 1.0;

        const baseFare = Math.round((rideDist / 100) * cfg.baseRatePer100m + 45);
        const estimatedFare = Math.round(baseFare * surgeMultiplier);
        const timeLimit = Math.round((rideDist / 6.5 + 32) * cfg.timeFactor);

        const passengerName =
          PASSENGER_NAMES[Math.floor(Math.random() * PASSENGER_NAMES.length)];
        const passengerArchetype =
          cfg.passengerTypes[Math.floor(Math.random() * cfg.passengerTypes.length)];

        const dialogues = [
          "Bhaiya, jaldi chalo!",
          "Meter se chaloge kya?",
          "Arre bhai, meri train chhoot jayegi!",
          "Shortcut se le chalo!",
        ];

        const request: RideRequest = {
          id: `ride-${Date.now()}`,
          platform: platformId,
          passengerName,
          passengerArchetype,
          pickupPos: pickup.pos,
          dropoffPos: dropoff.pos,
          pickupDistrict: pickup.district,
          dropoffDistrict: dropoff.district,
          distanceMeters: pickupDist,
          baseFare,
          surgeMultiplier,
          estimatedFare,
          timeLimit,
          acceptCountdown: 14,
          dialogue: dialogues[Math.floor(Math.random() * dialogues.length)],
        };

        memeAudioEngine.playPlatformChime(platformId);
        if (surgeMultiplier >= 1.8) {
          memeAudioEngine.trigger("surge_pricing", platformId);
        }

        set({ pendingRequest: request });
      },

      acceptRideRequest: () => {
        const req = get().pendingRequest;
        if (!req) return;
        set({
          pendingRequest: null,
          activeRide: {
            ...req,
            status: "to_pickup",
            elapsedSeconds: 0,
            collisionCount: 0,
            rating: 5.0,
            passengerWeightKg: req.platform === "suger" ? 155 : 95,
          },
        });
      },

      rejectRideRequest: (expired = false) => {
        const req = get().pendingRequest;
        if (!req) return;
        if (expired) {
          memeAudioEngine.trigger("ride_cancel", req.platform);
        }
        set({ pendingRequest: null });
      },

      pickupPassenger: () => {
        const ride = get().activeRide;
        if (!ride || ride.status !== "to_pickup") return;
        memeAudioEngine.trigger("pickup", ride.platform, ride.dialogue);
        set({
          activeRide: {
            ...ride,
            status: "in_progress",
            elapsedSeconds: 0, // Fresh delivery timer from pickup
          },
        });
      },

      completeDropoff: () => {
        const state = get();
        const ride = state.activeRide;
        if (!ride || ride.status !== "in_progress") return;

        const timeRemainingRatio = Math.max(
          0,
          1 - ride.elapsedSeconds / ride.timeLimit
        );
        const fastBonus = timeRemainingRatio > 0.35 ? Math.round(ride.estimatedFare * 0.25) : 0;
        const cleanBonus = ride.collisionCount === 0 && ride.rating >= 4.5 ? 40 : 0;
        const nextStreak = state.streak + 1;
        const streakBonus = nextStreak > 1 ? (nextStreak - 1) * 20 : 0;
        const kaleshBonus = state.kaleshMeter >= 85 ? Math.round(ride.estimatedFare * 0.5) : 0;

        const total =
          ride.estimatedFare + fastBonus + cleanBonus + streakBonus + kaleshBonus;

        memeAudioEngine.playCashRegister();
        memeAudioEngine.trigger("dropoff", ride.platform);

        set({
          activeRide: null,
          money: state.money + total,
          sessionEarnings: state.sessionEarnings + total,
          ridesCompleted: state.ridesCompleted + 1,
          streak: nextStreak,
          lastBonusSummary: {
            fare: ride.estimatedFare,
            baseFare: ride.baseFare,
            surgeMultiplier: ride.surgeMultiplier,
            rating: ride.rating,
            fastBonus,
            cleanBonus,
            streakBonus,
            kaleshBonus,
            total,
            platform: ride.platform,
            passengerName: ride.passengerName,
          },
        });
      },

      registerRideCollision: () => {
        const state = get();
        const ride = state.activeRide;
        if (!ride) return;
        const penalty = ride.status === "in_progress" ? Math.min(state.money, 15) : 0;
        set({
          money: state.money - penalty,
          activeRide: {
            ...ride,
            collisionCount: ride.collisionCount + 1,
            rating: Math.max(1.0, Number((ride.rating - 0.6).toFixed(1))),
          },
          footNotice: penalty > 0 ? `Collision penalty -₹${penalty} (-0.6★)` : state.footNotice,
        });
      },

      penalizeRideRating: (amount) => {
        const ride = get().activeRide;
        if (!ride || ride.status !== "in_progress") return;
        set({
          activeRide: {
            ...ride,
            rating: Math.max(1.0, Number((ride.rating - amount).toFixed(1))),
          },
        });
      },

      applyVehicleDamage: (impactSpeedMs) => {
        const dmg = Math.min(14, Math.max(2, Math.round(impactSpeedMs * 0.6)));
        set((state) => {
          // Never end the game on accidents: keep a playable floor (15 HP) so driving always continues
          const nextHealth = Math.max(15, state.damage.health - dmg);
          const nextTyreWear = Math.min(100, state.damage.tyreWear + Math.round(dmg * 0.5));
          return {
            damage: {
              health: nextHealth,
              headlightBroken: state.damage.headlightBroken || nextHealth < 45,
              tyreWear: nextTyreWear,
            },
          };
        });
      },

      repairVehicle: (cost) => {
        const state = get();
        if (state.money < cost) return false;
        set({
          money: state.money - cost,
          damage: {
            health: 100,
            headlightBroken: false,
            tyreWear: 0,
          },
        });
        return true;
      },

      triggerCrashCam: (duration) => set({ crashCamTimer: duration }),

      tickCrashCam: (delta) =>
        set((state) => ({
          crashCamTimer: Math.max(0, state.crashCamTimer - delta),
        })),

      addKalesh: (amount) =>
        set((state) => ({
          kaleshMeter: Math.min(100, Math.max(0, state.kaleshMeter + amount)),
        })),

      decayKalesh: (delta) =>
        set((state) => ({
          kaleshMeter: Math.max(0, state.kaleshMeter - delta * 3.2),
        })),

      setSubtitle: (subtitle) => set({ subtitle }),
      clearBonusSummary: () => set({ lastBonusSummary: null }),

      advanceRaceCheckpoint: () => {
        const state = get();
        const nextIdx = state.raceCheckpointIndex + 1;
        if (nextIdx >= 6) {
          const prizeMap = [600, 350, 175, 75];
          const prize = prizeMap[Math.min(3, Math.max(0, state.racePosition - 1))];
          memeAudioEngine.playCashRegister();
          memeAudioEngine.trigger(state.racePosition === 1 ? "victory" : "dropoff");
          if (typeof fetch !== "undefined") {
            fetch("/api/leaderboard", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                playerName: state.customization.name,
                autoName: state.customization.name,
                mode: "kalesh_race",
                score: prize,
                ridesCompleted: state.ridesCompleted,
              }),
            }).catch(() => {});
          }
          set({
            raceCheckpointIndex: 6,
            racePrize: prize,
            money: state.money + prize,
            sessionEarnings: state.sessionEarnings + prize,
            screen: "summary",
          });
        } else {
          memeAudioEngine.playPlatformChime("lapido");
          set({ raceCheckpointIndex: nextIdx });
        }
      },

      setRacePosition: (racePosition) => set({ racePosition }),
      setRaceStandings: (raceStandings) => set({ raceStandings }),
      setCompetitiveSnapshot: (competitiveSnapshot) => set({ competitiveSnapshot }),

      discoverLandmark: (id, label) => {
        const state = get();
        if (state.discoveredLandmarks.includes(id)) return;
        memeAudioEngine.playPlatformChime("suger");
        set({
          discoveredLandmarks: [...state.discoveredLandmarks, id],
          lastDiscoveredName: label,
          money: state.money + 50,
          sessionEarnings: state.sessionEarnings + 50,
        });
      },

      clearLastDiscovered: () => set({ lastDiscoveredName: null }),

      setActiveMemeEvent: (activeMemeEvent) => set({ activeMemeEvent }),

      setOnFoot: (isOnFoot, pos) =>
        set((state) => ({
          isOnFoot,
          footPosition: pos ?? state.footPosition,
          footNotice: null,
          isCrouching: isOnFoot ? state.isCrouching : false,
        })),

      setFootNotice: (footNotice) => set({ footNotice }),
      setOnFootStamina: (onFootStamina) => set({ onFootStamina: Math.max(0, Math.min(100, onFootStamina)) }),
      setCrouching: (isCrouching) => set({ isCrouching }),
      setSelectedCharacter: (selectedCharacter) => set({ selectedCharacter }),
      healVehicle: (amount, cost) => {
        const state = get();
        if (state.money < cost) return false;
        set({
          money: state.money - cost,
          onFootStamina: 100,
          damage: {
            ...state.damage,
            health: Math.min(100, state.damage.health + amount),
          },
        });
        return true;
      },

      resetProgress: () =>
        set({
          money: 500,
          sessionEarnings: 0,
          ridesCompleted: 0,
          streak: 0,
          kaleshMeter: 0,
          discoveredLandmarks: ["connaught-place"],
          lastDiscoveredName: null,
          selectedCharacter: "priya",
          damage: {
            health: 100,
            headlightBroken: false,
            tyreWear: 0,
          },
          customization: {
            name: "Babu Bhaiya Express",
            bodyColor: "#16A34A",
            roofColor: "#FACC15",
            wheelStyle: "classic",
            hornType: "classic_peep",
            sticker: "horn_ok_please",
            accessory: "marigold_garland",
          },
          upgrades: {
            topSpeed: 1,
            acceleration: 1,
            handling: 1,
            nitroCapacity: 1,
          },
        }),

      toggleAiDebug: () => set((state) => ({ aiDebugOpen: !state.aiDebugOpen })),
      toggleDevTelemetry: () => set((state) => ({ devTelemetryOpen: !state.devTelemetryOpen })),
      toggleColliderWireframes: () =>
        set((state) => ({ showColliderWireframes: !state.showColliderWireframes })),
    }),
    {
      name: "auto-kalesh-save-v1",
      version: 3,
      migrate: (persistedState: unknown) => {
        if (!persistedState || typeof persistedState !== "object") return {};
        const s = persistedState as Record<string, unknown>;
        const validChars = new Set(["priya", "vikram", "raju", "babu"]);
        const validGraphics = new Set(["auto", "low", "medium", "high", "ultra"]);
        const validTimes = new Set(["morning", "day", "sunset", "night"]);
        const validWeather = new Set(["clear", "rain"]);
        const validWheelStyles = new Set(["classic", "sport", "desi_gold"]);
        const validHorns = new Set(["classic_peep", "musical", "truck_blast"]);
        const validStickers = new Set(["none", "horn_ok_please", "mera_bharat", "boss_no_1"]);
        const validAccessories = new Set(["none", "marigold_garland", "taxi_top", "spoiler"]);
        const isHex = (v: unknown): v is string =>
          typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
        const clampLv = (v: unknown) =>
          typeof v === "number" && Number.isFinite(v)
            ? Math.min(5, Math.max(1, Math.round(v)))
            : 1;

        const rawUpgrades =
          s.upgrades && typeof s.upgrades === "object"
            ? (s.upgrades as Record<string, unknown>)
            : {};
        const rawCust =
          s.customization && typeof s.customization === "object"
            ? (s.customization as Record<string, unknown>)
            : {};
        const rawSettings =
          s.settings && typeof s.settings === "object"
            ? (s.settings as Record<string, unknown>)
            : {};
        return {
          ...s,
          money: typeof s.money === "number" && Number.isFinite(s.money) ? Math.max(0, Math.round(s.money)) : 500,
          ridesCompleted:
            typeof s.ridesCompleted === "number" && Number.isFinite(s.ridesCompleted)
              ? Math.max(0, Math.round(s.ridesCompleted))
              : 0,
          discoveredLandmarks: Array.isArray(s.discoveredLandmarks)
            ? Array.from(
                new Set(
                  s.discoveredLandmarks.filter((x): x is string => typeof x === "string")
                )
              )
            : ["connaught-place"],
          selectedCharacter:
            typeof s.selectedCharacter === "string" && validChars.has(s.selectedCharacter)
              ? s.selectedCharacter
              : "priya",
          upgrades: {
            topSpeed: clampLv(rawUpgrades.topSpeed),
            acceleration: clampLv(rawUpgrades.acceleration),
            handling: clampLv(rawUpgrades.handling),
            nitroCapacity: clampLv(rawUpgrades.nitroCapacity),
          },
          customization: {
            name:
              typeof rawCust.name === "string" && rawCust.name.trim().length > 0
                ? rawCust.name.trim().slice(0, 24)
                : "Babu Bhaiya Express",
            bodyColor: isHex(rawCust.bodyColor) ? rawCust.bodyColor : "#16A34A",
            roofColor: isHex(rawCust.roofColor) ? rawCust.roofColor : "#FACC15",
            wheelStyle:
              typeof rawCust.wheelStyle === "string" && validWheelStyles.has(rawCust.wheelStyle)
                ? rawCust.wheelStyle
                : "classic",
            hornType:
              typeof rawCust.hornType === "string" && validHorns.has(rawCust.hornType)
                ? rawCust.hornType
                : "classic_peep",
            sticker:
              typeof rawCust.sticker === "string" && validStickers.has(rawCust.sticker)
                ? rawCust.sticker
                : "horn_ok_please",
            accessory:
              typeof rawCust.accessory === "string" && validAccessories.has(rawCust.accessory)
                ? rawCust.accessory
                : "marigold_garland",
          },
          settings: {
            graphics:
              typeof rawSettings.graphics === "string" && validGraphics.has(rawSettings.graphics)
                ? rawSettings.graphics
                : "medium",
            timeOfDay:
              typeof rawSettings.timeOfDay === "string" && validTimes.has(rawSettings.timeOfDay)
                ? rawSettings.timeOfDay
                : "sunset",
            weather:
              typeof rawSettings.weather === "string" && validWeather.has(rawSettings.weather)
                ? rawSettings.weather
                : "clear",
            masterVolume:
              typeof rawSettings.masterVolume === "number" && Number.isFinite(rawSettings.masterVolume)
                ? Math.min(1, Math.max(0, rawSettings.masterVolume))
                : 0.7,
            sfxVolume:
              typeof rawSettings.sfxVolume === "number" && Number.isFinite(rawSettings.sfxVolume)
                ? Math.min(1, Math.max(0, rawSettings.sfxVolume))
                : 0.85,
            ambienceVolume:
              typeof rawSettings.ambienceVolume === "number" && Number.isFinite(rawSettings.ambienceVolume)
                ? Math.min(1, Math.max(0, rawSettings.ambienceVolume))
                : 0.55,
            sfxEnabled: typeof rawSettings.sfxEnabled === "boolean" ? rawSettings.sfxEnabled : true,
            memeVoiceEnabled:
              typeof rawSettings.memeVoiceEnabled === "boolean" ? rawSettings.memeVoiceEnabled : true,
            audioPack: rawSettings.audioPack === "cc0_sfx" ? "cc0_sfx" : "memes",
            subtitlesEnabled:
              typeof rawSettings.subtitlesEnabled === "boolean" ? rawSettings.subtitlesEnabled : true,
            cameraSensitivity:
              typeof rawSettings.cameraSensitivity === "number" && Number.isFinite(rawSettings.cameraSensitivity)
                ? Math.min(2, Math.max(0.5, rawSettings.cameraSensitivity))
                : 1.0,
            showMinimap: typeof rawSettings.showMinimap === "boolean" ? rawSettings.showMinimap : true,
            pickupRadius:
              typeof rawSettings.pickupRadius === "number" && Number.isFinite(rawSettings.pickupRadius)
                ? Math.min(6, Math.max(2, rawSettings.pickupRadius))
                : 3.0,
            snatchRadius:
              typeof rawSettings.snatchRadius === "number" && Number.isFinite(rawSettings.snatchRadius)
                ? Math.min(7, Math.max(2, rawSettings.snatchRadius))
                : 4.0,
            competitiveArena:
              rawSettings.competitiveArena === "connaught_place" ||
              rawSettings.competitiveArena === "india_gate" ||
              rawSettings.competitiveArena === "old_delhi" ||
              rawSettings.competitiveArena === "karol_bagh" ||
              rawSettings.competitiveArena === "rajouri_garden" ||
              rawSettings.competitiveArena === "hauz_khas"
                ? rawSettings.competitiveArena
                : "south_hub",
            competitiveDurationSec:
              rawSettings.competitiveDurationSec === 60 ? 60 : 180,
            mobileControls:
              rawSettings.mobileControls === "always" || rawSettings.mobileControls === "off"
                ? rawSettings.mobileControls
                : "auto",
          },
        };
      },
      partialize: (state) => ({
        money: state.money,
        ridesCompleted: state.ridesCompleted,
        discoveredLandmarks: state.discoveredLandmarks,
        customization: state.customization,
        upgrades: state.upgrades,
        settings: state.settings,
        selectedCharacter: state.selectedCharacter,
      }),
    }
  )
);
