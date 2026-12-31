import { describe, expect, it } from "vitest";
import { SERVER_BUSY, SERVER_ERROR, failedMessage, isServerTrouble } from "./server-status";

describe("server status messages", () => {
  it("keeps the server's own words", () => {
    expect(failedMessage(400, "Amount must be positive")).toBe("Amount must be positive");
    expect(failedMessage(503, "Down for maintenance")).toBe("Down for maintenance");
  });
  it("explains the platform's bare 5xx pages as a busy server, not a connection problem", () => {
    expect(failedMessage(502)).toBe(SERVER_BUSY);
    expect(failedMessage(504, null)).toBe(SERVER_BUSY);
    expect(failedMessage(500)).toBe(SERVER_ERROR);
    expect(failedMessage(404)).toBe("Request failed (404)");
  });
  it("counts 502/503/504 as server trouble", () => {
    expect([502, 503, 504].every(isServerTrouble)).toBe(true);
    expect([0, 200, 400, 500].some(isServerTrouble)).toBe(false);
  });
});
