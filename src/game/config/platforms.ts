import { DistrictId, PlatformId, RaceCheckpoint } from "@/types/game";

export interface PlatformConfig {
  id: PlatformId;
  name: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  badgeText: string;
  baseRatePer100m: number;
  timeFactor: number;
  surgeChance: number;
  passengerTypes: string[];
}

export const PLATFORMS: Record<PlatformId, PlatformConfig> = {
  lapido: {
    id: "lapido",
    name: "Lapido",
    tagline: "Tez & Sasta!",
    primaryColor: "#84CC16",
    secondaryColor: "#FACC15",
    badgeText: "BUDGET EXPRESS",
    baseRatePer100m: 38,
    timeFactor: 0.85, // Tighter timer, rewards speed
    surgeChance: 0.1,
    passengerTypes: ["College Bro", "Hostel Student", "Delivery Hustler"],
  },
  tola: {
    id: "tola",
    name: "Tola",
    tagline: "Har Gali Mein Surge!",
    primaryColor: "#22C55E",
    secondaryColor: "#0F172A",
    badgeText: "DYNAMIC SURGE",
    baseRatePer100m: 52,
    timeFactor: 1.0,
    surgeChance: 0.65,
    passengerTypes: ["IT Techie", "Bargain Aunty", "Office Latecomer"],
  },
  suger: {
    id: "suger",
    name: "Suger",
    tagline: "Shahi Sawaari VIP",
    primaryColor: "#A855F7",
    secondaryColor: "#FACC15",
    badgeText: "PREMIUM VIP",
    baseRatePer100m: 85,
    timeFactor: 1.15,
    surgeChance: 0.25,
    passengerTypes: ["Shaadi Guest", "Startup Founder", "Bollywood Extra"],
  },
};

export interface LandmarkStop {
  id: string;
  label: string;
  district: DistrictId;
  pos: [number, number, number];
}

// 10 Iconic Delhi Locations (road-aligned pickup, dropoff & discoverable points)
export const LANDMARK_STOPS: LandmarkStop[] = [
  { id: "connaught-place", label: "Connaught Place", district: "commercial", pos: [0, 0.2, -18] },
  { id: "india-gate", label: "India Gate", district: "commercial", pos: [0, 0.2, 88] },
  { id: "chandni-chowk", label: "Chandni Chowk", district: "market", pos: [-56, 0.2, -56] },
  { id: "karol-bagh", label: "Karol Bagh", district: "market", pos: [-112, 0.2, -28] },
  { id: "hauz-khas", label: "Hauz Khas", district: "colony", pos: [-56, 0.2, 112] },
  { id: "rajouri-garden", label: "Rajouri Garden", district: "colony", pos: [-112, 0.2, 56] },
  { id: "new-delhi-station", label: "New Delhi Railway Station", district: "railway", pos: [56, 0.2, 56] },
  { id: "igi-airport", label: "IGI Airport", district: "highway", pos: [-148, 0.2, 112] },
  { id: "kashmere-gate", label: "Kashmere Gate", district: "college", pos: [56, 0.2, -112] },
  { id: "noida-border", label: "Noida Border", district: "highway", pos: [148, 0.2, 0] },
];

export const RACE_CHECKPOINTS: RaceCheckpoint[] = [
  { id: 1, label: "Connaught Avenue", pos: [0, 0.2, -56] },
  { id: 2, label: "Chandni Chowk Turn", pos: [-56, 0.2, -56] },
  { id: 3, label: "Ring Road Sprint", pos: [-56, 0.2, -148] },
  { id: 4, label: "North Campus Gate", pos: [56, 0.2, -56] },
  { id: 5, label: "Junction Station", pos: [56, 0.2, 56] },
  { id: 6, label: "Finish: Cyber Hub", pos: [0, 0.2, 0] },
];
export const PASSENGER_NAMES = [
  "Bunty Sharma",
  "Pinky Verma",
  "Raju Rastogi",
  "Guddu Bhaiya",
  "Sweety Kapoor",
  "Chintu Mishra",
  "Babita Ji",
  "Pappu Pager",
  "Munna Bhai",
  "Kiran Sethi",
];
