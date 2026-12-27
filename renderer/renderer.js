'use strict';
/* =====================================================================
 * Muse 桌宠 · 动作引擎
 * 参考 Shimeji / Clover Shimeji / EduWork 桌宠的分层设计：
 *   基础状态（循环 clip） ← 一次性动作（临时覆盖） ← 特效/粒子/台词
 * 动作回退链：缺失 clip → happy → idle
 * ===================================================================== */

const stage = document.getElementById('stage');
const video = document.getElementById('pet-video');
const fallback = document.getElementById('pet-fallback');
const bubble = document.getElementById('bubble');
const bubbleText = document.getElementById('bubble-text');
const fxLayer = document.getElementById('fx');

/* =====================================================================
 * 三角色系统（晓晓 · 满满 · 念念）
 * 晓晓：webm 视频态 + 单帧行作（CSS 微动）；满满/念念：12 帧逐帧动画
 * ===================================================================== */
const ACT_NAMES = ['run','music','read','game','petcat','water','desknap','laugh','chair','coffee','travel'];
const EXPR_NAMES = ['happy','excited','surprised','sad','crying','sleepy','think','shy'];

function buildChar(id, label, opts = {}) {
  const frameCount = opts.frames || 1;
  const expr = {}; EXPR_NAMES.forEach(n => expr[n] = `../assets/ch_${id}/expr/${n}.png`);
  const act = {}; const actvid = {};
  ACT_NAMES.forEach(n => {
    act[n] = Array.from({ length: frameCount }, (_, i) => `../assets/ch_${id}/act/${n}_${i}.png`);
    actvid[n] = `../assets/ch_${id}/actvid/${n}.webm`;
  });
  if (opts.idleFrames) {
    act.idle = Array.from({ length: opts.idleFrames }, (_, i) => `../assets/ch_${id}/act/idle_${i}.png`);
    actvid.idle = `../assets/ch_${id}/actvid/idle.webm`;
  }
  /* 剔除指定坏帧（如切帧产生的双形象帧） */
  if (opts.dropFrames) {
    for (const [name, idxs] of Object.entries(opts.dropFrames)) {
      if (act[name]) act[name] = act[name].filter((_, i) => !idxs.includes(i));
    }
  }
  return { id, label, fullbody: `../assets/ch_${id}/fullbody.png`, expr, act, actvid,
           useVideo: !!opts.useVideo, frameCount };
}
const CHARS = {
  xiaoxiao: buildChar('xiaoxiao', '晓晓', { frames: 24, useVideo: true }),
  manman:   buildChar('manman', '满满', { frames: 24, idleFrames: 24,
             dropFrames: { chair: [3,4,5,6,7,8,9,10,11] } }),
  niannian: buildChar('niannian', '念念', { frames: 24, idleFrames: 24 }),
};
let currentChar = 'xiaoxiao';
function CH() { return CHARS[currentChar]; }

/* 形象切换：立即在桌面显示切换后的形象 */
function switchChar(id) {
  if (!CHARS[id] || id === currentChar) return;
  stopAct(); hideExpression();
  currentChar = id;
  busyUntil = 0;
  fallback.src = CH().fullbody;
  // 立即按当前基础状态重绘（视频 / 全身影 / 帧动画自动路由）
  doAction(sleeping ? 'sleeping' : (currentBase || 'idle'), { silent: true });
  say(`我是${CH().label}哦～`, 2400);
  cheer(3);
  setTimeout(() => { if (!dragging && Date.now() > busyUntil && !sleeping) doAction('greet'); }, 600);
}

/* ---------------- clip 与回退链 ---------------- */
const CLIPS = {
  idle: '../assets/idle.webm',
  happy: '../assets/happy.webm',
  waking: '../assets/waking.webm',
  working: '../assets/working.webm',
};
const CLIP_FALLBACK = { working: 'happy', waking: 'happy', happy: 'idle' };

/* ---------------- 台词库（含时段变体） ---------------- */
const LINES = {
  wake: ['早上好！{name}醒啦～', '嘿嘿，{name}来陪你啦', '新的一天，冲鸭！', '早安，今天想做点什么？'],
  click: ['嘿嘿，痒痒的', '{name}在这里～', '摸摸头，开心！', '我在我在～', '今天也要加油哦', '再摸一下嘛'],
  dblclick: ['飞起来啦！', '跳一跳，更精神！', '芜湖～', '哇，再来一次！'],
  triple: ['哇！是连击！', '被你玩坏啦～', '三连！最强！'],
  copy: ['收好啦！', '复制成功，我帮你记着', '拿到了拿到了', '已存入小金库！'],
  paste: ['给你！', '贴好啦', '接住～', '粘贴完成！'],
  cut: ['剪下来啦', '咔嚓，收走咯', '剪好啦，给你留着'],
  delete: ['删掉啦…', '呜，舍不得', '好吧，清理干净啦', '没了没了', '断舍离，佩服！'],
  save: ['保存好啦，安心！', '存档成功', '稳稳的，放心吧', '安全感+1'],
  undo: ['撤回啦', '当作没发生过～', '时光倒流！', '后悔药吃好啦'],
  selectall: ['全都选中啦！', '一网打尽！', '全选！气势要有！'],
  find: ['找什么呢？我帮你看看', '放大镜出动！', '搜索中…滴滴滴'],
  refresh: ['转一圈，刷新！', '焕然一新！', '刷好啦，快看看'],
  screenshot: ['咔嚓！上镜啦', '拍好啦，记得好看一点哦', '茄子～'],
  drag: ['哎呀，去哪儿呀', '飞咯飞咯', '轻点轻点～', '我恐高！'],
  petting: ['呼噜呼噜～', '好舒服…', '再摸一会儿嘛', '幸福得冒泡了'],
  dance: ['一起来跳舞！', '♪ 动感光波！', '扭扭更健康～', '音乐起！'],
  sleep: ['困了…先睡会儿', '晚安，梦里见', '呼…zzz', '充电中，请勿打扰'],
  wakeUp: ['嗯？我睡着了吗', '醒啦醒啦！', '伸个懒腰～', '有精神了！'],
  think: ['嗯…让我想想', '在琢磨一个哲学问题', '思考人生中…'],
  stretch: ['啊～～伸个懒腰', '舒展一下筋骨', '满血复活！'],
  surprised: ['诶？！', '吓我一跳！', '发生甚么事了', '哇哦！'],
  wave: ['嗨～看到我了吗', '挥手手！', '在这里哦～'],
  idle: ['……', '哼哼～♪', '在想什么呢', '陪你发会儿呆', '记得喝水哦', '坐久了，活动一下吧', '今天心情不错呀'],
  idle_morning: ['早上能量满格！', '一日之计在于晨～', 'morning！一起加油'],
  idle_noon: ['午饭吃什么呀', '中午要休息一下哦', '好困，但陪你！'],
  idle_evening: ['晚上好呀', '今天辛苦啦', '放松一下吧～'],
  idle_night: ['夜深了，早点休息哦', '熬夜伤身体…', '月亮都睡了…', '明天再继续吧'],
  typing: ['哇，打字好快！', '认真工作的样子最帅', '加油加油！键盘敲起来', '我在旁边陪着你'],
  afk: ['你不在吗？我先打个盹', '唔…好无聊，睡会儿', '人呢人呢？'],
  active: ['欢迎回来！{name}想你了', '你回来啦～', '{name}一直在这里等你', '继续继续！'],
  high_mood: ['{name}今天超开心的！', '有你陪着真好', '幸福指数爆表！'],
  run:    ['跑起来跑起来！{name}追你呀', '运动时间到～', '呼哧呼哧…锻炼使人快乐', '{name}跑得最快啦！'],
  music:  ['♪ 这首歌真好听～', '音乐时间！{name}一起摇摆', '♪♫♬ 耳机一戴，谁都不爱', '这首歌好治愈'],
  read:   ['书里有新世界～', '安静看会儿书', '这一页好精彩！', '知识就是力量！'],
  game:   ['开冲开冲！', '这局我超厉害的', '游戏使人快乐～', '耶！过关啦！'],
  petcat: ['喵～小猫咪好软', '呼噜呼噜～撸猫中', '小可爱看镜头！', '有猫万事足！'],
  water:  ['小花小花喝水啦', '浇浇水，快快长', '花花今天也精神！', '园艺时间～'],
  desknap: ['午安…先趴一会儿', '书桌当枕头…zzz', '充个电，五分钟就好', '梦到好吃的了…'],
  laugh:  ['哈哈哈哈哈！', '笑死我了哈哈哈', '太好笑啦！', '哈哈哈肚子疼！'],
  chair:  ['摇啊摇～真舒服', '这首歌循环播放！', '摇椅 + 音乐 = 幸福', '♪ 悠哉悠哉～'],
  coffee: ['搅一搅…发个呆', '咖啡闻着好香', '好无聊呀…陪你', '方糖转圈圈～'],
  travel: ['出发出发！', '背包已就位！', '世界那么大，去看看！', '旅行开始啦～'],
};

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

/* ---------------- 动作注册表 ----------------
 * clip     : 视频素材（走回退链）
 * effect   : CSS 特效类名（挂在 #stage）
 * expr     : 表情立绘名（EXPR_IMG 中的 key）
 * hold     : 占用时长（ms），期间不被待机动作打断
 * loop     : 是否作为基础循环状态
 * particles: 触发的粒子类型
 * lines    : 台词 key
 */
const ACTIONS = {
  /* —— 基础状态（循环） —— */
  idle:     { clip: 'idle', loop: true },
  working:  { clip: 'working', loop: true, expr: 'think', exprHold: 0 },
  sleeping: { clip: 'idle', loop: true, effect: 'doze', particles: 'zzz', expr: 'sleepy', exprHold: 0 },

  /* —— 一次性动作 —— */
  happy:     { clip: 'happy', effect: 'pop', expr: 'happy', hold: 2400, particles: 'heart', lines: 'click' },
  waking:    { clip: 'waking', effect: null, expr: 'surprised', hold: 3000, lines: 'wake' },
  dance:     { clip: 'happy', effect: 'dance', expr: 'excited', hold: 3800, particles: 'note', lines: 'dance' },
  jump:      { clip: 'happy', effect: 'jump', expr: 'excited', hold: 2200, particles: 'sparkle', lines: 'dblclick' },
  spin:      { clip: 'happy', effect: 'spin', expr: 'excited', hold: 2200, particles: 'sparkle', lines: 'undo' },
  stretch:   { clip: 'idle', effect: 'stretch', expr: 'sleepy', hold: 2400, lines: 'stretch' },
  sway:      { clip: 'idle', effect: 'sway', expr: 'happy', hold: 2600, lines: 'idle' },
  nod:       { clip: 'happy', effect: 'nod', expr: 'happy', hold: 1900, lines: 'click' },
  shake:     { clip: 'idle', effect: 'shake', expr: 'surprised', hold: 1900, lines: 'surprised' },
  surprised: { clip: 'waking', effect: 'pop', expr: 'surprised', hold: 2200, particles: 'sparkle', lines: 'surprised' },
  sad:       { clip: 'idle', effect: 'sad', expr: 'sad', hold: 2600, particles: 'drop', lines: 'delete' },
  peek:      { clip: 'working', effect: 'peek', expr: 'think', hold: 2400, lines: 'find' },
  think:     { clip: 'working', effect: 'think', expr: 'think', hold: 2800, lines: 'think' },
  celebrate: { clip: 'happy', effect: 'celebrate', expr: 'excited', hold: 3200, particles: 'confetti', lines: 'triple' },
  petting:   { clip: 'happy', effect: 'sway', expr: 'shy', hold: 2600, particles: 'heart', lines: 'petting' },
  fall:      { clip: 'waking', effect: 'fall', expr: 'surprised', hold: 2200, particles: 'drop', lines: 'drag' },
  wave:      { clip: 'happy', effect: 'wave', expr: 'happy', hold: 2400, lines: 'wave' },
  greet:     { clip: 'waking', effect: 'pop', expr: 'happy', hold: 2600, particles: 'sparkle', lines: 'active' },
  idle_talk: { clip: 'idle', effect: null, expr: 'happy', hold: 2600, lines: 'idle' },

  /* —— 日常生活动作（全身立绘） —— */
  run:    { clip: 'idle', effect: null, act: 'run',    expr: 'excited', hold: 4200, particles: 'sweat',  lines: 'run' },
  music:  { clip: 'idle', effect: null, act: 'music',  expr: 'happy',   hold: 4600, particles: 'note',   lines: 'music' },
  read:   { clip: 'idle', effect: null, act: 'read',   expr: 'think',   hold: 4800, particles: 'sparkle', lines: 'read' },
  game:   { clip: 'idle', effect: null, act: 'game',   expr: 'excited', hold: 4600, particles: 'sparkle', lines: 'game' },
  petcat: { clip: 'idle', effect: null, act: 'petcat', expr: 'shy',     hold: 4800, particles: 'heart',  lines: 'petcat' },
  water:  { clip: 'idle', effect: null, act: 'water',  expr: 'happy',   hold: 4600, particles: 'drop',   lines: 'water' },
  desknap:{ clip: 'idle', effect: null, act: 'desknap', expr: 'sleepy', hold: 5200, particles: 'zzz',    lines: 'desknap' },
  laugh:  { clip: 'happy', effect: null, act: 'laugh', expr: 'excited', hold: 4200, particles: 'sparkle', lines: 'laugh' },
  chair:  { clip: 'idle', effect: null, act: 'chair',  expr: 'happy',   hold: 5200, particles: 'note',   lines: 'chair' },
  coffee: { clip: 'idle', effect: null, act: 'coffee', expr: 'think',   hold: 5200, particles: 'drop',   lines: 'coffee' },
  travel: { clip: 'happy', effect: null, act: 'travel', expr: 'excited', hold: 4800, particles: 'sparkle', lines: 'travel' },
};

/* ---------------- 运行时状态 ---------------- */
let currentClip = '';
let currentBase = 'idle';      // 基础状态：idle / working / sleeping
let busyUntil = 0;             // 一次性动作占用截止时间
let bubbleTimer = null;
let dragging = false;
let effectTimer = null;
let affection = 50;            // 心情值 0~100
let sleeping = false;
let lastActionName = '';

/* ---------------- 视频播放（带回退链） ---------------- */
function resolveClip(name) {
  if (CLIPS[name]) return name;
  return CLIP_FALLBACK[name] || 'idle';
}
function playClip(name, { loop = true } = {}) {
  const clip = resolveClip(name);
  if (!CH().useVideo) {
    // 无内置视频角色：优先用动作视频（像视频一样流畅），缺素材回退帧循环/全身影
    currentClip = clip;
    if (!sleeping && startActVideo('idle', { loop: true, base: true })) return;
    if (!sleeping && CH().act.idle && CH().act.idle.length > 1) {
      startFrameLoop(CH().act.idle, { base: true });
    } else {
      stopAct();
      video.style.visibility = 'hidden';
      fallback.style.display = 'block';
      fallback.style.visibility = '';
    }
    return;
  }
  // 视频角色（晓晓）
  video.style.visibility = '';
  fallback.style.display = 'none';
  fallback.style.visibility = '';
  if (currentClip !== clip) {
    currentClip = clip;
    video.src = CLIPS[clip];
  }
  video.loop = loop;
  video.play().catch(() => { video.style.display = 'none'; fallback.style.display = 'block'; });
}

/* ---------------- 台词气泡 ---------------- */
function say(text, ms = 2200) {
  bubbleText.textContent = text.replace(/\{name\}/g, CH().label);
  bubble.classList.add('show');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => bubble.classList.remove('show'), ms);
}
function sayLine(key, ms) {
  let pool = LINES[key];
  if (!pool || !pool.length) pool = LINES.idle;
  say(pick(pool), ms);
}

/* ---------------- 特效动画（叠加在 stage 上） ---------------- */
const EFFECT_CLASSES = ['jump', 'sad', 'pop', 'dance', 'spin', 'stretch', 'sway',
  'nod', 'shake', 'think', 'peek', 'celebrate', 'fall', 'wave', 'doze'];
function animate(cls, ms = 850) {
  stage.classList.remove(...EFFECT_CLASSES);
  if (!cls) return;
  void stage.offsetWidth; // 重启动画
  stage.classList.add(cls);
  clearTimeout(effectTimer);
  // doze 为常驻特效（随基础状态切换才清除），不设自动移除
  if (cls !== 'doze') effectTimer = setTimeout(() => stage.classList.remove(cls), ms);
}

/* ---------------- 粒子系统 ---------------- */
const PARTICLE_CHARS = {
  heart: ['❤', '💕', '💗', '✨'],
  zzz: ['💤', 'z', 'Z', '😴'],
  sparkle: ['✨', '⭐', '🌟'],
  note: ['♪', '♫', '♬', '🎵'],
  drop: ['💧', '😢', '💦'],
  confetti: ['🎉', '🎊', '✨', '⭐', '💛', '💜', '🧡'],
  sweat: ['😅', '💦', '💧'],
};
function spawnParticles(type, count = 6) {
  const chars = PARTICLE_CHARS[type];
  if (!chars || !fxLayer) return;
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.className = 'fx-particle fx-' + type;
    el.textContent = pick(chars);
    const x = 12 + Math.random() * 76;   // % 横向散布
    const drift = (Math.random() * 60 - 30).toFixed(0);
    el.style.left = x + '%';
    el.style.bottom = (8 + Math.random() * 30) + '%';
    el.style.setProperty('--drift', drift + 'px');
    el.style.animationDelay = (Math.random() * 350) + 'ms';
    el.style.fontSize = (12 + Math.random() * 12) + 'px';
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }
}

/* ---------------- 表情系统（表情立绘层，按当前角色取素材） ---------------- */
function exprPath(name) { return CH().expr[name] || null; }
/* 表情动画类（与 style.css 中 #expr-layer.expr-* 对应） */
const EXPR_ANIM = {
  happy: 'expr-happy', excited: 'expr-excited', surprised: 'expr-surprised',
  sad: 'expr-sad', crying: 'expr-crying', sleepy: 'expr-sleepy',
  think: 'expr-think', shy: 'expr-shy',
};
/* 表情粒子符号 */
const EXPR_FX = {
  happy: ['✨','💛','⭐'], excited: ['🎉','✨','⭐','💫'],
  surprised: ['❗','✨','💥'], sad: ['💧','💧','💭'],
  crying: ['💧','😢','💦'], sleepy: ['💤','💤','🌙'],
  think: ['💭','❓','✨'], shy: ['❤','💕','🩷'],
};

const exprLayer = document.getElementById('expr-layer');
const exprFx = document.getElementById('expr-fx');
let exprTimer = null;

/* 显示所有权：base=底层形象 / act=全身动作帧 / expr=表情立绘
 * 同一时刻只有一个层可见，避免表情/动作弹出时底层形象透出 */
let dispOwner = 'base';
let dispToken = 0;

function showExpression(name, duration = 2200) {
  const src = exprPath(name);
  if (!exprLayer || !src) return;
  stopAct(); // 与全身动作立绘互斥（不恢复底层，onload 后统一隐藏）
  actLayer.className = ''; // 瞬时清除动作层，避免淡出窗口内双层叠加
  // 切换图片（预加载后显示）
  const img = new Image();
  img.onload = () => {
    /* ★ 表情显示期间隐藏底层形象，避免两层叠加 */
    dispOwner = 'expr';
    dispToken++;
    video.style.visibility = 'hidden';
    fallback.style.visibility = 'hidden';
    exprLayer.src = src;
    // 重启动画
    exprLayer.className = '';
    void exprLayer.offsetWidth;
    exprLayer.classList.add('show', EXPR_ANIM[name] || '');
    // 表情粒子
    spawnExprFx(name);
    clearTimeout(exprTimer);
    if (duration > 0) {
      exprTimer = setTimeout(() => hideExpression(), duration);
    }
  };
  img.src = src;
}

function hideExpression() {
  if (!exprLayer) return;
  exprLayer.classList.remove('show');
  const tk = ++dispToken;
  // 动画类延迟清除（等淡出完成），并恢复基础显示（仅当没有新层接管）
  setTimeout(() => {
    if (dispOwner === 'expr' && tk === dispToken) {
      dispOwner = 'base';
      restoreBaseDisplay();
    }
    if (!exprLayer.classList.contains('show')) {
      exprLayer.className = '';
    }
  }, 260);
}

function spawnExprFx(type) {
  const chars = EXPR_FX[type];
  if (!chars || !exprFx) return;
  const count = type === 'excited' ? 8 : 5;
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.className = 'expr-particle';
    el.textContent = chars[Math.floor(Math.random() * chars.length)];
    el.style.left = (15 + Math.random() * 70) + '%';
    el.style.top = (10 + Math.random() * 55) + '%';
    el.style.setProperty('--dx', (Math.random() * 50 - 25).toFixed(0) + 'px');
    el.style.setProperty('--rot', (Math.random() * 50 - 25).toFixed(0) + 'deg');
    el.style.animationDelay = (Math.random() * 400) + 'ms';
    el.style.fontSize = (14 + Math.random() * 10) + 'px';
    exprFx.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }
}
/* ---------------- 全身动作播放引擎 ----------------
 * 首选：动作视频（actvid webm，像视频一样流畅）
 * 回退：多帧 PNG 逐帧动画；单帧：静态立绘 + CSS 微动
 * 播放时隐藏底层视频/兜底图，避免底层形象透出
 * ===================================================================== */
const actLayer = document.getElementById('act-layer');
const actVideo = document.getElementById('act-video');
let actTimer = null;
let actVidTimer = null;
let actFrameTimer = null;
let actFrameCache = {};  // { url: Image }

function preloadFrames(urls) {
  urls.forEach(u => { if (!actFrameCache[u]) { const im = new Image(); im.src = u; actFrameCache[u] = im; } });
}

/* 动作视频播放（带 alpha 的 webm）。成功返回 true，素材缺失返回 false */
function startActVideo(name, { loop = false, duration = 0, base = false } = {}) {
  if (!actVideo) return false;
  const src = CH().actvid && CH().actvid[name];
  if (!src) return false;
  dispOwner = base ? 'base' : 'act';
  dispToken++;
  /* 瞬时接管：隐藏其它显示层，避免双形象窗口 */
  video.style.visibility = 'hidden';
  fallback.style.visibility = 'hidden';
  clearInterval(actFrameTimer);
  clearTimeout(actTimer);
  if (actLayer.classList.contains('show')) actLayer.className = '';
  if (actVideo.src !== new URL(src, location.href).href) {
    actVideo.src = src;
  }
  actVideo.loop = !!loop;
  actVideo.style.visibility = 'visible';
  actVideo.play().catch(() => {});
  clearTimeout(actVidTimer);
  if (!loop && duration > 0) actVidTimer = setTimeout(() => hideActAnim(), duration);
  return true;
}

/* 视频素材缺失/损坏：回退到帧动画或全身影 */
actVideo.addEventListener('error', () => {
  actVideo.removeAttribute('src');
  actVideo.style.visibility = 'hidden';
  if (dispOwner === 'act') {
    const frames = CH().act[lastActName] || CH().act.idle;
    if (frames && frames.length > 1) startFrameLoop(frames, { duration: Math.max(0, busyUntil - Date.now()) });
    else hideActAnim();
  } else if (dispOwner === 'base') {
    restoreBaseDisplay();
  }
});
let lastActName = '';

function startFrameLoop(frames, { duration = 0, base = false } = {}) {
  if (!actLayer || !frames || !frames.length) return;
  preloadFrames(frames);
  clearInterval(actFrameTimer);
  clearTimeout(actTimer);
  clearTimeout(actVidTimer);
  /* ★ 播放时隐藏视频层（动作视频 + 底层视频）和兜底图，避免多层形象叠加 */
  dispOwner = base ? 'base' : 'act';
  dispToken++;
  if (actVideo && (actVideo.style.visibility !== 'hidden' || actVideo.src)) {
    actVideo.pause();
    actVideo.removeAttribute('src');
    actVideo.style.visibility = 'hidden';
  }
  video.style.visibility = 'hidden';
  fallback.style.visibility = 'hidden';
  actLayer.src = frames[0];
  actLayer.className = '';
  void actLayer.offsetWidth;
  actLayer.classList.add('show');
  if (frames.length <= 1) {
    actLayer.classList.add('solo');   // 单帧行作：CSS 微动
  } else {
    let idx = 0;
    const step = Math.max(40, Math.round(960 / frames.length)); // 24 帧 → 40ms ≈ 24fps
    actFrameTimer = setInterval(() => {
      idx = (idx + 1) % frames.length;
      actLayer.src = frames[idx];
    }, step);
  }
  if (!base && duration > 0) actTimer = setTimeout(() => hideActAnim(), duration);
}

function stopAct() {
  clearInterval(actFrameTimer);
  clearTimeout(actTimer);
  clearTimeout(actVidTimer);
  if (actVideo) {
    actVideo.pause();
    actVideo.removeAttribute('src');
    actVideo.style.visibility = 'hidden';
  }
  if (!actLayer) return;
  actLayer.classList.remove('show');
  setTimeout(() => {
    if (!actLayer.classList.contains('show')) actLayer.className = '';
  }, 260);
}

function restoreBaseDisplay() {
  dispOwner = 'base';
  if (CH().useVideo) {
    video.style.visibility = '';
    fallback.style.display = 'none';
    fallback.style.visibility = '';
    if (!video.src) video.src = CLIPS[currentClip || 'idle'] || CLIPS.idle;
    if (video.paused) video.play().catch(() => {});
    return;
  }
  if (!sleeping && startActVideo('idle', { loop: true, base: true })) return;
  if (!sleeping && CH().act.idle && CH().act.idle.length > 1) {
    startFrameLoop(CH().act.idle, { base: true });
    return;
  }
  video.style.visibility = 'hidden';
  fallback.style.display = 'block';
  fallback.style.visibility = '';
}

function hideActAnim() {
  stopAct();
  restoreBaseDisplay();
}

function showActAnim(name, duration = 3000) {
  lastActName = name;
  hideExpression(); // 与半身表情互斥
  /* 首选动作视频；缺素材回退帧动画 */
  if (startActVideo(name, { loop: true, duration })) return;
  const frames = CH().act[name];
  if (!frames || !frames.length) return;
  startFrameLoop(frames, { duration });
}
/* 兼容旧名 */
const hideActSprite = stopAct;
const showActSprite = showActAnim;

function cheer(n) {
  affection = Math.max(0, Math.min(100, affection + n));
  if (affection > 85 && Math.random() < 0.35) say(pick(LINES.high_mood));
}
function decayMood() {
  affection = Math.max(15, affection - 1);
}
setInterval(decayMood, 90000);

/* ---------------- 动作执行 ---------------- */
function doAction(name, opts = {}) {
  const act = ACTIONS[name];
  if (!act) return;
  lastActionName = name;

  if (act.loop) {
    // 基础状态切换
    currentBase = name;
    sleeping = (name === 'sleeping');
    hideActSprite();
    playClip(act.clip);
    animate(act.effect || null, 60000); // doze 常驻直到切走
    // 基础状态表情（常驻直到切换）
    if (act.expr) showExpression(act.expr, act.exprHold || 0);
    else hideExpression();
    return;
  }

  // 一次性动作：临时覆盖（睡眠中被打断 → 自动唤醒）
  if (sleeping) { sleeping = false; currentBase = 'idle'; hideExpression(); }
  hideActSprite();
  playClip(act.clip);
  const hold = opts.hold ?? act.hold ?? 2200;
  busyUntil = Math.max(busyUntil, Date.now() + hold);
  animate(act.effect, Math.min(hold, 4000));
  // 全身日常动作立绘（自带表情，与半身表情层互斥）
  if (act.act) {
    showActSprite(act.act, opts.actHold ?? hold);
  } else if (act.expr) {
    showExpression(act.expr, opts.exprHold ?? hold);
  }
  if (act.particles) spawnParticles(act.particles, name === 'celebrate' ? 12 : 6);
  const lineKey = opts.lines || act.lines;
  if (lineKey && !opts.silent) sayLine(lineKey, opts.sayMs);
}

function react(action) {
  switch (action) {
    case 'copy':      cheer(2); doAction('happy', { lines: 'copy' }); break;
    case 'paste':     cheer(1); doAction('happy', { lines: 'paste', hold: 2000 }); spawnParticles('sparkle', 4); break;
    case 'cut':       cheer(1); doAction('think', { lines: 'cut', hold: 2200 }); break;
    case 'delete':
      // 哭泣表情 + 难过动作
      doAction('sad');
      showExpression('crying', 2800);
      break;
    case 'save':      cheer(3); doAction('celebrate', { lines: 'save', hold: 2600 }); break;
    case 'undo':      cheer(1); doAction('spin', { lines: 'undo' }); break;
    case 'selectall': cheer(1); doAction('surprised', { lines: 'selectall' }); break;
    case 'find':      doAction('peek', { lines: 'find' }); break;
    case 'refresh':   cheer(1); doAction('spin', { lines: 'refresh' }); break;
    case 'screenshot':cheer(2); doAction('surprised', { lines: 'screenshot' }); spawnParticles('sparkle', 8); break;

    case 'typing':
      // 持续状态：打字 → 工作
      if (currentBase !== 'working' && Date.now() > busyUntil) {
        doAction('working');
        say(pick(LINES.typing), 1800);
        if (Math.random() < 0.3) spawnParticles('sweat', 3);
      }
      break;

    case 'thinking':
      // 大模型生成回复中
      doAction('think');
      break;

    case 'chat-done':
      doAction('happy');
      break;

    case 'afk':
      if (!sleeping) { doAction('sleeping'); say(pick(LINES.afk), 2600); }
      break;

    case 'active':
      if (sleeping || currentBase !== 'idle') {
        cheer(2);
        sleeping = false; currentBase = 'idle';   // 立刻解除睡眠态
        doAction('greet');
        setTimeout(() => { if (!dragging && Date.now() > busyUntil) doAction('idle'); }, 3100);
      }
      break;

    /* —— 来自右键菜单 —— */
    case 'dance':     cheer(5); doAction('dance'); break;
    case 'sleep':     doAction('sleeping'); say(pick(LINES.sleep), 2600); break;
    case 'wake':      cheer(2); sleeping = false; currentBase = 'idle';
                      doAction('waking', { lines: 'wakeUp' });
                      setTimeout(() => { if (!dragging && Date.now() > busyUntil) doAction('idle'); }, 3100); break;
    case 'petting':   cheer(5); doAction('petting'); break;
    case 'talk':      cheer(2); doAction('idle_talk'); break;
    case 'run':       cheer(3); doAction('run'); break;
    case 'music':     cheer(3); doAction('music'); break;
    case 'read':      cheer(3); doAction('read'); break;
    case 'game':      cheer(3); doAction('game'); break;
    case 'petcat':    cheer(4); doAction('petcat'); break;
    case 'water':     cheer(3); doAction('water'); break;
    case 'desknap':   cheer(1); doAction('desknap'); break;
    case 'laugh':     cheer(5); doAction('laugh'); break;
    case 'chair':     cheer(3); doAction('chair'); break;
    case 'coffee':    cheer(2); doAction('coffee'); break;
    case 'travel':    cheer(4); doAction('travel'); break;

    /* —— 形象切换 —— */
    case 'char_xiaoxiao': switchChar('xiaoxiao'); break;
    case 'char_manman':   switchChar('manman'); break;
    case 'char_niannian': switchChar('niannian'); break;
  }
}

/* ---------------- 待机行为调度（加权随机 + 时段感知） ---------------- */
function hourOfDay() { return new Date().getHours(); }
function isNight() { const h = hourOfDay(); return h >= 23 || h < 6; }
function isMorning() { const h = hourOfDay(); return h >= 6 && h < 9; }
function isNoon() { const h = hourOfDay(); return h >= 12 && h < 14; }
function isEvening() { const h = hourOfDay(); return h >= 18 && h < 23; }

function idleLineKey() {
  if (isMorning()) return 'idle_morning';
  if (isNoon()) return 'idle_noon';
  if (isEvening()) return 'idle_evening';
  if (isNight()) return 'idle_night';
  return 'idle';
}

/* 随机小动作池（权重）—— 日常/生活场景动作已移至 3 分钟独立调度 */
const IDLE_ACTIONS = [
  { name: 'stretch', w: 3 },
  { name: 'sway', w: 3 },
  { name: 'nod', w: 2 },
  { name: 'dance', w: 2 },
  { name: 'think', w: 2 },
  { name: 'wave', w: 2 },
  { name: 'idle_talk', w: 4 },
  { name: 'surprised', w: 1 },
  { name: 'jump', w: 1 },
  { name: 'spin', w: 1 },
];

function weightedPick(list) {
  const moodBoost = affection > 70 ? 1.5 : 1;
  let total = 0;
  const items = list.map(a => {
    let w = a.w;
    if (a.name === 'dance' || a.name === 'jump' || a.name === 'spin') w *= moodBoost;
    total += w;
    return { name: a.name, w };
  });
  let r = Math.random() * total;
  for (const it of items) { r -= it.w; if (r <= 0) return it.name; }
  return 'sway';
}

function scheduleIdle() {
  const gap = (affection > 70 ? 22000 : 32000) + Math.random() * 40000;
  setTimeout(() => {
    if (!dragging && Date.now() > busyUntil && !sleeping) {
      // 夜间倾向入睡
      if (isNight() && Math.random() < 0.5) {
        doAction('sleeping'); say(pick(LINES.sleep), 2400);
      } else {
        let name = weightedPick(IDLE_ACTIONS);
        if (name === lastActionName) name = 'sway';
        doAction(name, { sayMs: 2600 });
      }
    }
    scheduleIdle();
  }, gap);
}

/* 待机碎碎念 */
(function idleChat() {
  const gap = () => (affection > 70 ? 24000 : 45000) + Math.random() * 45000;
  let timer = setTimeout(function tick() {
    if (!dragging && Date.now() > busyUntil) {
      if (sleeping) say(pick(LINES.sleep), 3000);
      else say(pick(LINES[idleLineKey()]) || pick(LINES.idle), 3000);
    }
    timer = setTimeout(tick, gap());
  }, gap());
})();

/* 动作结束后回到当前基础状态 */
setInterval(() => {
  if (dragging) return;
  if (Date.now() > busyUntil && !sleeping && currentBase === 'working') {
    // 打字停了，回待机
    doAction('idle');
    hideExpression();
  }
  if (Date.now() > busyUntil && !sleeping && currentBase === 'idle' && currentClip !== 'idle') {
    playClip('idle');
    hideExpression();
    // ★ playClip 内部已启动基础显示，这里不需要再清理动作层（会导致形象隐形）
  }
}, 600);

/* ---------------- 常驻看门狗 ----------------
 * 任何异常导致所有显示层都不可见时，立即恢复基础显示，确保形象永不离屏 */
setInterval(() => {
  if (dragging) return;
  const actVidAlive = actVideo && actVideo.style.visibility !== 'hidden' && !!actVideo.src && !actVideo.paused;
  const frameAlive = actLayer && actLayer.classList.contains('show');
  const exprAlive = exprLayer && exprLayer.classList.contains('show');
  const baseAlive = CH().useVideo
    ? (video && video.style.visibility !== 'hidden' && !video.paused)
    : (fallback && fallback.style.visibility !== 'hidden' && fallback.style.display !== 'none');
  if (!actVidAlive && !frameAlive && !exprAlive && !baseAlive) {
    restoreBaseDisplay();
    return;
  }
  /* 动作视频意外中断（ended/paused 且占用已超时）→ 恢复基础显示 */
  if (actVidAlive && !actVideo.loop && (actVideo.ended || actVideo.paused) && Date.now() > busyUntil) {
    hideActAnim();
  }
}, 1500);

/* ---------------- 日常/生活场景动作：约 3 分钟随机出现一次 ---------------- */
const DAILY_ACTIONS = ['run','music','read','game','petcat','water','desknap','laugh','chair','coffee','travel'];
(function scheduleDaily() {
  const gap = 150000 + Math.random() * 60000;   // 150~210s，平均 3 分钟
  setTimeout(() => {
    if (!dragging && !sleeping && Date.now() > busyUntil) {
      const pool = DAILY_ACTIONS.filter(n => n !== lastActionName);
      doAction(pick(pool), { sayMs: 2600 });
    }
    scheduleDaily();
  }, gap);
})();

/* ---------------- 鼠标交互 ---------------- */
let downPos = null, lastPos = null, moved = false;
let clickCount = 0, clickTimer = null;
let pressTimer = null, pressing = false;

stage.addEventListener('mouseenter', () => {
  stage.classList.add('hover');
  if (!sleeping && Math.random() < 0.2) say(pick(LINES.click), 1600);
  if (sleeping) { /* 睡着了不理人 */ }
});
stage.addEventListener('mouseleave', () => stage.classList.remove('hover'));

stage.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  downPos = { x: e.screenX, y: e.screenY };
  lastPos = { x: e.screenX, y: e.screenY };
  moved = false;
  pressing = true;
  // 长按 → 摸摸头
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => {
    if (pressing && !moved && !dragging) {
      clickCount = 0; clearTimeout(clickTimer);
      cheer(5);
      doAction('petting');
    }
  }, 650);
});

window.addEventListener('mousemove', (e) => {
  if (!downPos) return;
  const dx = e.screenX - lastPos.x, dy = e.screenY - lastPos.y;
  if (Math.abs(e.screenX - downPos.x) + Math.abs(e.screenY - downPos.y) > 6) {
    moved = true;
    clearTimeout(pressTimer);
    if (!dragging) {
      dragging = true;
      clickCount = 0; clearTimeout(clickTimer);
      hideExpression();
      hideActSprite();
      playClip('working');
      say(pick(LINES.drag), 1500);
    }
    window.pet.drag(dx, dy);
  }
  lastPos = { x: e.screenX, y: e.screenY };
});

window.addEventListener('mouseup', () => {
  clearTimeout(pressTimer);
  pressing = false;
  if (dragging) {
    dragging = false;
    busyUntil = 0;
    // 松手小回弹
    animate('fall', 700);
    doAction(sleeping ? 'sleeping' : 'idle');
  }
  downPos = null;
});

/* 单击 / 双击 / 三击 统一识别 */
stage.addEventListener('click', () => {
  if (moved) { moved = false; return; }
  clickCount++;
  clearTimeout(clickTimer);
  clickTimer = setTimeout(() => {
    const n = clickCount;
    clickCount = 0;
    if (sleeping) {
      // 点击叫醒
      react('active');
      return;
    }
    if (n >= 3) {
      cheer(6);
      doAction('celebrate');
    } else if (n === 2) {
      cheer(3);
      doAction('jump');
    } else {
      // 单击 → 开心 + 打开聊天（私人语聊）
      cheer(2);
      doAction('happy');
      if (window.pet.openChat) window.pet.openChat();
    }
  }, 300);
});

/* 右键 → 原生菜单（主进程在鼠标位置弹出，坐标由主进程自行处理） */
stage.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.pet.menu();
});

/* ---------------- 主进程事件 ---------------- */
window.pet.onAction(react);
window.pet.onSize((px) => applySize(px));
window.pet.onSay((text) => {
  if (text) {
    doAction('happy');
    say(text, 3200);
  }
});

function applySize(px) {
  stage.style.width = px + 'px';
  stage.style.height = px + 'px';
}
window.pet.getSize().then(applySize);

/* ---------------- 启动 ---------------- */
if (isNight()) {
  // 深夜启动：先醒来打个招呼再睡
  doAction('waking');
  setTimeout(() => say(pick(LINES.wake), 3000), 500);
  setTimeout(() => { doAction('sleeping'); }, 3600);
} else {
  doAction('waking');
  setTimeout(() => say(pick(LINES.wake), 3000), 500);
}
scheduleIdle();
