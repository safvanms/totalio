import { NextResponse } from "next/server";
import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { auditCsv, listAudit } from "@/lib/server/admin-audit";

export const dynamic = "force-dynamic";

/** A user's activity log, newest first. `?format=csv` downloads every matching row. */
export const GET = adminRoute<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { id } = await params;
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  if (sp.format === "csv") {
    return new NextResponse(await auditCsv(id, sp), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="totalio-activity-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return json(await listAudit(id, sp));
});
