import "server-only";
import { prisma } from "./db";
import { badRequest } from "./http";
import { GUIDE_MAX_BYTES, USER_GUIDE_URL, type UserGuideInfo } from "@/lib/user-guide";

const GUIDE_ID = "current";

export async function userGuideInfo(): Promise<UserGuideInfo | null> {
  const row = await prisma.userGuide
    .findUnique({ where: { id: GUIDE_ID }, select: { name: true, size: true, updatedAt: true } })
    .catch(() => null);
  if (!row) return null;
  return { name: row.name, size: row.size, updatedAt: row.updatedAt.toISOString(), url: `${USER_GUIDE_URL}?v=${row.updatedAt.getTime()}` };
}

export async function userGuideFile(): Promise<{ data: Buffer; updatedAt: Date } | null> {
  const row = await prisma.userGuide.findUnique({ where: { id: GUIDE_ID }, select: { data: true, updatedAt: true } });
  return row ? { data: Buffer.from(row.data), updatedAt: row.updatedAt } : null;
}

/** Saves the raw PDF bytes the admin uploaded, replacing any earlier guide. */
export async function saveUserGuide(req: Request): Promise<UserGuideInfo> {
  const declared = Number(req.headers.get("content-length"));
  if (declared > GUIDE_MAX_BYTES) throw badRequest("The PDF is too large. Use one under 4 MB.");
  const data = Buffer.from(await req.arrayBuffer());
  if (!data.length) throw badRequest("Choose a PDF file for the user guide.");
  if (data.length > GUIDE_MAX_BYTES) throw badRequest("The PDF is too large. Use one under 4 MB.");
  // Check it really is a PDF by its first bytes, whatever the file name says.
  if (data.subarray(0, 5).toString("latin1") !== "%PDF-") throw badRequest("Only PDF files can be used as the user guide.");
  let name = "user-guide.pdf";
  try {
    name = decodeURIComponent(req.headers.get("x-file-name") ?? "").trim().slice(0, 120) || name;
  } catch {
    /* keep the default name */
  }
  await prisma.userGuide.upsert({
    where: { id: GUIDE_ID },
    create: { id: GUIDE_ID, data, name, size: data.length },
    update: { data, name, size: data.length },
  });
  console.info("[admin] user guide uploaded");
  return (await userGuideInfo())!;
}

export async function removeUserGuide() {
  await prisma.userGuide.deleteMany({ where: { id: GUIDE_ID } });
  console.info("[admin] user guide removed");
}
