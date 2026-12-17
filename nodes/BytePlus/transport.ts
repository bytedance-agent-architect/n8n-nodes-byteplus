import type { IDataObject, IExecuteFunctions, ILoadOptionsFunctions, JsonObject } from "n8n-workflow";
import { NodeApiError, NodeOperationError } from "n8n-workflow";
import { apHost, euHost } from "./regions";

export function invalid(
  ctx: IExecuteFunctions | ILoadOptionsFunctions,
  index: number,
  message: string,
): never {
  throw new NodeOperationError(ctx.getNode(), message, { itemIndex: index });
}

// Keep the bearer token scoped to the two official ModelArk hosts.
export async function request<T extends object>(
  ctx: IExecuteFunctions | ILoadOptionsFunctions,
  index: number,
  path: string,
  body?: IDataObject,
): Promise<T> {
  const { region } = await ctx.getCredentials("bytePlusApi", index);
  const host = region === "eu-west-1" ? euHost : apHost;
  const signal = "getExecutionCancelSignal" in ctx ? ctx.getExecutionCancelSignal() : undefined;
  let response: T & { error?: { message?: string } };
  try {
    response = await ctx.helpers.httpRequestWithAuthentication.call(ctx, "bytePlusApi", {
      url: `${host}/api/v3${path}`,
      method: body ? "POST" : "GET",
      ...(body && { body }),
      json: true,
      disableFollowRedirect: true,
      abortSignal: signal,
    });
  } catch (error) {
    const apiError = new NodeApiError(ctx.getNode(), error as JsonObject, { itemIndex: index });
    // n8n normally replaces the message with a generic 404. Keep model access
    // errors useful even when Continue On Fail only returns the message.
    if (
      apiError.httpCode === "400" &&
      body?.model === "seed-1-6-flash-250615" &&
      /endpoint that is currently closed or temporarily unavailable/i.test(apiError.description ?? "")
    ) {
      throw new NodeApiError(
        ctx.getNode(),
        {},
        {
          itemIndex: index,
          httpCode: apiError.httpCode,
          message:
            "The retired Seed 1.6 Flash endpoint is closed. Select Seed 2.0 Mini (LTS) or another active model.",
        },
      );
    }
    if (apiError.httpCode === "404" && typeof body?.model === "string") {
      const details = apiError.description ?? "";
      const activation = /has not activated the model/i.test(details);
      const unavailable = /model or endpoint .+ does not exist or you do not have access/i.test(details);
      if (activation || unavailable) {
        const id = /^[a-zA-Z0-9._-]{1,128}$/.test(body.model) ? body.model : "the selected model";
        throw new NodeApiError(
          ctx.getNode(),
          {},
          {
            itemIndex: index,
            httpCode: apiError.httpCode,
            message: activation
              ? `ModelArk requires activation for ${id} in the selected region`
              : `ModelArk could not find or grant access to ${id} in the selected region`,
            description: activation
              ? "Check model activation in the BytePlus console. A published model can still require access."
              : "Check the exact model or endpoint ID, the credential region and your account permissions. Use Model → List Models to check for retiring versions.",
          },
        );
      }
    }
    throw apiError;
  }
  if (!response || typeof response !== "object" || (response.error && !("status" in response))) {
    throw new NodeApiError(ctx.getNode(), response?.error ?? {}, {
      itemIndex: index,
      message: response?.error?.message || "ModelArk returned an invalid response",
    });
  }
  return response;
}
