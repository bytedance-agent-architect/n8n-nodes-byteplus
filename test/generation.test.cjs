const { test } = require("node:test");
const assert = require("node:assert/strict");
const { getEventListeners } = require("node:events");
const { NodeOperationError } = require("n8n-workflow");
const { workflow, media } = require("./helpers.cjs");

const image = { resource: "image", prompt: "Mountain" };
const imageReply = { data: [{ url: "https://example.org/0.png" }] };
const video = { resource: "video", prompt: "A sunrise" };
const created = { id: "cgt-001" };
const completed = {
  status: "succeeded",
  content: { video_url: "https://example.org/out.mp4", last_frame_url: "https://example.org/last.jpg" },
};
const first = "https://example.org/first.png";
const last = "https://example.org/last.png";

test("Seedream preserves all five original reference fields and returns multiple binaries", async () => {
  const wf = workflow(
    {
      ...image,
      image: " " + first + " ",
      image2: "",
      image3: "binary:input",
      image4: "  ",
      image5: last,
      media: media(["image", "https://example.org/six.png"]),
      additionalOptions: { responseFormat: "b64_json", watermark: true, background: "transparent" },
    },
    [
      {
        data: [
          { b64_json: "YWJj", output_format: "png" },
          { b64_json: "ZA==", output_format: "png" },
        ],
      },
    ],
  );
  const [result] = await wf.run();
  assert.deepEqual(wf.calls[0].body, {
    model: "dola-seedream-5-5-261028",
    prompt: image.prompt,
    size: "2K",
    response_format: "b64_json",
    image: [first, "data:image/png;base64,aW5wdXQw", last, "https://example.org/six.png"],
    watermark: true,
    background: "transparent",
    output_format: "png",
  });
  assert.equal(result.json.referenceImageCount, 4);
  assert.equal(result.json.imageCount, 2);
  assert.equal(result.binary.data.data, "YWJj");
  assert.equal(result.binary.data_2.data, "ZA==");
  assert.equal(wf.downloads.length, 0);
});

test("Seedream 4.5 keeps its single-reference shape and binary preview in v1", async () => {
  const wf = workflow({ ...image, image2: first }, [imageReply], { version: 1 });
  const [result] = await wf.run();
  assert.equal(wf.calls[0].body.image, first);
  assert.equal(wf.calls[0].body.stream, false);
  assert.equal(wf.calls[0].body.watermark, false);
  assert.equal(wf.downloads[0].url, imageReply.data[0].url);
  assert.equal(result.json.imageUrl, imageReply.data[0].url);
  assert.equal(result.binary.data.mimeType, "image/png");
});

test("Seedream 5.5 layer mode preserves layer metadata and works without a prompt", async () => {
  const reply = {
    data: [{ url: first }, { url: last, z_index: 1, text_recognition: { text: "Hello" } }],
  };
  const wf = workflow(
    {
      resource: "image",
      image: first,
      imageMode: "layers",
      size: "auto",
      maxLayerImages: 100,
      textRecognition: true,
      additionalOptions: { downloadImages: false },
    },
    [reply],
  );
  const [result] = await wf.run();
  assert.deepEqual(wf.calls[0].body, {
    model: "dola-seedream-5-5-261028",
    image: first,
    size: "auto",
    response_format: "url",
    watermark: false,
    layer_decomposition: true,
    layer_decomposition_options: { max_images: 100, text_recognition: true },
  });
  assert.deepEqual(result.json.imageUrls, [first, last]);
  assert.equal(result.json.rawResponse.data[1].text_recognition.text, "Hello");
  assert.equal(result.json.layers[1].textRecognition.text, "Hello");
  assert.equal(result.json.layers[1].binaryProperty, null);
  assert.equal(wf.downloads.length, 0);
  const pro = workflow(
    { ...image, model: "dola-seedream-5-0-pro-260628", imageMode: "layers", image: first },
    [reply],
  );
  await pro.run();
  assert.equal(pro.calls[0].body.layer_decomposition, true);
  assert.equal(pro.calls[0].body.layer_decomposition_options, undefined);
  const custom = workflow(
    { ...image, model: "custom", customModel: "ep-1", imageMode: "layers", image: first },
    [reply],
  );
  await custom.run();
  assert.equal(custom.calls[0].body.layer_decomposition_options, undefined);
  await assert.rejects(
    workflow({
      ...image,
      model: "account",
      imageAccountModel: "dola-seedream-5-0-pro-260628",
      imageMode: "layers",
      image: first,
      textRecognition: true,
    }).run(),
    /require Seedream 5.5/,
  );
});

test("layer positions stay linked to the right binary after a missing image or an expired URL", async () => {
  const wf = workflow(
    { ...image, imageMode: "layers", image: first },
    [
      {
        data: [
          { url: first, z_index: 0, size: "1024x1024", background: "opaque" },
          { error: { message: "Unavailable" } },
          { url: last, z_index: 2, description: "Blue cup" },
          {
            b64_json: "Y3Vw",
            name: "Yellow cup",
            z_index: 3,
            size: "1192x880",
            background: "transparent",
            bounding_box: { absolute: [458, 377, 1019, 791] },
          },
        ],
      },
    ],
    {
      download: ({ url }) => {
        if (url === last) throw new Error("Expired");
        return { body: Buffer.from("base") };
      },
    },
  );
  const [{ json, binary }] = await wf.run();
  assert.equal(json.partial, true);
  assert.deepEqual(
    json.layers.map((layer) => [layer.zIndex, layer.binaryProperty, layer.url]),
    [
      [0, "data", first],
      [2, null, last],
      [3, "data_2", null],
    ],
  );
  assert.equal(json.layers[1].description, "Blue cup");
  const cup = json.layers[2];
  assert.equal(cup.name, "Yellow cup");
  assert.equal(cup.background, "transparent");
  assert.equal(cup.size, "1192x880");
  assert.deepEqual(cup.boundingBox.absolute, [458, 377, 1019, 791]);
  assert.equal(binary[cup.binaryProperty].data, "Y3Vw");
  assert.equal(cup.b64_json, undefined);
});

test("sequences send only supported options, preserving partial results and failed downloads", async () => {
  const result = { data: [{ url: first }, { url: last }, { error: { message: "Not available" } }] };
  const wf = workflow(
    { ...image, model: "seedream-5-0-lite-260128", size: "3K", imageMode: "sequence", maxImages: 3 },
    [result],
    {
      download: (opts) => {
        if (opts.url === last) throw new Error("expired");
        return { body: Buffer.from("ok"), headers: { "content-type": "image/jpeg; charset=binary" } };
      },
    },
  );
  const [out] = await wf.run();
  assert.equal(wf.calls[0].body.sequential_image_generation, "auto");
  assert.deepEqual(wf.calls[0].body.sequential_image_generation_options, { max_images: 3 });
  assert.equal(out.binary.data.mimeType, "image/jpeg");
  assert.equal(out.json.warnings.length, 1);
  assert.equal(out.json.partial, true);
  assert.deepEqual(out.json.imageUrls, [first, last]);
  await assert.rejects(
    workflow(image, [{ data: [{ error: { message: "failed to render" } }] }]).run(),
    /failed to render/,
  );
});

test("image validation rejects unsupported modes, sizes and reference counts before submission", async () => {
  const cases = [
    [{ imageMode: "layers" }, /exactly one/i],
    [{ imageMode: "sequence" }, /Sequences/],
    [{ size: "4K" }, /Size/],
    [{ size: "custom", dimensions: "512x512" }, /Size/],
    [{ imageMode: "sequence", model: "seedream-4-5-251128", image: first, maxImages: 15 }, /15/],
    [{ additionalOptions: { background: "transparent", outputFormat: "jpeg" } }, /PNG/],
    [
      { model: "dola-seedream-5-0-flash-260915", additionalOptions: { background: "transparent" } },
      /transparent PNG/,
    ],
    [{ media: media(...Array.from({ length: 11 }, () => ["image", first])) }, /10 reference/],
  ];
  for (const [params, error] of cases) {
    const wf = workflow({ ...image, ...params });
    await assert.rejects(wf.run(), error);
    assert.equal(wf.calls.length, 0);
  }
  const valid = workflow({ ...image, size: "custom", dimensions: "3840x2160" }, [imageReply]);
  await valid.run();
  assert.equal(valid.calls[0].body.size, "3840x2160");
});

test("Seedance 2.5 frames keep the first frame aspect ratio and support 4K and MOV", async () => {
  const wf = workflow(
    {
      ...video,
      imageUrl: first,
      lastFrameImageUrl: last,
      aspectRatio: "16:9",
      resolution: "4k",
      duration: 30,
      generateAudio: true,
      additionalOptions: { returnLastFrame: true, seed: 0, outputFormat: "mov" },
    },
    [created, completed],
  );
  const [result] = await wf.run();
  assert.deepEqual(wf.calls[0].body, {
    model: "dreamina-seedance-2-5-260628",
    watermark: false,
    seed: 0,
    return_last_frame: true,
    output_format: "mov",
    generate_audio: true,
    resolution: "4k",
    ratio: "adaptive",
    duration: 30,
    content: [
      { type: "text", text: video.prompt },
      { type: "image_url", image_url: { url: first }, role: "first_frame" },
      { type: "image_url", image_url: { url: last }, role: "last_frame" },
    ],
  });
  assert.equal(result.json.videoUrl, completed.content.video_url);
  assert.equal(result.json.lastFrameUrl, completed.content.last_frame_url);
  assert.equal(result.json.status, "completed");
  assert.equal(result.json.referenceImageUrl, first);
});

test("Seedance hides duration, aspect ratio and resolution only when the selected mode sets them", () => {
  const params = {
    ...video,
    model: "dreamina-seedance-2-5-260628",
    duration: 6,
    aspectRatio: "1:1",
    resolution: "1080p",
  };
  for (const version of [1, 2]) {
    const fields = (values) => workflow({ ...params, ...values }, [], { version }).rows[0];
    const edit = fields({ referenceTask: "edit" });
    assert.equal(edit.duration, undefined);
    assert.equal(edit.aspectRatio, undefined);
    assert.equal(edit.resolution, "1080p");
    const extend = fields({ referenceTask: "extend" });
    assert.equal(extend.duration, 6);
    assert.equal(extend.aspectRatio, undefined);
    const draft = fields({ draft: true });
    assert.equal(draft.resolution, undefined);
    assert.equal(draft.aspectRatio, "1:1");
    assert.equal(draft.duration, 6);
  }
});

test("omni references handle audio, video editing and extension", async () => {
  const refs = media(["image", first], ["video", "asset://video"], ["audio", "asset://sound"]);
  for (const task of ["edit", "extend", "reference"]) {
    const wf = workflow(
      {
        ...video,
        referenceTask: task,
        media: refs,
        duration: 12,
        aspectRatio: "9:16",
        additionalOptions: { waitForCompletion: false },
      },
      [created],
    );
    const [result] = await wf.run();
    const body = wf.calls[0].body;
    assert.deepEqual(
      body.content.slice(1).map((p) => p.role),
      ["reference_image", "reference_video", "reference_audio"],
    );
    assert.equal(body.omni_reference_task_type, task);
    assert.equal(body.duration, task === "edit" ? -1 : 12);
    assert.equal(body.ratio, task === "reference" ? "9:16" : "adaptive");
    assert.equal(result.json.taskId, created.id);
    assert.equal(result.json.completed, false);
    assert.equal(wf.calls.length, 1);
  }
  const wf = workflow({ ...video, prompt: "", media: media(["audio", "asset://sound"]) }, [
    created,
    completed,
  ]);
  await wf.run();
  assert.deepEqual(wf.calls[0].body.content, [
    { type: "audio_url", audio_url: { url: "asset://sound" }, role: "reference_audio" },
  ]);
});

test("draft and final rendering do not repeat inherited parameters", async () => {
  const draft = workflow({ ...video, draft: true }, [created, completed]);
  await draft.run();
  assert.equal(draft.calls[0].body.resolution, "480p");
  assert.equal(draft.calls[0].body.draft, true);
  const render = workflow(
    { ...video, operation: "finalizeDraft", draftTaskId: created.id, finalResolution: "4k" },
    [created, completed],
  );
  await render.run();
  assert.deepEqual(render.calls[0].body, {
    model: "dreamina-seedance-2-5-260628",
    content: [{ type: "draft_task", draft_task: { id: created.id } }],
    resolution: "4k",
    watermark: false,
  });
});

test("video restrictions apply before a task can be created", async () => {
  const cases = [
    [{ model: "seedance-1-5-pro-251215", durationSeedance15: 5 }, /retired/],
    [
      { model: "seedance-1-0-pro-fast-251015", imageUrl: first, lastFrameImageUrl: last },
      /only a first frame/,
    ],
    [{ lastFrameImageUrl: last }, /requires a first/],
    [{ imageUrl: first, media: media(["audio", "asset://audio"]) }, /cannot be combined/],
    [
      { model: "dreamina-seedance-2-0-fast-260128", media: media(["audio", "asset://audio"]) },
      /require an image or video/,
    ],
    [{ model: "dreamina-seedance-2-0-260128", duration: 16 }, /15/],
    [{ model: "dreamina-seedance-2-5-flash-261115", resolution: "1080p" }, /resolution/],
    [{ referenceTask: "edit", media: media(["image", first]) }, /reference video/],
    [{ additionalOptions: { pollInterval: -1 } }, /poll interval/],
  ];
  for (const [params, reason] of cases) {
    const wf = workflow({ ...video, operation: "generateVideo", ...params }, [], { raw: true });
    if (!params.model) wf.rows[0].model = "dreamina-seedance-2-5-260628";
    await assert.rejects(wf.run(), reason);
    assert.equal(wf.calls.length, 0);
  }
});

test("terminal and malformed task states never trigger another poll or a false success", async () => {
  for (const status of [
    "failed",
    "error",
    "canceled",
    "cancelled",
    "expired",
    "unexpected",
    undefined,
  ]) {
    const wf = workflow(video, [created, { status }]);
    await assert.rejects(wf.run(), /cgt-001/);
    assert.equal(wf.calls.length, 2);
  }
  await assert.rejects(
    workflow(video, [created, { status: "failed", error: { message: "quota exceeded" } }]).run(),
    /quota exceeded/,
  );
  await assert.rejects(workflow(video, [created, { status: "succeeded" }]).run(), /No video URL/);
  await assert.rejects(workflow(video, [{}]).run(), /task ID/);
  const wf = workflow({ resource: "video", operation: "getVideoTask", taskId: "../models" });
  await assert.rejects(wf.run(), /task ID/);
  assert.equal(wf.calls.length, 0);
});

test("Get Task can check a running task without re-submitting or polling", async () => {
  const wf = workflow({ resource: "video", operation: "getVideoTask", taskId: created.id }, [
    { status: "running" },
  ]);
  const [out] = await wf.run();
  assert.equal(wf.calls[0].method, "GET");
  assert.equal(out.json.completed, false);
  assert.equal(out.json.status, "running");
  assert.equal(wf.calls.length, 1);
});

test("Get Task returns the model and task IDs needed to finalize a completed draft", async () => {
  const model = "dreamina-seedance-2-5-260628";
  const get = { resource: "video", operation: "getVideoTask", taskId: created.id };
  const usage = { completion_tokens: 38800, total_tokens: 38800 };
  const [preview] = await workflow(get, [{ ...completed, draft: true, model, usage }]).run();
  assert.equal(preview.json.draftModelId, model);
  assert.deepEqual(preview.json.usage, usage);
  const render = workflow(
    {
      resource: "video",
      operation: "finalizeDraft",
      draftTaskId: preview.json.taskId,
      draftModelId: preview.json.draftModelId,
    },
    [{ id: "cgt-final" }, { ...completed, draft: false, model, draft_task_id: created.id }],
  );
  const [final] = await render.run();
  assert.deepEqual(render.calls[0].body.content, [
    { type: "draft_task", draft_task: { id: "cgt-001" } },
  ]);
  assert.equal(final.json.draftModelId, undefined);
  assert.equal(final.json.taskId, "cgt-final");
});

test("the max wait returns the last known state without a late status request", async () => {
  const wf = workflow(
    {
      ...video,
      additionalOptions: {
        maxWaitTime: 1,
        pollInterval: 30,
        callbackUrl: "https://example.org/completion",
      },
    },
    [created, { status: "queued" }],
  );
  const [out] = await wf.run();
  assert.equal(wf.calls.length, 2);
  assert.equal(wf.calls[0].body.callback_url, "https://example.org/completion");
  assert.equal(out.json.status, "queued");
  assert.equal(out.json.completed, false);
  assert.equal(out.json.taskId, created.id);
});

test("a failed poll reports the ID needed for Get Task without creating another job", async () => {
  const wf = workflow(video, [created, new Error("service unavailable")]);
  await assert.rejects(wf.run(), /cgt-001.*Get Task/);
  assert.deepEqual(
    wf.calls.map((call) => call.method),
    ["POST", "GET"],
  );
});

test("cancellation interrupts the poll delay even with Continue On Fail", async () => {
  const controller = new AbortController();
  const wf = workflow(video, [created, { status: "running" }], {
    signal: controller.signal,
    continueOnFail: true,
  });
  const running = wf.run();
  setImmediate(() => controller.abort(new Error("Canceled by user")));
  await assert.rejects(running, /Canceled by user/);
  assert.equal(getEventListeners(controller.signal, "abort").length, 0);
  assert.equal(wf.calls.length, 2);
  assert.equal(wf.calls[1].abortSignal, controller.signal);
  const stopped = workflow(video, [], { signal: controller.signal });
  await assert.rejects(stopped.run(), /Canceled by user/);
  assert.equal(stopped.calls.length, 0);
});

test("a completed poll releases the execution signal and submits only once", async () => {
  const { signal } = new AbortController();
  const wf = workflow(
    { ...video, additionalOptions: { pollInterval: 1 } },
    [created, { status: "running" }, completed],
    { signal },
  );
  const [result] = await wf.run();
  assert.equal(result.json.videoUrl, completed.content.video_url);
  assert.deepEqual(
    wf.calls.map((call) => call.method),
    ["POST", "GET", "GET"],
  );
  assert.equal(getEventListeners(signal, "abort").length, 0);
});

test("unexpected credential failures have n8n item context", async () => {
  const wf = workflow(image);
  wf.ctx.getCredentials = async () => {
    throw new Error("Missing account credential");
  };
  await assert.rejects(wf.run(), (error) => {
    assert.ok(error instanceof NodeOperationError);
    assert.equal(error.context.itemIndex, 0);
    assert.match(error.message, /Missing account credential/);
    return true;
  });
  assert.equal(wf.calls.length, 0);
});

test("the first usable binary is always data after an API or download failure", async () => {
  const wf = workflow(
    image,
    [
      {
        data: [
          { error: { message: "unavailable" } },
          { url: first },
          { url: last },
          { b64_json: "cGlj" },
        ],
      },
    ],
    {
      download: (opts) => {
        if (opts.url === first) throw Error("expired");
        return { body: Buffer.from("last"), headers: { "content-type": "image/png" } };
      },
    },
  );
  const [out] = await wf.run();
  assert.equal(out.json.partial, true);
  assert.match(out.json.warnings[0], /image 2/);
  assert.deepEqual(Object.keys(out.binary), ["data", "data_2"]);
  assert.equal(out.binary.data.data, Buffer.from("last").toString("base64"));
  assert.equal(out.binary.data_2.data, "cGlj");
});

test("custom Seedance endpoints apply the selected family's limits and retain the draft endpoint", async () => {
  const params = {
    ...video,
    model: "custom",
    customModel: "ep-25",
    videoFamily: "2.5",
    imageUrl: first,
    generateAudio: false,
  };
  const draft = workflow({ ...params, draft: true }, [created, completed]);
  const [preview] = await draft.run();
  assert.equal(draft.calls[0].body.ratio, "adaptive");
  assert.equal(draft.calls[0].body.model, "ep-25");
  assert.equal(draft.calls[0].body.generate_audio, false);
  const render = workflow(
    {
      resource: "video",
      operation: "finalizeDraft",
      draftTaskId: preview.json.taskId,
      draftModelId: preview.json.draftModelId,
    },
    [created, completed],
  );
  await render.run();
  assert.equal(render.calls[0].body.model, "ep-25");
  assert.equal(render.calls[0].body.generate_audio, undefined);
  const full = workflow({ ...params, resolution: "4k" }, [created, completed]);
  await full.run();
  assert.equal(full.calls[0].body.resolution, "4k");
  await assert.rejects(
    workflow({ ...params, videoFamily: "2.5-flash", resolution: "4k" }).run(),
    /resolution/,
  );
  await assert.rejects(
    workflow({
      ...params,
      operation: "finalizeDraft",
      draftTaskId: "cgt-1",
      draftModelId: "dreamina-seedance-2-0-260128",
    }).run(),
    /model or endpoint ID/,
  );
});

test("Seedance only accepts hosted videos or asset IDs as video references", async () => {
  for (const source of ["binary:video", "data:video/mp4;base64,YQ==", "tos://bucket/path.mp4"]) {
    const wf = workflow({ ...video, media: media(["video", source]) });
    await assert.rejects(wf.run(), /asset:\/\//);
    assert.equal(wf.calls.length, 0);
  }
  const wf = workflow({ ...video, media: media(["video", "https://example.org/reference.mp4"]) }, [
    created,
    completed,
  ]);
  await wf.run();
  assert.equal(wf.calls[0].body.content[1].role, "reference_video");
});
