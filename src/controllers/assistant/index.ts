import { Controllers } from "@/controllers";
import { askServer } from "@/services/assistant/azgaar-server/answerer";
import {
  AzgaarServerError,
  getLimits,
  isOfficial,
  type Limits,
  sendFeedback,
  signIn,
  signOut
} from "@/services/assistant/azgaar-server/api";
import { getToken } from "@/services/assistant/azgaar-server/auth";
import {
  append,
  type Chat,
  canContinue,
  create,
  current,
  isLong,
  list,
  load,
  remove,
  select,
  type Tier,
  type TranscriptItem,
  touch
} from "@/services/assistant/chats";
import { askProvider } from "@/services/assistant/provider/answerer";
import * as Connection from "@/services/assistant/provider/connection";
import { PROVIDERS } from "@/services/assistant/provider/providers";
import { markAssistantOpen } from "@/ui/assistant-bubble";
import { Dialog } from "@/ui/dialog/dialog";
import { t } from "@/utils/i18n";
import { renderMarkdown } from "@/utils/markdown";
import { ensureEl, findEl } from "@/utils/node-utils";
import { si } from "@/utils/number-utils";
import { errorText, escapeHtml } from "@/utils/string-utils";
import { AssistantImages } from "./images";
import { KeySheet } from "./key-sheet";
import { AssistantMap } from "./map";
import { ProposalCard } from "./proposal-card";
import { Proposals } from "./proposals";
import { AssistantWidgets, type WidgetContext } from "./widgets";

type View = "chat" | "chats" | "key";
type Notice = { text: string; item?: TranscriptItem; retry?: () => void };

const dialogId = "assistant";
const MAX_QUESTION_LENGTH = 2000;
const MAX_IMAGES = 4;
const POLICY = "https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Policy";
const DISCORD = "https://discordapp.com/invite/X7E84HU";
const PATREON = "https://www.patreon.com/azgaar";

let chat: Chat | undefined;
let view: View = "chat";
let busy = false;
let abort: AbortController | null = null;
let limits: Limits | null = null;
let notice: Notice | null = null;
let initialized = false;
let ready: Promise<void> | undefined; // the first initialize(), which a question asked from outside waits for
let openMap = 0; // the map id last seen: reloading the same map keeps the selected chat
let observedTier: Tier | null = null; // null when no answerer is available
let noteLabel: string | null = null;
let answerStatus = "Thinking";
let thinking = ""; // a local model's thoughts while it works, before its reasoning item lands
let thinkingOpen = true; // the user may fold the live thoughts away
let thinkingFrame = 0;
const openReasoning = new WeakSet<TranscriptItem>(); // reasoning items the user unfolded
let attached: string[] = []; // images pasted for the next question, as data URLs

const tier = (): Tier | null => {
  if (Connection.isConnected()) return "key";
  if (!isOfficial()) return null;
  return getToken() ? "member" : "guest";
};

const tokens = (entry?: Chat) => (entry ? entry.usage.input + entry.usage.output + entry.usage.cached : 0);

/** The chat takes questions: it has the current tier's answerer and its map is open */
const writable = (entry: Chat | undefined): entry is Chat =>
  Boolean(entry && canContinue(entry, tier(), AssistantMap.id()));

// Built once and hidden on close, unlike other dialogs: an answer in flight, the draft and the scroll survive,
// so only open() and events that can fire before it check that the dialog exists
const isBuilt = () => findEl(dialogId) !== null;
let showing = false;
let unseen = false; // the transcript changed while hidden, so reopen at its end
const el = <T extends HTMLElement = HTMLElement>(id: string): T => ensureEl<T>(id);

function toggle(): void {
  if (showing) Dialog.close(dialogId);
  else open();
}

function open(): void {
  if (!isBuilt()) {
    showing = true;
    build();
  } else {
    Dialog.open(dialogId);
    if (!showing) {
      showing = true;
      render(!unseen); // sign-in and proposal availability may have changed while hidden
      unseen = false;
    }
    void refreshContextChip();
  }
  markAssistantOpen(true);
}

function build(): void {
  view = "chat";
  renderDialog();
  Dialog.open(dialogId, {
    title: t("Azgaar Assistant"),
    position: { my: "right bottom", at: "right-16 bottom-44", of: window },
    width: Math.min(340, window.innerWidth - 24),
    height: Math.min(580, window.innerHeight - 140),
    minWidth: 300,
    minHeight: 320,
    resizable: true,
    persistent: true,
    titlebarButtons: [
      {
        id: "assistantOpenChats",
        label: "Chats",
        tip: t("Chats"),
        className: "icon-list-bullet",
        onClick: () => {
          if (!busy && initialized) showView(view === "chats" ? "chat" : "chats");
        }
      }
    ],
    onClose: closeAssistant
  });
  ready = initialize();
}

function closeAssistant(): void {
  showing = false;
  markAssistantOpen(false);
  AssistantWidgets.clearMarks();
}

const STYLES = /* html */ `
  <style>
    /* dialogs turn selection off to drag cleanly: the panel opts back in so answers can be copied */
    #assistant { display: flex; flex-direction: column; gap: .5em; height: 100%; overflow: hidden; padding: .6em .7em .5em; font-family: var(--sans-serif); user-select: text; }
    #assistant > * { width: auto; }
    #assistant [hidden] { display: none !important; }
    #assistant button { cursor: pointer; font: inherit; }
    #assistant button:disabled { cursor: default; opacity: .5; }
    #assistant pre, #assistant code { font-family: var(--monospace); }
    #assistantOpenChats { font-size: .62em; }

    #assistantTranscript, #assistantChats, #assistantKey { flex: 1; min-height: 0; overflow: hidden auto; padding-right: .2em; line-height: 1.45; }

    #assistant .assistantItem { max-width: 92%; margin: 0 0 .7em; overflow-wrap: anywhere; }
    #assistant .assistantItem > :first-child { margin-top: 0; }
    #assistant .assistantItem > :last-child { margin-bottom: 0; }
    #assistant .assistantItem p { margin: .45em 0; }
    #assistant .assistantItem :is(h1, h2, h3, h4, h5, h6) { margin: .7em 0 .3em; font-size: 1em; }
    #assistant .assistantItem :is(ol, ul) { margin: .45em 0; padding-left: 1.3em; }
    #assistant .assistantItem pre { overflow: auto; max-height: 14em; margin: .45em 0; padding: .4em .55em; border-radius: .3em; background: rgb(0 0 0 / 6%); white-space: pre-wrap; }
    #assistant .assistantItem table { display: block; overflow-x: auto; margin: .45em 0; border-collapse: collapse; font-size: .92em; }
    #assistant .assistantItem :is(td, th) { padding: .2em .5em; border: 1px solid rgb(0 0 0 / 14%); }
    #assistant .assistantItem th { background: rgb(0 0 0 / 5%); }

    #assistant .assistantQuestion { width: fit-content; margin-left: auto; padding: .45em .7em; border-radius: .8em .8em .2em .8em; background: var(--header); color: #fff; white-space: pre-wrap; }
    #assistant .assistantQuestionImages { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .3em; }
    #assistant .assistantQuestionImages:not(:last-child) { margin-bottom: .35em; }
    #assistant .assistantQuestionImages img { max-width: 100%; max-height: 8em; border-radius: .4em; }
    #assistant .assistantAnswer { padding: .1em .1em 0; }
    #assistant .assistantWelcome { padding: .6em .75em; border-radius: .5em; background: rgb(0 0 0 / 5%); }

    #assistant .assistantStep { width: fit-content; margin: 0 0 .5em; font-size: .9em; opacity: .75; }
    #assistant .assistantStep summary { cursor: pointer; }
    #assistant .assistantStep.failed summary { color: #a3262e; }
    #assistant .assistantReasoning { margin: 0 0 .5em; padding-left: .6em; border-left: 2px solid rgb(0 0 0 / 15%); font-size: .9em; opacity: .75; }
    #assistant .assistantReasoning summary { cursor: pointer; }
    #assistant .assistantReasoning > div { margin-top: .3em; }
    #assistant .assistantReasoning[data-reasoning="live"] > div { white-space: pre-wrap; }
    #assistant .assistantProposal { width: 100%; overflow: hidden; border: 1px solid rgb(0 0 0 / 14%); border-radius: .55em; background: rgb(255 255 255 / 60%); }
    #assistant .assistantProposalHeader { display: flex; align-items: center; gap: .55em; padding: .5em .7em; border-bottom: 1px solid rgb(0 0 0 / 8%); background: rgb(0 0 0 / 3%); }
    #assistant .assistantProposalState { flex: none; padding: .1em .55em; border-radius: 1em; background: var(--header); color: #fff; font-size: .72em; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; }
    #assistant .assistantProposal.applied .assistantProposalState { background: #3d7a3a; }
    #assistant .assistantProposal:is(.undone, .discarded) .assistantProposalState { background: rgb(0 0 0 / 40%); }
    #assistant .assistantProposalSummary { flex: 1; font-weight: 600; }
    #assistant .assistantProposalHeader .assistantButton { flex: none; padding: .1em .6em; font-size: .9em; }
    #assistant .assistantProposalBody { display: grid; gap: .55em; padding: .55em .7em; }
    #assistant details.assistantProposalBody:not([open]) { padding-block: .35em; }
    #assistant .assistantProposalBody > summary { cursor: pointer; opacity: .7; font-size: .9em; }
    #assistant .assistantChangeName { display: flex; align-items: center; gap: .35em; margin-bottom: .1em; font-weight: 600; }
    #assistant .assistantChangeName > svg { flex: none; }
    #assistant .assistantChangeTag { margin-left: auto; padding: 0 .5em; border-radius: 1em; font-size: .75em; font-weight: 600; }
    #assistant .assistantChangeTag.add { background: rgb(61 122 58 / 15%); color: #2f6a2c; }
    #assistant .assistantChangeTag.remove { background: rgb(160 40 40 / 12%); color: #8a2a2a; }
    #assistant .assistantChangeField { display: grid; grid-template-columns: 5.5em minmax(0, 1fr); gap: 0 .6em; padding-left: .6em; font-size: .92em; }
    #assistant .assistantChangeField > span:first-child { opacity: .6; }
    #assistant .assistantChangeField del { opacity: .55; }
    #assistant .assistantChangeField i { margin: 0 .35em; font-style: normal; opacity: .45; }
    #assistant .assistantChangeField ins { font-weight: 600; text-decoration: none; }
    #assistant .assistantChangeField em { opacity: .6; }
    #assistant .assistantSwatch { display: inline-block; width: .8em; height: .8em; margin-right: .3em; border: 1px solid rgb(0 0 0 / 25%); border-radius: 2px; vertical-align: -.1em; }
    #assistant .assistantChangeMore { opacity: .6; font-size: .9em; }
    #assistant .assistantNotePreview { contain: paint; grid-column: 1 / -1; max-height: 10em; overflow: auto; margin-top: .35em; padding: .35em .6em; border-radius: .35em; background: rgb(0 0 0 / 4%); }
    #assistant .assistantNotePreview p { margin: .3em 0; }
    #assistant .assistantChangeEntity > .assistantNotePreview { margin: .15em 0 0 .6em; font-size: .92em; }
    #assistant .assistantProposalFooter { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .4em; padding: .4em .7em; border-top: 1px solid rgb(0 0 0 / 8%); }
    #assistant .assistantProposalFooter > span:first-child { opacity: .6; font-size: .88em; }
    #assistant .assistantProposalActions { display: flex; gap: .4em; }
    #assistant :is(.assistantEntity, .assistantCommand) { padding: 0; border: 0; background: none; color: inherit; }
    #assistant .assistantEntity { text-decoration-line: underline; text-decoration-style: dotted; text-underline-offset: 2px; }
    #assistant .assistantEntity:hover { color: var(--header-active); }
    #assistant .assistantEntity > span { display: inline-block; margin-right: .35em; opacity: .55; font-size: .9em; }
    #assistant .assistantEntity > .assistantGood { width: 1.2em; height: 1.2em; margin-right: .3em; vertical-align: -.25em; }
    #assistant .assistantCommand { padding: 0 .4em; border: 1px solid var(--header); border-radius: .35em; }
    #assistant .assistantCommand:hover { background: rgb(0 0 0 / 5%); }
    #assistant .assistantWidget { width: 100%; overflow: hidden; border: 1px solid rgb(0 0 0 / 14%); border-radius: .55em; background: rgb(255 255 255 / 60%); }
    #assistant .assistantWidgetHeader { display: flex; align-items: center; justify-content: space-between; gap: .55em; padding: .4em .7em; border-bottom: 1px solid rgb(0 0 0 / 8%); background: rgb(0 0 0 / 3%); font-weight: 600; }
    #assistant .assistantWidgetHeader .assistantButton { flex: none; padding: .1em .6em; font-size: .9em; font-weight: normal; }
    #assistant .assistantWidgetHeader .assistantButton[aria-pressed="true"] { background: var(--header); color: #fff; }
    #assistant .assistantWidgetNote { padding: .3em .7em 0; opacity: .6; font-size: .9em; }
    #assistant .assistantWidget ul { max-height: 16em; overflow-y: auto; margin: 0; padding: .35em .7em; list-style: none; }
    #assistant .assistantWidget li { display: flex; align-items: baseline; gap: .4em; padding: .1em 0; }
    #assistant .assistantWidget li small { margin-left: auto; opacity: .6; text-align: right; }
    #assistant .assistantWidget li.gone { opacity: .5; }
    #assistant .assistantCard { padding: .6em .7em; }
    #assistant .assistantCardHead { display: flex; align-items: center; gap: .6em; }
    #assistant .assistantCardHead svg { flex: none; width: 3.6em; height: 3.6em; }
    #assistant .assistantCardHead strong { display: block; font-size: 1.05em; }
    #assistant .assistantCardHead small { opacity: .6; }
    #assistant .assistantCard dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .15em .8em; margin: .55em 0 0; }
    #assistant .assistantCard dt { opacity: .6; }
    #assistant .assistantCard dd { margin: 0; }
    #assistant .assistantCardNote { margin: .5em 0 0; opacity: .8; font-size: .92em; }
    #assistant .assistantChart { display: grid; grid-template-columns: minmax(0, max-content) minmax(3em, 1fr) auto; align-items: center; gap: .25em .6em; padding: .45em .7em; }
    #assistant .assistantBar { display: contents; }
    #assistant .assistantBar > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #assistant .assistantBar > span:last-child { font-variant-numeric: tabular-nums; opacity: .75; text-align: right; }
    #assistant .assistantBarTrack { height: .75em; border-radius: .2em; background: rgb(0 0 0 / 6%); }
    #assistant .assistantBarTrack i { display: block; height: 100%; min-width: 1px; border-radius: .2em; background: var(--header); }
    #assistant .assistantPie { display: flex; align-items: center; gap: .8em; padding: .45em .7em; }
    #assistant .assistantPie svg { flex: none; width: 6.5em; height: 6.5em; }
    #assistant .assistantPie ul { flex: 1; padding: 0; }
    #assistant .assistantPie li i { flex: none; width: .75em; height: .75em; border-radius: .15em; }
    #assistant .assistantChoices { margin: 0; padding: .5em .7em; }
    #assistant .assistantChartCaption { padding: 0 .7em .45em; opacity: .6; font-size: .88em; }
    #assistant .assistantInset { position: relative; display: grid; place-items: center; width: 100%; aspect-ratio: 480 / 300; padding: 0; border: 0; background: rgb(0 0 0 / 4%); color: inherit; }
    #assistant .assistantInset :is(img, svg) { position: absolute; inset: 0; display: block; width: 100%; height: 100%; }
    #assistant .assistantInset span { opacity: .6; font-size: .9em; }
    #assistant .assistantSource { padding: .45em .7em; }
    #assistant .assistantSource a { color: inherit; }
    #assistant .assistantEmblem { display: block; width: 9em; height: 9em; margin: .5em auto; }
    #assistant .assistantNoticeItem { padding: .4em .6em; border-left: 3px solid var(--header); border-radius: .25em; background: rgb(0 0 0 / 4%); font-size: .9em; }
    #assistant .assistantDivider { display: flex; align-items: center; gap: .6em; margin: .8em 0; opacity: .5; font-size: .78em; text-transform: uppercase; letter-spacing: .06em; }
    #assistant .assistantDivider::before, #assistant .assistantDivider::after { content: ""; flex: 1; height: 1px; background: currentcolor; }

    #assistant .assistantActions { display: flex; flex-wrap: wrap; gap: .4em; margin-top: .5em; }
    #assistant .assistantButton { padding: .25em .7em; border: 1px solid var(--header); border-radius: .35em; background: none; color: inherit; }
    #assistant .assistantButton:hover:not(:disabled) { background: rgb(0 0 0 / 5%); }
    #assistant .assistantPrimary { background: var(--header); color: #fff; }
    #assistant .assistantPrimary:hover:not(:disabled) { background: var(--header-active); }
    #assistant .assistantLink { padding: 0; border: 0; background: none; color: inherit; text-decoration: underline; }
    #assistant .assistantLink:hover:not(:disabled) { color: var(--header-active); }

    #assistant .assistantFeedback { display: flex; gap: .15em; margin-top: .2em; }
    #assistant .assistantFeedback button { padding: 0 .2em; border: 0; background: none; opacity: .3; font-size: .9em; }
    #assistant .assistantFeedback button:hover { opacity: .7; }
    #assistant .assistantFeedback button[aria-pressed="true"] { opacity: 1; }

    #assistant .assistantTyping { display: flex; align-items: center; gap: .28em; padding: .2em .1em; opacity: .7; }
    #assistant .assistantTyping i { width: .4em; height: .4em; border-radius: 50%; background: currentcolor; animation: assistantTyping 1.2s infinite ease-in-out; }
    #assistant .assistantTyping i:nth-child(2) { animation-delay: .15s; }
    #assistant .assistantTyping i:nth-child(3) { animation-delay: .3s; margin-right: .35em; }
    @keyframes assistantTyping { 0%, 60%, 100% { opacity: .25; transform: none; } 30% { opacity: .9; transform: translateY(-.18em); } }
    @media (prefers-reduced-motion: reduce) { #assistant .assistantTyping i { animation: none; } }

    #assistantContext { flex: none; align-self: flex-start; padding: .1em .55em; border-radius: 1em; background: rgb(0 0 0 / 6%); font-size: .9em; }
    #assistantNotice { flex: none; max-height: 30%; overflow-y: auto; padding: .45em .6em; border-left: 3px solid var(--header); border-radius: .25em; background: rgb(0 0 0 / 5%); font-size: .9em; }
    #assistantNotice p { margin: 0 0 .3em; }

    #assistantComposer { flex: none; display: flex; flex-wrap: wrap; align-items: flex-end; gap: .4em; padding: .3em .3em .3em .6em; border: 1px solid rgb(0 0 0 / 20%); border-radius: .6em; background: rgb(255 255 255 / 70%); }
    #assistantComposer:focus-within { border-color: var(--header); }
    #assistantQuestion { flex: 1; min-width: 0; height: 1.7em; max-height: 108px; padding: .2em 0; border: 0; outline: none; background: none; resize: none; font: inherit; line-height: 1.4; }
    #assistantAsk { flex: none; display: flex; align-items: center; justify-content: center; width: 1.9em; height: 1.9em; padding: 0; border: 0; border-radius: .45em; background: var(--header); color: #fff; }
    #assistantAsk::before { margin: 0; }
    #assistantAsk:hover { background: var(--header-active); }
    #assistantQuestion:placeholder-shown + #assistantAsk:not(.busy) { opacity: .45; }
    #assistantAttachments { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: .4em; padding-top: .3em; }
    #assistantAttachments:not([hidden]) ~ #assistantAsk:not(.busy) { opacity: 1; }
    #assistant .assistantAttachment { position: relative; }
    #assistant .assistantAttachment img { display: block; max-width: 6em; height: 3.2em; object-fit: cover; border-radius: .3em; }
    #assistant .assistantAttachment button { position: absolute; top: -.4em; right: -.4em; width: 1.4em; height: 1.4em; padding: 0; border: 0; border-radius: 50%; background: rgb(0 0 0 / 65%); color: #fff; font-size: .8em; line-height: 1; }

    #assistant .assistantFooter { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .2em .8em; padding-top: .4em; border-top: 1px solid rgb(0 0 0 / 10%); font-size: .9em; }
    #assistant .assistantFooter > span { display: flex; flex-wrap: wrap; align-items: center; gap: .2em .7em; }
    #assistant .assistantFooter a { color: inherit; }
    #assistantTier { padding: 0 .5em; border-radius: 1em; background: var(--header); color: #fff; }

    #assistant .assistantViewHeader { display: flex; justify-content: space-between; align-items: center; padding-bottom: .45em; border-bottom: 1px solid rgb(0 0 0 / 15%); }
    #assistant .assistantChatRow { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: .1em .6em; padding: .45em .3em; border-bottom: 1px solid rgb(0 0 0 / 8%); }
    #assistant .assistantChatRow:hover, #assistant .assistantChatRow.current { background: rgb(0 0 0 / 4%); }
    #assistant .assistantChatRow.current .assistantChatTitle { font-weight: bold; }
    #assistant .assistantChatTitle { overflow: hidden; padding: 0; border: 0; background: none; color: inherit; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
    #assistant .assistantChatRow :is(time, small) { font-size: .9em; opacity: .65; }
    #assistant .assistantChatRow small { grid-column: 1 / -1; }
    #assistant .assistantDelete { padding: 0 .2em; border: 0; background: none; opacity: .4; }
    #assistant .assistantDelete:is(:hover, :focus-visible) { opacity: 1; }
    #assistant .assistantEmpty { padding: 1em 0; opacity: .65; }

    #assistantKey h3 { margin: 0 0 .4em; font-size: 1.1em; }
    #assistantKey p { margin: 0 0 .5em; }
    #assistantKey .assistantFields { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: .45em .6em; margin: .8em 0 .4em; }
    #assistantKey .assistantFields :is(input, select) { width: 100%; box-sizing: border-box; }
    #assistantKey .assistantFields a { grid-column: 2; justify-self: start; color: inherit; font-size: .9em; }
    #assistantLocalHint { font-size: .9em; opacity: .8; }
    #assistantDiscoveryError { min-height: 1.2em; color: #a3262e; font-size: .9em; overflow-wrap: anywhere; }
    #assistant .assistantSheetActions { display: flex; justify-content: flex-end; gap: .5em; margin-top: .4em; }
  </style>`;

function renderDialog(): void {
  const providers = PROVIDERS.map(provider => `<option value="${provider.id}">${provider.label}</option>`).join("");

  const html = /* html */ `<div id="${dialogId}" class="dialog stable">
    ${STYLES}
    <div id="assistantTranscript" role="log" aria-live="polite" aria-label="${t("Assistant chat")}"></div>

    <div id="assistantChats" hidden>
      <div class="assistantViewHeader">
        <strong>${t("Chats")}</strong>
        <button type="button" class="assistantLink" data-action="new-chat">+ ${t("New chat")}</button>
      </div>
      <div id="assistantChatList"></div>
    </div>

    <form id="assistantKey" hidden>
      <h3>${t("Connect your AI key")}</h3>
      <p>${t("Unlimited questions, and I can read and edit this map. Your key stays in this browser and goes only to the provider. I run scripts in this page to read your map. Only use me on maps from sources you trust.")}</p>
      <div class="assistantFields">
        <label for="assistantProvider">${t("Provider")}</label>
        <select id="assistantProvider">${providers}</select>
        <label id="assistantModelLabel" for="assistantModel">${t("Model")}</label>
        <input id="assistantModel" list="assistantModels" autocomplete="off" spellcheck="false" />
        <label for="assistantApiKey" data-remote>${t("API key")}</label>
        <input id="assistantApiKey" type="password" autocomplete="off" data-remote />
        <a id="assistantKeyLink" target="_blank" rel="noopener noreferrer" data-remote>${t("Where to get one")}</a>
        <label for="assistantLocalUrl" data-local>${t("Server")}</label>
        <input id="assistantLocalUrl" autocomplete="off" spellcheck="false" data-local />
      </div>
      <datalist id="assistantModels"></datalist>
      <p id="assistantLocalHint" data-local>ⓘ ${t("Local models need no key. Point to the server and enter the model name. Set the server's context window to at least 8k tokens (Ollama's num_ctx).")}</p>
      <div id="assistantDiscoveryError" role="status"></div>
      <div class="assistantSheetActions">
        <button type="button" class="assistantButton" data-action="close-key">${t("Cancel")}</button>
        <button type="button" id="assistantDisconnect" class="assistantButton" data-action="disconnect">${t("Disconnect")}</button>
        <button type="submit" class="assistantButton assistantPrimary">${t("Connect")}</button>
      </div>
    </form>

    <div id="assistantContext" hidden></div>

    <div id="assistantNotice" role="status" hidden>
      <div id="assistantNoticeText"></div>
      <div id="assistantNoticeActions" class="assistantActions">
        <button type="button" id="assistantRetry" class="assistantButton" data-action="retry">${t("Retry")}</button>
        <button type="button" id="assistantNoticeSignIn" class="assistantButton" data-action="sign-in">${t("Sign in")}</button>
        <button type="button" id="assistantNoticeKey" class="assistantButton assistantPrimary" data-action="key"></button>
      </div>
      <div id="assistantLong">
        <p>${t("This chat is getting long — each question re-sends all of it.")}</p>
        <button type="button" class="assistantButton" data-action="new-chat">${t("Start a new chat")}</button>
      </div>
    </div>

    <div id="assistantComposer">
      <div id="assistantAttachments" hidden></div>
      <textarea id="assistantQuestion" rows="1" maxlength="${MAX_QUESTION_LENGTH}" aria-label="${t("Your question")}" placeholder="${t("Ask a question…")}"></textarea>
      <button id="assistantAsk" type="button"></button>
    </div>

    <div class="assistantFooter">
      <span>
        <a href="${DISCORD}" target="_blank" rel="noopener noreferrer">Discord</a>
        <a href="${PATREON}" target="_blank" rel="noopener noreferrer">Patreon</a>
        <a href="${POLICY}" target="_blank" rel="noopener noreferrer">${t("Policy")}</a>
      </span>
      <span id="assistantAccount">
        <span id="assistantTier"></span>
        <span id="assistantStatus"></span>
        <button type="button" id="assistantSignIn" class="assistantLink" data-action="sign-in">${t("Sign in")}</button>
        <button type="button" id="assistantSignOut" class="assistantLink" data-action="sign-out">${t("Sign out")}</button>
        <button type="button" id="assistantUseKey" class="assistantLink" data-action="key"></button>
      </span>
    </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  el(dialogId).addEventListener("click", handleClick);
  el("assistantTranscript").addEventListener("toggle", rememberReasoning, true);
  el("assistantAsk").addEventListener("click", () => (busy ? stop() : void send()));
  const input = el<HTMLTextAreaElement>("assistantQuestion");
  input.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!busy) void send();
  });
  input.addEventListener("input", () => fitInput(input));
  input.addEventListener("paste", event => {
    const files = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith("image/"));
    if (!files.length) return;
    event.preventDefault();
    void attach(files);
  });
  el("assistantKey").addEventListener("submit", event => {
    event.preventDefault();
    connect();
  });
  KeySheet.wire();
}

function handleClick(event: MouseEvent): void {
  const target = (event.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (!target || (target as HTMLButtonElement).disabled) return;
  const { action, id, index, rating } = target.dataset;
  if (action === "new-chat") newChat();
  else if (action === "key") openKeySheet();
  else if (action === "close-key") showView("chat");
  else if (action === "disconnect") disconnect();
  else if (action === "sign-in") signIn();
  else if (action === "sign-out") void leaveMember();
  else if (action === "retry") notice?.retry?.();
  else if (action === "open-chat" && id) openChat(id);
  else if (action === "delete-chat" && id) deleteChat(id);
  else if (action === "apply" || action === "undo" || action === "redo" || action === "discard")
    decide(action, Number(index));
  else if (action === "rate") void rateItem(Number(index), rating as "up" | "down");
  else if (action === "entity" && id) AssistantWidgets.openEntity(id);
  else if (action === "command" && id) AssistantWidgets.runCommand(id);
  else if (action === "mark") toggleMarks(Number(index));
  else if (action === "choose") void choose(Number(index), Number(target.dataset.choice));
  else if (action === "inset") revealInset(Number(index));
  else if (action === "detach") detach(Number(index));
}

async function initialize(): Promise<void> {
  try {
    await load();
  } catch {
    notice = { text: t("Chats could not be loaded."), retry: () => void initialize() };
    render();
    return;
  }
  const now = tier();
  openMap = AssistantMap.id();
  chat = current();
  if (!writable(chat) || chat?.tier !== now)
    chat = now ? create(now, AssistantMap.id(), AssistantMap.name()) : undefined;
  observedTier = now;
  initialized = true;
  notice = null;
  render();
  void refreshContextChip();
  if (isOfficial() && now !== "key") void refreshLimits();
}

/** A fresh chat for the tier and map open now; the previous one stays in the list */
function startChat(): void {
  const now = tier();
  chat = now ? create(now, AssistantMap.id(), AssistantMap.name()) : undefined;
  observedTier = now;
  clearNotice();
  AssistantWidgets.clearMarks();
  const input = el<HTMLTextAreaElement>("assistantQuestion");
  input.value = "";
  fitInput(input);
  showView("chat");
}

function newChat(): void {
  if (!busy && initialized) startChat();
}

function openChat(id: string): void {
  chat = select(id);
  clearNotice();
  AssistantWidgets.clearMarks();
  showView("chat");
}

function deleteChat(id: string): void {
  remove(id);
  if (chat?.id === id) {
    chat = undefined;
    AssistantWidgets.clearMarks();
  }
  renderChats();
}

function showView(next: View): void {
  if (view === "key" && next !== "key") KeySheet.cancelDiscovery();
  view = next;
  render();
}

function render(keepScroll = false): void {
  const readOnly = !writable(chat);
  el("assistantTranscript").hidden = view !== "chat";
  el("assistantChats").hidden = view !== "chats";
  el("assistantKey").hidden = view !== "key";
  el("assistantComposer").hidden = view !== "chat" || readOnly;
  renderContextChip();
  const openChats = findEl<HTMLButtonElement>("assistantOpenChats");
  if (openChats) openChats.disabled = busy || !initialized;
  const ask = el<HTMLButtonElement>("assistantAsk");
  ask.className = busy ? "busy icon-cancel" : "icon-right-big";
  ask.setAttribute("aria-label", busy ? "Stop" : "Send");
  ask.title = busy ? "Stop" : "Send (Enter)";
  if (view === "chat") renderTranscript(keepScroll);
  if (view === "chats") renderChats();
  renderNotice();
  renderFooter();
}

function renderTranscript(keepScroll = false): void {
  // a hidden log can't hold its scroll position, so open() renders it instead
  if (!showing) {
    unseen = true;
    return;
  }
  const log = el("assistantTranscript");
  const top = log.scrollTop;
  const items = chat?.items ?? [];
  const now = tier();
  const live = chat?.mapId === AssistantMap.id();
  const continues = writable(chat);
  const canAsk = !busy && continues;
  let html = items.length ? "" : welcomeHtml(now);
  items.forEach((item, index) => {
    if (item !== notice?.item) html += itemHtml(item, { index, live, canAsk });
  });
  if (initialized && !continues && (chat || now)) {
    html += /* html */ `<div class="assistantItem assistantNoticeItem">${t("Start a new chat to continue")}
      <div class="assistantActions"><button type="button" class="assistantButton" data-action="new-chat">${t("New chat")}</button></div>
    </div>`;
  }
  if (busy && thinking) html += reasoningHtml(thinking, thinkingOpen, "live");
  if (busy) html += `<div class="assistantTyping"><i></i><i></i><i></i>${escapeHtml(answerStatus)}…</div>`;
  log.innerHTML = html;
  log.scrollTop = keepScroll ? top : log.scrollHeight;
}

function reasoningHtml(text: string, open: boolean, ref: string): string {
  // the live thoughts are plain text, so a new piece is appended without redrawing what is being read
  const body = ref === "live" ? escapeHtml(text) : renderMarkdown(text);
  return /* html */ `<details class="assistantItem assistantReasoning" data-reasoning="${ref}"${open ? " open" : ""}>
    <summary>${t("Thought process")}</summary>
    <div>${body}</div>
  </details>`;
}

// The transcript is redrawn as the answer goes on, so a block keeps the state the user left it in
function rememberReasoning(event: Event): void {
  const details = event.target as HTMLElement;
  if (!(details instanceof HTMLDetailsElement) || !details.dataset.reasoning) return;
  if (details.dataset.reasoning === "live") {
    thinkingOpen = details.open;
    return;
  }
  const item = chat?.items[Number(details.dataset.reasoning)];
  if (!item) return;
  if (details.open) openReasoning.add(item);
  else openReasoning.delete(item);
}

/** Shows the live thoughts once a frame at most. Only their text changes: a redraw would drop a click on the
 * block's summary or a selection made while the model works */
function showThinking(text: string): void {
  thinking = text;
  if (thinkingFrame) return;
  thinkingFrame = requestAnimationFrame(() => {
    thinkingFrame = 0;
    if (!busy || view !== "chat") return;
    const log = el("assistantTranscript");
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    const body = log.querySelector<HTMLElement>('[data-reasoning="live"] > div');
    if (!body) return renderTranscript(!atEnd);
    const shown = body.textContent ?? "";
    if (thinking.startsWith(shown)) body.append(thinking.slice(shown.length));
    else body.textContent = thinking;
    if (atEnd) log.scrollTop = log.scrollHeight;
  });
}

function welcomeHtml(now: Tier | null): string {
  const note = noteLabel ? escapeHtml(noteLabel) : "";
  const paragraphs = !now
    ? [
        t(
          "The free Assistant runs only on the official site. Connect your own AI key or a local model to ask questions here."
        )
      ]
    : now === "key"
      ? [
          t("Hi! Ask about the Fantasy Map Generator or this map. I can read and propose changes to your map."),
          note ? t("I can work on the note “{{note}}”.", { note }) : ""
        ]
      : [
          t("Hi! Ask anything about the Fantasy Map Generator."),
          note
            ? t(
                "Connect your own AI key and I can write the note “{{note}}”, and read, answer questions about and edit this map, with no daily limit.",
                { note }
              )
            : t(
                "Connect your own AI key and I can read this map, answer questions about it and edit it, with no daily limit."
              )
        ];
  const connect =
    now === "key"
      ? ""
      : `<div class="assistantActions"><button type="button" class="assistantButton assistantPrimary" data-action="key">🔑 ${t("Connect your AI key")}</button></div>`;
  const text = paragraphs
    .filter(Boolean)
    .map(paragraph => `<p>${paragraph}</p>`)
    .join("");
  return `<div class="assistantItem assistantWelcome">${text}${connect}</div>`;
}

function itemHtml(item: TranscriptItem, context: WidgetContext): string {
  const { index, live } = context;
  if (item.kind === "question") {
    const images = item.images?.length
      ? `<div class="assistantQuestionImages">${item.images.map(src => `<img src="${escapeHtml(src)}" alt="${t("Attached image")}" />`).join("")}</div>`
      : "";
    return `<div class="assistantItem assistantQuestion">${images}${escapeHtml(item.text)}</div>`;
  }
  if (item.kind === "answer") {
    const feedback =
      item.ratingId == null
        ? ""
        : `<div class="assistantFeedback">${(["up", "down"] as const)
            .map(
              rating =>
                `<button type="button" data-action="rate" data-index="${index}" data-rating="${rating}" aria-pressed="${item.rating === rating}" aria-label="${rating === "up" ? "Good answer" : "Bad answer"}">${rating === "up" ? "👍" : "👎"}</button>`
            )
            .join("")}</div>`;
    return `<div class="assistantItem assistantAnswer">${AssistantWidgets.answer(item.text, live)}${feedback}</div>`;
  }
  if (item.kind === "step") {
    const { result } = item;
    const summary = !result ? t("Reading the map") : result.ok ? t("Read the map") : t("Map read failed");
    const output = result ? (result.ok ? [result.value, ...result.logs].join("\n") : result.error?.message) : "";
    return /* html */ `<details class="assistantItem assistantStep${result && !result.ok ? " failed" : ""}">
      <summary>${summary}${result ? ` · ${result.ms} ms` : ""}</summary>
      <pre>${escapeHtml(item.code)}</pre>${output ? `<pre>${escapeHtml(output)}</pre>` : ""}
    </details>`;
  }
  if (item.kind === "reasoning") return reasoningHtml(item.text, openReasoning.has(item), String(index));
  if (item.kind === "proposal") return ProposalCard.html(item.proposal, index, AssistantMap.id());
  if (item.kind === "divider") return `<div class="assistantDivider">${t("New memory")}</div>`;
  if (item.kind === "widget") return AssistantWidgets.html(item.widget, context);
  return `<div class="assistantItem assistantNoticeItem">${renderMarkdown(item.text)}</div>`;
}

function renderChats(): void {
  const entries = list();
  el("assistantChatList").innerHTML = entries.length
    ? entries.map(chatRowHtml).join("")
    : `<div class="assistantEmpty">${t("No chats yet.")}</div>`;
}

function chatRowHtml(entry: Chat): string {
  const used = tokens(entry);
  const meta = [
    escapeHtml(entry.mapName) + (entry.mapId === AssistantMap.id() ? "" : " (other map)"),
    entry.tier === "key" ? "🔑" : "",
    used ? `${si(used)} tokens` : ""
  ]
    .filter(Boolean)
    .join(" · ");
  const title = escapeHtml(entry.title);
  const updated = new Date(entry.updated);
  return /* html */ `<div class="assistantChatRow${entry === chat ? " current" : ""}">
    <button type="button" class="assistantChatTitle" data-action="open-chat" data-id="${entry.id}" title="${title}">${title}</button>
    <time datetime="${updated.toISOString()}" title="${updated.toLocaleString()}">${timeAgo(entry.updated)}</time>
    <button type="button" class="assistantDelete icon-trash" data-action="delete-chat" data-id="${entry.id}" aria-label="${t("Delete chat {{- title}}", { title })}"></button>
    <small>${meta}</small>
  </div>`;
}

function renderFooter(): void {
  const now = tier();
  const connection = Connection.get();
  el("assistantTier").hidden = now !== "guest" && now !== "member";
  el("assistantTier").textContent = now === "member" ? "Member" : "Guest";
  el("assistantStatus").textContent =
    now === "key"
      ? `${connection.provider === "local" ? "Local" : "🔑"} ${connection.model} · ${si(tokens(chat))} tokens`
      : now && limits
        ? limitsLabel(limits)
        : "";
  el("assistantSignIn").hidden = now !== "guest";
  el("assistantSignOut").hidden = now !== "member";
  el("assistantUseKey").textContent = now === "key" ? "Key" : "Use key";
  for (const button of el("assistantAccount").querySelectorAll("button")) button.disabled = busy || !initialized;
}

function renderNotice(): void {
  const long = Boolean(chat && isLong(chat));
  const live = Boolean(notice?.item);
  const now = tier();
  el("assistantNotice").hidden = view !== "chat" || (!notice && !long);
  el("assistantNoticeText").hidden = !notice;
  el("assistantNoticeText").innerHTML = notice ? renderMarkdown(notice.text) : "";
  el("assistantRetry").hidden = !notice?.retry;
  el("assistantNoticeSignIn").hidden = !live || now !== "guest";
  el("assistantNoticeKey").hidden = !live;
  el("assistantNoticeKey").textContent = now === "key" ? "Key" : `🔑 ${t("Connect your AI key")}`;
  el("assistantNoticeActions").hidden = !notice?.retry && !live;
  el("assistantLong").hidden = !long;
  for (const button of el("assistantNotice").querySelectorAll("button")) button.disabled = busy;
}

// The live notice sits above the composer; once the next answer arrives it moves into the transcript
function showNotice(next: Notice): void {
  notice = next;
  renderNotice();
}

function clearNotice(): void {
  notice = null;
}

function fitInput(input: HTMLTextAreaElement): void {
  input.style.height = "";
  if (input.value) input.style.height = `${input.scrollHeight}px`;
}

async function refreshContextChip(): Promise<void> {
  const note = await Controllers.NotesEditor.current();
  noteLabel = note ? note.name || note.id : null;
  renderContextChip();
  if (view === "chat" && !chat?.items.length) renderTranscript();
}

function renderContextChip(): void {
  el("assistantContext").textContent = noteLabel ? `Note: ${noteLabel}` : "";
  el("assistantContext").hidden = view !== "chat" || !noteLabel;
}

async function refreshLimits(): Promise<void> {
  if (!isOfficial() || tier() === "key") return;
  try {
    limits = await getLimits();
  } catch (error) {
    // An expired sign-in clears its token, so the second attempt asks as a Guest
    const expired = error instanceof AzgaarServerError && error.code === "unauthorized";
    limits = expired ? await getLimits().catch(() => null) : null;
  }
  if (initialized && observedTier !== tier()) newChat();
  renderFooter();
}

async function leaveMember(): Promise<void> {
  await signOut();
  newChat();
  void refreshLimits();
}

function decide(action: "apply" | "undo" | "redo" | "discard", index: number): void {
  const owner = chat;
  const item = owner?.items[index];
  if (!owner || item?.kind !== "proposal") return;
  try {
    if (action === "discard") Proposals.discard(item.proposal);
    else if (!Proposals.run(action, item.proposal, AssistantMap.id()))
      showNotice({
        text:
          action === "undo"
            ? t("The map changed since; Undo is unavailable.")
            : t("The map changed since; Apply is unavailable.")
      });
    touch(owner);
  } catch (error) {
    showNotice({ text: errorText(error) });
  }
  if (chat === owner && view === "chat") {
    renderTranscript();
    void refreshContextChip();
  }
}

function toggleMarks(index: number): void {
  const item = chat?.items[index];
  if (item?.kind !== "widget" || item.widget.type !== "entities") return;
  AssistantWidgets.toggleMarks(item.widget);
  renderTranscript(true);
}

function revealInset(index: number): void {
  const item = chat?.items[index];
  if (item?.kind === "widget" && item.widget.type === "inset") AssistantWidgets.revealInset(item.widget);
}

/** A choice with operations becomes a proposal card; one without is sent as the user's next question */
async function choose(index: number, number: number): Promise<void> {
  const owner = chat;
  const item = owner?.items[index];
  if (!owner || item?.kind !== "widget" || item.widget.type !== "choices" || item.widget.picked !== undefined) return;
  const { widget } = item;
  const choice = widget.choices[number];
  if (!choice) return;
  if (!choice.operations) {
    if (busy || !writable(owner)) return;
    widget.picked = number;
    el<HTMLTextAreaElement>("assistantQuestion").value = choice.label;
    void send();
    return;
  }
  await Proposals.prepare(choice.operations);
  if (widget.picked !== undefined) return; // picked while the presets loaded
  const count = owner.items.filter(entry => entry.kind === "proposal").length;
  const proposal = Proposals.propose(choice.label, choice.operations, count + 1, AssistantMap.id());
  if (typeof proposal === "string") {
    showNotice({ text: proposal });
    return;
  }
  widget.picked = number;
  append(owner, { kind: "proposal", proposal });
  renderTranscript();
}

/** Select a rating at once; roll it back if the Azgaar server refuses it */
async function rateItem(index: number, rating: "up" | "down"): Promise<void> {
  const owner = chat;
  const item = owner?.items[index];
  if (!owner || item?.kind !== "answer" || item.ratingId == null || item.rating === rating) return;
  const show = (value?: "up" | "down") => {
    item.rating = value;
    touch(owner);
    if (chat === owner && view === "chat") renderTranscript();
  };
  const previous = item.rating;
  show(rating);
  try {
    await sendFeedback(item.ratingId, rating);
  } catch (error) {
    show(previous);
    if (error instanceof AzgaarServerError && error.code === "unauthorized") void refreshLimits();
  }
}

function openKeySheet(): void {
  if (busy) return;
  showView("key");
  KeySheet.fill();
}

function connect(): void {
  const wasConnected = Connection.isConnected();
  if (!KeySheet.save()) return;
  if (wasConnected) showView("chat");
  else newChat();
}

function disconnect(): void {
  Connection.clear();
  newChat();
  void refreshLimits();
}

async function send(): Promise<void> {
  if (busy || !writable(chat)) return;
  const input = el<HTMLTextAreaElement>("assistantQuestion");
  const images = attached;
  const question = normalizeQuestion(input.value) ?? (images.length && !input.value.trim() ? "" : null);
  if (question === null) return;
  if (images.length && chat.tier !== "key") return showNotice({ text: IMAGES_NEED_KEY });
  input.value = "";
  fitInput(input);
  attached = [];
  renderAttachments();
  clearNotice();
  busy = true;
  answerStatus = "Thinking";
  thinking = "";
  thinkingOpen = true;
  const request = new AbortController();
  abort = request;
  const active = chat;
  const from = active.items.length;
  const visible = () => chat === active;
  const onItem = (item: TranscriptItem) => {
    if (item.kind === "reasoning") thinking = ""; // it stays in the transcript, folded
    append(active, item);
    if (!visible()) return;
    if (item.kind === "notice") showNotice({ text: item.text, item });
    if (item.kind === "answer" && notice) {
      clearNotice();
      renderNotice();
    }
    if (view === "chat") renderTranscript();
  };
  const onStatus = (status: string) => {
    answerStatus = status;
    if (visible() && view === "chat") renderTranscript();
  };
  render();
  try {
    if (active.tier === "key")
      await askProvider(active, question, onItem, request.signal, {
        tools: AssistantMap.tools(active),
        context: () => AssistantMap.context(active),
        onStatus,
        onReasoning: thoughts => visible() && showThinking(thoughts),
        images
      });
    else await askServer(active, question, onItem, request.signal);
  } catch (error) {
    if (!request.signal.aborted) {
      const item: TranscriptItem = { kind: "notice", text: errorText(error) };
      append(active, item);
      if (chat === active) showNotice({ text: item.text, item, retry: () => resend(active, question, images, from) });
    }
  } finally {
    busy = false;
    abort = null;
    thinking = "";
    touch(active);
    render();
    if (showing) el("assistantQuestion").focus();
    void refreshLimits();
  }
}

/** Ask a question from elsewhere in the app, keeping the user's draft; while answering it waits in an empty input */
async function ask(question: string): Promise<void> {
  open();
  await ready;
  if (!writable(chat)) startChat();
  else if (view !== "chat") showView("chat");
  const input = el<HTMLTextAreaElement>("assistantQuestion");
  const draft = input.value;
  if (busy) {
    if (!draft.trim()) input.value = question;
    fitInput(input);
  } else {
    input.value = question;
    const sending = send(); // takes the question from the input at once
    input.value = draft;
    fitInput(input);
    await sending;
  }
}

/** Ask the failed question again; a failure before any step leaves nothing of it behind */
function resend(owner: Chat, question: string, images: string[], from: number): void {
  if (busy || chat !== owner) return;
  const tail = owner.items.slice(from);
  if (tail.every(item => item.kind === "question" || item.kind === "notice")) owner.items.splice(from);
  else if (tail.at(-1)?.kind === "notice") owner.items.pop();
  el<HTMLTextAreaElement>("assistantQuestion").value = question;
  attached = images;
  void send();
}

const IMAGES_NEED_KEY = t("Images need your own AI key with a vision model: the free Assistant reads text only.");

async function attach(files: File[]): Promise<void> {
  if (tier() !== "key") return showNotice({ text: IMAGES_NEED_KEY });
  const full = () => showNotice({ text: t("Image limit per question: {{max}}", { max: MAX_IMAGES }) });
  if (files.length > MAX_IMAGES - attached.length) full();
  for (const file of files.slice(0, Math.max(MAX_IMAGES - attached.length, 0))) {
    try {
      const image = await AssistantImages.read(file);
      // checked again after reading: another paste may have filled the room meanwhile
      if (attached.length < MAX_IMAGES) attached.push(image);
      else full();
    } catch (error) {
      showNotice({ text: errorText(error) });
    }
  }
  renderAttachments();
}

function detach(index: number): void {
  attached.splice(index, 1);
  renderAttachments();
  el("assistantQuestion").focus();
}

function renderAttachments(): void {
  const list = el("assistantAttachments");
  list.hidden = !attached.length;
  list.innerHTML = attached
    .map(
      (src, index) =>
        `<span class="assistantAttachment"><img src="${escapeHtml(src)}" alt="${t("Attached image {{number}}", { number: index + 1 })}" /><button type="button" data-action="detach" data-index="${index}" aria-label="${t("Remove image {{number}}", { number: index + 1 })}">✕</button></span>`
    )
    .join("");
}

function stop(): void {
  abort?.abort();
}

function timeAgo(time: number): string {
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : days < 30 ? `${days} days ago` : new Date(time).toLocaleDateString();
}

window.addEventListener("map:generated", () => {
  if (!initialized || openMap === AssistantMap.id()) return;
  openMap = AssistantMap.id();
  stop();
  startChat();
  void refreshContextChip();
});

window.addEventListener("notes:context-changed", () => {
  if (isBuilt()) void refreshContextChip();
});

const limitsLabel = (value: Limits): string =>
  value.remaining
    ? `${value.remaining} question${value.remaining === 1 ? "" : "s"} left today`
    : t("No questions left today");

function normalizeQuestion(raw: string): string | null {
  const question = raw.trim();
  return question && question.length <= MAX_QUESTION_LENGTH ? question : null;
}

export const Assistant = { open, toggle, ask };
