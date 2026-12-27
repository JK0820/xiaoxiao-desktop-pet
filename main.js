'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, clipboard, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');

// 单实例
if (!app.requestSingleInstanceLock()) { app.quit(); }

const SIZES = { small: 180, medium: 240, large: 320 }; // 宠物本体边长(px)，窗口另加气泡高度
const BUBBLE_H = 64;

let win = null;
let tray = null;
let settings = { size: 'medium', x: null, y: null, autoStart: false };
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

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
  win.on('moved', () => {
    const [wx, wy] = win.getPosition();
    settings.x = wx; settings.y = wy; saveSettings();
  });
  win.on('closed', () => { win = null; });
}

function sendAction(action) {
  if (win && !win.isDestroyed()) win.webContents.send('pet-action', action);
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
ipcMain.on('pet-menu', (e, screenX, screenY) => {
  const send = (a) => () => sendAction(a);
  const template = [
    { label: '🎉 跳个舞', click: send('dance') },
    { label: '🤗 摸摸头', click: send('petting') },
    { label: '💬 说句话', click: send('talk') },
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
  Menu.buildFromTemplate(template).popup({
    window: win,
    x: Math.round(screenX),
    y: Math.round(screenY),
  });
});

// 渲染层菜单改大小 / 退出
ipcMain.on('pet-set-size', (_e, size) => { if (SIZES[size]) applySize(size); });
ipcMain.on('pet-quit', () => app.quit());

app.whenReady().then(() => {
  loadSettings();
  createWindow();
  createTray();
  startKeyHook();
  startIdleWatch();
  if (settings.autoStart) app.setLoginItemSettings({ openAtLogin: true });
});

app.on('window-all-closed', (e) => { e.preventDefault(); }); // 靠托盘退出
app.on('second-instance', () => { if (win) { win.show(); } });
