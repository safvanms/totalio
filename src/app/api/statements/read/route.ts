import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { readStatementUpload } from "@/lib/server/statement-file";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Mobile app: a bank statement (PDF, Excel, CSV, net-banking ".xls") → its table
 * ({ table, context }). Multipart form: file, password? (for locked PDFs; 422 asks for it).
 * Nothing is stored. The website reads statements in the browser instead.
 */
export const POST = authedRoute(async (req) => json(await readStatementUpload(req)));
