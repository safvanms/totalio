import { describe, expect, it } from "vitest";
import { parseClient, storedUserAgent } from "./client-device";

const headers = (h: Record<string, string>) => new Headers(h);

describe("storedUserAgent", () => {
  it("names the Totalio app in front of its own user agent", () => {
    expect(storedUserAgent(headers({ "x-totalio-client": "mobile/1.0.4 (ios 18.1)", "user-agent": "Totalio/12 CFNetwork/1568 Darwin/24.0.0" }))).toBe(
      "TotalioApp/1.0.4 (ios 18.1) Totalio/12 CFNetwork/1568 Darwin/24.0.0",
    );
    expect(storedUserAgent(headers({ "x-totalio-client": "mobile/1.0.4 (android 34)", "user-agent": "okhttp/4.12.0" }))).toBe("TotalioApp/1.0.4 (android 34) okhttp/4.12.0");
  });

  it("keeps a browser's user agent as it is, at most 200 characters", () => {
    expect(storedUserAgent(headers({ "user-agent": "Mozilla/5.0 Chrome/120" }))).toBe("Mozilla/5.0 Chrome/120");
    expect(storedUserAgent(headers({ "user-agent": "x".repeat(300) }))?.length).toBe(200);
    expect(storedUserAgent(headers({}))).toBeNull();
  });

  it("ignores a client header that isn't the app's", () => {
    expect(storedUserAgent(headers({ "x-totalio-client": "something", "user-agent": "curl/8" }))).toBe("curl/8");
  });
});

describe("parseClient", () => {
  it("recognises the iOS and Android apps, with version and OS version", () => {
    const ios = parseClient("TotalioApp/1.0.4 (ios 18.1) Totalio/12 CFNetwork/1568 Darwin/24.0.0");
    expect(ios).toMatchObject({ client: "ios", os: "iOS", version: "1.0.4", osVersion: "18.1", kind: "Phone", label: "Totalio iOS app 1.0.4 · iOS 18.1" });
    const android = parseClient("TotalioApp/1.0.4 (android 34) okhttp/4.12.0");
    expect(android).toMatchObject({ client: "android", os: "Android", osVersion: "14", label: "Totalio Android app 1.0.4 · Android 14" });
  });

  it("recognises the apps' untagged agents from before", () => {
    expect(parseClient("okhttp/4.9.2")).toMatchObject({ client: "android", label: "Totalio Android app" });
    expect(parseClient("Totalio/3 CFNetwork/1494.0.7 Darwin/23.4.0")).toMatchObject({ client: "ios", label: "Totalio iOS app" });
  });

  it("names the website's browser and system", () => {
    const chrome = parseClient("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36");
    expect(chrome).toMatchObject({ client: "web", browser: "Chrome", os: "Windows", kind: "Computer", short: "Chrome on Windows" });
    const safari = parseClient("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1");
    expect(safari).toMatchObject({ client: "web", browser: "Safari", os: "iOS", kind: "Phone", short: "Safari on iPhone" });
    expect(parseClient("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 EdgA/120")).toMatchObject({ browser: "Edge", os: "Android" });
  });

  it("treats scripts and empty agents as other", () => {
    expect(parseClient("curl/8.4.0")).toMatchObject({ client: "other", label: "Script / API client" });
    expect(parseClient(null)).toMatchObject({ client: "other", label: "Unknown device" });
  });
});
