import { CITY_HALF_SIZE, ROAD_COORDS, ROAD_WIDTH, getDistrictAt } from "@/game/config/constants";
import { DistrictId } from "@/types/game";

export type BuildingStyle =
  | "residential_colony"
  | "market_shop"
  | "commercial_office"
  | "college_block"
  | "rail_depot"
  | "highway_edge";

export type BuildingGlbVariant =
  | "indian_house"
  | "indian_apartment"
  | "indian_market_row"
  | "kirana_shop";

export interface BuildingData {
  id: string;
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  rotY: number;
  color: string;
  roofColor: string;
  hasWaterTank: boolean;
  hasAcUnits: boolean;
  hasCompoundWall: boolean;
  hasMumty: boolean;
  awningVariant: "red" | "teal" | "none";
  district: DistrictId;
  style: BuildingStyle;
  glbVariant?: BuildingGlbVariant;
  signText?: string;
  signColor?: string;
}

export interface PropBoxData {
  id: string;
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  rotY: number;
  kind:
    | "chai_stall"
    | "food_cart"
    | "food_kiosk"
    | "kirana_shop"
    | "parked_auto"
    | "bus_stop"
    | "auto_stand"
    | "railway_station";
  color: string;
  label?: string;
}

export interface SpeedBreakerData {
  id: string;
  x: number;
  z: number;
  rotY: number;
}

export interface PotholeData {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface TreeData {
  x: number;
  z: number;
  scale: number;
  species: "neem_tree" | "banyan_tree" | "peepal_tree" | "palm_tree";
  rotY: number;
}

export interface LightPoleData {
  x: number;
  z: number;
  rotY: number;
}

export interface HoardingData {
  id: string;
  x: number;
  z: number;
  rotY: number;
  text: string;
  subtext: string;
  bg: string;
  fg: string;
}

export interface GaliWireData {
  x: number;
  z: number;
  length: number;
  rotY: number;
  y: number;
}

export interface CityLayout {
  buildings: BuildingData[];
  props: PropBoxData[];
  speedBreakers: SpeedBreakerData[];
  potholes: PotholeData[];
  trees: TreeData[];
  lightPoles: LightPoleData[];
  hoardings: HoardingData[];
  galiWires: GaliWireData[];
  bougainvilleas: Array<{ x: number; z: number; scale: number; rotY: number }>;
  intersections: [number, number][];
}

function createRng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const DISTRICT_PALETTES: Record<DistrictId, string[]> = {
  // Grounded, weathered Delhi stucco, sandstone & limewash palettes (zero neon toy-block RGB)
  market: ["#C87D55", "#D4A359", "#B86552", "#C9B393", "#B58D4E"],
  college: ["#DDD3BE", "#B96B52", "#8FA296", "#C8C1B4", "#C7A782"],
  colony: ["#D9CBB2", "#C7D2C0", "#CFA38A", "#C4CFD6", "#E0CEAE"],
  railway: ["#8C939C", "#A8A39B", "#9E5B52", "#B58362", "#6F7680"],
  commercial: ["#ECEAE4", "#DCE1E7", "#CED6DF", "#C2CBD6", "#D2DADC"],
  highway: ["#A6967E", "#8A857C", "#78808C"],
  cp_osm: ["#EFEADE", "#EAE4D8", "#CFD9E4", "#DED4C2"],
  india_gate_osm: ["#C97A57", "#D9A87E", "#E6D5BE", "#B96B4A"],
  old_delhi_osm: ["#B55239", "#D98A4E", "#E5B58A", "#9E3B2B"],
  karol_bagh_osm: ["#D97706", "#E2B488", "#CBD5E1"],
  rajouri_garden_osm: ["#BBD0E4", "#DDD2C2", "#94A3B8"],
  hauz_khas_osm: ["#9F917A", "#E2C3A4", "#7C9070"],
};

const MARKET_SIGNS = [
  "शर्मा जी स्वीट्स",
  "बाबू चाय वाला",
  "गुप्ता जनरल स्टोर",
  "मेडिकल स्टोर • 24x7",
  "देसी तड़का ढाबा",
  "राजू ऑटो पार्ट्स",
  "पंक्चर रिपेयर",
  "सोनू हेयर सैलून",
];

const COLONY_SIGNS = [
  "अग्रवाल किराना स्टोर",
  "शर्मा मेडिकल हॉल",
  "जनरल स्टोर",
  "टेलर्स & ड्राई क्लीन",
];

const COLLEGE_SIGNS = [
  "पप्पू फ़ोटोकॉपी",
  "चाय & मैगी पॉइंट",
  "बुक डिपो • नोट्स",
  "चिंटू साइबर कैफ़े",
];

const DISTRICT_TO_STYLE: Record<DistrictId, BuildingStyle> = {
  colony: "residential_colony",
  market: "market_shop",
  commercial: "commercial_office",
  college: "college_block",
  railway: "rail_depot",
  highway: "highway_edge",
  cp_osm: "commercial_office",
  india_gate_osm: "commercial_office",
  old_delhi_osm: "market_shop",
  karol_bagh_osm: "market_shop",
  rajouri_garden_osm: "commercial_office",
  hauz_khas_osm: "residential_colony",
};

let cachedLayout: CityLayout | null = null;

export function getCityLayout(): CityLayout {
  if (!cachedLayout) {
    cachedLayout = generateCityLayout();
  }
  return cachedLayout;
}

export function generateCityLayout(): CityLayout {
  const rand = createRng(202605);
  const buildings: BuildingData[] = [];
  const props: PropBoxData[] = [];
  const speedBreakers: SpeedBreakerData[] = [];
  const potholes: PotholeData[] = [];
  const trees: TreeData[] = [];
  const lightPoles: LightPoleData[] = [];
  const hoardings: HoardingData[] = [];
  const galiWires: GaliWireData[] = [];
  const bougainvilleas: Array<{ x: number; z: number; scale: number; rotY: number }> = [];
  const intersections: [number, number][] = [];

  for (const rx of ROAD_COORDS) {
    for (const rz of ROAD_COORDS) {
      intersections.push([rx, rz]);
    }
  }

  const edges = [-142, ...ROAD_COORDS, 142];
  const speciesList: TreeData["species"][] = [
    "peepal_tree",
    "neem_tree",
    "banyan_tree",
    "palm_tree",
  ];

  // Track which hero blocks get handcrafted layouts
  // Block index mapping:
  // edges = [-142, -112, -56, 0, 56, 112, 142]
  // ix=0: -142..-112, ix=1: -112..-56, ix=2: -56..0, ix=3: 0..56, ix=4: 56..112, ix=5: 112..142
  for (let ix = 0; ix < edges.length - 1; ix++) {
    for (let iz = 0; iz < edges.length - 1; iz++) {
      const x0 = edges[ix] + ROAD_WIDTH / 2 + 2;
      const x1 = edges[ix + 1] - ROAD_WIDTH / 2 - 2;
      const z0 = edges[iz] + ROAD_WIDTH / 2 + 2;
      const z1 = edges[iz + 1] - ROAD_WIDTH / 2 - 2;

      const bw = x1 - x0;
      const bd = z1 - z0;
      if (bw < 12 || bd < 12) continue;

      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const district = getDistrictAt(cx, cz);

      // 1. PUBLIC PARK ("Shanti Vatika") — Block (-56..0, 0..56) => [-47..-9, 9..47]
      if (ix === 2 && iz === 3) {
        trees.push(
          { x: -39, z: 17, scale: 1.05, species: "peepal_tree", rotY: 0.4 },
          { x: -17, z: 17, scale: 0.96, species: "banyan_tree", rotY: 1.9 },
          { x: -39, z: 39, scale: 1.02, species: "neem_tree", rotY: 2.7 },
          { x: -17, z: 39, scale: 1.08, species: "palm_tree", rotY: 0.9 },
          { x: -28, z: 42, scale: 0.9, species: "palm_tree", rotY: 2.1 }
        );
        bougainvilleas.push(
          { x: -11.5, z: 11.5, scale: 0.95, rotY: 0.3 },
          { x: -44.5, z: 11.5, scale: 1.0, rotY: 1.6 },
          { x: -11.5, z: 44.5, scale: 0.95, rotY: 2.8 },
          { x: -44.5, z: 44.5, scale: 0.9, rotY: 4.1 }
        );
        props.push({
          id: "park-chai",
          x: -11.2,
          z: 20,
          w: 2.8,
          h: 2.8,
          d: 2.2,
          rotY: Math.PI / 2,
          kind: "chai_stall",
          color: "#0EA5E9",
        });
        continue;
      }

      // 2. AUTO-RICKSHAW STAND & COMMERCIAL HUB — Block (0..56, 0..56) => [9..47, 9..47]
      if (ix === 3 && iz === 3) {
        props.push(
          {
            id: "main-auto-stand",
            x: 21,
            z: 20,
            w: 10.6,
            h: 4.5,
            d: 7.4,
            rotY: -Math.PI / 2,
            kind: "auto_stand",
            color: "#16A34A",
            label: "AUTO STAND • ऑटो स्टैंड",
          },
          {
            id: "stand-chai",
            x: 13.5,
            z: 31.5,
            w: 2.8,
            h: 2.8,
            d: 2.2,
            rotY: -Math.PI / 2,
            kind: "chai_stall",
            color: "#F97316",
          },
          {
            id: "stand-parked-1",
            x: 11.8,
            z: 14.5,
            w: 1.4,
            h: 1.7,
            d: 2.6,
            rotY: Math.PI,
            kind: "parked_auto",
            color: "#16A34A",
          },
          {
            id: "stand-parked-2",
            x: 11.8,
            z: 25.5,
            w: 1.4,
            h: 1.7,
            d: 2.6,
            rotY: Math.PI,
            kind: "parked_auto",
            color: "#EAB308",
          }
        );
        // Commercial mid-rise backdrop behind the Auto Stand
        buildings.push(
          {
            id: "b-auto-hub-1",
            x: 38.5,
            z: 20,
            w: 14.5,
            h: 24,
            d: 14,
            rotY: -Math.PI / 2,
            color: "#E4E1DB",
            roofColor: "#475569",
            hasWaterTank: true,
            hasAcUnits: true,
            hasCompoundWall: false,
            hasMumty: false,
            awningVariant: "none",
            district: "commercial",
            style: "commercial_office",
          },
          {
            id: "b-auto-hub-2",
            x: 35,
            z: 39,
            w: 17,
            h: 18,
            d: 12,
            rotY: Math.PI,
            color: "#D6DCE3",
            roofColor: "#475569",
            hasWaterTank: true,
            hasAcUnits: true,
            hasCompoundWall: false,
            hasMumty: false,
            awningVariant: "none",
            district: "commercial",
            style: "commercial_office",
          }
        );
        trees.push(
          { x: 11, z: 44, scale: 1.0, species: "neem_tree", rotY: 0.7 },
          { x: 44, z: 11, scale: 0.95, species: "palm_tree", rotY: 1.4 }
        );
        continue;
      }

      // 3. INDIA GATE MEMORIAL LAWNS — Block (0..56, 56..112) => [9..47, 65..103]
      if (ix === 3 && iz === 4) {
        // Avenue trees flanking Kartavya Path walkway (keeps center sightline open!)
        trees.push(
          { x: 14, z: 69, scale: 1.05, species: "palm_tree", rotY: 0.2 },
          { x: 26, z: 69, scale: 0.98, species: "neem_tree", rotY: 1.5 },
          { x: 38, z: 69, scale: 1.02, species: "banyan_tree", rotY: 2.3 },
          { x: 14, z: 99, scale: 1.0, species: "palm_tree", rotY: 3.1 },
          { x: 26, z: 99, scale: 1.04, species: "peepal_tree", rotY: 0.8 },
          { x: 38, z: 99, scale: 0.96, species: "neem_tree", rotY: 4.0 }
        );
        bougainvilleas.push(
          { x: 11, z: 74, scale: 0.9, rotY: 0 },
          { x: 11, z: 94, scale: 0.9, rotY: 1.5 }
        );
        continue;
      }

      // 4. NEW DELHI RAILWAY STATION — Block (56..112, 56..112) => [65..103, 65..103]
      if (ix === 4 && iz === 4) {
        props.push(
          {
            id: `rail-station-${ix}-${iz}`,
            x: cx,
            z: cz,
            w: 27,
            h: 10.6,
            d: 26,
            rotY: Math.PI,
            kind: "railway_station",
            color: "#B91C1C",
            label: "नई दिल्ली जंक्शन",
          },
          {
            id: "rail-bus-stop",
            x: x0 + 3.5,
            z: z1 - 3,
            w: 6.4,
            h: 2.6,
            d: 4.6,
            rotY: 0,
            kind: "bus_stop",
            color: "#0284C7",
          }
        );
        trees.push(
          { x: x0 + 1.5, z: z0 + 1.5, scale: 0.95, species: "peepal_tree", rotY: 0.6 },
          { x: x1 - 1.5, z: z1 - 1.5, scale: 1.0, species: "neem_tree", rotY: 2.2 }
        );
        continue;
      }

      // 5. CONNAUGHT PLACE WEST & EAST BACKDROPS (Carve cleanly clear of x=±12.8 colonnades!)
      if ((ix === 2 || ix === 3) && iz === 2) {
        const isWest = ix === 2;
        const bx = isWest ? -33.5 : 33.5;
        buildings.push(
          {
            id: `cp-back-${ix}-n`,
            x: bx,
            z: -37.5,
            w: 16,
            h: isWest ? 16 : 26,
            d: 14,
            rotY: isWest ? Math.PI / 2 : -Math.PI / 2,
            color: isWest ? "#C9B393" : "#DCE1E7",
            roofColor: "#475569",
            hasWaterTank: true,
            hasAcUnits: true,
            hasCompoundWall: false,
            hasMumty: false,
            awningVariant: isWest ? "red" : "none",
            district: "commercial",
            style: isWest ? "market_shop" : "commercial_office",
            signText: isWest ? "राजीव चौक प्लाज़ा" : undefined,
            signColor: "#F4C420",
          },
          {
            id: `cp-back-${ix}-s`,
            x: bx,
            z: -18.5,
            w: 16,
            h: isWest ? 13 : 20,
            d: 14,
            rotY: isWest ? Math.PI / 2 : -Math.PI / 2,
            color: isWest ? "#D4A359" : "#CFD8E1",
            roofColor: "#475569",
            hasWaterTank: true,
            hasAcUnits: true,
            hasCompoundWall: false,
            hasMumty: isWest,
            awningVariant: isWest ? "teal" : "none",
            district: "commercial",
            style: isWest ? "market_shop" : "commercial_office",
          }
        );
        // Chai tapri & bougainvillea accents right beside colonnade ends (ZERO road clip!)
        props.push({
          id: `cp-chai-${ix}`,
          x: isWest ? -19.5 : 19.5,
          z: -10.8,
          w: 2.8,
          h: 2.8,
          d: 2.2,
          rotY: Math.PI,
          kind: isWest ? "chai_stall" : "food_kiosk",
          color: "#F97316",
        });
        bougainvilleas.push({
          x: isWest ? -18.5 : 18.5,
          z: -44.2,
          scale: 0.9,
          rotY: isWest ? 0.5 : 2.1,
        });
        trees.push(
          { x: isWest ? -44 : 44, z: -44, scale: 1.0, species: "banyan_tree", rotY: 0.8 },
          { x: isWest ? -44 : 44, z: -12, scale: 0.96, species: "palm_tree", rotY: 2.4 }
        );
        continue;
      }

      // 6. NARROW NEIGHBORHOOD LANES (Gali!) inside Market (ix=1, iz=1) & Colony (ix=1, iz=4)
      const isGaliBlock = (ix === 1 && iz === 1) || (ix === 1 && iz === 4);
      if (isGaliBlock) {
        const isMarketGali = ix === 1 && iz === 1;
        // 6.8m wide east-west lane at z = cz flanked tightly by shops/houses
        const laneHalf = 3.4;
        const northZ = (z0 + (cz - laneHalf)) / 2;
        const southZ = (z1 + (cz + laneHalf)) / 2;
        const rowDepth = Math.min(13.5, cz - laneHalf - z0 - 0.8);

        buildings.push(
          {
            id: `gali-${ix}-${iz}-nw`,
            x: x0 + bw * 0.27,
            z: northZ,
            w: 11,
            h: isMarketGali ? 8.2 : 9.1,
            d: rowDepth,
            rotY: 0,
            color: isMarketGali ? "#C87D55" : "#E0CEAE",
            roofColor: "#475569",
            hasWaterTank: true,
            hasAcUnits: true,
            hasCompoundWall: !isMarketGali,
            hasMumty: true,
            awningVariant: isMarketGali ? "red" : "none",
            district,
            style: isMarketGali ? "market_shop" : "residential_colony",
            glbVariant: isMarketGali ? "indian_market_row" : "indian_house",
            signText: isMarketGali ? "सदर बाज़ार गली" : undefined,
            signColor: "#FACC15",
          },
          {
            id: `gali-${ix}-${iz}-ne`,
            x: x1 - bw * 0.25,
            z: northZ,
            w: 11.5,
            h: isMarketGali ? 9.6 : 16.0,
            d: rowDepth,
            rotY: 0,
            color: isMarketGali ? "#B86552" : "#D9CBB2",
            roofColor: "#475569",
            hasWaterTank: true,
            hasAcUnits: true,
            hasCompoundWall: !isMarketGali,
            hasMumty: false,
            awningVariant: isMarketGali ? "teal" : "none",
            district,
            style: isMarketGali ? "market_shop" : "residential_colony",
            glbVariant: isMarketGali ? undefined : "indian_apartment",
            signText: isMarketGali ? "शर्मा जी स्वीट्स" : undefined,
            signColor: "#FB923C",
          },
          {
            id: `gali-${ix}-${iz}-sw`,
            x: x0 + bw * 0.27,
            z: southZ,
            w: 11.5,
            h: isMarketGali ? 8.2 : 9.1,
            d: rowDepth,
            rotY: Math.PI,
            color: isMarketGali ? "#D4A359" : "#C7D2C0",
            roofColor: "#475569",
            hasWaterTank: true,
            hasAcUnits: true,
            hasCompoundWall: !isMarketGali,
            hasMumty: true,
            awningVariant: isMarketGali ? "teal" : "none",
            district,
            style: isMarketGali ? "market_shop" : "residential_colony",
            glbVariant: isMarketGali ? undefined : "indian_house",
            signText: isMarketGali ? "गुप्ता जनरल स्टोर" : "अग्रवाल किराना",
            signColor: "#FACC15",
          },
          {
            id: `gali-${ix}-${iz}-se`,
            x: x1 - bw * 0.25,
            z: southZ,
            w: 11,
            h: isMarketGali ? 8.2 : 10,
            d: rowDepth,
            rotY: Math.PI,
            color: isMarketGali ? "#C9B393" : "#CFA38A",
            roofColor: "#475569",
            hasWaterTank: true,
            hasAcUnits: true,
            hasCompoundWall: !isMarketGali,
            hasMumty: false,
            awningVariant: isMarketGali ? "red" : "none",
            district,
            style: isMarketGali ? "market_shop" : "residential_colony",
            glbVariant: isMarketGali ? "indian_market_row" : undefined,
            signText: isMarketGali ? "बाबू चाय वाला" : undefined,
            signColor: "#FACC15",
          }
        );

        // Overhead crisscrossing electrical & festoon wires spanning the narrow gali!
        for (let wx = x0 + 6; wx <= x1 - 6; wx += 7) {
          galiWires.push({
            x: wx,
            z: cz,
            length: laneHalf * 2 + 2.2,
            rotY: 0.25 * (Math.sin(wx) > 0 ? 1 : -1),
            y: 5.4 + (Math.abs(wx) % 3) * 0.35,
          });
        }
        // Corner chai stall & kirana shop at gali mouth + parked scooter inside!
        props.push(
          {
            id: `gali-chai-${ix}-${iz}`,
            x: x1 - 2.2,
            z: cz + 1.4,
            w: 2.7,
            h: 2.7,
            d: 2.1,
            rotY: -Math.PI / 2,
            kind: "chai_stall",
            color: "#F97316",
          },
          {
            id: `gali-kirana-${ix}-${iz}`,
            x: x0 + 3.2,
            z: cz - 1.4,
            w: 4.8,
            h: 4.6,
            d: 4.2,
            rotY: Math.PI / 2,
            kind: "kirana_shop",
            color: "#38BDF8",
          },
          {
            id: `gali-scooter-${ix}-${iz}`,
            x: cx,
            z: cz - 2.0,
            w: 1.0,
            h: 1.3,
            d: 1.9,
            rotY: Math.PI / 2,
            kind: "parked_auto",
            color: "#64748B",
          }
        );
        bougainvilleas.push(
          { x: x0 + 1.8, z: z0 + 2.0, scale: 0.9, rotY: 0.4 },
          { x: x1 - 2.0, z: z1 - 1.8, scale: 0.9, rotY: 2.5 }
        );
        trees.push(
          { x: x0 + 1.5, z: z1 - 1.5, scale: 0.9, species: "neem_tree", rotY: 1.1 },
          { x: x1 - 1.5, z: z0 + 1.5, scale: 0.92, species: "peepal_tree", rotY: 3.1 }
        );
        continue;
      }

      // 7. Standard Varied District Blocks (2x2 or 1x1 sub-buildings with distinct district identity)
      const subCols = bw > 32 ? 2 : 1;
      const subRows = bd > 32 ? 2 : 1;
      const cellW = bw / subCols;
      const cellD = bd / subRows;
      const style = DISTRICT_TO_STYLE[district];

      for (let sc = 0; sc < subCols; sc++) {
        for (let sr = 0; sr < subRows; sr++) {
          const bx = x0 + cellW * (sc + 0.5);
          const bz = z0 + cellD * (sr + 0.5);
          const w = cellW * (0.66 + rand() * 0.14);
          const d = cellD * (0.66 + rand() * 0.14);

          let h = 8 + rand() * 11;
          if (district === "commercial") h = 16 + rand() * 20;
          else if (district === "colony") h = 7.5 + rand() * 7;
          else if (district === "market") h = 7.5 + rand() * 8.5;
          else if (district === "college") h = 10 + rand() * 8;

          const palette = DISTRICT_PALETTES[district];
          const color = palette[Math.floor(rand() * palette.length)];

          // Sprinkle real CC0 Indian GLB architecture on key slots for high visual diversity!
          let glbVariant: BuildingGlbVariant | undefined;
          const slotPick = rand();
          if (district === "colony" && subCols === 2 && slotPick < 0.34) {
            glbVariant = slotPick < 0.19 ? "indian_house" : "indian_apartment";
          } else if (district === "market" && subCols === 2 && slotPick < 0.32) {
            glbVariant = slotPick < 0.2 ? "indian_market_row" : "kirana_shop";
          }

          const signPool =
            district === "market"
              ? MARKET_SIGNS
              : district === "college"
              ? COLLEGE_SIGNS
              : COLONY_SIGNS;
          const hasSign =
            !glbVariant &&
            rand() > 0.38 &&
            district !== "commercial" &&
            district !== "highway";

          // Rotate buildings to face nearest outer road
          let rotY = 0;
          if (sr === 0) rotY = Math.PI;
          else if (sr === subRows - 1) rotY = 0;
          if (sc === 0 && sr === 0 && rand() > 0.5) rotY = -Math.PI / 2;

          buildings.push({
            id: `b-${ix}-${iz}-${sc}-${sr}`,
            x: bx,
            z: bz,
            w: glbVariant === "indian_house" ? 8.7 : glbVariant === "indian_apartment" ? 10.6 : glbVariant === "indian_market_row" ? 10.9 : glbVariant === "kirana_shop" ? 4.9 : w,
            h: glbVariant === "indian_apartment" ? 15.8 : glbVariant === "indian_house" ? 9.3 : glbVariant === "indian_market_row" ? 8.2 : glbVariant === "kirana_shop" ? 4.7 : h,
            d: glbVariant === "indian_house" ? 8.7 : glbVariant === "indian_apartment" ? 10.4 : glbVariant === "indian_market_row" ? 9.9 : glbVariant === "kirana_shop" ? 4.4 : d,
            rotY,
            color,
            roofColor: "#475569",
            hasWaterTank: !glbVariant && rand() > 0.25,
            hasAcUnits: !glbVariant && rand() > 0.3,
            hasCompoundWall: !glbVariant && (district === "colony" || (district === "college" && rand() > 0.5)),
            hasMumty: !glbVariant && (district === "colony" || district === "market") && rand() > 0.55,
            awningVariant:
              district === "market" || district === "college"
                ? rand() > 0.5
                  ? "red"
                  : "teal"
                : "none",
            district,
            style,
            glbVariant,
            signText: hasSign
              ? signPool[Math.floor(rand() * signPool.length)]
              : undefined,
            signColor: rand() > 0.5 ? "#F4C420" : "#FB923C",
          });
        }
      }

      // Street furniture & Indian vendors on block perimeter sidewalks
      if (rand() > 0.28) {
        const pick = rand();
        props.push({
          id: `vendor-${ix}-${iz}`,
          x: x0 + 2.1,
          z: cz + (rand() - 0.5) * 9,
          w: 2.8,
          h: 2.8,
          d: 2.2,
          rotY: Math.PI / 2,
          kind: pick < 0.42 ? "chai_stall" : pick < 0.72 ? "food_kiosk" : "food_cart",
          color: "#F97316",
        });
      }

      if (rand() > 0.5 && (district === "market" || district === "college" || district === "colony")) {
        props.push({
          id: `bus-${ix}-${iz}`,
          x: cx,
          z: z1 - 2.6,
          w: 6.4,
          h: 2.6,
          d: 4.5,
          rotY: 0,
          kind: "bus_stop",
          color: "#0284C7",
        });
      }

      if (district === "colony" && rand() > 0.4) {
        bougainvilleas.push({
          x: x0 + 1.8,
          z: z1 - 1.8,
          scale: 0.85 + rand() * 0.25,
          rotY: rand() * Math.PI * 2,
        });
      }

      // Layered 4-species Indian avenue trees at block corners
      trees.push(
        {
          x: x0 + 1.3,
          z: z0 + 1.3,
          scale: 0.84 + rand() * 0.34,
          species: speciesList[Math.floor(rand() * speciesList.length)],
          rotY: rand() * Math.PI * 2,
        },
        {
          x: x1 - 1.3,
          z: z1 - 1.3,
          scale: 0.84 + rand() * 0.34,
          species: speciesList[Math.floor(rand() * speciesList.length)],
          rotY: rand() * Math.PI * 2,
        }
      );
    }
  }

  // Speed breakers, potholes & streetlights on grid roads
  for (const r of ROAD_COORDS) {
    speedBreakers.push({ id: `sb-x-${r}-1`, x: r, z: 28, rotY: 0 });
    speedBreakers.push({ id: `sb-z-${r}-1`, x: -28, z: r, rotY: Math.PI / 2 });

    potholes.push({ id: `ph-1-${r}`, x: r + 2.5, z: -84, radius: 1.3 });
    potholes.push({ id: `ph-2-${r}`, x: -84, z: r - 2.2, radius: 1.1 });

    for (let d = -120; d <= 120; d += 40) {
      if (ROAD_COORDS.some((rc) => Math.abs(rc - d) < 10)) continue;
      lightPoles.push({ x: r + ROAD_WIDTH / 2 + 1.15, z: d, rotY: Math.PI });
      lightPoles.push({ x: d, z: r - ROAD_WIDTH / 2 - 1.15, rotY: Math.PI / 2 });
    }
  }

  // Authentic Delhi Bilingual Arterial Hoardings (positioned clear of road lanes!)
  hoardings.push(
    {
      id: "h-1",
      x: -13.5,
      z: 13.0,
      rotY: Math.PI / 5,
      text: "शांति वाटिका पार्क",
      subtext: "SHANTI VATIKA • PUBLIC PARK",
      bg: "#14532D",
      fg: "#FEF3C7",
    },
    {
      id: "h-2",
      x: 13.5,
      z: 11.2,
      rotY: -Math.PI / 5,
      text: "AUTO STAND • ऑटो स्टैंड",
      subtext: "METER SE CHALEN • CNG",
      bg: "#1E3A8A",
      fg: "#FACC15",
    },
    {
      id: "h-3",
      x: -10.5,
      z: -48.5,
      rotY: Math.PI / 2,
      text: "सदर बाज़ार • MARKET",
      subtext: "CHANDNI CHOWK ← 50m",
      bg: "#7C2D12",
      fg: "#FEF3C7",
    },
    {
      id: "h-4",
      x: 10.5,
      z: 62.5,
      rotY: -Math.PI / 2,
      text: "INDIA GATE • कर्तव्य पथ",
      subtext: "AMAR JAWAN JYOTI →",
      bg: "#78350F",
      fg: "#FEF3C7",
    }
  );

  // Parked autos/scooters on roadsides (safely on outer apron, clear of player spawn [3.2, -10])
  const parkedSpots: [number, number, number][] = [
    [-6.9, -24, 0],
    [6.9, 36, Math.PI],
    [-48.5, -18, 0],
    [63.5, 22, Math.PI],
    [-63.5, 42, 0],
  ];
  parkedSpots.forEach(([x, z, rotY], idx) => {
    props.push({
      id: `parked-auto-${idx}`,
      x,
      z,
      w: 1.45,
      h: 1.65,
      d: 2.5,
      rotY,
      kind: "parked_auto",
      color: idx % 2 === 0 ? "#16A34A" : "#EAB308",
    });
  });

  void CITY_HALF_SIZE;

  return {
    buildings,
    props,
    speedBreakers,
    potholes,
    trees,
    lightPoles,
    hoardings,
    galiWires,
    bougainvilleas,
    intersections,
  };
}
