import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { assertInvoicesAllowed, deleteInvoice } from "@/lib/server/tax-invoices";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = authedRoute<Ctx>(async (_req, { params }, user) => {
  await assertInvoicesAllowed(user);
  await deleteInvoice(user.id, (await params).id);
  return json({ ok: true });
});
