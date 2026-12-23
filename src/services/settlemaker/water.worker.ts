import { type Geography, prepareGeography, type SurveyRequest } from "./water-map";

type Message = { geography: Geography } | { id: number; request: SurveyRequest };
let survey: ReturnType<typeof prepareGeography>;
self.onmessage = ({ data }: MessageEvent<Message>) => {
  if ("geography" in data) {
    survey = prepareGeography(data.geography);
    return;
  }
  try {
    self.postMessage({ id: data.id, survey: survey(data.request) });
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error) });
  }
};
