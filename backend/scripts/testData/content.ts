/**
 * Fictional people and matches, plus real Lahore venues.
 * Venue names, positions and addresses: (c) OpenStreetMap contributors, ODbL.
 */
import type { Sport, SkillLevel } from "../../src/models/supabaseRepo.js";

type Color = [number, number, number];
export type AccountKey =
  | "admin1" | "owner1" | "owner2" | "captain1" | "captain2"
  | "player1" | "player2" | "player3" | "player4";
export const accountKey = (email: string) => email.split(/[.@]/)[0] as AccountKey;

export interface PlayerContent {
  sports: Partial<Record<Sport, SkillLevel>>;
  area: string;
  phone: string;
  look: { background: Color; shirt: Color; hair: Color; skin: Color; longHair: boolean };
  team?: { name: string; sport: Sport; members: AccountKey[] };
}
const black: Color = [38, 30, 30];
const brown: Color = [84, 54, 38];
// +92 000 is not a real Pakistani prefix, so nobody can be called by mistake.
export const players: Partial<Record<AccountKey, PlayerContent>> = {
  captain1: {
    sports: { cricket: "advanced", football: "intermediate" }, area: "Model Town", phone: "+920000000001",
    look: { background: [184, 226, 120], shirt: [24, 70, 52], hair: black, skin: [198, 148, 112], longHair: false },
    team: { name: "Ravi Tigers", sport: "cricket", members: ["player1", "player3"] },
  },
  captain2: {
    sports: { badminton: "advanced", padel: "intermediate" }, area: "DHA Phase 4", phone: "+920000000002",
    look: { background: [250, 196, 164], shirt: [128, 44, 84], hair: brown, skin: [222, 176, 140], longHair: true },
    team: { name: "Shalimar Smashers", sport: "badminton", members: ["player2", "player4"] },
  },
  player1: {
    sports: { cricket: "intermediate", football: "beginner" }, area: "Johar Town", phone: "+920000000003",
    look: { background: [160, 208, 236], shirt: [214, 88, 38], hair: black, skin: [186, 134, 98], longHair: false },
  },
  player2: {
    sports: { badminton: "advanced", padel: "beginner" }, area: "Gulberg III", phone: "+920000000004",
    look: { background: [226, 206, 244], shirt: [52, 82, 152], hair: black, skin: [214, 166, 130], longHair: true },
  },
  player3: {
    sports: { football: "advanced", cricket: "beginner" }, area: "Samanabad", phone: "+920000000005",
    look: { background: [250, 222, 140], shirt: [40, 44, 56], hair: brown, skin: [204, 154, 116], longHair: false },
  },
  player4: {
    sports: { padel: "intermediate", badminton: "beginner" }, area: "Bahria Town", phone: "+920000000006",
    look: { background: [168, 226, 210], shirt: [170, 54, 60], hair: brown, skin: [228, 184, 150], longHair: true },
  },
};

export interface VenueContent {
  owner: "owner1" | "owner2";
  name: string;
  osm: string;
  latitude: number;
  longitude: number;
  address: string;
  areaId: string;
  courts: { sport: Sport; playFormat: string; surface: string; isIndoor: boolean; playerCapacity: number; price: number }[];
}
const cricket = { sport: "cricket", playFormat: "Hard-ball", surface: "Turf", isIndoor: false, playerCapacity: 22, price: 12000 } as const;
const tapeBall = { sport: "cricket", playFormat: "Tape-ball", surface: "Grass", isIndoor: false, playerCapacity: 22, price: 7000 } as const;
const football = { sport: "football", playFormat: "7-a-side", surface: "Grass", isIndoor: false, playerCapacity: 14, price: 6000 } as const;
const badminton = { sport: "badminton", playFormat: "Doubles", surface: "Hard court", isIndoor: false, playerCapacity: 4, price: 1500 } as const;
const padel = { sport: "padel", playFormat: "Doubles", surface: "Artificial turf", isIndoor: false, playerCapacity: 4, price: 5000 } as const;

export const venues: VenueContent[] = [
  { owner: "owner1", name: "Lawrence Cricket Ground", osm: "way/618635251", latitude: 31.55212, longitude: 74.3327, address: "Racecourse Road, G.O.R., Lahore", areaId: "shadman", courts: [cricket, tapeBall] },
  { owner: "owner1", name: "Model Town Football Club", osm: "way/360108934", latitude: 31.49318, longitude: 74.32267, address: "North Avenue, Block D, Model Town, Lahore", areaId: "model-town", courts: [football, football] },
  { owner: "owner1", name: "Pure Padel", osm: "node/14206757012", latitude: 31.45561, longitude: 74.38141, address: "Street 17, Sector KK, Punjab Cooperative Housing Society, Lahore", areaId: "dha-phase-4", courts: [padel, padel] },
  { owner: "owner1", name: "Safari Villas Sports Complex", osm: "node/11738700552", latitude: 31.38688, longitude: 74.19504, address: "Safari Villas, Bahria Town, Lahore", areaId: "bahria-town", courts: [badminton, badminton] },
  { owner: "owner1", name: "Sabsazar Cricket Stadium", osm: "way/618370859", latitude: 31.51913, longitude: 74.2679, address: "Sabzazar Road, Sabzazar, Lahore", areaId: "sabzazar", courts: [tapeBall] },
  { owner: "owner1", name: "Hanif Cricket Ground", osm: "way/316884476", latitude: 31.53893, longitude: 74.30431, address: "Jinnah Colony, Samanabad, Lahore", areaId: "samanabad", courts: [tapeBall] },
  { owner: "owner2", name: "Gao Shala Sports Centre", osm: "relation/20584922", latitude: 31.60374, longitude: 74.29621, address: "Dhoop Sari, Qasurpura, Lahore", areaId: "ravi-road", courts: [tapeBall, football] },
  { owner: "owner2", name: "Lahore Railway Cricket Grounds", osm: "way/618368082", latitude: 31.57159, longitude: 74.34298, address: "Jacob Road, Muhammad Nagar, Lahore", areaId: "garhi-shahu", courts: [cricket] },
  { owner: "owner2", name: "Punjab Stadium", osm: "way/27736338", latitude: 31.51079, longitude: 74.33196, address: "Off Ferozepur Road, Lahore", areaId: "ferozepur-road", courts: [football] },
];
const COURT_NAMES: Record<Sport, (n: number) => string> = {
  cricket: (n) => `Cricket Net ${n}`,
  football: (n) => `Football Turf ${n}`,
  padel: (n) => `Padel Court ${String.fromCharCode(64 + n)}`,
  badminton: (n) => `Badminton Court ${n}`,
};
/** Courts are numbered for each sport, for example "Padel Court A" and "Padel Court B". */
export const namedCourts = (venue: VenueContent) =>
  venue.courts.map((court, index) => ({
    ...court,
    name: COURT_NAMES[court.sport](venue.courts.slice(0, index + 1).filter((item) => item.sport === court.sport).length),
  }));
export const venueDescription = (venue: VenueContent) =>
  `Name and map position: © OpenStreetMap contributors (${venue.osm}).`;
/** Slots come from the weekly opening hours, so the seed only sets each court's length and price. */
export const SLOT_MINUTES = 90;

export interface MatchContent {
  captain: "captain1" | "captain2";
  sport: Sport;
  title: string;
  format: string;
  venue: string;
  area: string;
  skillLevel: SkillLevel;
  total: number;
  players: AccountKey[];
  inDays: number;
  startTime: string;
  cost: number;
}
// player1 has joined only the first match, so the others are free for request tests.
export const matches: MatchContent[] = [
  { captain: "captain1", sport: "cricket", title: "Sabzazar Tape-Ball Evening", format: "Tape-ball", venue: "Sabsazar Cricket Stadium", area: "Sabzazar", skillLevel: "intermediate", total: 12, players: ["player1", "player3"], inDays: 4, startTime: "18:00", cost: 600 },
  { captain: "captain1", sport: "cricket", title: "Lawrence Hard-Ball Morning", format: "Hard-ball", venue: "Lawrence Cricket Ground", area: "Shadman", skillLevel: "advanced", total: 16, players: [], inDays: 6, startTime: "09:00", cost: 800 },
  { captain: "captain1", sport: "football", title: "Model Town 7-a-side", format: "7-a-side", venue: "Model Town Football Club", area: "Model Town", skillLevel: "beginner", total: 14, players: ["player3"], inDays: 5, startTime: "17:30", cost: 450 },
  { captain: "captain1", sport: "football", title: "Model Town 5-a-side", format: "5-a-side", venue: "Model Town Football Club", area: "Model Town", skillLevel: "intermediate", total: 10, players: ["player3", "player4"], inDays: 8, startTime: "20:00", cost: 600 },
  { captain: "captain2", sport: "padel", title: "Padel Doubles, One Spot Left", format: "Doubles", venue: "Pure Padel", area: "DHA Phase 4", skillLevel: "intermediate", total: 4, players: ["player2", "player4"], inDays: 5, startTime: "19:00", cost: 1250 },
  { captain: "captain2", sport: "padel", title: "Padel For Beginners", format: "Doubles", venue: "Pure Padel", area: "DHA Phase 4", skillLevel: "beginner", total: 4, players: [], inDays: 7, startTime: "17:00", cost: 1250 },
  { captain: "captain2", sport: "badminton", title: "Safari Doubles Challenge", format: "Doubles", venue: "Safari Villas Sports Complex", area: "Bahria Town", skillLevel: "advanced", total: 4, players: ["player2"], inDays: 6, startTime: "18:30", cost: 400 },
  { captain: "captain2", sport: "badminton", title: "Badminton Social", format: "Doubles", venue: "Safari Villas Sports Complex", area: "Bahria Town", skillLevel: "beginner", total: 6, players: ["player4"], inDays: 9, startTime: "16:00", cost: 300 },
];
