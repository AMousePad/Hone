declare const spindle: import("lumiverse-spindle-types").SpindleAPI;

import type { BackendToFrontend, FrontendToBackend } from "../types";
import { createDispatcher, validateIpcMessage, type HandlerMap } from "./dispatch";
import { initPermissions } from "./permissions";
import { registerEvents } from "./events";
import { refineHandlers } from "./handlers/refine";
import { presetHandlers } from "./handlers/presets";
import { profileHandlers } from "./handlers/profiles";
import { povHandlers } from "./handlers/pov";
import { settingsHandlers } from "./handlers/settings";
import { debugHandlers } from "./handlers/debug";
import { HONE_VERSION } from "../constants";
import * as hlog from "../hlog";

function sendTo(msg: BackendToFrontend, userId: string): void {
  spindle.sendToFrontend(msg, userId);
}

const allHandlers: HandlerMap = {
  ...refineHandlers,
  ...presetHandlers,
  ...profileHandlers,
  ...povHandlers,
  ...settingsHandlers,
  ...debugHandlers,
};

const dispatch = createDispatcher(allHandlers);

spindle.onFrontendMessage(async (raw, userId) => {
  if ((raw as {type?: string} | null)?.type === "lv_host_check") return;
  const msg = validateIpcMessage(raw);
  if (!msg) {
    spindle.log.warn("Received invalid IPC message (missing type)");
    return;
  }

  hlog.debug(
    userId,
    `ipc in: ${msg.type}${"chatId" in msg && typeof (msg as { chatId?: unknown }).chatId === "string" ? ` chatId=${(msg as { chatId: string }).chatId.slice(0, 8)}` : ""}${"messageId" in msg && typeof (msg as { messageId?: unknown }).messageId === "string" ? ` msgId=${(msg as { messageId: string }).messageId.slice(0, 8)}` : ""}`
  );

  const send = (m: BackendToFrontend) => sendTo(m, userId);

  try {
    await dispatch(msg as FrontendToBackend, {
      userId,
      send,
    });
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    hlog.debug(userId, `ipc dispatch: handler for '${msg.type}' threw: ${error}`);
    spindle.log.warn(`IPC handler error (${msg.type}): ${error}`);
  }
});

registerEvents(sendTo);

async function captureHostVersions(): Promise<{ backend: string | null; frontend: string | null }> {
  let backend: string | null = null;
  let frontend: string | null = null;
  try {
    backend = await spindle.version.getBackend();
  } catch (err) {
    spindle.log.warn(`Hone: spindle.version.getBackend() failed: ${err instanceof Error ? err.message : err}`);
  }
  try {
    frontend = await spindle.version.getFrontend();
  } catch (err) {
    spindle.log.warn(`Hone: spindle.version.getFrontend() failed: ${err instanceof Error ? err.message : err}`);
  }
  hlog.setHostVersions(backend, frontend);
  return { backend, frontend };
}

async function init() {
  await initPermissions();
  const { backend, frontend } = await captureHostVersions();
  spindle.log.info(`Hone v${HONE_VERSION} loaded (Lumiverse backend=${backend} frontend=${frontend})`);
}

init();
