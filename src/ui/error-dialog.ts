import { Dialog } from "@/ui/dialog/dialog";
import { toast } from "@/ui/toasts";
import { link } from "@/utils/common-utils";
import { t } from "@/utils/i18n";
import { escapeHtml } from "@/utils/string-utils";

// not the app's to report: other pages' scripts, browser extensions, a release that replaced the chunks (shell asks to reload)
const FOREIGN_SOURCE = /^(chrome|moz|safari-web)-extension:/;
const IGNORED = /ResizeObserver loop|dynamically imported module|Importing a module script failed|^Script error\.?$/i;

const reported = new Set<string>(); // uncaught errors already shown this session
let appVersion = ""; // for the report, given at boot: the versioning service sits above the UI

/** Tell the user an operation failed, with the details to copy into a bug report; `context` is markup, as `t()` returns it */
export function showError(error: unknown, context?: string): void {
  const failure = error instanceof Error ? error : new Error(String(error));
  const chain = failure.cause === undefined ? [failure] : [failure, failure.cause];
  const trace = chain
    .map(error => (error instanceof Error && error.stack) || String(error))
    .join("\nCaused by: ")
    .replace(/\b(https?|file):\/\/[^\s)]*\//g, ""); // file names only
  const details = [trace, `FMG ${appVersion}`, navigator.userAgent].join("\n");
  const github = link("https://github.com/Azgaar/Fantasy-Map-Generator/issues", "GitHub");

  Dialog.message({
    id: "errorDialog", // a new error replaces the one shown
    title: t("Error"),
    width: "28em",
    message: /* html */ `${context ? `<p>${context}</p>` : ""}
      ${t("If the issue persists, please copy the message below and report it on {{- github}}.", { github })}
      <p id="errorBox" style="white-space: pre-wrap">${escapeHtml(trace)}</p>`,
    buttons: [
      {
        label: t("Copy"),
        onClick: () => {
          navigator.clipboard?.writeText(details).then(() => toast(t("Copied to clipboard"), "success"));
          return false;
        }
      },
      { label: t("Close") }
    ]
  });
}

/** Show what nothing caught, once per message: a failure the user would otherwise never learn about */
export function reportUncaughtErrors(version: string): void {
  appVersion = version;
  window.addEventListener("error", event => {
    if (event.filename && !isOwnScript(event.filename)) return;
    reportUncaught(event.error ?? event.message);
  });
  window.addEventListener("unhandledrejection", event => reportUncaught(event.reason));
}

function reportUncaught(error: unknown): void {
  if (error instanceof DOMException && error.name === "AbortError") return; // the user cancelled
  const message = error instanceof Error ? error.message : String(error);
  if (!message || IGNORED.test(message) || FOREIGN_SOURCE.test(error instanceof Error ? (error.stack ?? "") : ""))
    return;
  if (reported.has(message)) return;
  reported.add(message);
  showError(error, t("Something went wrong. The last action may not have finished"));
}

function isOwnScript(url: string): boolean {
  if (FOREIGN_SOURCE.test(url)) return false;
  try {
    return new URL(url).origin === location.origin;
  } catch {
    return false;
  }
}
