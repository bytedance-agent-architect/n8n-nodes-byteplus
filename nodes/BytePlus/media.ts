import type { IDataObject, IExecuteFunctions, INodeProperties } from "n8n-workflow";
import { invalid } from "./transport";

type MediaKind = "image" | "video" | "audio" | "file";
export interface Media {
  kind: MediaKind;
  source: string;
}

export function mediaField(
  displayName: string,
  types: MediaKind[],
  sourceHint = "Public URL, supported data URI or binary:fieldName for n8n media",
): INodeProperties {
  const initial = types[0];
  return {
    displayName,
    name: "media",
    type: "fixedCollection",
    default: {},
    placeholder: "Add Input",
    typeOptions: { multipleValues: true, sortable: true },
    options: [
      {
        name: "items",
        displayName: "Input",
        values: [
          {
            displayName: "Type",
            name: "kind",
            type: "options",
            options: types.map((value) => ({
              name: value === "file" ? "Document" : value[0].toUpperCase() + value.slice(1),
              value,
            })),
            default: initial,
          },
          {
            displayName: "Source",
            name: "source",
            type: "string",
            default: "",
            required: true,
            placeholder: "https://…",
            description: sourceHint,
          },
        ],
      },
    ],
  };
}

// Load n8n's managed binary data via its helper (including filesystem/S3 mode).
// Do not download URLs here. ModelArk fetches input assets.
export async function sourceUrl(
  ctx: IExecuteFunctions,
  index: number,
  value: string,
  kind: MediaKind,
): Promise<string> {
  const source = value.trim();
  if (
    kind === "file" &&
    source.startsWith("data:") &&
    !source.startsWith("data:application/pdf;base64,")
  ) {
    invalid(ctx, index, "Document attachments must be PDFs.");
  }
  if (!source.startsWith("binary:")) return source;
  const field = source.slice("binary:".length).trim();
  if (!field) invalid(ctx, index, "Provide the binary field name after binary:.");
  const { mimeType } = ctx.helpers.assertBinaryData(index, field);
  if (kind === "file" ? mimeType !== "application/pdf" : !mimeType.startsWith(`${kind}/`)) {
    invalid(ctx, index, `Expected ${kind === "file" ? "PDF" : kind} data in binary field "${field}".`);
  }
  const buffer = await ctx.helpers.getBinaryDataBuffer(index, field);
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

export function hostedMedia(
  ctx: IExecuteFunctions,
  index: number,
  value: string,
  scheme: "asset" | "tos",
): string {
  const source = value.trim();
  const valid =
    scheme === "asset" ? /^asset:\/\/[^/\s]+$/.test(source) : /^tos:\/\/[^/\s]+\/\S+$/.test(source);
  if (!valid && !/^https?:\/\/[^/\s]+\S*$/i.test(source)) {
    invalid(ctx, index, `Provide a public HTTP(S) URL or a ${scheme}:// reference for this input.`);
  }
  return source;
}

export async function getMedia(
  ctx: IExecuteFunctions,
  index: number,
  allowed: MediaKind[],
  hostedVideo?: "asset" | "tos",
): Promise<Media[]> {
  const { items = [] } = ctx.getNodeParameter("media", index, {}) as { items?: Media[] };
  const result: Media[] = [];
  for (const { kind, source } of items) {
    if (!allowed.includes(kind) || !source?.trim())
      invalid(ctx, index, "Select a supported input type and provide its source.");
    const resolved =
      kind === "video" && hostedVideo
        ? hostedMedia(ctx, index, source, hostedVideo)
        : await sourceUrl(ctx, index, source, kind);
    result.push({ kind, source: resolved });
  }
  return result;
}

export function mediaPart({ kind, source }: Media, role?: string): IDataObject {
  const type = `${kind}_url`;
  return { type, [type]: { url: source }, ...(role && { role }) };
}
