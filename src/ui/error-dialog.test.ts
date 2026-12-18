// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { Dialog } from "@/ui/dialog/dialog";
import { DIALOGS_MARKUP, dialogButton } from "@/ui/dialog/dialog-testing";
import { reportUncaughtErrors, showError } from "./error-dialog";

const errorBox = () => document.getElementById("errorBox");
const shownText = () => document.getElementById("errorDialog")?.textContent ?? "";

const throwUncaught = (error: Error, filename = `${location.origin}/Fantasy-Map-Generator/assets/index.js`) =>
  window.dispatchEvent(new ErrorEvent("error", { error, message: error.message, filename }));

beforeAll(() => reportUncaughtErrors("1.0.0"));

beforeEach(() => {
  Dialog.closeAll();
  document.body.innerHTML = DIALOGS_MARKUP;
});

describe("error dialog", () => {
  test("says what failed and shows the details as text", () => {
    showError(new Error('Cannot read "<img src=x onerror=alert(1)>"'), "SVG export failed");
    expect(shownText()).toContain("SVG export failed");
    expect(errorBox()?.textContent).toContain('Cannot read "<img src=x onerror=alert(1)>"');
    expect(errorBox()?.querySelector("img")).toBeNull();
    expect(dialogButton("Copy")).toBeTruthy();
  });

  test("shows the error behind the one reported", () => {
    const cause = new DOMException("The key path did not yield a value", "DataError");
    showError(new Error("Options cannot be saved", { cause }));
    expect(errorBox()?.textContent).toContain("Options cannot be saved");
    expect(errorBox()?.textContent).toContain("Caused by: DataError: The key path did not yield a value");
  });

  test("a later error replaces the one shown", () => {
    showError(new Error("First"));
    showError(new Error("Second"));
    expect(document.querySelectorAll("#errorBox")).toHaveLength(1);
    expect(errorBox()?.textContent).toContain("Second");
  });
});

describe("uncaught errors", () => {
  test("are shown once per message", () => {
    throwUncaught(new Error("pack.cells is undefined"));
    expect(errorBox()?.textContent).toContain("pack.cells is undefined");

    Dialog.closeAll();
    throwUncaught(new Error("pack.cells is undefined"));
    expect(errorBox()).toBeNull();
  });

  test("of extensions, other sites and stale chunks are not the app's to show", () => {
    throwUncaught(new Error("Extension broke"), "chrome-extension://abc/content.js");
    throwUncaught(new Error("Ad script broke"), "https://ads.example.com/a.js");
    throwUncaught(new Error("Failed to fetch dynamically imported module: /assets/x.js"));
    window.dispatchEvent(
      Object.assign(new Event("unhandledrejection"), { reason: new DOMException("Cancelled", "AbortError") })
    );
    expect(errorBox()).toBeNull();
  });

  test("a rejected promise is shown", () => {
    window.dispatchEvent(
      Object.assign(new Event("unhandledrejection"), { reason: new Error("Storage quota exceeded") })
    );
    expect(errorBox()?.textContent).toContain("Storage quota exceeded");
  });
});
