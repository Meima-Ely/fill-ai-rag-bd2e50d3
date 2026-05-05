import { describe, it, expect } from "vitest";
import { validateSiret, validateIban, validateEmail, validateHexColor, validateHttpsUrl } from "./validators";

describe("validateSiret", () => {
  it("validates a correct SIRET", () => {
    // Real, valid SIRET (INSEE example)
    expect(validateSiret("73282932000074")).toBe(true);
  });
  it("rejects an invalid checksum", () => {
    expect(validateSiret("73282932000075")).toBe(false);
  });
  it("rejects non-numeric input", () => {
    expect(validateSiret("ABCDEFGHIJKLMN")).toBe(false);
    expect(validateSiret("1234567890123")).toBe(false); // 13 digits
  });
});

describe("validateIban", () => {
  it("validates a correct IBAN", () => {
    expect(validateIban("DE89370400440532013000")).toBe(true);
    expect(validateIban("FR1420041010050500013M02606")).toBe(true);
  });
  it("rejects bad checksum", () => {
    expect(validateIban("DE89370400440532013001")).toBe(false);
  });
  it("rejects malformed input", () => {
    expect(validateIban("not-an-iban")).toBe(false);
  });
});

describe("validateEmail", () => {
  it("accepts valid", () => {
    expect(validateEmail("user@example.com")).toBe(true);
  });
  it("rejects invalid", () => {
    expect(validateEmail("nope")).toBe(false);
    expect(validateEmail("")).toBe(false);
  });
});

describe("validateHexColor", () => {
  it("accepts 3 and 6 digit hex", () => {
    expect(validateHexColor("#fff")).toBe(true);
    expect(validateHexColor("#FF00AA")).toBe(true);
  });
  it("rejects invalid", () => {
    expect(validateHexColor("red")).toBe(false);
    expect(validateHexColor("#12")).toBe(false);
  });
});

describe("validateHttpsUrl", () => {
  it("requires https", () => {
    expect(validateHttpsUrl("https://example.com")).toBe(true);
    expect(validateHttpsUrl("http://example.com")).toBe(false);
    expect(validateHttpsUrl("not a url")).toBe(false);
  });
});
