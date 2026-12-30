// The words of the Privacy Policy, shared by the website and the Android app.
// Each line describes what the code does today. Change it when the code changes.
export const POLICY_EMAIL = "cobybrand001@gmail.com";
export const POLICY_DATE = "30 December 2026";
const INTRO =
  "Maidaan is a student project that covers Lahore. It is not a registered company. This page explains, in plain English, what information the website and Android app use, who can see it and how to have it deleted.";

export interface PolicySection {
  id: string;
  title: string;
  text?: string[];
  points?: { label: string; text: string }[];
  after?: string[];
}
/** One public page of rules or promises, shown by PolicyScene. */
export interface PolicyDoc {
  title: string;
  eyebrow: string;
  date: string;
  intro: string;
  sections: PolicySection[];
}

const SECTIONS: PolicySection[] = [
  {
    id: "collect",
    title: "What we keep",
    text: ["You give us most of this yourself when you use Maidaan."],
    points: [
      { label: "Account details", text: "Your name, email address, roles and the date you joined. Supabase handles your password. We do not keep it in our own tables and cannot read it." },
      { label: "Phone number", text: "Players add one during setup. Venue owners add a contact number for their venue." },
      { label: "Area and sports", text: "The city and area you choose, your sports and your skill levels. We do not read your device's location." },
      { label: "Photos", text: "A profile photo if you add one, and the photos venue owners add to their venues." },
      { label: "Venues", text: "Name, address, map pin, description, courts, prices, opening hours and approval history." },
      { label: "Teams and matches", text: "Teams, matches you create or join, join requests with any message you write, and invites." },
      { label: "Bookings", text: "The court, date, hours, price, booking status and any cancellation reason. You pay at the venue, so the app does not ask for card or bank details." },
      { label: "Chats", text: "Messages you send in match groups and direct chats, and when you sent them." },
      { label: "Assistant chats", text: "Your questions to AI Coach and the Maidaan assistant, and the answers." },
      { label: "Support queries", text: "The type, subject, message, replies and a screenshot if you attach one." },
      { label: "Notifications", text: "Alerts about your matches, invites, chats, bookings, venues and support queries." },
    ],
  },
  {
    id: "google",
    title: "If you use Google sign-in",
    text: [
      "Google sign-in is optional and may not always be available. If you use it, Google shares your name, email address and profile picture with Supabase, which handles our logins. We never receive your Google password. Administrator accounts can't be used with Google.",
      "We use the name and email for your account. The picture's web address may stay in your Supabase login record, but Maidaan does not show it or use it as your profile photo.",
    ],
  },
  {
    id: "ai",
    title: "What is sent to Gemini and Groq",
    text: ["AI Coach and the Maidaan assistant use Google Gemini. If Gemini does not answer, the same request goes to Groq."],
    points: [
      { label: "What may be sent", text: "The question you type. For coaching, also your sport, your skill level for it, and up to four of your recent coaching questions with their answers. For questions about the app, also parts of our help documents." },
      { label: "What we do not add", text: "Your name, email address, phone number, bookings, matches, or chats with other people. The app writes answers about your own bookings and matches itself, without the AI." },
      { label: "What we try to remove", text: "Email addresses, phone numbers, CNIC numbers and card numbers typed into a question. This can miss some, so please do not type private details." },
      { label: "Voice", text: "Where voice input is available, your phone or browser turns speech into text and may use its own provider to do so. Maidaan receives the text, not a recording." },
    ],
    after: ["Google and Groq handle what they receive under their own terms."],
  },
  {
    id: "see",
    title: "Who can see what",
    points: [
      { label: "Anyone signed in", text: "Open matches, and the name, photo and skill level of the captain and players in a match. Also approved venues with their photos, address and contact number." },
      { label: "Match captains", text: "When you ask to join: your name, photo, sports, skill level, area and message." },
      { label: "Team captains", text: "The name, sports and skill level of people in their team, but not their email address or phone number." },
      { label: "Venue owners", text: "The name of the person who booked, with the booking details." },
      { label: "Chat members", text: "Everything sent in that chat, with the sender's name." },
      { label: "Administrators", text: "Account details, phone numbers, areas, venue details and support queries. They need these to approve venues, help people and suspend accounts." },
      { label: "Only you, in the app", text: "Your assistant chats. A player's phone number is shown only to that player and to administrators." },
    ],
    after: [
      "Profile and venue photos have public web addresses, so anyone who has the exact link can open them. Support screenshots are private and open through links that stop working after ten minutes.",
      "The people who run the project can reach the database, including chats, when they need to fix a problem or answer a request.",
    ],
  },
  {
    id: "services",
    title: "Services we use",
    text: ["These companies are based outside Pakistan, so your information may be handled in other countries. Like most online services, they can see technical details such as your IP address when your device connects to them."],
    points: [
      { label: "Supabase", text: "Login, account emails, the database and photo storage." },
      { label: "Render", text: "Runs our server. Its logs can include account ID numbers and error details." },
      { label: "Vercel", text: "Hosts this website." },
      { label: "Google", text: "Gemini for AI answers, optional sign-in, and Google Maps as a backup map or when you open a venue in it." },
      { label: "Groq", text: "Backup AI answers." },
      { label: "OpenStreetMap and unpkg", text: "The main map. Your device loads map pictures from OpenStreetMap and the map software from unpkg, so they can tell which part of the map you view." },
      { label: "Open-Meteo and wttr.in", text: "Weather. Our server sends them only the map position of an area or venue, not who asked." },
    ],
    after: ["Maidaan has no ads, analytics or advertising trackers."],
  },
  {
    id: "device",
    title: "What stays on your device",
    text: [
      "Your browser or phone stores your login, light or dark mode, chosen areas, current role, alert choice and whether you have seen the guide.",
      "It also keeps a copy of recent assistant chats and unsent questions. Logging out deletes that copy from the device. The chats stay in your account until you clear them."
    ],
  },
  {
    id: "keep",
    title: "How long we keep it",
    text: [
      "We have no automatic deletion date. Information stays until you delete it in the app, or until we delete it after you ask.",
      "You can change your profile details and clear your assistant chats yourself. When you remove or replace your profile photo and save, the old file is deleted from storage. Venue photos stay in storage until you ask us to delete them.",
      "Supabase, Render, Vercel, Google and Groq may keep their own logs or backups for a time that they set.",
    ],
  },
  {
    id: "delete",
    title: "How to ask for deletion",
    text: [
      "There is no delete account button yet. Email us from the address on your account and say whether you want everything deleted or only certain items. We do this by hand, so it is not instant.",
      "Deleting an account also removes its profile, the matches it created, and its chat messages, assistant chats and support queries. Bookings and stored pictures are separate, so we have to delete those by hand too.",
      "You can also ask what we hold about you, or ask us to correct it.",
    ],
  },
  {
    id: "changes",
    title: "Changes to this page",
    text: ["If the app starts using information differently, we will update this page and the date at the top."],
  },
];

export const PRIVACY: PolicyDoc = { title: "Privacy Policy", eyebrow: "Your information", date: POLICY_DATE, intro: INTRO, sections: SECTIONS };
