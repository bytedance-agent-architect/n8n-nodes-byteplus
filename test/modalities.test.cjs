const { test } = require("node:test");
const assert = require("node:assert/strict");
const { workflow, media } = require("./helpers.cjs");

const chat = { resource: "text", prompt: "Classify" };
const reply = { id: "chat-123", choices: [{ message: { content: "ok" }, finish_reason: "stop" }] };
const audio = { resource: "audio", prompt: "Read the script" };
const clip1 = "https://example.org/a.wav";
const clip2 = "https://example.org/b.wav";
const video = "https://example.org/v.mp4";
const image = "https://example.org/a.png";
const audioResult = { content: { audios: [{ url: clip1 }, { url: clip2 }], video_url: video } };
const submitOnly = { waitForCompletion: false };

test("Responses flattens the JSON schema definition and supports multiple text content parts", async () => {
  const schema = {
    type: "object",
    properties: { ok: { type: "boolean" } },
    additionalProperties: false,
    required: ["ok"],
  };
  const content = [
    { type: "output_text", text: '{"ok":' },
    { type: "output_text", text: "true}" },
  ];
  const wf = workflow(
    { ...chat, operation: "createResponse", textFormat: "json_schema", jsonSchema: schema },
    [{ status: "completed", output: [{ type: "message", content }] }],
  );
  const [out] = await wf.run();
  assert.deepEqual(wf.calls[0].body.text.format, {
    type: "json_schema",
    schema,
    name: "answer",
    strict: true,
  });
  assert.equal(wf.calls[0].body.response_format, undefined);
  assert.deepEqual(out.json.structuredOutput, { ok: true });
});

test("n8n binary PDFs, audio and videos map to the correct Chat and Responses fields", async () => {
  const input = {
    ...chat,
    model: "seed-2-0-lite-260428",
    media: media(["file", "binary:pdf"], ["audio", "binary:voice"], ["video", "binary:video"]),
  };
  const pdf = { filename: "document.pdf", file_data: "data:application/pdf;base64,cGRmMA==" };
  const wf = workflow(input, [reply]);
  await wf.run();
  const content = wf.calls[0].body.messages[0].content;
  assert.deepEqual(content[0], { type: "file", file: pdf });
  assert.deepEqual(content[1], {
    type: "input_audio",
    input_audio: { format: "mp3", data: "dm9pY2Uw" },
  });
  assert.deepEqual(content[2], {
    type: "video_url",
    video_url: { url: "data:video/mp4;base64,dmlkZW8w" },
  });
  const responses = workflow({ ...input, operation: "createResponse" }, [{ output_text: "ok" }]);
  await responses.run();
  const parts = responses.calls[0].body.input[0].content;
  assert.deepEqual(parts[0], { type: "input_file", ...pdf });
  assert.deepEqual(parts[1], { type: "input_audio", audio_url: "data:audio/mpeg;base64,dm9pY2Uw" });
  assert.deepEqual(parts[2], { type: "input_video", video_url: "data:video/mp4;base64,dmlkZW8w" });
  await assert.rejects(workflow({ ...chat, media: media(["file", "binary:voice"]) }).run(), /PDF/);
});

test("chat sends supported attachment shapes, JSON Schema, thinking, and zero temperature", async () => {
  const schema = { type: "object", properties: { answer: { type: "string" } } };
  const wf = workflow(
    {
      ...chat,
      model: "seed-2-0-mini-260428",
      media: media(
        ["image", image],
        ["video", video],
        ["file", "file://file-1"],
        ["audio", "binary:voice"],
      ),
      textFormat: "json_schema",
      jsonSchema: JSON.stringify(schema),
      additionalOptions: {
        thinking: "enabled",
        reasoningEffort: "medium",
        maxCompletionTokens: 5000,
        temperature: 0,
        systemMessage: "Be clear",
      },
    },
    [{ choices: [{ message: { content: '{"answer":"A"}' } }] }],
  );
  const [out] = await wf.run();
  const request = wf.calls[0].body;
  assert.deepEqual(request.messages[0], { role: "system", content: "Be clear" });
  assert.deepEqual(request.messages[1].content, [
    { type: "image_url", image_url: { url: image } },
    { type: "video_url", video_url: { url: video } },
    { type: "file", file: { file_id: "file-1" } },
    { type: "input_audio", input_audio: { data: "dm9pY2Uw", format: "mp3" } },
    { type: "text", text: chat.prompt },
  ]);
  assert.deepEqual(request.thinking, { type: "enabled" });
  assert.equal(request.reasoning_effort, "medium");
  assert.equal(request.temperature, 0);
  assert.equal(request.max_tokens, undefined);
  assert.equal(request.max_completion_tokens, 5000);
  assert.deepEqual(request.response_format, {
    type: "json_schema",
    json_schema: { name: "answer", schema, strict: true },
  });
  assert.deepEqual(out.json.structuredOutput, { answer: "A" });
});

test("Responses uses input items, reasoning.effort, context and response-specific output shape", async () => {
  const wf = workflow(
    {
      ...chat,
      operation: "createResponse",
      previousResponseId: "resp-1",
      textFormat: "json_object",
      media: media(
        ["image", image],
        ["video", "file://file-v"],
        ["file", "https://example.org/document.pdf"],
      ),
      additionalOptions: { systemMessage: "Answer clearly", maxTokens: 4096, reasoningEffort: "low" },
    },
    [
      {
        id: "resp-2",
        status: "completed",
        output: [
          { type: "reasoning" },
          { type: "message", content: [{ type: "output_text", text: '{"ok":true}' }] },
        ],
      },
    ],
  );
  const [out] = await wf.run();
  const b = wf.calls[0].body;
  assert.match(wf.calls[0].url, /\/responses$/);
  assert.equal(b.messages, undefined);
  assert.equal(b.store, false);
  assert.equal(b.previous_response_id, "resp-1");
  assert.equal(b.instructions, "Answer clearly");
  assert.deepEqual(b.reasoning, { effort: "low" });
  assert.equal(b.max_output_tokens, 4096);
  assert.deepEqual(b.text, { format: { type: "json_object" } });
  assert.deepEqual(b.input[0].content, [
    { type: "input_image", image_url: image },
    { type: "input_video", file_id: "file-v" },
    { type: "input_file", file_url: "https://example.org/document.pdf" },
    { type: "input_text", text: "Classify\nReturn a JSON object." },
  ]);
  assert.equal(out.json.responseId, "resp-2");
  assert.deepEqual(out.json.structuredOutput, { ok: true });
});

test("functions return calls for downstream nodes without executing them", async () => {
  const fn = { name: "lookup", description: "Lookup", parameters: { type: "object", properties: {} } };
  const call = { id: "f", type: "function", function: { name: "lookup", arguments: "{}" } };
  const wf = workflow(
    {
      ...chat,
      additionalOptions: {
        functions: JSON.stringify([fn]),
        history: [{ role: "user", content: "prior" }],
      },
    },
    [{ choices: [{ message: { content: null, tool_calls: [call] } }] }],
  );
  const [result] = await wf.run();
  assert.deepEqual(wf.calls[0].body.tools, [{ type: "function", function: fn }]);
  assert.equal(wf.calls[0].body.messages[0].content, "prior");
  assert.deepEqual(result.json.toolCalls, [call]);
  assert.equal(result.json.answer, null);
  const other = workflow(
    {
      ...chat,
      operation: "createResponse",
      storeResponse: true,
      additionalOptions: { functions: [fn] },
    },
    [{ output: [{ type: "function_call", name: "lookup" }] }],
  );
  await other.run();
  assert.deepEqual(other.calls[0].body.tools, [{ ...fn, type: "function" }]);
  assert.equal(other.calls[0].body.store, true);
});

test("text-only models, incompatible options, broken JSON and empty answers are handled", async () => {
  for (const [overrides, pattern] of [
    [{ media: media(["audio", clip1]) }, /Lite or Mini/],
    [{ model: "deepseek-v4-pro-ga-260813", media: media(["image", image]) }, /visual/],
    [{ additionalOptions: { maxCompletionTokens: 400, maxTokens: 20 } }, /alternative/],
    [{ additionalOptions: { functions: "{}" } }, /array of objects/],
    [{ textFormat: "json_schema", jsonSchema: "{" }, /valid JSON/],
  ]) {
    const wf = workflow(
      { ...chat, model: "dola-seed-2-1-turbo-260628", operation: "answerQuestion", ...overrides },
      [],
      { raw: true },
    );
    await assert.rejects(wf.run(), pattern);
    assert.equal(wf.calls.length, 0);
  }
  await assert.rejects(workflow(chat, [{ choices: [] }]).run(), /no answer/);
  await assert.rejects(workflow(chat, [{ error: { message: "model denied" } }]).run(), /model denied/);
  const simple = workflow(chat, [reply]);
  await simple.run();
  assert.deepEqual(simple.calls[0].body, {
    model: "dola-seed-2-1-turbo-260628",
    messages: [{ role: "user", content: chat.prompt }],
  });
});

test("Separate Tracks keeps each URL with its type and description even when effects come first", async () => {
  const wf = workflow({ ...audio, operation: "separateTracks", audioSource: clip1 }, [
    {
      content: {
        audios: [
          { type: "sfx", description: "Ceramic clink", url: clip2 },
          { type: "bgm", description: "Missing download" },
          { type: "speaker", description: "Speech", url: clip1 },
        ],
      },
    },
  ]);
  const [out] = await wf.run();
  assert.deepEqual(out.json.tracks, [
    { type: "sfx", description: "Ceramic clink", url: clip2 },
    { type: "speaker", description: "Speech", url: clip1 },
  ]);
  assert.equal(out.json.audioUrl, clip2);
  assert.deepEqual(out.json.audioUrls, [clip2, clip1]);
});

test("Seed Audio supports references, separation, dubbed video, subtitles and sample rates", async () => {
  const ref = workflow(
    {
      ...audio,
      media: media(["audio", "speaker://a"], ["video", video]),
      audioFormat: "ogg_opus",
      additionalOptions: {
        sampleRate: 48000,
        loudnessRate: 0,
        pitchRate: -1,
        speechRate: 25,
        include: ["video_url", "subtitles.srt"],
      },
    },
    [audioResult],
  );
  const [out] = await ref.run();
  assert.deepEqual(ref.calls[0].body.audio_config, {
    sample_rate: 48000,
    loudness_rate: 0,
    pitch_rate: -1,
    speech_rate: 25,
  });
  assert.deepEqual(
    ref.calls[0].body.content.slice(1).map((p) => p.role),
    ["reference_audio", "reference_video"],
  );
  assert.deepEqual(out.json.audioUrls, [clip1, clip2]);
  const separate = workflow({ ...audio, operation: "separateTracks", audioSource: clip1 }, [
    audioResult,
  ]);
  await separate.run();
  assert.equal(separate.calls[0].body.content[1].role, "separate_audio");
  const dub = workflow(
    {
      ...audio,
      operation: "dubVideo",
      videoSource: video,
      targetLanguage: "es-MX",
      subtitleUrl: "https://example.org/script.srt",
    },
    [audioResult],
  );
  const [dubbed] = await dub.run();
  assert.equal(dubbed.json.videoUrl, video);
  const body = dub.calls[0].body;
  assert.deepEqual(body.content, [
    { type: "video_url", video_url: { url: video }, role: "dubbing_video" },
  ]);
  assert.deepEqual(body.include, ["video_url"]);
  assert.deepEqual(body.dubbing_config, {
    target_language: "es-MX",
    dialogue_enhancement: "off",
    custom_subtitle: { format: "srt", url: "https://example.org/script.srt" },
  });
  await assert.rejects(
    workflow({ ...audio, media: media(["image", image], ["audio", clip1]) }).run(),
    /one image/,
  );
  await assert.rejects(
    workflow({ ...audio, audioFormat: "ogg_opus", additionalOptions: { sampleRate: 44100 } }).run(),
    /48000/,
  );
  await assert.rejects(
    workflow({ ...audio, additionalOptions: { include: ["video_url"] } }).run(),
    /video input/,
  );
});

test("Skylark accepts mixed inputs and sparse text, normalizing object and array results", async () => {
  const input = { resource: "embedding", text: "Photo" };
  const mix = workflow(
    {
      ...input,
      media: media(["image", image], ["video", video]),
      additionalOptions: { dimensions: 1024, instructions: "index", encodingFormat: "base64" },
    },
    [{ data: { embedding: "YWJj" } }],
  );
  const [result] = await mix.run();
  assert.deepEqual(mix.calls[0].body, {
    model: "skylark-embedding-vision-251215",
    dimensions: 1024,
    instructions: "index",
    encoding_format: "base64",
    input: [
      { type: "text", text: "Photo" },
      { type: "image_url", image_url: { url: image } },
      { type: "video_url", video_url: { url: video } },
    ],
  });
  assert.equal(result.json.embedding, "YWJj");
  const sparse = [{ index: 2, value: 0.9 }];
  const text = workflow({ ...input, additionalOptions: { sparseEmbedding: true } }, [
    { data: [{ embedding: [0.1], sparse_embedding: sparse }] },
  ]);
  const [out] = await text.run();
  assert.deepEqual(text.calls[0].body.sparse_embedding, { type: "enabled" });
  assert.deepEqual(out.json.sparseEmbedding, sparse);
  await assert.rejects(
    workflow({
      ...input,
      media: media(["image", image]),
      additionalOptions: { sparseEmbedding: true },
    }).run(),
    /text-only/,
  );
  await assert.rejects(workflow({ resource: "embedding" }).run(), /Supply/);
});

test("3D providers use model-specific commands, bounds, and task responses", async () => {
  const input = { resource: "threeD", fileFormat: "glb" };
  const wf = workflow(
    {
      ...input,
      prompt: "A chair",
      additionalOptions: { ...submitOnly, seed: 0, meshMode: "Raw", faceCount: 400000, material: "PBR" },
    },
    [{ id: "cgt-mesh" }],
  );
  await wf.run();
  assert.equal(
    wf.calls[0].body.content[0].text,
    "A chair --fileformat glb --material PBR --mesh_mode Raw --quality_override 400000",
  );
  assert.equal(wf.calls[0].body.seed, 0);
  const hitem = {
    ...input,
    model: "hitem3d-2-0-251223",
    media: media(["image", image], ["image", image]),
  };
  const two = workflow(
    {
      ...hitem,
      additionalOptions: {
        ...submitOnly,
        hitemResolution: "1536pro",
        viewMask: "1010",
        includeTextures: false,
        faceCount: 2000000,
      },
    },
    [{ id: "cgt-two" }],
  );
  await two.run();
  assert.equal(
    two.calls[0].body.content[0].text,
    "--fileformat 2 --resolution 1536pro --request_type 1 --multi_images_bit 1010 --face 2000000",
  );
  const query = workflow({ resource: "threeD", operation: "get3DTask", taskId: "cgt-two" }, [
    { status: "succeeded", content: { file_url: "https://example.org/result.zip" } },
  ]);
  assert.equal((await query.run())[0].json.fileUrl, "https://example.org/result.zip");
  assert.equal(query.calls[0].method, "GET");
  await assert.rejects(workflow({ ...hitem, media: {} }).run(), /Hitem3D/);
  await assert.rejects(
    workflow({ ...hitem, additionalOptions: { viewMask: "1110" } }).run(),
    /four bits/,
  );
  await assert.rejects(
    workflow({ ...input, prompt: "chair", additionalOptions: { faceCount: 400000 } }).run(),
    /face count/,
  );
});

test("Seed Audio accepts TOS videos and SRT files and rejects embedded video sources", async () => {
  const dub = {
    ...audio,
    operation: "dubVideo",
    videoSource: "tos://bucket/clip.mp4",
    subtitleUrl: "tos://bucket/target.srt",
  };
  const wf = workflow(dub, [audioResult]);
  await wf.run();
  assert.equal(wf.calls[0].body.content[0].video_url.url, dub.videoSource);
  assert.equal(wf.calls[0].body.dubbing_config.custom_subtitle.url, dub.subtitleUrl);
  for (const params of [
    { ...dub, videoSource: "binary:video" },
    { ...dub, subtitleUrl: "file://id" },
    { ...audio, media: media(["video", "data:video/mp4;base64,QQ=="]) },
    { ...audio, media: media(["video", "asset://id"]) },
  ]) {
    const invalid = workflow(params);
    await assert.rejects(invalid.run(), /tos:\/\//);
    assert.equal(invalid.calls.length, 0);
  }
});

test("GLM 5.4 and 5.3 Flash reject disabled thinking even through account and custom selectors", async () => {
  for (const model of ["glm-5-4-261123", "glm-5-3-flash-260828"]) {
    for (const selection of [
      { model: "account", textAccountModel: model },
      { model: "custom", customModel: model },
    ]) {
      const wf = workflow({ ...chat, ...selection, additionalOptions: { thinking: "disabled" } });
      await assert.rejects(wf.run(), /requires thinking/);
      assert.equal(wf.calls.length, 0);
    }
    const ok = workflow({ ...chat, model }, [reply]);
    await ok.run();
    assert.equal(ok.calls[0].body.thinking, undefined);
  }
});
