export type GameScreen = "menu" | "playing" | "paused" | "summary";

export type GameMode =
  | "free_roam"
  | "sawaari_challenge"
  | "kalesh_race"
  | "passenger_showdown"
  | "dash_race";

export type CameraMode =
  | "chase"
  | "close_chase"
  | "wide_chase"
  | "first_person"
  | "front_view"
  | "menu";

export type GraphicsQuality = "auto" | "low" | "medium" | "high" | "ultra";

export type TimeOfDay = "morning" | "day" | "sunset" | "night";

export type WeatherMode = "clear" | "rain";

export type DistrictId =
  | "market"
  | "college"
  | "colony"
  | "railway"
  | "commercial"
  | "highway"
  | "cp_osm"
  | "india_gate_osm"
  | "old_delhi_osm"
  | "karol_bagh_osm"
  | "rajouri_garden_osm"
  | "hauz_khas_osm";

export interface DistrictInfo {
  id: DistrictId;
  name: string;
  hindiTag: string;
  center: [number, number];
  color: string;
}

export type RoadSurface =
  | "asphalt"
  | "wet_asphalt"
  | "mud"
  | "gravel";

export interface VehicleTelemetry {
  speedKmh: number;
  gear: "R" | "N" | "1" | "2" | "3" | "4";
  nitro: number; // 0..100
  isNitroActive: boolean;
  isBraking: boolean;
  isHonking: boolean;
  steerAngle: number; // -1..1
  position: [number, number, number];
  rotationY: number;
  district: DistrictId;
  surface: RoadSurface;
  isDrifting: boolean;
  isTipped: boolean;
}

export interface VehicleDamage {
  health: number; // 0..100
  headlightBroken: boolean;
  tyreWear: number; // 0..100
}

export interface VehicleCustomization {
  name: string;
  bodyColor: string;
  roofColor: string;
  wheelStyle: "classic" | "sport" | "desi_gold";
  hornType: "classic_peep" | "musical" | "truck_blast";
  sticker: "none" | "horn_ok_please" | "mera_bharat" | "boss_no_1";
  accessory: "none" | "marigold_garland" | "taxi_top" | "spoiler";
}

export interface VehicleUpgrades {
  topSpeed: number; // 1..5
  acceleration: number; // 1..5
  handling: number; // 1..5
  nitroCapacity: number; // 1..5
}

export type PlatformId = "lapido" | "tola" | "suger";

export type MemeEventType =
  | "collision"
  | "horn"
  | "nitro"
  | "pickup"
  | "dropoff"
  | "wrong_turn"
  | "speed_breaker"
  | "ride_cancel"
  | "surge_pricing"
  | "mission_fail"
  | "victory"
  | "traffic_jam";

export interface SubtitleItem {
  id: number;
  speaker: string;
  text: string;
  platform?: PlatformId;
  event: MemeEventType;
}

export interface RideRequest {
  id: string;
  platform: PlatformId;
  passengerName: string;
  passengerArchetype: string;
  pickupPos: [number, number, number];
  dropoffPos: [number, number, number];
  pickupDistrict: DistrictId;
  dropoffDistrict: DistrictId;
  distanceMeters: number;
  baseFare: number;
  surgeMultiplier: number;
  estimatedFare: number;
  timeLimit: number;
  acceptCountdown: number;
  dialogue: string;
}

export interface ActiveRide extends RideRequest {
  status: "to_pickup" | "in_progress";
  elapsedSeconds: number;
  collisionCount: number;
  rating: number; // 1.0..5.0
  passengerWeightKg: number;
}

export interface GameSettings {
  graphics: GraphicsQuality;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  ambienceVolume: number; // 0..1
  sfxEnabled: boolean;
  memeVoiceEnabled: boolean;
  audioPack: "memes" | "cc0_sfx";
  subtitlesEnabled: boolean;
  cameraSensitivity: number; // 0.5..2.0
  showMinimap: boolean;
  mobileControls: "auto" | "always" | "off";
  pickupRadius?: number; // Competitive Showdown configurable pickup radius (default 3m)
  snatchRadius?: number; // Competitive Showdown configurable snatch radius (default 4m)
  competitiveArena?:
    | "south_hub"
    | "connaught_place"
    | "india_gate"
    | "old_delhi"
    | "karol_bagh"
    | "rajouri_garden"
    | "hauz_khas";
  competitiveDurationSec?: number; // 60 (Blitz) or 180 (Standard)
}

export interface RaceCheckpoint {
  id: number;
  label: string;
  pos: [number, number, number];
}
export interface PassengerSpot {
  id: string;
  name: string;
  pickupPos: [number, number, number];
  dropoffPos: [number, number, number];
  pickupDistrict: DistrictId;
  dropoffDistrict: DistrictId;
  fare: number;
  timeLimit: number;
  dialogue: string;
}
