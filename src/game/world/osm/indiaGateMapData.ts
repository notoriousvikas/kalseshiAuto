"use client";

import { useEffect, useState } from "react";
import type { OsmDataset, OsmNavEdge, OsmNavNode } from "./types";

let cachedIgData: OsmDataset | null = null;
let inflightIgPromise: Promise<OsmDataset> | null = null;
let cachedIgAdj: Map<number, OsmNavEdge[]> | null = null;
let cachedIgNodes: Map<number, OsmNavNode> | null = null;

/** Load locally cached India Gate & Central Vista OSM dataset (same-origin JSON; zero runtime API calls) */
export function loadIndiaGateOsmData(): Promise<OsmDataset> {
  if (cachedIgData) return Promise.resolve(cachedIgData);
  if (!inflightIgPromise) {
    inflightIgPromise = fetch("/data/map/india-gate.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<OsmDataset>;
      })
      .then((data) => {
        cachedIgData = data;
        const nMap = new Map<number, OsmNavNode>();
        const adj = new Map<number, OsmNavEdge[]>();
        for (const n of data.navGraph.nodes) nMap.set(n.id, n);
        for (const e of data.navGraph.edges) {
          let list = adj.get(e.from);
          if (!list) {
            list = [];
            adj.set(e.from, list);
          }
          list.push(e);
        }
        cachedIgNodes = nMap;
        cachedIgAdj = adj;
        return data;
      })
      .catch((err) => {
        inflightIgPromise = null;
        throw err;
      });
  }
  return inflightIgPromise;
}

export function useIndiaGateOsmData(): OsmDataset | null {
  const [data, setData] = useState<OsmDataset | null>(cachedIgData);
  useEffect(() => {
    if (cachedIgData) {
      setData(cachedIgData);
      return;
    }
    let alive = true;
    loadIndiaGateOsmData()
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((err) => console.warn("Failed to load local India Gate OSM map:", err));
    return () => {
      alive = false;
    };
  }, []);
  return data;
}

export function findIndiaGateRoute(
  start: [number, number],
  goal: [number, number]
): [number, number][] | null {
  const data = cachedIgData;
  if (!data || !cachedIgAdj || !cachedIgNodes) return null;
  const nearest = (x: number, z: number) => {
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
  };
  const s = nearest(start[0], start[1]);
  const g = nearest(goal[0], goal[1]);
  if (!s || !g) return null;
  if (s.id === g.id) return [[s.x, s.z]];
  const gScore = new Map([[s.id, 0]]);
  const fScore = new Map([[s.id, Math.hypot(g.x - s.x, g.z - s.z)]]);
  const came = new Map<number, number>();
  const open = new Set([s.id]);
  const closed = new Set<number>();
  let it = 0;
  while (open.size > 0 && it++ < 1800) {
    let cur = -1;
    let bestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        cur = id;
      }
    }
    if (cur === -1) break;
    if (cur === g.id) {
      const out: [number, number][] = [];
      let k: number | undefined = cur;
      while (k !== undefined) {
        const nd = cachedIgNodes.get(k);
        if (nd) out.push([nd.x, nd.z]);
        k = came.get(k);
      }
      return out.reverse();
    }
    open.delete(cur);
    closed.add(cur);
    const edges = cachedIgAdj.get(cur) || [];
    const cg = gScore.get(cur) ?? Infinity;
    for (const e of edges) {
      if (closed.has(e.to)) continue;
      const t = cg + e.dist;
      if (t < (gScore.get(e.to) ?? Infinity)) {
        came.set(e.to, cur);
        gScore.set(e.to, t);
        const nb = cachedIgNodes.get(e.to);
        fScore.set(e.to, t + (nb ? Math.hypot(g.x - nb.x, g.z - nb.z) : 0));
        open.add(e.to);
      }
    }
  }
  return null;
}

export const INDIA_GATE_CENTER: [number, number] = [973.03, 1636.37];
export const INDIA_GATE_CLIP_RADIUS = 520;
export const KARTAVYA_PATH_WEST: [number, number] = [509.55, 1609.13];
