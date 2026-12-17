import type {
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
} from "n8n-workflow";
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from "n8n-workflow";

import { signUpLink } from "./accountLinks";
import * as audio from "./actions/Audio";
import * as embedding from "./actions/Embedding";
import * as image from "./actions/Image";
import * as text from "./actions/Text";
import * as threeD from "./actions/ThreeD";
import * as video from "./actions/Video";
import { operations } from "./fields";
import { getModels, listModels, type Resource } from "./models";
import { invalid } from "./transport";

const resources = { audio, embedding, image, text, threeD, video };
const connectionDisplayOptions = { hide: { operation: ["prepareSeed3D"] } };

export class BytePlus implements INodeType {
  description: INodeTypeDescription = {
    displayName: "BytePlus",
    name: "bytePlus",
    icon: { light: "file:byteplus.svg", dark: "file:byteplus.svg" },
    usableAsTool: true,
    group: ["transform"],
    version: [1, 2],
    defaultVersion: 2,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: "Generate text, images, videos, audio, 3D models and embeddings with BytePlus ModelArk",
    defaults: { name: "BytePlus" },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [
      {
        name: "bytePlusApi",
        required: true,
        displayOptions: connectionDisplayOptions,
      },
    ],
    properties: [
      {
        displayName: `No account? ${signUpLink}`,
        name: "accountNotice",
        type: "notice",
        default: "",
        displayOptions: connectionDisplayOptions,
      },
      {
        displayName: "Resource",
        name: "resource",
        type: "options",
        noDataExpression: true,
        options: [
          {
            name: "3D Model",
            value: "threeD",
            description: "Generate a model, check a task or prepare a Seed3D Studio job",
          },
          {
            name: "Audio",
            value: "audio",
            description: "Generate audio, separate tracks or dub a video",
          },
          { name: "Embedding", value: "embedding", description: "Create a multimodal embedding" },
          { name: "Image", value: "image", description: "Generate, edit or decompose an image" },
          { name: "Model", value: "model", description: "List models visible to your API key" },
          {
            name: "Text",
            value: "text",
            description: "Message a model, continue a conversation or translate text",
          },
          { name: "Video", value: "video", description: "Generate a video or check a task" },
        ],
        default: "text",
      },
      ...Object.values(resources).flatMap((resource) => resource.description),
      operations("model", [
        {
          name: "List Models",
          value: "listModels",
          description: "Get model IDs, lifecycle status and capabilities",
          action: "List models",
        },
      ]),
    ],
  };

  methods = { loadOptions: { getModels } };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const result: INodeExecutionData[] = [];
    const resource = this.getNodeParameter("resource", 0) as Resource | "model";
    const operation = this.getNodeParameter("operation", 0) as string;

    for (let i = 0; i < items.length; i++) {
      try {
        if (resource === "model" && operation === "listModels") {
          for (const model of await listModels(this, i)) {
            result.push({ json: model, pairedItem: { item: i } });
          }
          continue;
        }
        if (resource === "model" || !Object.prototype.hasOwnProperty.call(resources, resource)) {
          invalid(this, i, "Unknown BytePlus resource or operation.");
        }
        const item = await resources[resource].execute.call(this, i, operation);
        result.push({ ...item, pairedItem: { item: i } });
      } catch (error) {
        this.getExecutionCancelSignal?.()?.throwIfAborted();
        const failure =
          error instanceof NodeApiError || error instanceof NodeOperationError
            ? error
            : new NodeOperationError(this.getNode(), error instanceof Error ? error : String(error), {
                itemIndex: i,
              });
        if (!this.continueOnFail()) throw failure;
        result.push({ json: { error: failure.message }, pairedItem: { item: i } });
      }
    }
    return [result];
  }
}
