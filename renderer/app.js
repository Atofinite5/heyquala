'use strict';

/* Quala renderer — original code. Board · Chat · Activity · Settings. */

const $ = (sel) => document.querySelector(sel);

const COLUMNS = [
  { id: 'todo', label: 'To do', hint: 'Backlog & ideas' },
  { id: 'doing', label: 'In progress', hint: 'Being built right now' },
  { id: 'qa', label: 'QA', hint: 'Review before done' },
  { id: 'done', label: 'Done', hint: 'Shipped' },
];

const VIEW_META = {
  board: { title: 'Board', sub: 'Plan, build, review, ship.' },
  chat: { title: 'Chat', sub: 'Talk with your team and agents.' },
  activity: { title: 'Activity', sub: 'Everything that happened in this workspace.' },
  settings: { title: 'Settings', sub: 'Your profile, workspace and appearance.' },
};

const ACT_EMOJI = { task: '✓', message: '💬', profile: '👤', workspace: '🏠' };

let state = null;
let view = 'board';
let activeChannel = null;
let modalMode = 'new';
let modalTaskId = null;
let dragId = null;
let toastTimer = null;

// ---------- helpers ----------

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
}

function rel(ts) {
  const diff = Math.max(0, Date.now() - ts);
  const m = Math.floor(diff / 60e3);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function linkMentions(escaped) {
  return escaped.replace(/@([A-Za-z][A-Za-z0-9_-]{0,39})/g, '<span class="mention">@$1</span>');
}

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

// ---------- render root ----------

function render() {
  const focused = document.activeElement;
  const focusId = focused && focused.id ? focused.id : null;
  const start = focused && typeof focused.selectionStart === 'number' ? focused.selectionStart : null;
  const end = focused && typeof focused.selectionEnd === 'number' ? focused.selectionEnd : null;

  applyTheme();
  renderSidebar();
  renderTopbar();
  if (view === 'board') renderBoard();
  else if (view === 'chat') renderChat();
  else if (view === 'activity') renderActivity();
  else if (view === 'settings') syncSettings();

  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) {
      el.focus();
      if (start != null && el.setSelectionRange) {
        try { el.setSelectionRange(start, end); } catch (err) { /* non-text element */ }
      }
    }
  }
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme || 'light';
  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeChoice === (state.theme || 'light'));
  });
}

function renderSidebar() {
  $('#meName').textContent = state.profile.name;
  $('#meStatus').textContent = state.profile.status || 'No status set';
  $('#meAvatar').textContent = initials(state.profile.name);
}

function renderTopbar() {
  $('#viewTitle').textContent = VIEW_META[view].title;
  $('#viewSub').textContent = VIEW_META[view].sub;
  $('#workspaceChip').textContent = state.workspace.name;
  $('#dateChip').textContent = new Date().toLocaleDateString(undefined, {
    weekday: 'long', month: 'short', day: 'numeric',
  });
}

// ---------- board ----------

function cardHTML(t) {
  return `
    <article class="card" draggable="true" data-id="${esc(t.id)}" tabindex="0">
      <span class="prio p-${esc(t.priority)}">${esc(t.priority)}</span>
      <h4>${esc(t.title)}</h4>
      ${t.description ? `<p>${esc(t.description)}</p>` : ''}
      <footer>
        <span class="avatar sm">${esc(initials(t.assignee))}</span>
        <span class="assignee">${esc(t.assignee)}</span>
        <time>${rel(t.updatedAt)}</time>
      </footer>
    </article>`;
}

function renderBoard() {
  const board = $('#boardColumns');
  board.innerHTML = COLUMNS.map((col) => {
    const tasks = state.tasks.filter((t) => t.column === col.id);
    return `
      <section class="col" data-column="${col.id}">
        <div class="col-head"><h3>${col.label}</h3><span class="count">${tasks.length}</span></div>
        <p class="col-hint">${col.hint}</p>
        <div class="col-body">
          ${tasks.map(cardHTML).join('')}
          <button class="add-task" data-add="${col.id}">＋ Add task</button>
        </div>
      </section>`;
  }).join('');
}

// ---------- chat ----------

function renderChat() {
  const list = $('#channelList');
  list.innerHTML = state.channels.map((ch) => `
    <li><button data-channel="${esc(ch)}" class="${ch === activeChannel ? 'active' : ''}"># ${esc(ch)}</button></li>
  `).join('');

  const messages = state.messages[activeChannel] || [];
  $('#channelTitle').textContent = `#${activeChannel}`;
  $('#channelCount').textContent = `${messages.length} message${messages.length === 1 ? '' : 's'}`;
  $('#composer').placeholder =
    `Message #${activeChannel} — Enter to send, Shift+Enter for a new line`;

  const box = $('#chatMessages');
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  box.innerHTML = messages.length
    ? messages.map((m) => {
        const mine = m.author === state.profile.name;
        return `
          <div class="message${mine ? ' mine' : ''}">
            <span class="avatar sm">${esc(initials(m.author))}</span>
            <div class="body">
              <div class="meta"><strong>${esc(m.author)}</strong><time>${rel(m.at)}</time></div>
              <p class="text">${linkMentions(esc(m.text))}</p>
            </div>
          </div>`;
      }).join('')
    : `<div class="empty"><img src="../build/logo.svg" alt="" /><span>No messages in #${esc(activeChannel)} yet.<br/>Say hi to the team 🐨</span></div>`;

  if (nearBottom || messages.length <= 1) box.scrollTop = box.scrollHeight;
}

// ---------- activity ----------

function renderActivity() {
  $('#activityList').innerHTML = state.activity.map((a) => `
    <li>
      <span class="act-dot t-${esc(a.type)}">${ACT_EMOJI[a.type] || '•'}</span>
      <div class="act-body">
        <p>${esc(a.text)}</p>
        <time>${rel(a.at)}</time>
      </div>
    </li>
  `).join('') || '<li><div class="act-body"><p>Nothing here yet.</p></div></li>';
}

// ---------- settings ----------

function setValue(el, value) {
  if (el && document.activeElement !== el && el.value !== value) el.value = value;
}

function syncSettings() {
  setValue($('#setName'), state.profile.name);
  setValue($('#setRole'), state.profile.role || '');
  setValue($('#setStatus'), state.profile.status || '');
  setValue($('#setWorkspace'), state.workspace.name);
}

// ---------- view switching ----------

function setView(next) {
  view = next;
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === next));
  document.querySelectorAll('.view').forEach((s) => s.classList.toggle('hidden', s.id !== `view-${next}`));
  render();
  if (next === 'chat') {
    const box = $('#chatMessages');
    box.scrollTop = box.scrollHeight;
  }
}

// ---------- task modal ----------

function openModal(mode, opts = {}) {
  modalMode = mode;
  modalTaskId = opts.id || null;
  $('#modalTitle').textContent = mode === 'new' ? 'New task' : 'Edit task';
  $('#taskDeleteBtn').classList.toggle('hidden', mode !== 'edit');

  if (mode === 'new') {
    $('#taskTitle').value = '';
    $('#taskDescription').value = '';
    $('#taskAssignee').value = state.profile.name;
    $('#taskPriority').value = 'medium';
    $('#taskColumn').value = opts.column || 'todo';
  } else {
    const t = state.tasks.find((x) => x.id === opts.id);
    if (!t) return;
    $('#taskTitle').value = t.title;
    $('#taskDescription').value = t.description || '';
    $('#taskAssignee').value = t.assignee || '';
    $('#taskPriority').value = t.priority;
    $('#taskColumn').value = t.column;
  }

  $('#taskOverlay').classList.remove('hidden');
  setTimeout(() => $('#taskTitle').focus(), 30);
}

function closeModal() {
  $('#taskOverlay').classList.add('hidden');
  modalTaskId = null;
}

// ---------- events ----------

function bindEvents() {
  // navigation
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  // keyboard shortcuts ⌘1-4
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && ['1', '2', '3', '4'].includes(e.key)) {
      e.preventDefault();
      setView(['board', 'chat', 'activity', 'settings'][Number(e.key) - 1]);
    }
    if (e.key === 'Escape' && !$('#taskOverlay').classList.contains('hidden')) closeModal();
  });

  // theme toggle
  $('#themeBtn').addEventListener('click', () => {
    window.quala.setTheme(state.theme === 'dark' ? 'light' : 'dark');
  });
  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => window.quala.setTheme(btn.dataset.themeChoice));
  });

  // status shortcut in sidebar
  $('#editStatusBtn').addEventListener('click', () => {
    setView('settings');
    setTimeout(() => $('#setStatus').focus(), 50);
  });

  // board: add / open cards
  $('#boardColumns').addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    if (add) return openModal('new', { column: add.dataset.add });
    const card = e.target.closest('.card');
    if (card) openModal('edit', { id: card.dataset.id });
  });

  // board: drag & drop
  $('#boardColumns').addEventListener('dragstart', (e) => {
    const card = e.target.closest('.card');
    if (!card) return;
    dragId = card.dataset.id;
    card.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  });

  $('#boardColumns').addEventListener('dragend', (e) => {
    const card = e.target.closest('.card');
    if (card) card.classList.remove('dragging');
    document.querySelectorAll('.col.drop-target').forEach((c) => c.classList.remove('drop-target'));
    dragId = null;
  });

  $('#boardColumns').addEventListener('dragover', (e) => {
    if (!dragId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const col = e.target.closest('.col');
    document.querySelectorAll('.col.drop-target').forEach((c) => {
      if (c !== col) c.classList.remove('drop-target');
    });
    if (col) col.classList.add('drop-target');
  });

  $('#boardColumns').addEventListener('drop', (e) => {
    const col = e.target.closest('.col');
    if (!col || !dragId) return;
    e.preventDefault();
    const id = dragId;
    dragId = null;
    document.querySelectorAll('.col.drop-target').forEach((c) => c.classList.remove('drop-target'));
    window.quala.moveTask({ id, column: col.dataset.column });
  });

  // task modal
  $('#taskForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      title: $('#taskTitle').value,
      column: $('#taskColumn').value,
      priority: $('#taskPriority').value,
      assignee: $('#taskAssignee').value,
      description: $('#taskDescription').value,
    };
    const res = modalMode === 'new'
      ? await window.quala.addTask(payload)
      : await window.quala.updateTask({ id: modalTaskId, patch: payload });
    if (res && res.ok) {
      closeModal();
      toast(modalMode === 'new' ? 'Task added 🐨' : 'Task updated');
    } else if (res && res.error) {
      toast(res.error);
    }
  });

  $('#taskCancelBtn').addEventListener('click', closeModal);
  $('#taskOverlay').addEventListener('click', (e) => {
    if (e.target === $('#taskOverlay')) closeModal();
  });

  $('#taskDeleteBtn').addEventListener('click', async () => {
    if (!modalTaskId) return;
    await window.quala.deleteTask(modalTaskId);
    closeModal();
    toast('Task deleted');
  });

  // chat: channels
  $('#channelList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-channel]');
    if (!btn) return;
    activeChannel = btn.dataset.channel;
    render();
    const box = $('#chatMessages');
    box.scrollTop = box.scrollHeight;
    $('#composer').focus();
  });

  $('#newChannelBtn').addEventListener('click', () => {
    const form = $('#newChannelForm');
    form.classList.toggle('hidden');
    if (!form.classList.contains('hidden')) $('#newChannelInput').focus();
  });

  $('#newChannelForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await window.quala.addChannel($('#newChannelInput').value);
    if (res && res.ok) {
      activeChannel = res.channel;
      $('#newChannelInput').value = '';
      $('#newChannelForm').classList.add('hidden');
      render();
      toast(`#${res.channel} created`);
    } else if (res && res.error) {
      toast(res.error);
    }
  });

  // chat: composer
  $('#composerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#composer');
    const text = input.value;
    if (!text.trim()) return;
    const res = await window.quala.sendMessage({ channel: activeChannel, text });
    if (res && res.ok) {
      input.value = '';
      input.style.height = 'auto';
      render();
      const box = $('#chatMessages');
      box.scrollTop = box.scrollHeight;
    }
  });

  $('#composer').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('#composerForm').requestSubmit();
    }
  });

  $('#composer').addEventListener('input', (e) => {
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
  });

  // settings
  $('#setName').addEventListener('change', async (e) => {
    const res = await window.quala.setProfile({ name: e.target.value });
    if (res && res.ok) toast('Profile saved');
  });
  $('#setRole').addEventListener('change', (e) => window.quala.setProfile({ role: e.target.value }));
  $('#setStatus').addEventListener('change', (e) => window.quala.setStatus(e.target.value));
  $('#setWorkspace').addEventListener('change', async (e) => {
    const res = await window.quala.setWorkspace(e.target.value);
    if (res && res.ok) toast('Workspace renamed');
  });

  $('#exportBtn').addEventListener('click', async () => {
    const res = await window.quala.exportSnapshot();
    if (res && res.ok) toast('Snapshot exported');
    else if (res && !res.ok) toast('Export cancelled');
  });

  // two-step reset confirm (window.confirm is unavailable in Electron)
  const resetBtn = $('#resetBtn');
  let armed = false;
  let armTimer = null;
  resetBtn.addEventListener('click', async () => {
    if (!armed) {
      armed = true;
      resetBtn.textContent = 'Click again to confirm';
      armTimer = setTimeout(() => {
        armed = false;
        resetBtn.textContent = 'Reset workspace data';
      }, 3500);
      return;
    }
    clearTimeout(armTimer);
    armed = false;
    resetBtn.textContent = 'Reset workspace data';
    await window.quala.resetData();
    activeChannel = state.channels[0];
    toast('Workspace data reset');
  });
}

// ---------- boot ----------

async function init() {
  state = await window.quala.getState();
  activeChannel = state.channels[0] || 'general';

  window.quala.onState((next) => {
    state = next;
    if (!state.channels.includes(activeChannel)) activeChannel = state.channels[0] || 'general';
    render();
  });

  bindEvents();
  setView('board');
}

init();
