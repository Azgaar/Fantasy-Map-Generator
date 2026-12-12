import { StatusLine } from "@/ui/status-line";
import { renderTip } from "@/ui/tip-markup";
import { isMobile } from "@/utils/environment";
import { sentences, t } from "@/utils/i18n";
import { addStyle } from "@/utils/node-utils";
import { escapeHtml } from "@/utils/string-utils";

const SHOW_DELAY = 1000; // ms on a control before its tooltip shows, unless one is shown already
const HIDE_DELAY = 500; // ms a tooltip stays after the pointer leaves its control
const TOUCH_TIME = 3000; // ms a tapped control's tooltip stays
const OFFSET = { x: 14, y: 18 }; // from the pointer
const MARGIN = 4; // to the window edge
const TIP_HOLDER = "[data-tip], [data-lock-tip]";
const MAP = "#map"; // its tips go to the status line, a box by the pointer would cover the map

addStyle(
  "hoverTooltip",
  /* css */ `
  #hoverTooltip {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 100000;
    max-width: 20em;
    padding: 0.15em 0.4em;
    border: 1px solid #00000026;
    border-radius: 2px;
    background: var(--bg-dialogs, #fafafa);
    box-shadow: 0 1px 2px #0002;
    color: #333333;
    font-family: var(--sans-serif);
    font-size: calc(var(--tooltip-size, 14px) * 0.85);
    line-height: 1.3;
    white-space: pre-line;
    overflow-wrap: break-word;
    pointer-events: none;
  }
`
);

type Point = { x: number; y: number };

/** The floating box by the pointer: what the control or map element under it is or does */
class HoverTooltip {
  private element: HTMLElement | null = null;
  private owner: Element | null = null; // shown while the pointer stays over it
  private pending: Element | null = null; // waiting for the show delay
  private over: Element | null = null; // under the pointer
  private pointer: Point = { x: 0, y: 0 };
  private touch = false; // the last pointer was a finger
  private anchored = false; // placed by its owner, not the pointer
  private onMap = false; // the pointer's last tip went to the status line
  private leaving = false; // the pointer left the owner, the tooltip hides soon
  private showTimer?: number;
  private hideTimer?: number;

  constructor() {
    document.addEventListener("pointerover", this.onPointerOver, true);
    document.addEventListener("pointermove", this.onPointerMove, true);
    document.addEventListener("pointerdown", this.onPointerDown, true);
    document.addEventListener("pointerout", this.onPointerOut, true);
    document.addEventListener("wheel", () => this.hide(), { capture: true, passive: true });
    document.addEventListener("keydown", this.onKeyDown, true);
    window.addEventListener("blur", () => this.hide());
  }

  /** Show a message by the pointer while it stays over the owner; ignored once the pointer has left it or on touch */
  show(message: string, owner: Element): void {
    if (this.touch || (this.over && !owner.contains(this.over))) return;
    this.cancelPending();
    this.display(message, owner, false);
  }

  /** Show the data-tip of an element under a pointer that stays still while the element changes */
  showFor(element: Element | null): void {
    const holder = element?.closest<HTMLElement | SVGElement>(TIP_HOLDER);
    const message = holder ? getDataTip(holder) : "";
    if (holder && message) this.display(message, holder, false);
    else this.hide();
  }

  /** Hide the tooltip, or only the owner's when an owner is given */
  hide(owner?: Element): void {
    if (owner && this.owner !== owner) return;
    this.cancelPending();
    this.stayShown();
    if (!this.owner) return;
    this.owner = null;
    if (this.element) this.element.hidden = true;
  }

  /** Shown text, for tests */
  get text(): string {
    return this.owner && this.element ? (this.element.textContent ?? "") : "";
  }

  private onPointerOver = (event: PointerEvent): void => {
    this.touch = event.pointerType === "touch";
    this.pointer = { x: event.clientX, y: event.clientY };
    const target = event.target;
    if (!(target instanceof HTMLElement || target instanceof SVGElement)) return;
    this.over = target;

    const message = getDataTip(target);
    if (target.closest(MAP)) {
      this.hide();
      if (message || this.onMap) StatusLine.readout(message); // other map elements are the map hover's to describe
      this.onMap = Boolean(message);
      return;
    }
    StatusLine.readout(""); // a map readout off the map would hide the mode's hint
    this.onMap = false;

    if (!message) {
      if (this.pending?.contains(target)) return;
      this.cancelPending();
      if (!this.owner || this.owner.contains(target)) return;
      if (this.touch) this.hide();
      else this.hideLater();
      return;
    }

    const holder = getTipHolder(target);
    if (holder === this.pending) return;
    if (holder === this.owner) {
      if (this.leaving) this.stayShown(); // back before it hid
      return;
    }
    this.cancelPending();

    if (this.touch) {
      this.display(message, holder, true);
      this.hideTimer = window.setTimeout(() => this.hide(), TOUCH_TIME);
    } else if (this.owner) {
      this.display(message, holder, false); // a shown tooltip changes at once
    } else {
      this.pending = holder;
      this.showTimer = window.setTimeout(() => {
        this.pending = null;
        if (this.over && holder.contains(this.over)) this.display(getDataTip(target) || message, holder, false);
      }, SHOW_DELAY);
    }
  };

  private onPointerMove = (event: PointerEvent): void => {
    this.pointer = { x: event.clientX, y: event.clientY };
    if (!this.owner || this.anchored) return;
    if (!this.owner.isConnected) this.hide();
    else if (!this.leaving) this.place(); // a leaving tooltip stays put
  };

  private onPointerDown = (event: PointerEvent): void => {
    this.touch = event.pointerType === "touch";
    if (!this.touch) this.hide();
  };

  // left the window; a lifted finger leaves nothing: its tooltip stays for TOUCH_TIME
  private onPointerOut = (event: PointerEvent): void => {
    if (event.relatedTarget || event.pointerType === "touch") return;
    this.over = null;
    this.hide();
    StatusLine.readout("");
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (["Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
    this.hide();
  };

  private hideLater(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.hideTimer = window.setTimeout(() => this.hide(), HIDE_DELAY);
  }

  private stayShown(): void {
    clearTimeout(this.hideTimer);
    this.leaving = false;
  }

  private cancelPending(): void {
    clearTimeout(this.showTimer);
    this.pending = null;
  }

  private display(message: string, owner: Element, anchored: boolean): void {
    this.stayShown();
    const element = this.getElement();
    renderTip(element, message);
    element.hidden = false;
    this.owner = owner;
    this.anchored = anchored;
    this.place();
  }

  private place(): void {
    const element = this.element;
    if (!element || !this.owner) return;
    const { offsetWidth: width, offsetHeight: height } = element;
    const { innerWidth, innerHeight } = window;
    let x: number;
    let y: number;

    if (this.anchored) {
      const box = this.owner.getBoundingClientRect();
      x = box.left + box.width / 2 - width / 2;
      y = box.top - height - OFFSET.x / 2;
      if (y < MARGIN) y = box.bottom + OFFSET.x / 2;
    } else {
      x = this.pointer.x + OFFSET.x;
      y = this.pointer.y + OFFSET.y;
      if (x + width > innerWidth - MARGIN) x = this.pointer.x - OFFSET.x - width;
      if (y + height > innerHeight - MARGIN) y = this.pointer.y - OFFSET.x / 2 - height;
    }

    x = Math.max(MARGIN, Math.min(x, innerWidth - width - MARGIN));
    y = Math.max(MARGIN, y);
    element.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  private getElement(): HTMLElement {
    if (this.element?.isConnected) return this.element;
    this.element = document.createElement("div");
    this.element.id = "hoverTooltip";
    this.element.setAttribute("role", "tooltip");
    document.body.append(this.element);
    return this.element;
  }
}

/** The element the tip belongs to: the nearest one holding a data-tip, else the target with its cut text */
function getTipHolder(target: HTMLElement | SVGElement): HTMLElement | SVGElement {
  return target.closest<HTMLElement | SVGElement>(TIP_HOLDER) ?? target;
}

/** The tip of a hovered element: the nearest data-tip, led by the element's full text if cut, with its desktop shortcut */
export function getDataTip(target: HTMLElement | SVGElement): string {
  const holder = target.closest<HTMLElement | SVGElement>(TIP_HOLDER);
  if (holder?.dataset.lockTip !== undefined) return getLockTip(holder);

  let dataTip = holder?.dataset.tip || "";
  const clippedText = target instanceof HTMLElement ? getClippedText(target) : "";
  if (clippedText && !dataTip.includes(clippedText)) {
    dataTip = dataTip ? sentences(escapeHtml(clippedText), dataTip) : escapeHtml(clippedText);
  }
  if (!dataTip) return "";

  const shortcut = target.dataset.shortcut || holder?.dataset.shortcut;
  if (shortcut && !isMobile()) dataTip = sentences(dataTip, `${t("Shortcut")}: ${shortcut}`);

  const isRemove = [target, target.parentElement, holder].some(
    element =>
      element?.dataset.col === "remove" ||
      element?.classList.contains("icon-trash-empty") ||
      element?.classList.contains("fastDelete")
  );
  const removeHint = t("Shift+Click to remove without confirmation");
  if (isRemove && !isMobile() && !dataTip.includes(removeHint)) dataTip = sentences(dataTip, removeHint);

  return dataTip;
}

/** Full text of an element that cuts it to fit, or "" if it fits or stands inside `data-no-clipped-tip` */
function getClippedText(element: HTMLElement): string {
  if (element.closest("[data-no-clipped-tip]")) return "";
  if (element.scrollWidth <= element.clientWidth || getComputedStyle(element).overflowX === "visible") return "";
  const text = element instanceof HTMLInputElement ? element.value : element.textContent;
  return text?.trim() ?? "";
}

function getLockTip(target: HTMLElement | SVGElement): string {
  return target.classList.contains("icon-lock")
    ? t("Locked. Click to unlock the element and allow it to be changed by regeneration tools")
    : t("Unlocked. Click to lock the element and prevent changes to it by regeneration tools");
}

export const Tooltip = new HoverTooltip();
