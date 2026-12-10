import { json, readJson } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { deleteUsers, listUsers } from "@/lib/server/admin";

export const dynamic = "force-dynamic";

export const GET = adminRoute(async (req) => json(await listUsers(Object.fromEntries(new URL(req.url).searchParams))));

/** Bulk delete: { ids: string[], confirm: "DELETE" }. */
export const DELETE = adminRoute(async (req) => json(await deleteUsers(await readJson(req))));
