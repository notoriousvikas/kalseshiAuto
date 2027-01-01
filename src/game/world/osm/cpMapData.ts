"use client";

import { useEffect, useState } from "react";
import type { OsmDataset, OsmNavEdge, OsmNavNode } from "./types";

let cachedData: OsmDataset | null = null;
let inflightPromise: Promise<OsmDataset> | null = null;
let cachedAdjacency: Map<number, OsmNavEdge[]> | null = null;
let cachedNodeMap: Map<number, OsmNavNode> | null = null;

/** Load locally cached Connaught Place OSM dataset (same-origin static JSON; zero external API calls) */
export function loadCpOsmData(): Promise<OsmDataset> {
  if (cachedData) return Promise.resolve(cachedData);
  if (!inflightPromise) {
    inflightPromise = fetch("/data/map/connaught-place.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<OsmDataset>;
      })
      .then((data) => {
        cachedData = data;
        buildNavIndex(data);
        return data;
      })
      .catch((err) => {
        inflightPromise = null;
        throw err;
      });
  }
  return inflightPromise;
}

export function getCachedCpOsmData(): OsmDataset | null {
  return cachedData;
}

export function useCpOsmData(): OsmDataset | null {
  const [data, setData] = useState<OsmDataset | null>(cachedData);
  useEffect(() => {
    if (cachedData) {
      setData(cachedData);
      return;
    }
    let alive = true;
    loadCpOsmData()
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((err) => console.warn("Failed to load local CP OSM map:", err));
    return () => {
      alive = false;
    };
  }, []);
  return data;
}

function buildNavIndex(data: OsmDataset) {
  const nMap = new Map<number, OsmNavNode>();
  const adj = new Map<number, OsmNavEdge[]>();
  for (const n of data.navGraph.nodes) {
    nMap.set(n.id, n);
  }
  for (const e of data.navGraph.edges) {
    let list = adj.get(e.from);
    if (!list) {
      list = [];
      adj.set(e.from, list);
    }
    list.push(e);
  }
  cachedNodeMap = nMap;
  cachedAdjacency = adj;
}

function findNearestNavNode(data: OsmDataset, x: number, z: number): OsmNavNode | null {
  let best: OsmNavNode | null = null;
  let bestD = Infinity;
  for (const n of data.navGraph.nodes) {
    const d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

function runAStar(
  adj: Map<number, OsmNavEdge[]>,
  nMap: Map<number, OsmNavNode>,
  sNode: OsmNavNode,
  gNode: OsmNavNode
): [number, number][] | null {
  const gScore = new Map<number, number>([[sNode.id, 0]]);
  const fScore = new Map<number, number>([
    [sNode.id, Math.hypot(gNode.x - sNode.x, gNode.z - sNode.z)],
  ]);
  const cameFrom = new Map<number, number>();
  const open = new Set<number>([sNode.id]);
  const closed = new Set<number>();

  let iters = 0;
  while (open.size > 0 && iters++ < 2600) {
    let curId = -1;
    let bestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        curId = id;
      }
    }
    if (curId === -1) break;
    if (curId === gNode.id) {
      const path: [number, number][] = [];
      let k: number | undefined = curId;
      while (k !== undefined) {
        const nd = nMap.get(k);
        if (nd) path.push([nd.x, nd.z]);
        k = cameFrom.get(k);
      }
      return path.reverse();
    }

    open.delete(curId);
    closed.add(curId);

    const edges = adj.get(curId);
    if (!edges) continue;
    const curG = gScore.get(curId) ?? Infinity;
    for (const e of edges) {
      if (closed.has(e.to)) continue;
      const tentative = curG + e.dist;
      if (tentative < (gScore.get(e.to) ?? Infinity)) {
        cameFrom.set(e.to, curId);
        gScore.set(e.to, tentative);
        const nb = nMap.get(e.to);
        const h = nb ? Math.hypot(gNode.x - nb.x, gNode.z - nb.z) : 0;
        fScore.set(e.to, tentative + h);
        open.add(e.to);
      }
    }
  }
  return null;
}

/**
 * Directed A* shortest-path query on real OpenStreetMap Connaught Place road graph.
 * Respects one-way streets first, with undirected fallback only if a pedestrian island disconnects.
 */
export function findOsmRoute(
  start: [number, number],
  goal: [number, number]
): [number, number][] | null {
  const data = cachedData;
  if (!data || !cachedAdjacency || !cachedNodeMap) return null;

  const sNode = findNearestNavNode(data, start[0], start[1]);
  const gNode = findNearestNavNode(data, goal[0], goal[1]);
  if (!sNode || !gNode) return null;
  if (sNode.id === gNode.id) return [[sNode.x, sNode.z]];

  const directed = runAStar(cachedAdjacency, cachedNodeMap, sNode, gNode);
  if (directed) return directed;

  // Undirected fallback for preview routing when starting near a one-way kerb node
  const bidir = new Map<number, OsmNavEdge[]>();
  for (const e of data.navGraph.edges) {
    if (!bidir.has(e.from)) bidir.set(e.from, []);
    if (!bidir.has(e.to)) bidir.set(e.to, []);
    bidir.get(e.from)!.push(e);
    bidir.get(e.to)!.push({ ...e, from: e.to, to: e.from, oneway: false });
  }
  return runAStar(bidir, cachedNodeMap, sNode, gNode);
}

export const CP_OSM_CENTER: [number, number] = [11.8, -580];
export const CP_OSM_CLIP_RADIUS = 465;

export function isPointInCpOsmZone(x: number, z: number): boolean {
  if (z < -180 && z >= -232 && Math.abs(x) <= 14) return true; // Janpath connector corridor
  return Math.hypot(x - CP_OSM_CENTER[0], z - CP_OSM_CENTER[1]) <= CP_OSM_CLIP_RADIUS + 10;
}
