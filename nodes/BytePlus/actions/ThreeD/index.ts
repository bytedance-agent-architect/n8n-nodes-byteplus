import type { IDataObject, IExecuteFunctions, INodeProperties } from "n8n-workflow";
import {
  additionalOptions,
  choices,
  fields,
  getOptions,
  numberField,
  operations,
  promptField,
} from "../../fields";
import { getMedia, mediaField, mediaPart } from "../../media";
import { catalog, modelFields, otherModels, resolveModel } from "../../models";
import { getTask, submitTask, taskIdField, taskOptions } from "../../tasks";
import { invalid } from "../../transport";
import * as seed3D from "./prepareSeed3D.operation";

const hyperIds = catalog.threeD.filter((m) => m.family === "hyper3d").map((m) => m.value);
const hitemIds = catalog.threeD.filter((m) => m.family === "hitem3d").map((m) => m.value);
const hitemFormats: Record<string, number> = { obj: 1, glb: 2, stl: 3, fbx: 4, usdz: 5 };
const hyperOnly = { hide: { "/model": hitemIds } };
const hitemOnly = { hide: { "/model": hyperIds } };

export const description: INodeProperties[] = [
  operations("threeD", [
    {
      name: "Generate 3D Model",
      value: "generate3D",
      description: "Create a 3D asset from a prompt or images",
      action: "Generate a 3D model",
    },
    {
      name: "Get Task",
      value: "get3DTask",
      description: "Check a submitted 3D job",
      action: "Get a 3D task",
    },
    {
      name: "Prepare Seed3D 3.0 Job",
      value: "prepareSeed3D",
      description: "Export a single-view or multiview request for Seed3D Studio without submitting it",
      action: "Prepare a Seed3D 3.0 studio job",
    },
  ]),
  ...fields("threeD", ["prepareSeed3D"], seed3D.description),
  ...fields("threeD", ["get3DTask"], [taskIdField]),
  ...modelFields("threeD", { except: ["get3DTask", "prepareSeed3D"] }),
  ...fields(
    "threeD",
    ["generate3D"],
    [
      {
        displayName: "Endpoint Family",
        name: "threeDFamily",
        type: "options",
        default: "hyper3d",
        displayOptions: { show: { model: otherModels } },
        options: [
          { name: "Hyper3D", value: "hyper3d" },
          { name: "Hitem3D", value: "hitem3d" },
        ],
        description: "Which command format to use for an unrecognized model or endpoint ID",
      },
      {
        ...promptField(false),
        displayOptions: { hide: { model: hitemIds } },
        description: "English prompt for Hyper3D. Optional with images.",
      },
      {
        ...mediaField("Input Images", ["image"]),
        description:
          "Hyper3D accepts up to five images. Hitem3D requires one to four image URLs in front, back, left, right order.",
      },
      {
        displayName: "File Format",
        name: "fileFormat",
        type: "options",
        default: "glb",
        options: Object.keys(hitemFormats).map((value) => ({ name: value.toUpperCase(), value })),
      },
      additionalOptions([
        ...taskOptions,
        { ...numberField("Seed", "seed", 0, 0, 65535), displayOptions: hyperOnly },
        {
          ...choices("Material", "material", ["PBR", "Shaded", "All", "None"], "PBR"),
          displayOptions: hyperOnly,
        },
        { ...choices("Mesh Mode", "meshMode", ["Quad", "Raw"], "Quad"), displayOptions: hyperOnly },
        {
          displayName: "HD Texture",
          name: "hdTexture",
          type: "boolean",
          default: false,
          displayOptions: hyperOnly,
          description: "Whether to enable HD textures with Hyper3D",
        },
        {
          ...numberField("Face Count", "faceCount", 150000, 500, 2000000),
          description:
            "Requested mesh size. The final triangle count may differ, especially for Hitem3D geometry-only results.",
        },
        {
          ...choices("Hitem3D Resolution", "hitemResolution", ["1536", "1536pro"], "1536"),
          displayOptions: hitemOnly,
        },
        {
          displayName: "Include Textures",
          name: "includeTextures",
          type: "boolean",
          default: true,
          displayOptions: hitemOnly,
          description: "Whether to include textures with Hitem3D geometry",
        },
        {
          displayName: "View Mask",
          name: "viewMask",
          type: "string",
          default: "",
          displayOptions: hitemOnly,
          description:
            "Hitem3D front, back, left and right views in that order. For example, 1010 means front and left images.",
        },
      ]),
    ],
  ),
];

export async function execute(this: IExecuteFunctions, index: number, operation: string) {
  if (operation === "prepareSeed3D") return seed3D.execute(this, index);
  if (operation === "get3DTask") return { json: await getTask(this, index, "threeD") };
  if (operation !== "generate3D") invalid(this, index, "Unknown 3D operation.");
  const model = resolveModel(this, index);
  if (/^(?:dola-)?seed3d(?:-|$)/i.test(model)) {
    invalid(this, index, "Select Prepare Seed3D 3.0 Job to export inputs for Seed3D Studio.");
  }
  const family =
    catalog.threeD.find((m) => m.value === model)?.family ??
    this.getNodeParameter("threeDFamily", index, "hyper3d");
  const isHitem = family === "hitem3d";
  const options = getOptions(this, index);
  const format = this.getNodeParameter("fileFormat", index, "glb") as string;
  const prompt = (this.getNodeParameter("prompt", index, "") as string).trim();
  const media = await getMedia(this, index, ["image"]);
  if (!Object.keys(hitemFormats).includes(format))
    invalid(this, index, "Choose a supported 3D file format.");
  const body: IDataObject = { model };
  const commands: string[] = [];

  // Both providers accept rendering commands inside content.text, with distinct
  // file format encodings. Hitem3D does not take free-form text.
  if (isHitem) {
    if (
      prompt ||
      !media.length ||
      media.length > 4 ||
      media.some((item) => !/^https?:\/\//i.test(item.source))
    ) {
      invalid(this, index, "Hitem3D requires 1–4 image URLs without a text prompt.");
    }
    commands.push(`--fileformat ${hitemFormats[format]}`);
    if (options.hitemResolution) commands.push(`--resolution ${options.hitemResolution}`);
    if (options.includeTextures !== undefined)
      commands.push(`--request_type ${options.includeTextures ? 3 : 1}`);
    if (options.viewMask) {
      const mask = String(options.viewMask);
      if (!/^[01]{4}$/.test(mask) || mask.replace(/0/g, "").length !== media.length)
        invalid(this, index, "View Mask must have four bits with one 1 per input image.");
      commands.push(`--multi_images_bit ${mask}`);
    }
  } else {
    if ((!prompt && !media.length) || media.length > 5)
      invalid(this, index, "Provide a prompt or up to five Hyper3D images.");
    if (prompt.length > 400) invalid(this, index, "Hyper3D supports prompts of at most 400 characters.");
    if (prompt) commands.push(prompt);
    commands.push(`--fileformat ${format}`);
    if (options.material) commands.push(`--material ${options.material}`);
    if (options.meshMode) commands.push(`--mesh_mode ${options.meshMode}`);
    if (options.hdTexture !== undefined) commands.push(`--hd_texture ${options.hdTexture}`);
    if (options.seed !== undefined) body.seed = options.seed;
  }
  if (options.faceCount !== undefined) {
    const [min, max] = isHitem
      ? [100000, 2000000]
      : options.meshMode === "Raw"
        ? [500, 1000000]
        : [1000, 200000];
    const faces = Number(options.faceCount);
    if (!Number.isInteger(faces) || faces < min || faces > max)
      invalid(this, index, `Choose a face count between ${min} and ${max}.`);
    commands.push(`--${isHitem ? "face" : "quality_override"} ${faces}`);
  }
  body.content = [{ type: "text", text: commands.join(" ") }, ...media.map((item) => mediaPart(item))];
  return { json: await submitTask(this, index, "threeD", body, options) };
}
