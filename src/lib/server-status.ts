/*
 * What people are told when the problem is on our side, not theirs: the server (or its
 * database) is busy, waking up or briefly down. Shared by the website (lib/api-client.ts) and
 * the phone app (mobile/src/lib/api.ts), so both say the same thing. "Check your connection"
 * is only for when the device really is offline.
 */

export const SERVER_BUSY = "Totalio's server is busy for a moment. Please wait a few seconds and try again. Your data is safe.";
export const SERVER_UNREACHABLE = "Couldn't reach Totalio's server. It's probably busy for a moment, so please wait a few seconds and try again.";
export const SERVER_SLOW = "Totalio's server is taking longer than usual. Please wait a moment and try again.";
export const SERVER_ERROR = "Something went wrong on our side. Please try again in a moment.";
export const OFFLINE = "You're offline. Check your connection and try again.";
/** The bar shown above the page while the server isn't answering. */
export const SERVER_BANNER = "Totalio's server is busy right now. We're reconnecting, so please wait a moment. Your data is safe.";

/** 502/503/504: the server or the platform in front of it couldn't answer just now. */
export const isServerTrouble = (status: number) => status === 502 || status === 503 || status === 504;

/** The message for a failed answer: the server's own words, else a plain one (the platform's 5xx pages carry none). */
export function failedMessage(status: number, serverError?: string | null): string {
  if (serverError) return serverError;
  if (isServerTrouble(status)) return SERVER_BUSY;
  if (status >= 500) return SERVER_ERROR;
  return `Request failed (${status})`;
}
