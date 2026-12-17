import type { IExecuteFunctions, INodeProperties } from "n8n-workflow";
import { fields } from "../../fields";
import { modelFields, resolveModel } from "../../models";
import { invalid } from "../../transport";
import { executeTextRequest } from "./answerQuestion.operation";

// https://docs.byteplus.com/en/docs/modelark/recommended-models-seed-translation
// These are language codes, distinct from the locale codes used for video dubbing.
const languages: Record<string, string> = {
  ar: "Arabic",
  zh: "Chinese (Simplified)",
  "zh-Hant": "Chinese (Traditional)",
  hr: "Croatian",
  cs: "Czech",
  da: "Danish",
  nl: "Dutch",
  en: "English",
  fi: "Finnish",
  fr: "French",
  de: "German",
  hu: "Hungarian",
  id: "Indonesian",
  it: "Italian",
  ja: "Japanese",
  ko: "Korean",
  ms: "Malay",
  nb: "Norwegian Bokmål",
  pl: "Polish",
  pt: "Portuguese",
  ro: "Romanian",
  ru: "Russian",
  es: "Spanish",
  sv: "Swedish",
  th: "Thai",
  tr: "Turkish",
  uk: "Ukrainian",
  vi: "Vietnamese",
};
const options = Object.entries(languages).map(([value, name]) => ({ name, value }));

export const description: INodeProperties[] = [
  ...modelFields("text", { only: "translate", includeLegacy: false }),
  ...fields(
    "text",
    ["translate"],
    [
      {
        displayName: "Text to Translate",
        name: "translationText",
        type: "string",
        typeOptions: { rows: 4 },
        default: "",
        required: true,
      },
      {
        displayName: "Source Language",
        name: "translationSource",
        type: "options",
        options: [{ name: "Detect Automatically", value: "auto" }, ...options],
        default: "auto",
      },
      {
        displayName: "Target Language",
        name: "translationTarget",
        type: "options",
        options,
        default: "en",
        required: true,
      },
    ],
  ),
];

export async function execute(this: IExecuteFunctions, index: number) {
  const model = resolveModel(this, index);
  const text = this.getNodeParameter("translationText", index, "") as string;
  const source = this.getNodeParameter("translationSource", index, "auto") as string;
  const target = this.getNodeParameter("translationTarget", index, "en") as string;
  if (!text.trim()) invalid(this, index, "Enter the text to translate.");
  const supported = (code: string) => options.some((item) => item.value === code);
  if ((source !== "auto" && !supported(source)) || !supported(target))
    invalid(this, index, "Choose a supported source and target language for Seed Translation.");
  const part = {
    type: "input_text",
    text,
    translation_options: {
      ...(source !== "auto" && { source_language: source }),
      target_language: target,
    },
  };
  // Seed Translation rejects even store: false. Send only its own input schema.
  const body = { model, input: [{ role: "user", content: [part] }] };
  return executeTextRequest(this, index, text, model, body, true);
}
