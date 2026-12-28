import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { assertInvoicesAllowed, deleteInvoice, updateInvoice } from "@/lib/server/tax-invoices";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Fixes a saved invoice or bill (its number stays). */
export const PATCH = authedRoute<Ctx>(async (req, { params }, user) => {
  await assertInvoicesAllowed(user);
  return json(await updateInvoice(user.id, (await params).id, await readJson(req)));
});

export const DELETE = authedRoute<Ctx>(async (_req, { params }, user) => {
  await assertInvoicesAllowed(user);
  await deleteInvoice(user.id, (await params).id);
  return json({ ok: true });
});
