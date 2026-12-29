/*
 * What a session or action came from: the Totalio Android app, the Totalio iOS app, or
 * the website in a browser (Chrome on Windows, Safari on iPhone…). Pure: used on the
 * server (Insights) and in the admin pages.
 *
 * The apps send `X-Totalio-Client: mobile/<version> (<ios|android> <os version>)`.
 * Their own user agent says little ("okhttp/4.12.0" on Android, "Totalio/12 CFNetwork/…
 * Darwin/…" on iOS), so the server stores `TotalioApp/<version> (<os> <os version>)`
 * in front of it (see `storedUserAgent`). Sessions from before that are still recognised
 * by the bare okhttp / CFNetwork agents.
 */

export type DeviceKind = "Phone" | "Tablet" | "Computer" | "Other";
/** android / ios = the Totalio app; web = the website in a browser. */
export type ClientApp = "android" | "ios" | "web" | "other";

export interface ClientDevice {
  kind: DeviceKind;
  client: ClientApp;
  /** "Android app", "iOS app", or the browser for the website ("Chrome", "Safari"…) */
  browser: string;
  /** "Android", "iOS", "Windows", "macOS"… */
  os: string;
  /** App version ("1.0.4"), when known */
  version: string | null;
  /** OS version ("18.1", "14"), when known */
  osVersion: string | null;
  /** "Totalio iOS app 1.0.4 · iOS 18.1", "Chrome on Windows (website)" */
  label: string;
  /** Short form: "iOS app", "Android app", "Chrome on Windows" */
  short: string;
}

const APP_RE = /^TotalioApp\/([\w.-]+)\s*\((ios|android)\s*([\w.]*)\)/i;
const CLIENT_RE = /^mobile\/([\w.-]+)\s*\((ios|android)\s*([\w.]*)\)/i;

/** Android API level → version people know ("34" → "14"). */
const ANDROID_API: Record<string, string> = {
  "23": "6", "24": "7", "25": "7.1", "26": "8", "27": "8.1", "28": "9", "29": "10", "30": "11",
  "31": "12", "32": "12L", "33": "13", "34": "14", "35": "15", "36": "16", "37": "17",
};

/**
 * The user agent to store for this request: the app's own (with `TotalioApp/<version> (<os> <os version>)`
 * in front) when the Totalio app sent it, else the browser's. At most 200 characters.
 */
export function storedUserAgent(h: { get(name: string): string | null }): string | null {
  const ua = h.get("user-agent")?.trim() ?? "";
  const m = CLIENT_RE.exec(h.get("x-totalio-client")?.trim() ?? "");
  const out = m ? `TotalioApp/${m[1]} (${m[2].toLowerCase()} ${m[3]}) ${ua}` : ua;
  return out.trim().slice(0, 200) || null;
}

function app(client: "android" | "ios", version: string | null, osVer: string | null): ClientDevice {
  const os = client === "ios" ? "iOS" : "Android";
  const osVersion = osVer ? (client === "android" ? (ANDROID_API[osVer] ?? osVer) : osVer) : null;
  const browser = client === "ios" ? "iOS app" : "Android app";
  const label = `Totalio ${browser}${version ? ` ${version}` : ""}${osVersion ? ` · ${os} ${osVersion}` : ""}`;
  return { kind: "Phone", client, browser, os, version, osVersion, label, short: browser };
}

export function parseClient(ua: string | null | undefined): ClientDevice {
  if (!ua) return { kind: "Other", client: "other", browser: "Unknown", os: "Unknown", version: null, osVersion: null, label: "Unknown device", short: "Unknown device" };
  const a = APP_RE.exec(ua);
  if (a) return app(a[2].toLowerCase() as "android" | "ios", a[1], a[3] || null);
  // The apps before their sessions were tagged: React Native's own agents.
  if (/^okhttp\//i.test(ua)) return app("android", null, null);
  if (/CFNetwork\/.*Darwin\//.test(ua) && !/Mozilla/.test(ua)) return app("ios", null, null);

  const browser = /Edg(e|A|iOS)?\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS/.test(ua)
          ? "Firefox"
          : /CriOS|Chrome\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Other";
  const os = /iPhone/.test(ua)
    ? "iOS"
    : /iPad/.test(ua)
      ? "iPadOS"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "macOS"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Linux/.test(ua)
                ? "Linux"
                : "Other";
  const kind: DeviceKind = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))
    ? "Tablet"
    : /iPhone|Mobile|Android/.test(ua)
      ? "Phone"
      : /Windows|Macintosh|Mac OS X|Linux|CrOS/.test(ua)
        ? "Computer"
        : "Other";
  if (browser === "Other" && kind === "Other") {
    const script = /curl|node|undici|Playwright|Headless|python|axios|Go-http/i.test(ua);
    const name = script ? "Script / API client" : "Unknown device";
    return { kind, client: "other", browser, os, version: null, osVersion: null, label: name, short: name };
  }
  const osName = os === "iOS" ? "iPhone" : os === "iPadOS" ? "iPad" : os === "macOS" ? "Mac" : os;
  const short = os === "Other" ? browser : `${browser === "Other" ? "Browser" : browser} on ${osName}`;
  return { kind, client: "web", browser, os, version: null, osVersion: null, label: `${short} (website)`, short };
}

/** "Website", "Android app", "iOS app" */
export const CLIENT_LABELS: Record<ClientApp, string> = { web: "Website", android: "Android app", ios: "iOS app", other: "Other" };
