import { describe, it, expect } from "vitest";
import { roleCan } from "./usePermissions";

describe("roleCan (permission matrix)", () => {
  it("owner can do everything", () => {
    expect(roleCan("owner", "upload.document")).toBe(true);
    expect(roleCan("owner", "billing.manage")).toBe(true);
    expect(roleCan("owner", "workspace.delete")).toBe(true);
    expect(roleCan("owner", "team.invite")).toBe(true);
  });

  it("admin can manage team but not billing or delete workspace", () => {
    expect(roleCan("admin", "team.invite")).toBe(true);
    expect(roleCan("admin", "rag.manage")).toBe(true);
    expect(roleCan("admin", "billing.manage")).toBe(false);
    expect(roleCan("admin", "workspace.delete")).toBe(false);
  });

  it("editor can upload and manage RAG but not the team", () => {
    expect(roleCan("editor", "upload.document")).toBe(true);
    expect(roleCan("editor", "document.send")).toBe(true);
    expect(roleCan("editor", "rag.manage")).toBe(true);
    expect(roleCan("editor", "team.invite")).toBe(false);
    expect(roleCan("editor", "team.manage")).toBe(false);
  });

  it("viewer cannot upload or modify anything", () => {
    expect(roleCan("viewer", "upload.document")).toBe(false);
    expect(roleCan("viewer", "rag.manage")).toBe(false);
    expect(roleCan("viewer", "team.invite")).toBe(false);
    expect(roleCan("viewer", "document.send")).toBe(false);
  });

  it("returns false for unknown / null role", () => {
    expect(roleCan(null, "upload.document")).toBe(false);
    expect(roleCan(undefined, "upload.document")).toBe(false);
  });
});
