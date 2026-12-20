// The "About" dialog: what the generator is and where to get help.
// A component, not a controller — it is opened over the map but knows nothing about it

import { Dialog } from "@/ui/dialog/dialog";
import { link } from "@/utils/common-utils";
import { t } from "@/utils/i18n";

const FORK = "https://github.com/felipeejunges/Fantasy-Map-Generator";
const ORIGINAL = "https://github.com/Azgaar/Fantasy-Map-Generator";
const WIKI = `${ORIGINAL}/wiki`;

const PROJECTS = {
  armoria: link("https://armoria.azgaarsfmg.com/", "Armoria"),
  deorum: link("https://deorum.vercel.app", "Deorum")
};

const GUIDES = {
  quickStart: link(`${WIKI}/Quick-Start-Tutorial`, t("Quick start tutorial")),
  qaa: link(`${WIKI}/Q&A`, t("Q&A page")),
  video: link("https://youtube.com/playlist?list=PLtgiuDC8iVR2gIG8zMTRn7T_L0arl9h1C", t("Video tutorial"))
};

const LINKS = [
  link(FORK, t("GitHub repository")),
  link(`${FORK}/blob/master/LICENSE`, t("License")),
  link(`${WIKI}/Changelog`, t("Changelog")),
  link(`${WIKI}/Hotkeys`, t("Hotkeys"))
];

function render(): string {
  return /* html */ `${t(
    "{{- generator}} is a fork of {{- original}}, {{- openSource}}, originally created by Azgaar and Team.",
    {
      generator: link(FORK, t("Fantasy Map Generator")),
      original: link(ORIGINAL, t("Fantasy Map Generator")),
      openSource: link(`${FORK}/blob/master/LICENSE`, t("open source"))
    }
  )}

    <p>
      ${t("You may use maps as they are, edit them or even create a new map from scratch.")}
      ${t("Check out the {{- quickStart}}, the {{- qaa}}, and {{- video}}.", GUIDES)}
    </p>

    <ul style="columns:2">${LINKS.map(item => `<li>${item}</li>`).join("")}</ul>

    <p>${t("Check out our other projects")}:
      <ul>
        <li>${t("{{- armoria}}: a tool for creating heraldic coats of arms", { armoria: PROJECTS.armoria })}</li>
        <li>${t("{{- deorum}}: a vast gallery of customizable fantasy characters", { deorum: PROJECTS.deorum })}</li>
      </ul>
    </p>`;
}

/** Show info about the generator in a popup */
export function showInfo(): void {
  Dialog.message({ message: render(), title: document.title, width: "28em" });
}
