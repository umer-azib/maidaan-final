/**
 * Fictional people and matches, real Lahore venues, and demo venues with "Demo" in the name.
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
  /** Left waiting, so approval can be tested. */
  pending?: boolean;
  name: string;
  /** Missing for a demo venue, which does not exist. Its pin is in a public park. */
  osm?: string;
  latitude: number;
  longitude: number;
  address: string;
  areaId: string;
  subAreaId?: string;
  /** price is for one hour. */
  courts: { sport: Sport; playFormat: string; surface: string; isIndoor: boolean; playerCapacity: number; price: number }[];
}
const cricket = { sport: "cricket", playFormat: "Hard-ball", surface: "Turf", isIndoor: false, playerCapacity: 22, price: 8000 } as const;
const tapeBall = { sport: "cricket", playFormat: "Tape-ball", surface: "Grass", isIndoor: false, playerCapacity: 22, price: 4500 } as const;
const football = { sport: "football", playFormat: "7-a-side", surface: "Grass", isIndoor: false, playerCapacity: 14, price: 4000 } as const;
const badminton = { sport: "badminton", playFormat: "Doubles", surface: "Hard court", isIndoor: false, playerCapacity: 4, price: 1000 } as const;
const padel = { sport: "padel", playFormat: "Doubles", surface: "Artificial turf", isIndoor: false, playerCapacity: 4, price: 3500 } as const;

export const venues: VenueContent[] = [
  { owner: "owner1", name: "Lawrence Cricket Ground", osm: "way/618635251", latitude: 31.55212, longitude: 74.3327, address: "Racecourse Road, G.O.R., Lahore", areaId: "shadman", courts: [cricket, tapeBall] },
  { owner: "owner1", name: "Model Town Football Club", osm: "way/360108934", latitude: 31.49318, longitude: 74.32267, address: "North Avenue, Block D, Model Town, Lahore", areaId: "model-town", subAreaId: "model-town-block-d", courts: [football, football] },
  { owner: "owner1", name: "Pure Padel", osm: "node/14206757012", latitude: 31.45561, longitude: 74.38141, address: "Street 17, Sector KK, Punjab Cooperative Housing Society, Lahore", areaId: "dha", subAreaId: "dha-phase-4", courts: [padel, padel] },
  { owner: "owner1", name: "Safari Villas Sports Complex", osm: "node/11738700552", latitude: 31.38688, longitude: 74.19504, address: "Safari Villas, Bahria Town, Lahore", areaId: "bahria-town", courts: [badminton, badminton] },
  { owner: "owner1", name: "Sabsazar Cricket Stadium", osm: "way/618370859", latitude: 31.51913, longitude: 74.2679, address: "Sabzazar Road, Sabzazar, Lahore", areaId: "sabzazar", courts: [tapeBall] },
  { owner: "owner1", name: "Hanif Cricket Ground", osm: "way/316884476", latitude: 31.53893, longitude: 74.30431, address: "Jinnah Colony, Samanabad, Lahore", areaId: "samanabad", courts: [tapeBall] },
  { owner: "owner2", pending: true, name: "Gao Shala Sports Centre", osm: "relation/20584922", latitude: 31.60374, longitude: 74.29621, address: "Dhoop Sari, Qasurpura, Lahore", areaId: "ravi-road", courts: [tapeBall, football] },
  { owner: "owner2", pending: true, name: "Lahore Railway Cricket Grounds", osm: "way/618368082", latitude: 31.57159, longitude: 74.34298, address: "Jacob Road, Muhammad Nagar, Lahore", areaId: "garhi-shahu", courts: [cricket] },
  { owner: "owner2", pending: true, name: "Punjab Stadium", osm: "way/27736338", latitude: 31.51079, longitude: 74.33196, address: "Off Ferozepur Road, Lahore", areaId: "ferozepur-road", courts: [football] },
  // Added later. The nine above are the first set.
  { owner: "owner1", name: "DHA Sports Complex Phase 5", osm: "way/1570619416", latitude: 31.46425, longitude: 74.39511, address: "DHA Phase 5, Lahore", areaId: "dha", subAreaId: "dha-phase-5", courts: [badminton, badminton, football] },
  { owner: "owner1", name: "Captain Fasih Babar Shaheed Sports Complex", osm: "way/1516148758", latitude: 31.46757, longitude: 74.44331, address: "DHA Phase 6, Lahore", areaId: "dha", subAreaId: "dha-phase-6", courts: [cricket] },
  { owner: "owner1", name: "Bahria Cricket Ground and Academy", osm: "way/444999917", latitude: 31.3741, longitude: 74.17478, address: "Bahria Town, Lahore", areaId: "bahria-town", courts: [cricket, tapeBall] },
  { owner: "owner1", name: "LDA Sports Complex", osm: "way/905256566", latitude: 31.51246, longitude: 74.35868, address: "Gulberg, Lahore", areaId: "gulberg", courts: [badminton, badminton] },
  { owner: "owner1", name: "Sector A1 Sports Complex", osm: "way/842117850", latitude: 31.45962, longitude: 74.32196, address: "Sector A1, Township, Lahore", areaId: "township", subAreaId: "township-sector-a1", courts: [badminton, football] },
  { owner: "owner1", name: "Demo Padel Club DHA Phase 1", latitude: 31.48377, longitude: 74.40032, address: "Near M Block Park, DHA Phase 1, Lahore", areaId: "dha", subAreaId: "dha-phase-1", courts: [padel, padel] },
  { owner: "owner1", name: "Demo Badminton Hall Gulberg 3", latitude: 31.5113, longitude: 74.35278, address: "Near Public Garden, Gulberg 3, Lahore", areaId: "gulberg", subAreaId: "gulberg-iii", courts: [badminton, badminton] },
  { owner: "owner1", name: "Demo Football Turf Johar Town", latitude: 31.47349, longitude: 74.28588, address: "Near Sukhaa Baag, Johar Town, Lahore", areaId: "johar-town", courts: [football, football] },
  { owner: "owner1", name: "Demo Sports Club Cavalry Ground", latitude: 31.50068, longitude: 74.36664, address: "Near Cavalry Ground Park, Cantt, Lahore", areaId: "lahore-cantt", subAreaId: "cavalry-ground", courts: [padel, badminton] },
  { owner: "owner2", name: "Sports Club Phase 6", osm: "way/1516148759", latitude: 31.46804, longitude: 74.44422, address: "DHA Phase 6, Lahore", areaId: "dha", subAreaId: "dha-phase-6", courts: [badminton, football] },
  { owner: "owner2", name: "Model Town Club Ground", osm: "node/5263630034", latitude: 31.48659, longitude: 74.33253, address: "Circular Road, Model Town, Lahore", areaId: "model-town", courts: [tapeBall] },
  { owner: "owner2", name: "Railway Stadium", osm: "way/234077332", latitude: 31.56563, longitude: 74.35065, address: "Garhi Shahu, Lahore", areaId: "garhi-shahu", courts: [football] },
  { owner: "owner2", name: "Demo Cricket Nets Gulberg 2", latitude: 31.5208, longitude: 74.35476, address: "Near T Block Park, Gulberg 2, Lahore", areaId: "gulberg", subAreaId: "gulberg-ii", courts: [tapeBall, tapeBall] },
  { owner: "owner2", name: "Demo Football Arena DHA Phase 8", latitude: 31.50269, longitude: 74.46712, address: "Near S Park, DHA Phase 8, Lahore", areaId: "dha", subAreaId: "dha-phase-8", courts: [football, football] },
  { owner: "owner2", name: "Demo Padel Club Wapda Town", latitude: 31.4319, longitude: 74.25934, address: "Near G3 Block Park, Wapda Town, Lahore", areaId: "wapda-town", courts: [padel] },
  { owner: "owner2", pending: true, name: "Demo Badminton Centre Faisal Town", latitude: 31.48305, longitude: 74.30131, address: "Near Motia Park, Faisal Town, Lahore", areaId: "faisal-town", courts: [badminton, badminton] },
];
/** Owners who were set up before the seed kept a list of venues have these nine. */
export const FIRST_VENUES = venues.slice(0, 9).map((venue) => venue.name);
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
  venue.osm
    ? `Name and map position: © OpenStreetMap contributors (${venue.osm}).`
    : "This venue does not exist. It was added to test the app.";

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
// player1 has joined only two matches, so the others are free for request tests.
export const matches: MatchContent[] = [
  { captain: "captain1", sport: "cricket", title: "Sabzazar Tape-Ball Evening", format: "Tape-ball", venue: "Sabsazar Cricket Stadium", area: "Sabzazar", skillLevel: "intermediate", total: 12, players: ["player1", "player3"], inDays: 4, startTime: "18:00", cost: 600 },
  { captain: "captain1", sport: "cricket", title: "Lawrence Hard-Ball Morning", format: "Hard-ball", venue: "Lawrence Cricket Ground", area: "Shadman", skillLevel: "advanced", total: 16, players: [], inDays: 6, startTime: "09:00", cost: 800 },
  { captain: "captain1", sport: "football", title: "Model Town 7-a-side", format: "7-a-side", venue: "Model Town Football Club", area: "Model Town", skillLevel: "beginner", total: 14, players: ["player3"], inDays: 5, startTime: "17:30", cost: 450 },
  { captain: "captain1", sport: "football", title: "Model Town 5-a-side", format: "5-a-side", venue: "Model Town Football Club", area: "Model Town", skillLevel: "intermediate", total: 10, players: ["player3", "player4"], inDays: 8, startTime: "20:00", cost: 600 },
  { captain: "captain2", sport: "padel", title: "Padel Doubles, One Spot Left", format: "Doubles", venue: "Pure Padel", area: "DHA Phase 4", skillLevel: "intermediate", total: 4, players: ["player2", "player4"], inDays: 5, startTime: "19:00", cost: 1250 },
  { captain: "captain2", sport: "padel", title: "Padel For Beginners", format: "Doubles", venue: "Pure Padel", area: "DHA Phase 4", skillLevel: "beginner", total: 4, players: [], inDays: 7, startTime: "17:00", cost: 1250 },
  { captain: "captain2", sport: "badminton", title: "Safari Doubles Challenge", format: "Doubles", venue: "Safari Villas Sports Complex", area: "Bahria Town", skillLevel: "advanced", total: 4, players: ["player2"], inDays: 6, startTime: "18:30", cost: 400 },
  { captain: "captain2", sport: "badminton", title: "Badminton Social", format: "Doubles", venue: "Safari Villas Sports Complex", area: "Bahria Town", skillLevel: "beginner", total: 6, players: ["player4"], inDays: 9, startTime: "16:00", cost: 300 },
  { captain: "captain1", sport: "cricket", title: "DHA 6 Hard-Ball Sunday", format: "Hard-ball", venue: "Captain Fasih Babar Shaheed Sports Complex", area: "DHA Phase 6", skillLevel: "advanced", total: 14, players: ["player3"], inDays: 5, startTime: "10:00", cost: 900 },
  { captain: "captain1", sport: "cricket", title: "Bahria Tape-Ball Cup", format: "Tape-ball", venue: "Bahria Cricket Ground and Academy", area: "Bahria Town", skillLevel: "beginner", total: 12, players: ["player1"], inDays: 7, startTime: "16:00", cost: 500 },
  { captain: "captain1", sport: "football", title: "Johar Town Night Football", format: "5-a-side", venue: "Demo Football Turf Johar Town", area: "Johar Town", skillLevel: "intermediate", total: 10, players: ["player3"], inDays: 4, startTime: "21:00", cost: 450 },
  { captain: "captain1", sport: "football", title: "DHA 8 Seven-a-side", format: "7-a-side", venue: "Demo Football Arena DHA Phase 8", area: "DHA Phase 8", skillLevel: "advanced", total: 14, players: [], inDays: 10, startTime: "19:00", cost: 550 },
  { captain: "captain2", sport: "badminton", title: "DHA 5 Badminton Ladder", format: "Singles", venue: "DHA Sports Complex Phase 5", area: "DHA Phase 5", skillLevel: "intermediate", total: 6, players: ["player2"], inDays: 4, startTime: "18:00", cost: 350 },
  { captain: "captain2", sport: "badminton", title: "Gulberg Doubles Evening", format: "Doubles", venue: "LDA Sports Complex", area: "Gulberg", skillLevel: "advanced", total: 4, players: ["player2", "player4"], inDays: 8, startTime: "20:00", cost: 400 },
  { captain: "captain2", sport: "padel", title: "Cavalry Padel Morning", format: "Doubles", venue: "Demo Sports Club Cavalry Ground", area: "Cavalry Ground, Cantt", skillLevel: "beginner", total: 4, players: ["player4"], inDays: 6, startTime: "08:00", cost: 900 },
  { captain: "captain2", sport: "padel", title: "DHA 1 Padel Mixer", format: "Doubles", venue: "Demo Padel Club DHA Phase 1", area: "DHA Phase 1", skillLevel: "intermediate", total: 4, players: [], inDays: 9, startTime: "19:00", cost: 900 },
];
