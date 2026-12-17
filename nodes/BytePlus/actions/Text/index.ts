import type { IExecuteFunctions, INodeProperties } from "n8n-workflow";
import { operations } from "../../fields";
import { invalid } from "../../transport";
import * as answerQuestion from "./answerQuestion.operation";
import * as translate from "./translate.operation";

export const description: INodeProperties[] = [
  operations("text", [
    {
      name: "Answer Question",
      value: "answerQuestion",
      description: "Send messages to the Chat API",
      action: "Message a model",
    },
    {
      name: "Create Response",
      value: "createResponse",
      description: "Use the Responses API with optional conversation state",
      action: "Create a response",
    },
    {
      name: "Translate",
      value: "translate",
      description: "Translate text with Seed Translation",
      action: "Translate text",
    },
  ]),
  ...answerQuestion.description,
  ...translate.description,
];

export async function execute(this: IExecuteFunctions, index: number, operation: string) {
  if (operation === "translate") return { json: await translate.execute.call(this, index) };
  if (operation !== "answerQuestion" && operation !== "createResponse")
    invalid(this, index, "Unknown text operation.");
  return { json: await answerQuestion.execute.call(this, index, operation === "createResponse") };
}
