import { randomUUID } from "crypto";
import type { IExecuteFunctions, INodeExecutionData, INodeProperties } from "n8n-workflow";
import { invalid } from "../../transport";

// Seed3D Studio has its own documented CLI input schema and login. Do not
// forward ModelArk credentials or submit these fields as Hyper3D commands.
// https://docs.byteplus.com/en/docs/modelark/seed3d-studio-cli-generation-and-assets
const qualities = ["Low", "Medium", "High", "XHigh", "Ultra"];
const views = ["Front", "Back", "Left", "Right", "Top", "Bottom"].map((name) => ({
  name,
  value: name.toLowerCase() + "_view",
}));
const extensions = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
]);

export const description: INodeProperties[] = [
  {
    displayName:
      'Dola Seed3D 3.0 uses <a href="https://docs.byteplus.com/en/docs/modelark/seed3d-studio-cli-generation-and-assets" target="_blank">Seed3D Studio</a>. This operation only prepares model.json and any attached images. Submission requires Studio access and may incur charges.',
    name: "studioNotice",
    type: "notice",
    default: "",
  },
  {
    displayName: "Geometry Quality",
    name: "geometryQuality",
    type: "options",
    default: "low",
    options: qualities.map((name) => ({ name, value: name.toLowerCase() })),
  },
  {
    displayName: "Reference Views",
    name: "referenceViews",
    type: "fixedCollection",
    default: {},
    placeholder: "Add View",
    typeOptions: { multipleValues: true, sortable: true },
    description: "Add a front view and up to five other views of the same object",
    options: [
      {
        displayName: "View",
        name: "items",
        // Keep the view and source selectors above their dependent inputs.
        // eslint-disable-next-line n8n-nodes-base/node-param-fixed-collection-type-unsorted-items
        values: [
          { displayName: "View", name: "role", type: "options", default: "front_view", options: views },
          {
            displayName: "Source",
            name: "kind",
            type: "options",
            default: "binary",
            options: [
              { name: "Binary Field", value: "binary" },
              { name: "File Beside model.json", value: "file" },
              { name: "Studio Asset ID", value: "asset" },
              { name: "Studio Resource ID", value: "resource" },
            ],
          },
          {
            displayName: "Input Binary Field",
            name: "binaryField",
            type: "string",
            default: "data",
            required: true,
            displayOptions: { show: { kind: ["binary"] } },
            description: "Incoming PNG, JPEG or WebP image, up to 10 MiB",
          },
          {
            displayName: "File Name",
            name: "fileName",
            type: "string",
            default: "",
            required: true,
            displayOptions: { show: { kind: ["file"] } },
            placeholder: "front.png",
            description:
              "Name of a local image you will put beside the JSON file when submitting. The node only exports the file name.",
          },
          {
            displayName: "Image ID",
            name: "imageId",
            type: "string",
            default: "",
            required: true,
            displayOptions: { show: { kind: ["asset", "resource"] } },
            description: "ID of an image already available in Seed3D Studio",
          },
        ],
      },
    ],
  },
  {
    displayName: "Topic ID",
    name: "topicId",
    type: "string",
    default: "",
    description: "Optional Seed3D Studio topic for the generated model",
  },
];

interface View {
  role: string;
  kind: string;
  binaryField?: string;
  fileName?: string;
  imageId?: string;
}

export async function execute(ctx: IExecuteFunctions, index: number): Promise<INodeExecutionData> {
  const quality = ctx.getNodeParameter("geometryQuality", index, "low");
  const { items = [] } = ctx.getNodeParameter("referenceViews", index, {}) as { items?: View[] };
  const topic = (ctx.getNodeParameter("topicId", index, "") as string).trim();
  if (!qualities.some((name) => name.toLowerCase() === quality))
    invalid(ctx, index, "Select a supported geometry quality.");
  if (!Array.isArray(items) || !items.length || items.length > 6)
    invalid(ctx, index, "Provide 1–6 Seed3D views including the front view.");
  const roles = new Set(items.map((item) => item.role));
  if (
    roles.size !== items.length ||
    !roles.has("front_view") ||
    items.some((item) => !views.some((view) => view.value === item.role))
  )
    invalid(ctx, index, "Include one front view and use each supported Seed3D view only once.");

  const binary: NonNullable<INodeExecutionData["binary"]> = {};
  const images = [];
  for (const { role, kind, binaryField, fileName, imageId } of items) {
    if (kind === "asset" || kind === "resource") {
      const id = imageId?.trim();
      if (!id || /[\s/:]/.test(id))
        invalid(ctx, index, "Enter a Studio asset or resource ID, without a URL.");
      images.push({ kind, id, role });
      continue;
    }
    let name = fileName?.trim();
    if (kind === "binary") {
      const field = binaryField?.trim();
      if (!field) invalid(ctx, index, "Enter the input binary field for this view.");
      const { mimeType } = ctx.helpers.assertBinaryData(index, field);
      const ext = extensions.get(mimeType);
      if (!ext) invalid(ctx, index, "Seed3D accepts PNG, JPEG or WebP images.");
      const bytes = await ctx.helpers.getBinaryDataBuffer(index, field);
      if (!bytes.length || bytes.length > 10 * 1024 * 1024)
        invalid(ctx, index, "Seed3D images must be nonempty and no larger than 10 MiB.");
      name = role + "." + ext;
      binary[role] = await ctx.helpers.prepareBinaryData(bytes, name, mimeType);
    } else if (kind !== "file" || !name || !/^[^/\\:\p{Cc}]+\.(?:jpe?g|png|webp)$/iu.test(name)) {
      invalid(ctx, index, "Enter a PNG, JPEG or WebP file name without a path.");
    }
    images.push({ kind: "file", path: "./" + name, role });
  }
  const files = images.flatMap((image) => (image.path ? [image.path.toLowerCase()] : []));
  if (new Set(files).size !== files.length)
    invalid(ctx, index, "Use a different file name for each view.");
  const request = {
    idempotency_key: randomUUID(),
    images,
    seed3d_v3: { geometry_quality: quality },
    ...(topic && { topic_id: topic }),
  };
  binary.data = await ctx.helpers.prepareBinaryData(
    Buffer.from(JSON.stringify(request, null, 2)),
    "model.json",
    "application/json",
  );
  return { json: { status: "prepared", submitted: false, request }, binary };
}
