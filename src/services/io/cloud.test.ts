// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const filesUpload = vi.hoisted(() => vi.fn());
vi.mock("dropbox", () => ({
  Dropbox: class {
    filesUpload = filesUpload;
  },
  DropboxAuth: class {
    setAccessToken() {}
  }
}));

import { CloudStorage } from "./cloud";

const refusal = (status: number, error: unknown) =>
  Object.assign(new Error(`Response failed with a ${status} code`), { status, error });

beforeEach(() => {
  localStorage.setItem("auth-dropbox", "token");
  filesUpload.mockReset().mockResolvedValue({ result: {} });
});

describe("saving to Dropbox", () => {
  it("keeps a map name with slashes in one valid path", async () => {
    await CloudStorage.save("/North\\South/East\n 2026.map", "data");
    expect(filesUpload.mock.calls[0][0].path).toBe("/-North-South-East- 2026.map");
  });

  it("tells that the account is full", async () => {
    filesUpload.mockRejectedValue(refusal(409, { error_summary: "path/insufficient_space/.." }));
    await expect(CloudStorage.save("Map.map", "data")).rejects.toThrow("Not enough space in your Dropbox");
  });

  it("shows any other reason Dropbox gives", async () => {
    filesUpload.mockRejectedValue(refusal(409, { error_summary: "path/disallowed_name/." }));
    await expect(CloudStorage.save("Map.map", "data")).rejects.toThrow("path/disallowed_name");
  });
});
