// About tab: credits and links

import { Services } from "@/services";
import { link } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";

const FORK = "https://github.com/felipeejunges/Fantasy-Map-Generator";
const ORIGINAL = "https://github.com/Azgaar/Fantasy-Map-Generator";
const WIKI = `${ORIGINAL}/wiki`;

const TEMPLATE = /* html */ `
  <div class="aboutActions">
    <button
      id="startTourButton"
      data-tip="${t("Take an interactive tour of the map generator")}"
      style="flex: 1; border: 1px solid var(--header);"
    >
      ${t("Interactive Tour")}
    </button>
    <button
      id="getAppButton"
      data-tip="${t("Install the Generator on your computer")}"
      style="flex: 1; border: 1px solid var(--header);"
    >
      ${t("Desktop App")}
    </button>
  </div>
  <p>
    ${sentences(
      t("{{- generator}} is a fork of {{- original}}, {{- openSource}}, originally created by Azgaar and Team.", {
        generator: link(FORK, t("Fantasy Map Generator")),
        original: link(ORIGINAL, t("Fantasy Map Generator")),
        openSource: link(`${FORK}/blob/master/LICENSE`, t("open source"))
      }),
      t("You may use maps as they are, edit them or even create a new map from scratch."),
      t("Check out the {{- quickStart}}, {{- qaa}}, {{- video}} and {{- hotkeys}} for guidance.", {
        quickStart: link(`${WIKI}/Quick-Start-Tutorial`, t("Quick start tutorial")),
        qaa: link(`${WIKI}/Q&A`, t("Q&A page")),
        video: link("https://youtube.com/playlist?list=PLtgiuDC8iVR2gIG8zMTRn7T_L0arl9h1C", t("Video tutorial")),
        hotkeys: link(`${WIKI}/Hotkeys`, t("hotkeys"))
      }),
      t("The created maps can be used for free, even for commercial purposes.")
    )}
  </p>
  <div style="text-align: left">
    <p>${t("Check out our other projects")}:</p>
    <div>• <a href="https://armoria.azgaarsfmg.com/" target="_blank">Armoria</a>: ${t("a tool for creating coats of arms")}</div>
    <div>• <a href="https://deorum.vercel.app" target="_blank">Deorum</a>: ${t("gallery of fantasy characters")}</div>
  </div>
`;

ensureEl("aboutContent").innerHTML = TEMPLATE;

ensureEl("startTourButton").addEventListener("click", () => Services.UiTour.start());
ensureEl("getAppButton").addEventListener("click", () => Services.AppOffer.open());
