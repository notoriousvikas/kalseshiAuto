export interface OsmRoad {
  id: string;
  name: string;
  highway: string;
  width: number;
  oneway: boolean;
  roundabout: boolean;
  pts: [number, number][];
  chunk: string;
}

export interface OsmTrafficLoop {
  pts: [number, number][];
  closed: boolean;
}

export type OsmBuildingStyle =
  | "cp_colonial"
  | "cp_modern_tower"
  | "cp_commercial"
  | "cp_civic"
  | "ig_monument"
  | "ig_lutyens_palace"
  | "ig_civic"
  | "ig_lutyens"
  | "od_red_fort"
  | "od_mosque"
  | "od_bazaar"
  | "od_heritage"
  | "kb_commercial"
  | "kb_market"
  | "rg_mall"
  | "rg_colony"
  | "hk_ruins"
  | "hk_cafe";

export interface OsmBuilding {
  id: string;
  name: string;
  style: OsmBuildingStyle;
  height: number;
  heightSource: "osm" | "estimated";
  cx: number;
  cz: number;
  roofColor: string;
  pts: [number, number][];
  chunk: string;
}

export interface OsmPark {
  id: string;
  name: string;
  pts: [number, number][];
}

export interface OsmSignal {
  id: string;
  x: number;
  z: number;
}

export interface OsmMetroGate {
  id: string;
  name: string;
  x: number;
  z: number;
}

export interface OsmLandmark {
  id: string;
  name: string;
  x: number;
  z: number;
  kind: string;
}

export interface OsmNavNode {
  id: number;
  x: number;
  z: number;
}

export interface OsmNavEdge {
  from: number;
  to: number;
  dist: number;
  hw: string;
  oneway: boolean;
  name: string;
}

export interface OsmDataset {
  meta: {
    district: string;
    license: string;
    attribution: string;
    sourceEndpoint: string;
    osmTimestamp: string | null;
    anchorLatLon: [number, number];
    worldOrigin: [number, number];
    worldScale: number;
    clipRadiusMeters: number;
    chunkSizeMeters: number;
    janpathConnector: {
      southPortal: [number, number];
      northTarget: [number, number];
      width: number;
    };
    counts: {
      osmRoadWaysInBbox: number;
      roads: number;
      buildings: number;
      buildingsWithOsmHeight: number;
      buildingsWithEstimatedHeight: number;
      parks: number;
      signals: number;
      metroGates: number;
      navNodes: number;
      navEdges: number;
      chunks: number;
    };
  };
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  roads: OsmRoad[];
  trafficLoops: {
    innerCircle?: OsmTrafficLoop;
    middleCircle?: OsmTrafficLoop;
    outerCircle?: OsmTrafficLoop;
    cHexagon?: OsmTrafficLoop;
  };
  buildings: OsmBuilding[];
  parks: OsmPark[];
  waters?: OsmPark[];
  signals: OsmSignal[];
  metroGates: OsmMetroGate[];
  landmarks: OsmLandmark[];
  navGraph: {
    nodes: OsmNavNode[];
    edges: OsmNavEdge[];
  };
}
