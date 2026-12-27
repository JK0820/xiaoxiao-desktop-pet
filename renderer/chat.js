'use strict';
/* ============ 和小小聊天 · 渲染层 ============ */
const $ = (id) => document.getElementById(id);
const messagesEl = $('messages');
const inputEl = $('input');
const sendBtn = $('send-btn');
const stopBtn = $('stop-btn');
const setupHint = $('setup-hint');
const settingsPanel = $('settings-panel');
const modeBtn = $('mode-btn');
const modeLabel = $('mode-label');

/* ---- 服务商预设 ---- */
const PRESETS = {
  // 注意：deepseek-chat / deepseek-reasoner 已于 2026-07 下线，现用 deepseek-flash / deepseek-v4-pro
  deepseek: { baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash' },
  kimi:     { baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  zhipu:    { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  openai:   { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  ollama:   { baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:3b' },
  custom:   { baseUrl: '', model: '' },
};

let config = { preset: 'deepseek', baseUrl: '', apiKey: '', model: '', mode: 'chat' };
let streaming = false;
let streamBubble = null;

/* ============ 消息渲染 ============ */
function addBubble(role, text, opts = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'msg ' + (role === 'user' ? 'user' : 'pet');
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  wrap.appendChild(bubble);
  if (opts.note) {
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = opts.note;
    wrap.appendChild(meta);
  }
  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return bubble;
}
function addNote(text, isErr) {
  const el = document.createElement('div');
  el.className = isErr ? 'err-note' : 'sys-note';
  el.textContent = text;
  messagesEl.appendChild(el);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}
function appendStream(text) {
  if (!streamBubble) {
    streamBubble = addBubble('pet', '');
    streamBubble.classList.add('streaming');
  }
  streamBubble.textContent += text;
  messagesEl.scrollTop = messagesEl.scrollHeight;
}
function finishStream(text) {
  if (streamBubble) {
    streamBubble.classList.remove('streaming');
    if (text != null && text !== streamBubble.textContent) streamBubble.textContent = text;
    if (!streamBubble.textContent) streamBubble.textContent = '（没有返回内容）';
    streamBubble = null;
  }
}

/* ============ 状态 ============ */
function setStreaming(on) {
  streaming = on;
  sendBtn.hidden = on;
  stopBtn.hidden = !on;
  inputEl.disabled = on;
}
function refreshModeUI() {
  const companion = config.mode === 'companion';
  modeLabel.textContent = companion ? '陪伴模式 · 温柔倾听' : '闲聊模式';
  modeBtn.textContent = companion ? '💬 闲聊' : '🤝 陪伴';
  modeBtn.classList.toggle('companion', companion);
}
function refreshSetupHint() {
  setupHint.hidden = !!config.apiKey;
}

/* ============ 发送 ============ */
async function send() {
  const text = inputEl.value.trim();
  if (!text || streaming) return;
  inputEl.value = '';
  autoGrow();
  addBubble('user', text);
  if (!config.apiKey) {
    addNote('还没有设置 API Key：点右上角 ⚙ 填入后就能聊天啦', true);
    return;
  }
  setStreaming(true);
  window.chat.send(text);
}

sendBtn.addEventListener('click', send);
stopBtn.addEventListener('click', () => window.chat.abort());
inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    send();
  }
});
function autoGrow() {
  inputEl.style.height = 'auto';
  inputEl.style.height = Math.min(inputEl.scrollHeight, 110) + 'px';
}
inputEl.addEventListener('input', autoGrow);

/* ============ 主进程事件 ============ */
window.chat.onChunk(appendStream);
window.chat.onDone((full) => {
  finishStream(full);
  setStreaming(false);
  inputEl.focus();
});
window.chat.onError((msg) => {
  finishStream('');
  setStreaming(false);
  addNote(msg || '出错了，请重试', true);
});
window.chat.onProactive((text) => {
  addBubble('pet', text, { note: '小小来找你啦' });
});

/* ============ 模式切换 ============ */
modeBtn.addEventListener('click', () => {
  config.mode = config.mode === 'companion' ? 'chat' : 'companion';
  refreshModeUI();
  window.chat.saveConfig({ mode: config.mode });
  addNote(config.mode === 'companion'
    ? '已切换到 🤝 陪伴模式：想说什么都可以，我认真听着'
    : '已切换到 💬 闲聊模式');
});

/* ============ 设置面板 ============ */
function openSettings() {
  $('preset').value = config.preset || 'custom';
  $('base-url').value = config.baseUrl || '';
  $('api-key').value = config.apiKey || '';
  $('model').value = config.model || '';
  settingsPanel.hidden = false;
}
$('settings-btn').addEventListener('click', openSettings);
$('settings-close').addEventListener('click', () => { settingsPanel.hidden = true; });
settingsPanel.addEventListener('click', (e) => { if (e.target === settingsPanel) settingsPanel.hidden = true; });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !settingsPanel.hidden) settingsPanel.hidden = true;
});
$('key-toggle').addEventListener('click', () => {
  const f = $('api-key');
  f.type = f.type === 'password' ? 'text' : 'password';
});
$('preset').addEventListener('change', () => {
  const p = PRESETS[$('preset').value];
  if (p) { $('base-url').value = p.baseUrl; $('model').value = p.model; }
  // Ollama 本地接口无需真实 Key，自动补占位 Key，避免“请先填 Key”卡住
  if ($('preset').value === 'ollama' && !$('api-key').value.trim()) {
    $('api-key').value = 'ollama';
  }
});
$('settings-save').addEventListener('click', () => {
  config.preset = $('preset').value;
  config.baseUrl = $('base-url').value.trim();
  config.apiKey = $('api-key').value.trim();
  config.model = $('model').value.trim();
  window.chat.saveConfig({
    preset: config.preset,
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
  });
  settingsPanel.hidden = true;
  refreshSetupHint();
  addNote('设置好啦！可以开始聊天了');
});

/* ============ 清空记录 ============ */
$('clear-btn').addEventListener('click', () => {
  window.chat.clearHistory();
  messagesEl.innerHTML = '';
  addNote('聊天记录已清空');
});

/* ============ 窗口按钮 ============ */
$('min-btn').addEventListener('click', () => window.chat.minimize());
$('close-btn').addEventListener('click', () => window.chat.close());

/* ============ 启动 ============ */
(async function init() {
  config = Object.assign(config, await window.chat.getConfig());
  // 旧配置迁移：早期版本 Ollama 预设误写 qwen2.5:7b（本地实际安装 qwen2.5:3b），自动纠正
  if (/(:\/\/|@)?(localhost|127\.0\.0\.1):11434/.test(config.baseUrl || '') && config.model === 'qwen2.5:7b') {
    config.model = 'qwen2.5:3b';
    window.chat.saveConfig({ model: config.model });
  }
  refreshModeUI();
  refreshSetupHint();

  const hist = await window.chat.getHistory();
  const msgs = (hist && hist.messages) || [];
  if (msgs.length === 0) {
    addBubble('pet', '嗨，我是小小～ 你的桌面陪伴搭子！想聊什么都行，点右上角 ⚙ 设置好模型就能开始啦');
  } else {
    for (const m of msgs.slice(-80)) {
      addBubble(m.role === 'user' ? 'user' : 'pet', m.content,
        m.proactive ? { note: '小小来找你啦' } : {});
    }
    const note = document.createElement('div');
    note.className = 'sys-note';
    note.textContent = '—— 以上是最近的聊天记录 ——';
    messagesEl.appendChild(note);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }
})();
