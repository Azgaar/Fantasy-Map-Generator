// Translates the Assistant's Anthropic-shaped chat into the OpenAI chat/completions format
// spoken by OpenAI, Gemini, Mistral, Qwen (DashScope compatible mode) and DeepSeek, and back.

import { errorText } from "@/utils/string-utils";
import type { SystemBlock } from "./context";
import {
  bearerHeaders,
  type Completion,
  type CompletionRequest,
  type ImageBlock,
  INVALID_ARGUMENTS,
  type Message,
  readError,
  type TextBlock,
  type ToolDefinition,
  type ToolInput,
  type ToolUseBlock
} from "./providers";

type ChatMessage = Record<string, unknown>;

export function toChatMessages(system: SystemBlock[], messages: Message[], gemini = false): ChatMessage[] {
  const chat: ChatMessage[] = [{ role: "system", content: system.map(block => block.text).join("\n\n") }];

  for (const message of messages) {
    if (message.role === "assistant") {
      const text = message.content
        .filter(block => block.type === "text")
        .map(block => block.text)
        .join("\n\n");
      const toolCalls = message.content
        .filter(block => block.type === "tool_use")
        .map(block => ({
          id: block.id,
          type: "function",
          function: { name: block.name, arguments: JSON.stringify(block.input) },
          ...(gemini && block.thoughtSignature
            ? { extra_content: { google: { thought_signature: block.thoughtSignature } } }
            : {})
        }));

      if (!text && !toolCalls.length) continue; // an empty turn is invalid: content may be null only beside tool calls
      const entry: ChatMessage = { role: "assistant", content: text || null };
      if (toolCalls.length) entry.tool_calls = toolCalls;
      chat.push(entry);
      continue;
    }

    // A tool message holds text only, so images a tool returned follow its results as one user message
    const images: ChatMessage[] = [];
    for (const block of message.content) {
      if (block.type === "text") chat.push({ role: "user", content: block.text });
      else if (block.type === "image") chat.push({ role: "user", content: [imageUrl(block)] });
      else if (block.type === "tool_result") {
        const parts =
          typeof block.content === "string" ? [{ type: "text" as const, text: block.content }] : block.content;
        const text = parts.flatMap(part => (part.type === "text" ? [part.text] : [])).join("\n");
        chat.push({ role: "tool", tool_call_id: block.tool_use_id, content: text || "The image follows." });
        for (const part of parts) if (part.type === "image") images.push(imageUrl(part));
      }
    }
    if (images.length)
      chat.push({ role: "user", content: [{ type: "text", text: "Images from the tools above:" }, ...images] });
  }

  return chat;
}

const imageUrl = ({ source }: ImageBlock): ChatMessage => ({
  type: "image_url",
  image_url: { url: `data:${source.media_type};base64,${source.data}` }
});

export function toChatTools(tools: ToolDefinition[]): ChatMessage[] {
  return tools.map(tool => ({
    type: "function",
    function: { name: tool.name, description: tool.description, parameters: tool.input_schema }
  }));
}

export function fromChatResponse(json: {
  choices?: {
    message?: {
      content?: string | null;
      reasoning?: string | null; // Ollama, OpenRouter
      reasoning_content?: string | null; // DeepSeek, vLLM, llama.cpp
      tool_calls?: {
        id: string;
        function: { name: string; arguments: string };
        extra_content?: { google?: { thought_signature?: string } };
      }[];
    };
    finish_reason?: string | null;
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
    prompt_cache_hit_tokens?: number;
  };
}): Completion {
  const message = json.choices?.[0]?.message ?? {};
  const content: (TextBlock | ToolUseBlock)[] = [];
  const { text, reasoning } = splitReasoning(message.content ?? "", message.reasoning ?? message.reasoning_content);

  if (text) content.push({ type: "text", text });
  for (const call of message.tool_calls ?? []) {
    content.push({
      type: "tool_use",
      id: call.id,
      name: call.function.name,
      input: parseArguments(call.function.arguments),
      ...(call.extra_content?.google?.thought_signature
        ? { thoughtSignature: call.extra_content.google.thought_signature }
        : {})
    });
  }

  const cached = json.usage?.prompt_tokens_details?.cached_tokens ?? json.usage?.prompt_cache_hit_tokens ?? 0;

  return {
    content,
    truncated: json.choices?.[0]?.finish_reason === "length",
    usage: { input: (json.usage?.prompt_tokens ?? 0) - cached, output: json.usage?.completion_tokens ?? 0, cached },
    ...(reasoning ? { reasoning } : {})
  };
}

const THINK_BLOCK = /<think>([\s\S]*?)(?:<\/think>|$)/g;

/** Separates a reasoning model's thoughts from its reply: servers send them in a field of their own or inline
 * in <think> tags, which would otherwise end up in the answer and in what the answer is used for */
export function splitReasoning(content: string, field?: string | null): { text: string; reasoning: string } {
  const thoughts = field?.trim() ? [field.trim()] : [];
  const text = content.replace(THINK_BLOCK, (_block, thought: string) => {
    if (thought.trim()) thoughts.push(thought.trim());
    return "";
  });
  return { text: text.trim(), reasoning: thoughts.join("\n\n") };
}

function parseArguments(raw: string): ToolInput {
  try {
    const input: unknown = JSON.parse(raw || "{}");
    if (typeof input !== "object" || input === null || Array.isArray(input))
      return { [INVALID_ARGUMENTS]: "The arguments must be a JSON object. Send the call again with named parameters" };
    return input as ToolInput;
  } catch (error) {
    return {
      [INVALID_ARGUMENTS]: `The arguments are not valid JSON (${errorText(error)}); a long call may have hit the output limit. Send it again, shorter if it was long`
    };
  }
}

// Reasoning counts against the limit, leaving less room for tool calls
const outputLimit = (baseUrl: string) =>
  /deepseek\.com|generativelanguage\.googleapis\.com/.test(baseUrl) ? 8192 : 4096;

export async function completeOpenAI(
  baseUrl: string,
  { provider, key, model, system, messages, tools, signal, onReasoning }: CompletionRequest
): Promise<Completion> {
  const openAI = baseUrl === "https://api.openai.com/v1";
  // A local model can think for minutes: its thoughts are streamed so they show while it works
  const stream = provider === "local" && Boolean(onReasoning);
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", ...bearerHeaders(key) },
    body: JSON.stringify({
      model,
      messages: toChatMessages(system, messages, provider === "gemini"),
      tools: toChatTools(tools),
      ...(openAI ? { max_completion_tokens: 4096 } : { max_tokens: outputLimit(baseUrl) }),
      ...(openAI && /^gpt-6-(sol|luna)$/.test(model) ? { reasoning_effort: "none" } : {}),
      ...(stream ? { stream: true, stream_options: { include_usage: true } } : {})
    })
  });

  if (!response.ok) throw new Error(await readError(response));
  const isStream = stream && response.headers.get("Content-Type")?.includes("text/event-stream");
  return fromChatResponse(isStream ? await readChatStream(response, onReasoning!) : await response.json());
}

type ChatResponse = Parameters<typeof fromChatResponse>[0];

/** Assembles a streamed chat completion into the response it streams, reporting the thoughts as they grow */
export async function readChatStream(
  response: Response,
  onReasoning: (thoughts: string) => void
): Promise<ChatResponse> {
  let content = "";
  let reasoning = "";
  let finish: string | null = null;
  let usage: ChatResponse["usage"];
  const calls: { id: string; name: string; arguments: string }[] = [];

  const read = (data: string) => {
    if (!data || data === "[DONE]") return;
    const chunk = JSON.parse(data);
    if (chunk.usage) usage = chunk.usage;
    const choice = chunk.choices?.[0];
    if (!choice) return;
    const delta = choice.delta ?? {};
    const thought = delta.reasoning ?? delta.reasoning_content ?? "";
    content += delta.content ?? "";
    reasoning += thought;
    for (const call of delta.tool_calls ?? []) {
      const at = call.index ?? calls.length;
      calls[at] ??= { id: "", name: "", arguments: "" };
      const entry = calls[at];
      entry.id ||= call.id ?? "";
      entry.name ||= call.function?.name ?? "";
      entry.arguments += call.function?.arguments ?? "";
    }
    if (choice.finish_reason) finish = choice.finish_reason;
    if (thought || delta.content?.includes("<think>") || content.startsWith("<think>")) {
      const thoughts = splitReasoning(content, reasoning).reasoning;
      if (thoughts) onReasoning(thoughts);
    }
  };

  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (buffer + value).split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) if (line.startsWith("data:")) read(line.slice(5).trim());
  }
  if (buffer.startsWith("data:")) read(buffer.slice(5).trim());

  const toolCalls = calls
    .filter(Boolean)
    .map(({ id, name, arguments: args }) => ({ id, function: { name, arguments: args } }));
  return {
    choices: [
      { message: { content, reasoning, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) }, finish_reason: finish }
    ],
    usage
  };
}
