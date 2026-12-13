/*
 * Android App Links: password-reset links from emails open the Totalio app when
 * it's installed. ANDROID_CERT_SHA256 = the app signing certificate's SHA-256
 * fingerprint(s) from Play Console → App integrity (comma-separated for several).
 */
export const dynamic = "force-dynamic";

export function GET() {
  const prints = (process.env.ANDROID_CERT_SHA256 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const pkg = process.env.ANDROID_PACKAGE?.trim() || "in.totalio.app";
  const body = prints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: prints } }]
    : [];
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
