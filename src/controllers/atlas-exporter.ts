// Dialog to export pages of the atlas: one is previewed, it or all of the list is printed or saved
import { ATLAS_LABELS } from "@/data/id-labels";
import {
  ATLAS_PAPERS,
  ATLAS_PARTS,
  ATLAS_TYPES,
  Atlas,
  type AtlasPaper,
  type AtlasPart,
  type AtlasType
} from "@/model/atlas";
import { MapEntities } from "@/model/map-entities";
import { Options } from "@/model/options/options-model";
import { type AtlasPage, AtlasRenderer } from "@/renderers/atlas-renderer";
import { emblemPng } from "@/services/io/emblem-image";
import { ExportMap } from "@/services/io/export";
import { getFileName } from "@/services/io/file-name";
import { savedMessage } from "@/services/platform";
import { Dialog } from "@/ui/dialog/dialog";
import { checkbox } from "@/ui/elements/checkbox";
import { showError } from "@/ui/error-dialog";
import { toast } from "@/ui/toasts";
import { downloadFile } from "@/utils/file-utils";
import { t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";

type AtlasFormat = "png" | "html";
type AtlasFile = { name: string; blob: Blob };

const DIALOG_ID = "atlasPageExport";
const CHROME_HEIGHT = 190; // of the dialog around the page, with some air

class AtlasExporterController {
  private page: Promise<AtlasPage | null> = Promise.resolve(null); // the one shown, a newer request replaces it

  open(type: AtlasType = "state", id?: number): void {
    if (options.app.mode) return;
    this.renderDialog();
    ensureEl<HTMLSelectElement>("atlasPageType").value = type;
    this.listEntities(id);
    this.listParts();

    Dialog.open(DIALOG_ID, {
      title: t("Export Atlas page"),
      position: { my: "center", at: "center", of: "svg" },
      buttons: [
        { label: t("Print"), tip: t("Print the page or save it as PDF"), onClick: () => void this.print() },
        {
          label: ".png",
          tip: t("Download image. All pages go in one archive"),
          onClick: () => void this.download("png")
        },
        {
          label: ".html",
          tip: t("Download a web page, opens in any browser"),
          onClick: () => void this.download("html")
        }
      ],
      onRefresh: () => {
        this.listEntities(this.id);
        void this.draw();
      },
      onClose: () => this.clear()
    });
    void this.draw();
  }

  /** Forget the page and the picture of its burg, after the drawing under way */
  private clear(): void {
    const clear = () => {
      AtlasRenderer.forgetPreview();
      return null;
    };
    this.page = this.page.then(clear, clear);
  }

  private renderDialog(): void {
    Dialog.destroy(DIALOG_ID);
    const types = ATLAS_TYPES.map(
      type => `<option value="${type}">${MapEntities.getDisplay({ type, id: 0 }).kind}</option>`
    );
    const papers = Object.keys(ATLAS_PAPERS).map(paper => `<option>${paper}</option>`);
    ensureEl("dialogs").insertAdjacentHTML(
      "beforeend",
      /* html */ `<div id="${DIALOG_ID}" class="dialog">
        <style>
          #${DIALOG_ID} .line { display: flex; align-items: center; gap: 0.3em; margin-bottom: 0.4em; }
          #${DIALOG_ID} .line select { min-width: 0; }
          #${DIALOG_ID} .content { display: flex; gap: 0.8em; }
          #atlasPageFrame { flex: none; overflow: hidden; background: #fff; }
          #atlasPagePreview { border: none; transform-origin: 0 0; }
          #atlasPageSettings { overflow-y: auto; }
          #atlasPageSettings:not([hidden]) { display: flex; flex-direction: column; }
          #atlasPageSettings p { font-style: italic; width: 0; min-width: 100%; margin: auto 0 0; padding-top: 1em; }
          #atlasPageParts b { display: block; margin: 0.6em 0 0.2em; }
          #atlasPageParts .group { display: grid; grid-template-columns: repeat(2, auto); gap: 0.1em 0.8em; white-space: nowrap; }
          #atlasPageParts .missing { opacity: 0.4; }
        </style>
        <div class="line">
          <select id="atlasPageType">${types.join("")}</select>
          <select id="atlasPageState" data-tip="${t("Filter by state")}" style="flex: 1"></select>
          <select id="atlasPageEntity" style="flex: 2"></select>
          <button id="atlasPageRefresh" data-tip="${t("Refresh")}" class="icon-cw"></button>
          <span data-tip="${t("Print or download a page for everything in the list, not only for the one shown")}">
            ${checkbox("atlasPageAll", "")}
          </span>
          <button id="atlasPageConfigure" data-tip="${t("Configure")}" class="icon-cog"></button>
        </div>
        <div class="content">
          <div id="atlasPageFrame"><iframe id="atlasPagePreview" sandbox="allow-same-origin allow-modals"></iframe></div>
          <div id="atlasPageSettings">
            <div class="line">
              ${t("Paper")}: <select id="atlasPagePaper">${papers.join("")}</select>
              <button id="atlasPageReset" data-tip="${t("Reset to default")}" class="icon-ccw" style="margin-left: auto"></button>
            </div>
            <div id="atlasPageParts"></div>
            <p>${t("Need a PDF? Press Print and choose “Save as PDF” instead of a printer")}</p>
          </div>
        </div>
      </div>`
    );
    ensureEl<HTMLSelectElement>("atlasPagePaper").value = options.app.export.atlas.paper;
    this.fitPreview();

    ensureEl(DIALOG_ID).addEventListener("change", ({ target }) => this.change(target as HTMLInputElement));
    ensureEl("atlasPageRefresh").addEventListener("click", () => {
      this.clear();
      void this.draw();
    });
    ensureEl("atlasPageConfigure").addEventListener("click", () =>
      ensureEl("atlasPageSettings").toggleAttribute("hidden")
    );
    ensureEl("atlasPageReset").addEventListener("click", () => {
      this.choose({ [this.type]: null });
      this.listParts();
      void this.draw();
    });
  }

  private change({ id, value, dataset }: HTMLInputElement): void {
    if (id === "atlasPageAll") return;
    if (id === "atlasPageType") this.listParts();
    if (id === "atlasPageType" || id === "atlasPageState") this.listEntities();
    if (id === "atlasPagePaper") {
      this.choose({ paper: value as AtlasPaper });
      this.fitPreview();
    }
    if (dataset.part) this.choose({ [this.type]: this.boxes.flatMap(box => (box.checked ? box.dataset.part : [])) });
    void this.draw();
  }

  /** Everything of the type by name, with `id` selected, and the states to narrow it down to */
  private listEntities(id?: number): void {
    const { type } = this;
    const filter = ensureEl<HTMLSelectElement>("atlasPageState");
    const states = pack.states
      .filter(({ removed }) => !removed)
      .sort((a, b) => Number(!b.i) - Number(!a.i) || a.name.localeCompare(b.name)); // neutrals first
    const state = type === "state" ? undefined : states.find(({ i }) => filter.value === String(i))?.i;
    filter.replaceChildren(
      new Option(t("All states"), ""),
      ...states.map(({ i, name }) => new Option(name, String(i), false, i === state))
    );
    filter.style.display = type === "state" ? "none" : "";

    const { cells } = pack;
    const land = Array.from(cells.i).filter(cell => cells.h[cell] >= 20);
    const owners = type !== "burg" && new Set(land.map(cell => cells[type][cell]));
    const isListed = (id: number) =>
      id &&
      (!owners || owners.has(id)) && // no land, no page
      (state === undefined || (type === "burg" ? pack.burgs : pack.provinces)[id].state === state);
    const entities = MapEntities.collect(type, { located: true })
      .filter(({ ref }) => isListed(ref.id))
      .map(({ ref }) => new Option(MapEntities.getName(ref), String(ref.id), false, ref.id === id))
      .sort((a, b) => a.text.localeCompare(b.text));
    ensureEl("atlasPageEntity").replaceChildren(...entities);
    document.querySelector('label[for="atlasPageAll"]')!.textContent = `${t("Export all")} (${entities.length})`;
  }

  /** What the page can hold, with what it holds checked */
  private listParts(): void {
    const { type } = this;
    const available = Atlas.getParts(type);
    const chosen = Atlas.getChosenParts(type);
    const renderGroup = (title: string, parts: readonly AtlasPart[]) => {
      const boxes = parts
        .filter(part => available.includes(part))
        .map(part => {
          const attrs = `data-part="${part}" ${chosen.includes(part) ? "checked" : ""}`;
          return `<span>${checkbox(`atlasPart-${part}`, ATLAS_LABELS[part], attrs)}</span>`;
        });
      return boxes.length ? `<b>${title}</b><div class="group">${boxes.join("")}</div>` : "";
    };
    ensureEl("atlasPageParts").innerHTML =
      renderGroup(t("Page"), ATLAS_PARTS.page) +
      renderGroup(t("Small maps"), ATLAS_PARTS.maps) +
      renderGroup(t("Figures"), ATLAS_PARTS.figures);
  }

  private get type(): AtlasType {
    return ensureEl<HTMLSelectElement>("atlasPageType").value as AtlasType;
  }

  private get id(): number {
    return +ensureEl<HTMLSelectElement>("atlasPageEntity").value;
  }

  /** The checkboxes of the parts */
  private get boxes(): HTMLInputElement[] {
    return Array.from(document.querySelectorAll<HTMLInputElement>("#atlasPageParts input"));
  }

  private choose(choice: Partial<typeof options.app.export.atlas>): void {
    Options.set(({ app }) => {
      Object.assign(app.export.atlas, choice);
    });
  }

  /** Show the whole sheet in the window */
  private fitPreview(): void {
    const { width, height } = Atlas.size;
    const scale = Math.min(1, Math.max(0.4, (window.innerHeight - CHROME_HEIGHT) / height));
    const size = (scale: number) => ({ width: `${width * scale}px`, height: `${height * scale}px` });
    Object.assign(ensureEl("atlasPagePreview").style, { ...size(1), transform: `scale(${scale})` });
    Object.assign(ensureEl("atlasPageFrame").style, size(scale));
    ensureEl("atlasPageSettings").style.maxHeight = size(scale).height;
  }

  /** Pages are drawn one at a time, as copies of the map in the document mix up; of the requests in wait only the last is drawn */
  private async draw(): Promise<void> {
    const preview = ensureEl<HTMLIFrameElement>("atlasPagePreview");
    preview.style.opacity = "0.4";
    const start = () => (this.page === drawing && this.id ? this.drawPage(this.type, this.id) : null);
    const drawing: Promise<AtlasPage | null> = this.page.then(start, start);
    this.page = drawing;
    try {
      const page = await drawing;
      if (this.page !== drawing) return;
      preview.srcdoc = page ? AtlasRenderer.getHead(page.title) + page.html : "";
      for (const box of this.boxes) {
        const isMissing = !!page?.missing.includes(box.dataset.part as AtlasPart);
        box.parentElement!.classList.toggle("missing", isMissing);
        box.parentElement!.dataset.tip = isMissing ? t("Not on this page: nothing to show or no room") : "";
      }
    } catch (error) {
      if (this.page === drawing) showError(error);
    } finally {
      if (this.page === drawing) preview.style.opacity = "1";
    }
  }

  private drawPage(type: AtlasType, id: number): Promise<AtlasPage> {
    return AtlasRenderer.draw(new Atlas(type, id), { map: ExportMap.getRegionImage, emblem: emblemPng });
  }

  private async print(): Promise<void> {
    try {
      const file = await this.save("html");
      if (!file) return;
      const preview = ensureEl<HTMLIFrameElement>("atlasPagePreview");
      const url = URL.createObjectURL(file.blob);
      const onLoad = () => {
        URL.revokeObjectURL(url);
        preview.contentWindow?.print();
      };
      preview.addEventListener("load", onLoad, { once: true });
      preview.removeAttribute("srcdoc");
      preview.src = url;
    } catch (error) {
      showError(error);
    }
  }

  private async download(format: AtlasFormat): Promise<void> {
    try {
      const file = await this.save(format);
      if (!file) return;
      downloadFile(file.blob, file.name, file.blob.type);
      toast(savedMessage(file.name), "success");
    } catch (error) {
      showError(error);
    }
  }

  /** The page shown, or all of the list; null when there is none or it is cancelled */
  private async save(format: AtlasFormat): Promise<AtlasFile | null> {
    const page = await this.page;
    if (!page) return null;
    if (ensureEl<HTMLInputElement>("atlasPageAll").checked) return this.saveAll(format);
    return this.bind(page.title, format, [await this.toFile(page, format)]);
  }

  /** Pages are drawn one by one and kept as Blobs, so hundreds of them do not fill the memory */
  private async saveAll(format: AtlasFormat): Promise<AtlasFile | null> {
    const { type } = this;
    const map = pack;
    const entities = Array.from(ensureEl<HTMLSelectElement>("atlasPageEntity").options);
    const state = ensureEl<HTMLSelectElement>("atlasPageState").selectedOptions[0];
    const title = `${type !== "state" && state.value ? `${state.text} ` : ""}${MapEntities.getTypeLabel(type)}`;
    let isCancelled = false;
    // the window locks the map, as it must not change between the pages
    const message = Dialog.message({
      title: t("Export Atlas page"),
      message: `<progress max="${entities.length}" value="0" style="width: 100%"></progress><span></span>`,
      modal: true,
      closeOnEscape: false, // not to lose a long export by a stray key
      buttons: [{ label: t("Cancel") }],
      onClose: () => {
        isCancelled = true;
      }
    });
    try {
      const files: AtlasFile[] = [];
      for (const [index, { value, text }] of entities.entries()) {
        const progress = t("Page {{- page}} of {{total}}", { page: index + 1, total: entities.length });
        message.querySelector("progress")!.value = index;
        message.querySelector("span")!.textContent = `${progress}: ${text}`;
        if (pack !== map) throw new Error("The map has changed");
        files.push(await this.toFile(await this.drawPage(type, +value), format));
        if (isCancelled) return null;
      }
      const file = await this.bind(title, format, files);
      return isCancelled ? null : file;
    } finally {
      Dialog.close(message.parentElement!.id);
    }
  }

  private async toFile(page: AtlasPage, format: AtlasFormat): Promise<AtlasFile> {
    const blob = format === "html" ? new Blob([page.html]) : await AtlasRenderer.toImage(page);
    return { name: page.title, blob };
  }

  /** One file of all the pages: images go in an archive */
  private async bind(title: string, format: AtlasFormat, pages: AtlasFile[]): Promise<AtlasFile> {
    const name = getFileName(title);
    if (format === "html") {
      const parts = [AtlasRenderer.getHead(title), ...pages.map(({ blob }) => blob)];
      return { name: `${name}.html`, blob: new Blob(parts, { type: "text/html" }) };
    }
    if (pages.length === 1) return { name: `${name}.png`, blob: pages[0].blob };
    return { name: `${name}.zip`, blob: await this.zip(pages) };
  }

  /** Streamed, as an archive over 2 GB does not fit in one piece */
  private async zip(pages: AtlasFile[]): Promise<Blob> {
    const { default: JSZip } = await import("jszip");
    const archive = new JSZip();
    const digits = String(pages.length).length;
    for (const [i, { name, blob }] of pages.entries()) {
      archive.file(`${String(i + 1).padStart(digits, "0")} ${name.replace(/[\\/:*?"<>|]/g, " ")}.png`, blob);
    }
    const parts: Blob[] = [];
    await new Promise<void>((resolve, reject) => {
      const stream = archive.generateInternalStream({ type: "blob", streamFiles: true });
      stream.on("data", part => parts.push(part));
      stream.on("error", reject);
      stream.on("end", () => resolve());
      stream.resume();
    });
    return new Blob(parts, { type: "application/zip" });
  }
}

export const AtlasExporter = new AtlasExporterController();
