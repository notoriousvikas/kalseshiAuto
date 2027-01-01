/**
 * Unified Delhi Open-World Geodetic Anchor & Multi-District Streaming Registry.
 *
 * Single source of truth for all current and future OSM districts so every district
 * projects onto the exact same metric coordinate frame (1 game unit = 1 real meter,
 * +X = East, -Z = North, anchored on Connaught Place Central Park).
 */

export const DELHI_ANCHOR = {
  lat: 28.632822,
  lon: 77.219671,
  worldX: 11.8,
  worldZ: -580,
  earthRadiusMeters: 6378137,
  worldScale: 1.0,
} as const;

const COS_ANCHOR_LAT = Math.cos((DELHI_ANCHOR.lat * Math.PI) / 180);

/** Project WGS84 lat/lon into unified Auto Kalesh metric world coordinates [x, z] */
export function projectLatLonToWorld(lat: number, lon: number): [number, number] {
  const lx =
    (((lon - DELHI_ANCHOR.lon) * Math.PI) / 180) *
    DELHI_ANCHOR.earthRadiusMeters *
    COS_ANCHOR_LAT *
    DELHI_ANCHOR.worldScale;
  const lz =
    -(((lat - DELHI_ANCHOR.lat) * Math.PI) / 180) *
    DELHI_ANCHOR.earthRadiusMeters *
    DELHI_ANCHOR.worldScale;
  return [
    Math.round((lx + DELHI_ANCHOR.worldX) * 100) / 100,
    Math.round((lz + DELHI_ANCHOR.worldZ) * 100) / 100,
  ];
}

/** Inverse projection from unified metric world [x, z] back to WGS84 [lat, lon] */
export function worldToLatLon(x: number, z: number): [number, number] {
  const lx = (x - DELHI_ANCHOR.worldX) / DELHI_ANCHOR.worldScale;
  const lz = (z - DELHI_ANCHOR.worldZ) / DELHI_ANCHOR.worldScale;
  const lat = DELHI_ANCHOR.lat - (lz / DELHI_ANCHOR.earthRadiusMeters) * (180 / Math.PI);
  const lon =
    DELHI_ANCHOR.lon +
    (lx / (DELHI_ANCHOR.earthRadiusMeters * COS_ANCHOR_LAT)) * (180 / Math.PI);
  return [Math.round(lat * 1e6) / 1e6, Math.round(lon * 1e6) / 1e6];
}

export type DistrictStatus = "active" | "planned" | "future_ncr";

export interface DistrictManifestEntry {
  id: string;
  label: string;
  hindiTag: string;
  status: DistrictStatus;
  phase: number;
  anchorLatLon: [number, number];
  worldCenter: [number, number];
  radiusMeters: number;
  dataUrl: string | null;
  architectureStyle: string;
  compassNote: string;
}

/** Authoritative Delhi Open-World District Registry (active + upcoming Phase 6–10 targets) */
export const DELHI_DISTRICTS_MANIFEST: DistrictManifestEntry[] = [
  {
    id: "south_hub",
    label: "South City Hub",
    hindiTag: "ऑटो कलेस हब",
    status: "active",
    phase: 0,
    anchorLatLon: [28.6276, 77.21955],
    worldCenter: [0, 0],
    radiusMeters: 255,
    dataUrl: null,
    architectureStyle: "handcrafted_mixed_delhi",
    compassNote: "Starter city (Chandni Chowk Bazar, DU Campus, Shanti Nagar, Station)",
  },
  {
    id: "cp_osm",
    label: "Connaught Place",
    hindiTag: "राजीव चौक",
    status: "active",
    phase: 2,
    anchorLatLon: [28.632822, 77.219671],
    worldCenter: [11.8, -580],
    radiusMeters: 468,
    dataUrl: "/data/map/connaught-place.json",
    architectureStyle: "georgian_colonial",
    compassNote: "Real OSM Inner/Middle/Outer Circles, Palika Bazaar, Barakhamba Rd",
  },
  {
    id: "india_gate",
    label: "India Gate & Central Vista",
    hindiTag: "इंडिया गेट",
    status: "active",
    phase: 6,
    anchorLatLon: [28.612912, 77.229509],
    worldCenter: projectLatLonToWorld(28.612912, 77.229509),
    radiusMeters: 520,
    dataUrl: "/data/map/india-gate.json",
    architectureStyle: "lutyens_monumental",
    compassNote: "Kartavya Path lawns, India Gate, C-Hexagon roundabout",
  },
  {
    id: "old_delhi",
    label: "Old Delhi",
    hindiTag: "पुरानी दिल्ली",
    status: "active",
    phase: 7,
    anchorLatLon: [28.656159, 77.230972],
    worldCenter: projectLatLonToWorld(28.656159, 77.230972),
    radiusMeters: 580,
    dataUrl: "/data/map/old-delhi.json",
    architectureStyle: "mughal_bazaar",
    compassNote: "Chandni Chowk, Red Fort, Jama Masjid, Chawri Bazaar",
  },
  {
    id: "karol_bagh",
    label: "Karol Bagh",
    hindiTag: "करोल बाग",
    status: "active",
    phase: 8,
    anchorLatLon: [28.651952, 77.190952],
    worldCenter: projectLatLonToWorld(28.651952, 77.190952),
    radiusMeters: 480,
    dataUrl: "/data/map/karol-bagh.json",
    architectureStyle: "dense_commercial_market",
    compassNote: "Ajmal Khan Rd, electronics markets & metro corridor",
  },
  {
    id: "rajouri_garden",
    label: "Rajouri Garden",
    hindiTag: "राजौरी गार्डन",
    status: "active",
    phase: 8,
    anchorLatLon: [28.641485, 77.121944],
    worldCenter: projectLatLonToWorld(28.641485, 77.121944),
    radiusMeters: 480,
    dataUrl: "/data/map/rajouri-garden.json",
    architectureStyle: "west_delhi_commercial",
    compassNote: "Ring Road corridor, flyovers & residential colonies",
  },
  {
    id: "hauz_khas",
    label: "Hauz Khas",
    hindiTag: "हौज़ खास",
    status: "active",
    phase: 8,
    anchorLatLon: [28.549449, 77.200137],
    worldCenter: projectLatLonToWorld(28.549449, 77.200137),
    radiusMeters: 460,
    dataUrl: "/data/map/hauz-khas.json",
    architectureStyle: "heritage_village_cafe",
    compassNote: "Hauz Khas Village, Deer Park greens & narrow lanes",
  },
  {
    id: "south_delhi",
    label: "South Delhi",
    hindiTag: "दक्षिण दिल्ली",
    status: "planned",
    phase: 9,
    anchorLatLon: [28.5677, 77.2433],
    worldCenter: projectLatLonToWorld(28.5677, 77.2433),
    radiusMeters: 650,
    dataUrl: null,
    architectureStyle: "modern_commercial_colony",
    compassNote: "Lajpat Nagar, Nehru Place, GK, Saket & Qutub Minar corridor",
  },
  {
    id: "east_delhi",
    label: "East Delhi",
    hindiTag: "पूर्वी दिल्ली",
    status: "planned",
    phase: 9,
    anchorLatLon: [28.6279, 77.2775],
    worldCenter: projectLatLonToWorld(28.6279, 77.2775),
    radiusMeters: 620,
    dataUrl: null,
    architectureStyle: "yamuna_trans_metro",
    compassNote: "Laxmi Nagar, Mayur Vihar, Akshardham & Yamuna bridges",
  },
  {
    id: "west_delhi",
    label: "West Delhi",
    hindiTag: "पश्चिम दिल्ली",
    status: "planned",
    phase: 9,
    anchorLatLon: [28.6219, 77.0878],
    worldCenter: projectLatLonToWorld(28.6219, 77.0878),
    radiusMeters: 620,
    dataUrl: null,
    architectureStyle: "planned_sectors",
    compassNote: "Janakpuri, Tilak Nagar, Uttam Nagar & Dwarka sector roads",
  },
  {
    id: "ncr_expansion",
    label: "Delhi NCR Corridor",
    hindiTag: "एनसीआर विस्तार",
    status: "future_ncr",
    phase: 10,
    anchorLatLon: [28.5355, 77.391],
    worldCenter: projectLatLonToWorld(28.5355, 77.391),
    radiusMeters: 1200,
    dataUrl: null,
    architectureStyle: "expressway_highrise",
    compassNote: "Reserved future hook for Noida, Gurugram, Ghaziabad & Faridabad",
  },
];

/** Arterial road corridors linking active districts with planned Phase 6–8 gates */
export const CORRIDOR_CONNECTORS = [
  {
    id: "janpath-south-to-cp",
    fromDistrict: "south_hub",
    toDistrict: "cp_osm",
    status: "active" as const,
    label: "Janpath Boulevard",
    worldPos: [0, -184] as [number, number],
  },
  {
    id: "barakhamba-to-east",
    fromDistrict: "cp_osm",
    toDistrict: "india_gate",
    status: "planned" as const,
    label: "Barakhamba Rd → ITO / India Gate",
    worldPos: [362, -342] as [number, number],
  },
  {
    id: "minto-to-old-delhi",
    fromDistrict: "cp_osm",
    toDistrict: "old_delhi",
    status: "planned" as const,
    label: "Chelmsford / Minto → Old Delhi",
    worldPos: [92, -1042] as [number, number],
  },
  {
    id: "panchkuian-to-karol-bagh",
    fromDistrict: "cp_osm",
    toDistrict: "karol_bagh",
    status: "planned" as const,
    label: "Panchkuian Rd → Karol Bagh",
    worldPos: [-452, -620] as [number, number],
  },
];

/**
 * Hysteresis helper for chunk / collider activation.
 * Prevents Rapier trimesh bodies and chunk meshes from thrashing right on a radius boundary.
 */
export function updateHysteresisSet(
  activeSet: Set<string>,
  items: Array<{ key: string; cx: number; cz: number }>,
  centerX: number,
  centerZ: number,
  enterRadius: number,
  exitRadius: number
): boolean {
  let changed = false;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const d = Math.hypot(it.cx - centerX, it.cz - centerZ);
    const has = activeSet.has(it.key);
    if (!has && d <= enterRadius) {
      activeSet.add(it.key);
      changed = true;
    } else if (has && d > exitRadius) {
      activeSet.delete(it.key);
      changed = true;
    }
  }
  return changed;
}

/** Return the closest active district ID at world [x, z] */
export function getActiveDistrictLabel(x: number, z: number): string {
  if (x < -6500) return "Rajouri Garden (OSM)";
  if (x < -1800 && z < -1500) return "Karol Bagh (OSM)";
  if (z > 6500) return "Hauz Khas (OSM)";
  if (z < -2300) return "Old Delhi (OSM)";
  if (z < -182) return "Connaught Place (OSM)";
  if (z > 650 || x > 380) return "India Gate (OSM)";
  return "South City Hub";
}
