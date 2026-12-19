import { describe, expect, it } from "vitest";
import { duplicateParty, phoneKey } from "./party";

const people = [
  { id: "a", book: "IN" as const, name: "Ramesh", phone: "+91 98470 12345" },
  { id: "b", book: "OUT" as const, name: "Kumar Traders", phone: "9000000001" },
  { id: "c", book: "IN" as const, name: "Lakshmi", phone: null },
];

describe("phoneKey", () => {
  it("treats +91, 0 and plain 10-digit forms as one number", () => {
    expect(phoneKey("+91 98470 12345")).toBe("9847012345");
    expect(phoneKey("098470-12345")).toBe("9847012345");
    expect(phoneKey("9847012345")).toBe("9847012345");
    expect(phoneKey("")).toBeNull();
  });
});

describe("duplicateParty", () => {
  it("refuses the same number twice in one book", () => {
    expect(duplicateParty(people, { book: "IN", name: "Someone else", phone: "9847012345" })?.party.id).toBe("a");
  });
  it("allows the same number in the other book", () => {
    expect(duplicateParty(people, { book: "OUT", name: "Ramesh", phone: "9847012345" })).toBeNull();
  });
  it("allows the same name with a different number", () => {
    expect(duplicateParty(people, { book: "IN", name: "Ramesh", phone: "9847099999" })).toBeNull();
  });
  it("ignores the person being edited", () => {
    expect(duplicateParty(people, { id: "a", book: "IN", name: "Ramesh K", phone: "9847012345" })).toBeNull();
  });
  it("without a number, refuses the same name in one book", () => {
    expect(duplicateParty(people, { book: "IN", name: " lakshmi ", phone: "" })).toMatchObject({ by: "name", party: { id: "c" } });
  });
});
