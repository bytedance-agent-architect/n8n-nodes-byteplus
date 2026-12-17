const { test } = require("node:test");
const assert = require("node:assert/strict");
const { NodeHelpers } = require("n8n-workflow");
const { node, parameters, workflow, catalog, media } = require("./helpers.cjs");
const { BytePlusApi } = require("../dist/credentials/BytePlusApi.credentials.js");

const base = "https://ark.ap-southeast.bytepluses.com/api/v3";
const chat = { choices: [{ message: { content: "ok" } }] };
const video = { status: "succeeded", content: { video_url: "https://example.org/video.mp4" } };
const threeD = { status: "succeeded", content: { file_url: "https://example.org/asset.zip" } };

test("the packaged node is discoverable as a standalone AI action in the n8n node creator", () => {
  const meta = require("../dist/nodes/BytePlus/BytePlus.node.json");
  assert.equal(meta.node, "n8n-nodes-byteplus." + node.description.name);
  assert.ok(meta.categories.includes("AI"));
  // n8n filters AI sub-nodes from global search unless they are also in Agents.
  assert.ok(meta.subcategories.AI.includes("Agents"));
  assert.ok(meta.subcategories.AI.includes("Root Nodes"));
  for (const alias of ["byteplus", "modelark", "seed3d"]) assert.ok(meta.alias.includes(alias));
});

test("catalog covers the six published groups, account variants and the Lite alias", () => {
  const sizes = Object.fromEntries(
    Object.entries(catalog).map(([resource, models]) => [resource, models.length]),
  );
  assert.deepEqual(sizes, { text: 19, image: 8, video: 7, audio: 1, threeD: 2, embedding: 1 });
  const ids = Object.values(catalog)
    .flat()
    .map((model) => model.value);
  assert.equal(new Set(ids).size, 38);
  assert.ok(ids.includes("seedream-5-0-lite-260128"));
  assert.ok(ids.includes("deepseek-v4-1-flash-1214-economy-261214"));
  assert.ok(ids.includes("deepseek-v4-1-flash-1214-261214"));
  assert.ok(ids.includes("deepseek-v4-1-flash-261214"));
  assert.ok(ids.includes("seed-sc-260628"));
  assert.ok(ids.includes("seedream-4-0-20260415"));
  assert.ok(!ids.includes("seedance-1-5-pro-251215"));
  assert.equal(node.description.defaultVersion, 2);
  for (const resource of Object.keys(catalog)) {
    const { model } = parameters({ resource });
    const fields = node.description.properties.filter(
      (p) =>
        p.name === "model" &&
        NodeHelpers.displayParameter({ resource }, p, { typeVersion: 2 }, node.description),
    );
    assert.equal(fields.length, 1);
    assert.ok(catalog[resource].some((entry) => entry.value === model));
    assert.deepEqual(
      fields[0].options.map((o) => o.value),
      [...catalog[resource].map((m) => m.value), "account", "custom"],
    );
  }
});

test("changing resources exposes the new model options even before n8n restores the default operation", async () => {
  for (const typeVersion of [1, 2]) {
    for (const [resource, selected] of Object.entries(catalog)) {
      const stale = resource === "threeD" ? "seedream-4-5-251128" : "hitem3d-2-0-251223";
      const fields = node.description.properties.filter(
        (p) =>
          p.name === "model" &&
          NodeHelpers.displayParameter({ resource, model: stale }, p, { typeVersion }, node.description),
      );
      assert.equal(fields.length, 1);
      assert.equal(fields[0].default, parameters({ resource }, typeVersion).model);
      assert.ok(fields[0].options.some((o) => o.value === selected[0].value));
      assert.ok(!fields[0].options.some((o) => o.value === stale));
    }
  }
  for (const models of [
    { model: "hitem3d-2-0-251223" },
    { model: "account", textAccountModel: "seedream-4-0-20260415" },
  ]) {
    const invalid = workflow({ resource: "text", prompt: "Test", ...models });
    await assert.rejects(invalid.run(), /does not match/);
    assert.equal(invalid.calls.length, 0);
  }
  for (const [resource, operation] of [
    ["threeD", "get3DTask"],
    ["video", "getVideoTask"],
    ["video", "finalizeDraft"],
    ["threeD", "prepareSeed3D"],
  ]) {
    const values = parameters({ resource, operation, model: "custom", customModel: "ep-previous" });
    assert.equal(values.model, undefined);
    assert.equal(values.customModel, undefined);
  }
});

test("serialized workflows resolve pinned v2 IDs even when n8n omits default parameters", () => {
  const pinned = {
    text: "dola-seed-2-1-turbo-260628",
    image: "dola-seedream-5-5-261028",
    video: "dreamina-seedance-2-5-260628",
    audio: "dola-seed-audio-1-5-261128",
    threeD: "hyper3d-gen2-260112",
    embedding: "skylark-embedding-vision-251215",
  };
  for (const [resource, model] of Object.entries(pinned)) {
    const full = parameters({ resource, model, prompt: "Test", text: "Test" });
    const saved = NodeHelpers.getNodeParameters(
      node.description.properties,
      full,
      false,
      false,
      { typeVersion: 2 },
      node.description,
    );
    assert.equal(saved.model, undefined);
    assert.equal(parameters(saved, 2).model, model);
  }
});

test("all model IDs survive n8n defaults, dispatch and output pairing", async (t) => {
  const fixtures = {
    text: ["/chat/completions", { prompt: "Hello" }, [chat]],
    image: [
      "/images/generations",
      { prompt: "Landscape" },
      [{ data: [{ url: "https://example.org/photo" }] }],
    ],
    video: ["/contents/generations/tasks", { prompt: "Portrait" }, [{ id: "cgt-video" }, video]],
    audio: [
      "/contents/generations",
      { prompt: "Waves" },
      [{ content: { audios: [{ url: "https://example.org/clip" }] } }],
    ],
    threeD: [
      "/contents/generations/tasks",
      { media: media(["image", "https://example.org/ref.png"]) },
      [{ id: "cgt-3d" }, threeD],
    ],
    embedding: ["/embeddings/multimodal", { text: "Hello" }, [{ data: { embedding: [0.1, 0.9] } }]],
  };
  for (const [resource, models] of Object.entries(catalog)) {
    for (const { value: model } of models)
      await t.test(model, async () => {
        const [endpoint, params, replies] = fixtures[resource];
        const wf = workflow({ resource, model, ...params }, replies);
        assert.equal(
          NodeHelpers.getNodeParametersIssues(
            node.description.properties,
            wf.ctx.getNode(),
            node.description,
          ),
          null,
        );
        const [data] = await wf.run();
        assert.equal(wf.calls[0].method, "POST");
        assert.equal(wf.calls[0].url, base + endpoint);
        assert.equal(wf.calls[0].body.model, model);
        assert.equal(wf.calls.length, replies.length);
        assert.equal(data.json.success, true);
        assert.deepEqual(data.pairedItem, { item: 0 });
        if (replies.length === 2) {
          assert.equal(wf.calls[1].url, base + endpoint + "/" + replies[0].id);
          assert.equal(wf.calls[1].method, "GET");
          assert.equal(wf.calls[1].body, undefined);
        }
      });
  }
});

test("existing workflows resolve the original defaults and custom endpoint IDs", async () => {
  assert.equal(parameters({ resource: "image" }, 1).model, "seedream-4-5-251128");
  assert.equal(parameters({ resource: "video" }, 1).model, "seedance-1-0-pro-fast-251015");
  assert.equal(parameters({ resource: "video" }, 1).duration, 3);
  assert.equal(parameters({ resource: "video", model: "custom", customModel: "ep-1" }, 1).duration, 3);
  assert.equal(parameters({ resource: "video", model: "dreamina-seedance-2-5-260628" }, 1).duration, 5);
  assert.equal(parameters({ resource: "text" }, 1).model, "seed-1-6-flash-250615");
  assert.equal(
    parameters({ resource: "text", operation: "createResponse" }, 1).model,
    "dola-seed-2-1-turbo-260628",
  );
  assert.equal(parameters({ resource: "text" }).model, "dola-seed-2-1-turbo-260628");
  const wf = workflow(
    { resource: "text", prompt: "Hi", model: "custom", customModel: " ep-001 " },
    [chat],
    { version: 1 },
  );
  await wf.run();
  assert.deepEqual(wf.calls[0].body, {
    model: "ep-001",
    messages: [
      { role: "system", content: "You are a helpful assistant. Be very brief and concise." },
      { role: "user", content: "Hi" },
    ],
    temperature: 0.7,
    max_tokens: 1024,
  });
  const bad = workflow({ resource: "image", prompt: "Hi", model: "custom", customModel: "   " });
  await assert.rejects(bad.run(), /model or endpoint ID/);
  assert.equal(bad.calls.length, 0);
});

test("model expressions do not require the custom and account selectors", () => {
  for (const version of [1, 2]) {
    for (const resource of Object.keys(catalog)) {
      const wf = workflow({ resource, model: "={{$json.model}}", prompt: "A tree", text: "Test" }, [], {
        version,
      });
      const params = wf.rows[0];
      assert.equal(params.customModel, undefined);
      assert.equal(params[resource + "AccountModel"], undefined);
      assert.equal(
        NodeHelpers.getNodeParametersIssues(
          node.description.properties,
          wf.ctx.getNode(),
          node.description,
        ),
        null,
      );
      if (resource === "video") {
        const visible = node.description.properties.filter(
          (field) =>
            field.name === "duration" &&
            NodeHelpers.displayParameter(params, field, wf.ctx.getNode(), node.description),
        );
        assert.equal(visible.length, 1);
      }
    }
  }
});

test("switching resources clears From Account values but keeps a selection across text operations", async () => {
  const previous = { model: "account", textAccountModel: "glm-5-4-261123" };
  const unchanged = parameters({ ...previous, resource: "text", operation: "createResponse" });
  assert.equal(unchanged.textAccountModel, previous.textAccountModel);
  for (const resource of Object.keys(catalog).filter((r) => r !== "text")) {
    const changed = workflow({ ...previous, resource, prompt: "hi" });
    assert.equal(changed.rows[0].textAccountModel, undefined);
    assert.equal(changed.rows[0][resource + "AccountModel"], "");
    await assert.rejects(changed.run(), /Choose a model/);
    assert.equal(changed.calls.length, 0);
  }
});

test("an empty account catalog is valid while a malformed list fails explicitly", async () => {
  assert.deepEqual(await workflow({ resource: "model" }, [{ data: [] }]).run(), []);
  assert.deepEqual(await workflow({ resource: "image" }, [{ data: [] }]).load(), []);
  for (const response of [{}, { data: [null] }, { data: [{}] }]) {
    await assert.rejects(workflow({ resource: "model" }, [response]).run(), /model list/);
  }
});

test("account versions missing domain and modality still appear in the correct picker", async () => {
  const groups = {
    image: ["seedream-4-0-20260415", "seedream-3-0-t2i-250415"],
    text: ["seed-sc-260628"],
    embedding: ["skylark-embedding-vision-250328"],
  };
  const data = Object.values(groups)
    .flat()
    .map((id) => ({ id }));
  data.push(
    { id: "seed-translation-250915" },
    { id: "unknown" },
    { id: "seedream-hidden", status: "Shutdown" },
  );
  const translations = await workflow({ resource: "text", operation: "translate" }, [{ data }]).load();
  assert.deepEqual(
    translations.map((m) => m.value),
    ["seed-translation-250915"],
  );
  const responses = await workflow({ resource: "text", operation: "createResponse" }, [{ data }]).load();
  assert.deepEqual(
    responses.map((m) => m.value),
    groups.text,
  );
  for (const resource of Object.keys(catalog)) {
    const menu = await workflow({ resource }, [{ data }]).load();
    assert.deepEqual(
      menu.map((entry) => entry.value),
      groups[resource] ?? [],
    );
  }
  const all = await workflow({ resource: "model" }, [{ data }]).run();
  assert.deepEqual(
    all.map((row) => row.json),
    data,
  );
});

test("From Account filters by domain or output modality and preserves exact IDs", async () => {
  const data = [
    { id: "latest", domain: "VLM", status: "Published" },
    { id: "old", domain: "LLM", status: "Retiring" },
    { id: "gone", domain: "VLM", status: "Shutdown" },
    { id: "new-video", modalities: { output_modalities: ["video", "audio"] } },
    { id: "speech", domain: "Audio", modalities: { output_modalities: ["audio", "video"] } },
    { id: "new-image", domain: "ImageGeneration" },
    { id: "new-embedding", domain: "Embedding" },
    { id: "3d", domain: "3DGeneration" },
    { id: "seedream-5-0-260128" },
  ];
  const wf = workflow(
    { resource: "text", model: "account", textAccountModel: "latest", prompt: "Hi" },
    [{ data }, chat],
    { region: "eu-west-1" },
  );
  assert.deepEqual(await wf.load(), [
    { name: "latest", value: "latest" },
    { name: "old (Retiring)", value: "old" },
  ]);
  await wf.run();
  assert.equal(wf.calls[0].url, "https://ark.eu-west.bytepluses.com/api/v3/models");
  assert.equal(wf.calls[1].url, "https://ark.eu-west.bytepluses.com/api/v3/chat/completions");
  assert.equal(wf.calls[1].body.model, "latest");
  for (const [resource, ids] of Object.entries({
    image: ["new-image", "seedream-5-0-260128"],
    video: ["new-video"],
    audio: ["speech"],
    embedding: ["new-embedding"],
    threeD: ["3d"],
  })) {
    assert.deepEqual(
      (await workflow({ resource }, [{ data }]).load()).map((m) => m.value),
      ids,
    );
  }
  const listing = workflow({ resource: "model" }, [{ data }]);
  const rows = await listing.run();
  assert.deepEqual(
    rows.map((item) => item.json),
    data,
  );
  assert.equal(listing.calls[0].url, base + "/models");
  assert.equal(listing.calls[0].method, "GET");
  assert.ok(rows.every((item) => item.pairedItem.item === 0));
  const credential = new BytePlusApi();
  assert.equal(credential.test.request.url, "/api/v3/models");
  assert.equal(credential.properties.find((field) => field.name === "region").default, "ap-southeast-1");
});

test("errors preserve item links and continueOnFail proceeds to the next input", async () => {
  const wf = workflow(
    [
      { resource: "text", prompt: "" },
      { resource: "text", prompt: "hello" },
      { resource: "text", prompt: "world" },
    ],
    [new Error("upstream unavailable"), chat],
    { continueOnFail: true },
  );
  const rows = await wf.run();
  assert.deepEqual(
    rows.map((item) => item.pairedItem.item),
    [0, 1, 2],
  );
  assert.match(rows[0].json.error, /prompt/i);
  assert.ok(rows[1].json.error);
  assert.equal(rows[2].json.answer, "ok");
  assert.equal(wf.calls[1].body.messages[0].content, "world");
});
