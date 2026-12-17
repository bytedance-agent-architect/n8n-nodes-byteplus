const { test } = require("node:test");
const assert = require("node:assert/strict");
const { NodeHelpers } = require("n8n-workflow");
const { node, workflow } = require("./helpers.cjs");

const prepare = (items, extra = {}) =>
  workflow({ resource: "threeD", operation: "prepareSeed3D", referenceViews: { items }, ...extra });
const front = { role: "front_view", kind: "file", fileName: "chair.png" };
const binary = { role: "front_view", kind: "binary", binaryField: "data" };

test("Seed3D Studio prepares a CLI file and attached image without a credential, HTTP or a task", async () => {
  const wf = prepare([binary]);
  const n = wf.ctx.getNode();
  assert.equal(
    NodeHelpers.displayParameter(n.parameters, node.description.credentials[0], n, node.description),
    false,
  );
  assert.equal(n.parameters.model, undefined);
  assert.equal(n.parameters.fileFormat, undefined);
  assert.equal(n.parameters.additionalOptions, undefined);
  wf.ctx.getCredentials = () => assert.fail("Export must not load the key");
  const [out] = await wf.run();
  assert.equal(out.json.status, "prepared");
  assert.equal(out.json.submitted, false);
  assert.equal(out.json.taskId, undefined);
  const { request } = out.json;
  assert.match(
    request.idempotency_key,
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
  );
  assert.deepEqual(request, {
    idempotency_key: request.idempotency_key,
    images: [{ kind: "file", path: "./front_view.png", role: "front_view" }],
    seed3d_v3: { geometry_quality: "low" },
  });
  assert.equal(out.binary.data.fileName, "model.json");
  assert.equal(out.binary.data.mimeType, "application/json");
  assert.deepEqual(JSON.parse(Buffer.from(out.binary.data.data, "base64").toString()), request);
  assert.equal(out.binary.front_view.fileName, "front_view.png");
  assert.equal(Buffer.from(out.binary.front_view.data, "base64").toString(), "data0");
  assert.notEqual((await wf.run())[0].json.request.idempotency_key, request.idempotency_key);
  assert.equal(wf.calls.length, 0);
  assert.equal(wf.downloads.length, 0);
});

test("Seed3D 3.0 supports all six views, five geometry levels, files and Studio IDs", async () => {
  const items = [
    front,
    { role: "back_view", kind: "asset", imageId: "img-123" },
    { role: "right_view", kind: "resource", imageId: "res-456" },
    ...["left", "top", "bottom"].map((name) => ({
      role: name + "_view",
      kind: "file",
      fileName: name + ".webp",
    })),
  ];
  for (const geometryQuality of ["low", "medium", "high", "xhigh", "ultra"]) {
    const wf = prepare(items, { geometryQuality, topicId: "topic-1" });
    const [out] = await wf.run();
    const { request } = out.json;
    assert.equal(request.seed3d_v3.geometry_quality, geometryQuality);
    assert.equal(request.topic_id, "topic-1");
    assert.equal(request.images.length, 6);
    assert.deepEqual(request.images[0], { role: "front_view", kind: "file", path: "./chair.png" });
    assert.deepEqual(request.images[1], { role: "back_view", kind: "asset", id: "img-123" });
    assert.deepEqual(request.images[2], { role: "right_view", kind: "resource", id: "res-456" });
    assert.equal(request.target_face_level, undefined);
    assert.deepEqual(Object.keys(out.binary), ["data"]);
    assert.equal(wf.calls.length, 0);
  }
});

test("invalid Seed3D views, files, IDs and quality fail before submission", async () => {
  for (const [items, error] of [
    [[], /1–6/],
    [Array(7).fill(front), /1–6/],
    [[{ ...front, role: "top_view" }], /front view/],
    [[front, front], /only once/],
    [[front, { ...front, role: "side_view" }], /supported/],
    [[front, { ...front, role: "left_view" }], /different file/],
    [[{ ...front, fileName: "../chair.png" }], /without a path/],
    [[{ ...front, fileName: "https://example.org/input.png" }], /without a path/],
    [[{ ...front, fileName: "chair.tiff" }], /PNG/],
    [[{ ...front, kind: "asset", imageId: "" }], /asset or resource ID/],
    [[{ ...binary, binaryField: "voice" }], /images/],
  ]) {
    const wf = prepare(items);
    await assert.rejects(wf.run(), error);
    assert.equal(wf.calls.length, 0);
  }
  for (const length of [0, 10 * 1024 * 1024 + 1]) {
    const wf = prepare([binary]);
    wf.ctx.helpers.getBinaryDataBuffer = async () => Buffer.alloc(length);
    await assert.rejects(wf.run(), /10 MiB/);
  }
  await assert.rejects(prepare([front], { geometryQuality: "invalid" }).run(), /geometry quality/);
});

test("the Studio family name cannot silently fall back to a Hyper3D task", async () => {
  const wf = workflow({
    resource: "threeD",
    model: "custom",
    customModel: "dola-seed3d-3-0",
    prompt: "Chair",
  });
  await assert.rejects(wf.run(), /Prepare Seed3D/);
  assert.equal(wf.calls.length, 0);
});
