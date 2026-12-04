import { z } from "zod";
import { prisma } from "@/lib/server/db";
import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { clearAll, createBackup, mergeBackup, restoreBackup } from "@/lib/server/backup";
import { loadSampleData } from "@/lib/server/sample-data";
import { assertCanLoadSample } from "@/lib/server/demo";
import { audit } from "@/lib/server/audit";
import { countEntries } from "@/lib/server/billing";
import { assertPlainAccount } from "@/lib/server/vault";

const count = (r: unknown) => JSON.stringify(r);

export const dynamic = "force-dynamic";
// Large restores/merges can take a while on serverless hosts.
export const maxDuration = 60;

export const GET = authedRoute(async (_req, _ctx, user) => {
  // Encrypted accounts build their backup in the browser (the server can't read the data).
  await assertPlainAccount(user.id, "Downloading a backup");
  const backup = await createBackup(prisma, user.id);
  await audit({ userId: user.id, action: "data.backup", summary: "Downloaded a backup of all data" });
  return new Response(JSON.stringify(backup, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="totalio-backup-${backup.exportedAt.slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
});

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("restore"), backup: z.unknown() }),
  z.object({ action: z.literal("merge"), backup: z.unknown() }),
  z.object({ action: z.literal("sample") }),
  z.object({ action: z.literal("clear") }),
]);

export const POST = authedRoute(async (req, _ctx, user) => {
  const body = action.parse(await readJson(req));
  // Encrypted accounts import through /api/vault/import; clearing needs no reading, so it still works here.
  if (body.action !== "clear") await assertPlainAccount(user.id, body.action === "sample" ? "Sample data" : "Importing on the server");
  switch (body.action) {
    case "restore": {
      const r = await restoreBackup(prisma, user.id, body.backup);
      await countEntries(user.id, r.expenses);
      await audit({ userId: user.id, action: "data.restore", summary: "Restored a backup file (replaced all data)", details: { result: JSON.parse(count(r)) } });
      return json(r);
    }
    case "merge": {
      const r = await mergeBackup(prisma, user.id, body.backup);
      await countEntries(user.id, r.expenses);
      await audit({ userId: user.id, action: "data.merge", summary: "Imported a backup file (merged into existing data)", details: { result: JSON.parse(count(r)) } });
      return json(r);
    }
    case "sample": {
      // Never replaces real data: only empty (or demo) accounts can load samples.
      await assertCanLoadSample(user);
      const r = await loadSampleData(prisma, user.id);
      if (!user.isDemo) await audit({ userId: user.id, action: "data.sample", summary: "Loaded sample data" });
      return json(r);
    }
    case "clear":
      await clearAll(prisma, user.id);
      await audit({ userId: user.id, action: "data.clear", summary: "Deleted all expenses, categories and money additions" });
      return json({ ok: true });
  }
});
