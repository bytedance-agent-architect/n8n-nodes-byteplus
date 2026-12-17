import type { IDataObject, IExecuteFunctions, INodeProperties } from "n8n-workflow";
import {
  additionalOptions,
  choices,
  fields,
  getOptions,
  numberField,
  operations,
  promptField,
  watermark,
} from "../../fields";
import { getMedia, hostedMedia, mediaField, mediaPart, sourceUrl } from "../../media";
import { modelFields, resolveModel } from "../../models";
import { invalid, request } from "../../transport";

const languages: Record<string, string> = {
  ar: "Arabic",
  zh: "Chinese",
  cs: "Czech",
  da: "Danish",
  nl: "Dutch",
  en: "English",
  fil: "Filipino",
  fi: "Finnish",
  fr: "French",
  de: "German",
  el: "Greek",
  hi: "Hindi",
  hu: "Hungarian",
  id: "Indonesian",
  it: "Italian",
  ja: "Japanese",
  ko: "Korean",
  ms: "Malay",
  no: "Norwegian",
  pl: "Polish",
  "pt-BR": "Portuguese (Brazil)",
  "pt-PT": "Portuguese (Portugal)",
  ro: "Romanian",
  ru: "Russian",
  "es-MX": "Spanish (Mexico)",
  "es-ES": "Spanish (Spain)",
  sv: "Swedish",
  th: "Thai",
  tr: "Turkish",
  vi: "Vietnamese",
};

const formats = ["wav", "mp3", "pcm", "ogg_opus"];
const sampleRates = [8000, 16000, 24000, 32000, 44100, 48000];
const audioOperations = ["generateAudio", "separateTracks", "dubVideo"];

export const description: INodeProperties[] = [
  operations("audio", [
    {
      name: "Generate Audio",
      value: "generateAudio",
      action: "Generate audio",
      description: "Use text and optional reference media",
    },
    {
      name: "Separate Tracks",
      value: "separateTracks",
      action: "Separate audio tracks",
      description: "Split a recording into up to six tracks",
    },
    {
      name: "Dub Video",
      value: "dubVideo",
      action: "Translate and dub a video",
      description: "Translate automatically or use an SRT file",
    },
  ]),
  ...modelFields("audio"),
  ...fields("audio", ["generateAudio", "separateTracks"], [promptField()]),
  ...fields(
    "audio",
    ["generateAudio"],
    [
      {
        ...mediaField(
          "Reference Media",
          ["audio", "video", "image"],
          "Video requires a public URL or authorized tos:// URI. Use a URL, data URI or binary:fieldName for images and audio. Voice IDs use speaker://ID.",
        ),
        description: "Use up to six audio clips or voice IDs with one video, or one image on its own",
      },
    ],
  ),
  ...fields(
    "audio",
    ["separateTracks"],
    [
      {
        displayName: "Audio Source",
        name: "audioSource",
        type: "string",
        default: "",
        required: true,
        description: "URL, data URI or binary:fieldName for one audio clip",
      },
    ],
  ),
  ...fields(
    "audio",
    ["dubVideo"],
    [
      {
        displayName: "Video Source",
        name: "videoSource",
        type: "string",
        default: "",
        required: true,
        description: "Public HTTP(S) URL or authorized tos:// URI of the source video",
      },
      {
        displayName: "Target Language",
        name: "targetLanguage",
        type: "options",
        default: "en",
        options: Object.entries(languages).map(([value, name]) => ({ name, value })),
      },
      {
        displayName: "Target Subtitle URL",
        name: "subtitleUrl",
        type: "string",
        default: "",
        description:
          "Optional public HTTP(S) URL or authorized tos:// URI of target-language SRT subtitles",
      },
      choices("Dialogue Enhancement", "dialogueEnhancement", ["off", "low", "medium", "high"], "off"),
    ],
  ),
  ...fields("audio", audioOperations, [
    {
      displayName: "Output Format",
      name: "audioFormat",
      type: "options",
      default: "wav",
      options: formats.map((value) => ({
        name: value === "ogg_opus" ? "OGG (Opus)" : value.toUpperCase(),
        value,
      })),
    },
    additionalOptions([
      {
        displayName: "Sample Rate",
        name: "sampleRate",
        type: "options",
        default: 48000,
        options: sampleRates.map((value) => ({ name: `${value} Hz`, value })),
        description: "OGG requires 48000 Hz. Other formats default to 44100 Hz.",
      },
      ...[
        numberField("Speech Rate", "speechRate", 0, -50, 100),
        numberField("Loudness", "loudnessRate", 0, -50, 100),
        numberField("Pitch", "pitchRate", 0, -12, 12),
      ].map((field) => ({ ...field, displayOptions: { show: { "/operation": ["generateAudio"] } } })),
      {
        displayName: "Include",
        name: "include",
        type: "multiOptions",
        default: [],
        displayOptions: { hide: { "/operation": ["separateTracks"] } },
        options: [
          {
            name: "Original Subtitles (JSONL)",
            value: "subtitles_source.jsonl",
            displayOptions: { show: { "/operation": ["dubVideo"] } },
          },
          {
            name: "Original Subtitles (SRT)",
            value: "subtitles_source.srt",
            displayOptions: { show: { "/operation": ["dubVideo"] } },
          },
          { name: "Subtitles (JSONL)", value: "subtitles.jsonl" },
          { name: "Subtitles (SRT)", value: "subtitles.srt" },
          { name: "Video With Generated Audio", value: "video_url" },
        ],
        description:
          "Video output requires a video input. Original subtitles are available only for dubbing.",
      },
      watermark,
    ]),
  ]),
];

interface AudioResponse {
  model?: string;
  usage?: IDataObject;
  content?: {
    audios?: Array<{ url: string; type?: string; description?: string }>;
    video_url?: string;
    subtitles?: IDataObject[];
    subtitles_source?: IDataObject[];
  };
}

export async function execute(this: IExecuteFunctions, index: number, operation: string) {
  const model = resolveModel(this, index);
  const options = getOptions(this, index);
  const content: IDataObject[] = [];
  const format = this.getNodeParameter("audioFormat", index, "wav") as string;
  const body: IDataObject = {
    model,
    content,
    output_format: format,
    watermark: options.watermark ?? false,
  };
  const config: IDataObject = {};
  if (options.sampleRate !== undefined) {
    if (
      !sampleRates.includes(Number(options.sampleRate)) ||
      (format === "ogg_opus" && options.sampleRate !== 48000)
    ) {
      invalid(this, index, "Choose a supported sample rate. OGG requires 48000 Hz.");
    }
    config.sample_rate = options.sampleRate;
  }

  if (operation !== "dubVideo") {
    const prompt = this.getNodeParameter("prompt", index, "") as string;
    if (!prompt.trim()) invalid(this, index, "Enter an audio prompt or track separation instructions.");
    content.push({ type: "text", text: prompt });
  }
  if (operation === "generateAudio") {
    const media = await getMedia(this, index, ["image", "video", "audio"], "tos");
    if (media.some((item) => item.kind === "image") && media.length !== 1)
      invalid(this, index, "Supply one image by itself or combine audio and video references.");
    if (
      media.filter((item) => item.kind === "video").length > 1 ||
      media.filter((item) => item.kind === "audio").length > 6
    ) {
      invalid(this, index, "Supply at most one video and six audio clips.");
    }
    for (const item of media) content.push(mediaPart(item, `reference_${item.kind}`));
    if (options.speechRate !== undefined) config.speech_rate = options.speechRate;
    if (options.loudnessRate !== undefined) config.loudness_rate = options.loudnessRate;
    if (options.pitchRate !== undefined) config.pitch_rate = options.pitchRate;
  } else if (operation === "separateTracks") {
    const source = await sourceUrl(
      this,
      index,
      this.getNodeParameter("audioSource", index, "") as string,
      "audio",
    );
    if (!source || /^(speaker|file):\/\//.test(source))
      invalid(this, index, "Provide an audio recording to separate.");
    content.push(mediaPart({ kind: "audio", source }, "separate_audio"));
  } else if (operation === "dubVideo") {
    const source = hostedMedia(
      this,
      index,
      this.getNodeParameter("videoSource", index, "") as string,
      "tos",
    );
    content.push(mediaPart({ kind: "video", source }, "dubbing_video"));
    const subtitle = (this.getNodeParameter("subtitleUrl", index, "") as string).trim();
    body.dubbing_config = {
      target_language: this.getNodeParameter("targetLanguage", index, "en"),
      dialogue_enhancement: this.getNodeParameter("dialogueEnhancement", index, "off"),
      ...(subtitle && {
        custom_subtitle: { format: "srt", url: hostedMedia(this, index, subtitle, "tos") },
      }),
    };
  } else invalid(this, index, "Unknown audio operation.");

  if (Object.keys(config).length) body.audio_config = config;
  const include = (options.include ?? (operation === "dubVideo" ? ["video_url"] : [])) as string[];
  if (include.length) {
    if (operation === "separateTracks") invalid(this, index, "Track separation only returns audio.");
    if (include.includes("video_url") && !content.some((part) => part.type === "video_url"))
      invalid(this, index, "Video output requires a video input.");
    if (operation !== "dubVideo" && include.some((name) => name.startsWith("subtitles_source.")))
      invalid(this, index, "Source subtitles require a dubbing task.");
    body.include = include;
  }
  const result = await request<AudioResponse>(this, index, "/contents/generations", body);
  const tracks = result.content?.audios?.filter((audio) => audio?.url) ?? [];
  const audioUrls = tracks.map((track) => track.url);
  if (!audioUrls.length) invalid(this, index, "ModelArk returned no audio.");
  return {
    json: {
      success: true,
      model: result.model || model,
      audioUrl: audioUrls[0],
      audioUrls,
      ...(operation === "separateTracks" && { tracks }),
      videoUrl: result.content?.video_url,
      subtitles: result.content?.subtitles,
      sourceSubtitles: result.content?.subtitles_source,
      usage: result.usage,
      rawResponse: result,
    },
  };
}
