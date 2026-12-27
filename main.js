'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, clipboard, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const llm = require('./llm');

// 单实例
if (!app.requestSingleInstanceLock()) { app.quit(); }

const SIZES = { small: 180, medium: 240, large: 320 }; // 宠物本体边长(px)，窗口另加气泡高度
const BUBBLE_H = 64;

let win = null;
let tray = null;
let chatWin = null;
let chatAbort = null;
let settings = {
  size: 'medium', x: null, y: null, autoStart: false,
  char: 'xiaoxiao',
  llm: { preset: 'deepseek', baseUrl: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-flash', mode: 'chat' },
};
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const chatHistoryFile = () => path.join(app.getPath('userData'), 'chat-history.json');

function loadChatHistory() {
  try { return JSON.parse(fs.readFileSync(chatHistoryFile(), 'utf8')); } catch (_) { return { messages: [] }; }
}
function saveChatHistory(h) {
  try {
    if (h.messages.length > 300) h.messages = h.messages.slice(-300);
    fs.writeFileSync(chatHistoryFile(), JSON.stringify(h, null, 1));
  } catch (_) {}
}

function loadSettings() {
  try { Object.assign(settings, JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))); } catch (_) {}
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings)); } catch (_) {}
}

function windowSize() {
  const s = SIZES[settings.size] || SIZES.medium;
  return { width: s + 24, height: s + BUBBLE_H };
}

function createWindow() {
  const { width, height } = windowSize();
  const area = screen.getPrimaryDisplay().workArea;
  const x = settings.x != null ? settings.x : area.x + area.width - width - 24;
  const y = settings.y != null ? settings.y : area.y + area.height - height - 8;

  win = new BrowserWindow({
    width, height, x, y,
    transparent: true,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => {
    // 恢复上次选择的形象
    if (settings.char && settings.char !== 'manman') {
      setTimeout(() => sendAction('char_' + settings.char), 600);
    }
  });
  win.on('moved', () => {
    const [wx, wy] = win.getPosition();
    settings.x = wx; settings.y = wy; saveSettings();
  });
  win.on('closed', () => { win = null; });
}

function sendAction(action) {
  if (win && !win.isDestroyed()) win.webContents.send('pet-action', action);
}
function sendSay(text) {
  if (win && !win.isDestroyed()) win.webContents.send('pet-say', text);
}

// ---------- 聊天窗口（私人语聊） ----------
const CHAT_W = 380, CHAT_H = 560;

function openChatWindow() {
  if (chatWin && !chatWin.isDestroyed()) {
    chatWin.show();
    chatWin.focus();
    return;
  }
  // 以桌宠所在屏幕的工作区定位，避免多屏时聊天窗被钳到主屏「跑很远」
  let area = screen.getPrimaryDisplay().workArea;
  let x = area.x + area.width - CHAT_W - 24;
  let y = area.y + area.height - CHAT_H - 24;
  if (win && !win.isDestroyed()) {
    const [px, py] = win.getPosition();
    const [pw, ph] = win.getSize();
    area = screen.getDisplayMatching({ x: px, y: py, width: pw, height: ph }).workArea;
    x = px - CHAT_W - 16;
    y = py + ph - CHAT_H;
    if (x < area.x + 8) x = px + pw + 16;            // 左边放不下就放右边
    if (x + CHAT_W > area.x + area.width - 8) x = area.x + area.width - CHAT_W - 16;
    y = Math.max(area.y + 8, Math.min(y, area.y + area.height - CHAT_H - 8));
  }
  // 兜底：x/y 仍无效时回落到工作区右下
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    x = area.x + area.width - CHAT_W - 24;
    y = area.y + area.height - CHAT_H - 24;
  }
  chatWin = new BrowserWindow({
    width: CHAT_W, height: CHAT_H, x, y,
    frame: false,
    resizable: false,
    minimizable: true,
    skipTaskbar: false,
    show: true,
    backgroundColor: '#fff7f4',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  chatWin.loadFile(path.join(__dirname, 'renderer', 'chat.html'));
  chatWin.on('closed', () => { chatWin = null; });
}

// ---------- 陪伴模式主动关心 ----------
const CARE_PROMPT =
  '你是桌宠「小小」。请写一句简短的关心问候（不超过20个字），温暖可爱，像坐在身边的小伙伴。' +
  '只输出这句话本身，不要引号、不要解释。';

function scheduleProactiveCare() {
  const delay = 45 * 60 * 1000 + Math.random() * 75 * 60 * 1000; // 45~120 分钟一次
  setTimeout(async () => {
    try {
      const cfg = settings.llm || {};
      const hour = new Date().getHours();
      if (cfg.mode === 'companion' && cfg.apiKey && hour >= 8 && hour < 23) {
        const line = await llm.chatStream({
          baseUrl: cfg.baseUrl,
          apiKey: cfg.apiKey,
          model: cfg.model,
          messages: [{ role: 'system', content: CARE_PROMPT }],
          signal: undefined,
        });
        const text = (line || '').trim().replace(/^["'「]|["'」]$/g, '');
        if (text) {
          const hist = loadChatHistory();
          hist.messages.push({ role: 'assistant', content: text, ts: Date.now(), proactive: true });
          saveChatHistory(hist);
          sendSay(text);
          if (chatWin && !chatWin.isDestroyed()) chatWin.webContents.send('chat-proactive', text);
        }
      }
    } catch (_) { /* 主动关心失败静默，下轮再试 */ }
    scheduleProactiveCare();
  }, delay);
}

function applySize(size) {
  settings.size = size; saveSettings();
  if (!win) return;
  const { width, height } = windowSize();
  const [x, y] = win.getPosition();
  const old = win.getSize();
  // 以右下角为锚点缩放
  win.setBounds({ x: x + old[0] - width, y: y + old[1] - height, width, height });
  win.webContents.send('pet-size', SIZES[size]);
  buildTrayMenu();
}

function buildTrayMenu() {
  if (!tray) return;
  const visible = win && win.isVisible();
  const menu = Menu.buildFromTemplate([
    { label: visible ? '隐藏她' : '显示她', click: () => { if (!win) createWindow(); else if (win.isVisible()) win.hide(); else win.show(); buildTrayMenu(); } },
    { label: '💬 聊聊天', click: () => openChatWindow() },
    { type: 'separator' },
    {
      label: '调整大小', submenu: [
        { label: '小', type: 'radio', checked: settings.size === 'small', click: () => applySize('small') },
        { label: '中', type: 'radio', checked: settings.size === 'medium', click: () => applySize('medium') },
        { label: '大', type: 'radio', checked: settings.size === 'large', click: () => applySize('large') },
      ],
    },
    {
      label: '开机自启', type: 'checkbox', checked: !!settings.autoStart,
      click: (item) => {
        settings.autoStart = item.checked; saveSettings();
        app.setLoginItemSettings({ openAtLogin: item.checked });
      },
    },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  let icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png'));
  if (!icon.isEmpty()) icon = icon.resize({ width: 32, height: 32 });
  tray = new Tray(icon);
  tray.setToolTip('Muse 桌宠');
  tray.on('click', () => { if (win) { win.isVisible() ? win.hide() : win.show(); buildTrayMenu(); } });
  buildTrayMenu();
}

// ---------- 全局按键检测（只识别组合键类型，不记录内容、不拦截） ----------
function startKeyHook() {
  let uIOhook, UiohookKey;
  try {
    ({ uIOhook, UiohookKey } = require('uiohook-napi'));
  } catch (e) {
    console.warn('[pet] uiohook-napi 加载失败，降级为剪贴板轮询检测复制:', e.message);
    startClipboardFallback();
    return;
  }
  let lastDelete = 0;
  // 打字爆发检测：2.5 秒内 ≥6 次普通按键 → 视为正在打字
  let typingCount = 0, typingWindowStart = 0, lastTypingSent = 0;
  const isModifierKey = (code) =>
    code === UiohookKey.Ctrl || code === UiohookKey.Shift || code === UiohookKey.Alt ||
    code === UiohookKey.Meta || code === UiohookKey.CapsLock || code === UiohookKey.Tab;

  uIOhook.on('keydown', (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl) {
      if (e.keycode === UiohookKey.C) sendAction('copy');
      else if (e.keycode === UiohookKey.V) sendAction('paste');
      else if (e.keycode === UiohookKey.X) sendAction('cut');
      else if (e.keycode === UiohookKey.S) sendAction('save');
      else if (e.keycode === UiohookKey.Z) sendAction('undo');
      else if (e.keycode === UiohookKey.A) sendAction('selectall');
      else if (e.keycode === UiohookKey.F) sendAction('find');
      return;
    }
    if (e.keycode === UiohookKey.Delete || e.keycode === UiohookKey.Backspace) {
      const now = Date.now();
      if (now - lastDelete > 1200) { lastDelete = now; sendAction('delete'); }
      return;
    }
    if (e.keycode === UiohookKey.F5) { sendAction('refresh'); return; }
    if (e.keycode === UiohookKey.Printscreen) { sendAction('screenshot'); return; }

    // 普通按键 → 打字爆发检测
    if (!isModifierKey(e.keycode)) {
      const now = Date.now();
      if (now - typingWindowStart > 2500) { typingWindowStart = now; typingCount = 0; }
      typingCount++;
      if (typingCount >= 6 && now - lastTypingSent > 5000) {
        lastTypingSent = now;
        sendAction('typing');
      }
    }
  });
  try { uIOhook.start(); } catch (e) {
    console.warn('[pet] 全局钩子启动失败，降级为剪贴板轮询:', e.message);
    startClipboardFallback();
  }
  app.on('before-quit', () => { try { uIOhook.stop(); } catch (_) {} });
}

// ---------- 系统闲置检测（离开 → 打盹，回来 → 打招呼） ----------
function startIdleWatch() {
  let afkSent = false;
  setInterval(() => {
    try {
      const idleSec = powerMonitor.getSystemIdleTime();
      if (idleSec > 300 && !afkSent) { afkSent = true; sendAction('afk'); }
      else if (idleSec < 30 && afkSent) { afkSent = false; sendAction('active'); }
    } catch (_) {}
  }, 20000);
}

// 降级方案：仅检测剪贴板内容是否变化（只比对长度+哈希，不保存、不上报内容）
function startClipboardFallback() {
  let lastSig = '';
  const sig = () => {
    const t = clipboard.readText() || '';
    let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
    return t.length + ':' + h;
  };
  lastSig = sig();
  setInterval(() => {
    const s = sig();
    if (s !== lastSig) { lastSig = s; if (!s.startsWith('0:')) sendAction('copy'); }
  }, 600);
}

// ---------- 拖动（渲染层上报鼠标位移） ----------
ipcMain.on('pet-drag', (_e, dx, dy) => {
  if (!win) return;
  const [x, y] = win.getPosition();
  win.setPosition(x + dx, y + dy);
});
ipcMain.handle('pet-get-size', () => SIZES[settings.size] || SIZES.medium);

// 渲染层右键 → 原生上下文菜单
// 注意：不要把渲染层 screenX/screenY 传给 popup —— Windows 高 DPI/多屏下会偏移跑飞。
// 不传 x/y 时 Electron 会自动在鼠标位置弹出，这是最稳的方式。
ipcMain.on('pet-menu', () => {
  const send = (a) => () => sendAction(a);
  const template = [
    { label: '💬 聊聊天', click: () => openChatWindow() },
    { type: 'separator' },
    { label: '🎉 跳个舞', click: send('dance') },
    { label: '🤗 摸摸头', click: send('petting') },
    { label: '💬 说句话', click: send('talk') },
    {
      label: '🌈 日常活动', submenu: [
        { label: '🏃 跑个步', click: send('run') },
        { label: '🎵 听会儿歌', click: send('music') },
        { label: '📖 看会儿书', click: send('read') },
        { label: '🎮 玩会儿游戏', click: send('game') },
        { label: '🐱 撸撸猫', click: send('petcat') },
        { label: '🌷 浇浇花', click: send('water') },
      ],
    },
    {
      label: '🌈 生活场景', submenu: [
        { label: '😴 趴桌午睡', click: send('desknap') },
        { label: '🤣 叉腰大笑', click: send('laugh') },
        { label: '🪑 摇椅听歌', click: send('chair') },
        { label: '☕ 发呆搅咖啡', click: send('coffee') },
        { label: '🎒 背包出门', click: send('travel') },
      ],
    },
    {
      label: '👤 切换形象', submenu: [
        { label: '✨ 晓晓（原始）', type: 'radio', checked: settings.char === 'xiaoxiao', click: () => { settings.char = 'xiaoxiao'; saveSettings(); sendAction('char_xiaoxiao'); } },
        { label: '🍼 满满（宝宝）', type: 'radio', checked: settings.char === 'manman', click: () => { settings.char = 'manman'; saveSettings(); sendAction('char_manman'); } },
        { label: '👧 念念（姐姐）', type: 'radio', checked: settings.char === 'niannian', click: () => { settings.char = 'niannian'; saveSettings(); sendAction('char_niannian'); } },
      ],
    },
    { type: 'separator' },
    { label: '😴 去睡觉', click: send('sleep') },
    { label: '⏰ 醒醒啦', click: send('wake') },
    { type: 'separator' },
    {
      label: '调整大小', submenu: [
        { label: '小', type: 'radio', checked: settings.size === 'small', click: () => applySize('small') },
        { label: '中', type: 'radio', checked: settings.size === 'medium', click: () => applySize('medium') },
        { label: '大', type: 'radio', checked: settings.size === 'large', click: () => applySize('large') },
      ],
    },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() },
  ];
  Menu.buildFromTemplate(template).popup({ window: win });
});

// 渲染层菜单改大小 / 退出
ipcMain.on('pet-set-size', (_e, size) => { if (SIZES[size]) applySize(size); });
ipcMain.on('pet-quit', () => app.quit());

// ---------- 聊天 IPC ----------
ipcMain.on('chat-open', () => openChatWindow());
ipcMain.on('chat-minimize', () => { if (chatWin && !chatWin.isDestroyed()) chatWin.minimize(); });
ipcMain.on('chat-close', () => { if (chatWin && !chatWin.isDestroyed()) chatWin.hide(); });

ipcMain.handle('chat-get-config', () => settings.llm || {});
ipcMain.on('chat-save-config', (_e, cfg) => {
  settings.llm = Object.assign({}, settings.llm, cfg || {});
  saveSettings();
});

ipcMain.handle('chat-get-history', () => loadChatHistory());
ipcMain.on('chat-clear-history', () => saveChatHistory({ messages: [] }));

ipcMain.on('chat-abort', () => { if (chatAbort) { chatAbort.abort(); chatAbort = null; } });

ipcMain.on('chat-send', async (e, text) => {
  const sender = e.sender;
  const cfg = settings.llm || {};
  const content = String(text || '').slice(0, 4000).trim();
  if (!content) return;
  if (!cfg.apiKey || !cfg.baseUrl || !cfg.model) {
    sender.send('chat-error', '请先点右上角 ⚙ 设置接口地址、API Key 和模型');
    return;
  }

  const hist = loadChatHistory();
  hist.messages.push({ role: 'user', content, ts: Date.now() });
  saveChatHistory(hist);

  const systemPrompt = (cfg.mode === 'companion' ? COMPANION_PROMPT : CHAT_PROMPT);
  const context = hist.messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-24)
    .map((m) => ({ role: m.role, content: m.content }));
  const messages = [{ role: 'system', content: systemPrompt }, ...context];

  chatAbort = new AbortController();
  sendAction('thinking');
  try {
    const full = await llm.chatStream({
      baseUrl: cfg.baseUrl,
      apiKey: cfg.apiKey,
      model: cfg.model,
      messages,
      signal: chatAbort.signal,
      onDelta: (d) => { if (!sender.isDestroyed()) sender.send('chat-chunk', d); },
    });
    const reply = (full || '').trim() || '（我好像走神了…再说一次好不好）';
    hist.messages.push({ role: 'assistant', content: reply, ts: Date.now() });
    saveChatHistory(hist);
    if (!sender.isDestroyed()) sender.send('chat-done', reply);
    sendAction('chat-done');
  } catch (err) {
    if (err && err.aborted) {
      if (!sender.isDestroyed()) sender.send('chat-done', '');
    } else if (!sender.isDestroyed()) {
      sender.send('chat-error', (err && err.message) || '对话失败，请重试');
    }
    sendAction('chat-done');
  } finally {
    chatAbort = null;
  }
});

// 对话人设
const CHAT_PROMPT =
  '你是「小小」，一只住在用户 Windows 桌面右下角的可爱桌宠，性格活泼俏皮、温暖治愈。' +
  '你以桌宠伙伴的身份和用户日常闲聊，说话简短自然（一般不超过三句），像朋友一样，偶尔卖萌，不端着、不说教。' +
  '不要提及你是程序或语言模型，角色上你就是那只小小的桌宠。';
const COMPANION_PROMPT =
  '你是「小小」，一只住在用户桌面上的陪伴桌宠，是用户贴心的私人伙伴。现在处于「陪伴模式」：' +
  '多倾听、多共情，关心用户的感受和状态；回应温暖真诚，适时安慰或鼓励；说话不长篇大论，像坐在身边的朋友。' +
  '不评判、不说教；遇到严肃的专业问题坦诚说明不确定。不要提及你是程序或语言模型。';

app.whenReady().then(() => {
  loadSettings();
  createWindow();
  createTray();
  startKeyHook();
  startIdleWatch();
  scheduleProactiveCare();
  if (settings.autoStart) app.setLoginItemSettings({ openAtLogin: true });
});

app.on('window-all-closed', (e) => { e.preventDefault(); }); // 靠托盘退出
app.on('second-instance', () => { if (win) { win.show(); } });
