import type { MessageType } from "@/ui/status-line";
import { renderTip } from "@/ui/tip-markup";
import { addStyle } from "@/utils/node-utils";
import { onNotice } from "@/utils/notices";

const TIME = 6000; // ms a toast stays, errors stay until clicked
const MAX_SHOWN = 4; // a new toast pushes the oldest out

addStyle(
  "toasts",
  /* css */ `
  #toasts {
    position: fixed;
    left: 50%;
    bottom: calc(2.2em + 1vw);
    transform: translateX(-50%);
    z-index: 100001;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4em;
    width: max-content;
    max-width: min(36em, 90vw);
    font-family: var(--sans-serif);
    font-size: var(--tooltip-size, 14px);
    pointer-events: none;
  }

  #toasts > div {
    padding: 0.4em 0.8em;
    border: 1px solid #5e4fa2;
    border-left: 4px solid var(--toast-color);
    background: var(--bg-dialogs, #fafafa);
    box-shadow: 1px 1px 4px #0005;
    color: #333333;
    white-space: pre-line;
    overflow-wrap: break-word;
    cursor: pointer;
    pointer-events: auto;
    animation: toastIn 0.15s ease-out;
  }

  #toasts > .info { --toast-color: #5e5c5c; }
  #toasts > .success { --toast-color: #127912; }
  #toasts > .warn { --toast-color: #be5d08; }
  #toasts > .error { --toast-color: #e11d1d; }

  @keyframes toastIn {
    from { opacity: 0; transform: translateY(0.5em); }
  }
`
);

type Toast = { element: HTMLElement; message: string; sticky: boolean; timer?: number; endsAt: number };

const shown: Toast[] = []; // oldest first

/** Tell the user how an action went: a message that leaves by itself, waits while hovered and goes on a click */
export function toast(message: string, type: MessageType = "info"): void {
  if (!message) return;
  for (const item of shown.filter(item => !item.element.isConnected)) dismiss(item); // the page was replaced
  const repeated = shown.find(item => item.message === message && item.element.classList.contains(type));
  if (repeated) {
    repeated.element.parentElement?.append(repeated.element); // the newest goes next to the status line
    shown.push(...shown.splice(shown.indexOf(repeated), 1));
    start(repeated, TIME);
    return;
  }

  const element = document.createElement("div");
  element.className = type;
  element.setAttribute("role", type === "warn" || type === "error" ? "alert" : "status");
  renderTip(element, message);
  const item: Toast = { element, message, endsAt: 0, sticky: type === "error" };
  element.addEventListener("mouseenter", () => pause(item));
  element.addEventListener("mouseleave", () => start(item, Math.max(item.endsAt, 1000)));
  element.addEventListener("click", () => dismiss(item));

  getContainer().append(element);
  shown.push(item);
  if (shown.length > MAX_SHOWN) dismiss(shown[0]);
  start(item, TIME);
}

/** Messages shown now, oldest first, for tests */
export function shownToasts(): string[] {
  return shown.filter(item => item.element.isConnected).map(item => item.element.textContent ?? "");
}

function start(item: Toast, time: number): void {
  clearTimeout(item.timer);
  if (item.sticky) return;
  item.endsAt = Date.now() + time;
  item.timer = window.setTimeout(() => dismiss(item), time);
}

// endsAt holds the time left while paused
function pause(item: Toast): void {
  clearTimeout(item.timer);
  item.endsAt = Math.max(0, item.endsAt - Date.now());
}

function dismiss(item: Toast): void {
  clearTimeout(item.timer);
  item.element.remove();
  const index = shown.indexOf(item);
  if (index !== -1) shown.splice(index, 1);
}

function getContainer(): HTMLElement {
  const existing = document.getElementById("toasts");
  if (existing) return existing;
  const container = document.createElement("div");
  container.id = "toasts";
  document.body.append(container);
  return container;
}

onNotice(toast);
