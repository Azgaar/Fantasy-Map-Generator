// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { compareVersions, isValidVersion, mapFormatVersion, parseMapVersion, VERSION } from "./versioning";

describe("fork version", () => {
  it("keeps the current Azgaar base until the first fork revision", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+(\.\d+)?$/);
    expect(isValidVersion(VERSION)).toBe(true);
  });

  it("treats a four-part fork revision as a valid app version", () => {
    expect(isValidVersion("1.162.0.1")).toBe(true);
    expect(isValidVersion("1.162.0")).toBe(true);
    expect(isValidVersion("1.162.0.1.2")).toBe(false);
  });

  it("compares maps on the three-part Azgaar base", () => {
    expect(parseMapVersion("1.162.0.1")).toBe("1.162.0");
    expect(mapFormatVersion("1.162.0.4")).toBe("1.162.0");
    expect(compareVersions("1.162.0", "1.162.0.3").isEqual).toBe(true);
    expect(compareVersions("1.161.0", "1.162.0.1").isOlder).toBe(true);
  });
});
