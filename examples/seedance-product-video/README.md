# Turn a product photo into a six-second Seedance clip

Upload one JPG or PNG, choose a camera move and describe one action. The form uses your picture as the first frame of a silent MP4. You can preview the result, download it and recover a job if you closed the form too early.

**Each new clip may use BytePlus credits.** The status loop only checks the saved task ID. It can't return to the step that creates a video.

## Pick one workflow

| Installed package | Workflow JSON | Canvas | How it works |
| --- | --- | --- | --- |
| `n8n-nodes-byteplus` 0.3.1 | [Native](./seedance-product-native.json) | [View](./n8n-native.jpg) | BytePlus v2 nodes run Generate Video and Get Task. |
| `n8n-nodes-byteplus` 0.2.1 | [Compatibility](./seedance-product-cloud.json) | [View](./n8n-cloud.jpg) | Extract From File reads the image. Two HTTP Request nodes use the installed BytePlus API credential with the fixed Asia Pacific ModelArk endpoint. This version of the plugin lacks a separate Get Task operation. |

Check the version installed in your workspace, including on n8n Cloud. An owner can [install BytePlus](https://n8n.io/integrations/byteplus/). Each file is a standalone workflow. On GitHub, open the JSON and choose **Download raw file**.

## Connect BytePlus

New to BytePlus? [Sign up for BytePlus](https://console.byteplus.com/auth/signup/?utm_source=SFCRM&utm_content=8a45f4d6-85ff-e67d-2f68-dd2be72ea3a5) using the n8n sales invitation. Use this link on 0.2.1 because the credential window only links to API keys. On 0.3.1, select **Connect to BytePlus** to find the signup link above **Region**. On 0.3.2, you can sign up directly below **Connect to BytePlus**.

If you already have an account, open [ModelArk API keys](https://console.byteplus.com/ark/region:ap-southeast-1/apiKey?utm_source=SFCRM&utm_content=8a45f4d6-85ff-e67d-2f68-dd2be72ea3a5) in Asia Pacific. For a demo, [restrict a dedicated key](https://docs.byteplus.com/en/docs/modelark/api-key) to [Seedance 2.5 Flash](https://docs.byteplus.com/en/docs/modelark/activation-management) (`dreamina-seedance-2-5-flash-261115`). Save the key in the **BytePlus API** credential in n8n. Disable the key after testing if you no longer need it.

## Try one clip

The built-in [n8n Form Trigger](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.formtrigger/) opens a test page for the upload. Keep the editor open to watch the nodes run. You can test the entire workflow without publishing it or hosting a separate site.

1. Open a blank workflow and select [Import JSON](https://docs.n8n.io/workflows/export-import/) or **Import from File** in older editors. Select the downloaded file and save the workflow so n8n can resume it.
2. In **Submit a product photo**, select or create a private Basic Auth credential for the form. Choose a separate login and password. Anyone with this login can submit billable jobs or check task IDs using your account.
3. Select the same **BytePlus API** credential on **Create one video** and **Check the same task**. For the 0.2.1 workflow, set **Allowed HTTP Request Domains** to **Specific Domains** and enter `ark.ap-southeast.bytepluses.com`. Keep authentication set to **None** on **Download the MP4**.
4. Select **Execute workflow**. Open the test form, select **Create one clip**, upload one image of up to 8 MiB, choose a camera move and leave the task ID empty. Describe one action in 320 characters or fewer. For a kettle, try “A thin wisp of steam rises from the open spout and curls left in the morning light.” Select **Continue** once.
5. Keep the form open. Play the result and save the MP4 promptly. The media link is temporary. In the editor, open **Executions**, select the successful run and go to **Download the MP4 → Binary → video** while n8n retains the file. If **View** keeps loading, select **Download** once and check progress in your browser's downloads.

The workflow requests the 720p tier and adapts to the first frame. A square image can produce a 960 × 960 clip. Use a photo you have permission to send. Your photo, direction, task ID, temporary URL and output may appear in execution history. Keep access private and review retention before using real product photos. The workflow starts inactive and does not post anything to social media.

## Recover an existing video

Open the original execution in n8n and copy the `taskId` from **Keep the task ID**. Start the form again, select **Check an existing task**, enter only the ID and leave the photo empty. This skips the creation step. Submitting the same photo again as a **new clip** creates a separate billable request.

| What happened | What to do |
| --- | --- |
| No ID came back | Look for a matching task in ModelArk before resubmitting. A lost reply can hide a successful submission. |
| The form closed or the waiting period ended | Use the original ID to continue checking the job. |
| The video was ready but the download failed | Check the same ID again. If the file has expired, check its availability in ModelArk. |
| ModelArk reports a failed, cancelled or expired job | Review the reason in ModelArk. A status check cannot restart a stopped task. |

The workflow checks immediately, then after 15 seconds, then every 75 seconds. It stops after at most 13 checks or when the elapsed-time guard stops another wait. The last planned check is about 14 minutes after submission, plus network and scheduling time. A slow or failed lookup returns a receipt when an ID is available. Stopping the workflow does not cancel a remote render. The workflow requests a 20-minute execution timeout. Workspace limits may apply sooner.

## How 0.3.1 handles a long job

![The native n8n canvas keeps video submission outside the status check and Wait loop](./n8n-polling.jpg)

- With **Wait for Completion** enabled, the node checks immediately and polls every two seconds by default. **Max Wait Time** defaults to zero, so the node itself sets no deadline. A positive limit can return an incomplete task. Pass the original task ID to **Get Task** to continue.
- These templates submit once and use [n8n Wait](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.wait/) between queries. The initial 15-second pause keeps the execution active. A 75-second wait lets n8n persist its state and resume later.
- **Callback URL** passes a URL to [ModelArk](https://docs.byteplus.com/en/docs/ModelArk/create-video-generation-task-api). It does not create a webhook or disable polling. For a callback design, disable **Wait for Completion**, use a reachable HTTPS receiver, match the saved task ID, and [check the task](https://docs.byteplus.com/en/docs/modelark/get-video-generation-task-api) with your credential before processing a result. Notifications can arrive before completion. Handle repeated notifications and use a timed status check as a fallback. These templates require no public callback URL.

## Validation

- **Live ModelArk run on n8n Cloud 3.6.5.** With the verified BytePlus 0.2.1 package installed, the compatibility workflow created one six-second video. It checked the task three times, waited twice and returned a playable MP4 in the form. A second run with the same task ID skipped creation. The binary files from both runs matched the form download byte for byte.
- **Live ModelArk run on local n8n 2.9.4.** Native 0.3.1 generated one six-second clip. The compatibility workflow on 0.2.1 used the original task ID to download a byte-for-byte identical MP4. Its creation branch was tested with a simulated API.
- **Simulated API on local n8n 2.9.4 and 2.49.9.** Both files were imported into separate instances. The tests submitted forms, checked outgoing requests and verified MP4 storage, input errors, failed jobs and download recovery. The two workflows sent equivalent creation requests for the same input. The five-minute test used the real n8n scheduler. A separate test on 2.9.4 shortened the waits to check the 13-query limit.
- **Coverage limits.** The native 0.3.1 workflow was tested locally. Its hosted Cloud run and external callbacks remain untested. The Cloud test verified the form player and binary downloads separately.

Run `node verify.cjs` in this folder to check the exported wiring, credential placement and polling limits offline. This check reads the two JSON files without executing n8n or generating a clip.
