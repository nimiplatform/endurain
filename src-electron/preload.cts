import { contextBridge, ipcRenderer } from 'electron';
import { installNimiElectronRuntimeBridge } from '@nimiplatform/kit/shell/electron/preload-cjs';

installNimiElectronRuntimeBridge({ contextBridge, ipcRenderer });

contextBridge.exposeInMainWorld('endurainNimiHost', {
  getConnection: () => ipcRenderer.invoke('endurain:get-connection'),
  getReconnectHint: () => ipcRenderer.invoke('endurain:get-reconnect-hint'),
  testConnection: (input: { serverUrl: string; authMode: 'api-key' | 'bearer'; credential: string }) =>
    ipcRenderer.invoke('endurain:test-connection', input),
  loginAndSave: (input: { serverUrl: string; username: string; password: string; label?: string }) =>
    ipcRenderer.invoke('endurain:login-and-save', input),
  saveConnection: (input: {
    serverUrl: string;
    authMode: 'api-key' | 'bearer';
    credential: string;
    label?: string;
  }) => ipcRenderer.invoke('endurain:save-connection', input),
  disconnect: () => ipcRenderer.invoke('endurain:disconnect'),
});
