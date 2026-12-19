// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { listenForParentSaveRequest, PARENT_SAVE_REQUEST_TYPE, parentOrigin, publishEditableMap } from "./parent-save";

afterEach(() => {
  vi.restoreAllMocks();
  options.map.viewOnly = false;
  window.history.replaceState({}, "", "/");
});

describe("parentOrigin", () => {
  it("accepts an http or https origin and rejects a path, a star, and junk", () => {
    expect(parentOrigin("https://maps.example/generator/?parentOrigin=https://app.loreandroll.com")).toBe(
      "https://app.loreandroll.com"
    );
    expect(parentOrigin("http://127.0.0.1:5173/?parentOrigin=http://localhost:3001")).toBe("http://localhost:3001");
    expect(parentOrigin("https://maps.example/?parentOrigin=*")).toBeUndefined();
    expect(parentOrigin("https://maps.example/?parentOrigin=https://evil.example/path")).toBeUndefined();
    expect(parentOrigin("https://maps.example/?parentOrigin=ftp://app.loreandroll.com")).toBeUndefined();
    expect(parentOrigin("https://maps.example/")).toBeUndefined();
  });
});

describe("publishEditableMap", () => {
  it("posts the editable text to the parent origin", () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    const post = vi.spyOn(window.parent, "postMessage");
    publishEditableMap("Version\r\nmap");
    expect(post).toHaveBeenCalledExactlyOnceWith(
      { type: "lore-n-roll:azgaar-save", map: "Version\r\nmap" },
      "https://app.loreandroll.com"
    );
  });

  it("stays quiet for a view-only map, a missing parent, and a thrown postMessage", () => {
    const post = vi.spyOn(window.parent, "postMessage");
    options.map.viewOnly = true;
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    publishEditableMap("editable");
    expect(post).not.toHaveBeenCalled();

    options.map.viewOnly = false;
    window.history.replaceState({}, "", "/");
    publishEditableMap("editable");
    expect(post).not.toHaveBeenCalled();

    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    post.mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => publishEditableMap("editable")).not.toThrow();
  });
});

describe("listenForParentSaveRequest", () => {
  it("posts the current map when the parent asks", async () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    const post = vi.spyOn(window.parent, "postMessage");
    listenForParentSaveRequest(() => "MAP-TEXT");

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://app.loreandroll.com",
        source: window.parent,
        data: { type: PARENT_SAVE_REQUEST_TYPE }
      })
    );
    await Promise.resolve();

    expect(post).toHaveBeenCalledExactlyOnceWith(
      { type: "lore-n-roll:azgaar-save", map: "MAP-TEXT" },
      "https://app.loreandroll.com"
    );
  });

  it("ignores a request from another origin", async () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    const post = vi.spyOn(window.parent, "postMessage");
    listenForParentSaveRequest(() => "MAP-TEXT");

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://evil.example",
        source: window.parent,
        data: { type: PARENT_SAVE_REQUEST_TYPE }
      })
    );
    await Promise.resolve();

    expect(post).not.toHaveBeenCalled();
  });
});
