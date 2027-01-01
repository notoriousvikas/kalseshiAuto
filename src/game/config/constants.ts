import { DistrictId, DistrictInfo } from "@/types/game";

export const CITY_HALF_SIZE = 180; // 360m x 360m playable city
export const ROAD_WIDTH = 14;
export const BLOCK_SIZE = 56; // Center-to-center distance between grid roads

// Grid road coordinates along X and Z: -112, -56, 0, 56, 112
export const ROAD_COORDS = [-112, -56, 0, 56, 112] as const;

export const DISTRICTS: Record<DistrictId, DistrictInfo> = {
  market: {
    id: "market",
    name: "Chandni Chowk Market",
    hindiTag: "सदर बाज़ार",
    center: [-56, -56],
    color: "#F97316",
  },
  college: {
    id: "college",
    name: "DU North Campus",
    hindiTag: "कॉलेज रोड",
    center: [56, -56],
    color: "#14B8A6",
  },
  colony: {
    id: "colony",
    name: "Shanti Nagar Colony",
    hindiTag: "शांति नगर",
    center: [-56, 56],
    color: "#22C55E",
  },
  railway: {
    id: "railway",
    name: "Junction Railway Station",
    hindiTag: "रेलवे स्टेशन",
    center: [56, 56],
    color: "#EF4444",
  },
  commercial: {
    id: "commercial",
    name: "Cyber Hub Plaza",
    hindiTag: "व्यापार केंद्र",
    center: [0, 0],
    color: "#3B82F6",
  },
  highway: {
    id: "highway",
    name: "Ring Road Bypass",
    hindiTag: "रिंग रोड",
    center: [0, -140],
    color: "#FACC15",
  },
  cp_osm: {
    id: "cp_osm",
    name: "Connaught Place (OSM)",
    hindiTag: "राजीव चौक",
    center: [12, -580],
    color: "#FACC15",
  },
  india_gate_osm: {
    id: "india_gate_osm",
    name: "India Gate & Central Vista",
    hindiTag: "इंडिया गेट",
    center: [973, 1636],
    color: "#F97316",
  },
  old_delhi_osm: {
    id: "old_delhi_osm",
    name: "Old Delhi (Chandni Chowk)",
    hindiTag: "पुरानी दिल्ली",
    center: [1116, -3178],
    color: "#EF4444",
  },
  karol_bagh_osm: {
    id: "karol_bagh_osm",
    name: "Karol Bagh",
    hindiTag: "करोल बाग",
    center: [-2794, -2710],
    color: "#F59E0B",
  },
  rajouri_garden_osm: {
    id: "rajouri_garden_osm",
    name: "Rajouri Garden",
    hindiTag: "राजौरी गार्डन",
    center: [-9537, -1544],
    color: "#38BDF8",
  },
  hauz_khas_osm: {
    id: "hauz_khas_osm",
    name: "Hauz Khas Village",
    hindiTag: "हौज़ खास",
    center: [-1897, 8701],
    color: "#22C55E",
  },
};

export const EXPANSION_WORLD_BOUNDS = {
  minX: -10100,
  maxX: 1840,
  minZ: -3815,
  maxZ: 9240,
} as const;

export const FAST_TRAVEL_POINTS: Array<{
  id: string;
  label: string;
  pos: [number, number, number];
  yaw: number;
}> = [
  { id: "south-hub", label: "South Hub (Spawn)", pos: [3.2, 0.08, -10], yaw: Math.PI },
  { id: "janpath-gate", label: "Janpath Portal", pos: [3.2, 0.08, -172], yaw: Math.PI },
  { id: "cp-outer", label: "CP Outer Circle", pos: [0.5, 0.08, -254.0], yaw: Math.PI * 0.56 },
  { id: "palika-bazaar", label: "Palika Bazaar", pos: [-56.5, 0.08, -342.0], yaw: Math.PI },
  { id: "central-park", label: "Central Park Flag", pos: [11.8, 0.08, -552.0], yaw: Math.PI },
  { id: "cp-inner", label: "CP Inner Circle", pos: [15.11, 0.08, -448.11], yaw: Math.PI / 2 },
  { id: "cp-barakhamba", label: "Barakhamba Rd", pos: [314.9, 0.08, -373.5], yaw: 0.98 },
  { id: "ig-monument", label: "India Gate (OSM)", pos: [836.0, 0.08, 1628.0], yaw: 1.51 },
  { id: "ig-kartavya", label: "Kartavya Path", pos: [650.0, 0.08, 1617.0], yaw: 1.51 },
  { id: "ig-war-memorial", label: "War Memorial", pos: [1082.0, 0.08, 1402.0], yaw: 1.57 },
  { id: "od-chandni", label: "Chandni Chowk", pos: [1438.0, 0.08, -3167.0], yaw: 1.53 },
  { id: "od-red-fort", label: "Red Fort (Lal Qila)", pos: [1618.0, 0.08, -3158.0], yaw: 1.55 },
  { id: "od-jama", label: "Jama Masjid", pos: [1357.0, 0.08, -2648.0], yaw: 0.0 },
  { id: "kb-market", label: "Karol Bagh", pos: [-2794.0, 0.08, -2674.0], yaw: Math.PI },
  { id: "rg-west", label: "Rajouri Garden", pos: [-9400.2, 0.08, -1433.9], yaw: 0.29 },
  { id: "hk-village", label: "Hauz Khas", pos: [-1750.0, 0.08, 8640.0], yaw: Math.PI },
];

export function getDistrictAt(x: number, z: number): DistrictId {
  if (x < -6500) return "rajouri_garden_osm";
  if (x < -1800 && z < -1500) return "karol_bagh_osm";
  if (z > 6500) return "hauz_khas_osm";
  if (z < -2300) return "old_delhi_osm";
  if (z < -182) return "cp_osm";
  if (z > 650 || x > 380) return "india_gate_osm";
  if (Math.abs(x) > 132 || Math.abs(z) > 132) return "highway";
  if (Math.abs(x) < 32 && Math.abs(z) < 32) return "commercial";
  if (x < 0 && z < 0) return "market";
  if (x >= 0 && z < 0) return "college";
  if (x < 0 && z >= 0) return "colony";
  return "railway";
}

export const VEHICLE_BASE_STATS = {
  maxSpeedKmh: 92,
  nitroMaxSpeedKmh: 128,
  engineForce: 28,
  nitroForce: 46,
  brakeForce: 34,
  reverseForce: 18,
  turnSpeed: 2.35,
  mass: 420,
  spawnPosition: [3.2, 0.08, -10] as [number, number, number],
  spawnRotationY: Math.PI, // Facing -Z straight down Connaught Place boulevard
};

export const SAWAARI_CHALLENGE_DURATION = 300; // 5 minutes
