// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface SignInMessage {
  buttons: { onClick?: () => void }[];
  onClose: () => void;
}
const feedback = vi.hoisted(() => ({ message: vi.fn<(options: SignInMessage) => void>(), tip: vi.fn() }));
vi.mock("@/ui/dialog/dialog", () => ({ Dialog: { message: feedback.message } }));
vi.mock("@/ui/tooltips", () => ({ tip: feedback.tip }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  localStorage.clear();
  vi.spyOn(window, "open").mockReturnValue(null);
  vi.stubGlobal("navigator", { userAgent: "test", language: "en", userActivation: { isActive: true } });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Dropbox popup activation", () => {
  it("opens immediately when a user gesture is still active", async () => {
    const { CloudStorage } = await import("./cloud");
    const connection = CloudStorage.connect();
    expect(window.open).toHaveBeenCalledOnce();
    expect(feedback.message).not.toHaveBeenCalled();
    await expect(connection).rejects.toThrow("sign-in window was blocked");
  });

  it("waits for a fresh click when activation has expired and shares the sign-in request", async () => {
    const { CloudStorage } = await import("./cloud");
    Object.assign(navigator.userActivation, { isActive: false });
    const first = CloudStorage.connect();
    const second = CloudStorage.connect();
    expect(first).toBe(second);
    expect(window.open).not.toHaveBeenCalled();
    expect(feedback.message).toHaveBeenCalledOnce();
    Object.assign(navigator.userActivation, { isActive: true });
    const message = feedback.message.mock.calls[0][0];
    message.buttons[0].onClick!();
    expect(window.open).toHaveBeenCalledOnce();
    message.onClose(); // closing after clicking Sign in must not turn it into cancellation
    await expect(first).rejects.toThrow("sign-in window was blocked");
  });

  it("cancels without opening a popup and allows another attempt", async () => {
    const { CloudStorage } = await import("./cloud");
    Object.assign(navigator.userActivation, { isActive: false });
    const first = CloudStorage.connect();
    feedback.message.mock.calls[0][0].onClose();
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    expect(window.open).not.toHaveBeenCalled();
    expect(feedback.tip).not.toHaveBeenCalled();
    const retry = CloudStorage.connect();
    expect(feedback.message).toHaveBeenCalledTimes(2);
    feedback.message.mock.calls[1][0].onClose();
    await expect(retry).rejects.toMatchObject({ name: "AbortError" });
  });
});
