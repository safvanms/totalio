import { z } from "zod";

/*
 * Messages the admin posts for everyone (festival wishes, news, maintenance),
 * and the other site-wide switches on /admin/site. Shared by server and browser.
 */

export const NOTICE_TONES = ["festival", "info", "important"] as const;
export type NoticeTone = (typeof NOTICE_TONES)[number];
export const NOTICE_AUDIENCES = ["users", "everyone"] as const;
export type NoticeAudience = (typeof NOTICE_AUDIENCES)[number];

/** What a visitor's browser receives: no admin-only fields. */
export interface PublicNotice {
  id: string;
  title: string | null;
  message: string;
  tone: NoticeTone;
  /** Background colour chosen by the admin ("#rrggbb"), or null for the type's colours */
  color: string | null;
  /** Changes when the admin edits it, so an edited message shows again after being closed. */
  version: string;
}

export interface AdminNotice extends PublicNotice {
  audience: NoticeAudience;
  startsAt: string;
  endsAt: string;
  createdAt: string;
  /** "scheduled" = starts later, "live" = showing now, "ended" */
  status: "scheduled" | "live" | "ended";
}

export const noticeSchema = z
  .object({
    title: z.string().trim().max(80, "Keep the title under 80 characters").optional().nullable(),
    message: z.string().trim().min(1, "Write the message").max(400, "Keep the message under 400 characters"),
    tone: z.enum(NOTICE_TONES),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}(,#[0-9a-fA-F]{6})?$/, "Pick a colour like #7c3aed, or a gradient like #7c3aed,#db2777")
      .transform((v) => v.toLowerCase())
      .optional()
      .nullable(),
    audience: z.enum(NOTICE_AUDIENCES),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
  })
  .refine((v) => v.endsAt.getTime() > v.startsAt.getTime(), { message: "The end must be after the start", path: ["endsAt"] })
  .refine((v) => v.endsAt.getTime() > Date.now(), { message: "The end is already in the past", path: ["endsAt"] });
export type NoticeInput = z.infer<typeof noticeSchema>;

/** Ready-made banner colours (the admin can also pick any colour). */
export const NOTICE_COLORS = ["#7c3aed", "#db2777", "#dc2626", "#ea580c", "#f59e0b", "#16a34a", "#0d9488", "#0369a1", "#1e293b"];

/** Ready-made gradients, stored as "from,to". */
export const NOTICE_GRADIENTS = ["#7c3aed,#db2777", "#db2777,#f59e0b", "#ea580c,#dc2626", "#16a34a,#0d9488", "#0d9488,#0369a1", "#1e293b,#7c3aed"];

/**
 * A message's colour: "#rrggbb" (solid) or "#rrggbb,#rrggbb" (gradient, left to right).
 * Returns the stops, or null when there's none or it isn't valid.
 */
export function noticeStops(color: string | null | undefined): string[] | null {
  if (!color || !/^#[0-9a-f]{6}(,#[0-9a-f]{6})?$/i.test(color)) return null;
  return color.toLowerCase().split(",");
}

/** CSS background for the stops: a solid colour or a left-to-right gradient. */
export function noticeBackground(stops: string[], alpha = ""): string {
  return stops.length === 1 ? `${stops[0]}${alpha}` : `linear-gradient(90deg, ${stops.map((s) => s + alpha).join(", ")})`;
}

function luminance(hex: string) {
  const ch = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/**
 * Black or white text, whichever reads better on this background (WCAG contrast).
 * For a gradient, the one whose weakest point (across both ends) reads best.
 */
export function textOn(...hexes: string[]): "#ffffff" | "#111827" {
  const ls = hexes.map(luminance);
  const onWhite = Math.min(...ls.map((l) => 1.05 / (l + 0.05)));
  const onDark = Math.min(...ls.map((l) => (l + 0.05) / (0.0137 + 0.05))); // #111827
  return onWhite >= onDark ? "#ffffff" : "#111827";
}

export interface SignInPause {
  paused: boolean;
  /** Shown on the sign-in and sign-up pages, and as the error when someone tries */
  message: string;
  /** ISO time the pause started */
  since: string | null;
}

export const DEFAULT_PAUSE_MESSAGE = "Sign-ins are paused for a short while for maintenance. Please try again a little later.";

export const signInPauseSchema = z.object({
  paused: z.boolean(),
  message: z.string().trim().max(200, "Keep the message under 200 characters").optional(),
});

/**
 * Emergency mode (admin › Site): while it's on, every page except the landing
 * page shows only this title and message with the logo, on the website and in
 * the apps, and the API refuses every request (the admin area keeps working).
 */
export interface Emergency {
  on: boolean;
  title: string;
  message: string;
  /** ISO time it was turned on */
  since: string | null;
}

/** The public part (no start time), as /api/emergency and the app config give it. */
export type PublicEmergency = Pick<Emergency, "on" | "title" | "message">;

export const DEFAULT_EMERGENCY_TITLE = "We'll be back soon";
export const DEFAULT_EMERGENCY_MESSAGE = "Totalio is down for maintenance right now. Your data is safe. Please check back in a little while.";
/** The API's status while emergency mode is on (not retried, unlike 503). */
export const EMERGENCY_STATUS = 423;

export const emergencySchema = z.object({
  on: z.boolean(),
  title: z.string().trim().max(80, "Keep the title under 80 characters").optional(),
  message: z.string().trim().max(600, "Keep the description under 600 characters").optional(),
  /** Also tell the app users with a phone notification when it turns on / off (only when it changes). */
  notify: z.boolean().optional(),
});

export interface FestivalLogoInfo {
  name: string | null;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string;
  /** Showing right now (inside its dates, or no dates) */
  live: boolean;
  /** Image URL for the admin preview (always the uploaded image, whatever the dates) */
  previewUrl: string;
}

export const LOGO_MAX_BYTES = 600_000;
export const LOGO_TYPES = ["image/png", "image/webp", "image/jpeg"] as const;

export const festivalLogoSchema = z
  .object({
    /** data:image/png;base64,… Leave out to keep the current image and only change the name or dates. */
    image: z.string().max(Math.ceil(LOGO_MAX_BYTES * 1.4) + 100, "The image is too large").optional(),
    name: z.string().trim().max(60).optional().nullable(),
    startsAt: z.coerce.date().optional().nullable(),
    endsAt: z.coerce.date().optional().nullable(),
  })
  .refine((v) => !v.startsAt || !v.endsAt || v.endsAt.getTime() > v.startsAt.getTime(), { message: "The end must be after the start", path: ["endsAt"] });

/** Where the logo is served from: the festival logo while one is set, otherwise the Totalio logo. */
export const LOGO_URL = "/api/brand/logo";
