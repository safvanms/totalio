import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { assertInvoicesAllowed, createInvoice, listInvoices } from "@/lib/server/tax-invoices";

export const dynamic = "force-dynamic";

/** Tax invoices (Totalio Business), newest first. */
export const GET = authedRoute(async (_req, _ctx, user) => {
  await assertInvoicesAllowed(user);
  return json(await listInvoices(user.id));
});

export const POST = authedRoute(async (req, _ctx, user) => {
  await assertInvoicesAllowed(user);
  return json(await createInvoice(user.id, await readJson(req)), { status: 201 });
});
