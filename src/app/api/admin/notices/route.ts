import { json, readJson } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { createNotice, listNotices } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";

export const GET = adminRoute(async () => json(await listNotices()));

export const POST = adminRoute(async (req) => json(await createNotice(await readJson(req)), { status: 201 }));
