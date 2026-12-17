import type {
  IDataObject,
  IExecuteFunctions,
  INodeProperties,
  INodePropertyOptions,
} from "n8n-workflow";

// n8n short-circuits display rules on expressions. Check the fixed resource
// and operation first, before any dependent field such as a dynamic model ID.
export function fields(
  resource: string,
  operation: string[],
  properties: INodeProperties[],
): INodeProperties[] {
  return properties.map((property) => ({
    ...property,
    displayOptions: {
      ...property.displayOptions,
      show: { resource: [resource], operation, ...property.displayOptions?.show },
    },
  }));
}

export function operations(resource: string, options: INodePropertyOptions[]): INodeProperties {
  const initial = options[0].value;
  return {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: [resource] } },
    options,
    default: initial,
  };
}

export function promptField(required = true): INodeProperties {
  return {
    displayName: "Prompt",
    name: "prompt",
    type: "string",
    typeOptions: { rows: 4 },
    default: "",
    required,
  };
}

export function additionalOptions(options: INodeProperties[]): INodeProperties {
  return {
    displayName: "Additional Options",
    name: "additionalOptions",
    type: "collection",
    placeholder: "Add Option",
    default: {},
    options: options.sort((a, b) => a.displayName.localeCompare(b.displayName)),
  };
}

export function getOptions(ctx: IExecuteFunctions, index: number): IDataObject {
  return ctx.getNodeParameter("additionalOptions", index, {}) as IDataObject;
}

export const watermark: INodeProperties = {
  displayName: "Watermark",
  name: "watermark",
  type: "boolean",
  default: false,
  description: "Whether to add a watermark to the output",
};

export function numberField(
  displayName: string,
  name: string,
  value: number,
  minValue: number,
  maxValue?: number,
): INodeProperties {
  return { displayName, name, type: "number", default: value, typeOptions: { minValue, maxValue } };
}

export function choices(
  displayName: string,
  name: string,
  values: string[],
  initial: string,
): INodeProperties {
  return {
    displayName,
    name,
    type: "options",
    options: values.map((value) => ({ name: value.charAt(0).toUpperCase() + value.slice(1), value })),
    default: initial,
  };
}
