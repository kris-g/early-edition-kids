/** The settings window's only way to the app: get and save its settings, open config.yaml, and the welcome window's reader step. */

import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("eek", {
  get: () => ipcRenderer.invoke("settings:get"),
  check: (form: unknown) => ipcRenderer.invoke("settings:check", form),
  save: (form: unknown) => ipcRenderer.invoke("settings:save", form),
  editConfig: () => ipcRenderer.invoke("settings:editConfig"),
  readerInfo: () => ipcRenderer.invoke("reader:info"),
  readerSeen: () => ipcRenderer.invoke("reader:seen"),
  copy: (text: string) => ipcRenderer.invoke("reader:copy", text),
  finish: () => ipcRenderer.invoke("reader:finish"),
});
