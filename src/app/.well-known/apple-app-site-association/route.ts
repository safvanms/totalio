/*
 * iOS universal links: password-reset links from emails open the Totalio app
 * when it's installed (the website otherwise). Needs APPLE_TEAM_ID; the bundle
 * ID defaults to the app's (mobile/app.config.ts).
 */
export const dynamic = "force-dynamic";

export function GET() {
  const team = process.env.APPLE_TEAM_ID?.trim();
  const bundle = process.env.APPLE_BUNDLE_ID?.trim() || "in.totalio.app";
  const body = team
    ? { applinks: { details: [{ appIDs: [`${team}.${bundle}`], components: [{ "/": "/reset-password*" }, { "/": "/verify-email*" }] }] }, webcredentials: { apps: [`${team}.${bundle}`] } }
    : { applinks: { details: [] } };
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
