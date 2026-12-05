'use strict';

const { app, BrowserWindow, ipcMain, Menu, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');

const STORE_VERSION = 1;
const COLUMNS = ['todo', 'doing', 'qa', 'done'];

let mainWindow = null;
let state = null;

// ---------- seed data ----------

function task(title, column, assignee, priority, description, at) {
  return {
    id: randomUUID(),
    title,
    column,
    assignee,
    priority,
    description,
    createdAt: at,
    updatedAt: at,
  };
}

function msg(author, text, at) {
  return { id: randomUUID(), author, text, at };
}

function act(type, text, at) {
  return { id: randomUUID(), type, text, at };
}

function defaultState() {
  const now = Date.now();
  const h = 3600e3;
  return {
    version: STORE_VERSION,
    profile: { name: 'Bhargav', role: 'Owner', status: 'Building Quala' },
    workspace: { name: 'Quala HQ' },
    theme: 'light',
    channels: ['general', 'agents', 'design'],
    tasks: [
      task('Scaffold the Quala desktop app', 'done', 'Bhargav', 'high',
        'Electron shell, secure preload bridge, local JSON store.', now - 30 * h),
      task('Draft the Quala onboarding flow', 'todo', 'Bhargav', 'high',
        'First-run experience: greeting, workspace setup, invite teammates.', now - 26 * h),
      task('Lock the eucalyptus palette', 'todo', 'Bhargav', 'medium',
        'Green + cream + charcoal used across every screen.', now - 24 * h),
      task('Build the task board', 'doing', 'Bhargav', 'high',
        'Four columns, drag and drop, everything persisted locally.', now - 20 * h),
      task('Review the koala mascot', 'qa', 'Bhargav', 'low',
        'Check the mark at 16px in the dock and 512px in About.', now - 6 * h),
    ],
    messages: {
      general: [
        msg('Bhargav', 'Welcome to Quala 🐨 — our own workspace, built from scratch.', now - 28 * h),
        msg('Bhargav', 'Board is live. Drag cards between columns to move work along.', now - 4 * h),
      ],
      agents: [
        msg('Bhargav', 'This channel is for agent handoffs and work notes.', now - 27 * h),
      ],
      design: [
        msg('Bhargav', 'Koala mark is in: eucalyptus green, cream and charcoal.', now - 8 * h),
      ],
    },
    activity: [
      act('workspace', 'Quala HQ was created', now - 28 * h),
      act('task', 'Scaffold the Quala desktop app moved to Done', now - 30 * h),
      act('message', 'Bhargav posted in #general', now - 4 * h),
    ],
  };
}

// ---------- store ----------

function storePath() {
  return path.join(app.getPath('userData'), 'quala-store.json');
}

function load() {
  try {
    const parsed = JSON.parse(fs.readFileSync(storePath(), 'utf8'));
    if (parsed && parsed.version === STORE_VERSION && Array.isArray(parsed.tasks)) {
      return parsed;
    }
  } catch (err) {
    // first run, corrupted file, or version mismatch — start fresh
  }
  return defaultState();
}

function save() {
  try {
    fs.writeFileSync(storePath(), JSON.stringify(state, null, 2));
  } catch (err) {
    console.error('[quala] failed to save store:', err);
  }
}

function broadcast() {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('quala:state', state);
  }
}

function commit() {
  save();
  broadcast();
}

function logActivity(type, text) {
  state.activity.unshift(act(type, text, Date.now()));
  state.activity = state.activity.slice(0, 200);
}

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

// ---------- ipc ----------

function registerIpc() {
  ipcMain.handle('quala:get-state', () => state);

  ipcMain.handle('quala:add-task', (_e, input = {}) => {
    const title = clean(input.title, 200);
    if (!title) return { ok: false, error: 'Task needs a title.' };
    const column = COLUMNS.includes(input.column) ? input.column : 'todo';
    const priority = ['high', 'medium', 'low'].includes(input.priority) ? input.priority : 'medium';
    const t = task(
      title,
      column,
      clean(input.assignee, 60) || state.profile.name,
      priority,
      clean(input.description, 600),
      Date.now()
    );
    state.tasks.push(t);
    logActivity('task', `“${title}” added to ${labelFor(column)}`);
    commit();
    return { ok: true, id: t.id };
  });

  ipcMain.handle('quala:move-task', (_e, { id, column } = {}) => {
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !COLUMNS.includes(column) || t.column === column) return { ok: false };
    t.column = column;
    t.updatedAt = Date.now();
    logActivity('task', `“${t.title}” moved to ${labelFor(column)}`);
    commit();
    return { ok: true };
  });

  ipcMain.handle('quala:update-task', (_e, { id, patch = {} } = {}) => {
    const t = state.tasks.find((x) => x.id === id);
    if (!t) return { ok: false, error: 'Task not found.' };
    if (patch.title !== undefined) {
      const title = clean(patch.title, 200);
      if (!title) return { ok: false, error: 'Task needs a title.' };
      t.title = title;
    }
    if (patch.description !== undefined) t.description = clean(patch.description, 600);
    if (patch.assignee !== undefined) t.assignee = clean(patch.assignee, 60) || t.assignee;
    if (patch.priority !== undefined && ['high', 'medium', 'low'].includes(patch.priority)) {
      t.priority = patch.priority;
    }
    if (patch.column !== undefined && COLUMNS.includes(patch.column)) t.column = patch.column;
    t.updatedAt = Date.now();
    logActivity('task', `“${t.title}” updated`);
    commit();
    return { ok: true };
  });

  ipcMain.handle('quala:delete-task', (_e, id) => {
    const before = state.tasks.length;
    state.tasks = state.tasks.filter((t) => t.id !== id);
    if (state.tasks.length === before) return { ok: false };
    logActivity('task', 'A task was removed');
    commit();
    return { ok: true };
  });

  ipcMain.handle('quala:send-message', (_e, { channel, text } = {}) => {
    const body = clean(text, 2000);
    if (!body) return { ok: false };
    if (!state.channels.includes(channel)) return { ok: false, error: 'Unknown channel.' };
    if (!state.messages[channel]) state.messages[channel] = [];
    state.messages[channel].push(msg(state.profile.name, body, Date.now()));
    logActivity('message', `${state.profile.name} posted in #${channel}`);
    commit();
    return { ok: true };
  });

  ipcMain.handle('quala:add-channel', (_e, name) => {
    const slug = clean(name, 40).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!slug) return { ok: false, error: 'Channel needs a name.' };
    if (state.channels.includes(slug)) return { ok: false, error: 'That channel already exists.' };
    state.channels.push(slug);
    state.messages[slug] = [];
    logActivity('message', `#${slug} channel created`);
    commit();
    return { ok: true, channel: slug };
  });

  ipcMain.handle('quala:set-profile', (_e, patch = {}) => {
    if (patch.name !== undefined) {
      const name = clean(patch.name, 60);
      if (name) state.profile.name = name;
    }
    if (patch.role !== undefined) state.profile.role = clean(patch.role, 60);
    logActivity('profile', `Profile updated — ${state.profile.name}`);
    commit();
    return { ok: true };
  });

  ipcMain.handle('quala:set-status', (_e, status) => {
    state.profile.status = clean(status, 80);
    commit();
    return { ok: true };
  });

  ipcMain.handle('quala:set-workspace', (_e, name) => {
    const value = clean(name, 60);
    if (value) {
      state.workspace.name = value;
      logActivity('workspace', `Workspace renamed to ${value}`);
    }
    commit();
    return { ok: true };
  });

  ipcMain.handle('quala:set-theme', (_e, theme) => {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    commit();
    return { ok: true };
  });

  ipcMain.handle('quala:reset-data', () => {
    const keep = { profile: state.profile, workspace: state.workspace, theme: state.theme };
    state = Object.assign(defaultState(), keep);
    state.activity = [act('workspace', 'Workspace data was reset', Date.now())];
    commit();
    return { ok: true };
  });

  ipcMain.handle('quala:export-snapshot', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Quala snapshot',
      defaultPath: `quala-snapshot-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false };
    fs.writeFileSync(filePath, JSON.stringify(state, null, 2));
    return { ok: true, filePath };
  });

  ipcMain.handle('quala:open-external', (_e, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) shell.openExternal(url);
    return { ok: true };
  });
}

function labelFor(column) {
  return { todo: 'To do', doing: 'In progress', qa: 'QA', done: 'Done' }[column] || column;
}

// ---------- window & menu ----------

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1340,
    height: 880,
    minWidth: 1000,
    minHeight: 640,
    title: 'Quala',
    backgroundColor: '#F4F2EA',
    icon: path.join(__dirname, 'build', 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function buildMenu() {
  const template = [
    ...(process.platform === 'darwin'
      ? [{
          label: app.name,
          submenu: [
            { role: 'about' },
            { type: 'separator' },
            { role: 'services' },
            { type: 'separator' },
            { role: 'hide' },
            { role: 'hideOthers' },
            { role: 'unhide' },
            { type: 'separator' },
            { role: 'quit' },
          ],
        }]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, ...(process.platform === 'darwin' ? [{ role: 'front' }] : [])],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- lifecycle ----------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    state = load();
    save();
    registerIpc();
    buildMenu();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
