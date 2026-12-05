import { z } from "zod";
import { json, readJson } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { deleteNotice, endNotice, updateNotice } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PUT = adminRoute<Ctx>(async (req, { params }) => json(await updateNotice((await params).id, await readJson(req))));

/** { action: "end" }: stop showing it now. */
export const PATCH = adminRoute<Ctx>(async (req, { params }) => {
  z.object({ action: z.literal("end") }).parse(await readJson(req));
  return json(await endNotice((await params).id));
});

export const DELETE = adminRoute<Ctx>(async (_req, { params }) => {
  await deleteNotice((await params).id);
  return json({ ok: true });
});
