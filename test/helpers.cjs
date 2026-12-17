const assert = require("node:assert/strict");
const { NodeHelpers } = require("n8n-workflow");
const { BytePlus } = require("../dist/nodes/BytePlus/BytePlus.node.js");
const { catalog } = require("../dist/nodes/BytePlus/models.js");

const node = new BytePlus();

function parameters(values, typeVersion = node.description.defaultVersion) {
  return NodeHelpers.getNodeParameters(
    node.description.properties,
    values,
    true,
    false,
    { typeVersion },
    node.description,
  );
}

// Resolve display rules and defaults with n8n, then capture requests at its HTTP boundary.
function workflow(
  values,
  responses = [],
  { version = 2, region, continueOnFail = false, raw = false, download, signal } = {},
) {
  const rows = (Array.isArray(values) ? values : [values]).map((row) =>
    raw ? row : parameters(row, version),
  );
  const calls = [];
  const downloads = [];
  const ctx = {
    getInputData: () => rows.map(() => ({ json: {} })),
    getNode: () => ({
      id: "mock",
      name: "BytePlus",
      type: "bytePlus",
      typeVersion: version,
      parameters: rows[0],
    }),
    getCredentials: async (name) => {
      assert.equal(name, "bytePlusApi");
      return { region, apiKey: "not-a-real-key" };
    },
    getExecutionCancelSignal: () => signal,
    getNodeParameter(name, index, fallback) {
      if (name in rows[index]) return rows[index][name];
      if (fallback === undefined) throw new Error("Missing " + name);
      return fallback;
    },
    getCurrentNodeParameter: (name) => rows[0][name],
    continueOnFail: () => continueOnFail,
    helpers: {
      httpRequestWithAuthentication: async (name, options) => {
        assert.equal(name, "bytePlusApi");
        assert.ok(!JSON.stringify(options).includes("not-a-real-key"));
        calls.push(options);
        const response = responses[calls.length - 1];
        assert.ok(response, "Unexpected API request to " + options.url);
        if (response instanceof Error) throw response;
        return response;
      },
      httpRequest: async (options) => {
        downloads.push(options);
        assert.equal(options.method, "GET");
        assert.equal(options.headers, undefined);
        if (download) return download(options);
        return { body: Buffer.from("png"), headers: { "content-type": "image/png" } };
      },
      assertBinaryData: (index, name) => ({
        mimeType:
          { voice: "audio/mpeg", pdf: "application/pdf", video: "video/mp4" }[name] || "image/png",
      }),
      getBinaryDataBuffer: async (index, name) => Buffer.from(name + index),
      prepareBinaryData: async (buffer, fileName, mimeType) => ({
        data: buffer.toString("base64"),
        fileName,
        mimeType,
      }),
    },
  };
  return {
    calls,
    downloads,
    ctx,
    rows,
    run: () => node.execute.call(ctx).then(([output]) => output),
    load: () => node.methods.loadOptions.getModels.call(ctx),
  };
}

const media = (...items) => ({ items: items.map(([kind, source]) => ({ kind, source })) });
module.exports = { node, parameters, workflow, catalog, media };
