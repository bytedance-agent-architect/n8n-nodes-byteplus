import type { IDataObject, IExecuteFunctions, INodeProperties } from "n8n-workflow";
import {
  additionalOptions,
  choices,
  fields,
  getOptions,
  numberField,
  promptField,
  watermark,
} from "../../fields";
import { getMedia, mediaField, mediaPart, sourceUrl, type Media } from "../../media";
import {
  catalog,
  isSeedance26,
  modelFields,
  otherModels,
  resolveModel,
  retiredVideo,
  seedance26,
  seedance26Flash,
  v2Defaults,
} from "../../models";
import { submitTask, taskOptions } from "../../tasks";
import { invalid } from "../../transport";

type Family = (typeof catalog.video)[number]["family"];
function modelIds(...families: Family[]) {
  return catalog.video.filter((m) => families.includes(m.family)).map((m) => m.value);
}
const modern = [...modelIds("2.5", "2.5-flash", "2.0", "2.0-mini", "2.0-fast"), ...otherModels];
const latest = [...modelIds("2.5", "2.5-flash"), ...otherModels];
const lowResolution = modelIds("2.5-flash", "2.0-fast", "2.0-mini");
const fullResolution = [...modelIds("2.5", "2.0"), ...otherModels];
const draftModel = v2Defaults.video;

const original = modelIds("1.0", "1.0-fast");
const defaultDuration = 5;
const duration: INodeProperties = {
  displayName: "Duration (Seconds)",
  name: "duration",
  type: "options",
  default: defaultDuration,
  options: [
    { name: "Automatic", value: -1, displayOptions: { show: { model: modern } } },
    ...Array.from({ length: 29 }, (_, i) => {
      const seconds = i + 2;
      const models =
        seconds < 4
          ? [...original, ...otherModels]
          : seconds > 15
            ? latest
            : seconds > 12
              ? modern
              : undefined;
      return {
        name: `${seconds} Seconds`,
        value: seconds,
        ...(models && { displayOptions: { show: { model: models } } }),
      };
    }),
  ],
  description: "Automatic lets the model choose the video duration",
};

const outputOptions: INodeProperties[] = [
  ...taskOptions,
  watermark,
  {
    displayName: "Return Last Frame",
    name: "returnLastFrame",
    type: "boolean",
    default: false,
    description: "Whether to return the final frame URL for use in a subsequent video",
  },
];

export const description: INodeProperties[] = [
  ...modelFields("video", { except: ["finalizeDraft", "getVideoTask"] }),
  ...fields(
    "video",
    ["generateVideo"],
    [
      {
        displayName: "Endpoint Family",
        name: "videoFamily",
        type: "options",
        displayOptions: { show: { model: otherModels } },
        default: "auto",
        options: [
          { name: "Auto", value: "auto" },
          ...catalog.video.map(({ name, family }) => ({ name, value: family })),
        ],
        description:
          "Model IDs are recognized automatically. For ep-… endpoints, select the underlying family to apply its frame, resolution and audio settings.",
      },
      {
        ...promptField(false),
        description: "Describe the video, edit or extension. Optional when media is provided.",
      },
      {
        displayName: "First Frame Image URL",
        name: "imageUrl",
        type: "string",
        default: "",
        description:
          "Public URL, data URI, asset ID or binary:fieldName. Use frames or reference media, never both.",
      },
      {
        displayName: "Last Frame Image URL",
        name: "lastFrameImageUrl",
        type: "string",
        default: "",
        displayOptions: { hide: { model: modelIds("1.0-fast") } },
        description: "Requires a first frame image",
      },
      {
        ...mediaField(
          "Reference Media",
          ["image", "video", "audio"],
          "Public URL or asset://ID. Images and audio clips also support data URIs and binary:fieldName.",
        ),
        displayOptions: { show: { model: modern } },
      },
      {
        ...choices("Reference Task", "referenceTask", ["auto", "reference", "edit", "extend"], "auto"),
        displayOptions: { show: { model: latest } },
        description:
          "Edit and Extend use the reference video's aspect ratio. Edit selects duration automatically and may trim frames. Extend returns the continuation.",
      },
      { ...duration, displayOptions: { show: { "@version": [2] }, hide: { referenceTask: ["edit"] } } },
      // Saved v1 nodes may omit their default duration. Keep three seconds
      // for original selections, including custom endpoints and expressions.
      {
        ...duration,
        default: 3,
        displayOptions: {
          show: { "@version": [1], model: [...original, "custom"] },
          hide: { referenceTask: ["edit"] },
        },
      },
      {
        ...duration,
        displayOptions: {
          show: { "@version": [1] },
          hide: {
            model: [...original, "custom", retiredVideo, { _cnd: { startsWith: "=" } }],
            referenceTask: ["edit"],
          },
        },
      },
      {
        displayName:
          "BytePlus retired Seedance 1.5 Pro without automatic migration. Choose Dreamina Seedance 2.0 Mini or another current model before running this node.",
        name: "retiredVideoNotice",
        type: "notice",
        default: "",
        displayOptions: {
          show: { "@version": [1] },
          hide: { model: [{ _cnd: { not: retiredVideo } }] },
        },
      },
      {
        displayName: "Resolution",
        name: "resolution",
        type: "options",
        default: "720p",
        displayOptions: { hide: { draft: [true] } },
        options: [
          {
            name: "480p",
            value: "480p",
            displayOptions: { hide: { videoAccountModel: [seedance26, seedance26Flash] } },
          },
          { name: "720p", value: "720p" },
          { name: "1080p", value: "1080p", displayOptions: { hide: { model: lowResolution } } },
          {
            name: "4K",
            value: "4k",
            displayOptions: {
              show: { model: fullResolution },
              hide: { videoAccountModel: [seedance26Flash] },
            },
          },
        ],
      },
      {
        displayName: "Aspect Ratio",
        name: "aspectRatio",
        type: "options",
        default: "16:9",
        displayOptions: { hide: { referenceTask: ["edit", "extend"] } },
        options: [
          { name: "16:9", value: "16:9" },
          ...["1:1", "21:9", "3:4", "4:3", "9:16"].map((value) => ({ name: value, value })),
          { name: "Adaptive", value: "adaptive", displayOptions: { show: { model: modern } } },
        ],
        description:
          "Seedance 2.5 automatically preserves the input ratio for frame, edit and extension tasks",
      },
      {
        displayName: "Generate Audio",
        name: "generateAudio",
        type: "boolean",
        default: false,
        displayOptions: { show: { model: [...modern, retiredVideo] } },
        description: "Whether to generate synchronized audio with the video",
      },
      {
        displayName: "Draft",
        name: "draft",
        type: "boolean",
        default: false,
        displayOptions: {
          show: { model: [...modelIds("2.5"), ...otherModels] },
          hide: { videoAccountModel: [seedance26, seedance26Flash] },
        },
        description:
          "Whether to create a 480p Seedance 2.5 draft for later rendering with Finalize Draft",
      },
      additionalOptions([
        ...outputOptions,
        numberField("Seed", "seed", -1, -1, 2147483647),
        {
          ...choices("Output Format", "outputFormat", ["mp4", "mov"], "mp4"),
          displayOptions: { show: { "/model": latest } },
        },
        {
          displayName: "Fix Camera",
          name: "cameraFixed",
          type: "boolean",
          default: false,
          displayOptions: { show: { "/model": [...modelIds("1.0", "1.0-fast"), ...otherModels] } },
          description: "Whether to request a fixed camera with Seedance 1.0",
        },
      ]),
    ],
  ),
  ...fields(
    "video",
    ["finalizeDraft"],
    [
      {
        displayName: "Draft Task ID",
        name: "draftTaskId",
        type: "string",
        default: "",
        required: true,
        description:
          "ID of a successful Dreamina Seedance 2.5 draft. The model reuses the draft's inputs and audio.",
      },
      {
        displayName: "Draft Model ID",
        name: "draftModelId",
        type: "string",
        default: draftModel,
        required: true,
        description:
          "Use the exact model or endpoint ID returned as draftModelId when creating the draft",
      },
      {
        displayName: "Resolution",
        name: "finalResolution",
        type: "options",
        default: "1080p",
        options: [
          { name: "1080p", value: "1080p" },
          { name: "4K", value: "4k" },
        ],
      },
      additionalOptions([
        ...outputOptions,
        choices("Output Format", "outputFormat", ["mp4", "mov"], "mp4"),
      ]),
    ],
  ),
];

function validateReferences(
  ctx: IExecuteFunctions,
  index: number,
  family: Family | undefined,
  media: Media[],
  task: string,
) {
  const count = (kind: Media["kind"]) => media.filter((item) => item.kind === kind).length;
  if (family?.startsWith("1.") && media.length)
    invalid(ctx, index, "Use first and last frame inputs on Seedance 1.0.");
  if (family?.startsWith("2.")) {
    const [images, clips] = family === "2.5" ? [30, 10] : family === "2.5-flash" ? [10, 5] : [9, 3];
    if (count("image") > images || count("video") > clips || count("audio") > clips) {
      invalid(
        ctx,
        index,
        `This model accepts up to ${images} images, ${clips} videos and ${clips} audio clips.`,
      );
    }
    if (family.startsWith("2.0") && count("audio") && !count("image") && !count("video"))
      invalid(ctx, index, "Seedance 2.0 audio references require an image or video.");
  }
  if (task !== "auto") {
    if (family && !family.startsWith("2.5"))
      invalid(ctx, index, "Reference Task requires Seedance 2.5.");
    if (!media.length || (task !== "reference" && !count("video")))
      invalid(ctx, index, "Supply reference media. Edit and Extend require a reference video.");
  }
}

export async function execute(
  this: IExecuteFunctions,
  index: number,
  finalize = false,
): Promise<IDataObject> {
  const options = getOptions(this, index);
  const body: IDataObject = { watermark: options.watermark ?? false };
  if (options.returnLastFrame !== undefined) body.return_last_frame = options.returnLastFrame;
  if (options.outputFormat) body.output_format = options.outputFormat;
  if (finalize) {
    const id = (this.getNodeParameter("draftTaskId", index, "") as string).trim();
    const model = (this.getNodeParameter("draftModelId", index, draftModel) as string).trim();
    const known = catalog.video.find((m) => m.value === model);
    if (!model || model === retiredVideo || isSeedance26(model) || (known && known.family !== "2.5")) {
      invalid(this, index, "Use the Dreamina Seedance 2.5 model or endpoint ID that created the draft.");
    }
    const resolution = this.getNodeParameter("finalResolution", index, "1080p") as string;
    if (!id || !["1080p", "4k"].includes(resolution))
      invalid(this, index, "Provide a draft task ID and choose 1080p or 4K.");
    // ModelArk rejects even identical values for parameters inherited from a draft.
    return submitTask(
      this,
      index,
      "video",
      {
        ...body,
        model,
        content: [{ type: "draft_task", draft_task: { id } }],
        resolution,
      },
      options,
    );
  }

  const model = resolveModel(this, index);
  if (model === retiredVideo)
    invalid(
      this,
      index,
      "BytePlus retired Seedance 1.5 Pro. Select Dreamina Seedance 2.0 Mini or another current model.",
    );
  const draft = this.getNodeParameter("draft", index, false);
  const hint = this.getNodeParameter("videoFamily", index, "auto");
  const v26 = isSeedance26(model);
  // Do not apply older models' duration or media limits to the preview IDs.
  if (v26 && draft) invalid(this, index, "Draft mode requires Dreamina Seedance 2.5.");
  const selected = v26
    ? undefined
    : (catalog.video.find((m) => m.value === model) ?? catalog.video.find((m) => m.family === hint));
  const family = selected?.family ?? (draft ? "2.5" : undefined);
  const v1 = family?.startsWith("1.");
  const v25 = family?.startsWith("2.5");
  const prompt = this.getNodeParameter("prompt", index, "") as string;
  const first = (this.getNodeParameter("imageUrl", index, "") as string).trim();
  const last = (this.getNodeParameter("lastFrameImageUrl", index, "") as string).trim();
  const media = await getMedia(this, index, ["image", "video", "audio"], "asset");
  const task = this.getNodeParameter("referenceTask", index, "auto") as string;
  if (last && !first) invalid(this, index, "A last frame requires a first frame.");
  if (last && family === "1.0-fast")
    invalid(this, index, "Seedance 1.0 Pro Fast accepts only a first frame.");
  if (first && media.length)
    invalid(this, index, "Frame inputs and reference media cannot be combined.");
  if (!first && !media.length && !prompt.trim())
    invalid(this, index, "Enter a prompt or provide an input image or reference media.");
  validateReferences(this, index, family, media, task);

  const content: IDataObject[] = [];
  if (prompt.trim()) content.push({ type: "text", text: prompt });
  for (const [source, role] of [
    [first, "first_frame"],
    [last, "last_frame"],
  ]) {
    if (source)
      content.push(
        mediaPart({ kind: "image", source: await sourceUrl(this, index, source, "image") }, role),
      );
  }
  for (const item of media) content.push(mediaPart(item, `reference_${item.kind}`));

  const resolution = draft
    ? "480p"
    : (this.getNodeParameter("resolution", index, "720p") as string).toLowerCase();
  if (draft && family && family !== "2.5")
    invalid(this, index, "Draft mode requires Dreamina Seedance 2.5.");
  if (v26 && !["720p", "1080p"].includes(resolution) && !(resolution === "4k" && model === seedance26))
    invalid(this, index, "Seedance 2.6 supports 720p and 1080p. Only standard 2.6 also supports 4K.");
  if (
    family &&
    !["480p", "720p"].includes(resolution) &&
    !(resolution === "1080p" && !lowResolution.some((id) => id === selected?.value)) &&
    !(resolution === "4k" && selected && fullResolution.includes(selected.value))
  )
    invalid(this, index, "Unsupported resolution for this video model.");
  if (options.outputFormat && family && !v25)
    invalid(this, index, "Output format selection requires Seedance 2.5.");

  const ratio =
    (v25 && first) || task === "edit" || task === "extend"
      ? "adaptive"
      : (this.getNodeParameter("aspectRatio", index, "16:9") as string);
  if (
    family &&
    (ratio === "adaptive" ? v1 : !["1:1", "16:9", "21:9", "3:4", "4:3", "9:16"].includes(ratio))
  )
    invalid(this, index, "Choose a supported aspect ratio for the selected model.");
  const duration =
    task === "edit" ? -1 : Number(this.getNodeParameter("duration", index, v1 ? 3 : defaultDuration));
  const min = v1 ? 2 : 4;
  const max = v1 ? 12 : v25 ? 30 : 15;
  if (
    !Number.isInteger(duration) ||
    (family && !(duration === -1 && !v1) && (duration < min || duration > max))
  )
    invalid(
      this,
      index,
      `Choose a duration of ${min}–${max} whole seconds${v1 ? "" : " or Automatic"}.`,
    );

  if (task !== "auto") body.omni_reference_task_type = task;
  if (draft) body.draft = true;
  if (options.seed !== undefined) body.seed = options.seed;
  if (options.cameraFixed !== undefined && !v26 && (!family || v1))
    body.camera_fixed = options.cameraFixed;
  const audio = this.getNodeParameter("generateAudio", index, false);
  if (v26 || (family && !v1) || (!family && audio)) body.generate_audio = audio;

  const result = await submitTask(
    this,
    index,
    "video",
    { ...body, model, content, resolution, ratio, duration },
    options,
  );
  return { ...result, prompt, referenceImageUrl: first, ...(draft && { draftModelId: model }) };
}
