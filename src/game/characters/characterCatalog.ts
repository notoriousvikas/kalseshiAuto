export type CharacterId = "priya" | "vikram" | "raju" | "babu";

export interface CharacterProfile {
  id: CharacterId;
  name: string;
  role: string;
  description: string;
  modelPath: string;
  scale: number;
  badgeColor: string;
  personalityLine: string;
}

export const CHARACTER_CATALOG: CharacterProfile[] = [
  {
    id: "priya",
    name: "Priya",
    role: "Connaught Place Racer",
    description:
      "Fearless young Delhi driver in a magenta kurta-top, denim jeans, and braided hair. Fastest reflexes in CP.",
    modelPath: "/assets/models/priya-rigged.glb",
    scale: 1.0,
    badgeColor: "#EC4899",
    personalityLine: "Left lane khali hai, full throttle!",
  },
  {
    id: "babu",
    name: "Babu Bhaiya",
    role: "Old Delhi Legend",
    description:
      "Iconic khaki-uniformed Delhi auto-rickshaw pilot with shoulder gamcha and handlebar moustache.",
    modelPath: "/assets/models/babu-rigged.glb",
    scale: 1.0,
    badgeColor: "#FACC15",
    personalityLine: "Meter down, kalesh up!",
  },
  {
    id: "raju",
    name: "Raju",
    role: "Chandni Chowk Local",
    description:
      "Seasoned neighborhood driver in classic cream kurta-pajama who knows every shortcut to India Gate.",
    modelPath: "/assets/models/raju-rigged.glb",
    scale: 1.0,
    badgeColor: "#0EA5E9",
    personalityLine: "5-star rating guaranteed, bhaiya!",
  },
  {
    id: "vikram",
    name: "Vikram",
    role: "Campus Commuter",
    description:
      "Street-smart DU grad in casual green tee, jeans, and sneakers treating every Sawaari like a sprint.",
    modelPath: "/assets/models/vikram-rigged.glb",
    scale: 1.0,
    badgeColor: "#10B981",
    personalityLine: "Time par pahunchana mera farz hai!",
  },
];

export function getCharacterProfile(id: CharacterId): CharacterProfile {
  return CHARACTER_CATALOG.find((c) => c.id === id) ?? CHARACTER_CATALOG[0];
}
