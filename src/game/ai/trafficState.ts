export type VehicleAiState =
  | "SPAWN"
  | "FOLLOW_LANE"
  | "SLOW_DOWN"
  | "STOP"
  | "ROUNDABOUT_ARC"
  | "TURN"
  | "RESUME"
  | "APPROACH_STOP"
  | "PULL_IN"
  | "WAIT"
  | "MERGE_BACK";

export type PedestrianAiState =
  | "IDLE"
  | "WALK"
  | "WAIT_AT_CROSSING"
  | "CROSS"
  | "CONVERSE"
  | "BROWSE_STALL"
  | "WAIT_BUS_STOP"
  | "PARK_STROLL"
  | "SEATED";

export type StopReason =
  | "NONE"
  | "RED_LIGHT"
  | "AMBER_LIGHT"
  | "VEHICLE_AHEAD"
  | "PLAYER_AHEAD"
  | "BUS_STOP"
  | "CROSSING_WAIT";

export type TrafficSignalPhase = "NS_GREEN" | "NS_AMBER" | "EW_GREEN" | "EW_AMBER";

/** Shared live signal state read by IndianCity traffic-signal lenses (0 React re-renders/frame) */
export const trafficSignalRef: {
  current: { phase: TrafficSignalPhase; nsGreen: boolean; ewGreen: boolean };
} = {
  current: { phase: "NS_GREEN", nsGreen: true, ewGreen: false },
};

export interface AiDebugSnapshot {
  phase: TrafficSignalPhase;
  nsGreen: boolean;
  vehicleCount: number;
  pedestrianCount: number;
  cowCount: number;
  stuckCount: number;
  vehicles: Array<{
    id: string;
    kind: string;
    state: VehicleAiState;
    reason: StopReason;
    speed: number;
  }>;
  pedestrians: Array<{ id: string; state: PedestrianAiState; reason: StopReason }>;
}

export const aiDebugSnapshotRef: { current: AiDebugSnapshot } = {
  current: {
    phase: "NS_GREEN",
    nsGreen: true,
    vehicleCount: 0,
    pedestrianCount: 0,
    cowCount: 0,
    stuckCount: 0,
    vehicles: [],
    pedestrians: [],
  },
};
