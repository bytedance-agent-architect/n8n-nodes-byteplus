# n8n-nodes-byteplus

Use BytePlus ModelArk from n8n to generate text, images, video, audio and 3D assets, create embeddings, or inspect the models available to an account.

## Install and connect

On **n8n Cloud**, an owner or admin can search for [BytePlus](https://n8n.io/integrations/byteplus/) in the node picker and install the verified integration. The version available in Cloud can lag behind npm while n8n reviews updates. Check the installed version before using a new operation.

For a published release on a self-hosted n8n instance, open **Settings → Community Nodes → Install**, enter `n8n-nodes-byteplus`, review the package and install it. To try this checkout before publication, follow [Local development](#local-development).

1. [Sign up for BytePlus](https://console.byteplus.com/auth/signup/?utm_source=SFCRM&utm_content=8a45f4d6-85ff-e67d-2f68-dd2be72ea3a5) if you need an account. This link includes the n8n sales invitation.
   - On 0.3.2, **Sign up for BytePlus** appears below **Connect to BytePlus**.
   - On 0.3.1, select **Connect to BytePlus** to find it above **Region**.
   - On 0.2.1, use the signup link here. The credential window only links to API keys.
2. Open [ModelArk API keys](https://console.byteplus.com/ark/region:ap-southeast-1/apiKey?utm_source=SFCRM&utm_content=8a45f4d6-85ff-e67d-2f68-dd2be72ea3a5), select your region and [create an API key](https://docs.byteplus.com/en/docs/modelark/api-key).
3. In n8n, create a **BytePlus API** credential. Select the same region and enter the key. Existing credentials default to Asia Pacific (Johor). Europe (Dublin) has a smaller model selection. Keys, activation and endpoints are [region-specific](https://docs.byteplus.com/en/docs/modelark/region-availability).
4. Connect a **Manual Trigger** to **BytePlus**, select **Model → List Models** and run it. This calls [GET /api/v3/models](https://docs.byteplus.com/en/docs/modelark/models-api) without submitting a generation. Check model access in the console before running inference, which may incur charges.

Keep keys in the credential store. A workflow's execution history may contain prompts, generated media, signed download URLs and raw model responses.

### Turn a product photo into a six-second video

Upload a JPG or PNG, choose a camera move and describe one action. Seedance 2.5 Flash uses the photo as the first frame of a silent clip. Preview and download the MP4 in the form. If you close the form, use **Check an existing task** with the original task ID to retrieve the result without submitting another render.

Download the JSON for the BytePlus package installed in your workspace, then use **Import JSON** or **Import from File** in n8n.

- [0.3.1 native workflow](https://github.com/bytedance-agent-architect/n8n-nodes-byteplus/raw/refs/heads/main/examples/seedance-product-video/seedance-product-native.json) uses **Generate Video** and **Get Task**.
- [0.2.1 compatibility workflow](https://github.com/bytedance-agent-architect/n8n-nodes-byteplus/raw/refs/heads/main/examples/seedance-product-video/seedance-product-cloud.json) uses the BytePlus credential with HTTP Request nodes for workspaces still on 0.2.1.

Follow the [setup guide and canvas screenshots](https://github.com/bytedance-agent-architect/n8n-nodes-byteplus/tree/main/examples/seedance-product-video). Both versions require a private form login and an Asia Pacific ModelArk credential with Seedance 2.5 Flash access. Each new clip may incur charges.

### Try a product concept image

Download the [three-step Seedream workflow](https://github.com/bytedance-agent-architect/n8n-nodes-byteplus/raw/refs/heads/main/examples/seedream-product-concept.json) and select **Import from File** in a new workflow. The example uses the original version of the BytePlus node so it also works with package 0.2.1. It contains no API key or schedule.

1. Open **Describe your product** and replace the mug with an object of your choice.
2. In **Generate one image with Seedream**, select an Asia Pacific credential with Seedream 4.5 access.
3. Select **Execute workflow** once. This sends one request for a 2048 × 2048 concept image and may incur charges. Save **Binary → data** from the last node. If only `imageUrl` is available, open it before the signed link expires.

The image is an illustration. Verify real product details separately. To use BytePlus as an AI tool, explicitly connect it to an agent, select an operation and set cost limits appropriate to your account.

## Choose a model

The built-in picker covers all 33 model versions in the [ModelArk catalog](https://docs.byteplus.com/en/docs/modelark/model-list) at the latest check on December 16, 2026. It also includes the Seedream 5.0 Lite alias, Seed SC, Seed Translation, Seedream 4.0 (20260415) and two earlier DeepSeek 1214 IDs. The first model in each row is the default for new nodes. **Translate** uses its own Seed Translation model.

| Resource | Built-in models | Operations |
| --- | --- | --- |
| Text | Dola Seed 2.1 Turbo, Seed 2.0 Lite, Mini, Pro and Code Preview, Seed SC, DeepSeek V4.1 Flash and Economy, V4 Pro and Flash, GLM 5.4, 5.3 Flash and 5.2, Seed Translation | Answer Question, Create Response, Translate |
| Image | Dola Seedream 5.5, 5.0 Flash and Pro, Seedream 5.0 (also called 5.0 Lite), 4.5 and 4.0 | Generate Image |
| Video | Dreamina Seedance 2.5 and 2.5 Flash, 2.0, 2.0 Fast and Mini, Seedance 1.0 Pro Fast and Pro | Generate Video, Finalize Draft, Get Task |
| Audio | Dola Seed Audio 1.5 | Generate Audio, Separate Tracks, Dub Video |
| 3D Model | Hyper3D Gen2, Hitem3D 2.0, Dola Seed3D 3.0 (Studio export only) | Generate 3D Model, Get Task, Prepare Seed3D 3.0 Job |
| Embedding | Skylark Embedding Vision | Create Embedding |

- **From Account** loads model IDs for the selected resource using your credential. Retiring versions are marked. A published model may still require [activation](https://docs.byteplus.com/en/docs/modelark/activation-management). **Model → List Models** returns all records, including unknown versions and the capabilities and limits the API exposes.
- **Custom (Enter Below)** takes a model ID or an endpoint ID such as `ep-…`. You can also use an expression for **Model**. For custom video and 3D endpoints, set **Endpoint Family** to match the underlying model so the node can apply its input rules.
- Selecting a published version pins its ID in the workflow. Refreshing the account list leaves saved selections alone. Access, quotas and supported features vary by model and account.
- For new DeepSeek V4.1 Flash workflows, use the listed `deepseek-v4-1-flash-261214` or select **From Account**. The separate `deepseek-v4-1-flash-1214-261214` and `deepseek-v4-1-flash-1214-economy-261214` IDs were absent from the latest AP listing. The node retains these options for saved workflows and never substitutes another model after an error.

## Use the node

### Media inputs

Enter a public URL, a supported Base64 data URI, or `binary:data` to use the incoming n8n binary field named `data`. Replace `data` with the actual field name. Use **Add Input** to supply multiple items in order. ModelArk fetches URLs, so local paths and URLs requiring browser sign-in will fail. Check the model's format, size and duration limits before submitting large inputs.

### Text and code

**Answer Question** uses [Chat Completions](https://docs.byteplus.com/en/docs/modelark/chat-api). **Create Response** uses the [Responses API](https://docs.byteplus.com/en/docs/modelark/create-model-responses-api). Both return `answer`, `model`, `usage`, `toolCalls` and `rawResponse`.

- Add images, video or PDF documents to a visual model. Seed 2.0 Lite and Mini also accept audio. Reference a file already uploaded to ModelArk with `file://<file-id>`.
- On supported models, **Output Format** can return JSON. For **JSON Schema**, enter the schema itself. The node parses the result into `structuredOutput`.
- In **Additional Options**, set a system message, token budget or reasoning settings. Supply **History** as a JSON array of messages or Responses input items. **Functions** accepts an array of definitions with `name`, `description` and `parameters`. Handle returned tool calls in downstream nodes.
- To continue a saved conversation, enable **Store Response** on the first call, then pass its `responseId` as **Previous Response ID** on the next call. Storage is off by default.

**Translate** sends plain text to [Seed Translation](https://docs.byteplus.com/en/docs/modelark/recommended-models-seed-translation) through the Responses API. Enter the text, choose a target language and optionally specify the source language. The result is in `answer`. The translation model accepts translation options on the text input and rejects the normal conversation storage setting. Its account IDs appear under **Translate**.

### Images

**Generate Image** supports [Seedream generation and editing](https://docs.byteplus.com/en/docs/modelark/image-generation-api). **Reference Image 1–5** retain their original field names. Add further inputs under **More Reference Images**. The node skips blanks and sends one image as a string or several as an ordered array.

- Seedream 5.5, 5.0 Pro and Flash accept up to ten references. **Decompose Layers** takes exactly one image. On 5.5, you can request up to 100 images including the base and enable text recognition.
- Seedream 5.0, 4.5 and 4.0 accept up to 14 references. **Generate Sequence** allows up to 15 input and output images combined.
- Choose a supported resolution tier or **Custom Dimensions**. For example, Seedream 5.5 accepts `3840x2160` for a 16:9 image. For transparent output use PNG.
- ModelArk may report `seedream-5-0-260128` when you select the `seedream-5-0-lite-260128` alias. Both Seedream 4.0 versions have distinct IDs.

The result includes `imageUrl`, `imageUrls`, `imageCount`, `referenceImageCount` and `rawResponse`. The node prepares binaries named `data`, `data_2` and so on, including when using Base64. Turn off **Download Images** to skip binary preparation. Check `partial` and `warnings` for individual image or download failures.

**Decompose Layers** returns a `layers` array. Each generated layer links its metadata to `url` and `binaryProperty`. The latter is null if the file was skipped or unavailable. Start with the base (`zIndex` 0), then draw each remaining layer in increasing `zIndex` order. Resize the layer to its `boundingBox.absolute` rectangle `[left, top, right, bottom]` in base-image pixels. The layer's native size can be larger than the base. When available, `textRecognition` contains the OCR results.

### Video

[Generate Video](https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api) accepts a text prompt, frame images or reference media, depending on the model. Keep frame inputs separate from references.

- **From Account** may list Seedance 2.6 and 2.6 Flash ahead of general API access. Check activation first. The [published resolution tiers](https://docs.byteplus.com/en/docs/modelark/model-pricing) begin at 720p. Both support 1080p, and only standard 2.6 lists 4K.
- Seedance 2.5 and 2.5 Flash support 4–30 seconds. Choose **Edit** or **Extend** under **Reference Task** and supply a reference video. Both use the source aspect ratio. Edit uses automatic duration and can trim frames. Check the actual file length before synchronizing other tracks. Extend returns a continuation clip. When using a first frame, the node selects the adaptive aspect ratio.
- To preview with Seedance 2.5, enable **Draft**. After the 480p preview succeeds, pass `{{ $json.taskId }}` and `{{ $json.draftModelId }}` to **Finalize Draft** and select 1080p or 4K. **Get Task** returns the model reported by BytePlus for drafts. For a custom endpoint, keep the original `draftModelId` from **Generate Video**. Final rendering creates a separate billable task and reuses the draft's inputs and audio.
- Seedance 2.0 models support 4–15 seconds and require visual input alongside audio references. Seedance 1.0 models support 2–12 seconds. Use **Generate Audio** for synchronized audio on supported models.

Seedance video references require a public HTTP(S) URL or `asset://` ID. Completed tasks return `videoUrl` and, when available, `usage` and the requested `lastFrameUrl`. Use the file's content type when saving the last frame. It may be JPEG or PNG.

### Audio, 3D and embeddings

- [Seed Audio](https://docs.byteplus.com/en/docs/modelark/generate-audio-api) generates audio with optional references, separates tracks according to a prompt, or dubs video into a target language. For dubbing, supply an optional SRT URL to control the translation. Videos and SRT files require a public HTTP(S) URL or an authorized `tos://` URI. Outputs include `audioUrl`, `audioUrls` and any requested `videoUrl`, `subtitles` and `sourceSubtitles`. **Separate Tracks** also returns `tracks` with each URL, type and description. Select the voice by type with `{{ $json.tracks.find(track => track.type === 'speaker')?.url }}`.
- [Hyper3D](https://docs.byteplus.com/en/docs/modelark/shadoweye-create-3d-generation-task-api) accepts a prompt or up to five images. [Hitem3D](https://docs.byteplus.com/en/docs/modelark/shumei-create-3d-generation-task-api) requires one to four public image URLs in front, back, left, right order. Completed tasks return `fileUrl`. Treat **Face Count** as a target and check the mesh before using it in a pipeline with a strict triangle budget.
- [Create Embedding](https://docs.byteplus.com/en/docs/modelark/multimodal-vectorization-api) combines text, images and videos into one `embedding`. Choose float or Base64 output and 1024 or 2048 dimensions. Text-only inputs can also return `sparseEmbedding`.

### Dola Seed3D 3.0

**3D Model → Prepare Seed3D 3.0 Job** exports inputs for [Seed3D Studio](https://docs.byteplus.com/en/docs/modelark/seed3d-studio). BytePlus currently requires Studio access through its account team. This local operation works without a ModelArk key. It creates no remote job and makes no billable request.

1. Choose **Geometry Quality** from Low, Medium, High, XHigh or Ultra. Low is the default. Add one **Front** view and optionally Back, Left, Right, Top and Bottom. Use each view once.
2. Choose a binary field from an upstream node, an image file name, or a Studio asset or resource ID. For a Seedream result, leave **Download Images** enabled and choose the binary field `data`. Each image must be a PNG, JPEG or WebP up to 10 MiB.
3. Save the output binary `data` as `model.json` alongside the returned images, keeping their file names. For a file name you entered, supply that file yourself. The JSON output contains `request`, `status: "prepared"` and `submitted: false`.
4. Once your account has access, use the [BytePlus CLI quickstart](https://docs.byteplus.com/en/docs/modelark/seed3d-studio-cli-quickstart) to sign in. Check `s3dcli --site byteplus models list`. To submit the prepared job, run `s3dcli --site byteplus 3d submit --input @model.json` in the output folder. This step may incur charges. Use `s3dcli --site byteplus task show <TASK_ID>` to check the result.

Each export creates a new idempotency key. Keep the original JSON and check existing tasks before retrying an uncertain submission. See the [Studio command reference](https://docs.byteplus.com/en/docs/modelark/seed3d-studio-cli-generation-and-assets) for asset downloads.

### Long-running tasks

Video, Hyper3D and Hitem3D generation wait for completion by default, checking every two seconds. **Max Wait Time (Seconds)** defaults to zero, which leaves the wait unbounded by the node. An n8n execution timeout can still stop the workflow.

For a workflow that can resume later, disable **Wait for Completion**. Pass `{{ $json.taskId }}` through a **Wait** node to the same resource's **Get Task** operation. Use **If** to check `{{ $json.completed }}` and loop back to **Wait** while it is false. You can also provide a **Callback URL**. A positive max wait returns a pending task with its ID when the wait expires. Use **Get Task** again to avoid submitting a duplicate job. Save results promptly because generated URLs expire.

## Existing workflows

Saved version 1 nodes retain their original model defaults, custom IDs, image reference fields and text settings. New nodes use version 2. Review [BytePlus model retirements](https://docs.byteplus.com/en/docs/modelark/model-deprecation-notice) before migrating.

- Select Seed 2.0 Mini (LTS) or another active model for a workflow using Seed 1.6 Flash. The retired ID may return a closed endpoint error despite the documented automatic replacement. For legacy Seed 1.5 Pro, replace the ID if the service is unavailable.
- Seedance 1.5 Pro was deactivated without automatic migration. Choose Dreamina Seedance 2.0 Mini or another active model and review duration, resolution and audio settings. The node stops before submitting a retired Seedance 1.5 Pro task.

## Local development

Use a Node.js version supported by your n8n installation. Development was checked with Node.js 22. From the repository root, run

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run scan
```

`npm test` builds the package and runs offline tests using n8n parameter resolution and mocked HTTP responses. `npm run dev` watches TypeScript. To start a locally installed n8n editor with the compiled files, run

```sh
N8N_LISTEN_ADDRESS=127.0.0.1 N8N_CUSTOM_EXTENSIONS="$PWD/dist" n8n start
```

Open [the local editor](http://localhost:5678). Restart n8n after rebuilding. Use `npm run build` followed by `npm pack` to create a local package.

### Publishing a verified update

Run the checks above from a clean checkout using Node.js 24. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for the repository and `publish.yml`. Push the tested version change to `main`, then tag that commit with the exact package version without a leading `v`. The [publish workflow](.github/workflows/publish.yml) verifies the tag, runs the checks and uses GitHub Actions to publish with provenance. No npm token is needed.

After publishing, confirm the remote scanner passes and follow the existing submission in the [n8n Creator Portal](https://creators.n8n.io/nodes). Check the version in Cloud before announcing availability.

## License

MIT
