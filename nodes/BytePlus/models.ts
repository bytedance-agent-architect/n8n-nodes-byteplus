import type {
  IDataObject,
  IExecuteFunctions,
  ILoadOptionsFunctions,
  INodeProperties,
  INodePropertyOptions,
} from "n8n-workflow";
import { request, invalid } from "./transport";

// https://docs.byteplus.com/en/docs/modelark/model-list and /models (2026-12-16).
// Keep dated IDs verbatim. Picker order is independent of saved defaults.
export const catalog = {
  text: [
    { name: "Dola Seed 2.1 Turbo", value: "dola-seed-2-1-turbo-260628", vision: true, structured: true },
    {
      name: "Seed 2.0 Lite (LTS)",
      value: "seed-2-0-lite-260428",
      vision: true,
      audio: true,
      structured: true,
    },
    {
      name: "Seed 2.0 Mini (LTS)",
      value: "seed-2-0-mini-260428",
      vision: true,
      audio: true,
      structured: true,
    },
    { name: "Seed 2.0 Pro", value: "seed-2-0-pro-260328", vision: true },
    { name: "Seed 2.0 Code Preview", value: "seed-2-0-code-preview-260328", vision: true },
    { name: "Seed SC", value: "seed-sc-260628", vision: true, structured: true },
    {
      name: "DeepSeek V4.1 Flash (261214)",
      value: "deepseek-v4-1-flash-261214",
      vision: true,
      structured: true,
    },
    {
      name: "DeepSeek V4.1 Flash 1214 (261214)",
      value: "deepseek-v4-1-flash-1214-261214",
      vision: true,
      structured: true,
    },
    {
      name: "DeepSeek V4.1 Flash 1214 Economy (261214)",
      value: "deepseek-v4-1-flash-1214-economy-261214",
      vision: true,
      structured: true,
    },
    {
      name: "DeepSeek V4.1 Flash (261017)",
      value: "deepseek-v4-1-flash-261017",
      vision: true,
      structured: true,
    },
    {
      name: "DeepSeek V4.1 Flash Economy (261017)",
      value: "deepseek-v4-1-flash-economy-261017",
      vision: true,
      structured: true,
    },
    {
      name: "DeepSeek V4.1 Flash (260910)",
      value: "deepseek-v4-1-flash-260910",
      vision: true,
      structured: true,
    },
    { name: "DeepSeek V4 Pro GA", value: "deepseek-v4-pro-ga-260813", structured: true },
    { name: "DeepSeek V4 Flash GA", value: "deepseek-v4-flash-ga-260731", structured: true },
    { name: "DeepSeek V4 Pro (260425)", value: "deepseek-v4-pro-260425" },
    { name: "DeepSeek V4 Flash (260425)", value: "deepseek-v4-flash-260425" },
    { name: "GLM 5.4", value: "glm-5-4-261123", vision: true, structured: true, alwaysThinking: true },
    { name: "GLM 5.3 Flash", value: "glm-5-3-flash-260828", vision: true, alwaysThinking: true },
    { name: "GLM 5.2", value: "glm-5-2-260617", structured: true },
  ],
  image: [
    { name: "Dola Seedream 5.5", value: "dola-seedream-5-5-261028", family: "5.5" },
    { name: "Dola Seedream 5.0 Flash", value: "dola-seedream-5-0-flash-260915", family: "flash" },
    { name: "Dola Seedream 5.0 Pro", value: "dola-seedream-5-0-pro-260628", family: "pro" },
    { name: "Seedream 5.0", value: "seedream-5-0-260128", family: "lite" },
    { name: "Seedream 5.0 Lite (Alias)", value: "seedream-5-0-lite-260128", family: "lite" },
    { name: "Seedream 4.5", value: "seedream-4-5-251128", family: "4.5" },
    { name: "Seedream 4.0 (20260415)", value: "seedream-4-0-20260415", family: "4.0" },
    { name: "Seedream 4.0 (250828)", value: "seedream-4-0-250828", family: "4.0" },
  ],
  video: [
    { name: "Dreamina Seedance 2.5", value: "dreamina-seedance-2-5-260628", family: "2.5" },
    {
      name: "Dreamina Seedance 2.5 Flash",
      value: "dreamina-seedance-2-5-flash-261115",
      family: "2.5-flash",
    },
    { name: "Dreamina Seedance 2.0", value: "dreamina-seedance-2-0-260128", family: "2.0" },
    {
      name: "Dreamina Seedance 2.0 Fast",
      value: "dreamina-seedance-2-0-fast-260128",
      family: "2.0-fast",
    },
    {
      name: "Dreamina Seedance 2.0 Mini",
      value: "dreamina-seedance-2-0-mini-260615",
      family: "2.0-mini",
    },
    { name: "Seedance 1.0 Pro Fast", value: "seedance-1-0-pro-fast-251015", family: "1.0-fast" },
    { name: "Seedance 1.0 Pro", value: "seedance-1-0-pro-250528", family: "1.0" },
  ],
  audio: [{ name: "Dola Seed Audio 1.5", value: "dola-seed-audio-1-5-261128" }],
  threeD: [
    { name: "Hyper3D Gen2", value: "hyper3d-gen2-260112", family: "hyper3d" },
    { name: "Hitem3D 2.0", value: "hitem3d-2-0-251223", family: "hitem3d" },
  ],
  embedding: [{ name: "Skylark Embedding Vision", value: "skylark-embedding-vision-251215" }],
} as const;

export type Resource = keyof typeof catalog;
// Seed Translation requires a different input schema and only supports Responses.
export const translationModel = { name: "Seed Translation", value: "seed-translation-250915" };

// n8n omits defaults from serialized workflows. Changing one of these values
// requires a new node version, even when a newer model heads the picker.
export const v2Defaults = {
  text: "dola-seed-2-1-turbo-260628",
  image: "dola-seedream-5-5-261028",
  video: "dreamina-seedance-2-5-260628",
  audio: "dola-seed-audio-1-5-261128",
  threeD: "hyper3d-gen2-260112",
  embedding: "skylark-embedding-vision-251215",
} satisfies { [K in Resource]: (typeof catalog)[K][number]["value"] };

export const retiredVideo = "seedance-1-5-pro-251215";
// These versions appear in /models ahead of general API availability.
export const seedance26 = "dreamina-seedance-2-6-261215";
export const seedance26Flash = "dreamina-seedance-2-6-flash-261215";
export const isSeedance26 = (model: string) => model === seedance26 || model === seedance26Flash;
const legacy: Partial<Record<Resource, INodePropertyOptions[]>> = {
  text: [
    { name: "Seed 1.6 Flash (Retired, Use Seed 2.0 Mini)", value: "seed-1-6-flash-250615" },
    { name: "Seed 1.5 Pro (Legacy)", value: "seed-1-5-pro" },
  ],
  video: [{ name: "Seedance 1.5 Pro (Retired, Use Seedance 2.0 Mini)", value: retiredVideo }],
};
const oldDefaults: Partial<Record<Resource, string>> = {
  text: "seed-1-6-flash-250615",
  image: "seedream-4-5-251128",
  video: "seedance-1-0-pro-fast-251015",
};

export const otherModels = ["account", "custom"];

// n8n reloads remote options on a resource change but retains a previous
// selection with the same field name, even when that ID is no longer listed.
function accountField(resource: Resource, translation: boolean) {
  return translation ? "translationAccountModel" : `${resource}AccountModel`;
}

// On a resource change n8n drops invalid options before restoring the new
// default operation. The default picker must be visible during that step.
export function modelFields(
  resource: Resource,
  {
    except,
    only,
    includeLegacy = true,
  }: { except?: string[]; only?: string; includeLegacy?: boolean } = {},
): INodeProperties[] {
  const old = includeLegacy && oldDefaults[resource];
  const translation = resource === "text" && only === "translate";
  const models = translation ? [translationModel] : catalog[resource];
  const show = { resource: [resource], ...(only && { operation: [only] }) };
  const hide = except ? { operation: except } : {};
  const versions = old ? [1, 2] : [2];
  const selectors: INodeProperties[] = versions.map((version) => {
    const defaultModel = translation
      ? translationModel.value
      : version === 1 && old
        ? old
        : v2Defaults[resource];
    return {
      displayName: "Model",
      name: "model",
      type: "options",
      options: [
        ...models.map(({ name, value }) => ({ name, value, description: value })),
        ...(version === 1 ? (legacy[resource] ?? []) : []),
        {
          name: "From Account",
          value: "account",
          description: "List versions visible to your key. A listed model may still need activation.",
        },
        { name: "Custom (Enter Below)", value: "custom", description: "Enter a model or endpoint ID" },
      ],
      default: defaultModel,
      displayOptions: { show: { ...show, ...(old && { "@version": [version] }) }, hide },
    };
  });
  return [
    ...selectors,
    {
      displayName: "Account Model Name or ID",
      name: accountField(resource, translation),
      type: "options",
      typeOptions: { loadOptionsMethod: "getModels", loadOptionsDependsOn: ["resource", "operation"] },
      // "show" short-circuits on expressions. An ID expression in Model must
      // work without also filling in either of the two alternate selectors.
      displayOptions: { show, hide: { ...hide, model: [{ _cnd: { not: "account" } }] } },
      default: "",
      required: true,
      description:
        'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
    },
    {
      displayName: "Custom Model ID",
      name: "customModel",
      type: "string",
      default: "",
      required: true,
      displayOptions: { show, hide: { ...hide, model: [{ _cnd: { not: "custom" } }] } },
      description: "Exact ModelArk model version or endpoint ID (ep-...)",
    },
  ];
}

export function resolveModel(ctx: IExecuteFunctions, index: number): string {
  const resource = ctx.getNodeParameter("resource", index) as Resource;
  const selection = ctx.getNodeParameter("model", index) as string;
  const translation = resource === "text" && ctx.getNodeParameter("operation", index) === "translate";
  const field = selection === "account" ? accountField(resource, translation) : "customModel";
  const id = otherModels.includes(selection) ? ctx.getNodeParameter(field, index, "") : selection;
  if (typeof id !== "string" || !id.trim()) {
    invalid(ctx, index, "Choose a model or enter a model or endpoint ID.");
  }
  const model = id.trim();
  if (resource === "text" && model.startsWith("seed-translation-") && !translation)
    invalid(
      ctx,
      index,
      "Use Text → Translate to set the source and target languages for Seed Translation.",
    );
  if (translation && !model.startsWith("seed-translation-") && !model.startsWith("ep-"))
    invalid(ctx, index, "Choose a Seed Translation model or its endpoint ID.");
  const group = category({ id: model });
  if (group && group !== resource) {
    invalid(
      ctx,
      index,
      `The selected model does not match this resource. Choose a model for ${resource}.`,
    );
  }
  return model;
}

interface AccountModel extends IDataObject {
  id: string;
  domain?: string;
  status?: string;
  modalities?: { output_modalities?: string[] };
}

const domains: Record<string, Resource> = {
  llm: "text",
  vlm: "text",
  imagegeneration: "image",
  videogeneration: "video",
  "3dgeneration": "threeD",
  audio: "audio",
  embedding: "embedding",
};

function category(model: AccountModel): Resource | undefined {
  const domain = domains[model.domain?.toLowerCase() ?? ""];
  if (domain) return domain;
  const resources = Object.keys(catalog) as Resource[];
  const known = resources.find((r) => catalog[r].some((entry) => entry.value === model.id));
  if (known) return known;
  const output = model.modalities?.output_modalities?.map((value) => value.toLowerCase()) ?? [];
  if (output.includes("3d")) return "threeD";
  const modality = resources.find((r) => output.includes(r));
  if (modality) return modality;
  // Some versions returned by /models have neither domain nor modalities.
  // Match only identifiable families. Keep unknown IDs in the full listing.
  if (/^(?:dola-)?seedream-/.test(model.id)) return "image";
  if (/^(?:dreamina-)?seedance-/.test(model.id)) return "video";
  if (model.id.startsWith("seed-translation-")) return "text";
  if (model.id.startsWith("skylark-embedding-vision-")) return "embedding";
  return undefined;
}

export async function listModels(ctx: ILoadOptionsFunctions | IExecuteFunctions, index: number) {
  const response = await request<{ data: AccountModel[] }>(ctx, index, "/models");
  if (
    !Array.isArray(response.data) ||
    response.data.some((m) => typeof m?.id !== "string" || !m.id.trim())
  ) {
    invalid(ctx, index, "Expected a ModelArk model list with a version ID for every model.");
  }
  return response.data;
}

export async function getModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
  const resource = this.getCurrentNodeParameter("resource");
  const translate = this.getCurrentNodeParameter("operation") === "translate";
  const models = await listModels(this, 0);
  return models
    .filter((model) => model.id && model.status !== "Shutdown" && category(model) === resource)
    .filter(({ id }) => resource !== "text" || id.startsWith("seed-translation-") === translate)
    .map(({ id, status }) => ({
      name: status === "Retiring" ? `${id} (Retiring)` : id,
      value: id,
      ...(isSeedance26(id) && {
        description: "Check API access in ModelArk before use. Choose 720p or higher.",
      }),
    }));
}
