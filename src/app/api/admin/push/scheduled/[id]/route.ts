import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { cancelScheduledPush } from "@/lib/server/push-broadcast";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Cancels a scheduled app notification that hasn't been sent yet. */
export const DELETE = adminRoute<Ctx>(async (_req, { params }) => json(await cancelScheduledPush((await params).id)));
