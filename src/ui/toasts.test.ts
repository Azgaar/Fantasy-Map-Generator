// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { notify } from "@/utils/notices";
import { shownToasts, toast } from "./toasts";

const element = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("#toasts > div")].find(el => el.textContent === text)!;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.useRealTimers();
});

describe("toasts", () => {
  test("an error stays until clicked", () => {
    toast("Data is updated", "success");
    toast("Add at least 2 points", "error");
    vi.advanceTimersByTime(6000);
    expect(shownToasts()).toEqual(["Add at least 2 points"]);
    vi.advanceTimersByTime(60000);
    expect(shownToasts()).toEqual(["Add at least 2 points"]);
    element("Add at least 2 points").click();
    expect(shownToasts()).toEqual([]);
  });

  test("waits while hovered and goes on a click", () => {
    toast("Style preset is saved", "success");
    vi.advanceTimersByTime(5000);
    element("Style preset is saved").dispatchEvent(new MouseEvent("mouseenter"));
    vi.advanceTimersByTime(10000);
    expect(shownToasts()).toEqual(["Style preset is saved"]);

    element("Style preset is saved").dispatchEvent(new MouseEvent("mouseleave"));
    vi.advanceTimersByTime(900);
    expect(shownToasts()).toEqual(["Style preset is saved"]);
    vi.advanceTimersByTime(200);
    expect(shownToasts()).toEqual([]);

    toast("Routes joined", "success");
    element("Routes joined").click();
    expect(shownToasts()).toEqual([]);
  });

  test("shows at most four, the oldest leaving first, errors too", () => {
    for (const n of [1, 2, 3, 4, 5]) toast(`Message ${n}`, "error");
    expect(shownToasts()).toEqual(["Message 2", "Message 3", "Message 4", "Message 5"]);
  });

  test("a repeated message moves to the newest place with its time restarted", () => {
    toast("Data is updated");
    toast("Routes joined");
    vi.advanceTimersByTime(3000);
    toast("Data is updated");
    expect(shownToasts()).toEqual(["Routes joined", "Data is updated"]);
    vi.advanceTimersByTime(3000);
    expect(shownToasts()).toEqual(["Data is updated"]);
  });

  test("warnings and errors are announced at once", () => {
    toast("Map size is larger than the window", "warn");
    toast("Units are saved", "success");
    expect(element("Map size is larger than the window").getAttribute("role")).toBe("alert");
    expect(element("Units are saved").getAttribute("role")).toBe("status");
  });

  test("a model's notice is a toast", () => {
    notify("Cannot load 3d library", "error");
    expect(shownToasts()).toEqual(["Cannot load 3d library"]);
  });
});
