// The Generator in a pane, linked to the notes of its Obsidian Vault export, which carries this file. See README.md
const { closeSync, openSync, readSync } = require("node:fs");
const { constants, gunzipSync } = require("node:zlib");
const {
  FuzzySuggestModal,
  ItemView,
  Keymap,
  Menu,
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  debounce,
  renderMatches,
  setIcon
} = require("obsidian");

const VIEW_TYPE = "fantasy-map-generator";
const MESSAGE = "fmg-notes:"; // starts the console messages the page sends to the plugin
const TIMEOUT = 60; // seconds the Generator has to open
const THEME = [
  "--background-modifier-border",
  "--background-primary",
  "--font-interface",
  "--font-ui-smaller",
  "--radius-s",
  "--text-muted"
]; // what the Generator dresses its texts in
const DEFAULTS = { url: "https://azgaar.github.io/Fantasy-Map-Generator/", followsPages: true };

const ICONS = {
  state: "crown",
  province: "flag",
  burg: "home",
  marker: "map-pin",
  river: "waves",
  route: "signpost",
  feature: "globe",
  zone: "hexagon",
  journey: "compass",
  regiment: "shield",
  culture: "users",
  religion: "church"
};
const EXPORTED = ["state", "province", "burg", "marker"]; // drawn on the map and always given a page: a click says if it is gone

class MapView extends ItemView {
  icon = "map";
  navigation = false; // a note opened from the file list does not replace the map
  isBrowsing = true;
  map = null; // the id and name of the map on screen
  source = null; // the path and time of its file when last loaded or saved

  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType() {
    return VIEW_TYPE;
  }

  getDisplayText() {
    return this.map?.name || "Map";
  }

  async onOpen() {
    this.contentEl.empty();
    this.contentEl.addClass("fmg-view");
    this.frame = this.contentEl.createEl("webview", {
      attr: { src: this.plugin.getAddress(), partition: this.app.getWebviewPartition(), allowpopups: "" }
    });
    this.cover = this.contentEl.createDiv("fmg-cover");
    this.addPreviewAnchor();
    this.addControls();
    this.awaitGenerator();
    this.frame.addEventListener("did-fail-load", ({ isMainFrame, errorCode }) => {
      if (isMainFrame && errorCode !== -3) this.fail(); // -3: a navigation replaced by another
    });
    this.frame.addEventListener("console-message", ({ message }) => {
      if (message.startsWith(MESSAGE)) this.receive(JSON.parse(message.slice(MESSAGE.length)));
    });
    // neither the page nor its frame is told when the pointer leaves over something of Obsidian
    this.registerDomEvent(this.contentEl.doc, "mouseover", ({ target }) => {
      if (this.anchor.dataset.path && target !== this.anchor && target !== this.frame) this.call("leave");
    });
    this.registerEvent(this.app.workspace.on("css-change", () => this.map && this.sendTheme()));
    this.register(() => clearTimeout(this.timer));
  }

  addControls() {
    this.editButton = this.addAction("pencil", "Edit the map", () => this.setBrowsing(!this.isBrowsing));
    this.addAction("layers", "Layers", event => this.openLayersMenu(event));
    this.addAction("search", "Find on the map", () => this.plugin.findOnMap());

    const group = this.contentEl.createDiv("canvas-controls").createDiv("canvas-control-group mod-raised");
    const addButton = (icon, label, factor) => {
      const button = group.createDiv({ cls: "canvas-control-item", attr: { "aria-label": label } });
      button.dataset.tooltipPosition = "left";
      setIcon(button, icon);
      button.addEventListener("click", () => this.call("zoom", factor));
    };
    addButton("plus", "Zoom in", 1.5);
    addButton("maximize", "Zoom out fully", 0);
    addButton("minus", "Zoom out", 1 / 1.5);
  }

  onPaneMenu(menu, source) {
    super.onPaneMenu(menu, source);
    const { settings } = this.plugin;
    menu.addItem(item =>
      item
        .setTitle("Follow the open page")
        .setIcon("locate-fixed")
        .setChecked(settings.followsPages)
        .onClick(() => this.plugin.saveSettings({ followsPages: !settings.followsPages }))
    );
    menu.addItem(item =>
      item
        .setTitle("Save the map to the vault")
        .setIcon("save")
        .onClick(() => this.map && this.saveToVault())
    );
    menu.addItem(item =>
      item
        .setTitle("Reload the map from its file")
        .setIcon("refresh-cw")
        .onClick(() => this.map && this.loadFromVault(this.map.id, () => confirmReplacing(this.app)))
    );
  }

  /** Call a method of the Generator's `Obsidian` service */
  async call(method, ...args) {
    return this.frame.executeJavaScript(`FMG.Services.Obsidian.${method}(...${JSON.stringify(args)})`);
  }

  /** `ready` tells whether a map is on screen, once that is settled */
  awaitGenerator() {
    this.showCover("Loading the map…");
    this.ready = new Promise(resolve => {
      this.settle = resolve;
    });
    this.timer = setTimeout(() => this.fail(), TIMEOUT * 1000);
  }

  fail() {
    clearTimeout(this.timer);
    this.settle(false);
    this.showCover("The Generator did not open. Check the internet connection and the address in the plugin settings", () => {
      this.awaitGenerator();
      this.frame.reload();
    });
  }

  /** Give the page, just opened or reloaded, the vault's map */
  async start() {
    clearTimeout(this.timer);
    this.showCover("Loading the map…");
    this.sendTheme();
    this.call("setBrowsing", this.isBrowsing);
    this.call("takeSaves").catch(() => {}); // a Generator older than the plugin saves by itself
    const map = await this.plugin.chooseMap();
    if (!map || !(await this.loadFromVault(map))) {
      if (!map) new Notice("The vault has no .map file, so this is a new random map");
      this.update(await this.call("generate"));
    }
    this.cover.hide();
    this.plugin.follow(this.app.workspace.getActiveFile());
    return true;
  }

  /** Load the map with the id from its file in the vault; tells whether it is on screen */
  async loadFromVault(id, confirm = () => true) {
    const file = this.plugin.findMapFile(id)?.file;
    if (!file) {
      new Notice("The vault has no .map file of this map. Put the file into the vault");
      return false;
    }
    if (!(await confirm())) return false;
    this.showCover("Loading the map…");
    const source = await this.plugin.getSource(file.path); // before reading: a later change is then noticed
    const data = Buffer.from(await this.app.vault.readBinary(file)).toString("base64");
    const map = await this.call("load", data, file.name);
    if (map) {
      this.source = source;
      this.update(map);
    } else new Notice(`${file.name} did not load. Click the pencil above the map to see the Generator's message`);
    this.cover.hide();
    return Boolean(map);
  }

  /** Save the map on screen over its file in the vault */
  async saveToVault() {
    if (this.isSaving) return;
    this.isSaving = true;
    try {
      const saved = await this.call("getFile");
      if (saved) {
        this.update({ id: saved.id, name: saved.name }); // editing may have replaced it
        const source = await this.plugin.writeMap(saved, this.source);
        if (!source) return;
        this.source = source;
        new Notice(`The map is saved to ${source.path}`);
      } else new Notice("The map is not saved: it is view-only, or an edit on it is not complete");
    } catch (error) {
      console.error(error);
      new Notice(`The map is not saved: ${error.message}`);
    } finally {
      this.isSaving = false;
    }
  }

  /** Take over the map on screen */
  update(map) {
    this.map = map;
    this.sendPages();
    this.titleEl.setText(this.getDisplayText());
    this.leaf.updateHeader();
  }

  /** Switch between clicks that open pages and the whole Generator */
  async setBrowsing(isBrowsing) {
    if (!this.map) return;
    this.isBrowsing = isBrowsing;
    setIcon(this.editButton, isBrowsing ? "pencil" : "book-open");
    this.editButton.ariaLabel = isBrowsing ? "Edit the map" : "Back to browsing";
    this.contentEl.toggleClass("is-editing", !isBrowsing);
    await this.call("setBrowsing", isBrowsing);
    this.update(await this.call("getMap")); // editing may have replaced it
  }

  showCover(text, retry) {
    this.cover.empty();
    this.cover.createDiv({ cls: "fmg-cover-text", text });
    if (retry) this.cover.createEl("button", { text: "Try again" }).addEventListener("click", retry);
    this.cover.show();
  }

  sendTheme() {
    const style = getComputedStyle(this.contentEl);
    this.call("setTheme", Object.fromEntries(THEME.map(name => [name, style.getPropertyValue(name)])));
  }

  /** The Generator shows what has a page as a link */
  sendPages() {
    this.call("setPages", this.plugin.pages.getKeys(this.map.id));
  }

  receive({ type, map, entity, entities, key, keys, x, y }) {
    if (type === "ready") {
      const settle = this.settle;
      this.ready = this.start();
      settle(this.ready);
    }
    if (type === "press") {
      this.menu?.hide(); // clicks in the page do not reach Obsidian
      if (this.isBrowsing) setTimeout(() => this.frame.blur(), 300); // hotkeys stay Obsidian's
    }
    if (type === "save") this.saveToVault();
    if (type === "click") this.plugin.openEntity(map, entity, new MouseEvent("click", keys));
    if (type === "menu") this.openEntitiesMenu(map, entities, x, y);
    if (type === "hover") this.preview(map, key, x, y);
  }

  /** An unseen element under the pointer stands for the hovered link, as page previews need one */
  addPreviewAnchor() {
    this.anchor = this.contentEl.createDiv("fmg-anchor");
    // a preview closes once its element is not under the pointer: there Obsidian finds the page
    this.anchor.contains = element => element === this.frame && Boolean(this.anchor.dataset.path);
    this.anchor.addEventListener("mouseover", event =>
      this.app.workspace.trigger("hover-link", {
        event,
        source: VIEW_TYPE,
        hoverParent: this,
        targetEl: this.anchor,
        linktext: this.anchor.dataset.path,
        sourcePath: ""
      })
    );
  }

  preview(map, key, x, y) {
    this.anchor.dataset.path = "";
    this.anchor.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    const file = key && this.plugin.pages.get(map, key);
    if (!file) return;
    this.hoverPopover?.hide(); // of another link: they share the element
    this.anchor.style.translate = `${x}px ${y}px`;
    this.anchor.dataset.path = file.path;
    const { left, top } = this.frame.getBoundingClientRect();
    this.anchor.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, clientX: left + x, clientY: top + y }));
  }

  /** All that is at a place of the map: pages to open, and those still to be made */
  openEntitiesMenu(map, entities, x, y) {
    const menu = new Menu();
    for (const entity of entities) {
      const file = this.plugin.pages.get(map, entity.key);
      if (!entity.name) continue;
      const title = `${entity.name} · ${entity.kind}`; // system menus have no icons to tell the kind
      menu.addItem(item =>
        item
          .setSection(file ? "open" : "create")
          .setTitle(file ? title : `Create a page: ${title}`)
          .setIcon(file ? ICONS[entity.type] : "file-plus")
          .onClick(event =>
            file ? this.plugin.openPage(file, event) : this.plugin.createPage(map, entity, event)
          )
      );
    }
    const { left, top } = this.frame.getBoundingClientRect();
    this.showMenu(menu, left + x, top + y);
  }

  async openLayersMenu(event) {
    if (!this.map) return;
    const { x, bottom } = event.currentTarget.getBoundingClientRect(); // read before waiting
    const { presets, layers } = await this.call("getLayers");
    const menu = new Menu();
    for (const { id, name, isOn } of presets)
      menu.addItem(item => item.setTitle(name).setChecked(isOn).onClick(() => this.call("setPreset", id)));
    menu.addSeparator();
    menu.addItem(item => {
      const submenu = item.setTitle("Layers").setIcon("layers").setSubmenu();
      for (const { id, name, isOn } of layers)
        submenu.addItem(item => item.setTitle(name).setChecked(isOn).onClick(() => this.call("toggleLayer", id)));
    });
    this.showMenu(menu, x, bottom);
  }

  showMenu(menu, x, y) {
    this.menu = menu;
    menu.showAtPosition({ x, y });
  }
}

module.exports = class FantasyMapPlugin extends Plugin {
  async onload() {
    this.settings = { ...DEFAULTS, ...(await this.loadData()) };
    this.pages = new Pages(this);
    this.registerView(VIEW_TYPE, leaf => new MapView(leaf, this));
    this.registerHoverLinkSource(VIEW_TYPE, { display: "Fantasy Map Generator", defaultMod: true });
    this.addSettingTab(new SettingsTab(this.app, this));
    this.addRibbonIcon("map", "Open the map", () => this.openMap());
    this.addCommand({ id: "open-map", name: "Open the map", icon: "map", callback: () => this.openMap() });
    this.addCommand({ id: "find", name: "Find on the map", icon: "search", callback: () => this.findOnMap() });
    this.addCommand({
      id: "toggle-editing",
      name: "Switch between browsing and editing the map",
      icon: "pencil",
      checkCallback: isCheck => {
        const view = this.mapLeaf?.view;
        if (!view?.map) return false;
        if (!isCheck) view.setBrowsing(!view.isBrowsing);
        return true;
      }
    });
    this.addCommand({
      id: "save-map",
      name: "Save the map to the vault",
      icon: "save",
      checkCallback: isCheck => {
        const view = this.mapLeaf?.view;
        if (!view?.map) return false;
        if (!isCheck) view.saveToVault();
        return true;
      }
    });
    this.addCommand({
      id: "show-on-map",
      name: "Show this page on the map",
      icon: "map-pin",
      checkCallback: isCheck => {
        const file = this.app.workspace.getActiveFile();
        if (!file || !this.getEntity(file)) return false;
        if (!isCheck) this.showOnMap(file);
        return true;
      }
    });

    const { metadataCache, workspace } = this.app;
    this.registerEvent(
      workspace.on("file-menu", (menu, file) => {
        if (!this.getEntity(file)) return;
        menu.addItem(item =>
          item
            .setTitle("Show on the map")
            .setIcon("map-pin")
            .onClick(() => this.showOnMap(file))
        );
      })
    );
    this.registerEvent(workspace.on("file-open", file => this.follow(file)));

    const sendPages = debounce(() => this.mapLeaf?.view.map && this.mapLeaf.view.sendPages(), 1000, true);
    this.registerEvent(metadataCache.on("changed", file => this.pages.check(file) && sendPages()));
    this.registerEvent(metadataCache.on("deleted", file => this.pages.check(file) && sendPages()));
    const indexed = metadataCache.on("resolved", () => {
      metadataCache.offref(indexed); // it comes after every edit too
      this.pages.reset();
      sendPages();
    });
    this.registerEvent(indexed);
  }

  /** The Generator's address with the mark that it is opened here */
  getAddress() {
    const { url } = this.settings;
    const address = new URL(URL.canParse(url) ? url : DEFAULTS.url);
    address.searchParams.set("app", "obsidian");
    return address.href;
  }

  async saveSettings(settings) {
    Object.assign(this.settings, settings);
    await this.saveData(this.settings);
  }

  get mapLeaf() {
    return this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
  }

  /** The map's pane, opened beside the notes if there is none */
  async openMap() {
    const { workspace } = this.app;
    const leaf = this.mapLeaf ?? workspace.getLeaf("split");
    if (leaf !== this.mapLeaf) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf); // loads the view when Obsidian has put that off
    return leaf.view;
  }

  /** The id of the map a page belongs to */
  getMap(file) {
    const { fmg_map } = (file && this.app.metadataCache.getCache(file.path)?.frontmatter) ?? {};
    return Number(fmg_map) || null;
  }

  /** The map and the entity on it, such as "burg:12", a page is about */
  getEntity(file) {
    const { fmg_id } = this.app.metadataCache.getCache(file.path)?.frontmatter ?? {};
    const map = this.getMap(file);
    return /^\w+-\d+(-\d+)?$/.test(fmg_id) && map ? { key: fmg_id.replace("-", ":"), map } : null;
  }

  /** The latest saved map in the vault, or the latest of the map with the id */
  findMapFile(map) {
    const { adapter } = this.app.vault;
    const files = this.app.vault.getFiles().filter(({ extension }) => extension === "map" || extension === "gz");
    for (const file of files.sort((a, b) => b.stat.mtime - a.stat.mtime)) {
      const id = readMapId(adapter.getFullPath(file.path));
      if (id && (!map || id === map)) return { file, id };
    }
    return null;
  }

  /** The path of a file and when it was last changed, as the disk tells: Obsidian may not have noticed yet */
  async getSource(path) {
    return { path, mtime: (await this.app.vault.adapter.stat(path))?.mtime };
  }

  /** Write the map over its latest file, which is kept as .bak, or to a new file. Asks first if that file is not as
   * it was at `source`; returns the new source, null when the user cancels */
  async writeMap({ id, name, data }, source) {
    const { vault } = this.app;
    const file = this.findMapFile(id)?.file;
    if (file?.extension === "map") {
      const { path, mtime } = await this.getSource(file.path);
      if ((path !== source?.path || mtime !== source.mtime) && !(await confirmOverwriting(this.app, path))) return null;
      await vault.adapter.writeBinary(`${file.path}.bak`, await vault.readBinary(file));
      await vault.modify(file, data);
      return this.getSource(path);
    }
    // a compressed file stays as it is: the new one beside it is later, so it is the one to load
    const path = this.getFreePath(file?.parent.path ?? "", file?.basename.replace(/\.map$/i, "") ?? name, "map");
    await vault.create(path, data);
    return this.getSource(path);
  }

  /** The map a new pane is to show: of the page to be shown, of the open page, or the latest saved */
  async chooseMap() {
    const { workspace } = this.app;
    await new Promise(resolve => workspace.onLayoutReady(resolve));
    const map = this.requestedMap ?? this.getMap(workspace.getActiveFile()) ?? this.findMapFile()?.id;
    this.requestedMap = null;
    return map;
  }

  async showOnMap(file) {
    const { key, map } = this.getEntity(file);
    const isOpen = Boolean(this.mapLeaf);
    if (!isOpen) this.requestedMap = map;
    const view = await this.openMap();
    if (!(await view.ready)) return;
    if ((await view.call("getMap")).id !== map) {
      if (!isOpen) return; // the new pane has tried and told
      if (!(await view.loadFromVault(map, () => confirmReplacing(this.app)))) return;
    }
    if (!(await view.call("show", key))) new Notice(`${file.basename} has no place on the map`);
  }

  /** Move the map to the page just opened, unless it was opened from there */
  follow(file) {
    const view = this.mapLeaf?.view;
    const entity = file && this.getEntity(file);
    const isFromMap = file && file === this.openedFromMap;
    this.openedFromMap = null;
    if (!this.settings.followsPages || isFromMap || !entity || !view?.isBrowsing) return;
    if (view.map?.id === entity.map) view.call("show", entity.key);
  }

  async findOnMap() {
    const view = await this.openMap();
    if (await view.ready) new FindModal(this, view, await view.call("list")).open();
  }

  openEntity(map, entity, event) {
    const file = this.pages.get(map, entity.key);
    if (file) this.openPage(file, event);
    else if (EXPORTED.includes(entity.type))
      new Notice(`${entity.name} has no page in the vault. Right-click it on the map to create one`);
  }

  /** Open a page beside the map, or where the keys held say, as links do */
  async openPage(file, event) {
    const { workspace } = this.app;
    const place = Keymap.isModEvent(event);
    const leaf = this.getNotesLeaf();
    this.openedFromMap = file;
    if (place) workspace.setActiveLeaf(leaf); // a new tab opens next to the active one
    await (place ? workspace.getLeaf(place) : leaf).openFile(file, { active: true });
  }

  /** The name comes from a web page: only what is safe in a file name is kept */
  getFreePath(folder, name, extension) {
    const base = name.replace(/[\\/:*?"<>|#^[\]\p{Cc}]/gu, " ").replace(/^[\s.]+|[\s.]+$/g, "").slice(0, 100) || "Map";
    const getPath = title => `${folder}/${title}.${extension}`.replace(/^\/+/, "");
    let path = getPath(base);
    for (let copy = 1; this.app.vault.getAbstractFileByPath(path); copy++) path = getPath(`${base} ${copy}`);
    return path;
  }

  async createPage(map, { key, type, name }, event) {
    const { fileManager, vault, workspace } = this.app;
    const folder = fileManager.getNewFileParent(workspace.getActiveFile()?.path ?? "").path;
    const properties = `type: ${type}\nfmg_id: ${key.replace(":", "-")}\nfmg_map: ${map}\n`;
    const file = await vault.create(this.getFreePath(folder, name || type, "md"), `---\n${properties}---\n`);
    await this.openPage(file, event);
  }

  /** A pane beside the map to open pages in, the last used one if it can be */
  getNotesLeaf() {
    const { workspace } = this.app;
    const recent = workspace.getMostRecentLeaf(workspace.rootSplit);
    if (recent && recent !== this.mapLeaf && !recent.pinned) return recent;
    let other = null;
    workspace.iterateRootLeaves(leaf => {
      if (leaf.parent !== this.mapLeaf.parent && !leaf.pinned) other ??= leaf;
    });
    return other ?? workspace.createLeafBySplit(this.mapLeaf, "vertical", true);
  }
};

/** The pages of the entities, found once and again after one of them appears, goes or changes its entity */
class Pages {
  constructor(plugin) {
    this.plugin = plugin;
    this.reset();
  }

  reset() {
    this.files = null; // by map and entity
    this.ids = null; // of the files
  }

  find() {
    if (this.files) return;
    this.files = new Map();
    this.ids = new Map();
    for (const file of this.plugin.app.vault.getMarkdownFiles()) {
      const id = this.identify(file);
      if (!id) continue;
      this.files.set(id, file);
      this.ids.set(file, id);
    }
  }

  identify(file) {
    const entity = this.plugin.getEntity(file);
    return entity && `${entity.map} ${entity.key}`;
  }

  /** Look at a file again; tells whether the pages are not the same now */
  check(file) {
    if (!this.files || this.identify(file) === (this.ids.get(file) ?? null)) return false;
    this.reset();
    return true;
  }

  get(map, key) {
    this.find();
    return this.files.get(`${map} ${key}`);
  }

  /** The entities of a map that have a page */
  getKeys(map) {
    this.find();
    return [...this.files.keys()].flatMap(id => (id.startsWith(`${map} `) ? [id.split(" ")[1]] : []));
  }
}

/** Search through everything named on the map */
class FindModal extends FuzzySuggestModal {
  constructor(plugin, view, entities) {
    super(plugin.app);
    this.plugin = plugin;
    this.view = view;
    this.entities = entities;
    this.setPlaceholder("Find a state, burg, river…");
    this.setInstructions([
      { command: "↵", purpose: "show on the map" },
      { command: process.platform === "darwin" ? "⌘ ↵" : "ctrl ↵", purpose: "open the page" }
    ]);
    this.scope.register(["Mod"], "Enter", event => {
      this.selectActiveSuggestion(event);
      return false;
    });
  }

  getItems() {
    return this.entities;
  }

  getItemText({ name }) {
    return name;
  }

  renderSuggestion({ item: { name, type, kind, context }, match }, element) {
    element.addClass("mod-complex");
    const content = element.createDiv("suggestion-content");
    renderMatches(content.createDiv("suggestion-title"), name, match.matches);
    content.createDiv({ cls: "suggestion-note", text: [kind, context].filter(Boolean).join(" · ") });
    setIcon(element.createDiv("suggestion-aux").createSpan("suggestion-flair"), ICONS[type]);
  }

  onChooseItem(entity, event) {
    if (Keymap.isModifier(event, "Mod")) this.plugin.openEntity(this.view.map.id, entity, new MouseEvent("click"));
    else this.view.call("show", entity.key);
  }
}

class SettingsTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { settings } = this.plugin;
    this.containerEl.empty();
    new Setting(this.containerEl)
      .setName("Follow the open page")
      .setDesc("Move the map to a place when you open its page")
      .addToggle(toggle =>
        toggle.setValue(settings.followsPages).onChange(followsPages => this.plugin.saveSettings({ followsPages }))
      );
    new Setting(this.containerEl)
      .setName("Generator address")
      .setDesc("The public site or your own copy. Reopen the map after a change")
      .addText(text =>
        text
          .setValue(settings.url)
          .onChange(value => this.plugin.saveSettings({ url: value.trim() || DEFAULTS.url }))
      );
  }
}

/** The id in the first line of a saved map, plain or compressed; only the start of the file is read */
function readMapId(path) {
  let file;
  try {
    file = openSync(path, "r");
    const head = Buffer.alloc(4096);
    const start = head.subarray(0, readSync(file, head, 0, head.length, 0));
    const isCompressed = start[0] === 0x1f && start[1] === 0x8b;
    const text = isCompressed ? gunzipSync(start, { finishFlush: constants.Z_SYNC_FLUSH }) : start;
    return Number(text.toString().split(/\r?\n/, 1)[0].split("|")[6]) || null;
  } catch {
    return null; // some other archive, or a file still in the cloud
  } finally {
    if (file !== undefined) closeSync(file);
  }
}

/** Ask before the map in the pane is replaced: it may have changes that are not saved */
const confirmReplacing = app =>
  confirm(app, "Replace the map?", "Changes made to the map in the pane since it was saved will be lost.", "Replace");

/** Ask before a save over a file that is not the one the pane has loaded or saved */
const confirmOverwriting = (app, path) =>
  confirm(
    app,
    "Overwrite the file?",
    `${path} has changed since the map in the pane was loaded or saved. It will be kept as ${path}.bak until the next save.`,
    "Overwrite"
  );

function confirm(app, title, text, action) {
  return new Promise(resolve => {
    const modal = new Modal(app);
    modal.setTitle(title);
    modal.setContent(text);
    modal.onClose = () => resolve(false); // after an answer it changes nothing
    new Setting(modal.contentEl)
      .addButton(button =>
        button
          .setButtonText(action)
          .setCta()
          .onClick(() => {
            resolve(true);
            modal.close();
          })
      )
      .addButton(button => button.setButtonText("Cancel").onClick(() => modal.close()));
    modal.open();
  });
}
