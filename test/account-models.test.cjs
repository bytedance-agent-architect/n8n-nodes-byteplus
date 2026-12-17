const { test } = require("node:test");
const assert = require("node:assert/strict");
const { NodeHelpers } = require("n8n-workflow");
const { node, parameters, workflow, media } = require("./helpers.cjs");

const translationID = "seed-translation-250915";
const translation = { resource: "text", operation: "translate", translationText: "你好" };
const translated = {
  model: translationID,
  status: "completed",
  output: [{ type: "message", content: [{ type: "output_text", text: "Hello" }] }],
};

test("Seed Translation sends only input_text and translation options on the Responses API", async () => {
  for (const version of [1, 2]) {
    const wf = workflow(
      {
        ...translation,
        translationSource: "zh",
        prompt: "ignored",
        storeResponse: true,
        additionalOptions: { temperature: 1 },
      },
      [translated],
      { version },
    );
    const [out] = await wf.run();
    assert.equal(wf.rows[0].model, translationID);
    assert.equal(wf.rows[0].storeResponse, undefined);
    assert.equal(wf.rows[0].additionalOptions, undefined);
    assert.equal(wf.rows[0].prompt, undefined);
    assert.equal(
      NodeHelpers.getNodeParametersIssues(
        node.description.properties,
        wf.ctx.getNode(),
        node.description,
      ),
      null,
    );
    assert.equal(wf.calls[0].url, "https://ark.ap-southeast.bytepluses.com/api/v3/responses");
    assert.deepEqual(wf.calls[0].body, {
      model: translationID,
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: "你好",
              translation_options: { source_language: "zh", target_language: "en" },
            },
          ],
        },
      ],
    });
    assert.equal(out.json.answer, "Hello");
    assert.equal(out.json.model, translationID);
    assert.equal(out.json.finishReason, "completed");
  }
});

test("automatic translation omits the source and supports account and endpoint IDs", async () => {
  for (const [values, id] of [
    [
      { model: "account", translationAccountModel: translationID, textAccountModel: "seed-sc-260628" },
      translationID,
    ],
    [{ model: "custom", customModel: "ep-translation" }, "ep-translation"],
  ]) {
    const wf = workflow({ ...translation, ...values, translationTarget: "zh-Hant" }, [translated]);
    assert.equal(wf.rows[0].textAccountModel, undefined);
    await wf.run();
    assert.equal(wf.calls[0].body.model, id);
    assert.deepEqual(wf.calls[0].body.input[0].content[0].translation_options, {
      target_language: "zh-Hant",
    });
  }
  const chat = parameters({
    ...translation,
    model: "account",
    translationAccountModel: translationID,
    operation: "answerQuestion",
  });
  assert.equal(chat.translationAccountModel, undefined);
  assert.equal(chat.textAccountModel, "");
  assert.equal(chat.translationSource, undefined);
});

test("prevent incompatible translation calls before sending a request", async () => {
  for (const [params, reason] of [
    [{ ...translation, translationText: "  " }, /text to translate/],
    [{ ...translation, translationSource: "xx" }, /language/],
    [{ ...translation, translationTarget: "auto" }, /language/],
    [{ ...translation, model: "custom", customModel: "seed-sc-260628" }, /Seed Translation/],
    [
      {
        resource: "text",
        operation: "answerQuestion",
        model: "custom",
        customModel: translationID,
        prompt: "test",
      },
      /Translate/,
    ],
    [
      {
        resource: "text",
        operation: "createResponse",
        model: "account",
        textAccountModel: translationID,
        prompt: "test",
      },
      /Translate/,
    ],
  ]) {
    const wf = workflow(params);
    await assert.rejects(wf.run(), reason);
    assert.equal(wf.calls.length, 0);
  }
});

const normal26 = "dreamina-seedance-2-6-261215";
const flash26 = "dreamina-seedance-2-6-flash-261215";
const clip = {
  resource: "video",
  model: "account",
  prompt: "A ball",
  duration: 4,
  additionalOptions: { waitForCompletion: false },
};
test("Seedance 2.6 account versions respect the published resolution tiers and reject drafts", async () => {
  for (const [videoAccountModel, resolution] of [
    [normal26, "480p"],
    [flash26, "480p"],
    [flash26, "4k"],
  ]) {
    const wf = workflow({ ...clip, videoAccountModel, resolution });
    await assert.rejects(wf.run(), /720p/);
    assert.equal(wf.calls.length, 0);
  }
  for (const [videoAccountModel, resolution] of [
    [normal26, "4k"],
    [flash26, "1080p"],
    [flash26, "720p"],
  ]) {
    const wf = workflow({ ...clip, videoAccountModel, resolution }, [{ id: "cgt-example" }]);
    await wf.run();
    assert.equal(wf.calls[0].body.model, videoAccountModel);
    assert.equal(wf.calls[0].body.resolution, resolution);
    assert.equal(wf.calls[0].body.generate_audio, false);
    assert.equal(wf.rows[0].draft, undefined);
  }
  const draft = workflow({ ...clip, model: "custom", customModel: normal26, draft: true });
  await assert.rejects(draft.run(), /Draft mode/);
  assert.equal(draft.calls.length, 0);
  const finalize = workflow({
    resource: "video",
    operation: "finalizeDraft",
    draftModelId: flash26,
    draftTaskId: "cgt-123",
  });
  await assert.rejects(finalize.run(), /2\.5/);
  assert.equal(finalize.calls.length, 0);
});

test("Skylark 250328 accepts a single image and text and rejects newer features", async () => {
  const values = {
    resource: "embedding",
    model: "account",
    embeddingAccountModel: "skylark-embedding-vision-250328",
    text: "A cup",
  };
  const image = ["image", "https://example.org/cup.jpg"];
  for (const [extra, reason] of [
    [{ media: media(image, image) }, /at most one image/],
    [{ media: media(["video", "https://example.org/cup.mp4"]) }, /at most one image/],
    [{ additionalOptions: { dimensions: 1024 } }, /Dimensions/],
  ]) {
    const wf = workflow({ ...values, ...extra });
    await assert.rejects(wf.run(), reason);
    assert.equal(wf.calls.length, 0);
  }
  const wf = workflow({ ...values, media: media(image) }, [{ data: { embedding: [0.5] } }]);
  await wf.run();
  assert.equal(wf.calls[0].body.input.length, 2);
  assert.equal(wf.calls[0].body.dimensions, undefined);
});

function serviceError(status, message) {
  return Object.assign(new Error("Request failed"), {
    response: { status, data: { error: { message } } },
  });
}
test("distinguish activation from unknown or inaccessible IDs without leaking account details", async () => {
  const model = "deepseek-v4-1-flash-1214-261214";
  const values = { resource: "text", model, prompt: "Hi" };
  for (const [detail, pattern] of [
    [
      "Your account 123456 has not activated the model " +
        model +
        ". Please activate the model service in the Ark Console.",
      /requires activation/,
    ],
    [
      "The model or endpoint " +
        model +
        " does not exist or you do not have access to it. Request id: 123456",
      /could not find or grant access/,
    ],
  ]) {
    const wf = workflow(values, [serviceError(404, detail)]);
    await assert.rejects(wf.run(), (e) => {
      assert.equal(e.httpCode, "404");
      assert.match(e.message, pattern);
      assert.ok(e.message.includes(model));
      assert.ok(!(e.message + e.description).includes("123456"));
      return true;
    });
    assert.equal(wf.calls.length, 1);
    const continued = workflow(values, [serviceError(404, detail)], { continueOnFail: true });
    const [row] = await continued.run();
    assert.match(row.json.error, pattern);
    assert.ok(!row.json.error.includes("123456"));
  }
  const unrelated = workflow(values, [serviceError(404, "Unknown page")]);
  await assert.rejects(
    unrelated.run(),
    (e) => e.httpCode === "404" && !e.message.includes("activation"),
  );
});

test("a closed v1 Seed Flash endpoint prompts migration without changing the requested model", async () => {
  const closed = serviceError(
    400,
    "The request targeted an endpoint that is currently closed or temporarily unavailable.",
  );
  const wf = workflow({ resource: "text", prompt: "Hi" }, [closed], { version: 1 });
  await assert.rejects(wf.run(), /Seed 2\.0 Mini/);
  assert.equal(wf.calls.length, 1);
  assert.equal(wf.calls[0].body.model, "seed-1-6-flash-250615");
});
