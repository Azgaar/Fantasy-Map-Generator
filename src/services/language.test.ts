// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { languageFromSearch, resolveLanguage } from "./language";

const browserLanguages = (languages: string[]) => vi.spyOn(navigator, "languages", "get").mockReturnValue(languages);

afterEach(() => vi.restoreAllMocks());

describe("resolveLanguage", () => {
  it("keeps the stored choice whatever the browser prefers", () => {
    browserLanguages(["ru-RU"]);
    expect(resolveLanguage("en")).toBe("en");
  });

  it("follows the browser's first shipped language when nothing valid is stored", () => {
    browserLanguages(["ar-SA", "ru-RU", "en-US"]);
    expect(resolveLanguage("")).toBe("ru");
    expect(resolveLanguage("klingon")).toBe("ru");
  });

  it("keeps the Brazilian catalog for pt-BR and gives other Portuguese the Portugal one", () => {
    browserLanguages(["pt-BR"]);
    expect(resolveLanguage(undefined)).toBe("pt-BR");

    browserLanguages(["pt-PT"]);
    expect(resolveLanguage(undefined)).toBe("pt");
  });

  it("keeps the Traditional Chinese catalog for zh-TW and reduces other regional variants to their base language", () => {
    browserLanguages(["pt-br"]);
    expect(resolveLanguage(undefined)).toBe("pt-BR");

    browserLanguages(["zh-TW"]);
    expect(resolveLanguage(undefined)).toBe("zh-TW");

    browserLanguages(["zh-HK"]);
    expect(resolveLanguage(undefined)).toBe("zh");

    browserLanguages(["de-AT", "ru"]);
    expect(resolveLanguage(undefined)).toBe("de");
  });

  it("falls back to English for an unshipped browser language", () => {
    browserLanguages(["ar-SA"]);
    expect(resolveLanguage(undefined)).toBe("en");
  });
});

describe("languageFromSearch", () => {
  it("lets en, pt-BR, es, and pt win over a stored language and the browser", () => {
    browserLanguages(["ru-RU"]);
    for (const code of ["en", "pt-BR", "es", "pt"] as const) {
      expect(languageFromSearch(`?lang=${code}`)).toBe(code);
      expect(languageFromSearch(`?lang=${code}`) ?? resolveLanguage("ru")).toBe(code);
    }
  });

  it("leaves an unknown or empty lang to resolveLanguage", () => {
    browserLanguages(["ru-RU"]);
    expect(languageFromSearch("?lang=klingon")).toBeUndefined();
    expect(languageFromSearch("?lang=")).toBeUndefined();
    expect(languageFromSearch("?lang=klingon") ?? resolveLanguage("")).toBe("ru");
    expect(languageFromSearch("") ?? resolveLanguage("en")).toBe("en");
  });

  it("does not read localStorage", () => {
    const read = vi.spyOn(Storage.prototype, "getItem");
    expect(languageFromSearch("?lang=pt-BR")).toBe("pt-BR");
    expect(read).not.toHaveBeenCalled();
  });
});
