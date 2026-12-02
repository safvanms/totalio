/*
 * Admin announcement emails add their own greeting ("Hi <first name>,") and
 * sign-off ("— The Totalio team" + website). If the admin also typed a greeting
 * or a sign-off into the message, they'd show up twice, so they're removed here.
 * Used by the server (the real email) and the admin preview, so both match.
 */

const GREETING = /^(hi|hello|hey|hii+|dear|greetings|good (morning|afternoon|evening))\b[^\n]{0,40}$/i;

const SIGN_OFF = [
  /^[-–—\s]*(the\s+)?(team\s+)?totalio(\s+team)?[.!]?$/i,
  /^(best|kind|warm|warmest)?\s*(regards|wishes)[,.!]?$/i,
  /^(thanks|thank you|cheers|sincerely|yours (truly|sincerely)|with love)[,.!]?$/i,
  /^(https?:\/\/)?(www\.)?totalio\.in\/?$/i,
];

/** The message without a leading greeting or trailing sign-off the template already adds. */
export function cleanAnnouncement(message: string): string {
  const lines = message.replace(/\r\n?/g, "\n").trim().split("\n");
  const blank = (s: string | undefined) => !s || !s.trim();

  // Leading greetings (may be more than one, e.g. "Hi Muhammed," + "Hello,").
  while (lines.length && (blank(lines[0]) || GREETING.test(lines[0].trim()))) lines.shift();
  // Trailing sign-off lines.
  while (lines.length && (blank(lines.at(-1)) || SIGN_OFF.some((re) => re.test(lines.at(-1)!.trim())))) lines.pop();

  return lines.join("\n").trim();
}

/** First name for the greeting. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";
