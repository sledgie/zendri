import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { BrowserEvent, DesktopApi, WindowState } from "../src/livetranslate/platform/desktop-api";

/**
 * The only bridge between the app UI and the desktop. Exposes a fixed set of functions as
 * window.liveTranslate. No ipcRenderer, no Node.js, no arbitrary channels. Every call is
 * validated again in the main process (electron/ipc.ts).
 */

const call =
  <A extends unknown[], R>(channel: string) =>
  (...args: A): Promise<R> =>
    ipcRenderer.invoke(`lt:${channel}`, ...args) as Promise<R>;

function listen<T>(channel: string, cb: (payload: T) => void): () => void {
  const fn = (_e: IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, fn);
  return () => {
    ipcRenderer.removeListener(channel, fn);
  };
}

const api: DesktopApi = {
  isDesktop: true,
  app: { info: call("app:info") },
  window: {
    minimize: call("window:minimize"),
    toggleMaximize: call("window:toggleMaximize"),
    close: call("window:close"),
    state: call("window:state"),
    onState: (cb) => listen<WindowState>("lt:window-state", cb),
  },
  browser: {
    setProfile: call("browser:setProfile"),
    create: call("browser:create"),
    close: call("browser:close"),
    activate: call("browser:activate"),
    navigate: call("browser:navigate"),
    back: call("browser:back"),
    forward: call("browser:forward"),
    reload: call("browser:reload"),
    stop: call("browser:stop"),
    list: call("browser:list"),
    setBounds: call("browser:setBounds"),
    capture: call("browser:capture"),
    setPermissionDefaults: call("browser:setPermissionDefaults"),
    answerPermission: call("browser:answerPermission"),
    setVideoFullscreen: call("browser:setVideoFullscreen"),
    setOverlay: call("browser:setOverlay"),
    clearData: call("browser:clearData"),
    onEvent: (cb) => listen<BrowserEvent>("lt:browser-event", cb),
  },
  media: {
    openVideo: call("media:openVideo"),
    selectFolder: call("media:selectFolder"),
    recent: call("media:recent"),
    openRecent: call("media:openRecent"),
    forgetRecent: call("media:forgetRecent"),
    stat: call("media:stat"),
    markOpened: call("media:markOpened"),
  },
  audio: { prepareTabCapture: call("audio:prepareTabCapture") },
  system: { metrics: call("system:metrics") },
  config: { apiUrl: call("config:apiUrl") },
};

contextBridge.exposeInMainWorld("liveTranslate", Object.freeze(api));
