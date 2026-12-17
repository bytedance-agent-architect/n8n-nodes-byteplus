import type { IExecuteFunctions, INodeProperties } from "n8n-workflow";
import { fields, operations } from "../../fields";
import { getTask, taskIdField } from "../../tasks";
import { invalid } from "../../transport";
import * as generateVideo from "./generateVideo.operation";

export const description: INodeProperties[] = [
  operations("video", [
    {
      name: "Generate Video",
      value: "generateVideo",
      description: "Create, edit or extend a video using Seedance",
      action: "Generate a video",
    },
    {
      name: "Finalize Draft",
      value: "finalizeDraft",
      description: "Render a Seedance 2.5 draft at full resolution",
      action: "Finalize a video draft",
    },
    {
      name: "Get Task",
      value: "getVideoTask",
      description: "Check a submitted video job",
      action: "Get a video task",
    },
  ]),
  ...generateVideo.description,
  ...fields("video", ["getVideoTask"], [taskIdField]),
];

export async function execute(this: IExecuteFunctions, index: number, operation: string) {
  if (operation === "getVideoTask") return { json: await getTask(this, index, "video") };
  if (operation !== "generateVideo" && operation !== "finalizeDraft")
    invalid(this, index, "Unknown video operation.");
  return { json: await generateVideo.execute.call(this, index, operation === "finalizeDraft") };
}
