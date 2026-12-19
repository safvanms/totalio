import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { assertBusiness } from "@/lib/server/parties";
import { nextInvoiceNumber } from "@/lib/server/business-profile";

export const dynamic = "force-dynamic";

/** The next unique invoice number for this account (Credit Book invoices and statements). */
export const POST = authedRoute(async (_req, _ctx, user) => {
  await assertBusiness(user);
  return json(await nextInvoiceNumber(user.id));
});
