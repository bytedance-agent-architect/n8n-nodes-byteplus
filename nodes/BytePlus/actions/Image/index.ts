import type { IExecuteFunctions, INodeProperties } from "n8n-workflow";
import { operations } from "../../fields";
import { modelFields } from "../../models";
import { invalid } from "../../transport";
import * as generateImage from "./generateImage.operation";

export const description: INodeProperties[] = [
  operations("image", [
    {
      name: "Generate Image",
      value: "generateImage",
      description: "Generate or edit images, create a sequence, or extract layers with Seedream",
      action: "Generate an image",
    },
  ]),
  ...modelFields("image"),
  ...generateImage.description,
];

export async function execute(this: IExecuteFunctions, index: number, operation: string) {
  if (operation !== "generateImage") invalid(this, index, "Unknown image operation.");
  return generateImage.execute.call(this, index);
}
