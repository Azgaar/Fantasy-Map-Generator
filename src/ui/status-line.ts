import { renderTip } from "@/ui/tip-markup";
import { t } from "@/utils/i18n";
import { addStyle, findEl } from "@/utils/node-utils";

export type MessageType = "info" | "success" | "warn" | "error";

const BACKGROUND: Record<MessageType, string> = {
  info: "linear-gradient(0.1turn, #ffffff00, #5e5c5c80, #ffffff00)",
  success: "linear-gradient(0.1turn, #ffffff00, #127912cc, #ffffff00)",
  warn: "linear-gradient(0.1turn, #ffffff00, #be5d08cc, #ffffff00)",
  error: "linear-gradient(0.1turn, #ffffff00, #e11d1dcc, #ffffff00)"
};

addStyle(
  "statusLine",
  /* css */ `
  #statusLine {
    position: fixed;
    text-align: center;
    bottom: 0.5vw;
    width: 70%;
    left: 15%;
    cursor: default;
    pointer-events: none;
    text-shadow: 1px 1px 2px #1d0e0f;
    color: #ffffff;
    font-size: calc(var(--tooltip-size, 14px) + 0.5vw);
    white-space: pre-line;
    z-index: 99999;
  }
`
);

type Line = { message: string; type: MessageType };
const EMPTY: Line = { message: "", type: "info" };

/** The line at the bottom: what the pointer is over on the map, else the hint of the mode on */
class StatusBar {
  private pins = new Map<string, Line>();
  private reading = EMPTY;

  /** Show a mode's hint until it is unpinned; pinning a key again changes its hint in place */
  pin(key: string, message: string, type: MessageType = "info"): void {
    this.pins.set(key, { message, type });
    this.reading = EMPTY; // a mode may take over the map hover
    this.render();
  }

  /** Take a hint away, showing the one pinned before it */
  unpin(key: string): void {
    if (!this.pins.delete(key)) return;
    this.reading = EMPTY; // stale by now
    this.render();
  }

  /** What the pointer is over on the map, shown over the pinned hint; an empty one shows the hint */
  readout(message: string, type: MessageType = "info"): void {
    if (message === this.reading.message && type === this.reading.type) return; // called on every pointer move
    this.reading = { message, type };
    this.render();
  }

  /** Drop every hint and the readout, as when the map is replaced */
  clear(): void {
    this.pins.clear();
    this.reading = EMPTY;
    this.render();
  }

  private render(): void {
    const element = findEl("statusLine"); // absent before the shell renders and in unit tests
    if (!element) return;
    const line = this.reading.message ? this.reading : ([...this.pins.values()].at(-1) ?? EMPTY);
    renderTip(element, line.message);
    element.style.background = line.message ? BACKGROUND[line.type] : "";
  }
}

export const StatusLine = new StatusBar();

let pendingLoads = 0;

/** The registries' feedback while a lazy module downloads */
export const loadingTip = {
  start(): void {
    pendingLoads++;
    StatusLine.pin("loading", `${t("Loading")}…`);
  },
  end(): void {
    if (--pendingLoads > 0) return;
    pendingLoads = 0;
    StatusLine.unpin("loading");
  }
};
