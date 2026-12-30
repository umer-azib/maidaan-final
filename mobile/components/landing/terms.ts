// The words of the Terms page, shared by the website and the Android app.
import { POLICY_DATE, type PolicyDoc } from "./policy";

export const TERMS: PolicyDoc = {
  title: "Terms",
  eyebrow: "The basic rules",
  date: POLICY_DATE,
  intro: "Maidaan is a student project that covers Lahore. It is not a registered company. These are the rules for using the website and the Android app.",
  sections: [
    {
      id: "account",
      title: "Your account",
      text: ["Use your real name and your own email address and phone number. Keep your password private. You are responsible for what is done with your account."],
    },
    {
      id: "matches",
      title: "Matches and chats",
      text: [
        "Only create matches you plan to play. The captain decides who joins. If you can't come, leave the match early so that someone else can take your place.",
        "Be respectful. No abuse, threats, harassment, spam or pretending to be someone else.",
      ],
    },
    {
      id: "bookings",
      title: "Bookings",
      text: ["You pay at the venue, not in the app. Book only hours you plan to use, and cancel early if your plans change. Venues marked as a demo listing are examples, not real bookings."],
    },
    {
      id: "venues",
      title: "Venue owners",
      text: ["List only venues you run or may act for. Keep prices, hours, photos and contact details correct, and honour the bookings you receive."],
    },
    {
      id: "photos",
      title: "Photos and messages",
      text: ["Share only what you have the right to share, and nothing illegal or offensive."],
    },
    {
      id: "coach",
      title: "AI Coach",
      text: ["AI answers can be wrong. They are general tips, not medical advice. Stop if you feel pain, and ask a doctor about injuries."],
    },
    {
      id: "limits",
      title: "What we can't promise",
      text: ["The app may have mistakes, be unavailable or lose information. We don't run the matches or the venues and we don't check who the players are, so take care when you meet people and play."],
    },
    {
      id: "breaking",
      title: "If someone breaks the rules",
      text: ["An administrator can remove a captain or venue owner role, hide a venue or suspend an account. You can ask about a decision by email."],
    },
  ],
};
