// Messages the model and the renderers have for the user: they cannot import the UI, so the UI listens
type NoticeType = "info" | "success" | "warn" | "error";
type Listener = (message: string, type: NoticeType) => void;
type Notice = Parameters<Listener>;

let listener: Listener | null = null;
const pending: Notice[] = []; // sent before the UI listened

/** Tell the user something */
export function notify(message: string, type: NoticeType = "info"): void {
  if (listener) listener(message, type);
  else pending.push([message, type]);
}

/** The UI shows the notices: `ui/toasts` registers the one listener */
export function onNotice(next: Listener): void {
  listener = next;
  for (const notice of pending.splice(0)) next(...notice);
}

const reports: string[] = []; // told when the generation run is over

/** Tell the user something once the map is generated: `showReports` puts every report in one window */
export function report(message: string): void {
  reports.push(message);
}

/** The reports since the last take; a pipeline run takes the stale ones before it starts */
export function takeReports(): string[] {
  return reports.splice(0);
}
