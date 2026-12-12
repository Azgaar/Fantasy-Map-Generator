// Background save lifecycle: the autosave timer and the periodic "remember to save" reminder

import { Options } from "@/model/options/options-model";
import { Services } from "@/services";
import { showError } from "@/ui/error-dialog";
import { toast } from "@/ui/toasts";
import { t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { ra } from "@/utils/probability-utils";
import { errorText } from "@/utils/string-utils";

const MINUTE = 60000; // minute in milliseconds

export function initiateAutosave(): void {
  let lastSavedAt = Date.now();

  async function autosave() {
    const timeoutMinutes = options.app.autosave.interval;
    if (!timeoutMinutes || options.map.viewOnly) return;

    const diffInMinutes = (Date.now() - lastSavedAt) / MINUTE;
    if (diffInMinutes < timeoutMinutes) return;
    if (options.app.mode) return toast(t("Autosave: map cannot be saved in edit mode"), "warn");

    try {
      toast(t("Autosave: saving map..."), "warn");
      await Services.Save.writeToStorage(await Services.Save.prepareMapData(), "auto");
      toast(t("Autosave: map is saved"), "success");
    } catch (error) {
      log.error(error);
      showError(error, t("Autosave failed: {{error}}", { error: errorText(error) }));
    } finally {
      lastSavedAt = Date.now(); // a failed save is tried again after the interval, not every tick
    }
  }

  setInterval(autosave, MINUTE / 2);
  startSaveReminder();
}

let reminderInterval: ReturnType<typeof setInterval> | undefined;
let reminderActive = false;

function startSaveReminder(): void {
  if (!options.app.autosave.remind) return;
  const message = [
    t("Please don't forget to save the project to desktop from time to time"),
    t("Please remember to save the map to your desktop"),
    t("Saving will ensure your data won't be lost in case of issues"),
    t("Safety is number one priority. Please save the map"),
    t("Don't forget to save your map on a regular basis!"),
    t("Just a gentle reminder for you to save the map"),
    t("Please don't forget to save your progress (saving to desktop is the best option)"),
    t("Don't want to get reminded about need to save? Press CTRL+Q")
  ];
  const interval = 15 * MINUTE; // remind every 15 minutes

  reminderInterval = setInterval(() => {
    if (options.app.mode) return;
    toast(ra(message), "warn");
  }, interval);
  reminderActive = true;
}

export function toggleSaveReminder(): void {
  if (reminderActive) {
    toast(t("Save reminder is turned off. Press CTRL+Q again to re-initiate"), "warn");
    clearInterval(reminderInterval);
    Options.set(o => (o.app.autosave.remind = false));
    reminderActive = false;
  } else {
    toast(t("Save reminder is turned on. Press CTRL+Q to turn off"), "warn");
    Options.set(o => (o.app.autosave.remind = true));
    startSaveReminder();
  }
}
