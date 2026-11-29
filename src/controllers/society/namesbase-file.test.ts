// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import { NameBases } from "@/model/society/names/name-bases";
import { Dialog } from "@/ui/dialog/dialog";
import { DIALOGS_MARKUP } from "@/ui/dialog/dialog-testing";
import { NamesbaseFile } from "./namesbase-file";

const names = ["Alpha", "Beta", "Gamma"];

beforeEach(() => {
  document.body.innerHTML = DIALOGS_MARKUP;
});

it("reads back what it writes, a list or a single base", () => {
  const bases = [NameBases.compose("one", "One", [4, 8], names), NameBases.compose("two", "Two", [4, 8], names, "l")];
  expect(NamesbaseFile.parse(NamesbaseFile.format(bases))).toEqual(bases);
  expect(NamesbaseFile.parse(JSON.stringify(bases[0]))).toEqual([bases[0]]);
});

it("reads every shipped base back as it is", async () => {
  await NameBases.loadAll();
  expect(NamesbaseFile.parse(NamesbaseFile.format(NameBases.loaded()))).toEqual(NameBases.loaded());
});

it("reads an older file a line a base and tells which lines are broken", () => {
  const bases = NamesbaseFile.parse("Elvish|5|10|ln|0|Alpha,Beta,Gamma\r\nBroken|5|10\nElvish|4|9||0|Alpha,Beta,Gamma");
  expect(bases.map(({ id, length }) => [id, length])).toEqual([
    ["elvish", [5, 10]],
    ["elvish-2", [4, 9]]
  ]);
  expect(document.querySelector(".dialog-message")?.textContent).toContain("Broken|5|10");
  Dialog.closeAll();
});

it("uploads bases as custom ones, never in place of a built-in one", () => {
  const [builtIn] = NameBases.ids();
  const { name } = NameBases.entry(builtIn);
  options.map.nameBases = [
    NameBases.compose(builtIn, name, [4, 8], names),
    NameBases.compose("mine", "Mine", [4, 8], names)
  ];
  const file = [NameBases.compose(builtIn, name, [5, 9], names), NameBases.compose("mine", "Mine", [5, 9], names)];
  const ids = (replace: boolean) => NamesbaseFile.merge(file, replace).map(({ id, length }) => [id, length[0]]);
  expect(ids(true)).toEqual([
    [builtIn, 4],
    [`${builtIn}-2`, 5],
    ["mine", 5]
  ]);
  expect(ids(false)).toEqual([
    [builtIn, 4],
    ["mine", 4],
    [`${builtIn}-2`, 5],
    ["mine-2", 5]
  ]);
  options.map.nameBases = [];
});

it("leaves out built-in bases as they ship, even where they are edited", async () => {
  const [id] = NameBases.ids();
  await NameBases.load([id]);
  const shipped = structuredClone(NameBases.find(id)!);
  NameBases.edit(id).length = [1, 2];
  expect(await NamesbaseFile.withoutShipped([shipped, NameBases.find(id)!])).toEqual([NameBases.find(id)]);
  options.map.nameBases = [];
});
