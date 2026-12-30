/** The words on the website. Everything here must be true of the app today. */

export const MENU = [
  { id: "features", label: "Features" },
  { id: "how", label: "How it works" },
  { id: "venues", label: "For venues" },
  { id: "faq", label: "FAQ" },
];

export const PROBLEMS = [
  { title: "Players cancel at the last minute", text: "One message an hour before the game, and the whole team is looking for a replacement." },
  { title: "Solo players can't find games", text: "You want to play tonight, but every match is arranged in a group chat you are not in." },
  { title: "Courts are hard to compare", text: "Prices, free hours and locations are spread over phone calls and social media pages." },
];

export const FEATURES = [
  { title: "Find matches", text: "See open matches by sport and area, with the date, skill level, fee and spots left. Ask to join in one tap." },
  { title: "Book courts by the hour", text: "See each court's free hours and prices, and choose one hour or several in a row. Pay at the venue." },
  { title: "Live chat", text: "Talk to the squad in the match group, or to one person directly. Messages arrive as they are sent." },
  { title: "Re-invites", text: "A captain who turned a player down can invite them back when a spot opens. The player answers on the spot." },
  { title: "AI coach", text: "Short tips for your sport and level, by text or voice. It can also look up free courts for you." },
];

export const STEPS = [
  {
    id: "players",
    label: "Players",
    steps: [
      { title: "Set up your profile", text: "Create an account, confirm your email, and choose your sports and skill level." },
      { title: "Find a match or a court", text: "Filter by sport and area. Ask to join a match, or book free hours on a court." },
      { title: "Get your answer and play", text: "The captain accepts or declines. Once you are in, the match chat opens for you." },
    ],
  },
  {
    id: "captains",
    label: "Captains",
    steps: [
      { title: "Turn on captain mode", text: "Create an account, then add your team from your profile." },
      { title: "Create a match", text: "Set the sport, place, time, fee, skill level and how many players you need." },
      { title: "Choose your players", text: "Accept or decline each request, invite players back, and plan the game in the group chat." },
    ],
  },
  {
    id: "owners",
    label: "Venue owners",
    steps: [
      { title: "Register your venue", text: "Create an account, then choose Register a Sports Venue in your profile." },
      { title: "Add the details", text: "Add your courts, hourly prices, opening hours, photos and map location." },
      { title: "Get approved and take bookings", text: "An admin reviews your venue. After approval, players can find it and book it." },
    ],
  },
];

export const SCREENS = [
  { file: "discover", title: "Open matches in Lahore", alt: "Discover screen listing football and badminton matches with dates, places, fees and spots left" },
  { file: "match", title: "Match details", alt: "Match screen showing 11 of 14 spots filled, the venue and a Request to join button" },
  { file: "slots", title: "Hourly slots", alt: "Venue screen with hourly padel slots, one hour chosen and the total to pay at the venue" },
  { file: "coach", title: "AI coach", alt: "AI coach answering a question about a padel court on Saturday evening with free courts" },
];

export const VENUE_POINTS = [
  { title: "Courts", text: "List each court with its sport and its price per hour." },
  { title: "Opening hours", text: "Set your weekly hours once. The hourly slots are made from them." },
  { title: "Approval", text: "An admin checks every venue before players can see it." },
  { title: "Bookings", text: "See new, current and past bookings in one place. Two bookings can't take the same hour." },
];

export const QUESTIONS = [
  { q: "What does Maidaan cost?", a: "Creating an account and using the app is free. You pay the venue for a court, and a match can have a fee per player, which is shown before you ask to join." },
  { q: "Which areas does it cover?", a: "Only Lahore for now. You can search by area, such as DHA, Gulberg, Johar Town, Model Town and Bahria Town." },
  { q: "How do I pay for a booking?", a: "You pay at the venue. The app shows the full price before you book, and takes no online payment." },
  { q: "Are the venues and matches real?", a: "Not yet. The listings are demos that show how Maidaan works. Their prices and times are examples, so please don't travel to a venue because of them." },
  { q: "How does the AI coach work?", a: "You ask a question by text or voice, and it answers with short tips for your sport and skill level. It can also show your own bookings and free courts, but it never books or cancels for you. Its tips can be wrong, and it does not give medical advice." },
];
