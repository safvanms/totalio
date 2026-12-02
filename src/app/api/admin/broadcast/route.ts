import { json, readJson } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { audienceEmails, sendBroadcast } from "@/lib/server/broadcast";
import { emailConfigured } from "@/lib/server/email";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** ?audience=active → the group's names and emails (for copying into Zoho), and whether sending is set up. */
export const GET = adminRoute(async (req) => {
  const audience = new URL(req.url).searchParams.get("audience") ?? undefined;
  return json({ ...(await audienceEmails(audience)), canSend: emailConfigured() });
});

/** Send an announcement (or a test to the support inbox). */
export const POST = adminRoute(async (req) => json(await sendBroadcast(await readJson(req))));
