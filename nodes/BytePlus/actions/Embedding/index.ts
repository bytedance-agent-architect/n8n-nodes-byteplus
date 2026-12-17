import type { IDataObject, IExecuteFunctions, INodeProperties } from "n8n-workflow";
import { additionalOptions, fields, getOptions, operations } from "../../fields";
import { getMedia, mediaField, mediaPart } from "../../media";
import { modelFields, resolveModel } from "../../models";
import { invalid, request } from "../../transport";

export const description: INodeProperties[] = [
  operations("embedding", [
    {
      name: "Create Embedding",
      value: "createEmbedding",
      action: "Create an embedding",
      description: "Embed text, images and videos as a single vector",
    },
  ]),
  ...modelFields("embedding"),
  ...fields(
    "embedding",
    ["createEmbedding"],
    [
      { displayName: "Text", name: "text", type: "string", typeOptions: { rows: 4 }, default: "" },
      mediaField("Images and Videos", ["image", "video"]),
      additionalOptions([
        {
          displayName: "Dimensions",
          name: "dimensions",
          type: "options",
          default: 2048,
          options: [
            { name: "1024", value: 1024 },
            { name: "2048", value: 2048 },
          ],
        },
        {
          displayName: "Encoding Format",
          name: "encodingFormat",
          type: "options",
          default: "float",
          options: [
            { name: "Float", value: "float" },
            { name: "Base64", value: "base64" },
          ],
        },
        { displayName: "Instructions", name: "instructions", type: "string", default: "" },
        {
          displayName: "Sparse Embedding",
          name: "sparseEmbedding",
          type: "boolean",
          default: false,
          description:
            "Whether to return a sparse vector alongside the dense embedding. Requires text-only input.",
        },
      ]),
    ],
  ),
];

interface Vector {
  embedding?: number[] | string;
  sparse_embedding?: Array<{ index: number; value: number }>;
}

export async function execute(this: IExecuteFunctions, index: number, operation: string) {
  if (operation !== "createEmbedding") invalid(this, index, "Unknown embedding operation.");
  const model = resolveModel(this, index);
  const options = getOptions(this, index);
  const text = this.getNodeParameter("text", index, "") as string;
  const media = await getMedia(this, index, ["image", "video"]);
  if (model === "skylark-embedding-vision-250328") {
    if (media.length > 1 || media.some((item) => item.kind !== "image"))
      invalid(
        this,
        index,
        "Skylark 250328 accepts text and at most one image. Choose a newer model for videos or multiple images.",
      );
    if (options.dimensions !== undefined)
      invalid(this, index, "Remove Dimensions or choose Skylark 250615 or later.");
  }
  const input: IDataObject[] = text.trim() ? [{ type: "text", text }] : [];
  for (const item of media) input.push(mediaPart(item));
  if (!input.length) invalid(this, index, "Supply text, an image or a video to embed.");
  const body: IDataObject = { model, input };
  if (options.dimensions) body.dimensions = options.dimensions;
  if (options.encodingFormat) body.encoding_format = options.encodingFormat;
  if (options.instructions) body.instructions = options.instructions;
  if (options.sparseEmbedding) {
    if (media.length) invalid(this, index, "Sparse embeddings require text-only input.");
    body.sparse_embedding = { type: "enabled" };
  }

  const response = await request<{ data?: Vector | Vector[]; model?: string; usage?: IDataObject }>(
    this,
    index,
    "/embeddings/multimodal",
    body,
  );
  const data = Array.isArray(response.data) ? response.data[0] : response.data;
  if (!data?.embedding?.length) invalid(this, index, "ModelArk returned no embedding.");
  return {
    json: {
      success: true,
      model: response.model || model,
      embedding: data.embedding,
      sparseEmbedding: data.sparse_embedding,
      usage: response.usage,
      rawResponse: response,
    },
  };
}
