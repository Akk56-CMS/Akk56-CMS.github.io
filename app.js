/* =====================================================================
 * 知行 · 计划打卡  app.js
 * 纯原生 JS（无框架）+ localStorage 本地存储，离线可用。
 * 结构：① 常量/工具  ② 状态存取  ③ 游戏化  ④ 业务逻辑  ⑤ 页面渲染
 *      ⑥ 弹层表单  ⑦ 事件委托  ⑧ 提醒  ⑨ 初始化
 * ===================================================================== */

/* ---------------------- ① 常量 & 工具 ---------------------- */
const LS_KEY = 'zhixing-pwa-v1';

// 段位（等级）：每段分成若干小段（step = 每小段所需经验），越往后小段越多、每小段越贵。
// 升级节奏参考常见 RPG 做法：前期每小段 ≈ 1 天正常使用的收益，整体升一大段约 3~4 天；
// 越往后成本越高（每段 1.4~1.6 倍），王者之后按「1星、2星…」每 500 经验 1 星。
const TIERS = [
  { name: '青铜', subs: ['Ⅳ', 'Ⅲ', 'Ⅱ', 'Ⅰ'], step: 85 },          // 4 × 85 = 340（约 3~4 天）
  { name: '白银', subs: ['Ⅳ', 'Ⅲ', 'Ⅱ', 'Ⅰ'], step: 130 },         // 4 × 130 = 520
  { name: '黄金', subs: ['Ⅳ', 'Ⅲ', 'Ⅱ', 'Ⅰ'], step: 190 },         // 4 × 190 = 760
  { name: '铂金', subs: ['Ⅴ', 'Ⅳ', 'Ⅲ', 'Ⅱ', 'Ⅰ'], step: 250 },     // 5 × 250 = 1250
  { name: '钻石', subs: ['Ⅴ', 'Ⅳ', 'Ⅲ', 'Ⅱ', 'Ⅰ'], step: 320 },     // 5 × 320 = 1600
  { name: '星耀', subs: ['Ⅴ', 'Ⅳ', 'Ⅲ', 'Ⅱ', 'Ⅰ'], step: 400 },     // 5 × 400 = 2000
  { name: '王者', subs: null, step: 500 },                            // 6470 起，每 500 经验 1 星
];
// 每个段位的起始经验（由上面自动累加算出）
const TIER_START = [];
(function () { let s = 0; TIERS.forEach(t => { TIER_START.push(s); s += t.subs ? t.subs.length * t.step : 0; }); })();

const COLORS = ['#4f8cff', '#22c55e', '#f97316', '#a855f7', '#ef4444', '#eab308'];
const CATS = ['学习', '生活', '运动', '其他'];
const HABIT_ICONS = ['🏃', '📖', '💪', '🧘', '💧', '🌅', '🎹', '🧹', '📝', '🍎', '😴', '🔥'];
const WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六'];
const CHEERS = ['漂亮！又拿下一城！', '干得漂亮，继续冲！', '完成 +1，经验到手！', '这就是自律的力量！', '稳，保持节奏！', '今日份的坚持已到账！'];

// 12 枚徽章：test 判断是否达成
const BADGES = [
  { id: 'first',    name: '初出茅庐', icon: '🌱', desc: '第一次完成打卡',           test: () => totalChecks() >= 1 },
  { id: 'wake7',    name: '早起鸟',   icon: '🐦', desc: '累计 7 天早起打卡',         test: () => Object.keys(state.wake).length >= 7 },
  { id: 'sleep7',   name: '安眠达人', icon: '🌙', desc: '累计 7 天睡眠打卡',         test: () => Object.keys(state.sleep).length >= 7 },
  { id: 'streak7',  name: '连击达人', icon: '🔥', desc: '任一习惯连续打卡 7 天',     test: () => maxStreak() >= 7 },
  { id: 'streak30', name: '连击王者', icon: '👑', desc: '任一习惯连续打卡 30 天',    test: () => maxStreak() >= 30 },
  { id: 'checks100',name: '百炼成钢', icon: '⚔️', desc: '累计 100 次打卡',           test: () => totalChecks() >= 100 },
  { id: 'todos50',  name: '笔耕不辍', icon: '📜', desc: '累计完成 50 条待办',        test: () => state.game.totals.todos >= 50 },
  { id: 'coll100',  name: '旗开得胜', icon: '🏆', desc: '第一个「集」进度达到 100%', test: () => anyCollFull() },
  { id: 'perfectweek', name: '完美一周', icon: '🌟', desc: '一周 7 天每天都有进展',  test: () => hasPerfectWeek() },
  { id: 'gold',     name: '晋升黄金', icon: '🥇', desc: '段位达到 黄金',             test: () => levelInfo().tierIdx >= 2 },
  { id: 'rich',     name: '小金库',   icon: '💰', desc: '金币达到 100',              test: () => state.game.coins >= 100 },
  { id: 'cd3',      name: '未雨绸缪', icon: '⏳', desc: '同时有 3 个倒计时',         test: () => state.countdowns.length >= 3 },
];

const pad = n => String(n).padStart(2, '0');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const nowHM = () => { const n = new Date(); return pad(n.getHours()) + ':' + pad(n.getMinutes()); };
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (ds, n) => { const [y, m, d] = ds.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
// 分钟 → "25 分钟" / "1 小时 5 分钟"
function fmtMin(m) {
  m = Math.round(Number(m) || 0);
  if (m < 60) return m + ' 分钟';
  const h = Math.floor(m / 60), r = m % 60;
  return h + ' 小时' + (r ? ' ' + r + ' 分钟' : '');
}
const cnDate = ds => { const d = parseYmd(ds); return `${d.getMonth() + 1}月${d.getDate()}日 ${'周' + WEEK_LABELS[d.getDay()]}`; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sel = (opts, cur) => opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join('');

// 某天所在自然周的周一（周一为一周起点）
function weekStartOf(ds) { const dow = (parseYmd(ds).getDay() + 6) % 7; return addDays(ds, -dow); }

/* ---------------------- ② 状态存取 ---------------------- */
function defaultState() {
  return {
    v: 1,
    tasks: [], collections: [], habits: [], countdowns: [],
    wake: {}, sleep: {}, mottos: {}, summaries: {},
    game: {
      xp: 0, coins: 0, rankSeen: 0, lastSignin: null,
      makeup: 0, lastMakeupWeek: null,
      badges: {}, totals: { todos: 0, habitChecks: 0 }, activity: {},
      given: { wake: {}, sleep: {}, habit: {} },
    },
    settings: { theme: 'dark' },
  };
}

function normalize(o) {
  const d = defaultState();
  if (!o || typeof o !== 'object') return d;
  const s = Object.assign({}, d, o);
  s.game = Object.assign({}, d.game, o.game || {});
  s.game.totals = Object.assign({}, d.game.totals, (o.game && o.game.totals) || {});
  const gv = (o.game && o.game.given) || {};
  s.game.given = {
    wake: Object.assign({}, gv.wake || {}),
    sleep: Object.assign({}, gv.sleep || {}),
    habit: Object.assign({}, gv.habit || {}),
  };
  s.settings = Object.assign({}, d.settings, o.settings || {});
  ['tasks', 'collections', 'habits', 'countdowns'].forEach(k => { if (!Array.isArray(s[k])) s[k] = []; });
  ['wake', 'sleep'].forEach(k => { if (!s[k] || typeof s[k] !== 'object') s[k] = {}; });
  if (!s.mottos || typeof s.mottos !== 'object') s.mottos = {};
  if (!s.summaries || typeof s.summaries !== 'object') s.summaries = {};
  s.habits.forEach(h => {
    if (!h.log) h.log = {};
    if (!h.pen) h.pen = {};
    if (!h.mk) h.mk = {};
    if (!h.startDate) h.startDate = today(); // 老数据默认从今天开始算漏打卡，避免上线第一天集中扣分
  });
  return s;
}

function load() {
  try { const raw = localStorage.getItem(LS_KEY); return normalize(raw ? JSON.parse(raw) : null); }
  catch (e) { return defaultState(); }
}
function save() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); }
  catch (e) { showToast('保存失败：浏览器存储不可用（无痕模式？）'); }
}

let state = load();
// ui：界面状态（不存盘）
let ui = { tab: 'today', detailColl: null, mood: 'idle', reviewOffset: 0, lastSig: '' };

/* ---------------------- ③ 游戏化 ---------------------- */
// 段位信息：tierIdx 段位下标，tier 段位对象，star 小段名（Ⅲ/Ⅱ…），stars 王者星数，pct 当前小段进度
function levelInfo() {
  const xp = state.game.xp, T = TIERS;
  let ti = 0; for (let i = 0; i < T.length; i++) if (xp >= TIER_START[i]) ti = i;
  const tier = T[ti], start = TIER_START[ti], within = xp - start;
  if (!tier.subs) { // 王者：按星
    const stars = Math.min(999, Math.floor(within / tier.step) + 1);
    const pct = Math.round((within % tier.step) / tier.step * 100);
    return { tierIdx: ti, tier, star: '', stars, pct: Math.min(100, pct), nextXp: start + stars * tier.step, isKing: true, label: `王者 ${stars}星` };
  }
  const subIdx = Math.min(tier.subs.length - 1, Math.floor(within / tier.step));
  const pct = Math.round((within - subIdx * tier.step) / tier.step * 100);
  return { tierIdx: ti, tier, star: tier.subs[subIdx], stars: 0, pct: Math.min(100, Math.max(0, pct)), nextXp: start + (subIdx + 1) * tier.step, isKing: false, label: tier.name + tier.subs[subIdx] };
}

// 发放经验/金币，并检查升级与徽章
function grant(xp, coins) {
  const g = state.game;
  if (xp) { g.xp += xp; const t = today(); g.activity[t] = (g.activity[t] || 0) + xp; }
  if (coins) g.coins += coins;
  checkRank();
  checkBadges();
}

function checkRank() {
  const li = levelInfo(), g = state.game;
  if (li.tierIdx > g.rankSeen) {
    g.rankSeen = li.tierIdx;
    if (li.tierIdx > 0) { showToast(`🏅 段位晋升：${li.tier.name}！`); celebrate(); setMood('happy'); }
  } else if (li.tierIdx < g.rankSeen) {
    g.rankSeen = li.tierIdx;
    showToast(`📉 段位下滑：${li.tier.name}`);
  }
}

function checkBadges() {
  const g = state.game; let changed = true, guard = 0;
  while (changed && guard++ < 5) {
    changed = false;
    for (const b of BADGES) {
      if (g.badges[b.id]) continue;
      if (b.test()) {
        g.badges[b.id] = today();
        g.xp += XP.badgeXp; g.activity[today()] = (g.activity[today()] || 0) + XP.badgeXp;
        showToast(`🎖️ 获得徽章「${b.name}」 +${XP.badgeXp} 经验`);
        celebrate();
        changed = true;
      }
    }
  }
  checkRank();
}

/* ---------------------- ④ 业务逻辑 ---------------------- */
// 经验/金币规则（想调数值改这里）
const XP = {
  taskBase: 8,          // 待办：基础 8 分
  taskEstPer15: 1,      // 待办：每填 15 分钟预估 +1 分（30 分钟 10 分、1 小时 12 分、2 小时 16 分…）
  taskEstBonusMax: 12,  // 时间加成最多 +12（单条待办封顶 20 分，避免"填长时长猛涨经验"）
  highBonus: 2,         // 高优先级额外 +2
  collBonus: 1.2,       // 属于「集」的任务，经验 ×1.2
  habitBase: 12,        // 习惯打卡基础 12 分
  habitPerStreak: 1,    // 连击每多 1 天 +1 分（第 1 天 12 分…第 11 天起封顶 22 分）
  habitStreakCap: 10,
  habitMilestones: [[7, 40, 8], [21, 100, 15], [30, 150, 20], [50, 250, 30], [100, 400, 50]], // 连击里程碑：[天数, 经验, 金币]
  habitGoalXp: 60, habitGoalCoin: 10, // 习惯「坚持目标天数」达成：+60 经验 +10 金币
  wake: 8, sleep: 8,    // 早起 / 睡眠打卡（每天各一次）
  signinCoin: 5,        // 每日签到金币
  badgeXp: 15,          // 解锁一枚徽章 +15 经验
  penaltyTask: 8,       // 逾期待办（过了日期还没完成）扣 8 经验（高优先级扣 12）
  penaltyHabit: 5,      // 习惯漏打卡一天，扣 5 经验（用补签卡补回会返还）
  collRewardBase: 60, collRewardPerTask: 12, collRewardCoin: 10, // 「集」全部完成的大奖：60 + 任务数×12 经验 +10 金币
};

// 每日固定打卡时间窗口（分钟）：早起 06:00–10:00；睡眠 22:00–次日 01:00
const PUNCH = {
  wake: { start: 6 * 60, end: 10 * 60, label: '06:00–10:00' },
  sleep: { start: 22 * 60, end: 25 * 60, label: '22:00–01:00' },
};
// 判断现在能不能打某种卡：返回 { open, ds }（ds = 这条记录属于哪一天；睡眠 0–1 点算"昨晚"）
function punchWindowState(kind, now) {
  now = now || new Date();
  const mins = now.getHours() * 60 + now.getMinutes(), t = today();
  if (kind === 'wake') {
    return { open: mins >= PUNCH.wake.start && mins < PUNCH.wake.end, ds: t };
  }
  // 睡眠：22:00–23:59 记到今天；00:00–00:59 记到昨天（同一个"夜晚"）
  if (mins >= PUNCH.sleep.start) return { open: true, ds: t };
  if (mins < PUNCH.sleep.end - 24 * 60) return { open: true, ds: addDays(t, -1) };
  return { open: false, ds: t };
}
// 页面自动刷新的判断签名：跨天或打卡窗口开/关变化时触发重绘
function liveSig() {
  const now = new Date(), w = punchWindowState('wake', now), s = punchWindowState('sleep', now);
  return [today(), w.open ? 1 : 0, s.open ? 1 : 0, s.ds].join('|');
}

// 扣经验（不会扣成负数），返回实际扣了多少
function loseXp(n) { const g = state.game, before = g.xp; g.xp = Math.max(0, g.xp - n); return before - g.xp; }

// 单条待办完成能拿多少经验：越费时（预估用时越长）分越高，但加成有封顶
function taskXp(x) {
  let xp = XP.taskBase;
  if (Number(x.estMin) > 0) xp += Math.min(XP.taskEstBonusMax, Math.round(Number(x.estMin) / 15) * XP.taskEstPer15);
  if (Number(x.priority) >= 2) xp += XP.highBonus;
  if (x.collectionId) xp = Math.round(xp * XP.collBonus);
  return xp;
}

// 习惯打卡经验：连击越长越高
function habitXpFor(streak) {
  return XP.habitBase + Math.min(Math.max(0, streak - 1), XP.habitStreakCap) * XP.habitPerStreak;
}
// 习惯累计打卡天数（不要求连续）
function habitDoneDays(h) { return Object.keys(h.log || {}).length; }
// 习惯「坚持目标」判定：累计打完目标天数 → 标记完成并发达成奖励（每个习惯只发一次）
function checkHabitGoal(h) {
  if (!h || !h.targetDays || h.targetDays < 1 || h.goalDone) return;
  if (habitDoneDays(h) >= h.targetDays) {
    h.goalDone = true;
    grant(XP.habitGoalXp, XP.habitGoalCoin);
    showToast(`🏁「${h.name}」坚持 ${h.targetDays} 天目标达成！ +${XP.habitGoalXp} 经验 +${XP.habitGoalCoin} 金币`);
    celebrate(40);
  }
}
// 习惯打卡发奖（含连击里程碑大奖 + 目标达成奖）
function awardHabit(h) {
  const n = habitStreak(h);
  const xp = habitXpFor(n);
  grant(xp, 3);
  showToast(`+${xp} 经验 · 连击 ${n} 天！`);
  for (const [days, mxp, mcoin] of XP.habitMilestones) {
    if (n >= days && !h.mk[days]) {
      h.mk[days] = 1;
      grant(mxp, mcoin);
      showToast(`🎉「${h.name}」连击 ${days} 天！里程碑大奖 +${mxp} 经验 +${mcoin} 金币`);
      celebrate(36);
      break; // 一次只弹一个大奖，避免刷屏
    }
  }
  checkHabitGoal(h);
}

/* ---- 徽章判定用的小工具 ---- */
function totalChecks() {
  return state.game.totals.habitChecks + Object.keys(state.wake).length + Object.keys(state.sleep).length;
}
function maxStreak() { return state.habits.reduce((m, h) => Math.max(m, habitStreak(h)), 0); }
function anyCollFull() {
  return state.collections.some(c => { const s = collStats(c); return s.total > 0 && s.done === s.total; });
}
function hasPerfectWeek() {
  const act = state.game.activity; let ws = weekStartOf(today());
  for (let k = 0; k < 16; k++) {
    let ok = true; for (let i = 0; i < 7; i++) { if (!act[addDays(ws, i)]) { ok = false; break; } }
    if (ok) return true;
    ws = addDays(ws, -7);
  }
  return false;
}
function activityStreak() {
  const act = state.game.activity; let ds = today(), n = 0, guard = 0;
  if (!act[ds]) ds = addDays(ds, -1);
  while (guard++ < 500 && act[ds]) { n++; ds = addDays(ds, -1); }
  return n;
}

/* ---- 待办 ---- */
function sortTasks(a, b) {
  if (a.done !== b.done) return a.done ? 1 : -1;
  const at = a.time || '99:99', bt = b.time || '99:99';
  if (at !== bt) return at < bt ? -1 : 1;
  if ((b.priority || 0) !== (a.priority || 0)) return (b.priority || 0) - (a.priority || 0);
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return 0;
}

function toggleTask(id) {
  const x = state.tasks.find(t => t.id === id); if (!x) return;
  const g = state.game;
  if (x.done) { // 取消完成：不扣已得经验，防止误触损失
    x.done = false; x.doneAt = null;
    g.totals.todos = Math.max(0, g.totals.todos - 1);
    save(); render(); return;
  }
  x.done = true; x.doneAt = today();
  g.totals.todos++;
  if (!x.xpGiven) { // 同一条待办只发一次经验
    x.xpGiven = true;
    const xp = taskXp(x);
    const coins = x.collectionId ? 3 : 2;
    grant(xp, coins);
    showToast(`+${xp} 经验 · ${CHEERS[Math.floor(Math.random() * CHEERS.length)]}`);
    celebrate(); setMood('happy');
  }
  // 所属「集」如果整体 100% 完成 → 发大奖（每个集只发一次）
  if (x.collectionId) checkCollReward(x.collectionId);
  // 重复任务：完成后自动在下一个重复日生成一条新的（同一套设置，未完成）
  if (x.repeat) {
    const nd = nextRepeatDate(x.repeat, x.date);
    const dup = state.tasks.some(t => !t.done && t.repeat && t.date === nd && t.title === x.title && (t.collectionId || null) === (x.collectionId || null));
    if (!dup) {
      state.tasks.push({
        id: uid(), title: x.title, date: nd, time: x.time || null,
        remind: x.remind == null ? null : x.remind, category: x.category || '学习',
        priority: x.priority == null ? 1 : x.priority, collectionId: x.collectionId || null,
        note: x.note || '', repeat: x.repeat, estMin: x.estMin || null, done: false, doneAt: null, createdAt: Date.now(),
      });
      showToast(`🔁 已生成下一次：${nd.slice(5)}`);
    }
  }
  save(); render();
  // 完成后弹「实际用了多久？」小框
  openSpentSheet(x.id);
}

// 完成后的「实际用时」记录
function setSpent(id, mins) {
  const x = state.tasks.find(t => t.id === id); if (!x) return;
  const m = Math.round(Number(mins));
  x.spentMin = m > 0 ? m : null;
  save(); render();
  if (x.spentMin) showToast(`⏱ 已记录实际用时 ${fmtMin(x.spentMin)}`);
}

function openSpentSheet(id) {
  const x = state.tasks.find(t => t.id === id); if (!x) return;
  const est = Number(x.estMin) > 0 ? Math.round(Number(x.estMin)) : null;
  const quick = [];
  if (est) quick.push(est);
  [5, 15, 30, 60].forEach(n => { if (!quick.includes(n)) quick.push(n); });
  openSheet(`
    <h3>✅ 完成！实际用了多久？</h3>
    <div class="hint" style="margin-bottom:12px">「${esc(x.title)}」${est ? `预估 ${fmtMin(est)}` : '没有填预估值'}。记一下实际用时，以后能看自己估得准不准。</div>
    <div class="quick-min">
      ${est ? `<button class="btn small gold" data-act="spent-pick" data-id="${x.id}" data-v="${est}">按预估 ${est} 分钟</button>` : ''}
      ${[5, 15, 30, 60].map(n => `<button class="btn small ghost" data-act="spent-pick" data-id="${x.id}" data-v="${n}">${n} 分钟</button>`).join('')}
    </div>
    <form id="f-spent" data-id="${x.id}">
      <label style="margin-top:12px">自定义（分钟）<input type="number" name="mins" min="1" max="1440" inputmode="numeric" placeholder="例如 25"></label>
      <div class="form-btns"><button type="button" class="btn ghost" data-close>跳过</button><button type="submit" class="btn">记下来</button></div>
    </form>`);
}

/* ---- 习惯 ---- */
function isScheduled(h, ds) {
  if (!h.freq || h.freq.type !== 'weekly') return true;
  const days = Array.isArray(h.freq.days) ? h.freq.days : [1, 2, 3, 4, 5, 6, 0];
  return days.includes(parseYmd(ds).getDay());
}
function freqText(h) {
  if (!h.freq || h.freq.type !== 'weekly') return '每天';
  const days = (h.freq.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return '每周' + days.map(d => WEEK_LABELS[d]).join('、');
}

/* ---- 待办的「重复」设置（类似习惯：每天 / 每周指定几天） ---- */
function isRepeatOn(repeat, ds) {
  if (!repeat) return false;
  if (repeat.type !== 'weekly') return true;
  const days = Array.isArray(repeat.days) && repeat.days.length ? repeat.days : [1, 2, 3, 4, 5, 6, 0];
  return days.includes(parseYmd(ds).getDay());
}
// 从 fromDs 的次日开始，找下一个符合重复规则的日子
function nextRepeatDate(repeat, fromDs) {
  let ds = addDays(fromDs, 1);
  for (let i = 0; i < 400; i++) {
    if (isRepeatOn(repeat, ds)) return ds;
    ds = addDays(ds, 1);
  }
  return addDays(fromDs, 1);
}
function repeatText(repeat) {
  if (!repeat) return '';
  if (repeat.type !== 'weekly') return '每天';
  const days = (repeat.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return '每周' + days.map(d => WEEK_LABELS[d]).join('、');
}
// 连击：从今天（今天还没打卡则从昨天）往前数，按计划日连续完成的天数
function habitStreak(h) {
  let streak = 0, ds = today(), guard = 0;
  if (isScheduled(h, ds) && !h.log[ds]) ds = addDays(ds, -1);
  while (guard++ < 400) {
    if (isScheduled(h, ds)) { if (h.log[ds]) streak++; else break; }
    ds = addDays(ds, -1);
  }
  return streak;
}
function toggleHabit(id) {
  const h = state.habits.find(x => x.id === id); if (!h) return;
  const t = today(), g = state.game, was = !!h.log[t], key = h.id + '|' + t;
  if (was) {
    delete h.log[t]; g.totals.habitChecks = Math.max(0, g.totals.habitChecks - 1);
  } else {
    h.log[t] = true; g.totals.habitChecks++;
    if (!g.given.habit[key]) {
      g.given.habit[key] = 1;
      awardHabit(h);
      celebrate(); setMood('happy');
    }
  }
  save(); render();
}
// 用补签卡补昨天的卡
function makeupHabit(id) {
  const h = state.habits.find(x => x.id === id); if (!h) return;
  const y = addDays(today(), -1), g = state.game;
  if (h.log[y]) { showToast('昨天已经打过卡啦'); return; }
  if (g.makeup < 1) { showToast('补签卡用完了，下周会再发一张'); return; }
  g.makeup--; h.log[y] = true;
  const key = h.id + '|' + y;
  let refund = '';
  if (h.pen && h.pen[y]) { // 昨天漏打卡被扣过分 → 补签后把扣的分还回来
    delete h.pen[y];
    grant(XP.penaltyHabit, 0);
    refund = ` 已返还 +${XP.penaltyHabit} 经验`;
  }
  if (!g.given.habit[key]) { g.given.habit[key] = 1; g.totals.habitChecks++; awardHabit(h); }
  showToast(`🩹 已补签「${h.name}」昨天，连击保住！${refund}`);
  celebrate();
  save(); render();
}

/* ---- 早起 / 睡眠 ---- */
function setPunch(kind, ds, hm) {
  const map = kind === 'wake' ? state.wake : state.sleep;
  if (!hm) { delete map[ds]; save(); render(); return; }
  map[ds] = hm;
  const g = state.game;
  if (!g.given[kind][ds]) {
    g.given[kind][ds] = 1;
    const gain = kind === 'wake' ? XP.wake : XP.sleep;
    grant(gain, 2);
    showToast(`${kind === 'wake' ? '☀ 早起' : '🌙 睡眠'}打卡成功 ${hm} · +${gain} 经验`);
    celebrate(); setMood('happy');
  }
  save(); render();
}
// 点打卡按钮：
//  在窗口内且今天还没打 → 记当前时间；窗口内已有记录 → 可改时间/清除；
//  窗口外且没记录 → 提示开放时间；有记录 → 可查看/修改
function onPunch(kind) {
  const now = new Date(), st = punchWindowState(kind, now);
  const map = kind === 'wake' ? state.wake : state.sleep;
  if (st.open) {
    if (map[st.ds]) openPunchSheet(kind, st.ds);
    else setPunch(kind, st.ds, nowHM());
  } else {
    if (map[st.ds]) openPunchSheet(kind, st.ds);
    else showToast(kind === 'wake' ? '☀ 早起打卡时间是 06:00–10:00，明天早点起吧' : '🌙 睡眠打卡时间是 22:00–01:00，晚上再来打卡');
  }
}

/* ---- 集 ---- */
function collStats(c) {
  const ts = state.tasks.filter(t => t.collectionId === c.id);
  const done = ts.filter(t => t.done).length;
  return { total: ts.length, done, pct: ts.length ? Math.round(done / ts.length * 100) : 0 };
}
// 「集」整体完成大奖：100 + 任务数×20 经验 + 20 金币，每个集只发一次
function checkCollReward(cid) {
  const c = state.collections.find(x => x.id === cid);
  if (!c || c.rewarded) return;
  const s = collStats(c);
  if (s.total > 0 && s.done === s.total) {
    c.rewarded = true;
    const xp = XP.collRewardBase + s.total * XP.collRewardPerTask;
    grant(xp, XP.collRewardCoin);
    showToast(`🏆「${c.name}」全部完成！大奖 +${xp} 经验 +${XP.collRewardCoin} 金币`);
    celebrate(40);
  }
}

/* ---- 倒计时 ---- */
function cdTime(cd) {
  const d = parseYmd(cd.date); let H = 0, M = 0;
  if (cd.time) { const p = cd.time.split(':').map(Number); H = p[0] || 0; M = p[1] || 0; }
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), H, M, 0).getTime();
}
function remain(cd) {
  const ms = cdTime(cd) - Date.now();
  if (ms <= 0) return { over: true, days: 0, hours: 0, mins: 0 };
  return { over: false, days: Math.floor(ms / 86400000), hours: Math.floor(ms % 86400000 / 3600000), mins: Math.floor(ms % 3600000 / 60000) };
}

/* ---- 签到 & 每周补签卡 ---- */
function doSignin() {
  const t = today(), g = state.game;
  if (g.lastSignin === t) return;
  g.lastSignin = t;
  grant(0, XP.signinCoin);
  showToast(`📅 签到成功 +${XP.signinCoin} 🪙`);
  celebrate(); save(); render();
}
function weeklyGift() {
  const g = state.game, wk = weekStartOf(today());
  if (g.lastMakeupWeek !== wk) {
    g.lastMakeupWeek = wk;
    g.makeup = Math.min(5, (g.makeup || 0) + 1);
    save();
  }
}

/* ---- 扣分：逾期待办、习惯漏打卡 ---- */
// 幂等：处理过的日期会打标记，每次打开/回到页面检查一遍，新产生的逾期才扣分
function applyPenalties() {
  const t = today(), y = addDays(t, -1), g = state.game, msgs = [];
  let changed = false;
  // 1) 待办：日期已经过去、还没完成、还没罚过
  for (const x of state.tasks) {
    if (x.done || x.penalized) continue;
    if (x.date < t) {
      x.penalized = true; changed = true;
      const p = Number(x.priority) >= 2 ? XP.penaltyTask + 4 : XP.penaltyTask;
      const lost = loseXp(p);
      msgs.push(`⏰ 逾期未完成「${x.title}」 -${p} 经验`);
    }
  }
  // 2) 习惯：从开始日到昨天，计划要打卡却没打、且没罚过的日子
  for (const h of state.habits) {
    if (!h.pen) h.pen = {};
    const start = h.startDate || t;
    let guard = 0;
    for (let ds = start; ds <= y && guard < 400; ds = addDays(ds, 1), guard++) {
      if (!isScheduled(h, ds)) continue;
      if (h.log[ds] || h.pen[ds]) continue;
      h.pen[ds] = 1; changed = true;
      loseXp(XP.penaltyHabit);
      msgs.push(`📉 习惯「${h.name}」${ds.slice(5)} 漏打卡 -${XP.penaltyHabit} 经验`);
    }
  }
  if (changed) {
    const li = levelInfo();
    if (li.tierIdx < g.rankSeen) { g.rankSeen = li.tierIdx; msgs.push(`段位下滑至 ${li.tier.name}`); }
    save();
  }
  return msgs;
}

/* ---- 备份 ---- */
// 重新初始化：清空所有数据，回到全新状态（二次确认后才调用）
function resetAll() {
  state = defaultState();
  ui = { tab: 'today', detailColl: null, mood: 'idle', reviewOffset: 0, lastSig: '' };
  try { localStorage.removeItem(LS_KEY); } catch (e) { }
  applyTheme();
  weeklyGift(); // 新的一周补签卡照常发
  save(); closeSheet(); render();
  showToast('🔄 已重新初始化，全新开始！');
}

// 检查更新：清掉旧版离线缓存/旧 Service Worker（不动 localStorage 数据）后重载
async function checkUpdate() {
  showToast('🔄 正在获取最新版…');
  try {
    if ('caches' in window) {
      const ks = await caches.keys();
      await Promise.all(ks.map(k => caches.delete(k).catch(() => false)));
    }
  } catch (e) { }
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister().catch(() => false)));
    }
  } catch (e) { }
  setTimeout(() => { try { location.reload(); } catch (e) { } }, 350);
}

function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `知行备份-${today()}.json`;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  showToast('已导出备份文件，请存好');
}
function importFile(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const obj = JSON.parse(r.result);
      if (!obj || !Array.isArray(obj.tasks) || !obj.game) throw new Error('格式不对');
      if (!confirm('导入会覆盖当前所有数据，确定吗？')) return;
      state = normalize(obj); save(); ui.detailColl = null; applyTheme(); render();
      showToast('导入成功 ✓');
    } catch (e) { showToast('导入失败：不是知行的备份文件'); }
  };
  r.readAsText(file);
}

/* ---------------------- ⑤ 页面渲染 ---------------------- */
// 像素小英雄：14×17 的像素图（每格 1 个色块），红缨金盔蓝甲
const CHAR_ROWS = [
  '......RR......',
  '.....RRRR.....',
  '....KKKKKK....',
  '...KHHHHHHK...',
  '...KHHHHHHK...',
  '..KHHHHHHHHK..',
  '..KHHHHHHHHK..',
  '..KYYYYYYYYK..',
  '..KSSSSSSSSK..',
  '..KSESSSSESK..',
  '..KSPSSSSPSK..',
  '...KSSSSSSK...',
  '..KKKKKKKKKK..',
  '..KBBBBBBBBK..',
  '..KYYYYYYYYK..',
  '..KDDDDDDDDK..',
  '...KK....KK...',
];
const CHAR_COLORS = { R: '#ff5d6c', K: '#1b2238', H: '#ffc23d', Y: '#ffd166', S: '#ffd9b3', E: '#1b2238', P: '#ff9f9f', B: '#3b82f6', D: '#1d4ed8' };
function charSVG() {
  const happy = ui.mood === 'happy';
  let rects = '';
  CHAR_ROWS.forEach((row, y) => {
    const chars = Array.from(row); // 用 Array.from 避免把字符拆成代理对
    chars.forEach((ch, x) => {
      if (ch !== '.' && CHAR_COLORS[ch]) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${CHAR_COLORS[ch]}"/>`;
    });
  });
  return `<svg class="char ${happy ? 'happy' : ''}" viewBox="0 0 14 17" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

function taskItem(x) {
  const done = x.done, meta = [];
  if (x.time) meta.push('⏰ ' + x.time);
  if (x.estMin) meta.push('⏱ 预估 ' + fmtMin(x.estMin));
  if (done && x.spentMin != null) meta.push('✅ 实际 ' + fmtMin(x.spentMin));
  if (x.repeat) meta.push('🔁 ' + repeatText(x.repeat));
  if (x.category) meta.push(esc(x.category));
  if (x.collectionId) {
    const c = state.collections.find(c => c.id === x.collectionId);
    if (c) meta.push('🎯 ' + esc(c.name));
  }
  if (!done && x.date < today()) meta.push('<span class="overdue">已过期</span>');
  const p = Number(x.priority) >= 2 ? '<span class="pri high">高</span>' : (Number(x.priority) === 1 ? '<span class="pri">中</span>' : '');
  return `<div class="task ${done ? 'done' : ''}">
    <button class="check ${done ? 'on' : ''}" data-act="task-toggle" data-id="${x.id}" aria-label="完成">${done ? '✓' : ''}</button>
    <div class="t-body" data-act="task-edit" data-id="${x.id}">
      <div class="t-title">${esc(x.title)} ${p}</div>
      ${meta.length ? `<div class="t-meta">${meta.join(' · ')}</div>` : ''}
    </div>
  </div>`;
}

function cdCard(cd) {
  const r = remain(cd);
  let big, sub;
  if (r.over) { big = '已到期'; sub = '点我重新设置'; }
  else if (r.days > 0) { big = `${r.days}<small>天</small>`; sub = `还有 ${r.hours} 小时`; }
  else { big = `${r.hours}<small>小时</small>`; sub = `还有 ${r.mins} 分钟`; }
  return `<button class="cd-card" data-act="cd-edit" data-id="${cd.id}" style="--c:${cd.color}">
    <span class="cd-name">${esc(cd.name)}</span>
    <span class="cd-num">${big}</span>
    <span class="cd-sub">${sub}</span>
  </button>`;
}

function habitPill(h) {
  const t = today(), on = !!h.log[t], st = habitStreak(h);
  return `<button class="habit-pill ${on ? 'on' : ''}" style="--c:${h.color}" data-act="habit-toggle" data-id="${h.id}">
    <span class="hp-ico">${h.icon}</span>${esc(h.name)}${st ? `<span class="hp-st">${on ? '✓ ' : ''}连击 ${st}</span>` : ''}
  </button>`;
}

function habitCard(h) {
  const t = today(), y = addDays(t, -1);
  const done = !!h.log[t], sched = isScheduled(h, t), st = habitStreak(h);
  const doneDays = habitDoneDays(h);
  let dots = '';
  for (let i = 6; i >= 0; i--) {
    const ds = addDays(t, -i), on = h.log[ds], sc = isScheduled(h, ds);
    dots += `<span class="dot ${on ? 'on' : (!sc ? 'off' : '')}" title="${ds}"></span>`;
  }
  const canMake = !h.log[y] && isScheduled(h, y) && state.game.makeup > 0;
  // 坚持目标（天）：进度条 + 达成标记
  const goalHtml = h.targetDays ? `<div class="hc-goal ${h.goalDone ? 'done' : ''}">
      <div class="mini-bar"><i style="width:${Math.min(100, Math.round(doneDays / h.targetDays * 100))}%"></i></div>
      <span>${h.goalDone ? '🏁 目标达成！' : `目标 ${h.targetDays} 天 · 已坚持 ${doneDays} 天`}</span>
    </div>` : '';
  return `<div class="habit-card">
    <div class="hc-ico" style="--c:${h.color}">${h.icon}</div>
    <div class="hc-main">
      <div class="hc-name">${esc(h.name)}</div>
      <div class="hc-sub"><span>${freqText(h)}</span><span class="streak">🔥 连击 ${st}</span></div>
      ${goalHtml}
      <div class="dots" style="margin-top:6px">${dots}</div>
      ${canMake ? `<button class="btn small ghost" style="margin-top:8px" data-act="habit-makeup" data-id="${h.id}">🩹 补签昨天（剩 ${state.game.makeup} 张）</button>` : ''}
    </div>
    <div class="hc-right">
      ${sched ? `<button class="pill-btn ${done ? 'on' : ''}" data-act="habit-toggle" data-id="${h.id}">${done ? '已打卡' : '打卡'}</button>` : '<span class="muted">今天休息</span>'}
      <button class="btn small ghost" data-act="habit-edit" data-id="${h.id}">编辑</button>
    </div>
  </div>`;
}

function collCard(c) {
  const s = collStats(c), left = diffDays(today(), c.targetDate);
  const daysTxt = left > 0 ? `距目标 ${left} 天` : (left === 0 ? '今天到目标日' : `已过目标日 ${-left} 天`);
  return `<button class="card coll-card" style="display:block;width:100%;text-align:left" data-act="coll-open" data-id="${c.id}">
    <div class="coll-top"><span class="coll-name">🎯 ${esc(c.name)}</span><span class="coll-days">${daysTxt}</span></div>
    <div class="progress"><i style="width:${s.pct}%;background:linear-gradient(90deg,${c.color},${c.color}88)"></i></div>
    <div class="coll-sub"><span>${s.done}/${s.total} 已完成</span><span>${s.pct}%</span></div>
  </button>`;
}

/* ---- 四个主页面 ---- */
function viewToday() {
  const t = today(), li = levelInfo(), g = state.game;
  const signed = g.lastSignin === t;
  const cds = [...state.countdowns].sort((a, b) => cdTime(a) - cdTime(b));
  const due = state.tasks.filter(x => x.date === t || (!x.done && x.date < t)).sort(sortTasks);
  const dueUndone = due.filter(x => !x.done), dueDone = due.filter(x => x.done);
  const hs = state.habits.filter(h => isScheduled(h, t));
  const doneH = hs.filter(h => h.log[t]).length;
  const wakeT = state.wake[t];
  const sleepToday = state.sleep[t], sleepYest = state.sleep[addDays(t, -1)];
  const sleepShown = sleepToday ? `今晚 ${sleepToday}` : (sleepYest ? `昨晚 ${sleepYest}` : '');
  const sleepDone = !!(sleepToday || sleepYest);
  const nowD = new Date();
  const wWin = punchWindowState('wake', nowD), sWin = punchWindowState('sleep', nowD);
  const wakeOpen = wWin.open && !wakeT;
  const sleepOpen = sWin.open && !state.sleep[sWin.ds];
  const sleepState = sleepOpen ? 'open' : (sleepDone ? 'done' : 'closed');
  const mt = (state.mottos && state.mottos[t]) || '';
  const sum = (state.summaries && state.summaries[t]) || '';

  return `
  <button class="motto-card ${mt ? '' : 'empty'}" data-act="motto-edit">
    <div class="motto-label">✎ 送给今天的自己</div>
    <div class="motto-text">${mt ? `“${esc(mt)}”` : '点这里，写一句送给今天的自己…'}</div>
  </button>
  <div class="hint date-hint">${cnDate(t)} · 今天也要加油！</div>
  <section class="hero card">
    <div class="char-wrap">${charSVG()}</div>
    <div class="hero-info">
      <div class="rank-line tier-${li.tierIdx}"><b>${li.tier.name}</b>${li.isKing ? `<span class="star">${li.stars}星</span>` : (li.star ? `<span class="star">${li.star}</span>` : '')}<span class="lv">段位 ${li.tierIdx + 1}/7</span></div>
      <div class="xpbar"><i style="width:${li.pct}%"></i></div>
      <div class="xp-txt">经验 ${g.xp} / ${li.nextXp}${li.isKing ? ` · 王者 ${li.stars}星` : ''}</div>
      <div class="hero-btns">
        ${signed ? '<span class="signed">今日已签到 ✓</span>' : `<button class="btn small gold" data-act="signin">每日签到 +${XP.signinCoin}🪙</button>`}
        ${g.makeup > 0 ? `<span class="muted">补签卡 ×${g.makeup}</span>` : ''}
      </div>
    </div>
  </section>

  <div class="sec-title">⏳ 重要日子 <small>左右滑动</small></div>
  <div class="cd-strip">
    ${cds.map(cdCard).join('')}
    <button class="cd-add" data-act="cd-add">＋ 添加倒计时</button>
  </div>

  <div class="sec-title">✅ 今日待办 <small>${dueDone.length}/${due.length} 完成</small></div>
  <div class="card">
    ${due.length ? (dueUndone.map(taskItem).join('') + (dueDone.length ? `<details class="done-box"><summary>已完成 ${dueDone.length} 条</summary>${dueDone.map(taskItem).join('')}</details>` : '')) : '<div class="empty">今天还没有待办，去「待办」页加一条吧</div>'}
  </div>

  <div class="sec-title">🔥 今日习惯 <small>${doneH}/${hs.length} 打卡</small></div>
  <div class="card">
    ${hs.length ? `<div class="habit-row">${hs.map(habitPill).join('')}</div>` : '<div class="empty">还没有今天的习惯，去「习惯」页新建一个</div>'}
  </div>

  <div class="sec-title">🌅 早起 · 🌙 睡眠 <small>固定时间打卡 · 每天刷新</small></div>
  <div class="card">
    <div class="punch-row">
      <button class="punch ${wakeT ? 'done' : (wakeOpen ? 'open' : 'closed')}" data-act="punch" data-kind="wake">
        <span class="p-ico">☀</span>
        <span class="p-txt">${wakeT ? `早起 ${wakeT}` : '早起打卡'}</span>
        <span class="p-sub">${wakeT ? '已打卡 ✓' : (wakeOpen ? '06:00–10:00 · 点我打卡' : '06:00–10:00')}</span>
      </button>
      <button class="punch ${sleepState === 'done' ? 'done' : (sleepState === 'open' ? 'open' : 'closed')}" data-act="punch" data-kind="sleep">
        <span class="p-ico">🌙</span>
        <span class="p-txt">${sleepState === 'open' ? '睡眠打卡' : (sleepShown || '睡眠打卡')}</span>
        <span class="p-sub">${sleepState === 'open' ? '22:00–01:00 · 点我打卡' : (sleepState === 'done' ? '已打卡 ✓' : '22:00–01:00')}</span>
      </button>
    </div>
  </div>

  <div class="sec-title">📝 今天的总结</div>
  <button class="card summary-card ${sum ? '' : 'empty'}" data-act="summary-edit">
    <div class="summary-text">${sum ? esc(sum).replace(/\n/g, '<br>') : '点这里，写下今天的总结：做了什么、哪里可以更好、想对明天说什么…'}</div>
    ${sum ? '<div class="summary-edit-hint">点一下修改</div>' : ''}
  </button>
  <button class="btn ghost block" data-act="review-open" style="margin-top:12px">📖 每日回顾（早起 · 睡眠 · 一句话 · 总结）</button>`;
}

function viewTodo() {
  const t = today(), tm = addDays(t, 1);
  const open = state.tasks.filter(x => !x.done).sort(sortTasks);
  const gToday = open.filter(x => x.date <= t);
  const gTm = open.filter(x => x.date === tm);
  const gLater = open.filter(x => x.date > tm);
  const doneItems = state.tasks.filter(x => x.done)
    .sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '') || b.date.localeCompare(a.date)).slice(0, 30);
  const grp = (title, items) => items.length ? `<div class="sec-title">${title} <small>${items.length}</small></div><div class="card">${items.map(taskItem).join('')}</div>` : '';
  return `<div class="card">
      <div class="quick-add">
        <input id="qadd" placeholder="快速加一条今天的待办…" maxlength="60">
        <button class="btn" data-act="task-quick">添加</button>
      </div>
      <div class="hint" style="margin:10px 0 0">点条目可改日期 / 时间 / 提醒 / 分类 / 所属集；要删除点进编辑页最下面。</div>
    </div>
    <button class="btn ghost block" style="margin:0 0 10px" data-act="task-add">＋ 新建待办（日期 / 时间 / 提醒）</button>
    ${grp('今天', gToday)}${grp('明天', gTm)}${grp('以后', gLater)}
    ${doneItems.length ? `<div class="sec-title">已完成 <small>最近 ${doneItems.length} 条</small></div><div class="card">${doneItems.map(taskItem).join('')}</div>` : ''}
    ${(!open.length && !doneItems.length) ? '<div class="card empty">还没有待办，在上面输入框写一条试试</div>' : ''}`;
}

function viewHabit() {
  const t = today(), hs = state.habits;
  const schedToday = hs.filter(h => isScheduled(h, t));
  const doneToday = schedToday.filter(h => h.log[t]).length;
  return `<div class="sec-title">我的习惯 <small>今天已打卡 ${doneToday}/${schedToday.length}</small></div>
    <div class="card">${hs.length ? hs.map(habitCard).join('') : '<div class="empty">还没有习惯，点下面按钮加一个（比如 锻炼、背英语）</div>'}</div>
    <button class="btn block" data-act="habit-add" style="margin-top:4px">＋ 新建习惯</button>
    <div class="hint" style="margin-top:12px">小提示：每个习惯每天打一次卡；昨天漏了、手里有「补签卡」（每周送 1 张）就能补上，连击不断。</div>`;
}

function viewColl() {
  const cs = state.collections;
  return `<div class="sec-title">我的集 <small>一个集 = 一件大事项</small></div>
    ${cs.length ? cs.map(collCard).join('') : '<div class="card empty">还没有集。比如建一个「期末考复习」，目标日设成考试那天，再把任务归进去。</div>'}
    <button class="btn block" data-act="coll-add">＋ 新建集</button>
    <div class="hint" style="margin-top:12px">「集」用来装一个完整项目或备考：里面是一组任务，每完成一条进度就涨一点，全部完成弹「旗开得胜」徽章。</div>`;
}

function viewCollDetail(id) {
  const c = state.collections.find(x => x.id === id);
  if (!c) { ui.detailColl = null; return viewColl(); }
  const s = collStats(c), ts = state.tasks.filter(x => x.collectionId === id).sort(sortTasks);
  const left = diffDays(today(), c.targetDate);
  const daysTxt = left > 0 ? `距目标 ${left} 天` : (left === 0 ? '今天到目标日' : `已过 ${-left} 天`);
  return `<button class="btn small ghost" data-act="coll-back">← 返回集列表</button>
    <div class="card" style="margin-top:10px">
      <div class="coll-top"><span class="coll-name">🎯 ${esc(c.name)}</span><span class="coll-days">${daysTxt}</span></div>
      <div class="progress"><i style="width:${s.pct}%;background:linear-gradient(90deg,${c.color},${c.color}88)"></i></div>
      <div class="coll-sub"><span>${s.done}/${s.total} 已完成 · ${s.pct}%</span><span>目标 ${c.targetDate}</span></div>
      <div class="form-btns" style="margin-top:12px">
        <button class="btn small" data-act="coll-task-add" data-id="${c.id}">＋ 给这个集加任务</button>
        <button class="btn small ghost" data-act="coll-edit" data-id="${c.id}">编辑集</button>
      </div>
    </div>
    <div class="sec-title">任务清单 <small>${s.done}/${s.total}</small></div>
    <div class="card">${ts.length ? ts.map(taskItem).join('') : '<div class="empty">还没有任务。点上面「给这个集加任务」，每完成一条进度就涨一点。</div>'}</div>`;
}

function viewMe() {
  const g = state.game;
  let weekXp = 0; const ws = weekStartOf(today());
  for (let i = 0; i < 7; i++) { const ds = addDays(ws, i); if (ds > today()) break; weekXp += g.activity[ds] || 0; }
  // 用时统计：累计已记录的用时 + 「实际比预估」平均值
  const spentAll = state.tasks.reduce((s, t) => s + (t.done ? (Number(t.spentMin) || 0) : 0), 0);
  const diffs = state.tasks.filter(t => t.done && t.spentMin != null && Number(t.estMin) > 0).map(t => Number(t.spentMin) - Number(t.estMin));
  const avgDiff = diffs.length ? Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length) : null;
  const diffTxt = avgDiff == null ? '—' : (avgDiff === 0 ? '刚好' : (avgDiff > 0 ? `慢 ${avgDiff} 分` : `快 ${-avgDiff} 分`));
  const got = Object.keys(g.badges).length;
  const locked = BADGES.filter(b => !g.badges[b.id]);
  return `<div class="sec-title">战绩</div>
  <div class="card"><div class="stat-grid">
    <div class="stat"><b>${activityStreak()}</b><span>连续活跃天数</span></div>
    <div class="stat"><b>${weekXp}</b><span>本周获得经验</span></div>
    <div class="stat"><b>${g.totals.todos}</b><span>累计完成待办</span></div>
    <div class="stat"><b>${totalChecks()}</b><span>累计打卡次数</span></div>
    <div class="stat"><b>${spentAll ? fmtMin(spentAll) : '0 分'}</b><span>累计记录用时</span></div>
    <div class="stat"><b>${diffTxt}</b><span>实际比预估（平均）</span></div>
  </div></div>
  <div class="sec-title">徽章墙 <small>${got}/${BADGES.length}</small></div>
  <div class="card">
    <div class="badge-grid">${BADGES.map(b => `<div class="badge ${g.badges[b.id] ? 'on' : ''}" title="${b.desc}"><div class="b-ico">${b.icon}</div><div class="b-name">${b.name}</div></div>`).join('')}</div>
    ${locked.length ? `<div class="hint" style="margin:12px 0 0">还没拿到：${locked.map(b => esc(b.name) + '（' + esc(b.desc) + '）').join('；')}</div>` : '<div class="hint" style="margin:12px 0 0">徽章全部集齐，太强了！</div>'}
  </div>
  <div class="sec-title">设置</div>
  <div class="card">
    <div class="set-row"><span>外观</span>
      <select data-act-change="theme">
        <option value="system" ${state.settings.theme === 'system' ? 'selected' : ''}>跟随系统</option>
        <option value="light" ${state.settings.theme === 'light' ? 'selected' : ''}>浅色</option>
        <option value="dark" ${state.settings.theme === 'dark' ? 'selected' : ''}>深色</option>
      </select></div>
    <div class="set-row"><span>数据备份<br><small class="muted">换手机、清缓存前点「导出」存一份</small></span>
      <span style="display:flex;gap:8px"><button class="btn small ghost" data-act="export">导出</button><button class="btn small ghost" data-act="import">导入</button></span></div>
    <div class="set-row"><span>提醒通知<br><small class="muted">电脑浏览器开着页面时会响；iPhone 主屏版暂不支持后台提醒</small></span>
      <button class="btn small ghost" data-act="notify">${('Notification' in window && Notification.permission === 'granted') ? '已开启' : '开启'}</button></div>
    <div class="set-row"><span>检查更新<br><small class="muted">打开还是旧界面时点一下，不会清空数据</small></span>
      <button class="btn small ghost" data-act="check-update">检查更新</button></div>
    <div class="set-row"><span>重置数据<br><small class="muted">清空全部待办/习惯/经验，回到全新初始状态</small></span>
      <button class="btn small danger" data-act="reset-all">重新初始化</button></div>
  </div>
  <div class="hint">数据只存在这台设备的浏览器里，不上传。当前版本 v2.1 · PWA 版（可添加到 iPhone 主屏幕）。</div>`;
}

function render() {
  document.getElementById('hud-coins').textContent = state.game.coins;
  const li = levelInfo();
  const hr = document.getElementById('hud-rank');
  hr.textContent = li.label;
  hr.className = 'hud-rank tier-' + li.tierIdx;
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
  const v = document.getElementById('view');
  if (ui.tab === 'today') v.innerHTML = viewToday();
  else if (ui.tab === 'todo') v.innerHTML = viewTodo();
  else if (ui.tab === 'habit') v.innerHTML = viewHabit();
  else if (ui.tab === 'coll') v.innerHTML = ui.detailColl ? viewCollDetail(ui.detailColl) : viewColl();
  else v.innerHTML = viewMe();
  ui.lastSig = liveSig(); // 记录当前日期+打卡窗口状态，供 autoRefresh 比对
}

// 自动刷新：开着 App 跨过零点、或到了/过了打卡时间窗口时自动重绘（弹层编辑中不打断）
function autoRefresh() {
  if (liveSig() === ui.lastSig) return;
  const sh = document.getElementById('sheet');
  if (sh && !sh.classList.contains('hidden')) return;
  render();
}

/* ---------------------- ⑥ 弹层 & 提示 & 特效 ---------------------- */
function openSheet(html) {
  const s = document.getElementById('sheet');
  s.innerHTML = `<div class="sheet-card">${html}</div>`;
  s.classList.remove('hidden');
}
function closeSheet() {
  const s = document.getElementById('sheet');
  s.classList.add('hidden'); s.innerHTML = '';
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
}

function celebrate(n = 18) {
  const box = document.getElementById('confetti');
  const cols = ['#f5a623', '#4f6df5', '#22c55e', '#ef4444', '#a855f7', '#22d3ee'];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.style.left = (Math.random() * 100) + '%';
    s.style.background = cols[i % cols.length];
    s.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
    s.style.animationDelay = (Math.random() * .18) + 's';
    box.appendChild(s);
    setTimeout(() => s.remove(), 1500);
  }
}
let moodTimer = null;
function setMood(m) {
  ui.mood = m;
  clearTimeout(moodTimer);
  const el = document.querySelector('.char');
  if (el) {
    el.classList.toggle('happy', m === 'happy');
    if (m === 'happy') { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }
  moodTimer = setTimeout(() => {
    ui.mood = 'idle';
    const e2 = document.querySelector('.char');
    if (e2) e2.classList.remove('happy', 'pop');
  }, 1600);
}

/* ---------------------- ⑦ 各类编辑弹层 ---------------------- */
function openTaskEditor(id, pre) {
  const t = id ? state.tasks.find(x => x.id === id) : null;
  const d = t || Object.assign({ title: '', date: today(), time: null, remind: null, category: '学习', priority: 1, collectionId: null, note: '', estMin: null, repeat: null }, pre || {});
  const remindOpts = [['', '不提醒'], ['0', '到点时'], ['5', '提前 5 分钟'], ['15', '提前 15 分钟'], ['30', '提前 30 分钟']];
  const collOpts = [['', '不归属任何集'], ...state.collections.map(c => [c.id, c.name])];
  const rp = d.repeat || null, rType = rp ? rp.type : 'none';
  const rDays = (rp && rp.type === 'weekly' && Array.isArray(rp.days) && rp.days.length) ? rp.days : [1, 2, 3, 4, 5, 6, 0];
  openSheet(`
    <h3>${t ? '编辑待办' : '新建待办'}</h3>
    <form id="f-task" data-id="${t ? t.id : ''}"${t ? '' : ' data-new="1"'}>
      <label>要做什么<input name="title" required maxlength="60" value="${esc(d.title)}" placeholder="例如：概率论作业"></label>
      <div class="row2">
        <label>日期<input type="date" name="date" required value="${d.date}"></label>
        <label>时间（可选，到分钟）<input type="time" name="time" value="${d.time || ''}"></label>
      </div>
      <div class="row2">
        <label>提醒<select name="remind">${sel(remindOpts, d.remind == null ? '' : String(d.remind))}</select></label>
        <label>分类<select name="category">${sel(CATS.map(c => [c, c]), d.category || '学习')}</select></label>
      </div>
      <div class="row2">
        <label>优先级<select name="priority">${sel([['2', '高'], ['1', '中'], ['0', '低']], String(d.priority == null ? 1 : d.priority))}</select></label>
        <label>所属集<select name="collectionId">${sel(collOpts, d.collectionId || '')}</select></label>
      </div>
      <div class="row2">
        <label>预估用时（分钟，可选）<input type="number" name="estMin" min="1" max="1440" inputmode="numeric" placeholder="如 30" value="${d.estMin || ''}"></label>
        <label>重复<select name="repeatType">
          <option value="none" ${rType === 'none' ? 'selected' : ''}>不重复</option>
          <option value="daily" ${rType === 'daily' ? 'selected' : ''}>每天</option>
          <option value="weekly" ${rType === 'weekly' ? 'selected' : ''}>每周指定几天</option>
        </select></label>
      </div>
      <div id="rwd-wrap" style="${rType === 'weekly' ? '' : 'display:none'}">
        <label style="margin-bottom:0">重复哪几天</label>
        <div class="wd-pick">${[1, 2, 3, 4, 5, 6, 0].map(w => `<button type="button" class="${rDays.includes(w) ? 'on' : ''}" data-act="pick-wd" data-v="${w}">${WEEK_LABELS[w]}</button>`).join('')}</div>
      </div>
      <label style="margin-top:12px">备注（可选）<input name="note" maxlength="120" value="${esc(d.note || '')}" placeholder="随手记点什么"></label>
      ${t && t.done ? `<div class="row2"><label>实际用时（分钟，完成后可改）<input type="number" name="spentMin" min="1" max="1440" inputmode="numeric" placeholder="还没记录" value="${t.spentMin != null ? t.spentMin : ''}"></label></div>` : ''}
      <div class="form-btns"><button type="button" class="btn ghost" data-close>取消</button><button type="submit" class="btn">保存</button></div>
      ${t ? `<button type="button" class="btn danger block" data-act="task-del" data-id="${t.id}">删除这条待办</button>` : ''}
    </form>`);
  if (!t) setTimeout(() => { const inp = document.querySelector('#f-task input[name=title]'); if (inp) inp.focus(); }, 80);
}

function openHabitEditor(id) {
  const h = id ? state.habits.find(x => x.id === id) : null;
  const d = h || { name: '', icon: '🏃', color: COLORS[0], freq: { type: 'daily', days: [1, 2, 3, 4, 5, 6, 0] }, remind: null, targetDays: null };
  const days = d.freq && d.freq.type === 'weekly' && Array.isArray(d.freq.days) ? d.freq.days : [1, 2, 3, 4, 5, 6, 0];
  openSheet(`
    <h3>${h ? '编辑习惯' : '新建习惯'}</h3>
    <form id="f-habit" data-id="${h ? h.id : ''}"${h ? '' : ' data-new="1"'}>
      <label>习惯名称<input name="name" required maxlength="20" value="${esc(d.name)}" placeholder="例如：锻炼 / 背英语"></label>
      <label style="margin-bottom:0">图标</label>
      <div class="emoji-pick">
        ${HABIT_ICONS.map(ic => `<button type="button" class="${ic === d.icon ? 'on' : ''}" data-act="pick-emoji" data-v="${ic}">${ic}</button>`).join('')}
      </div>
      <input type="hidden" name="icon" value="${d.icon}">
      <label style="margin-top:12px;margin-bottom:0">颜色</label>
      <div class="swatch-row">${COLORS.map(c => `<button type="button" class="swatch ${c === d.color ? 'on' : ''}" style="background:${c}" data-act="pick-color" data-v="${c}"></button>`).join('')}</div>
      <input type="hidden" name="color" value="${d.color}">
      <div class="row2" style="margin-top:12px">
        <label>频率<select name="freqType">
          <option value="daily" ${d.freq.type !== 'weekly' ? 'selected' : ''}>每天</option>
          <option value="weekly" ${d.freq.type === 'weekly' ? 'selected' : ''}>每周指定几天</option>
        </select></label>
        <label>提醒时间（可选）<input type="time" name="remind" value="${d.remind || ''}"></label>
      </div>
      <label>坚持目标（天，可选）<input type="number" name="targetDays" min="1" max="999" inputmode="numeric" placeholder="比如 21：累计打卡满 21 天就算完成" value="${d.targetDays || ''}"></label>
      <div id="wd-wrap" style="${d.freq.type === 'weekly' ? '' : 'display:none'}">
        <label style="margin-bottom:0">选哪几天</label>
        <div class="wd-pick">${[1, 2, 3, 4, 5, 6, 0].map(w => `<button type="button" class="${days.includes(w) ? 'on' : ''}" data-act="pick-wd" data-v="${w}">${WEEK_LABELS[w]}</button>`).join('')}</div>
      </div>
      <div class="form-btns" style="margin-top:14px"><button type="button" class="btn ghost" data-close>取消</button><button type="submit" class="btn">保存</button></div>
      ${h ? `<button type="button" class="btn danger block" data-act="habit-del" data-id="${h.id}">删除这个习惯（含打卡记录）</button>` : ''}
    </form>`);
}

function openCollEditor(id) {
  const c = id ? state.collections.find(x => x.id === id) : null;
  const d = c || { name: '', targetDate: addDays(today(), 30), color: COLORS[1] };
  openSheet(`
    <h3>${c ? '编辑集' : '新建集'}</h3>
    <form id="f-coll" data-id="${c ? c.id : ''}">
      <label>集的名字<input name="name" required maxlength="30" value="${esc(d.name)}" placeholder="例如：期末考复习 / 大作业"></label>
      <label>目标日期<input type="date" name="targetDate" required value="${d.targetDate}"></label>
      <label style="margin-bottom:0">颜色</label>
      <div class="swatch-row">${COLORS.map(cc => `<button type="button" class="swatch ${cc === d.color ? 'on' : ''}" style="background:${cc}" data-act="pick-color" data-v="${cc}"></button>`).join('')}</div>
      <input type="hidden" name="color" value="${d.color}">
      <div class="form-btns" style="margin-top:14px"><button type="button" class="btn ghost" data-close>取消</button><button type="submit" class="btn">保存</button></div>
      ${c ? `<button type="button" class="btn danger block" data-act="coll-del" data-id="${c.id}">删除这个集（里面的任务会保留）</button>` : ''}
    </form>`);
}

function openCdEditor(id) {
  const c = id ? state.countdowns.find(x => x.id === id) : null;
  const d = c || { name: '', date: addDays(today(), 30), time: null, color: COLORS[0] };
  openSheet(`
    <h3>${c ? '编辑倒计时' : '新建倒计时'}</h3>
    <form id="f-cd" data-id="${c ? c.id : ''}">
      <label>倒数什么日子<input name="name" required maxlength="24" value="${esc(d.name)}" placeholder="例如：期末考试 / 四六级"></label>
      <div class="row2">
        <label>日期<input type="date" name="date" required value="${d.date}"></label>
        <label>时间（可选）<input type="time" name="time" value="${d.time || ''}"></label>
      </div>
      <label style="margin-bottom:0">颜色</label>
      <div class="swatch-row">${COLORS.map(cc => `<button type="button" class="swatch ${cc === d.color ? 'on' : ''}" style="background:${cc}" data-act="pick-color" data-v="${cc}"></button>`).join('')}</div>
      <input type="hidden" name="color" value="${d.color}">
      <div class="form-btns" style="margin-top:14px"><button type="button" class="btn ghost" data-close>取消</button><button type="submit" class="btn">保存</button></div>
      ${c ? `<button type="button" class="btn danger block" data-act="cd-del" data-id="${c.id}">删除这个倒计时</button>` : ''}
    </form>`);
}

// 今日标语：写给今天自己的一句话（按日期存，每天一条）
function openMottoSheet() {
  const t = today(), cur = (state.mottos && state.mottos[t]) || '';
  openSheet(`
    <h3>✎ 送给今天的自己</h3>
    <form id="f-motto">
      <label>一句话（最多 60 字）<textarea name="text" rows="3" maxlength="60" placeholder="比如：今天也一步一步往前走">${esc(cur)}</textarea></label>
      <div class="form-btns"><button type="button" class="btn ghost" data-close>取消</button><button type="submit" class="btn">保存</button></div>
      ${cur ? `<button type="button" class="btn danger block" data-act="motto-clear">清空今日标语</button>` : ''}
    </form>`);
  setTimeout(() => { const ta = document.querySelector('#f-motto textarea'); if (ta) ta.focus(); }, 80);
}

// 每日总结：写给今天做了什么 / 明天要注意什么（按日期存）
function openSummarySheet() {
  const t = today(), cur = (state.summaries && state.summaries[t]) || '';
  openSheet(`
    <h3>📝 今天的总结</h3>
    <form id="f-summary">
      <label>今天做了什么、哪里可以更好、想对明天说什么（最多 300 字）
        <textarea name="text" rows="5" maxlength="300" placeholder="比如：完成了概率论作业，但晚上有点拖，明天先做最难的那件事">${esc(cur)}</textarea></label>
      <div class="form-btns"><button type="button" class="btn ghost" data-close>取消</button><button type="submit" class="btn">保存</button></div>
      ${cur ? `<button type="button" class="btn danger block" data-act="summary-clear">清空今日总结</button>` : ''}
    </form>`);
  setTimeout(() => { const ta = document.querySelector('#f-summary textarea'); if (ta) ta.focus(); }, 80);
}

// 每日回顾：每 7 天一组，回看这几天早起/睡眠/标语/总结/完成了什么
function openReview() {
  const t = today(), off = Math.max(0, ui.reviewOffset || 0);
  const end = addDays(t, -off * 7);
  const days = []; for (let i = 0; i < 7; i++) days.push(addDays(end, -i));
  const range = `${days[6].slice(5)} ~ ${days[0].slice(5)}`;
  const rows = days.map(ds => {
    const wake = state.wake[ds], sleep = state.sleep[ds];
    const mt = (state.mottos && state.mottos[ds]) || '', sm = (state.summaries && state.summaries[ds]) || '';
    const tasksDone = state.tasks.filter(x => x.done && x.doneAt === ds).length;
    const habitDone = state.habits.filter(h => h.log && h.log[ds]).length;
    const xp = state.game.activity[ds] || 0;
    const empty = !wake && !sleep && !mt && !sm && !tasksDone && !habitDone;
    return `<div class="rv-day ${empty ? 'empty' : ''}">
      <div class="rv-head"><b>${cnDate(ds)}</b><span>${empty ? '这天没有记录' : `+${xp} 经验 · 待办 ${tasksDone} · 习惯 ${habitDone}`}</span></div>
      <div class="rv-row"><i>☀ 早起</i><span>${wake || '—'}</span></div>
      <div class="rv-row"><i>🌙 睡眠</i><span>${sleep || '—'}</span></div>
      <div class="rv-row"><i>✎ 标语</i><span>${mt ? `“${esc(mt)}”` : '—'}</span></div>
      <div class="rv-row"><i>📝 总结</i><span>${sm ? esc(sm).replace(/\n/g, '<br>') : '—'}</span></div>
    </div>`;
  }).join('');
  openSheet(`
    <h3>📖 每日回顾 · ${range}</h3>
    <div class="rv-nav">
      <button type="button" class="btn small ghost" data-act="review-go" data-v="${off + 1}">‹ 更早 7 天</button>
      <button type="button" class="btn small ghost" data-act="review-go" data-v="${Math.max(0, off - 1)}" ${off === 0 ? 'disabled style="opacity:.4"' : ''}>更新 7 天 ›</button>
    </div>
    <div class="rv-list">${rows}</div>
    <div class="form-btns" style="margin-top:10px"><button type="button" class="btn ghost" data-close>关闭</button></div>`);
}

function openPunchSheet(kind, ds) {
  const map = kind === 'wake' ? state.wake : state.sleep;
  const cur = map[ds] || '';
  openSheet(`
    <h3>${kind === 'wake' ? '早起打卡时间' : '睡眠打卡时间'}（${ds}）</h3>
    <form id="f-punch" data-kind="${kind}" data-ds="${ds}">
      <label>时间<input type="time" name="time" required value="${cur || nowHM()}"></label>
      <div class="form-btns"><button type="button" class="btn ghost" data-close>取消</button><button type="submit" class="btn">保存</button></div>
      ${cur ? `<button type="button" class="btn danger block" data-act="punch-clear" data-kind="${kind}" data-ds="${ds}">清除这条打卡</button>` : ''}
    </form>`);
}

/* ---------------------- ⑧ 事件处理 ---------------------- */
function quickAdd() {
  const inp = document.getElementById('qadd'); if (!inp) return;
  const title = (inp.value || '').trim();
  if (!title) { showToast('先写点内容再添加'); return; }
  state.tasks.push({ id: uid(), title, date: today(), time: null, remind: null, category: '学习', priority: 1, collectionId: null, note: '', done: false, doneAt: null, createdAt: Date.now() });
  save(); render(); showToast('已添加 ✓');
}

function askNotify() {
  if (!('Notification' in window)) { showToast('当前环境不支持系统通知'); return; }
  if (Notification.permission === 'granted') { showToast('通知已经开启啦'); return; }
  Notification.requestPermission().then(p => {
    showToast(p === 'granted' ? '通知已开启 ✓' : '未授权，提醒只在页面内弹出');
    render();
  });
}

// 提醒检查：待办到点/提前提醒、习惯到点没打卡
function fireNotify(title, body) {
  if (('Notification' in window) && Notification.permission === 'granted') {
    try { new Notification(title, { body, icon: 'icons/icon-192.png' }); return; } catch (e) { /* 某些环境需 ServiceWorker，降级 */ }
  }
  showToast(`🔔 ${title} · ${body}`);
}
const notified = new Set();
function checkReminders() {
  const now = new Date(), t = today(), hm = nowHM(), nowMs = now.getTime();
  for (const x of state.tasks) {
    if (x.done || !x.time || x.remind == null || x.date !== t) continue;
    const [h, m] = x.time.split(':').map(Number);
    const tt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0).getTime() - Number(x.remind) * 60000;
    if (nowMs >= tt && nowMs < tt + 20 * 60000) {
      const key = 'task:' + x.id + ':' + t;
      if (!notified.has(key)) { notified.add(key); fireNotify('待办提醒：' + x.title, `${x.time} 到点啦` + (Number(x.remind) > 0 ? `（提前 ${x.remind} 分钟提醒）` : '')); }
    }
  }
  for (const h of state.habits) {
    if (!h.remind || !isScheduled(h, t) || h.log[t] || hm !== h.remind) continue;
    const key = 'habit:' + h.id + ':' + t;
    if (!notified.has(key)) { notified.add(key); fireNotify('习惯提醒：' + h.name, '今天还没打卡，现在去做吧！'); }
  }
}

// 点击事件委托（整页）
document.addEventListener('click', e => {
  const sheet = document.getElementById('sheet');
  if (e.target === sheet) { closeSheet(); return; }
  if (e.target.closest('[data-close]')) { closeSheet(); return; }
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  switch (act) {
    case 'tab': ui.tab = el.dataset.tab; ui.detailColl = null; closeSheet(); render(); window.scrollTo(0, 0); break;
    case 'signin': doSignin(); break;
    case 'motto-edit': openMottoSheet(); break;
    case 'summary-edit': openSummarySheet(); break;
    case 'summary-clear':
      if (state.summaries) delete state.summaries[today()];
      closeSheet(); save(); render(); showToast('已清空今日总结');
      break;
    case 'review-open': ui.reviewOffset = 0; openReview(); break;
    case 'review-go': ui.reviewOffset = Math.max(0, Number(el.dataset.v) || 0); openReview(); break;
    case 'motto-clear':
      if (state.mottos) delete state.mottos[today()];
      closeSheet(); save(); render(); showToast('已清空今日标语');
      break;
    case 'task-add': openTaskEditor(null); break;
    case 'task-toggle': toggleTask(id); break;
    case 'task-edit': openTaskEditor(id); break;
    case 'task-quick': quickAdd(); break;
    case 'task-del':
      if (confirm('删除这条待办？')) { state.tasks = state.tasks.filter(x => x.id !== id); closeSheet(); save(); render(); }
      break;
    case 'spent-pick': closeSheet(); setSpent(id, Number(el.dataset.v)); break;
    case 'habit-toggle': toggleHabit(id); break;
    case 'habit-add': openHabitEditor(null); break;
    case 'habit-edit': openHabitEditor(id); break;
    case 'habit-makeup': makeupHabit(id); break;
    case 'habit-del':
      if (confirm('删除这个习惯？打卡记录也会一起删除')) { state.habits = state.habits.filter(x => x.id !== id); closeSheet(); save(); render(); }
      break;
    case 'coll-add': openCollEditor(null); break;
    case 'coll-open': ui.detailColl = id; render(); window.scrollTo(0, 0); break;
    case 'coll-back': ui.detailColl = null; render(); break;
    case 'coll-edit': openCollEditor(id); break;
    case 'coll-task-add': openTaskEditor(null, { collectionId: id, date: today() }); break;
    case 'coll-del':
      if (confirm('删除这个集？（里面的任务会保留为普通待办）')) {
        state.collections = state.collections.filter(x => x.id !== id);
        state.tasks.forEach(t => { if (t.collectionId === id) t.collectionId = null; });
        ui.detailColl = null; closeSheet(); save(); render();
      }
      break;
    case 'cd-add': openCdEditor(null); break;
    case 'cd-edit': openCdEditor(id); break;
    case 'cd-del':
      if (confirm('删除这个倒计时？')) { state.countdowns = state.countdowns.filter(x => x.id !== id); closeSheet(); save(); render(); }
      break;
    case 'punch': onPunch(el.dataset.kind); break;
    case 'punch-clear': setPunch(el.dataset.kind, el.dataset.ds, null); closeSheet(); break;
    case 'pick-emoji': {
      const form = el.closest('form');
      form.querySelectorAll('.emoji-pick button').forEach(b => b.classList.remove('on'));
      el.classList.add('on');
      form.querySelector('input[name=icon]').value = el.dataset.v;
      break;
    }
    case 'pick-color': {
      const form = el.closest('form');
      form.querySelectorAll('.swatch').forEach(b => b.classList.remove('on'));
      el.classList.add('on');
      form.querySelector('input[name=color]').value = el.dataset.v;
      break;
    }
    case 'pick-wd': el.classList.toggle('on'); break;
    case 'export': exportData(); break;
    case 'import': document.getElementById('file-import').click(); break;
    case 'notify': askNotify(); break;
    case 'reset-all':
      if (confirm('确定清空所有数据、重新开始吗？待办、习惯、经验都会归零。')) {
        if (confirm('再确认一次：清空后无法恢复（建议先导出备份）。真的重置吗？')) resetAll();
      }
      break;
    case 'check-update': checkUpdate(); break;
  }
});

// 表单提交委托
document.addEventListener('submit', e => {
  const form = e.target; if (!form.id) return;
  e.preventDefault();
  const fd = new FormData(form), id = form.dataset.id;

  if (form.id === 'f-task') {
    const title = (fd.get('title') || '').trim(), date = fd.get('date');
    if (!title || !date) { showToast('标题和日期都要填'); return; }
    // 重复设置：none / daily / weekly(选中的星期几)
    const rType = fd.get('repeatType') || 'none';
    let repeat = null;
    if (rType === 'daily') repeat = { type: 'daily' };
    else if (rType === 'weekly') {
      const rd = [...form.querySelectorAll('#rwd-wrap .wd-pick button.on')].map(b => Number(b.dataset.v));
      if (!rd.length) { showToast('每周重复至少选一天'); return; }
      repeat = { type: 'weekly', days: rd };
    }
    const obj = {
      title, date, time: fd.get('time') || null,
      remind: fd.get('remind') === '' ? null : Number(fd.get('remind')),
      category: fd.get('category'), priority: Number(fd.get('priority')),
      collectionId: fd.get('collectionId') || null, note: (fd.get('note') || '').trim(),
      repeat,
      estMin: fd.get('estMin') ? Math.max(1, Math.round(Number(fd.get('estMin')))) : null,
    };
    if (fd.has('spentMin')) obj.spentMin = fd.get('spentMin') ? Math.max(1, Math.round(Number(fd.get('spentMin')))) : null;
    if (id) Object.assign(state.tasks.find(x => x.id === id), obj);
    else state.tasks.push(Object.assign({ id: uid(), done: false, doneAt: null, createdAt: Date.now() }, obj));
    closeSheet(); save(); render(); showToast('已保存 ✓');
  }

  else if (form.id === 'f-habit') {
    const name = (fd.get('name') || '').trim(); if (!name) { showToast('要填习惯名称'); return; }
    const type = fd.get('freqType');
    let days = [1, 2, 3, 4, 5, 6, 0];
    if (type === 'weekly') {
      days = [...form.querySelectorAll('.wd-pick button.on')].map(b => Number(b.dataset.v));
      if (!days.length) { showToast('每周模式至少选一天'); return; }
    }
    const tdays = fd.get('targetDays') ? Math.max(1, Math.round(Number(fd.get('targetDays')))) : null;
    const obj = { name, icon: fd.get('icon') || '🏃', color: fd.get('color') || COLORS[0], freq: { type, days }, remind: fd.get('remind') || null, targetDays: tdays };
    let hRef;
    if (id) {
      hRef = state.habits.find(x => x.id === id);
      Object.assign(hRef, obj);
      if (!tdays || habitDoneDays(hRef) < tdays) hRef.goalDone = false; // 目标调高或取消了 → 重新开始追目标
    } else {
      hRef = Object.assign({ id: uid(), createdAt: Date.now(), log: {}, pen: {}, mk: {}, startDate: today(), goalDone: false }, obj);
      state.habits.push(hRef);
    }
    const wasGoalDone = !!hRef.goalDone;
    checkHabitGoal(hRef); // 如果改目标时累计天数已经够了，直接触发达成
    closeSheet(); save(); render();
    if (!(hRef.goalDone && !wasGoalDone)) showToast('已保存 ✓');
  }

  else if (form.id === 'f-coll') {
    const name = (fd.get('name') || '').trim(), targetDate = fd.get('targetDate');
    if (!name || !targetDate) { showToast('名字和目标日期都要填'); return; }
    const obj = { name, targetDate, color: fd.get('color') || COLORS[1] };
    if (id) Object.assign(state.collections.find(c => c.id === id), obj);
    else state.collections.push(Object.assign({ id: uid(), createdAt: Date.now() }, obj));
    closeSheet(); save(); render(); showToast('已保存 ✓');
  }

  else if (form.id === 'f-cd') {
    const name = (fd.get('name') || '').trim(), date = fd.get('date');
    if (!name || !date) { showToast('名字和日期都要填'); return; }
    const obj = { name, date, time: fd.get('time') || null, color: fd.get('color') || COLORS[0] };
    if (id) Object.assign(state.countdowns.find(c => c.id === id), obj);
    else state.countdowns.push(Object.assign({ id: uid(), createdAt: Date.now() }, obj));
    closeSheet(); save(); render(); showToast('已保存 ✓');
  }

  else if (form.id === 'f-punch') {
    const kind = form.dataset.kind, ds = form.dataset.ds, time = fd.get('time');
    if (!time) return;
    closeSheet(); setPunch(kind, ds, time);
  }

  else if (form.id === 'f-spent') {
    const mins = Number(fd.get('mins'));
    if (!mins || mins < 1) { showToast('填一个大于 0 的分钟数'); return; }
    closeSheet(); setSpent(form.dataset.id, mins);
  }

  else if (form.id === 'f-motto') {
    const text = (fd.get('text') || '').trim();
    if (!state.mottos) state.mottos = {};
    if (text) state.mottos[today()] = text; else delete state.mottos[today()];
    closeSheet(); save(); render();
    showToast(text ? '✎ 已送给今天的自己' : '已清空今日标语');
  }

  else if (form.id === 'f-summary') {
    const text = (fd.get('text') || '').trim();
    if (!state.summaries) state.summaries = {};
    if (text) state.summaries[today()] = text; else delete state.summaries[today()];
    closeSheet(); save(); render();
    showToast(text ? '📝 已记下今天的总结' : '已清空今日总结');
  }
});

// 下拉框变化
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches && t.matches('select[data-act-change="theme"]')) {
    state.settings.theme = t.value; applyTheme(); save();
  }
  if (t.matches && t.matches('#f-habit select[name=freqType]')) {
    const wrap = document.getElementById('wd-wrap');
    if (wrap) wrap.style.display = t.value === 'weekly' ? '' : 'none';
    // 新建习惯第一次切到"每周"：先清空默认全选，让用户自己点要哪几天
    const f = t.form;
    if (t.value === 'weekly' && f.dataset.new === '1' && f.dataset.wdInit !== '1') {
      f.querySelectorAll('#wd-wrap .wd-pick button').forEach(b => b.classList.remove('on'));
      f.dataset.wdInit = '1';
    }
  }
  if (t.matches && t.matches('#f-task select[name=repeatType]')) {
    const wrap = document.getElementById('rwd-wrap');
    if (wrap) wrap.style.display = t.value === 'weekly' ? '' : 'none';
    // 新建待办第一次切到"每周重复"：同样先清空默认全选
    const f = t.form;
    if (t.value === 'weekly' && f.dataset.new === '1' && f.dataset.wdInit !== '1') {
      f.querySelectorAll('#rwd-wrap .wd-pick button').forEach(b => b.classList.remove('on'));
      f.dataset.wdInit = '1';
    }
  }
});

// 导入备份文件
document.getElementById('file-import').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  if (f) importFile(f);
  e.target.value = '';
});

// 回车快速添加
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target && e.target.id === 'qadd') { e.preventDefault(); quickAdd(); }
});

/* ---------------------- ⑨ 主题 & 启动 ---------------------- */
function applyTheme() {
  const s = state.settings.theme;
  let t = s;
  if (s === 'system') {
    let dark = false;
    try { dark = window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { }
    t = dark ? 'dark' : 'light';
  }
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#0f1219' : '#4f6df5');
}

(function init() {
  applyTheme();
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', () => { if (state.settings.theme === 'system') applyTheme(); });
  } catch (e) { }
  weeklyGift();
  const penMsgs = applyPenalties();
  // 段位门槛调整（如 v2.0 放慢升级）后：静默对齐 rankSeen，避免无故弹出"段位下滑"
  { const li0 = levelInfo(); if (state.game.rankSeen > li0.tierIdx) { state.game.rankSeen = li0.tierIdx; save(); } }
  render();
  if (penMsgs.length) setTimeout(() => showToast('📉 ' + (penMsgs.length === 1 ? penMsgs[0] : penMsgs[0] + ` 等 ${penMsgs.length} 项扣分`)), 500);
  setInterval(() => { checkReminders(); autoRefresh(); }, 30000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      const msgs = applyPenalties();
      if (msgs.length) showToast('📉 ' + (msgs.length === 1 ? msgs[0] : msgs[0] + ` 等 ${msgs.length} 项扣分`));
      checkReminders(); render();
    }
  });
  // 注册 Service Worker（离线可用需要 https 或 localhost）
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    const hadController = !!navigator.serviceWorker.controller;
    let swReloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || swReloaded) return;
      swReloaded = true;
      location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js?v=3', { updateViaCache: 'none' }).then(reg => {
        // 清掉旧版本注册的 Service Worker（如早期的 sw.js），避免旧离线缓存继续顶替新页面
        navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => {
          const w = r.active || r.waiting || r.installing;
          const u = (w && w.scriptURL) || '';
          if (u && u.indexOf('sw.js?v=3') < 0) r.unregister().catch(() => { });
        })).catch(() => { });
        const ping = () => { try { reg.update().catch(() => { }); } catch (e) { } };
        ping();
        document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });
        setInterval(ping, 30 * 60 * 1000);
      }).catch(() => { });
    });
  }
})();
