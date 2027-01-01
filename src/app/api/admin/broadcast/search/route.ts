import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { searchRecipients } from "@/lib/server/broadcast";

export const dynamic = "force-dynamic";

/** ?q=ann → up to 20 people whose name or email contains it, to add to an email by hand. */
export const GET = adminRoute(async (req) => json(await searchRecipients(new URL(req.url).searchParams.get("q") ?? "")));
