import type { IDataObject, IExecuteFunctions, INodeProperties } from "n8n-workflow";
import { additionalOptions, choices, fields, getOptions, numberField, promptField } from "../../fields";
import { getMedia, mediaField, type Media } from "../../media";
import { catalog, modelFields, otherModels, resolveModel } from "../../models";
import { invalid, request } from "../../transport";

const legacySystem = "You are a helpful assistant. Be very brief and concise.";
const alwaysThinking = catalog.text.filter((m) => "alwaysThinking" in m).map((m) => m.value);
const visionModels = [...catalog.text.filter((m) => "vision" in m).map((m) => m.value), ...otherModels];
const structuredModels = [
  ...catalog.text.filter((m) => "structured" in m).map((m) => m.value),
  ...otherModels,
];

export const description: INodeProperties[] = [
  ...modelFields("text", { except: ["createResponse", "translate"] }),
  ...modelFields("text", { only: "createResponse", includeLegacy: false }),
  ...fields(
    "text",
    ["answerQuestion"],
    [
      {
        displayName:
          "Seed 1.6 Flash has been retired. Select Seed 2.0 Mini (LTS) or another active model before running this workflow. Automatic migration may be unavailable.",
        name: "retiredTextNotice",
        type: "notice",
        default: "",
        displayOptions: {
          show: { "@version": [1] },
          hide: { model: [{ _cnd: { not: "seed-1-6-flash-250615" } }] },
        },
      },
      {
        displayName:
          "Seed 1.5 Pro uses a legacy ID. If ModelArk cannot find it, choose an active version from your account.",
        name: "legacyTextNotice",
        type: "notice",
        default: "",
        displayOptions: {
          show: { "@version": [1] },
          hide: { model: [{ _cnd: { not: "seed-1-5-pro" } }] },
        },
      },
    ],
  ),
  ...fields(
    "text",
    ["answerQuestion", "createResponse"],
    [
      promptField(),
      {
        ...mediaField(
          "Attachments",
          ["image", "video", "audio", "file"],
          "Public URL, data URI, binary:fieldName or file://ID for an uploaded file. Documents must be PDFs.",
        ),
        displayOptions: { show: { model: visionModels } },
        description: "Add images, video or PDF files. Seed 2.0 Lite and Mini also accept audio.",
      },
      {
        displayName: "Output Format",
        name: "textFormat",
        type: "options",
        default: "text",
        displayOptions: { show: { model: structuredModels } },
        options: [
          { name: "Text", value: "text" },
          { name: "JSON Object", value: "json_object" },
          { name: "JSON Schema", value: "json_schema" },
        ],
      },
      {
        displayName: "JSON Schema",
        name: "jsonSchema",
        type: "json",
        default:
          '{"type":"object","properties":{"answer":{"type":"string"}},"required":["answer"],"additionalProperties":false}',
        displayOptions: { show: { textFormat: ["json_schema"] } },
        required: true,
        description: "Schema for the model's answer, without the outer response format object",
      },
      additionalOptions([
        {
          displayName: "System Message",
          name: "systemMessage",
          type: "string",
          typeOptions: { rows: 3 },
          default: "",
        },
        {
          ...numberField("Temperature", "temperature", 0.7, 0, 2),
          typeOptions: { minValue: 0, maxValue: 2, numberStepSize: 0.1 },
        },
        numberField("Max Tokens", "maxTokens", 4096, 1),
        {
          ...choices("Thinking", "thinking", ["enabled", "disabled"], "enabled"),
          displayOptions: { hide: { "/model": alwaysThinking } },
        },
        choices(
          "Reasoning Effort",
          "reasoningEffort",
          ["none", "minimal", "low", "medium", "high", "xhigh", "max"],
          "medium",
        ),
        {
          displayName: "Functions",
          name: "functions",
          type: "json",
          default: "[]",
          description:
            "JSON array of function definitions with name, description and parameters. The model returns calls for your workflow to handle.",
        },
        {
          displayName: "History",
          name: "history",
          type: "json",
          default: "[]",
          description:
            "Previous Chat messages or Responses input items, including any tool results, in API format",
        },
        {
          displayName: "Max Completion Tokens",
          name: "maxCompletionTokens",
          type: "number",
          default: 4096,
          typeOptions: { minValue: 1 },
          displayOptions: { show: { "/operation": ["answerQuestion"] } },
          description: "Combined reasoning and answer token limit. Use instead of Max Tokens.",
        },
      ]),
    ],
  ),
  ...fields(
    "text",
    ["createResponse"],
    [
      {
        displayName: "Previous Response ID",
        name: "previousResponseId",
        type: "string",
        default: "",
        description: "Continue from a response previously saved with Store Response enabled",
      },
      {
        displayName: "Store Response",
        name: "storeResponse",
        type: "boolean",
        default: false,
        description: "Whether to store this response with ModelArk so a later turn can reference it",
      },
    ],
  ),
];

function attachment({ kind, source }: Media, responses: boolean): IDataObject {
  const file = source.startsWith("file://")
    ? { file_id: source.slice(7) }
    : kind === "file" && source.startsWith("data:application/pdf;base64,")
      ? { file_data: source, filename: "document.pdf" }
      : undefined;
  if (responses) return { type: `input_${kind}`, ...(file ?? { [`${kind}_url`]: source }) };
  if (kind === "file") return { type: "file", file: file ?? { file_url: source } };
  if (kind === "audio") {
    const match = /^data:audio\/([^;]+);base64,(.+)$/s.exec(source);
    const format = match?.[1];
    const input = match
      ? { data: match[2], format: format === "mpeg" ? "mp3" : format === "mp4" ? "m4a" : format }
      : { url: source };
    return { type: "input_audio", input_audio: file ?? input };
  }
  const type = `${kind}_url`;
  return { type, [type]: file ?? { url: source } };
}

function jsonValue(ctx: IExecuteFunctions, index: number, name: string, value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    invalid(ctx, index, `Enter valid JSON for ${name}.`);
  }
}

function objectList(ctx: IExecuteFunctions, index: number, name: string, value: unknown): IDataObject[] {
  const list = jsonValue(ctx, index, name, value ?? []);
  if (
    !Array.isArray(list) ||
    list.some((item) => !item || typeof item !== "object" || Array.isArray(item))
  ) {
    invalid(ctx, index, `${name} must be a JSON array of objects.`);
  }
  return list;
}

interface TextResponse {
  id?: string;
  model?: string;
  status?: string;
  usage?: IDataObject;
  text?: string;
  message?: string;
  choices?: Array<{
    message?: { content?: string; tool_calls?: IDataObject[] };
    finish_reason?: string;
  }>;
  output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }>;
  output_text?: string;
  error?: { message?: string };
}

interface TextInput {
  messages: IDataObject[];
  functions: IDataObject[];
  system: string;
  options: IDataObject;
  format: string;
  definition?: IDataObject;
}

function chatBody(
  { messages, functions, system, options, format, definition }: TextInput,
  legacy: boolean,
): IDataObject {
  const body: IDataObject = {
    messages: system ? [{ role: "system", content: system }, ...messages] : messages,
  };
  if (functions.length) body.tools = functions.map((fn) => ({ type: "function", function: fn }));
  if (options.maxCompletionTokens !== undefined)
    body.max_completion_tokens = options.maxCompletionTokens;
  else if (options.maxTokens !== undefined || legacy) body.max_tokens = options.maxTokens ?? 1024;
  if (options.reasoningEffort) body.reasoning_effort = options.reasoningEffort;
  if (format !== "text")
    body.response_format = { type: format, ...(definition && { json_schema: definition }) };
  return body;
}

function responsesBody(
  ctx: IExecuteFunctions,
  index: number,
  { messages, functions, system, options, format, definition }: TextInput,
): IDataObject {
  const body: IDataObject = {
    input: messages,
    store: ctx.getNodeParameter("storeResponse", index, false),
  };
  const previous = (ctx.getNodeParameter("previousResponseId", index, "") as string).trim();
  if (previous) body.previous_response_id = previous;
  if (system) body.instructions = system;
  if (functions.length) body.tools = functions.map((fn) => ({ ...fn, type: "function" }));
  if (options.maxTokens !== undefined) body.max_output_tokens = options.maxTokens;
  if (options.reasoningEffort) body.reasoning = { effort: options.reasoningEffort };
  if (format !== "text") body.text = { format: { type: format, ...definition } };
  return body;
}

function readReply(response: TextResponse, responses: boolean) {
  if (!responses) {
    const choice = response.choices?.[0];
    return {
      answer: choice?.message?.content ?? response.text ?? response.message,
      toolCalls: choice?.message?.tool_calls ?? [],
      finishReason: choice?.finish_reason,
    };
  }
  const output = response.output ?? [];
  return {
    answer:
      response.output_text ??
      output
        .filter((item) => item.type === "message")
        .flatMap((item) => item.content ?? [])
        .filter((part) => part.type === "output_text")
        .map((part) => part.text)
        .join(""),
    toolCalls: output.filter((item) => item.type === "function_call"),
    finishReason: response.status,
  };
}

export async function execute(
  this: IExecuteFunctions,
  index: number,
  responses = false,
): Promise<IDataObject> {
  const model = resolveModel(this, index);
  const options = getOptions(this, index);
  const prompt = this.getNodeParameter("prompt", index, "") as string;
  if (!prompt.trim()) invalid(this, index, "Enter a prompt.");
  const legacy = this.getNode().typeVersion === 1 && !responses;
  const format = this.getNodeParameter("textFormat", index, "text") as string;
  const media = await getMedia(this, index, ["image", "video", "audio", "file"]);
  const known = catalog.text.find((m) => m.value === model);
  if (known && "alwaysThinking" in known && options.thinking === "disabled") {
    invalid(this, index, `${known.name} requires thinking to stay enabled.`);
  }
  if (known && media.length && !("vision" in known))
    invalid(this, index, "Choose a model with visual understanding for attachments.");
  if (known && media.some((item) => item.kind === "audio") && !("audio" in known))
    invalid(this, index, "Audio input requires Seed 2.0 Lite or Mini.");
  if (known && format !== "text" && !("structured" in known))
    invalid(this, index, "This model does not support structured output.");

  const history = objectList(this, index, "History", options.history);
  const functions = objectList(this, index, "Functions", options.functions);
  const userText =
    format === "json_object" && !/json/i.test(prompt) ? `${prompt}\nReturn a JSON object.` : prompt;
  const content = media.length
    ? [
        ...media.map((item) => attachment(item, responses)),
        { type: responses ? "input_text" : "text", text: userText },
      ]
    : userText;
  if (functions.some((fn) => typeof fn.name !== "string" || !fn.name.trim())) {
    invalid(this, index, "Each function needs a name.");
  }
  if (options.maxCompletionTokens !== undefined && (options.maxTokens !== undefined || responses)) {
    invalid(this, index, "Max Completion Tokens is a Chat-only alternative to Max Tokens.");
  }
  const input: TextInput = {
    messages: [...history, { role: "user", content }],
    functions,
    options,
    format,
    system: (options.systemMessage as string) || (legacy ? legacySystem : ""),
  };
  if (format === "json_schema") {
    const schema = jsonValue(this, index, "JSON Schema", this.getNodeParameter("jsonSchema", index, ""));
    if (!schema || typeof schema !== "object" || Array.isArray(schema))
      invalid(this, index, "JSON Schema must be an object.");
    input.definition = { name: "answer", schema, strict: true };
  }
  const body = responses ? responsesBody(this, index, input) : chatBody(input, legacy);
  body.model = model;
  if (options.temperature !== undefined || legacy) body.temperature = options.temperature ?? 0.7;
  if (options.thinking) body.thinking = { type: options.thinking };

  return executeTextRequest(this, index, prompt, model, body, responses, format);
}

export async function executeTextRequest(
  ctx: IExecuteFunctions,
  index: number,
  prompt: string,
  model: string,
  body: IDataObject,
  responses: boolean,
  format = "text",
): Promise<IDataObject> {
  const response = await request<TextResponse>(
    ctx,
    index,
    responses ? "/responses" : "/chat/completions",
    body,
  );
  if (response.error) invalid(ctx, index, response.error.message || "ModelArk response failed.");
  const { answer, toolCalls, finishReason } = readReply(response, responses);
  if (!answer && !toolCalls.length)
    invalid(
      ctx,
      index,
      `ModelArk returned no answer or function calls (${finishReason || "empty response"}).`,
    );
  return {
    success: true,
    prompt,
    answer: answer || null,
    toolCalls,
    ...(format !== "text" && answer
      ? { structuredOutput: jsonValue(ctx, index, "model output", answer) as IDataObject }
      : {}),
    responseId: response.id,
    finishReason,
    model: response.model || model,
    usage: response.usage ?? null,
    rawResponse: response,
  };
}
