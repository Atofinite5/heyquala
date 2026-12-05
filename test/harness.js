'use strict';

/* Boot harness: starts Quala, checks the window rendered the board with no
   console errors, then exits 0 (pass) or 1 (fail). Run: npx electron test/harness.js */

const { app, BrowserWindow } = require('electron');

let failures = 0;

app.on('web-contents-created', (_event, wc) => {
  wc.on('did-fail-load', (_e, code, desc) => {
    console.log(`FAIL: page failed to load (${code} ${desc})`);
    failures += 1;
  });

  wc.on('console-message', (ev, level, message, line, sourceId) => {
    // support both the legacy positional args and the newer event-object shape
    const legacy = typeof level === 'number' || typeof level === 'string';
    const lvl = legacy ? level : ev.level;
    const msg = legacy ? message : ev.message;
    const src = legacy ? sourceId : ev.sourceId;
    const ln = legacy ? line : ev.line;
    console.log(`[renderer:${lvl}] ${msg} (${src}:${ln})`);
    if (String(lvl) === '3' || String(lvl) === 'error') failures += 1;
  });
});

require('../main.js');

app.whenReady().then(() => {
  setTimeout(async () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) {
      console.log('FAIL: no window was created');
      app.exit(1);
      return;
    }
    try {
      const probe = await win.webContents.executeJavaScript(`({
        title: document.title,
        cards: document.querySelectorAll('.card').length,
        columns: document.querySelectorAll('.col').length,
        me: (document.querySelector('#meName') || {}).textContent,
        workspace: (document.querySelector('#workspaceChip') || {}).textContent,
        nav: document.querySelectorAll('.nav-item').length
      })`);
      console.log('PROBE:', JSON.stringify(probe));
      if (!win.isVisible()) { console.log('FAIL: window not visible'); failures += 1; }
      if (probe.cards < 5) { console.log('FAIL: seed tasks did not render'); failures += 1; }
      if (probe.columns !== 4) { console.log('FAIL: board columns missing'); failures += 1; }
      if (probe.me !== 'Bhargav') { console.log('FAIL: profile did not render'); failures += 1; }
      if (probe.nav !== 4) { console.log('FAIL: navigation missing'); failures += 1; }
    } catch (err) {
      console.log('FAIL: executeJavaScript threw:', err.message);
      failures += 1;
    }
    console.log(failures === 0 ? 'BOOT_TEST_PASS' : `BOOT_TEST_FAIL (${failures})`);
    app.exit(failures === 0 ? 0 : 1);
  }, 4000);
});
