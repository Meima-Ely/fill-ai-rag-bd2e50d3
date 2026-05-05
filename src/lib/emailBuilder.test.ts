import { describe, it, expect } from "vitest";
import { buildEmailHtml, escapeHtml } from "./emailBuilder";

describe("buildEmailHtml", () => {
  it("generates valid HTML with brand colors", () => {
    const html = buildEmailHtml({
      subject: "Hi",
      body: "Hello",
      brand: { company: "Acme", primaryColor: "#FF0000" },
    });
    expect(html).toContain("background:#FF0000");
    expect(html).toContain("Acme");
    expect(html.startsWith("<!doctype html>")).toBe(true);
  });

  it("includes signature and footer when provided", () => {
    const html = buildEmailHtml({
      subject: "S",
      body: "B",
      brand: { signature: "Best, Acme", footer: "Unsubscribe link" },
    });
    expect(html).toContain("Best, Acme");
    expect(html).toContain("Unsubscribe link");
  });

  it("escapes special characters in company name and body", () => {
    const html = buildEmailHtml({
      subject: "x",
      body: "<script>alert(1)</script>",
      brand: { company: "Tom & Jerry <Co>" },
    });
    expect(html).toContain("Tom &amp; Jerry &lt;Co&gt;");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert(1)");
  });

  it("falls back to defaults when brand config is empty", () => {
    const html = buildEmailHtml({ subject: "x", body: "y" });
    expect(html).toContain("FillAI");
    expect(html).toContain("#4F46E5");
  });

  it("rejects invalid hex colors and falls back", () => {
    const html = buildEmailHtml({
      subject: "x",
      body: "y",
      brand: { primaryColor: "javascript:alert(1)" },
    });
    expect(html).not.toContain("javascript:");
    expect(html).toContain("#4F46E5");
  });
});

describe("escapeHtml", () => {
  it("escapes the standard set", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
  });
});
