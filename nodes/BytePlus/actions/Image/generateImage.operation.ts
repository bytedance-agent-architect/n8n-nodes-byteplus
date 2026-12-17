import type { IDataObject, IExecuteFunctions, INodeExecutionData, INodeProperties } from "n8n-workflow";
import {
  additionalOptions,
  fields,
  getOptions,
  numberField,
  promptField,
  watermark,
} from "../../fields";
import { catalog, otherModels, resolveModel } from "../../models";
import { getMedia, mediaField, sourceUrl } from "../../media";
import { invalid, request } from "../../transport";

type Family = (typeof catalog.image)[number]["family"];
const layers: Family[] = ["5.5", "pro", "flash"];
const sequence: Family[] = ["lite", "4.5", "4.0"];
const references = ["image", "image2", "image3", "image4", "image5"];
const sizes: Record<Family, string[]> = {
  "5.5": ["1K", "1.5K", "2K"],
  pro: ["1K", "1.5K", "2K"],
  flash: ["1K", "1.5K", "2K"],
  lite: ["2K", "3K", "4K"],
  "4.5": ["2K", "4K"],
  "4.0": ["1K", "2K", "4K"],
};

function modelIds(families: Family[]) {
  return [
    ...catalog.image.filter((m) => families.includes(m.family)).map((m) => m.value),
    ...otherModels,
  ];
}

const dimensions = [
  "1440x2560 (9:16)",
  "1664x2496 (2:3)",
  "1728x2304 (3:4)",
  "2048x2048 (1:1)",
  "2304x1728 (4:3)",
  "2496x1664 (3:2)",
  "2560x1440 (16:9)",
  "3024x1296 (21:9)",
];

export const description = fields(
  "image",
  ["generateImage"],
  [
    {
      displayName: "Mode",
      name: "imageMode",
      type: "options",
      default: "single",
      options: [
        { name: "Generate or Edit", value: "single" },
        {
          name: "Decompose Layers",
          value: "layers",
          displayOptions: { show: { model: modelIds(layers) } },
        },
        {
          name: "Generate Sequence",
          value: "sequence",
          displayOptions: { show: { model: modelIds(sequence) } },
        },
      ],
    },
    {
      ...promptField(false),
      description: "Describe the image or edit. Optional when decomposing layers.",
    },
    // Keep all five saved field names and the original ordering.
    ...references.map(
      (name, i): INodeProperties => ({
        displayName: `Reference Image ${i + 1}`,
        name,
        type: "string",
        default: "",
        description: "Public URL, Base64 image data URI or binary:fieldName",
        ...(i > 0 && { displayOptions: { hide: { imageMode: ["layers"] } } }),
      }),
    ),
    {
      ...mediaField("More Reference Images", ["image"]),
      displayOptions: { hide: { imageMode: ["layers"] } },
    },
    {
      displayName: "Size",
      name: "size",
      type: "options",
      default: "2K",
      options: [
        { name: "2K", value: "2K" },
        ...["1K", "1.5K", "3K", "4K"].map((size) => ({
          name: size,
          value: size,
          displayOptions: {
            show: {
              model: modelIds((Object.keys(sizes) as Family[]).filter((f) => sizes[f].includes(size))),
            },
          },
        })),
        { name: "Auto", value: "auto", displayOptions: { show: { imageMode: ["layers"] } } },
        ...dimensions.map((name) => ({
          name,
          value: name.split(" ")[0],
          displayOptions: { hide: { imageMode: ["layers"] } },
        })),
        {
          name: "Custom Dimensions",
          value: "custom",
          displayOptions: { hide: { imageMode: ["layers"] } },
        },
      ],
    },
    {
      displayName: "Dimensions",
      name: "dimensions",
      type: "string",
      default: "2048x2048",
      displayOptions: { show: { size: ["custom"] } },
      description: "Width and height in pixels, for example 3840x2160",
    },
    {
      ...numberField("Max Images", "maxImages", 4, 1, 15),
      displayOptions: { show: { imageMode: ["sequence"] } },
    },
    {
      ...numberField("Max Images Including Base", "maxLayerImages", 30, 2, 100),
      displayOptions: { show: { imageMode: ["layers"], model: modelIds(["5.5"]) } },
    },
    {
      displayName: "Recognize Text",
      name: "textRecognition",
      type: "boolean",
      default: false,
      description: "Whether to include rich-text OCR for text layers on Seedream 5.5",
      displayOptions: { show: { imageMode: ["layers"], model: modelIds(["5.5"]) } },
    },
    additionalOptions([
      {
        displayName: "Response Format",
        name: "responseFormat",
        type: "options",
        options: [
          { name: "URL", value: "url" },
          { name: "Base64", value: "b64_json" },
        ],
        default: "url",
      },
      {
        displayName: "Image Format",
        name: "outputFormat",
        type: "options",
        options: [
          { name: "JPEG", value: "jpeg" },
          { name: "PNG", value: "png" },
        ],
        default: "png",
        displayOptions: { show: { "/model": modelIds([...layers, "lite"]) } },
      },
      {
        displayName: "Background",
        name: "background",
        type: "options",
        default: "opaque",
        options: [
          { name: "Auto", value: "auto", displayOptions: { show: { "/model": modelIds(["5.5"]) } } },
          { name: "Opaque", value: "opaque" },
          { name: "Transparent", value: "transparent" },
        ],
        description:
          "Transparent output requires PNG. On Seedream 5.0 Pro and Flash, supply one PNG with an alpha channel.",
        displayOptions: { show: { "/model": modelIds(layers) }, hide: { "/imageMode": ["layers"] } },
      },
      {
        displayName: "Fast Prompt Optimization",
        name: "fastPrompt",
        type: "boolean",
        default: false,
        description: "Whether to use faster prompt optimization on Seedream 4.0 or 5.0 Pro",
        displayOptions: { show: { "/model": modelIds(["4.0", "pro"]) } },
      },
      {
        displayName: "Download Images",
        name: "downloadImages",
        type: "boolean",
        default: true,
        description:
          "Whether to make each result available as n8n binary data. Turn off to return only the API response and URLs.",
      },
      watermark,
    ]),
  ],
);

function validSize(size: string, family: Family, decompose: boolean) {
  if (sizes[family].includes(size)) return true;
  if (decompose) return size === "auto";
  if (!/^\d+x\d+$/.test(size)) return false;
  const [width, height] = size.split("x").map(Number);
  const min = family === "lite" || family === "4.5" ? 3686400 : 921600;
  const max = family === "5.5" ? 8294400 : layers.includes(family) ? 4624220 : 16777216;
  return (
    width / height >= 1 / 16 && width / height <= 16 && width * height >= min && width * height <= max
  );
}

interface ImageData {
  url?: string;
  b64_json?: string;
  output_format?: string;
  name?: string;
  description?: string;
  size?: string;
  background?: string;
  z_index?: number;
  bounding_box?: IDataObject;
  text_recognition?: IDataObject;
  error?: { message?: string };
}

async function imageOutput(
  ctx: IExecuteFunctions,
  images: ImageData[],
  format: string,
  download: boolean,
) {
  const binary: NonNullable<INodeExecutionData["binary"]> = {};
  const warnings: string[] = [];
  // Downloads can fail independently of generation. Binary names only count successful downloads.
  const keys = new Map<ImageData, string>();
  if (!download) return { binary, warnings, keys };
  for (const [i, image] of images.entries()) {
    if (image.error || (!image.url && !image.b64_json)) continue;
    try {
      let data: Buffer;
      let mime = `image/${image.output_format || format}`;
      if (image.b64_json) {
        data = Buffer.from(image.b64_json, "base64");
      } else {
        // Generated URLs are signed by the storage provider. Never send the API key.
        const response = await ctx.helpers.httpRequest({
          method: "GET",
          url: image.url!,
          encoding: "arraybuffer",
          returnFullResponse: true,
        });
        data = response.body;
        mime = response.headers?.["content-type"]?.split(";")[0] || mime;
      }
      const key = keys.size === 0 ? "data" : `data_${keys.size + 1}`;
      binary[key] = await ctx.helpers.prepareBinaryData(
        data,
        `generated-image-${i + 1}.${mime.split("/")[1]}`,
        mime,
      );
      keys.set(image, key);
    } catch {
      warnings.push(
        `Could not prepare binary image ${i + 1}. See rawResponse.data for the original result.`,
      );
    }
  }
  return { binary, warnings, keys };
}

export async function execute(this: IExecuteFunctions, index: number): Promise<INodeExecutionData> {
  const model = resolveModel(this, index);
  const family = catalog.image.find((m) => m.value === model)?.family;
  const mode = this.getNodeParameter("imageMode", index, "single");
  const prompt = this.getNodeParameter("prompt", index, "") as string;
  const options = getOptions(this, index);
  const images: string[] = [];
  for (const field of references) {
    const value = this.getNodeParameter(field, index, "") as string;
    if (value.trim()) images.push(await sourceUrl(this, index, value, "image"));
  }
  for (const item of await getMedia(this, index, ["image"])) images.push(item.source);
  const limit = family && layers.includes(family) ? 10 : 14;
  if (family && images.length > limit)
    invalid(this, index, `This model supports up to ${limit} reference images.`);
  if (!["single", "layers", "sequence"].includes(mode as string))
    invalid(this, index, "Choose a supported image mode.");
  if (mode !== "layers" && !prompt.trim()) invalid(this, index, "Enter an image prompt.");
  const selected = this.getNodeParameter("size", index, "2K") as string;
  const size =
    selected === "custom" ? (this.getNodeParameter("dimensions", index) as string).trim() : selected;
  if (family && !validSize(size, family, mode === "layers")) {
    invalid(
      this,
      index,
      `Size "${size}" is not supported for this model and mode. Choose ${sizes[family].join(", ")} or a supported size.`,
    );
  }

  const body: IDataObject = {
    model,
    size,
    ...(prompt.trim() && { prompt }),
    response_format: options.responseFormat ?? "url",
    watermark: options.watermark ?? false,
  };
  if (images.length) body.image = images.length === 1 ? images[0] : images;
  if (family && sequence.includes(family)) body.stream = false;
  if (mode === "sequence") {
    if (family && !sequence.includes(family))
      invalid(this, index, "Sequences require Seedream 5.0 Lite, 4.5 or 4.0.");
    const max = Number(this.getNodeParameter("maxImages", index, 4));
    if (!Number.isInteger(max) || max < 1 || max + images.length > 15)
      invalid(
        this,
        index,
        "Choose at least one output and at most 15 input and output images combined.",
      );
    body.sequential_image_generation = "auto";
    body.sequential_image_generation_options = { max_images: max };
  }
  if (mode === "layers") {
    if (family && !layers.includes(family))
      invalid(this, index, "Layer decomposition requires Seedream 5.5, 5.0 Pro or Flash.");
    if (images.length !== 1) invalid(this, index, "Supply exactly one image to decompose.");
    body.layer_decomposition = true;
    const max = Number(this.getNodeParameter("maxLayerImages", index, 30));
    const recognize = this.getNodeParameter("textRecognition", index, false);
    // A custom endpoint may back Pro or Flash, which reject 5.5-only fields.
    if (family === "5.5" || max !== 30 || recognize) {
      if (family && family !== "5.5")
        invalid(this, index, "Layer count and text recognition require Seedream 5.5.");
      if (!Number.isInteger(max) || max < 2 || max > 100)
        invalid(this, index, "Choose 2–100 images for layer decomposition.");
      body.layer_decomposition_options = { max_images: max, text_recognition: recognize };
    }
  }
  if (options.outputFormat) {
    if (family === "4.0" || family === "4.5")
      invalid(this, index, "Image format selection requires Seedream 5 or newer.");
    body.output_format = options.outputFormat;
  }
  if (options.background) {
    if (mode === "layers" || (family && !layers.includes(family)))
      invalid(
        this,
        index,
        "Background selection is only available when generating with Seedream 5.5, 5.0 Pro or Flash.",
      );
    if (options.background === "auto" && family && family !== "5.5")
      invalid(this, index, "Auto background requires Seedream 5.5.");
    if (options.background === "transparent") {
      if (body.output_format === "jpeg") invalid(this, index, "Choose PNG for transparent output.");
      if ((family === "pro" || family === "flash") && images.length !== 1)
        invalid(this, index, "Supply one transparent PNG reference or use Seedream 5.5.");
      body.output_format = "png";
    }
    body.background = options.background;
  }
  if (options.fastPrompt) {
    if (family && family !== "4.0" && family !== "pro")
      invalid(this, index, "Fast optimization requires Seedream 4.0 or 5.0 Pro.");
    body.optimize_prompt_options = { mode: "fast" };
  }

  const response = await request<{
    data?: ImageData[];
    url?: string;
    model?: string;
    usage?: IDataObject;
  }>(this, index, "/images/generations", body);
  const results = Array.isArray(response.data)
    ? response.data
    : response.url
      ? [{ url: response.url }]
      : [];
  if (results.some((item) => !item || typeof item !== "object"))
    invalid(this, index, "ModelArk returned invalid image data.");
  const successes = results.filter((item) => !item.error && (item.url || item.b64_json));
  if (!successes.length)
    invalid(this, index, results[0]?.error?.message || "No image returned by ModelArk.");
  const format = (body.output_format as string) || (family === "5.5" ? "png" : "jpeg");
  const { binary, warnings, keys } = await imageOutput(
    this,
    results,
    format,
    options.downloadImages !== false,
  );
  return {
    json: {
      success: true,
      prompt,
      model: response.model || model,
      referenceImageCount: images.length,
      imageUrl: successes[0].url ?? null,
      imageUrls: successes.flatMap((item) => (item.url ? [item.url] : [])),
      imageCount: successes.length,
      ...(mode === "layers" && {
        layers: successes.map((item) => ({
          zIndex: item.z_index,
          name: item.name,
          description: item.description,
          size: item.size,
          background: item.background,
          boundingBox: item.bounding_box,
          textRecognition: item.text_recognition,
          url: item.url ?? null,
          binaryProperty: keys.get(item) ?? null,
        })),
      }),
      usage: response.usage,
      rawResponse: response,
      ...(warnings.length && { warnings }),
      ...(results.length !== successes.length && { partial: true }),
    },
    binary,
  };
}
