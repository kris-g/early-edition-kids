/** The settings window's only way to the app: get and save its settings, and open config.yaml. */

import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("eek", {
  get: () => ipcRenderer.invoke("settings:get"),
  save: (form: unknown) => ipcRenderer.invoke("settings:save", form),
  editConfig: () => ipcRenderer.invoke("settings:editConfig"),
});
