'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('quala', {
  getState: call('quala:get-state'),
  addTask: call('quala:add-task'),
  moveTask: call('quala:move-task'),
  updateTask: call('quala:update-task'),
  deleteTask: call('quala:delete-task'),
  sendMessage: call('quala:send-message'),
  addChannel: call('quala:add-channel'),
  setProfile: call('quala:set-profile'),
  setStatus: call('quala:set-status'),
  setWorkspace: call('quala:set-workspace'),
  setTheme: call('quala:set-theme'),
  resetData: call('quala:reset-data'),
  exportSnapshot: call('quala:export-snapshot'),
  openExternal: call('quala:open-external'),
  onState: (callback) => {
    ipcRenderer.on('quala:state', (_event, nextState) => callback(nextState));
  },
});
