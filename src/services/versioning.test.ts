// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { compareVersions, isValidVersion, mapFormatVersion, parseMapVersion, VERSION } from "./versioning";

describe("fork version", () => {
  it("always carries a Lore revision on the Azgaar base", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+\.\d+$/);
    expect(isValidVersion(VERSION)).toBe(true);
    expect(VERSION.startsWith(`${mapFormatVersion(VERSION)}.`)).toBe(true);
  });

  it("treats a four-part fork revision as a valid app version", () => {
    expect(isValidVersion("1.164.0.1")).toBe(true);
    expect(isValidVersion("1.164.0")).toBe(true);
    expect(isValidVersion("1.164.0.1.2")).toBe(false);
  });

  it("compares maps on the three-part Azgaar base", () => {
    expect(parseMapVersion("1.164.0.1")).toBe("1.164.0");
    expect(mapFormatVersion("1.164.0.6")).toBe("1.164.0");
    expect(compareVersions("1.164.0", "1.164.0.3").isEqual).toBe(true);
    expect(compareVersions("1.163.2", "1.164.0.1").isOlder).toBe(true);
  });
});
