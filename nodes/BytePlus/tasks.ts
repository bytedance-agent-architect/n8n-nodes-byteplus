import type { IDataObject, IExecuteFunctions, INodeProperties } from "n8n-workflow";
import { sleep, sleepWithAbort } from "n8n-workflow";
import { numberField } from "./fields";
import { invalid, request } from "./transport";

const endpoint = "/contents/generations/tasks";
type TaskKind = "video" | "threeD";
interface Task {
  id?: string;
  task_id?: string;
  status?: string;
  state?: string;
  task_status?: string;
  model?: string;
  draft?: boolean;
  usage?: IDataObject;
  content?: { video_url?: string; last_frame_url?: string; file_url?: string };
  error?: { message?: string; code?: string };
  // Earlier video response shapes.
  data?: Array<{ url?: string }>;
  outputs?: Array<{ url?: string }>;
  result?: { url?: string };
  url?: string;
}

export const taskOptions: INodeProperties[] = [
  {
    displayName: "Wait for Completion",
    name: "waitForCompletion",
    type: "boolean",
    default: true,
    description:
      "Whether to wait for the result. Turn off to return the task ID immediately and use Get Task later.",
  },
  {
    ...numberField("Poll Interval (Seconds)", "pollInterval", 2, 1, 300),
    description: "Time between status checks while waiting for completion",
  },
  {
    ...numberField("Max Wait Time (Seconds)", "maxWaitTime", 0, 0),
    description:
      "Return a pending task with its ID after this many seconds. Zero waits until the task finishes.",
  },
  {
    displayName: "Callback URL",
    name: "callbackUrl",
    type: "string",
    default: "",
    description: "ModelArk sends task status updates to this URL",
  },
];

export const taskIdField: INodeProperties = {
  displayName: "Task ID",
  name: "taskId",
  type: "string",
  default: "",
  required: true,
  placeholder: "cgt-…",
};

async function fetchTask(ctx: IExecuteFunctions, index: number, id: string) {
  if (!/^[\w-]+$/.test(id)) invalid(ctx, index, "Provide a valid generation task ID.");
  try {
    return await request<Task>(ctx, index, `${endpoint}/${id}`);
  } catch (error) {
    ctx.getExecutionCancelSignal?.()?.throwIfAborted();
    invalid(ctx, index, `Could not check task ${id}. Retry with Get Task. ${(error as Error).message}`);
  }
}

function taskResult(
  ctx: IExecuteFunctions,
  index: number,
  kind: TaskKind,
  taskId: string,
  task: Task,
): IDataObject {
  const status = String(task.status || task.task_status || task.state || "").toLowerCase();
  if (task.error || ["failed", "error", "canceled", "cancelled", "expired"].includes(status)) {
    const reason = task.error?.message || task.error?.code;
    invalid(ctx, index, `Task ${taskId} ${status || "failed"}${reason ? ": " + reason : "."}`);
  }
  const result = {
    taskId,
    model: task.model,
    ...(kind === "video" && task.draft === true && task.model && { draftModelId: task.model }),
    ...(task.usage && { usage: task.usage }),
    rawResponse: task,
  };
  if (["queued", "running", "pending", "processing", "in_progress"].includes(status)) {
    return { ...result, status, completed: false };
  }
  if (!["succeeded", "success", "completed", "done"].includes(status)) {
    invalid(ctx, index, `Task ${taskId} returned an unknown status "${status}".`);
  }
  const completed = { ...result, success: true, completed: true, status: "completed" };
  if (kind === "threeD") {
    if (!task.content?.file_url) invalid(ctx, index, `No file URL returned for task ${taskId}.`);
    return { ...completed, fileUrl: task.content.file_url };
  }
  const videoUrl =
    task.content?.video_url ||
    task.data?.[0]?.url ||
    task.result?.url ||
    task.outputs?.[0]?.url ||
    task.url;
  if (!videoUrl) invalid(ctx, index, `No video URL returned for task ${taskId}.`);
  return { ...completed, videoUrl, lastFrameUrl: task.content?.last_frame_url ?? null };
}

export async function getTask(ctx: IExecuteFunctions, index: number, kind: TaskKind) {
  const id = (ctx.getNodeParameter("taskId", index, "") as string).trim();
  return taskResult(ctx, index, kind, id, await fetchTask(ctx, index, id));
}

// Older sleepWithAbort implementations retain the listener on a normal wake-up.
// Give each sleep its own signal so a long task never accumulates listeners.
async function waitForPoll(milliseconds: number, signal?: AbortSignal) {
  if (!signal) return await sleep(milliseconds);
  signal.throwIfAborted();
  const delay = new AbortController();
  const cancel = () => delay.abort(signal.reason);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await sleepWithAbort(milliseconds, delay.signal);
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export async function submitTask(
  ctx: IExecuteFunctions,
  index: number,
  kind: TaskKind,
  body: IDataObject,
  options: IDataObject,
): Promise<IDataObject> {
  const interval = Number(options.pollInterval ?? 2);
  const maxWait = Number(options.maxWaitTime ?? 0);
  if (
    !Number.isInteger(interval) ||
    interval < 1 ||
    interval > 300 ||
    !Number.isSafeInteger(maxWait) ||
    maxWait < 0
  ) {
    invalid(
      ctx,
      index,
      "Use a poll interval of 1–300 seconds and a non-negative whole number for the wait time.",
    );
  }
  if (options.callbackUrl) body.callback_url = options.callbackUrl;
  const signal = ctx.getExecutionCancelSignal?.();
  signal?.throwIfAborted();
  const task = await request<Task>(ctx, index, endpoint, body);
  const taskId = task.task_id || task.id;
  if (!taskId) invalid(ctx, index, "ModelArk did not return a generation task ID.");
  if (options.waitForCompletion === false) {
    return { taskId, status: "submitted", completed: false, rawResponse: task };
  }

  const start = Date.now();
  const deadline = maxWait > 0 ? start + maxWait * 1000 : Infinity;
  for (;;) {
    signal?.throwIfAborted();
    const result = taskResult(ctx, index, kind, taskId, await fetchTask(ctx, index, taskId));
    const remaining = deadline - Date.now();
    if (!result.completed && remaining > 0) {
      await waitForPoll(Math.min(remaining, interval * 1000), signal);
    }
    if (result.completed || Date.now() >= deadline) {
      return { ...result, elapsedTime: `${((Date.now() - start) / 1000).toFixed(1)}s` };
    }
  }
}
