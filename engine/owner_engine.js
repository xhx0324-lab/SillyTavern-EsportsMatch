/**
 * V3.0 完全体 · 老板/经理模式 & 多帽兼任核心引擎（Owner / GM & Multi-Hat Engine）
 * 遵守项目第 0 号铁律：剧情是最重要的（Story First）
 *
 * 核心职责：
 * 1. 多帽自选兼任（Role Hats）：player / coach / gm / owner 自由组合（含 老板兼主帅、教练兼选手、老板兼选手）；
 * 2. S1–S16 四段时代物价缩放 + S13+ 工资帽/阶梯奢侈税/队魂功勋减免（可开局自选开关）；
 * 3. 自建全新俱乐部（30 秒快捷捏队 + 买席顶替 / 联盟扩军 +1 队 + 实时换肤）；
 * 4. 五收五支硬核财务闭环（薪资、三档基地、三档青训、借贷利息与奢侈税、公关罚款 vs 赞助对赌、主场门票、奖金、卖人、融资）；
 * 5. 轻量 5 人二队/青训营（复用 948 名历史新秀池，支持提前 1 年低价锁天才、提拔一队或高价卖人造血）；
 * 6. 115 名真实主帅雇解市场 + 跨队挖人违约金 + VIP 越权干预 + 纯老板关键战强同步/普通场快进周报；
 * 7. 双失败路径（老板现金流破产/融资卖队 vs GM 满意度崩盘下课再就业）+ 老档选手/教练攒钱转老板。
 */

import { ROLES, ROLE_CN } from './match_rules.js';
import {
  makeEraRng,
  seasonIdToNum,
  seasonNumToId,
  getClubAverageOvr,
  getRegionStandings,
  resolveClubRegion,
  inferPersonNationality,
  resolveCoachStatusForSeason,
  isImportForClub,
  canClubSignPlayerByImportRule,
  getClubImportRuleStatus,
  getClubImportLimit,
  buildFreeCoachJobOffers,
} from './era_sandbox.js';
import { resolveTeamCoach } from './bp_engine.js';

function toSafeNum(v, fallback, min = -Infinity) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

function syncBossJobTitle(world) {
  const os = world?.ownerState;
  if (!os) return;
  const hats = ensureActiveHats(world);
  const isOwner = os.identityType !== 'gm';
  os.jobTitle = isOwner
    ? (hats.coach && hats.player ? '俱乐部老板兼主帅/选手' : hats.coach ? '俱乐部老板兼主教练' : hats.player ? '俱乐部老板兼注册选手' : '俱乐部老板（Owner）')
    : (hats.coach && hats.player ? '总经理兼主帅/选手' : hats.coach ? '总经理兼主教练' : hats.player ? '总经理兼注册选手' : '俱乐部总经理（GM）');
  if (world.userCareer) world.userCareer.jobTitle = os.jobTitle;
}

export const PLAYABLE_REGIONS = ['LPL', 'LCK'];

const CLUB_DROPDOWN_CANON = {
  'GEN.G': 'GEN',
  GRIFFIN: 'GRF',
  AFS: 'AF',
  'CJ ENTUS': 'CJ',
  'JIN AIR': 'JAG',
  'AZUBU FROST': 'FROST',
  'AZUBU BLAZE': 'BLAZE',
  'NAJIN SWORD': 'NJS',
  'NAJIN BLACK SWORD': 'NJS',
  'NAJIN WHITE SHIELD': 'NJWS',
  'SAMSUNG OZONE': 'SSW',
  'KT BULLETS': 'KT',
  'KT ARROWS': 'KT',
};

/**
 * 获取指定赛季 + 赛区（仅限 LPL / LCK）当年真实在役且去重后的俱乐部列表
 */
export function getPlayableClubsForSeasonRegion(seasonId = 'S15', region = 'LPL', seasons = {}, regionalEraClubs = null, db = null) {
  const sid = seasonNumToId(seasonIdToNum(seasonId));
  const reg = String(region || 'LPL').toUpperCase() === 'LCK' ? 'LCK' : 'LPL';
  const base = Array.isArray(seasons?.[sid]?.teams) ? seasons[sid].teams : [];
  const extra = Array.isArray(regionalEraClubs?.seasons?.[sid]) ? regionalEraClubs.seasons[sid] : [];
  const byCanon = new Map();
  for (const t of [...base, ...extra]) {
    const rawTag = String(t?.tag || '').trim().toUpperCase();
    if (!rawTag) continue;
    if (sid === 'S4' && rawTag === 'LMQ') continue; // S4 LMQ 征战 NA LCS
    const r = t.region || resolveClubRegion(rawTag, db);
    if (r !== reg) continue;
    const canon = CLUB_DROPDOWN_CANON[rawTag] || rawTag;
    if (!byCanon.has(canon)) {
      byCanon.set(canon, { tag: rawTag, canon, fullName: t.fullName || rawTag, region: reg });
    }
  }
  return Array.from(byCanon.values());
}

export const OWNER_CAPITAL_BACKGROUNDS = {
  ex_pro: {
    id: 'ex_pro',
    label: '🏆 前职业选手创业（100% 股权 · 威望+6/球探+5/谈判+3 · 解锁兼任高属性！）',
    cashMultiplier: 0.65,
    equityPct: 100,
    boardPressure: 30,
    isExPro: true,
    attrBonuses: { prestige: 6, scouting: 5, negotiation: 3 },
    desc: '退役名宿掏出全部身家白手建队，起步资金最紧但圈内刷脸自带人脉，且兼任选手或主教练均解锁职业级高属性上限！',
  },
  industrial: {
    id: 'industrial',
    label: '🏢 实业中产投资（100% 股权 · 稳健资金 · 非职业兼任受限）',
    cashMultiplier: 1.15,
    equityPct: 100,
    boardPressure: 45,
    isExPro: false,
    attrBonuses: { commerce: 4, capital: 2 },
    desc: '稳健实业老板，够养一套竞争力主力 + 标准基地，进季后赛即可良性运转',
  },
  tycoon: {
    id: 'tycoon',
    label: '💎 豪门世家富二代（100% 股权 · 充裕资金 · 流量自带光环）',
    cashMultiplier: 2.1,
    equityPct: 100,
    boardPressure: 40,
    isExPro: false,
    attrBonuses: { capital: 5, pr: 4 },
    desc: '家里有矿、自带流量，开局即可竞逐顶星与豪华基地，财务缓冲极宽',
  },
  conglomerate: {
    id: 'conglomerate',
    label: '🏦 商业大鳄独资（100% 股权 · 顶格资金 · 外界期待极高）',
    cashMultiplier: 3.2,
    equityPct: 100,
    boardPressure: 75,
    isExPro: false,
    attrBonuses: { capital: 8, commerce: 6 },
    desc: '顶级资本 100% 独资入局，现金最雄厚，但 S13+ 仍受工资帽约束且连败舆情反噬更猛',
  },
};

export const OWNER_ATTR_LABELS = {
  commerce: '商业运作',
  negotiation: '转会谈判',
  scouting: '球探眼光',
  prestige: '更衣室威望',
  pr: '公关操盘',
  capital: '资本手腕',
};

export const COACH_ATTR_LABELS = {
  draft: 'BP 博弈',
  macro: '战术运营',
  adapt: '临场应变',
  morale: '更衣室掌控',
  scouting: '眼光识才',
  composure: '公关抗压',
};

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));

/**
 * 完全复用原卡 [选手]成长与衰退 边际递减公式：D = clamp(1 - (当前值 - 60) / 50, 0.15, 1.0)
 */
export function calcGrowthDiminishing(curVal) {
  return clampNum(1 - ((Number(curVal) || 60) - 60) / 50, 0.15, 1.0);
}

/**
 * 经验型职业（教练/老板）年龄窗口系数 A（区别于选手 20 岁反应吃青春饭，教练/老板 24–42 岁为黄金积累期且无年龄硬衰减）
 */
export function calcExecutiveAgeWindow(age = 28) {
  const a = Number(age) || 28;
  if (a <= 23) return 1.15;
  if (a <= 42) return 1.0;
  if (a <= 50) return 0.6;
  return 0.3;
}

function recalcPotentialAvg(attrCaps, keys) {
  const sum = keys.reduce((s, k) => s + (Number(attrCaps[k]) || 90), 0);
  return Math.round(sum / keys.length);
}

/**
 * 懒初始化/补全【教练】六维能力上限与成长状态（严格对齐原卡 选手评估.能力上限：默认 90 基准、独立上限封顶 100、生涯突破 ≤4 次）
 */
export function ensureCoachGrowthState(world) {
  const uc = world?.userCoach;
  if (!uc) return null;
  const keys = Object.keys(COACH_ATTR_LABELS);
  const attrs = uc.attributes || { draft: 76, macro: 76, adapt: 75, morale: 75, scouting: 74, composure: 75 };
  uc.attributes = attrs;
  const isExPro = uc.roleOrigin === 'ex_pro_coach' || String(uc.originalRole || '').includes('前职业');
  const baseCap = isExPro ? 92 : 90;
  if (!uc.attrCaps || typeof uc.attrCaps !== 'object') {
    uc.attrCaps = {};
    keys.forEach((k) => {
      const cur = Number(attrs[k]) || 75;
      uc.attrCaps[k] = Math.min(100, Math.max(cur + 3, baseCap));
    });
  } else {
    for (const k of keys) {
      const cur = Number(attrs[k]) || 75;
      uc.attrCaps[k] = Math.min(100, Math.max(cur, Number(uc.attrCaps[k]) || baseCap));
    }
  }
  uc.potential = recalcPotentialAvg(uc.attrCaps, keys);
  if (!uc.focusAttr || !COACH_ATTR_LABELS[uc.focusAttr]) uc.focusAttr = 'draft';
  if (!Number.isFinite(Number(uc.focusStreakWeeks))) uc.focusStreakWeeks = 0;
  if (!Number.isFinite(Number(uc.focusWindowDelta))) uc.focusWindowDelta = 0;
  if (!Number.isFinite(Number(uc.breakthroughsUsed))) uc.breakthroughsUsed = 0;
  if (!Number.isFinite(Number(uc.sameClubSeasons))) uc.sameClubSeasons = 0;
  if (!Array.isArray(uc.honors)) uc.honors = [];
  if (!Array.isArray(uc.growthLogs)) uc.growthLogs = [];
  return uc;
}

/**
 * 懒初始化/补全【老板】六维能力上限与成长状态（严格对齐原卡 选手评估.能力上限：默认 90 基准、独立上限封顶 100、生涯突破 ≤4 次）
 */
export function ensureOwnerGrowthState(world) {
  const os = world?.ownerState;
  if (!os) return null;
  const keys = Object.keys(OWNER_ATTR_LABELS);
  const attrs = os.attributes || { commerce: 76, negotiation: 76, scouting: 75, prestige: 76, pr: 75, capital: 76 };
  os.attributes = attrs;
  const baseCap = os.capitalBackground === 'conglomerate' ? 92 : os.capitalBackground === 'ex_pro' ? 91 : 90;
  if (!os.attrCaps || typeof os.attrCaps !== 'object') {
    os.attrCaps = {};
    keys.forEach((k) => {
      const cur = Number(attrs[k]) || 75;
      os.attrCaps[k] = Math.min(100, Math.max(cur + 3, baseCap));
    });
  } else {
    for (const k of keys) {
      const cur = Number(attrs[k]) || 75;
      os.attrCaps[k] = Math.min(100, Math.max(cur, Number(os.attrCaps[k]) || baseCap));
    }
  }
  os.potential = recalcPotentialAvg(os.attrCaps, keys);
  if (!os.focusAttr || !OWNER_ATTR_LABELS[os.focusAttr]) os.focusAttr = 'commerce';
  if (!Number.isFinite(Number(os.focusStreakWeeks))) os.focusStreakWeeks = 0;
  if (!Number.isFinite(Number(os.focusWindowDelta))) os.focusWindowDelta = 0;
  if (!Number.isFinite(Number(os.breakthroughsUsed))) os.breakthroughsUsed = 0;
  if (!Number.isFinite(Number(os.sameClubSeasons))) os.sameClubSeasons = 0;
  if (!Array.isArray(os.honors)) os.honors = [];
  if (!Array.isArray(os.growthLogs)) os.growthLogs = [];
  return os;
}

function addIdentityDimDelta(holder, labels, key, rawDelta, { respectCap = true, maxSingle = 1.0 } = {}) {
  const cur = Number(holder.attributes[key]) || 75;
  const cap = Number(holder.attrCaps[key]) || 90;
  const cappedDelta = Math.min(maxSingle, Math.max(-5, Number(rawDelta) || 0));
  const next = respectCap
    ? round2(Math.min(cap, Math.max(40, cur + cappedDelta)))
    : round2(Math.min(100, Math.max(40, cur + cappedDelta)));
  const actual = round2(next - cur);
  holder.attributes[key] = next;
  if (key === holder.focusAttr && actual > 0) {
    holder.focusWindowDelta = round2((Number(holder.focusWindowDelta) || 0) + actual);
  }
  return { key, label: labels[key] || key, oldVal: cur, newVal: next, actual, cap };
}

/**
 * 切换日常周专注打磨维度（对齐选手「换项目可重置连续递减」）
 */
export function setIdentityGrowthFocus(world, { target = 'owner', focusAttr = null } = {}) {
  const isOwnerT = target === 'owner' && Boolean(world?.ownerState);
  const holder = isOwnerT ? ensureOwnerGrowthState(world) : ensureCoachGrowthState(world);
  const labels = isOwnerT ? OWNER_ATTR_LABELS : COACH_ATTR_LABELS;
  if (!holder || !focusAttr || !labels[focusAttr]) return { ok: false, reason: 'INVALID_ATTR' };
  if (holder.focusAttr !== focusAttr) {
    holder.focusAttr = focusAttr;
    holder.focusStreakWeeks = 0;
    holder.focusWindowDelta = 0;
  }
  return { ok: true, focusAttr, label: labels[focusAttr] };
}

/**
 * 周结算日常专注成长（严格复用原卡公式：Δ = 0.30 × 匹配度M × 环境质量Q × 状态S × 边际递减D × 年龄窗口A）
 */
export function applyWeeklyIdentityGrowth(world, { target = 'owner', weeks = 1 } = {}) {
  const isOwnerT = target === 'owner' && Boolean(world?.ownerState);
  const holder = isOwnerT ? ensureOwnerGrowthState(world) : ensureCoachGrowthState(world);
  if (!holder) return { ok: false, grew: [] };
  const labels = isOwnerT ? OWNER_ATTR_LABELS : COACH_ATTR_LABELS;
  const focus = holder.focusAttr || Object.keys(labels)[0];
  const age = Number(world.meta?.userProfile?.age) || (isOwnerT ? 28 : 27);
  const A = calcExecutiveAgeWindow(age);
  const Q = isOwnerT
    ? clampNum(0.75 + (holder.facilityTier === 'luxury' ? 0.25 : holder.facilityTier === 'standard' ? 0.1 : -0.1) + ((holder.reputation || 74) - 70) * 0.008, 0.6, 1.4)
    : clampNum(0.8 + ((holder.reputation || 75) - 70) * 0.01 + ((holder.boardTrust || 75) - 70) * 0.006, 0.6, 1.4);
  const S = isOwnerT
    ? clampNum(0.65 + ((holder.fanApproval || 70) / 100) * 0.4, 0.5, 1.1)
    : clampNum(0.65 + ((holder.boardTrust || 75) / 100) * 0.4, 0.5, 1.1);

  const subMap = isOwnerT
    ? { commerce: 'capital', negotiation: 'prestige', scouting: 'commerce', prestige: 'pr', pr: 'prestige', capital: 'commerce' }
    : { draft: 'adapt', macro: 'adapt', adapt: 'draft', morale: 'composure', scouting: 'macro', composure: 'morale' };

  const grew = [];
  const wCount = Math.max(1, Math.min(12, Math.round(Number(weeks) || 1)));
  for (let i = 0; i < wCount; i++) {
    holder.focusStreakWeeks = (Number(holder.focusStreakWeeks) || 0) + 1;
    // 同一项目连续打磨超过 6 周出现收益递减（与选手规则一致，也自然把单维推进 8 周瓶颈突破检测区间！）
    const streakDecay = holder.focusStreakWeeks >= 8 ? 0.25 : holder.focusStreakWeeks >= 5 ? 0.55 : 1.0;
    const cur = Number(holder.attributes[focus]) || 75;
    const D = calcGrowthDiminishing(cur);
    const rawDelta = round2(0.3 * 1.0 * Q * S * D * A * streakDecay);
    const rMain = addIdentityDimDelta(holder, labels, focus, rawDelta, { respectCap: true, maxSingle: 1.0 });
    if (rMain.actual > 0) grew.push(rMain);

    const subKey = subMap[focus];
    if (subKey) {
      const subD = calcGrowthDiminishing(holder.attributes[subKey]);
      const subDelta = round2(0.3 * 0.4 * Q * S * subD * A * streakDecay);
      const rSub = addIdentityDimDelta(holder, labels, subKey, subDelta, { respectCap: true, maxSingle: 1.0 });
      if (rSub.actual > 0) grew.push(rSub);
    }
  }
  return { ok: true, focus, focusStreakWeeks: holder.focusStreakWeeks, focusWindowDelta: holder.focusWindowDelta, grew };
}

/**
 * 教练赛后当场结算（严格对齐原卡：常规赛 +0.10~0.25 × D、季后赛/淘汰赛 ×1.5、决赛 ×1.8、单维单日 ≤1.0、总增长 ≤2.0）
 */
export function applyCoachMatchGrowth(world, { won = false, isKeyMatch = false, isPlayoffs = false, isFinals = false, wonCoachDuel = false, isTitle = false } = {}) {
  const uc = ensureCoachGrowthState(world);
  if (!uc) return { grew: [], breakthrough: false };
  const stageMult = isFinals ? 1.8 : (isPlayoffs || isKeyMatch) ? 1.5 : 1.0;
  const plan = won
    ? [
        { k: 'macro', base: 0.22 },
        { k: 'draft', base: wonCoachDuel ? 0.28 : 0.16 },
        { k: 'morale', base: 0.18 },
        { k: 'adapt', base: 0.16 },
      ]
    : [
        { k: 'composure', base: 0.2 },
        { k: 'adapt', base: 0.14 },
        { k: 'draft', base: 0.1 },
      ];

  let dayTotal = 0;
  const grew = [];
  for (const item of plan) {
    if (dayTotal >= 2.0) break;
    const D = calcGrowthDiminishing(uc.attributes[item.k]);
    const want = Math.min(1.0, 2.0 - dayTotal, round2(item.base * stageMult * D));
    const r = addIdentityDimDelta(uc, COACH_ATTR_LABELS, item.k, want, { respectCap: true, maxSingle: 1.0 });
    if (r.actual > 0) {
      dayTotal = round2(dayTotal + r.actual);
      if (Math.floor(r.newVal) > Math.floor(r.oldVal)) {
        const msg = `📈 赛场淬炼：${r.label} ${Math.floor(r.oldVal)} → ${Math.floor(r.newVal)}（上限 ${r.cap}）`;
        grew.push(msg);
        uc.growthLogs.unshift(`${world.meta?.currentYear || ''} ${msg}`);
      }
    }
  }
  // 每打 1 场常规/季后赛伴随 1 周赛训日常沉淀
  applyWeeklyIdentityGrowth(world, { target: 'coach', weeks: 1 });

  // 若拿下重磅决赛冠军，按原卡荣誉条款提升全六维上限！
  let honorGained = null;
  if (isTitle) {
    honorGained = grantIdentityHonorGrowth(world, { target: 'coach', honorType: 'league_title' });
    if (honorGained?.ok && honorGained.logText) grew.push(honorGained.logText);
  }
  uc.growthLogs = uc.growthLogs.slice(0, 12);
  return { grew, dayTotal, honorGained, breakthrough: false, potential: uc.potential };
}

/**
 * 老板经营事件当场结算（严格对齐原卡小数精细累积 + 边际递减 D + 单日硬上限 ≤1.0 / ≤2.0）
 */
export function applyOwnerActionGrowth(world, actionKind = 'sponsor', { bonus = false } = {}) {
  const os = ensureOwnerGrowthState(world);
  if (!os) return { grew: [], breakthrough: false };
  const plans = {
    sponsor: [{ k: 'commerce', base: bonus ? 0.34 : 0.22 }, { k: 'capital', base: 0.14 }],
    transfer: [{ k: 'negotiation', base: bonus ? 0.32 : 0.2 }, { k: 'scouting', base: 0.14 }],
    academy: [{ k: 'scouting', base: bonus ? 0.35 : 0.22 }, { k: 'commerce', base: 0.12 }],
    crisis: [{ k: 'pr', base: bonus ? 0.36 : 0.24 }, { k: 'prestige', base: 0.16 }],
    season_settle: [{ k: 'capital', base: bonus ? 0.42 : 0.22 }, { k: 'prestige', base: bonus ? 0.3 : 0.12 }, { k: 'commerce', base: 0.18 }],
  };
  const items = plans[actionKind] || plans.sponsor;
  let dayTotal = 0;
  const grew = [];
  for (const item of items) {
    if (dayTotal >= 2.0) break;
    const D = calcGrowthDiminishing(os.attributes[item.k]);
    const want = Math.min(1.0, 2.0 - dayTotal, round2(item.base * D));
    const r = addIdentityDimDelta(os, OWNER_ATTR_LABELS, item.k, want, { respectCap: true, maxSingle: 1.0 });
    if (r.actual > 0) {
      dayTotal = round2(dayTotal + r.actual);
      if (Math.floor(r.newVal) > Math.floor(r.oldVal)) {
        const msg = `📈 经营历练：${r.label} ${Math.floor(r.oldVal)} → ${Math.floor(r.newVal)}（上限 ${r.cap}）`;
        grew.push(msg);
        os.growthLogs.unshift(`${world.meta?.currentYear || ''} ${msg}`);
      }
    }
  }
  os.growthLogs = os.growthLogs.slice(0, 12);
  return { grew, dayTotal, breakthrough: false, potential: os.potential };
}

/**
 * 冠军与重磅荣誉（严格对齐原卡：当前能力 + 能力上限双收益，单维封顶 100；亚军只加小额当前值、不加上限！）
 */
export function grantIdentityHonorGrowth(world, { target = 'owner', honorType = 'league_title', label = '' } = {}) {
  const isOwnerT = target === 'owner' && Boolean(world?.ownerState);
  const holder = isOwnerT ? ensureOwnerGrowthState(world) : ensureCoachGrowthState(world);
  if (!holder) return { ok: false, reason: 'NO_TARGET' };
  const labels = isOwnerT ? OWNER_ATTR_LABELS : COACH_ATTR_LABELS;
  const keys = Object.keys(labels);

  const TABLE = isOwnerT
    ? {
        commercial_slam: { name: '年度商业大满贯（满赞助+盈利）', allCap: 0, dims: ['commerce', 'capital'], capPlus: 1, valPlus: 1 },
        academy_gold: { name: '黄金造血青训荣誉（90+天才出产）', allCap: 0, dims: ['scouting', 'negotiation'], capPlus: 1, valPlus: 1 },
        cup_title: { name: '德杯/洲际赛冠军', allCap: 0, dims: ['prestige', 'pr'], capPlus: 1, valPlus: 1 },
        league_title: { name: '一级联赛冠军（LPL/LCK）', allCap: 1, dims: ['prestige', 'commerce'], capPlus: 0, valPlus: 1 },
        msi_fst_ewc: { name: 'MSI / 先锋赛 / EWC 国际冠军', allCap: 1, dims: ['prestige', 'pr'], capPlus: 0, valPlus: 1 },
        worlds_title: { name: 'S 赛全球总决赛冠军', allCap: 2, dims: ['prestige', 'commerce', 'capital'], capPlus: 0, valPlus: 1 },
        runner_up: { name: '决赛亚军（不加上限）', allCap: 0, dims: ['prestige'], capPlus: 0, valPlus: 0.5 },
      }
    : {
        interim_promoted: { name: '代理主帅考核转正', allCap: 0, dims: ['morale', 'composure'], capPlus: 1, valPlus: 1 },
        best_coach: { name: '常规赛最佳教练', allCap: 0, dims: ['draft', 'macro'], capPlus: 1, valPlus: 1 },
        cup_title: { name: '德杯/洲际赛/MSC冠军', allCap: 0, dims: ['adapt', 'morale'], capPlus: 1, valPlus: 1 },
        league_title: { name: '一级联赛冠军（LPL/LCK）', allCap: 1, dims: ['draft', 'macro'], capPlus: 0, valPlus: 1 },
        msi_fst_ewc: { name: 'MSI / 先锋赛 / EWC 国际冠军', allCap: 1, dims: ['adapt', 'composure'], capPlus: 0, valPlus: 1 },
        worlds_title: { name: 'S 赛全球总决赛冠军', allCap: 2, dims: ['draft', 'macro', 'morale'], capPlus: 0, valPlus: 1 },
        runner_up: { name: '决赛亚军（不加上限）', allCap: 0, dims: ['composure'], capPlus: 0, valPlus: 0.5 },
      };

  const rule = TABLE[honorType];
  if (!rule) return { ok: false, reason: 'UNKNOWN_HONOR' };

  if (rule.allCap > 0) {
    for (const k of keys) {
      holder.attrCaps[k] = Math.min(100, (Number(holder.attrCaps[k]) || 90) + rule.allCap);
    }
  }
  for (const k of rule.dims || []) {
    if (rule.capPlus > 0) {
      holder.attrCaps[k] = Math.min(100, (Number(holder.attrCaps[k]) || 90) + rule.capPlus);
    }
    if (rule.valPlus > 0) {
      addIdentityDimDelta(holder, labels, k, rule.valPlus, { respectCap: true, maxSingle: 2.0 });
    }
  }
  holder.potential = recalcPotentialAvg(holder.attrCaps, keys);
  const titleText = label || rule.name;
  const dimText = (rule.dims || []).map((k) => labels[k]).join('/');
  const capNote = rule.allCap > 0
    ? `全六维上限 +${rule.allCap}，${dimText} 当前 +${rule.valPlus}`
    : rule.capPlus > 0
      ? `${dimText} 当前与上限各 +${rule.capPlus}`
      : `${dimText} 当前 +${rule.valPlus}（不加上限）`;
  const logText = `🏆 荣誉加冕【${titleText}】：${capNote}（综合上限 ${holder.potential}）`;
  holder.honors.push({ year: world.meta?.currentYear, season: world.meta?.currentSeason, type: honorType, title: titleText });
  holder.growthLogs.unshift(`${world.meta?.currentYear || ''} ${logText}`);
  holder.growthLogs = holder.growthLogs.slice(0, 12);
  return { ok: true, honorType, title: titleText, potential: holder.potential, logText };
}

/**
 * 瓶颈突破资格查询（100% 复刻原卡 [选手]成长与衰退 突破规则）：
 * 条件：某维连续专注 ≥8 周、期间累计 Δ < 0.4、该维 ≥72、未达 100 且生涯突破次数 < 4 次；
 * 概率：20% + 环境/设施质量 10% + 近期战绩/经营高光 10%，上限 40%；失败无惩罚！
 */
export function getIdentityBreakthroughStatus(world, { target = 'owner' } = {}) {
  const isOwnerT = target === 'owner' && Boolean(world?.ownerState);
  const holder = isOwnerT ? ensureOwnerGrowthState(world) : ensureCoachGrowthState(world);
  if (!holder) return null;
  const labels = isOwnerT ? OWNER_ATTR_LABELS : COACH_ATTR_LABELS;
  const focus = holder.focusAttr || Object.keys(labels)[0];
  const cur = Number(holder.attributes[focus]) || 75;
  const cap = Number(holder.attrCaps[focus]) || 90;
  const weeks = Number(holder.focusStreakWeeks) || 0;
  const delta = round2(holder.focusWindowDelta || 0);
  const used = Number(holder.breakthroughsUsed) || 0;
  const maxLifetime = 4;

  const club = world.clubs?.[world.meta?.userClubTag];
  const envBonus = isOwnerT
    ? (holder.facilityTier === 'luxury' ? 0.1 : holder.facilityTier === 'standard' ? 0.05 : 0)
    : ((holder.boardTrust || 75) >= 82 ? 0.1 : 0.05);
  const formBonus = (club && (club.wins || 0) >= Math.max(3, (club.losses || 0) + 2)) ? 0.1 : 0.05;
  const probability = Math.min(0.4, round2(0.2 + envBonus + formBonus));

  let reason = '';
  if (used >= maxLifetime) reason = `生涯瓶颈突破次数已满（${used}/${maxLifetime} 次），后续仅可通过大赛冠军荣誉提升上限`;
  else if (cap >= 100) reason = `「${labels[focus]}」能力上限已达 100 封顶`;
  else if (cur < 72) reason = `「${labels[focus]}」当前 ${Math.floor(cur)} < 72，未达瓶颈突破门槛`;
  else if (weeks < 8) reason = `需连续专注打磨「${labels[focus]}」满 8 周（当前 ${weeks}/8 周）`;
  else if (delta >= 0.4 && cur < cap - 1) reason = `近期成长仍顺畅（累计 +${delta} ≥ 0.4），尚未遇到真正瓶颈`;

  return {
    target: isOwnerT ? 'owner' : 'coach',
    focusAttr: focus,
    focusLabel: labels[focus],
    curVal: cur,
    capVal: cap,
    weeks,
    requiredWeeks: 8,
    windowDelta: delta,
    used,
    maxLifetime,
    probability,
    eligible: !reason,
    reason,
  };
}

/**
 * 尝试触发「瓶颈突破」（严格按选手 20%–40% 概率判定：成功则该维 +2~3 且该维上限 +2，生涯限 4 次；失败无惩罚！）
 */
export function attemptIdentityBreakthrough(world, { target = 'owner', rngOverride = null } = {}) {
  const status = getIdentityBreakthroughStatus(world, { target });
  if (!status) return { ok: false, reason: 'NO_TARGET', message: '未找到档案' };
  if (!status.eligible) {
    return { ok: false, reason: 'NOT_ELIGIBLE', message: status.reason, status };
  }
  const isOwnerT = status.target === 'owner';
  const holder = isOwnerT ? world.ownerState : world.userCoach;
  const labels = isOwnerT ? OWNER_ATTR_LABELS : COACH_ATTR_LABELS;
  const keys = Object.keys(labels);
  const rng = typeof rngOverride === 'function'
    ? rngOverride
    : makeEraRng((world.meta?.rngState || 2026) + status.weeks * 137 + status.used * 71 + Math.round(status.curVal * 13));
  const roll = rng();

  // 无论成败，消耗本轮 8 周瓶颈窗口计数（失败无惩罚，继续沉淀即可再次尝试！）
  holder.focusStreakWeeks = 0;
  holder.focusWindowDelta = 0;

  if (roll > status.probability) {
    const failLog = `💭 瓶颈沉淀（未破境 · 无惩罚）：对「${status.focusLabel}」复盘深思但临门差一口气（判定 ${Math.round(roll * 100)}% > ${Math.round(status.probability * 100)}%），继续沉淀积累吧。`;
    holder.growthLogs.unshift(`${world.meta?.currentYear || ''} ${failLog}`);
    holder.growthLogs = holder.growthLogs.slice(0, 12);
    return { ok: true, succeeded: false, roll, probability: status.probability, logText: failLog, status };
  }

  const oldCap = Number(holder.attrCaps[status.focusAttr]) || 90;
  const newCap = Math.min(100, oldCap + 2);
  holder.attrCaps[status.focusAttr] = newCap;
  const valGain = rng() < 0.45 ? 3 : 2;
  const oldVal = Number(holder.attributes[status.focusAttr]) || 75;
  const newVal = round2(Math.min(newCap, oldVal + valGain));
  holder.attributes[status.focusAttr] = newVal;
  holder.breakthroughsUsed = (Number(holder.breakthroughsUsed) || 0) + 1;
  holder.potential = recalcPotentialAvg(holder.attrCaps, keys);

  const logText = `🌟 瓶颈顿悟突破（生涯第 ${holder.breakthroughsUsed}/${status.maxLifetime} 次）！${status.focusLabel} ${Math.floor(oldVal)} → ${Math.floor(newVal)}，该维上限 ${oldCap} → ${newCap}！`;
  holder.growthLogs.unshift(`${world.meta?.currentYear || ''} ${logText}`);
  holder.growthLogs = holder.growthLogs.slice(0, 12);
  return {
    ok: true,
    succeeded: true,
    target: status.target,
    attrKey: status.focusAttr,
    attrLabel: status.focusLabel,
    oldVal,
    newVal,
    oldCap,
    newCap,
    breakthroughsUsed: holder.breakthroughsUsed,
    probability: status.probability,
    logText,
  };
}

/**
 * 赛季结算：非年龄退化与舒适区固化（对齐原卡：单一环境过久 -0.3/季、长期无队执教/连年崩盘小幅下滑）
 */
export function applySeasonIdentityDecline(world) {
  const logs = [];
  if (world?.userCoach) {
    const uc = ensureCoachGrowthState(world);
    if (uc.jobStatus === 'free_agent') {
      const r1 = addIdentityDimDelta(uc, COACH_ATTR_LABELS, 'draft', -1.5, { respectCap: true });
      const r2 = addIdentityDimDelta(uc, COACH_ATTR_LABELS, 'adapt', -1.5, { respectCap: true });
      logs.push(`⚠️ 长期赋闲远离赛训：BP博弈 ${r1.actual} / 临场应变 ${r2.actual}`);
    } else {
      uc.sameClubSeasons = (Number(uc.sameClubSeasons) || 0) + 1;
      if (uc.sameClubSeasons >= 3) {
        const r = addIdentityDimDelta(uc, COACH_ATTR_LABELS, 'adapt', -0.3, { respectCap: true });
        if (r.actual < 0) logs.push(`⚠️ 舒适区固化（连续 ${uc.sameClubSeasons} 季留守单一环境）：临场应变 -0.3`);
      }
    }
  }
  if (world?.ownerState) {
    const os = ensureOwnerGrowthState(world);
    os.sameClubSeasons = (Number(os.sameClubSeasons) || 0) + 1;
    if (os.sameClubSeasons >= 4 && (os.sponsors || []).length === 0) {
      addIdentityDimDelta(os, OWNER_ATTR_LABELS, 'commerce', -0.3, { respectCap: true });
      logs.push('⚠️ 商业舒适区固化（长期缺乏新品牌拓展）：商业运作 -0.3');
    }
    if (os.cash < 0) {
      addIdentityDimDelta(os, OWNER_ATTR_LABELS, 'capital', -0.8, { respectCap: true });
      logs.push('⚠️ 俱乐部现金流穿底：资本手腕 -0.8');
    }
  }
  return logs;
}

const COACH_MVU_KEY_MAP = {
  draft: 'BP博弈',
  macro: '战术运营',
  adapt: '临场应变',
  morale: '更衣室掌控',
  scouting: '眼光识才',
  composure: '公关抗压',
};

const OWNER_MVU_KEY_MAP = {
  commerce: '商业运作',
  negotiation: '转会谈判',
  scouting: '球探眼光',
  prestige: '更衣室威望',
  pr: '公关操盘',
  capital: '资本手腕',
};

/**
 * 构建用于同步回写 SillyTavern MVU（stat_data）的完整增量补丁（双向对齐 教练信息 / 老板信息 / 主角.个人资产）
 */
export function buildEraMvuPatch(world, { includeWorldDate = false } = {}) {
  if (!world?.meta) return null;
  const lastPlayed = [...(world.schedule || [])].reverse().find((m) => m.played && m.isUserMatch);
  const nextUnplayed = world.schedule?.find((m) => !m.played && m.isUserMatch);
  // 仅在显式推进赛程/比赛结算时同步日期，日常基建/换人保存不强行推进或倒流世界.日期！
  const curDate = includeWorldDate
    ? (lastPlayed?.dateStr || nextUnplayed?.dateStr || (world.meta.currentYear ? `${world.meta.currentYear}-01-15` : ''))
    : '';
  const idLabel = world.meta.mode === 'owner'
    ? '俱乐部老板'
    : world.meta.mode === 'gm'
      ? '俱乐部总经理'
      : world.meta.mode === 'coach'
        ? '战队主教练'
        : '';
  const rawPw = world.userCareer?.personalWealth;
  const patch = {
    worldSeasonId: world.meta.currentSeason || '',
    worldDate: curDate,
    identityLabel: idLabel,
    clubTag: world.meta.userClubTag || '',
    personalWealth: rawPw !== null && rawPw !== undefined && rawPw !== '' && Number.isFinite(Number(rawPw))
      ? Math.round(Number(rawPw))
      : null,
    coachPatch: null,
    ownerPatch: null,
  };

  const userP = world.players?.[world.meta.userPlayerKey || '__user_player__'] || null;
  const hats = normalizeActiveHats(world);
  const concRoleCn = userP ? (ROLE_CN[userP.role] || userP.role) : '';
  const concOvr = userP ? Math.round(Number(userP.ovr) || 0) : 0;

  if (world.userCoach && (world.meta.mode === 'coach' || hats.coach)) {
    const uc = ensureCoachGrowthState(world);
    const capsCn = {};
    for (const [k, cn] of Object.entries(COACH_MVU_KEY_MAP)) {
      capsCn[cn] = Math.min(100, Math.round(Number(uc.attrCaps?.[k]) || 90));
    }
    patch.coachPatch = {
      岗位职级: uc.jobTitle || '正式主教练',
      是否代理: Boolean(uc.isInterim),
      兼任选手: Boolean(hats.player),
      兼任选手位置: hats.player ? concRoleCn : '',
      兼任选手评分: hats.player ? concOvr : 0,
      BP博弈: round2(uc.attributes?.draft ?? 76),
      战术运营: round2(uc.attributes?.macro ?? 76),
      临场应变: round2(uc.attributes?.adapt ?? 75),
      更衣室掌控: round2(uc.attributes?.morale ?? 75),
      眼光识才: round2(uc.attributes?.scouting ?? 74),
      公关抗压: round2(uc.attributes?.composure ?? 75),
      能力上限: capsCn,
      周专注方向: COACH_MVU_KEY_MAP[uc.focusAttr] || 'BP博弈',
      专注周数: Number(uc.focusStreakWeeks) || 0,
      生涯突破次数: Number(uc.breakthroughsUsed) || 0,
      执教声望: Math.round(Number(uc.reputation) || 72),
      管理层信任: Math.round(Number(uc.boardTrust) || 75),
      执教战绩: `${uc.careerWins || 0}胜${uc.careerLosses || 0}负`,
      本季目标: uc.seasonTarget || '冲击季后赛',
    };
  }

  if (world.ownerState) {
    const os = ensureOwnerGrowthState(world);
    const capsCn = {};
    for (const [k, cn] of Object.entries(OWNER_MVU_KEY_MAP)) {
      capsCn[cn] = Math.min(100, Math.round(Number(os.attrCaps?.[k]) || 90));
    }
    const sponsorStr = (os.sponsors || []).length
      ? os.sponsors.map((s) => `${s.brand}(余${s.yearsLeft ?? s.seasons ?? 1}年/${s.baseFee}万)`).join('、')
      : '暂无';
    patch.ownerPatch = {
      身份类型: os.jobTitle || '俱乐部老板',
      可用现金: Math.round(Number(os.cash) || 0),
      持股比例: Math.round(Number(os.equityPct) || 100),
      粉丝舆情: Math.round(Number(os.fanApproval) || 72),
      在任主帅: os.coachMode === 'concurrent' ? `${world.meta.userName || '主角'}（兼任）` : (os.hiredCoach?.name || '专职主教练'),
      兼任主教练: Boolean(hats.coach),
      兼任选手: Boolean(hats.player),
      兼任选手位置: hats.player ? concRoleCn : '',
      兼任选手评分: hats.player ? concOvr : 0,
      商业运作: round2(os.attributes?.commerce ?? 76),
      转会谈判: round2(os.attributes?.negotiation ?? 76),
      球探眼光: round2(os.attributes?.scouting ?? 75),
      更衣室威望: round2(os.attributes?.prestige ?? 76),
      公关操盘: round2(os.attributes?.pr ?? 75),
      资本手腕: round2(os.attributes?.capital ?? 76),
      能力上限: capsCn,
      周专注方向: OWNER_MVU_KEY_MAP[os.focusAttr] || '商业运作',
      专注周数: Number(os.focusStreakWeeks) || 0,
      生涯突破次数: Number(os.breakthroughsUsed) || 0,
      生效赞助: sponsorStr,
    };
  }

  return patch;
}

/**
 * 从 MVU 变量（教练信息 / 老板信息）恢复能力上限、周专注方向与生涯突破次数，保证重开或同步时两边零偏差
 */
export function hydrateGrowthStateFromMvu(world, { coachInfo = null, ownerInfo = null } = {}) {
  const revCoach = Object.fromEntries(Object.entries(COACH_MVU_KEY_MAP).map(([k, v]) => [v, k]));
  const revOwner = Object.fromEntries(Object.entries(OWNER_MVU_KEY_MAP).map(([k, v]) => [v, k]));

  if (coachInfo && typeof coachInfo === 'object' && world?.userCoach) {
    const uc = ensureCoachGrowthState(world);
    if (coachInfo.能力上限 && typeof coachInfo.能力上限 === 'object') {
      for (const [cn, val] of Object.entries(coachInfo.能力上限)) {
        const k = revCoach[cn] || (COACH_MVU_KEY_MAP[cn] ? cn : null);
        if (k && Number.isFinite(Number(val))) uc.attrCaps[k] = Math.min(100, Math.max(uc.attributes[k] || 75, Number(val)));
      }
      uc.potential = recalcPotentialAvg(uc.attrCaps, Object.keys(COACH_ATTR_LABELS));
    }
    if (coachInfo.周专注方向 && revCoach[coachInfo.周专注方向]) uc.focusAttr = revCoach[coachInfo.周专注方向];
    if (coachInfo.专注周数 !== null && coachInfo.专注周数 !== undefined && coachInfo.专注周数 !== '' && Number.isFinite(Number(coachInfo.专注周数))) {
      uc.focusStreakWeeks = Math.max(0, Number(coachInfo.专注周数));
    }
    if (coachInfo.生涯突破次数 !== null && coachInfo.生涯突破次数 !== undefined && coachInfo.生涯突破次数 !== '' && Number.isFinite(Number(coachInfo.生涯突破次数))) {
      uc.breakthroughsUsed = Math.max(0, Math.min(4, Number(coachInfo.生涯突破次数)));
    }
  }

  if (ownerInfo && typeof ownerInfo === 'object' && world?.ownerState) {
    const os = ensureOwnerGrowthState(world);
    if (ownerInfo.能力上限 && typeof ownerInfo.能力上限 === 'object') {
      for (const [cn, val] of Object.entries(ownerInfo.能力上限)) {
        const k = revOwner[cn] || (OWNER_MVU_KEY_MAP[cn] ? cn : null);
        if (k && val !== null && val !== undefined && val !== '' && Number.isFinite(Number(val))) {
          os.attrCaps[k] = Math.min(100, Math.max(os.attributes[k] || 75, Number(val)));
        }
      }
      os.potential = recalcPotentialAvg(os.attrCaps, Object.keys(OWNER_ATTR_LABELS));
    }
    if (ownerInfo.周专注方向 && revOwner[ownerInfo.周专注方向]) os.focusAttr = revOwner[ownerInfo.周专注方向];
    if (ownerInfo.专注周数 !== null && ownerInfo.专注周数 !== undefined && ownerInfo.专注周数 !== '' && Number.isFinite(Number(ownerInfo.专注周数))) {
      os.focusStreakWeeks = Math.max(0, Number(ownerInfo.专注周数));
    }
    if (ownerInfo.生涯突破次数 !== null && ownerInfo.生涯突破次数 !== undefined && ownerInfo.生涯突破次数 !== '' && Number.isFinite(Number(ownerInfo.生涯突破次数))) {
      os.breakthroughsUsed = Math.max(0, Math.min(4, Number(ownerInfo.生涯突破次数)));
    }
  }
}

export const OWNER_ADVANTAGES = [
  { id: 'tycoon_aura', label: '钞能力光环', desc: '赞助保底报价 +10%，跨队买断违约金 -8%' },
  { id: 'pie_master', label: '画大饼宗师', desc: '签约选手与主帅年薪 -10%，正文劝说老将更易打动' },
  { id: 'ajax_factory', label: '电竞阿贾克斯', desc: '二队青训每年额外 +1 成长，S 级新秀概率 +18%' },
  { id: 'traffic_king', label: '流量操盘手', desc: '自带热搜体质，主场门票与商业周边收入 +18%' },
  { id: 'iron_boss', label: '铁腕话事人', desc: '老板越权钦点首发时，扣减主教练信任度减半' },
  { id: 'pr_firefighter', label: '公关灭火王', desc: '突发公关危机撤热搜费用 -35%，舆情掉分减缓' },
];

export const OWNER_WEAKNESSES = [
  { id: 'stingy', label: '铁公鸡抠门', desc: '签约顶星年薪心理预期 +8%，更衣室易吐槽待遇差' },
  { id: 'micromanager', label: '爱插手赛训', desc: '不兼任主帅时每赛季自然损耗主教练信任 -6，易爆发权力矛盾' },
  { id: 'controversy_magnet', label: '招黑体质', desc: '输 1 场就容易触发粉丝开卡车/冲官博危机，自带黑红流量' },
  { id: 'gambler', label: '短视豪赌', desc: '过桥贷年息额外 +3%，输关键战股东压力暴增' },
  { id: 'soft_hearted', label: '人情世故软肋', desc: '解雇主帅违约赔偿由 50% 升至 75%' },
];

export const FACILITY_TIERS = {
  basement: { id: 'basement', label: '毛坯出租屋 / 网吧训练室', upkeepFactor: 0.45, conditionBonus: -2, moraleBonus: -2, desc: '极致省钱，但选手日常心态与状态恢复吃亏' },
  standard: { id: 'standard', label: '标准职业电竞基地', upkeepFactor: 1.0, conditionBonus: 2, moraleBonus: 1, desc: '营养师、训练室与宿舍齐全，联赛标准配置' },
  luxury: { id: 'luxury', label: '顶级江景电竞豪宅', upkeepFactor: 2.1, conditionBonus: 5, moraleBonus: 4, desc: '自带理疗、心理辅导与豪华食堂，顶星签约加分，但烧钱极快' },
};

export const ACADEMY_TIERS = {
  none: { id: 'none', label: '暂停青训投入（0 预算）', upkeepFactor: 0, maxProspects: 0, sTierChance: 0, desc: '不花一分青训费，全靠外部买成品选手' },
  standard: { id: 'standard', label: '常规球探与二队青训', upkeepFactor: 0.65, maxProspects: 3, sTierChance: 0.35, desc: '可养最多 5 人二队，每季球探试训 3 名苗子（含即将出道真实新秀）' },
  elite: { id: 'elite', label: '顶级造血工厂（YM/GRF 模式）', upkeepFactor: 1.55, maxProspects: 5, sTierChance: 0.72, desc: '高概率提前 1 年低价锁定 S 级历史新秀，二队成长速度额外提升' },
};

export const ARENA_TIERS = {
  none: { id: 'none', label: '无独立主场（联盟统一场馆）', setupFactor: 0, upkeepFactor: 0, revenueFactor: 0.55, desc: '零场馆运维风险，只拿联盟基础版权分成' },
  shared: { id: 'shared', label: '城市租赁中型主场', setupFactor: 0.8, upkeepFactor: 0.55, revenueFactor: 1.15, desc: '战绩进前八就能盈利，兼顾门票与周边收入' },
  flagship: { id: 'flagship', label: '旗舰专属电竞主场', setupFactor: 2.2, upkeepFactor: 1.35, revenueFactor: 2.15, desc: '进世界赛/有顶流明星时印钞机，战绩垫底上座率崩盘反亏场馆费' },
};

export const CUSTOM_CLUB_CRESTS = [
  { id: 'shield', label: '经典盾牌', glyph: '🛡️' },
  { id: 'crown', label: '王者皇冠', glyph: '👑' },
  { id: 'dragon', label: '东方神龙', glyph: '🐉' },
  { id: 'phoenix', label: '炽焰凤凰', glyph: '🔥' },
  { id: 'bolt', label: '雷霆闪电', glyph: '⚡' },
  { id: 'wolf', label: '冰原孤狼', glyph: '🐺' },
  { id: 'star', label: '银河星芒', glyph: '✦' },
  { id: 'sword', label: '破晓双刃', glyph: '⚔️' },
];

/**
 * 1. S1–S16 四段时代物价缩放与工资帽/奢侈税规则表（单位：万 RMB）
 */
export function getEraEconomyProfile(seasonNum = 15, capPolicy = 'auto') {
  const sn = Math.max(1, Number(seasonNum) || 15);
  let eraId = 'cap_winter';
  let eraName = '寒冬工资帽与奢侈税时代（S13–S16+）';
  let salaryScale = 0.78;
  let seatCost = 3500;
  let baseCash = 2600;
  let baseSponsor = 900;
  let baseMedia = 580;
  let baseOps = 420;
  let autoCap = 4200; // 万 RMB

  if (sn <= 3) {
    eraId = 'grassroots_era';
    eraName = '草创网吧与小别墅时代（S1–S3）';
    salaryScale = 0.04;
    seatCost = 120;
    baseCash = 180;
    baseSponsor = 55;
    baseMedia = 32;
    baseOps = 28;
    autoCap = 0;
  } else if (sn <= 6) {
    eraId = 'streaming_boom';
    eraName = '直播平台烧钱与韩援大潮（S4–S6）';
    salaryScale = 0.36;
    seatCost = 850;
    baseCash = 1200;
    baseSponsor = 380;
    baseMedia = 200;
    baseOps = 160;
    autoCap = 0;
  } else if (sn <= 12) {
    eraId = 'franchise_bubble';
    eraName = '联盟化席位与天价银河战舰时代（S7–S12）';
    salaryScale = 1.0;
    seatCost = 4800;
    baseCash = 3400;
    baseSponsor = 1250;
    baseMedia = 720;
    baseOps = 480;
    autoCap = 0;
  }

  let capEnabled = autoCap > 0;
  let salaryCap = autoCap;
  if (capPolicy === 'always_on') {
    capEnabled = true;
    salaryCap = autoCap > 0 ? autoCap : Math.max(120, Math.round(5200 * salaryScale));
  } else if (capPolicy === 'always_off') {
    capEnabled = false;
    salaryCap = 0;
  }

  return {
    seasonNum: sn,
    eraId,
    eraName,
    salaryScale,
    seatCost,
    baseCash,
    baseSponsor,
    baseMedia,
    baseOps,
    capPolicy,
    capEnabled,
    salaryCap,
    veteranDiscountRate: 0.6, // 效力满 3 年或自家青训仅按 60% 计入工资帽（Faker 条款）
    unitLabel: '万 RMB',
  };
}

/**
 * 按当前时代真实物价折算选手年薪（万 RMB）
 */
export function estimateEraPlayerSalary(ovr = 78, seasonNum = 15, { age = 21, careerTitles = 0 } = {}) {
  const eco = getEraEconomyProfile(seasonNum, 'auto');
  const o = Number(ovr) || 78;
  let raw = 90;
  if (o >= 95) raw = 2400;
  else if (o >= 92) raw = 1650;
  else if (o >= 89) raw = 1050;
  else if (o >= 85) raw = 620;
  else if (o >= 80) raw = 320;
  else if (o >= 75) raw = 160;
  else raw = 85;
  if (careerTitles > 0) raw *= 1 + Math.min(0.45, careerTitles * 0.14);
  if (age <= 19) raw *= 0.65;
  return Math.max(4, Math.round(raw * eco.salaryScale));
}

export function estimateEraCoachSalary(avgAttr = 78, seasonNum = 15) {
  const eco = getEraEconomyProfile(seasonNum, 'auto');
  const a = Number(avgAttr) || 78;
  let raw = 120;
  if (a >= 90) raw = 720;
  else if (a >= 85) raw = 450;
  else if (a >= 80) raw = 260;
  else raw = 140;
  return Math.max(5, Math.round(raw * eco.salaryScale));
}

/**
 * 2. 多帽自选兼任系统（Role Hats）
 */
export function normalizeActiveHats(world) {
  const mode = world?.meta?.mode || 'player';
  const raw = world?.meta?.activeHats;
  const os = world?.ownerState;
  const isBossMode = mode === 'owner' || mode === 'gm' || Boolean(raw?.owner) || Boolean(raw?.gm);
  const hasDedicatedHiredCoach = Boolean(isBossMode && os && os.coachMode === 'hired' && os.hiredCoach);
  if (raw && typeof raw === 'object') {
    return {
      player: Boolean(raw.player),
      coach: hasDedicatedHiredCoach ? false : Boolean(raw.coach),
      gm: Boolean(raw.gm),
      owner: Boolean(raw.owner),
    };
  }
  return {
    player: mode === 'player',
    coach: hasDedicatedHiredCoach ? false : mode === 'coach',
    gm: mode === 'gm',
    owner: mode === 'owner',
  };
}

export function ensureActiveHats(world) {
  if (!world?.meta) return { player: true, coach: false, gm: false, owner: false };
  if (!world.meta.primaryRole) world.meta.primaryRole = world.meta.mode || 'player';
  world.meta.activeHats = normalizeActiveHats(world);
  return world.meta.activeHats;
}

export function isUserStartingPlayer(world) {
  const hats = normalizeActiveHats(world);
  if (!hats.player) return false;
  if (world?.meta?.mode === 'player' && !hats.coach && !hats.owner && !hats.gm) return true;
  const club = world?.clubs?.[world?.meta?.userClubTag];
  if (!club) return false;
  const userKey = world?.meta?.userPlayerKey || '__user_player__';
  return ROLES.some((r) => club.roster?.[r] === userKey);
}

/**
 * 统一判定本场比赛的实操模式：
 * - 'player_micro'：纯选手，或 教练/老板兼任选手且本人排进当场首发 5 人
 * - 'coach_watch'：纯主教练，或 老板/经理兼任主教练（且未亲自首发上场）
 * - 'vip_box'：纯老板/经理（已雇专职主教练，VIP 包厢观战 + 越权干预 + 可跳过普通弱队场）
 */
export function resolveMatchDayControlMode(world) {
  const hats = normalizeActiveHats(world);
  const mode = world?.meta?.mode || 'player';
  if (mode === 'player' && !hats.coach && !hats.owner && !hats.gm) return 'player_micro';
  if (hats.player && isUserStartingPlayer(world)) return 'player_micro';
  if (hats.coach || mode === 'coach') return 'coach_watch';
  if (hats.owner || hats.gm || mode === 'owner' || mode === 'gm') return 'vip_box';
  return 'player_micro';
}

/**
 * 判断主角是否具备「前职业选手背景」（前职业创业老板 / 前职业转型教练 / 从选手退役转型的老存档）
 */
export function hasExProBackground(world) {
  if (!world?.meta) return false;
  if (world.meta.hasExProBackground === true) return true;
  if (world.ownerState?.capitalBackground === 'ex_pro' || world.ownerState?.isExPro === true) return true;
  if (world.userCoach?.roleOrigin === 'ex_pro_coach') return true;
  if (String(world.userCoach?.originalRole || '').includes('前职业') || String(world.userCoach?.originalRole || '').includes('退役选手')) return true;
  if (world.meta.hasExProBackground === false && world.ownerState) return false;
  const hist = world.userCareer?.careerHistory || [];
  if (hist.some((h) => /职业选手|选手生涯/.test(String(h?.roleTitle || h?.note || '')))) return true;
  return false;
}

/**
 * 兼任能力硬上限评估：只有具备「前职业选手背景」才能给高属性，非职业背景严格限制天花板！
 */
export function getConcurrentHatLimits(world) {
  const isExPro = hasExProBackground(world);
  const mode = world?.meta?.mode || 'player';
  const isBoss = mode === 'owner' || mode === 'gm';
  return {
    isExPro,
    maxPlayerOvr: isExPro ? 92 : (isBoss ? 72 : 74),
    maxPlayerDim: isExPro ? 95 : (isBoss ? 76 : 78),
    defaultPlayerOvr: isExPro ? 86 : (isBoss ? 64 : 68),
    maxCoachAttr: isExPro ? 92 : 75,
    defaultCoachAttr: isExPro ? 80 : 66,
    tip: isExPro
      ? '🏆 已激活「前职业背景」：兼任选手（上限 92 OVR）与兼任主教练（六维上限 92）均解锁职业级高属性！'
      : '⚠️ 非前职业背景：缺乏顶级赛场肌肉记忆与赛训履历，兼任选手上限锁定 72–74 OVR，老板兼任主教练六维上限锁定 75。',
  };
}

/**
 * 将主角注册为兼任选手加入本队大名单（支持教练兼任选手 & 老板/经理兼任选手；受前职业背景上限约束！）
 */
export function registerUserAsPlayerOnRoster(world, {
  ign = '',
  role = 'MID',
  ovr = null,
  potential = null,
  putInStarter = false,
  signatures = [],
  playerTraits = [],
} = {}) {
  if (!world?.meta || !world?.clubs) return { ok: false, reason: 'NO_WORLD' };
  const club = world.clubs[world.meta.userClubTag];
  if (!club) return { ok: false, reason: 'NO_CLUB' };
  const limits = getConcurrentHatLimits(world);
  const r = ROLES.includes(String(role).toUpperCase()) ? String(role).toUpperCase() : 'MID';
  const key = '__user_player__';
  const displayIgn = String(ign || world.meta.userName || '主角').trim();
  const rawOvr = toSafeNum(ovr, limits.defaultPlayerOvr, 1);
  const clampedOvr = Math.max(55, Math.min(limits.maxPlayerOvr, Math.round(rawOvr)));
  const clampedPot = Math.max(clampedOvr, Math.min(limits.isExPro ? 96 : 78, Math.round(toSafeNum(potential, Math.max(clampedOvr + 3, clampedOvr), 1))));

  world.players[key] = {
    key,
    id: displayIgn,
    ign: displayIgn,
    name: world.meta.userName || displayIgn,
    role: r,
    nationality: club.region === 'LCK' ? 'KR' : 'CN',
    age: Number(world.meta.userProfile?.age) || 23,
    ovr: clampedOvr,
    potential: clampedPot,
    clubTag: club.tag,
    retired: false,
    morale: 1,
    condition: 88,
    contractYears: 3,
    yearsAtClub: 2,
    salary: 0, // 老板/教练兼任上场救火不另领选手顶薪
    careerTitles: 0,
    isGeneratedRookie: false,
    isUserConcurrentPlayer: true,
    playerTraits: Array.isArray(playerTraits) ? [...playerTraits] : [],
    signatures: Array.isArray(signatures) && signatures.length ? signatures : ['发条魔灵', '阿狸', '伊泽瑞尔'],
  };
  world.meta.userPlayerKey = key;
  const hats = ensureActiveHats(world);
  hats.player = true;

  // 先将自己从替补席移除，避免重复项
  club.bench = (club.bench || []).filter((k) => k !== key);
  const pickBenchReplacement = (lane) => {
    // 优先选同位置且不违背外援名额的替补；其次选同位置任意替补；避免把别的无关位置硬塞上来
    const sameRoleIndices = [];
    for (let i = 0; i < club.bench.length; i++) {
      const bp = world.players?.[club.bench[i]];
      if (bp && bp.role === lane) sameRoleIndices.push(i);
    }
    for (const idx of sameRoleIndices) {
      const bp = world.players[club.bench[idx]];
      if (!isImportForClub(bp, club.region)) {
        return club.bench.splice(idx, 1)[0];
      }
    }
    for (const idx of sameRoleIndices) {
      const bp = world.players[club.bench[idx]];
      if (canClubSignPlayerByImportRule(world, club, bp, lane)) {
        return club.bench.splice(idx, 1)[0];
      }
    }
    return null;
  };

  if (putInStarter) {
    // 若已在其他位置先清掉
    for (const lane of ROLES) {
      if (club.roster[lane] === key && lane !== r) {
        club.roster[lane] = pickBenchReplacement(lane);
      }
    }
    const displaced = club.roster[r];
    if (displaced && displaced !== key) {
      club.bench.unshift(displaced);
    }
    club.roster[r] = key;
  } else {
    // 退回替补席：无论当前在哪个首发位置（包括本位置 r），都必须撤下并尽量用同位置替补顶回首发！
    for (const lane of ROLES) {
      if (club.roster[lane] === key) {
        club.roster[lane] = pickBenchReplacement(lane);
      }
    }
    club.bench.unshift(key);
  }

  return {
    ok: true,
    playerKey: key,
    ign: displayIgn,
    role: r,
    ovr: clampedOvr,
    maxAllowedOvr: limits.maxPlayerOvr,
    isExPro: limits.isExPro,
    isStarter: club.roster[r] === key,
    vacatedLaneEmpty: !putInStarter && !club.roster[r],
  };
}

/**
 * 切换多帽兼任状态（教练兼任选手 / 老板兼任主教练 / 老板兼任选手）
 */
export function toggleUserHat(world, hat, enabled, opts = {}) {
  if (!world?.meta) return { ok: false, reason: 'NO_WORLD' };
  const hats = ensureActiveHats(world);
  const club = world.clubs?.[world.meta.userClubTag];

  if (hat === 'coach') {
    if (world.meta.primaryRole === 'coach' && !enabled) {
      return { ok: false, reason: 'CANNOT_REMOVE_PRIMARY_HAT', message: '主身份就是主教练，不可卸下主教练帽子' };
    }
    hats.coach = Boolean(enabled);
    let severancePaid = 0;
    if (world.ownerState) {
      if (hats.coach && world.ownerState.coachMode === 'hired' && world.ownerState.hiredCoach) {
        const oldCoach = world.ownerState.hiredCoach;
        const isTempCoach = /^(?:temp_coach_|interim_)/.test(String(oldCoach.key || ''));
        if (!isTempCoach && !opts.waiveSeverance) {
          const softPenalty = (world.ownerState.weaknesses || []).includes('soft_hearted') ? 0.75 : 0.5;
          severancePaid = Math.round((oldCoach.salary || 100) * softPenalty);
          world.ownerState.cash -= severancePaid;
        }
        if (oldCoach.key && !isTempCoach) {
          world.meta.detachedCoachKeys = Array.from(new Set([...(world.meta.detachedCoachKeys || []), String(oldCoach.key).toLowerCase()]));
        }
        world.ownerState.hiredCoach = null;
      }
      world.ownerState.coachMode = hats.coach ? 'concurrent' : 'hired';
      if (hats.coach && club) {
        club.coachKey = '';
        club.coachName = world.meta.userName || '兼任主教练';
        world.ownerState.hiredCoach = null;
      } else if (!hats.coach && !world.ownerState.hiredCoach && club) {
        // 卸任兼任主帅时如未另请名帅，自动临时委任一名队内过渡主帅
        const tempSalary = estimateEraCoachSalary(74, world.meta.currentSeasonNum);
        world.ownerState.hiredCoach = {
          key: `temp_coach_${club.tag}`,
          name: `${club.tag} 代理主教练`,
          attributes: { draft: 74, macro: 74, adapt: 73, morale: 74, scouting: 72, composure: 74 },
          salary: tempSalary,
          contractYears: 1,
          trust: 75,
        };
        club.coachKey = '';
        club.coachName = world.ownerState.hiredCoach.name;
      }
      syncBossJobTitle(world);
    }
    if (hats.coach && world.userCoach) {
      const limits = getConcurrentHatLimits(world);
      world.userCoach.jobStatus = 'employed';
      world.userCoach.clubTag = world.meta.userClubTag;
      world.userCoach.isInterim = false;
      world.userCoach.jobTitle = hats.owner ? '老板兼主教练' : hats.gm ? '经理兼主教练' : '主教练';
      const hasCustomCoach = Boolean(world.userCoach._customizedByUser || world.meta.primaryRole === 'coach');
      const curA = hasCustomCoach ? (world.userCoach.attributes || {}) : {};
      const clampC = (v) => Math.max(55, Math.min(limits.maxCoachAttr, Math.round(toSafeNum(v, limits.defaultCoachAttr, 1))));
      world.userCoach.attributes = {
        draft: clampC(opts.coachAttributes?.draft ?? curA.draft),
        macro: clampC(opts.coachAttributes?.macro ?? curA.macro),
        adapt: clampC(opts.coachAttributes?.adapt ?? curA.adapt),
        morale: clampC(opts.coachAttributes?.morale ?? curA.morale),
        scouting: clampC(opts.coachAttributes?.scouting ?? curA.scouting),
        composure: clampC(opts.coachAttributes?.composure ?? curA.composure),
      };
      if (opts.coachAttributes) world.userCoach._customizedByUser = true;
      if (Array.isArray(opts.coachAdvantages)) world.userCoach.advantages = [...opts.coachAdvantages];
      if (Array.isArray(opts.coachWeaknesses)) world.userCoach.weaknesses = [...opts.coachWeaknesses];
    }
    return { ok: true, hat: 'coach', enabled: hats.coach, severance: severancePaid, controlMode: resolveMatchDayControlMode(world) };
  }

  if (hat === 'player') {
    if (world.meta.primaryRole === 'player' && !enabled) {
      return { ok: false, reason: 'CANNOT_REMOVE_PRIMARY_HAT', message: '主身份是选手，请走「退役转型」流程' };
    }
    if (enabled) {
      const reg = registerUserAsPlayerOnRoster(world, {
        ign: opts.ign || world.meta.userName,
        role: opts.role || world.meta.userProfile?.concurrentPlayerRole || 'MID',
        ovr: opts.ovr ?? world.meta.userProfile?.concurrentPlayerOvr ?? null,
        potential: opts.potential ?? null,
        putInStarter: Boolean(opts.putInStarter),
      });
      syncBossJobTitle(world);
      return { ...reg, hat: 'player', enabled: true, controlMode: resolveMatchDayControlMode(world) };
    }
    // 取消兼任选手：移出大名单（仅提拔符合外援硬红线的替补，绝不强塞超限外援！）
    hats.player = false;
    const key = world.meta.userPlayerKey || '__user_player__';
    if (club) {
      club.bench = (club.bench || []).filter((k) => k !== key);
      for (const lane of ROLES) {
        if (club.roster[lane] === key) {
          club.roster[lane] = null;
          const replacement =
            club.bench.find((bk) => world.players[bk]?.role === lane && canClubSignPlayerByImportRule(world, club, world.players[bk], lane)) ||
            club.bench.find((bk) => world.players[bk] && canClubSignPlayerByImportRule(world, club, world.players[bk], lane));
          if (replacement) {
            club.bench = club.bench.filter((bk) => bk !== replacement);
            club.roster[lane] = replacement;
          }
        }
      }
    }
    delete world.players[key];
    syncBossJobTitle(world);
    return { ok: true, hat: 'player', enabled: false, controlMode: resolveMatchDayControlMode(world) };
  }

  return { ok: false, reason: 'UNSUPPORTED_HAT' };
}

/**
 * 3. 初始化老板/经理经营状态（自动按时代物价校准全部合同与资金）
 */
export function initOwnerWorldState(world, {
  identityType = 'owner', // 'owner' | 'gm'
  capitalBackground = 'industrial',
  isExPro = null,
  capPolicy = 'auto',
  ownerAttributes = null,
  ownerAdvantages = [],
  ownerWeaknesses = [],
  concurrentCoach = false,
  concurrentCoachAttributes = null,
  concurrentCoachAdvantages = [],
  concurrentCoachWeaknesses = [],
  concurrentPlayer = false,
  concurrentPlayerRole = 'MID',
  concurrentPlayerOvr = null,
  concurrentPlayerTraits = [],
  concurrentPlayerChamps = [],
  customClubInfo = null,
  seatCostFinanced = 0,
  preservePersonalWealth = false,
  db = null,
} = {}) {
  if (!world?.meta) return null;
  const sn = world.meta.currentSeasonNum || 15;
  const eco = getEraEconomyProfile(sn, capPolicy);
  const normBg = capitalBackground === 'grassroots' ? 'ex_pro' : capitalBackground;
  const bg = OWNER_CAPITAL_BACKGROUNDS[normBg] || OWNER_CAPITAL_BACKGROUNDS.industrial;
  const exProFlag = isExPro !== null ? Boolean(isExPro) : Boolean(bg.isExPro);
  const club = world.clubs?.[world.meta.userClubTag];
  const isOwner = identityType !== 'gm';

  // 按当前时代真实物价重新校准俱乐部现役选手合同与效力年限
  if (club) {
    const memberKeys = [...Object.values(club.roster || {}), ...(club.bench || [])].filter(Boolean);
    for (const pk of memberKeys) {
      const p = world.players[pk];
      if (!p || p.isUserConcurrentPlayer) continue;
      p.salary = estimateEraPlayerSalary(p.ovr, sn, { age: p.age, careerTitles: p.careerTitles });
      if (!p.contractYears || p.contractYears < 1) p.contractYears = 1 + (pk.length % 3);
      if (p.yearsAtClub == null) p.yearsAtClub = p.age >= 24 ? 3 : 1;
    }
  }

function sanitizeCoachSixDims(raw = null, fallback = 75) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const pick = (k, def = fallback) => {
    const n = Number(src[k]);
    return Number.isFinite(n) && n > 0 ? Math.max(40, Math.min(100, n)) : def;
  };
  return {
    draft: pick('draft', 76),
    macro: pick('macro', 76),
    adapt: pick('adapt', 75),
    morale: pick('morale', 75),
    scouting: pick('scouting', 74),
    composure: pick('composure', 75),
  };
}

function calcCoachSixAvg(raw = null) {
  const d = sanitizeCoachSixDims(raw);
  return (d.draft + d.macro + d.adapt + d.morale + d.scouting + d.composure) / 6;
}

  // 解析现有在任主教练（若非兼任主帅）
  let hiredCoach = null;
  if (!concurrentCoach && club) {
    const tc = resolveTeamCoach(db, club.tag, world.meta.currentSeason, club.region);
    const attrs = sanitizeCoachSixDims(tc?.coachStats || tc?.attributes);
    const avgAttr = calcCoachSixAvg(attrs);
    hiredCoach = {
      key: String(tc?.id || tc?.key || `coach_${club.tag}`).toLowerCase(),
      name: (tc && !tc.isFallback ? (tc.id || tc.name) : null) || club.coachName || `${club.tag} 主教练`,
      attributes: attrs,
      salary: estimateEraCoachSalary(avgAttr, sn),
      contractYears: 2,
      trust: 78,
    };
    club.coachName = hiredCoach.name;
  } else if (concurrentCoach && club) {
    club.coachName = world.meta.userName || '兼任主教练';
  }

  const startCash = isOwner
    ? Math.max(60, Math.round(eco.baseCash * bg.cashMultiplier) - Math.round(seatCostFinanced * 0.35))
    : Math.max(60, Math.round(eco.baseCash * 1.05));

  const loans = [];
  if (seatCostFinanced > 0) {
    const loanPrincipal = Math.round(seatCostFinanced * 0.65);
    loans.push({
      id: `seat_loan_${world.meta.currentYear}`,
      label: `${world.meta.currentYear} 联盟席位分期贷`,
      principal: loanPrincipal,
      remaining: loanPrincipal,
      interestRate: 0.1,
      seasonsLeft: 4,
    });
  }

  const baseAttrs = {
    commerce: 75 + (bg.attrBonuses?.commerce || 0),
    negotiation: 75 + (bg.attrBonuses?.negotiation || 0),
    scouting: 75 + (bg.attrBonuses?.scouting || 0),
    prestige: 75 + (bg.attrBonuses?.prestige || 0),
    pr: 75 + (bg.attrBonuses?.pr || 0),
    capital: 75 + (bg.attrBonuses?.capital || 0),
  };
  const attrs = {
    ...baseAttrs,
    ...(ownerAttributes && typeof ownerAttributes === 'object' ? ownerAttributes : {}),
  };

  const facilityTier = bg.id === 'ex_pro' ? 'basement' : bg.id === 'conglomerate' ? 'luxury' : 'standard';
  const academyTier = 'standard';
  const arenaTier = sn >= 8 && (bg.id === 'tycoon' || bg.id === 'conglomerate') ? 'shared' : 'none';

  // 更衣室威望真实影响雇佣主教练初始信任度；资本手腕真实影响 GM 董事会初始信任度
  if (hiredCoach) {
    hiredCoach.trust = Math.max(55, Math.min(96, Math.round(76 + ((attrs.prestige || 75) - 75) * 0.4)));
  }

  const ownerState = {
    identityType: isOwner ? 'owner' : 'gm',
    jobTitle: isOwner ? (concurrentCoach ? '俱乐部老板兼主教练' : '俱乐部老板（Owner）') : (concurrentCoach ? '总经理兼主教练' : '俱乐部总经理（GM）'),
    capitalBackground: bg.id,
    isExPro: exProFlag,
    capPolicy,
    attributes: attrs,
    advantages: Array.isArray(ownerAdvantages) ? [...ownerAdvantages] : [],
    weaknesses: Array.isArray(ownerWeaknesses) ? [...ownerWeaknesses] : [],
    cash: startCash, // 万 RMB
    equityPct: isOwner ? 100 : 0, // 所有老板背景初始股权一律 100%，仅在后续融资时稀释
    boardTrust: isOwner ? 85 : Math.max(55, Math.min(95, Math.round(75 + ((attrs.capital || 75) - 75) * 0.4))),
    fanApproval: 72, // 0~100，跌破 35 极易触发开卡车/冲官博
    reputation: exProFlag ? 80 : 74,
    gmJobStatus: 'employed', // 'employed' | 'fired_free_agent'
    bankruptcyWarnings: 0,
    coachMode: concurrentCoach ? 'concurrent' : 'hired',
    hiredCoach,
    facilityTier,
    academyTier,
    arenaTier,
    sponsors: [],
    sponsorOffers: [],
    academyRoster: [], // 最多 5 人二队/青训营
    scoutedProspects: [],
    scoutedSeenKeys: [],
    academyScoutsUsed: 0,
    foundedYear: world.meta.currentYear,
    loans,
    activeCrises: [],
    vipOverridesThisSplit: 0,
    ledgerHistory: [],
    pendingBusinessNegotiation: null,
    customClubMeta: customClubInfo || null,
  };

  world.meta.mode = isOwner ? 'owner' : 'gm';
  world.meta.primaryRole = isOwner ? 'owner' : 'gm';
  world.meta.hasExProBackground = exProFlag;
  world.meta.activeHats = {
    player: Boolean(concurrentPlayer),
    coach: Boolean(concurrentCoach),
    gm: !isOwner,
    owner: isOwner,
  };
  world.ownerState = ownerState;

  if (world.userCoach) {
    world.userCoach.clubTag = world.meta.userClubTag;
    world.userCoach.jobStatus = 'employed';
    world.userCoach.isInterim = false;
    if (concurrentCoach) {
      const limits = getConcurrentHatLimits(world);
      const clampC = (v) => Math.max(55, Math.min(limits.maxCoachAttr, Math.round(Number(v) || limits.defaultCoachAttr)));
      world.userCoach.jobTitle = ownerState.jobTitle;
      world.userCoach.attributes = {
        draft: clampC(concurrentCoachAttributes?.draft),
        macro: clampC(concurrentCoachAttributes?.macro),
        adapt: clampC(concurrentCoachAttributes?.adapt),
        morale: clampC(concurrentCoachAttributes?.morale),
        scouting: clampC(concurrentCoachAttributes?.scouting),
        composure: clampC(concurrentCoachAttributes?.composure),
      };
      if (Array.isArray(concurrentCoachAdvantages) && concurrentCoachAdvantages.length) {
        world.userCoach.advantages = [...concurrentCoachAdvantages];
      }
      if (Array.isArray(concurrentCoachWeaknesses) && concurrentCoachWeaknesses.length) {
        world.userCoach.weaknesses = [...concurrentCoachWeaknesses];
      }
    }
  }
  if (world.userCareer) {
    world.userCareer.jobTitle = ownerState.jobTitle;
    if (isOwner && !preservePersonalWealth) {
      const wealthRatioMap = { ex_pro: 0.3, industrial: 0.55, tycoon: 1.25, conglomerate: 2.5 };
      const ratio = wealthRatioMap[bg.id] ?? 0.55;
      const realisticPersonalWealth = Math.max(80, Math.round(startCash * ratio));
      if (seatCostFinanced <= 0) {
        world.userCareer.personalWealth = realisticPersonalWealth;
      } else {
        world.userCareer.personalWealth = Math.max(Number(world.userCareer.personalWealth) || 0, Math.round(eco.baseOps * 0.4));
      }
    }
  }

  // 初始化教练与老板的潜力上限与成长系统
  ensureOwnerGrowthState(world);
  if (world.userCoach) ensureCoachGrowthState(world);

  // 生成本赛季其他俱乐部品牌赞助占用表，并随机生成首批不冲突的真实品牌赞助邀约
  world.leagueSponsorBindings = buildLeagueSponsorBindings(world);
  ownerState.sponsorOffers = generateSponsorOffers(world);

  // 若勾选兼任选手，立刻按前职业背景上限校验并注册进大名单
  if (concurrentPlayer) {
    registerUserAsPlayerOnRoster(world, {
      ign: world.meta.userName,
      role: concurrentPlayerRole,
      ovr: concurrentPlayerOvr,
      playerTraits: concurrentPlayerTraits,
      signatures: Array.isArray(concurrentPlayerChamps) && concurrentPlayerChamps.length ? concurrentPlayerChamps : [],
      putInStarter: false,
    });
  }

  return ownerState;
}

/**
 * 检查俱乐部首发五人是否齐整，返回空缺分路列表（如 ['TOP', 'JUG']）
 */
export function getClubRosterMissingRoles(world, clubTag = null) {
  const tag = clubTag || world?.meta?.userClubTag;
  const club = world?.clubs?.[tag];
  if (!club) return [...ROLES];
  return ROLES.filter((lane) => {
    const pk = club.roster?.[lane];
    return !pk || !world.players?.[pk];
  });
}

/**
 * 应急兜底：仅当玩家主动点击「一键签便宜自由人应急凑队」时，才用低薪自由人/青训试训生补齐空缺首发位
 */
export function fillCustomClubEmergencyRoster(world) {
  const club = world?.clubs?.[world?.meta?.userClubTag];
  if (!world || !club) return { ok: false, reason: 'NO_CLUB' };
  const missing = getClubRosterMissingRoles(world, club.tag);
  if (!missing.length) return { ok: true, filled: [], message: '首发五人已满员，无需应急补人' };

  const filled = [];
  for (const lane of missing) {
    // 优先把队内符合外援规则的同分路替补提上首发
    const benchIdx = (club.bench || []).findIndex((pk) => {
      const bp = world.players?.[pk];
      return bp?.role === lane && canClubSignPlayerByImportRule(world, club, bp, lane);
    });
    if (benchIdx >= 0) {
      const pk = club.bench.splice(benchIdx, 1)[0];
      club.roster[lane] = pk;
      filled.push({ lane, ign: world.players[pk].id || world.players[pk].ign, source: 'bench', ovr: world.players[pk].ovr });
      continue;
    }
    // 其次从自由市场挑选该分路符合外援规则的低薪实用自由人（优先本土！）
    const faCandidates = (world.freeAgents || [])
      .map((pk, idx) => ({ pk, idx, p: world.players?.[pk] }))
      .filter((x) => x.p && !x.p.clubTag && !x.p.retired && x.p.role === lane && canClubSignPlayerByImportRule(world, club, x.p, lane))
      .sort((a, b) => (isImportForClub(a.p, club.region) ? 1 : 0) - (isImportForClub(b.p, club.region) ? 1 : 0) || (a.p.ovr || 74) - (b.p.ovr || 74));
    if (faCandidates.length) {
      const pick = faCandidates[0];
      world.freeAgents = world.freeAgents.filter((k) => k !== pick.pk);
      pick.p.clubTag = club.tag;
      pick.p.salary = estimateEraPlayerSalary(pick.p.ovr, world.meta.currentSeasonNum);
      pick.p.contractYears = 1;
      pick.p.yearsAtClub = 0;
      club.roster[lane] = pick.pk;
      filled.push({ lane, ign: pick.p.id || pick.p.ign, source: 'free_agent', ovr: pick.p.ovr });
    } else {
      const homeNat = club.region === 'LCK' ? 'KR' : 'CN';
      const genKey = `emergency_${club.tag.toLowerCase()}_${lane.toLowerCase()}_${world.meta.currentYear}`;
      world.players[genKey] = {
        key: genKey,
        id: `${club.tag}_${lane}`,
        ign: `${club.tag}_${lane}`,
        name: `${club.tag} 试训${ROLE_CN[lane] || lane}`,
        role: lane,
        nationality: homeNat,
        age: 19,
        ovr: 72,
        potential: 80,
        clubTag: club.tag,
        morale: 0,
        condition: 86,
        contractYears: 1,
        yearsAtClub: 0,
        salary: estimateEraPlayerSalary(72, world.meta.currentSeasonNum),
        careerTitles: 0,
        isGeneratedRookie: true,
        isHomegrown: true,
        signatures: [],
      };
      club.roster[lane] = genKey;
      filled.push({ lane, ign: world.players[genKey].id, source: 'trial', ovr: 72 });
    }
  }

  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'EMERGENCY_ROSTER_FILL',
    title: `${club.tag} 紧急签下 ${filled.length} 名应急球员凑齐大名单`,
    detail: `补齐位置：${filled.map((f) => `${ROLE_CN[f.lane] || f.lane} ${f.ign}(OVR ${f.ovr})`).join('、')}。`,
  });
  return { ok: true, filled };
}

/**
 * 老板私账免息注资进俱乐部公账（不稀释股权）
 */
export function injectPersonalCashToClub(world, amount = null) {
  const os = world?.ownerState;
  const career = world?.userCareer;
  if (!os || os.identityType !== 'owner' || !career) {
    return { ok: false, reason: 'OWNER_ONLY', message: '只有俱乐部真老板才能用私账免息注资' };
  }
  const personal = Math.max(0, Math.round(Number(career.personalWealth) || 0));
  if (personal <= 0) {
    return { ok: false, reason: 'NO_PERSONAL_CASH', message: '老板个人私账暂无可用余额' };
  }
  const eco = getEraEconomyProfile(world.meta.currentSeasonNum, os.capPolicy);
  const want = Math.round(toSafeNum(amount, Math.max(50, Math.round(eco.baseOps * 1.0)), 1));
  const transfer = Math.max(1, Math.min(personal, want));
  career.personalWealth = personal - transfer;
  os.cash = Math.round((Number(os.cash) || 0) + transfer);
  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'OWNER_CASH_INJECTION',
    title: `${world.meta.userName} 私人掏腰包向 ${world.meta.userClubTag} 免息注资 +${transfer} 万`,
    detail: `俱乐部公账升至 ${os.cash} 万，老板私账余 ${career.personalWealth} 万，股权 100% 不稀释！`,
  });
  return { ok: true, amount: transfer, clubCash: os.cash, personalWealth: career.personalWealth };
}

/**
 * 从俱乐部公账提取股东分红至老板私账（需俱乐部账面保留安全运维金）
 */
export function withdrawOwnerDividend(world, amount = null) {
  const os = world?.ownerState;
  const career = world?.userCareer;
  if (!os || os.identityType !== 'owner' || !career) {
    return { ok: false, reason: 'OWNER_ONLY', message: '只有俱乐部老板才能提取股东分红' };
  }
  const eco = getEraEconomyProfile(world.meta.currentSeasonNum, os.capPolicy);
  const minReserve = Math.round(eco.baseOps * 0.8);
  const available = Math.max(0, Math.round((Number(os.cash) || 0) - minReserve));
  if (available < 10) {
    return { ok: false, reason: 'LOW_CLUB_CASH', message: `俱乐部公账需保留至少 ${minReserve} 万安全运营金，当前暂不满足分红条件` };
  }
  const maxDraw = Math.max(10, Math.round(available * 0.5));
  const want = Math.round(toSafeNum(amount, Math.min(maxDraw, Math.max(50, Math.round(eco.baseOps * 0.8))), 1));
  const transfer = Math.max(1, Math.min(available, want));
  os.cash = Math.round((Number(os.cash) || 0) - transfer);
  career.personalWealth = Math.round((Number(career.personalWealth) || 0) + transfer);
  return { ok: true, amount: transfer, clubCash: os.cash, personalWealth: career.personalWealth };
}

/**
 * 4. 30 秒自建全新俱乐部（支持 买断垫底席位顶替 OR 联盟特批扩军 +1 队；不继承原队时默认空阵由老板亲自组队！）
 */
export function createCustomClubInWorld(world, {
  name = '新星电竞俱乐部',
  tag = 'NOVA',
  region = 'LPL',
  city = '上海',
  primaryColor = '#f59e0b',
  secondaryColor = '#38bdf8',
  crestId = 'dragon',
  customLogoUrl = '',
  entryMode = 'replace', // 'replace' | 'expand'
  replaceTag = '',
  inheritRoster = false,
  autoFillRoster = false,
  db = null,
} = {}) {
  if (!world?.clubs) return { ok: false, reason: 'NO_WORLD' };
  const cleanTag = String(tag || 'NOVA').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 5) || 'NOVA';
  const reg = String(region || world.meta.userRegion || 'LPL').toUpperCase();
  const eco = getEraEconomyProfile(world.meta.currentSeasonNum, world.ownerState?.capPolicy || 'auto');
  const regClubs = Object.values(world.clubs)
    .filter((c) => c.region === reg)
    .sort((a, b) => getClubAverageOvr(world, a.tag) - getClubAverageOvr(world, b.tag));

  let targetReplace = null;
  if (entryMode === 'replace') {
    targetReplace = (replaceTag && world.clubs[String(replaceTag).toUpperCase()]) || regClubs[0] || null;
  }
  if (world.clubs[cleanTag] && (entryMode === 'expand' || cleanTag !== targetReplace?.tag)) {
    return { ok: false, reason: 'TAG_EXISTS', message: `简称 ${cleanTag} 已被现役战队占用，请换一个 2–4 位英文简称` };
  }

  let inheritedRoster = null;
  let inheritedBench = [];

  if (entryMode === 'replace' && targetReplace) {
    {
      const oldTag = targetReplace.tag;
      if (inheritRoster) {
        inheritedRoster = { ...targetReplace.roster };
        inheritedBench = [...(targetReplace.bench || [])];
        for (const pk of [...Object.values(inheritedRoster), ...inheritedBench]) {
          if (world.players[pk]) world.players[pk].clubTag = cleanTag;
        }
      } else {
        // 释放原队选手进入自由市场
        for (const pk of [...Object.values(targetReplace.roster || {}), ...(targetReplace.bench || [])]) {
          if (world.players[pk]) {
            world.players[pk].clubTag = null;
            if (!world.freeAgents.includes(pk)) world.freeAgents.push(pk);
          }
        }
      }
      delete world.clubs[oldTag];
      // 更新未打赛程中的队标引用
      for (const m of world.schedule || []) {
        if (!m.played) {
          if (m.blueTag === oldTag) m.blueTag = cleanTag;
          if (m.redTag === oldTag) m.redTag = cleanTag;
        }
      }
    }
  }

  // 构建首发名单：默认自建俱乐部为空阵（TOP/JUG/MID/ADC/SUP 全空），交由老板亲自去自由市场/别队挖人/青训建队！
  const roster = inheritedRoster || { TOP: null, JUG: null, MID: null, ADC: null, SUP: null };
  const bench = inheritedBench || [];
  if (!inheritedRoster && autoFillRoster) {
    const tempClub = { tag: cleanTag, region: reg, roster };
    for (const lane of ROLES) {
      // 本土优先 + 严格遵守外援硬红线（LCK 0 外援 / LPL <= 2 外援）
      const candIdxList = world.freeAgents
        .map((pk, idx) => ({ pk, idx, p: world.players[pk] }))
        .filter((x) => x.p && x.p.role === lane && !x.p.clubTag && !x.p.retired && canClubSignPlayerByImportRule(world, tempClub, x.p, lane))
        .sort((a, b) => Number(isImportForClub(a.p, reg)) - Number(isImportForClub(b.p, reg)) || (b.p.ovr || 75) - (a.p.ovr || 75));
      const faIdx = candIdxList.length ? candIdxList[0].idx : -1;
      if (faIdx >= 0) {
        const pk = world.freeAgents.splice(faIdx, 1)[0];
        world.players[pk].clubTag = cleanTag;
        world.players[pk].salary = estimateEraPlayerSalary(world.players[pk].ovr, world.meta.currentSeasonNum);
        world.players[pk].contractYears = 2;
        world.players[pk].yearsAtClub = 1;
        roster[lane] = pk;
      } else {
        const genKey = `custom_${cleanTag.toLowerCase()}_${lane.toLowerCase()}_${world.meta.currentYear}`;
        world.players[genKey] = {
          key: genKey,
          id: `${cleanTag}_${lane}`,
          ign: `${cleanTag}_${lane}`,
          name: `${cleanTag} 青训${ROLE_CN[lane] || lane}`,
          role: lane,
          nationality: reg === 'LCK' ? 'KR' : 'CN',
          age: 19,
          ovr: 74,
          potential: 84,
          clubTag: cleanTag,
          morale: 0,
          condition: 86,
          contractYears: 2,
          yearsAtClub: 1,
          salary: estimateEraPlayerSalary(74, world.meta.currentSeasonNum),
          careerTitles: 0,
          isGeneratedRookie: true,
          isHomegrown: true,
          signatures: [],
        };
        roster[lane] = genKey;
      }
    }
  }

  const crestObj = CUSTOM_CLUB_CRESTS.find((c) => c.id === crestId) || CUSTOM_CLUB_CRESTS[0];
  const customDisplayName = String(name || `${cleanTag} Gaming`).trim();
  const customClub = {
    tag: cleanTag,
    name: customDisplayName,
    fullName: customDisplayName,
    region: reg,
    city: String(city || '上海').trim(),
    tier: '新锐自建俱乐部',
    isCustom: true,
    entryMode,
    replacedTag: targetReplace?.tag || null,
    coachName: world.meta.userName || `${cleanTag} 主教练`,
    manager: { key: '__user_owner__', name: world.meta.userName || '俱乐部老板', style: 'balanced' },
    roster,
    bench,
    wins: 0,
    losses: 0,
    gameWins: 0,
    gameLosses: 0,
    streak: 0,
    titles: [],
    finance: {
      budget: Math.round((eco.baseCash || 600) * 1.4),
      cash: Math.round((eco.baseCash || 600) * 0.7),
      payroll: 0,
      sponsorTier: 'B',
    },
    theme: {
      code: cleanTag,
      name: `${name} · 专属配色`,
      region: reg,
      primary: primaryColor || '#f59e0b',
      secondary: secondaryColor || '#38bdf8',
      bgTop: '#0d1729',
      bgBot: '#050a14',
      crest: crestObj.id,
      crestGlyph: crestObj.glyph,
      icon: customLogoUrl || '',
      isCustom: true,
    },
  };

  world.clubs[cleanTag] = customClub;
  world.customClubs = Array.isArray(world.customClubs) ? world.customClubs : [];
  world.customClubs = world.customClubs.filter((c) => c.tag !== cleanTag);
  world.customClubs.push({
    tag: cleanTag,
    name: customClub.name,
    region: reg,
    city: customClub.city,
    entryMode,
    replacedTag: targetReplace?.tag || null,
    theme: customClub.theme,
    foundedYear: world.meta.currentYear,
  });

  world.meta.userClubTag = cleanTag;
  world.meta.userRegion = reg;
  if (world.userCoach) world.userCoach.clubTag = cleanTag;
  if (world.userCareer?.careerHistory?.length === 1 && world.userCareer.careerHistory[0].year === world.meta.currentYear) {
    world.userCareer.careerHistory[0].clubTag = cleanTag;
    world.userCareer.careerHistory[0].note = `正式创立全新俱乐部 ${customClub.name}（${cleanTag}）开启豪门老板征程`;
  }

  // 若是扩军模式，先清除旧默认主队的 isUserMatch 标记，再为本赛段追加新队专属对阵（不破坏已打比赛）
  if (entryMode === 'expand') {
    for (const m of world.schedule || []) {
      if (!m.played) m.isUserMatch = false;
    }
    const opponents = Object.values(world.clubs)
      .filter((c) => c.region === reg && c.tag !== cleanTag)
      .slice(0, 7);
    const baseMonth = world.meta.splitIndex === 1 ? 6 : 1;
    opponents.forEach((opp, idx) => {
      const week = idx + 1;
      const day = Math.min(28, 6 + week * 3);
      const month = Math.min(11, baseMonth + Math.floor(idx / 2));
      const isBlue = idx % 2 === 0;
      world.schedule.push({
        id: `${world.meta.currentSeason}_EXP_W${week}_${cleanTag}_${opp.tag}`,
        stage: 'regular',
        week,
        dateStr: `${world.meta.currentYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        region: reg,
        blueTag: isBlue ? cleanTag : opp.tag,
        redTag: isBlue ? opp.tag : cleanTag,
        bo: world.meta.currentSeasonNum >= 15 ? 'BO5' : 'BO3',
        eventName: `${world.meta.currentYear} ${reg} ${world.meta.splitIndex === 1 ? '夏季赛' : '春季赛'}`,
        roundName: `第 ${week} 周常规赛`,
        played: false,
        winnerTag: null,
        scoreText: '',
        isUserMatch: true,
      });
    });
    world.schedule.sort((a, b) => a.week - b.week || (a.isUserMatch ? 1 : 0) - (b.isUserMatch ? 1 : 0));
  } else {
    for (const m of world.schedule || []) {
      if (!m.played) m.isUserMatch = m.blueTag === cleanTag || m.redTag === cleanTag;
    }
  }

  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'CUSTOM_CLUB_FOUNDED',
    title: `${world.meta.currentYear} 新军「${customClub.name}（${cleanTag}）」正式落户 ${reg}`,
    detail: entryMode === 'replace' && targetReplace
      ? `${world.meta.userName} 斥资收购原 ${targetReplace.tag} 联赛席位并更名重塑为 ${customClub.name}（主场：${customClub.city}），正式开启豪门征程！`
      : `${world.meta.userName} 获联盟特批扩军名额，全新创立 ${customClub.name}（${cleanTag}，主场：${customClub.city}）杀入 ${reg}！`,
  });

  return {
    ok: true,
    club: customClub,
    seatCost: eco.seatCost,
    replacedTag: targetReplace?.tag || null,
  };
}

/**
 * 5. 计算球队工资总额、工资帽占用（含队魂功勋 60% 减免条款）与阶梯奢侈税
 */
export function computeClubPayrollAndCap(world) {
  const club = world?.clubs?.[world?.meta?.userClubTag];
  const os = world?.ownerState;
  const eco = getEraEconomyProfile(world?.meta?.currentSeasonNum || 15, os?.capPolicy || 'auto');
  if (!club) {
    return {
      eco,
      playerPayroll: 0,
      capHitPayroll: 0,
      coachPayroll: 0,
      academyPayroll: 0,
      totalPayroll: 0,
      overCap: 0,
      luxuryTax: 0,
      veteranSavings: 0,
      items: [],
    };
  }

  const keys = [...Object.values(club.roster || {}), ...(club.bench || [])].filter(Boolean);
  const seen = new Set();
  const items = [];
  let playerPayroll = 0;
  let capHitPayroll = 0;
  let veteranSavings = 0;

  for (const pk of keys) {
    if (seen.has(pk)) continue;
    seen.add(pk);
    const p = world.players[pk];
    if (!p) continue;
    const hasExplicitSal = p.salary !== null && p.salary !== undefined && p.salary !== '' && Number.isFinite(Number(p.salary)) && Number(p.salary) >= 0;
    const sal = p.isUserConcurrentPlayer ? 0 : (hasExplicitSal ? Number(p.salary) : estimateEraPlayerSalary(p.ovr, eco.seasonNum));
    const isVeteranDiscount = Boolean(p.isHomegrown || (p.yearsAtClub || 0) >= 3);
    const capHit = isVeteranDiscount ? Math.round(sal * eco.veteranDiscountRate) : sal;
    playerPayroll += sal;
    capHitPayroll += capHit;
    veteranSavings += sal - capHit;
    items.push({
      key: pk,
      ign: p.id || p.ign || pk,
      role: p.role,
      ovr: p.ovr,
      salary: sal,
      capHit,
      contractYears: p.contractYears || 1,
      yearsAtClub: p.yearsAtClub || 1,
      isVeteranDiscount,
      isStarter: Object.values(club.roster || {}).includes(pk),
    });
  }

  const coachPayroll = os?.coachMode === 'concurrent' ? 0 : (Number(os?.hiredCoach?.salary) || 0);
  const academyPayroll = (os?.academyRoster || []).reduce((sum, ap) => sum + (Number(ap.salary) || 0), 0);
  const totalPayroll = playerPayroll + coachPayroll + academyPayroll;

  let overCap = 0;
  let luxuryTax = 0;
  if (eco.capEnabled && eco.salaryCap > 0 && capHitPayroll > eco.salaryCap) {
    overCap = capHitPayroll - eco.salaryCap;
    const tier1 = Math.min(overCap, Math.round(eco.salaryCap * 0.25));
    const tier2 = Math.min(Math.max(0, overCap - tier1), Math.round(eco.salaryCap * 0.35));
    const tier3 = Math.max(0, overCap - tier1 - tier2);
    luxuryTax = Math.round(tier1 * 0.5 + tier2 * 1.0 + tier3 * 2.0);
  }

  return {
    eco,
    playerPayroll,
    capHitPayroll,
    coachPayroll,
    academyPayroll,
    totalPayroll,
    overCap,
    luxuryTax,
    veteranSavings,
    items,
  };
}

/**
 * 6. 预测本赛季五收五支现金流温度计
 */
export function previewSeasonCashflow(world) {
  const os = world?.ownerState;
  const payroll = computeClubPayrollAndCap(world);
  const eco = payroll.eco;
  if (!os) return null;

  const fac = FACILITY_TIERS[os.facilityTier] || FACILITY_TIERS.standard;
  const aca = ACADEMY_TIERS[os.academyTier] || ACADEMY_TIERS.standard;
  const arena = ARENA_TIERS[os.arenaTier] || ARENA_TIERS.none;
  const club = world.clubs?.[world.meta.userClubTag];
  const standings = getRegionStandings(world, world.meta.userRegion);
  const rank = Math.max(1, standings.findIndex((s) => s.tag === world.meta.userClubTag) + 1);
  const avgOvr = getClubAverageOvr(world, world.meta.userClubTag);

  const hasTrafficKing = (os.advantages || []).includes('traffic_king');
  const commerceMod = 1 + ((os.attributes?.commerce || 75) - 75) * 0.008 + (hasTrafficKing ? 0.18 : 0);
  const fanMod = 0.72 + (Math.max(10, Math.min(100, os.fanApproval || 70)) / 100) * 0.56;

  // 五大收入（预计）
  const sponsorBaseIncome = (os.sponsors || []).reduce((s, sp) => s + (Number(sp.baseFee) || 0), 0);
  const mediaAndArenaIncome = Math.round(eco.baseMedia * arena.revenueFactor * commerceMod * fanMod * (rank <= 4 ? 1.25 : rank <= 8 ? 1.0 : 0.78));
  const estPrizeIncome = Math.round(
    (rank === 1 ? eco.baseSponsor * 0.95 : rank <= 2 ? eco.baseSponsor * 0.55 : rank <= 4 ? eco.baseSponsor * 0.28 : eco.baseSponsor * 0.08)
  );
  const transferIncome = Number(os.seasonTransferIncome) || 0;
  const totalEstIncome = sponsorBaseIncome + mediaAndArenaIncome + estPrizeIncome + transferIncome;

  // 五大刚性支出（预计）
  const opsExpense = Math.round(eco.baseOps * fac.upkeepFactor);
  const academyExpense = Math.round(eco.baseOps * 0.75 * aca.upkeepFactor);
  const arenaUpkeep = Math.round(eco.baseOps * 0.85 * arena.upkeepFactor);
  const loanService = (os.loans || []).reduce((sum, ln) => {
    if ((ln.remaining || 0) <= 0 || (ln.seasonsLeft || 0) <= 0) return sum;
    const principalPart = Math.round(ln.remaining / ln.seasonsLeft);
    const interestPart = Math.round(ln.remaining * (ln.interestRate || 0.15));
    return sum + principalPart + interestPart;
  }, 0);
  const prReserve = Number(os.seasonPrSpent) || 0;
  const totalEstExpense = payroll.totalPayroll + opsExpense + academyExpense + arenaUpkeep + loanService + payroll.luxuryTax + prReserve;

  const netCashflow = totalEstIncome - totalEstExpense;
  const runwaySeasons = netCashflow >= 0
    ? 99
    : Math.max(0, Number((Math.max(0, os.cash) / Math.abs(netCashflow)).toFixed(1)));

  let healthStatus = 'healthy';
  if (os.cash < 0 || (netCashflow < 0 && runwaySeasons < 1)) healthStatus = 'critical';
  else if (netCashflow < 0 && runwaySeasons < 2.2) healthStatus = 'warning';

  return {
    eco,
    rank,
    avgOvr: Number(avgOvr.toFixed(1)),
    cash: os.cash,
    income: {
      sponsors: sponsorBaseIncome,
      mediaAndArena: mediaAndArenaIncome,
      estPrize: estPrizeIncome,
      transfers: transferIncome,
      total: totalEstIncome,
    },
    expense: {
      payroll: payroll.totalPayroll,
      facilityOps: opsExpense + arenaUpkeep,
      academyOps: academyExpense,
      loanAndTax: loanService + payroll.luxuryTax,
      prAndFines: prReserve,
      total: totalEstExpense,
    },
    payroll,
    netCashflow,
    runwaySeasons,
    healthStatus,
  };
}

/**
 * 7. 真实电竞品牌赞助库（S1–S16 年代边界 + LPL/LCK 地域归属 + 历史独家签约避让 + 多赛季续约）
 */
export const REAL_ESPORTS_SPONSORS = [
  // S 级国际 / 国民大金主
  { id: 'nvidia', brand: 'NVIDIA 英伟达', category: '显卡芯片', tier: 'S', minS: 5, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 3, targetDesc: '杀进赛区前三并冲击世界赛', exclusives: [] },
  { id: 'intel', brand: 'Intel 英特尔', category: '芯片科技', tier: 'S', minS: 4, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 4, targetDesc: '稳进季后赛前 4 名', exclusives: [{ tag: 'EDG', from: 7, to: 12 }] },
  { id: 'amd', brand: 'AMD 超威半导体', category: '芯片硬件', tier: 'S', minS: 8, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 4, targetDesc: '打进赛区前 4 名', exclusives: [] },
  { id: 'mercedes', brand: '梅赛德斯-奔驰', category: '豪华汽车', tier: 'S', minS: 8, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 2, targetDesc: '闯入赛区决赛 / 晋级世界赛', exclusives: [{ tag: 'RNG', from: 8, to: 12 }, { tag: 'T1', from: 13, to: 16 }] },
  { id: 'bmw', brand: 'BMW 宝马', category: '豪华汽车', tier: 'S', minS: 10, maxS: 15, regions: ['LPL', 'LCK'], targetRank: 3, targetDesc: '赛区前三并晋级国际赛', exclusives: [{ tag: 'FPX', from: 10, to: 12 }, { tag: 'T1', from: 10, to: 12 }] },
  { id: 'audi', brand: '奥迪 Audi', category: '豪华汽车', tier: 'S', minS: 11, maxS: 16, regions: ['LPL'], targetRank: 3, targetDesc: '杀进联赛前三名', exclusives: [] },
  { id: 'nike', brand: 'Nike 耐克', category: '运动巨头', tier: 'S', minS: 9, maxS: 13, regions: ['LPL', 'LCK'], targetRank: 4, targetDesc: '打进季后赛四强', exclusives: [{ tag: 'T1', from: 10, to: 12 }] },
  { id: 'adidas', brand: 'Adidas 阿迪达斯', category: '运动巨头', tier: 'S', minS: 9, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 4, targetDesc: '稳进季后赛前 4 名', exclusives: [{ tag: 'DK', from: 11, to: 14 }] },
  { id: 'lining', brand: '李宁 LI-NING', category: '国潮运动', tier: 'S', minS: 9, maxS: 16, regions: ['LPL'], targetRank: 4, targetDesc: '打进季后赛四强', exclusives: [{ tag: 'LNG', from: 9, to: 16 }] },
  { id: 'redbull', brand: 'Red Bull 红牛', category: '能量饮料', tier: 'S', minS: 7, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 3, targetDesc: '杀进赛区前三名', exclusives: [{ tag: 'T1', from: 10, to: 16 }, { tag: 'DRX', from: 10, to: 13 }] },
  { id: 'monster', brand: 'Monster 魔爪', category: '能量饮料', tier: 'S', minS: 6, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 4, targetDesc: '打进季后赛前 4 名', exclusives: [{ tag: 'GEN', from: 10, to: 14 }] },
  { id: 'cocacola', brand: '可口可乐 Coca-Cola', category: '国民饮品', tier: 'S', minS: 4, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 4, targetDesc: '打进赛区前 4 名', exclusives: [] },
  { id: 'samsung', brand: 'Samsung Odyssey 三星电竞', category: '显示硬件', tier: 'S', minS: 3, maxS: 16, regions: ['LCK', 'LPL'], targetRank: 3, targetDesc: '杀进赛区前三名', exclusives: [{ tag: 'SSW', from: 3, to: 4 }, { tag: 'SSG', from: 5, to: 7 }, { tag: 'T1', from: 10, to: 16 }] },
  { id: 'kia', brand: '起亚汽车 KIA', category: '汽车冠名', tier: 'S', minS: 11, maxS: 16, regions: ['LCK'], targetRank: 3, targetDesc: '杀进 LCK 前三并进世界赛', exclusives: [{ tag: 'DK', from: 11, to: 16 }] },
  { id: 'hana_bank', brand: '韩亚银行 Hana Bank', category: '金融银行', tier: 'S', minS: 10, maxS: 16, regions: ['LCK'], targetRank: 3, targetDesc: '杀进 LCK 前三名', exclusives: [{ tag: 'T1', from: 10, to: 16 }] },
  { id: 'woori_bank', brand: '友利银行 Woori Bank', category: '金融银行', tier: 'S', minS: 9, maxS: 16, regions: ['LCK'], targetRank: 4, targetDesc: '打进 LCK 季后赛前 4 名', exclusives: [] },

  // A 级一线外设 / 整机 / 直播平台 / 手机
  { id: 'logitech', brand: 'Logitech G 罗技', category: '电竞外设', tier: 'A', minS: 2, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 5, targetDesc: '稳进季后赛前 5 名', exclusives: [{ tag: 'RNG', from: 7, to: 11 }, { tag: 'BLG', from: 12, to: 16 }] },
  { id: 'razer', brand: 'Razer 雷蛇', category: '电竞外设', tier: 'A', minS: 1, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 5, targetDesc: '稳进季后赛前 5 名', exclusives: [{ tag: 'EDG', from: 6, to: 11 }, { tag: 'KT', from: 7, to: 10 }] },
  { id: 'steelseries', brand: 'SteelSeries 赛睿', category: '电竞外设', tier: 'A', minS: 1, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 6, targetDesc: '打进联赛前 6 名', exclusives: [{ tag: 'T1', from: 11, to: 16 }] },
  { id: 'corsair', brand: 'Corsair 海盗船', category: '外设内存', tier: 'A', minS: 4, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 6, targetDesc: '打进联赛前 6 名', exclusives: [{ tag: 'IG', from: 8, to: 11 }] },
  { id: 'hyperx', brand: 'HyperX 极度未知', category: '电竞外设', tier: 'A', minS: 5, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 6, targetDesc: '打进联赛前 6 名', exclusives: [{ tag: 'WE', from: 7, to: 10 }] },
  { id: 'rog', brand: 'ROG 玩家国度', category: '顶级硬件', tier: 'A', minS: 6, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 4, targetDesc: '打进季后赛前 4 名', exclusives: [{ tag: 'RW', from: 8, to: 11 }] },
  { id: 'alienware', brand: 'Alienware 外星人', category: '旗舰整机', tier: 'A', minS: 4, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 5, targetDesc: '打进季后赛前 5 名', exclusives: [] },
  { id: 'msi_hw', brand: 'MSI 微星', category: '主板显卡', tier: 'A', minS: 5, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 6, targetDesc: '打进联赛前 6 名', exclusives: [] },
  { id: 'legion', brand: '联想拯救者 Legion', category: '电竞整机', tier: 'A', minS: 9, maxS: 16, regions: ['LPL'], targetRank: 5, targetDesc: '稳进季后赛前 5 名', exclusives: [{ tag: 'JDG', from: 12, to: 16 }] },
  { id: 'omen', brand: '惠普暗影精灵 OMEN', category: '电竞整机', tier: 'A', minS: 7, maxS: 16, regions: ['LPL'], targetRank: 5, targetDesc: '稳进季后赛前 5 名', exclusives: [{ tag: 'RNG', from: 8, to: 10 }] },
  { id: 'oppo', brand: 'OPPO', category: '智能手机', tier: 'A', minS: 9, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 5, targetDesc: '稳进季后赛前 5 名', exclusives: [{ tag: 'FPX', from: 10, to: 12 }] },
  { id: 'oneplus', brand: 'OnePlus 一加', category: '智能手机', tier: 'A', minS: 11, maxS: 16, regions: ['LPL'], targetRank: 5, targetDesc: '打进季后赛前 5 名', exclusives: [{ tag: 'JDG', from: 13, to: 15 }] },
  { id: 'huya', brand: '虎牙直播', category: '直播平台', tier: 'A', minS: 6, maxS: 16, regions: ['LPL'], targetRank: 6, targetDesc: '联赛前 6 名 + 全员开播时长', exclusives: [{ tag: 'RNG', from: 8, to: 12 }, { tag: 'FPX', from: 9, to: 12 }] },
  { id: 'douyu', brand: '斗鱼直播', category: '直播平台', tier: 'A', minS: 4, maxS: 15, regions: ['LPL'], targetRank: 6, targetDesc: '联赛前 6 名 + 全员开播时长', exclusives: [{ tag: 'IG', from: 8, to: 11 }, { tag: 'TES', from: 10, to: 13 }] },
  { id: 'bilibili_live', brand: 'B站直播 bilibili', category: '视频平台', tier: 'A', minS: 8, maxS: 16, regions: ['LPL'], targetRank: 6, targetDesc: '联赛前 6 名 + 官方内容共创', exclusives: [{ tag: 'BLG', from: 8, to: 16 }] },
  { id: 'pandatv', brand: '熊猫TV', category: '直播平台', tier: 'A', minS: 5, maxS: 8, regions: ['LPL'], targetRank: 6, targetDesc: '联赛前 6 名 + 全员直播热度', exclusives: [{ tag: 'IG', from: 5, to: 8 }, { tag: 'WE', from: 6, to: 8 }] },
  { id: 'zhanqitv', brand: '战旗TV', category: '直播平台', tier: 'A', minS: 4, maxS: 7, regions: ['LPL'], targetRank: 6, targetDesc: '联赛前 6 名 + 直播时长达标', exclusives: [{ tag: 'EDG', from: 4, to: 6 }, { tag: 'OMG', from: 4, to: 6 }] },
  { id: 'afreeca', brand: 'AfreecaTV / SOOP', category: '直播平台', tier: 'A', minS: 4, maxS: 16, regions: ['LCK'], targetRank: 6, targetDesc: 'LCK 前 6 名 + 直播时长', exclusives: [{ tag: 'AF', from: 6, to: 11 }, { tag: 'KDF', from: 12, to: 16 }] },

  // B 级实用热门品牌（电竞椅 / 快餐 / 饮料 / 国产外设 / 网咖）
  { id: 'autofull', brand: '傲风 AutoFull', category: '电竞椅', tier: 'B', minS: 6, maxS: 16, regions: ['LPL'], targetRank: 8, targetDesc: '打进季后赛（前 8 名）', exclusives: [{ tag: 'RNG', from: 8, to: 11 }] },
  { id: 'andaseat', brand: '安德斯特 anda seaT', category: '电竞椅', tier: 'B', minS: 8, maxS: 16, regions: ['LPL'], targetRank: 8, targetDesc: '打进季后赛（前 8 名）', exclusives: [{ tag: 'WBG', from: 12, to: 15 }] },
  { id: 'secretlab', brand: 'Secretlab', category: '电竞椅', tier: 'B', minS: 9, maxS: 16, regions: ['LCK', 'LPL'], targetRank: 6, targetDesc: '联赛前 6 名', exclusives: [{ tag: 'T1', from: 10, to: 15 }] },
  { id: 'kfc', brand: 'KFC 肯德基', category: '快餐连锁', tier: 'B', minS: 7, maxS: 16, regions: ['LPL'], targetRank: 8, targetDesc: '常规赛不垫底（前 8 名）', exclusives: [{ tag: 'RNG', from: 8, to: 10 }] },
  { id: 'mcdonalds', brand: '麦当劳 McDonald\'s', category: '快餐连锁', tier: 'B', minS: 6, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 8, targetDesc: '常规赛前 8 名', exclusives: [] },
  { id: 'warhorse', brand: '战马能量饮料', category: '功能饮料', tier: 'B', minS: 7, maxS: 16, regions: ['LPL'], targetRank: 8, targetDesc: '打进季后赛（前 8 名）', exclusives: [{ tag: 'EDG', from: 8, to: 12 }] },
  { id: 'eastroc', brand: '东鹏特饮', category: '功能饮料', tier: 'B', minS: 6, maxS: 16, regions: ['LPL'], targetRank: 8, targetDesc: '常规赛前 8 名', exclusives: [] },
  { id: 'pepsi', brand: '百事可乐 Pepsi', category: '国民饮品', tier: 'B', minS: 3, maxS: 16, regions: ['LPL', 'LCK'], targetRank: 8, targetDesc: '常规赛前 8 名', exclusives: [] },
  { id: 'nongshim', brand: '农心 Nongshim', category: '食品巨头', tier: 'B', minS: 10, maxS: 16, regions: ['LCK'], targetRank: 7, targetDesc: 'LCK 常规赛前 7 名', exclusives: [{ tag: 'NS', from: 11, to: 16 }] },
  { id: 'dareu', brand: '达尔优 Dareu', category: '国产外设', tier: 'B', minS: 2, maxS: 14, regions: ['LPL'], targetRank: 8, targetDesc: '常规赛不垫底（前 8 名）', exclusives: [] },
  { id: 'bloody', brand: '双飞燕血手幽灵', category: '经典外设', tier: 'B', minS: 1, maxS: 7, regions: ['LPL'], targetRank: 8, targetDesc: '常规赛保级（前 8 名）', exclusives: [] },
  { id: 'wywk', brand: '网鱼网咖', category: '电竞网咖', tier: 'B', minS: 3, maxS: 14, regions: ['LPL'], targetRank: 8, targetDesc: '常规赛前 8 名', exclusives: [] },
];

/**
 * 构建当季其他战队已签约的品牌占用表（含历史独家绑定 + 本季 AI 豪门随机抢签，确保同一品牌绝不重复出现在玩家报价里！）
 */
export function buildLeagueSponsorBindings(world) {
  const sn = world?.meta?.currentSeasonNum || 15;
  const reg = String(world?.meta?.userRegion || 'LPL').toUpperCase();
  const userTag = String(world?.meta?.userClubTag || '').toUpperCase();
  const clubs = world?.clubs || {};
  const bindings = {}; // { brandId: clubTag }
  const userOwnedIds = new Set((world?.ownerState?.sponsors || []).map((s) => s.brandId).filter(Boolean));

  const effS = Math.min(16, Math.max(1, sn));
  // 1) 历史真实独家赞助绑定（只要该俱乐部在本赛季真实存在且不是主角队，该品牌已被签走！）
  for (const sp of REAL_ESPORTS_SPONSORS) {
    if (effS < sp.minS || effS > sp.maxS) continue;
    if (userOwnedIds.has(sp.id)) continue;
    for (const ex of sp.exclusives || []) {
      const exTag = String(ex.tag || '').toUpperCase();
      if (effS >= ex.from && effS <= ex.to && exTag !== userTag && clubs[exTag]) {
        bindings[sp.id] = exTag;
        break;
      }
    }
  }

  // 2) 动态为同赛区其他 4–6 支 AI 战队分配当季赞助商（每年随机洗牌，模拟真实市场竞争）
  const rng = makeEraRng((world?.meta?.rngState || 77) + (world?.meta?.currentYear || 2025) * 1301 + sn * 37);
  const aiClubs = Object.values(clubs)
    .filter((c) => c.region === reg && c.tag !== userTag)
    .sort((a, b) => getClubAverageOvr(world, b.tag) - getClubAverageOvr(world, a.tag))
    .slice(0, 6);
  const freeBrands = REAL_ESPORTS_SPONSORS.filter(
    (sp) => effS >= sp.minS && effS <= sp.maxS && sp.regions.includes(reg) && !bindings[sp.id] && !userOwnedIds.has(sp.id)
  );
  // 至少保留 6 个可用品牌给玩家随机抽取
  const maxAiTakes = Math.max(0, Math.min(aiClubs.length, freeBrands.length - 6));
  const pool = [...freeBrands];
  for (let i = 0; i < maxAiTakes; i++) {
    const pickIdx = Math.floor(rng() * pool.length);
    const chosen = pool.splice(pickIdx, 1)[0];
    if (chosen) bindings[chosen.id] = aiClubs[i].tag;
  }

  return bindings;
}

/**
 * 7b. 生成符合当前年代、赛区、且【未被其他战队签约】的随机真实品牌赞助邀约（每年刷新！）
 */
export function generateSponsorOffers(world) {
  const sn = world?.meta?.currentSeasonNum || 15;
  const reg = String(world?.meta?.userRegion || 'LPL').toUpperCase();
  const eco = getEraEconomyProfile(sn, world?.ownerState?.capPolicy || 'auto');
  const os = world?.ownerState || {};
  if (!world.leagueSponsorBindings || typeof world.leagueSponsorBindings !== 'object') {
    world.leagueSponsorBindings = buildLeagueSponsorBindings(world);
  }
  const bindings = world.leagueSponsorBindings || {};
  const userOwnedIds = new Set((os.sponsors || []).map((s) => s.brandId).filter(Boolean));

  const rng = makeEraRng(
    (world?.meta?.rngState || 100) +
      (world?.meta?.currentYear || 2025) * 971 +
      sn * 521 +
      (os.sponsors?.length || 0) * 17
  );

  const repMod = 0.8 + ((os.reputation || 74) / 100) * 0.45;
  const commerceSponsorMod = 1 + ((os.attributes?.commerce || 75) - 75) * 0.008;
  const tycoonSponsorMod = (os.advantages || []).includes('tycoon_aura') ? 1.1 : 1.0;

  // 严格过滤：符合年代（S17+ 自动延续 S16 现代商业品牌池）+ 符合赛区 + 主角未签 + 其他战队未签！
  const effS = Math.min(16, Math.max(1, sn));
  const eligible = REAL_ESPORTS_SPONSORS.filter(
    (sp) =>
      effS >= sp.minS &&
      effS <= sp.maxS &&
      sp.regions.includes(reg) &&
      !userOwnedIds.has(sp.id) &&
      !bindings[sp.id]
  );

  const shuffle = (arr) => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  // 尽量按 S / A / B 三档各抽 1–2 家，凑足 4 个差异化真实品牌邀约
  const sPool = shuffle(eligible.filter((x) => x.tier === 'S'));
  const aPool = shuffle(eligible.filter((x) => x.tier === 'A'));
  const bPool = shuffle(eligible.filter((x) => x.tier === 'B'));
  const picked = [];
  if (sPool.length) picked.push(sPool.shift());
  if (aPool.length) picked.push(aPool.shift());
  if (bPool.length) picked.push(bPool.shift());
  const rest = shuffle([...sPool, ...aPool, ...bPool]);
  while (picked.length < 4 && rest.length) {
    picked.push(rest.shift());
  }

  return picked.map((b, idx) => {
    const tierMult = b.tier === 'S' ? 1.38 : b.tier === 'A' ? 1.05 : 0.76;
    const baseFee = Math.max(
      15,
      Math.round(eco.baseSponsor * 0.46 * tierMult * repMod * commerceSponsorMod * tycoonSponsorMod * (0.9 + rng() * 0.2))
    );
    const bonusFee = Math.max(8, Math.round(baseFee * (b.tier === 'S' ? 0.55 : b.tier === 'A' ? 0.35 : 0.25)));
    const penaltyFee = Math.max(5, Math.round(baseFee * (b.tier === 'S' ? 0.24 : b.tier === 'A' ? 0.14 : 0.1)));
    return {
      id: `sp_${world.meta.currentYear}_${b.id}_${idx + 1}`,
      brandId: b.id,
      brand: b.brand,
      tier: b.tier,
      category: b.category,
      baseFee,
      bonusFee,
      penaltyFee,
      targetRank: b.targetRank,
      targetDesc: b.targetDesc,
      maxYears: 3,
      seasons: 1,
    };
  });
}

export function signSponsorDeal(world, offerId, { years = 1, storyNegotiatedBonusPct = 0 } = {}) {
  const os = world?.ownerState;
  if (!os) return { ok: false, reason: 'NO_OWNER_STATE' };
  if ((os.sponsors || []).length >= 3) {
    return { ok: false, reason: 'MAX_SPONSORS', message: '主赞助商席位已满（最多同时生效 3 份品牌合约）' };
  }
  const idx = (os.sponsorOffers || []).findIndex((o) => o.id === offerId);
  if (idx < 0) return { ok: false, reason: 'OFFER_NOT_FOUND' };
  const offer = os.sponsorOffers.splice(idx, 1)[0];
  const contractYears = Math.max(1, Math.min(3, Math.round(Number(years) || 1)));
  // 签多年长约给予温和年度稳定溢价：2年 +4%，3年 +8%
  const multiYearMult = contractYears === 3 ? 1.08 : contractYears === 2 ? 1.04 : 1.0;
  const bonusMult = (1 + Math.max(-0.2, Math.min(0.5, Number(storyNegotiatedBonusPct) || 0))) * multiYearMult;
  const annualBaseFee = Math.round(offer.baseFee * bonusMult);
  const signed = {
    ...offer,
    baseFee: annualBaseFee,
    annualBaseFee,
    totalYears: contractYears,
    yearsLeft: contractYears,
    seasons: contractYears,
    signedAtYear: world.meta.currentYear,
    endYear: (world.meta.currentYear || 2025) + contractYears - 1,
    storyNegotiated: storyNegotiatedBonusPct > 0,
  };
  os.sponsors.push(signed);
  // 首年 50% 赞助预付款立刻入账！
  const upfront = Math.round(signed.baseFee * 0.5);
  os.cash += upfront;
  signed.upfrontPaid = upfront;
  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'SPONSOR_SIGNED',
    title: `${world.meta.userClubTag} 与「${signed.brand}」签下 ${contractYears} 年商业赞助长约`,
    detail: `每年保底 ${signed.baseFee} 万（首年预付 ${upfront} 万已到账，合约期 ${signed.signedAtYear}–${signed.endYear}），对赌条款：达成「${signed.targetDesc}」奖 +${signed.bonusFee} 万，未达扣 -${signed.penaltyFee} 万。`,
  });
  applyOwnerActionGrowth(world, 'sponsor', { bonus: signed.tier === 'S' || contractYears >= 2 });
  return { ok: true, sponsor: signed, upfront, totalYears: contractYears };
}

/**
 * 8a. 实时计算三档基建投资的升级首付支出与每季运维支出（用于在 UI 按钮上直观标价）
 */
export function getClubInvestmentCostPreview(world) {
  const os = world?.ownerState;
  const eco = getEraEconomyProfile(world?.meta?.currentSeasonNum || 15, os?.capPolicy || 'auto');
  const curFac = os?.facilityTier || 'standard';
  const curAca = os?.academyTier || 'standard';
  const curArena = os?.arenaTier || 'none';

  const calcFacUpfront = (target) => {
    if (target === curFac) return 0;
    if (target === 'luxury') return Math.round(eco.baseOps * 0.9);
    if (target === 'standard' && curFac === 'basement') return Math.round(eco.baseOps * 0.35);
    return 0;
  };
  const calcAcaUpfront = (target) => {
    if (target === curAca) return 0;
    if (target === 'elite') return Math.round(eco.baseOps * 0.55);
    if (target === 'standard' && curAca === 'none') return Math.round(eco.baseOps * 0.2);
    return 0;
  };
  const calcArenaUpfront = (target) => {
    if (target === curArena) return 0;
    const targetSetup = Math.round(eco.baseOps * 1.4 * (ARENA_TIERS[target]?.setupFactor || 0));
    const curSetup = Math.round(eco.baseOps * 1.4 * (ARENA_TIERS[curArena]?.setupFactor || 0));
    return Math.max(0, targetSetup - curSetup);
  };

  return {
    facility: Object.values(FACILITY_TIERS).map((t) => ({
      ...t,
      shortLabel: t.label.split('（')[0].replace(/ \/ .*/, ''),
      isCurrent: curFac === t.id,
      upfrontCost: calcFacUpfront(t.id),
      seasonalUpkeep: Math.round(eco.baseOps * t.upkeepFactor),
    })),
    academy: Object.values(ACADEMY_TIERS).map((t) => ({
      ...t,
      shortLabel: t.label.split('（')[0],
      isCurrent: curAca === t.id,
      upfrontCost: calcAcaUpfront(t.id),
      seasonalUpkeep: Math.round(eco.baseOps * 0.75 * t.upkeepFactor),
    })),
    arena: Object.values(ARENA_TIERS).map((t) => ({
      ...t,
      shortLabel: t.label.split('（')[0],
      isCurrent: curArena === t.id,
      upfrontCost: calcArenaUpfront(t.id),
      seasonalUpkeep: Math.round(eco.baseOps * 0.85 * t.upkeepFactor),
    })),
  };
}

/**
 * 8b. 升级/调整基地、青训、主场档次（返回完整变更明细，供同步酒馆正文 AI 演绎！）
 */
export function updateClubInvestments(world, { facilityTier = null, academyTier = null, arenaTier = null } = {}) {
  const os = world?.ownerState;
  if (!os) return { ok: false, reason: 'NO_OWNER_STATE' };
  const preview = getClubInvestmentCostPreview(world);
  let upfrontCost = 0;
  let changed = false;
  let kind = '';
  let prevTier = '';
  let nextTier = '';
  let prevLabel = '';
  let nextLabel = '';
  let prevSeasonalUpkeep = 0;
  let nextSeasonalUpkeep = 0;
  let desc = '';

  if (facilityTier && FACILITY_TIERS[facilityTier] && facilityTier !== os.facilityTier) {
    const prevObj = preview.facility.find((x) => x.id === os.facilityTier);
    const nextObj = preview.facility.find((x) => x.id === facilityTier);
    upfrontCost += nextObj?.upfrontCost || 0;
    kind = 'facility';
    prevTier = os.facilityTier;
    nextTier = facilityTier;
    prevLabel = prevObj?.label || prevTier;
    nextLabel = nextObj?.label || nextTier;
    prevSeasonalUpkeep = prevObj?.seasonalUpkeep || 0;
    nextSeasonalUpkeep = nextObj?.seasonalUpkeep || 0;
    desc = nextObj?.desc || '';
    os.facilityTier = facilityTier;
    changed = true;
  }
  if (academyTier && ACADEMY_TIERS[academyTier] && academyTier !== os.academyTier) {
    const prevObj = preview.academy.find((x) => x.id === os.academyTier);
    const nextObj = preview.academy.find((x) => x.id === academyTier);
    upfrontCost += nextObj?.upfrontCost || 0;
    kind = 'academy';
    prevTier = os.academyTier;
    nextTier = academyTier;
    prevLabel = prevObj?.label || prevTier;
    nextLabel = nextObj?.label || nextTier;
    prevSeasonalUpkeep = prevObj?.seasonalUpkeep || 0;
    nextSeasonalUpkeep = nextObj?.seasonalUpkeep || 0;
    desc = nextObj?.desc || '';
    os.academyTier = academyTier;
    changed = true;
  }
  if (arenaTier && ARENA_TIERS[arenaTier] && arenaTier !== os.arenaTier) {
    const prevObj = preview.arena.find((x) => x.id === os.arenaTier);
    const nextObj = preview.arena.find((x) => x.id === arenaTier);
    upfrontCost += nextObj?.upfrontCost || 0;
    kind = 'arena';
    prevTier = os.arenaTier;
    nextTier = arenaTier;
    prevLabel = prevObj?.label || prevTier;
    nextLabel = nextObj?.label || nextTier;
    prevSeasonalUpkeep = prevObj?.seasonalUpkeep || 0;
    nextSeasonalUpkeep = nextObj?.seasonalUpkeep || 0;
    desc = nextObj?.desc || '';
    os.arenaTier = arenaTier;
    changed = true;
  }
  if (upfrontCost > 0) {
    const ecoCap = getEraEconomyProfile(world.meta.currentSeasonNum, os.capPolicy || 'auto');
    const maxOverdraft = -Math.round((ecoCap.baseCash || 600) * 1.5);
    if ((os.cash - upfrontCost) < maxOverdraft) {
      // 回滚本次档位变更，防止破产透支无限升级顶配基建
      if (kind === 'facility') os.facilityTier = prevTier;
      else if (kind === 'academy') os.academyTier = prevTier;
      else if (kind === 'arena') os.arenaTier = prevTier;
      return {
        ok: false,
        reason: 'CREDIT_LIMIT_EXCEEDED',
        message: `⚠️ 俱乐部公账与授信额度不足（升级需首付 ${upfrontCost} 万，当前公账 ${os.cash} 万），请先注资或融资！`,
      };
    }
    os.cash -= upfrontCost;
  }
  return {
    ok: true,
    changed,
    kind,
    prevTier,
    nextTier,
    prevLabel,
    nextLabel,
    upfrontCost,
    prevSeasonalUpkeep,
    nextSeasonalUpkeep,
    desc,
    cash: os.cash,
    facilityTier: os.facilityTier,
    academyTier: os.academyTier,
    arenaTier: os.arenaTier,
  };
}

/**
 * 9. 120 位真实名帅市场：读取真实 coachStats 六维、排除当季仍在打比赛的现役选手与未转教练选手、标注赛区与在任俱乐部！
 */
function inferCoachRegion(p) {
  const raw = `${p.country || ''} ${p.nationality || ''} ${String(p.summary || '').slice(0, 260)}`;
  if (/(韩国|韩籍|\bKR\b|\bLCK\b|\bOGN\b|首尔|釜山|仁川|SKT|T1|GEN|KT|DK|HLE|DRX|ROX|CJ|Samsung)/i.test(raw)) {
    // 若明确写了中国籍优先 LPL
    if (/(中国籍|中国大陆|中国台湾|中国香港|国籍[:：]\s*中国|籍贯[:：]\s*中国)/.test(raw)) return 'LPL';
    return 'LCK';
  }
  if (/(中国|华裔|台湾|香港|澳门|\bCN\b|\bTW\b|\bLPL\b|\bLMS\b|\bPCS\b|上海|北京|广东|江苏|浙江|四川|湖南|湖北|EDG|RNG|IG|WE|FPX|TES|BLG|JDG|LNG|WBG|OMG|LGD)/i.test(raw)) {
    return 'LPL';
  }
  return 'OTHER';
}

export function getAvailableCoachesForHire(world, db) {
  if (!world || !db?.people) return [];
  const year = world.meta.currentYear || 2025;
  const sn = world.meta.currentSeasonNum || 15;
  const hiredName = String(world.ownerState?.hiredCoach?.name || '').toLowerCase();

  // 收集当季正在俱乐部打比赛的现役选手，严防把 2017 还在打辅助的 Mata 直接雇去当主教练！
  const activePlayerSet = new Set();
  for (const pl of Object.values(world.players || {})) {
    if (pl && !pl.retired && pl.clubTag) {
      if (pl.id) activePlayerSet.add(String(pl.id).toLowerCase());
      if (pl.ign) activePlayerSet.add(String(pl.ign).toLowerCase());
      if (pl.name) activePlayerSet.add(String(pl.name).toLowerCase());
      if (pl.key) activePlayerSet.add(String(pl.key).toLowerCase());
    }
  }

  // 收集当季已在其他俱乐部担任主帅的名字与 key（含各队实时动态主帅）
  const clubCoachMap = new Map();
  for (const c of Object.values(world.clubs || {})) {
    if (c.tag === world.meta.userClubTag) continue;
    if (c.coachName && !/主教练$/.test(String(c.coachName).trim())) {
      clubCoachMap.set(String(c.coachName).toLowerCase(), c.tag);
    }
    if (c.coachKey) {
      clubCoachMap.set(String(c.coachKey).toLowerCase(), c.tag);
    }
  }

  const curSid = seasonNumToId(sn);
  const nextSid = seasonNumToId(sn + 1);

  const list = [];
  for (const [key, p] of Object.entries(db.people)) {
    const rawStats = p.coachStats || p.coachAttributes || null;
    const isCoachType = (p.types || []).includes('教练');
    const isCoachRole = /教练|主帅|监督|赛训/i.test(String(p.role || ''));
    if (!rawStats && !isCoachType && !isCoachRole) continue;

    if (p.birth) {
      const m = String(p.birth).match(/(19\d{2}|20\d{2})/);
      if (m && year - Number(m[1]) < 19) continue; // 防时空穿越：未满 19 岁不出山当主帅
    }

    const displayName = p.id || p.name || key;
    const lowDisp = String(displayName).toLowerCase();
    const lowKey = String(key).toLowerCase();
    if (lowDisp === hiredName || lowKey === hiredName) continue;

    // 排除当季现役选手（仍在赛场打比赛的人不能当教练）
    if (
      activePlayerSet.has(lowDisp) ||
      activePlayerSet.has(lowKey) ||
      (p.name && activePlayerSet.has(String(p.name).toLowerCase()))
    ) {
      continue;
    }

    const timeline = resolveCoachStatusForSeason(p, sn, db);

    // 严格防时空穿越：当年尚未开启执教生涯的未来教练（如 2017 时还在打 PUBG 的 Daeny、S16 才执教的 1874）不得提前出现！
    if (timeline.debutSeasonNum && sn < timeline.debutSeasonNum) {
      continue;
    }

    // 选手转型教练者：若当年/次年仍有选手赛季数据且尚未到转型执教赛季，说明他当年还是现役选手，严禁提前当主教练！
    if ((p.types || []).includes('选手')) {
      const stillActivePlayerInDb = Boolean(p.seasonStats?.[curSid] || p.seasonStats?.[nextSid]);
      if (stillActivePlayerInDb && (!timeline.debutSeasonNum || sn < timeline.debutSeasonNum)) {
        continue;
      }
      const sumHead = String(p.summary || '').slice(0, 420);
      const coachYrMatch = sumHead.match(/(20\d{2})(?:\.\d{1,2})?[^\n；;，,]{0,18}(?:转型[^\n；;，,]{0,6}教练|转任[^\n；;，,]{0,6}教练|转教练|出任[^；;，,]{0,8}教练|教练期)/);
      if (coachYrMatch && year < Number(coachYrMatch[1])) continue;
    }

    const attrs = {
      draft: Number(rawStats?.draft) || 75,
      macro: Number(rawStats?.macro) || 75,
      adapt: Number(rawStats?.adapt) || 74,
      morale: Number(rawStats?.morale) || 74,
      scouting: Number(rawStats?.scouting) || 74,
      composure: Number(rawStats?.composure) || 74,
    };
    const avg = Math.round((attrs.draft + attrs.macro + attrs.adapt + attrs.morale + attrs.scouting + attrs.composure) / 6);
    const salary = estimateEraCoachSalary(avg, sn);
    const rawRegion = inferCoachRegion(p);
    const cleanName = String(p.name || '').replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '').trim();
    const isCjkName = /^[\u4e00-\u9fa5]{2,4}$/.test(cleanName);
    const fallbackNat = rawRegion === 'LCK' ? 'KR' : (rawRegion === 'LPL' || isCjkName) ? 'CN' : 'EU';
    const nationality = inferPersonNationality(p, fallbackNat, key);
    // 赛区归属严格与真实国籍对齐，防止欧美/台湾名帅因简介提到“逼出 GEN/SKT”被错分到 LCK
    const region = ['CN', 'TW', 'HK', 'MO'].includes(nationality)
      ? 'LPL'
      : nationality === 'KR'
        ? 'LCK'
        : 'OTHER';

    // 优先认动态沙盒实时在任状态；已被挖走/解雇过的教练（detachedCoachKeys）不再回退绑定历史老东家重复收违约金！
    const dynClub =
      clubCoachMap.get(lowDisp) ||
      clubCoachMap.get(lowKey) ||
      clubCoachMap.get(String(p.name || '').toLowerCase()) ||
      null;
    const detachedSet = new Set((world.meta.detachedCoachKeys || []).map((x) => String(x).toLowerCase()));
    const isDetached = detachedSet.has(lowKey) || detachedSet.has(lowDisp);
    let currentClub = dynClub || (isDetached ? null : timeline.currentClubTag) || null;
    if (currentClub && String(currentClub).toUpperCase() === String(world.meta.userClubTag || '').toUpperCase()) {
      currentClub = null;
    }
    const buyoutFee = currentClub ? Math.max(20, Math.round(salary * 0.45)) : 0;

    list.push({
      key,
      name: displayName,
      realName: p.name || displayName,
      region,
      nationality,
      style: String(rawStats?.style || '职业赛训 / 均衡执教'),
      currentClub,
      buyoutFee,
      attributes: attrs,
      avgRating: avg,
      salary,
      roleText: p.role || '英雄联盟主教练',
    });
  }

  return list.sort((a, b) => b.avgRating - a.avgRating || b.attributes.draft - a.attributes.draft);
}

export function hireHeadCoach(world, coachInfo, { storyNegotiatedSalary = null } = {}) {
  const os = world?.ownerState;
  const club = world?.clubs?.[world?.meta?.userClubTag];
  if (!os || !club || !coachInfo) return { ok: false, reason: 'INVALID_ARGS' };

  const pieBonus = (os.advantages || []).includes('pie_master') ? 0.9 : 1.0;
  const wasConcurrentCoach = Boolean(world.meta?.activeHats?.coach || os.coachMode === 'concurrent');
  const hasNegotiatedSalary =
    storyNegotiatedSalary !== null &&
    storyNegotiatedSalary !== undefined &&
    storyNegotiatedSalary !== '' &&
    Number.isFinite(Number(storyNegotiatedSalary)) &&
    Number(storyNegotiatedSalary) >= 0;
  const finalSalary = hasNegotiatedSalary
    ? Number(storyNegotiatedSalary)
    : Math.max(5, Math.round((Number(coachInfo.salary) || 150) * pieBonus));

  let severance = 0;
  if (os.hiredCoach && os.coachMode === 'hired') {
    const softPenalty = (os.weaknesses || []).includes('soft_hearted') ? 0.75 : 0.5;
    severance = Math.round((os.hiredCoach.salary || 100) * softPenalty);
  }
  const buyoutFee = coachInfo.currentClub ? Math.max(0, Number(coachInfo.buyoutFee) || Math.round(finalSalary * 0.45)) : 0;
  const totalUpfront = severance + buyoutFee;
  const ecoCap = getEraEconomyProfile(world.meta.currentSeasonNum, os.capPolicy || 'auto');
  const maxOverdraft = -Math.round((ecoCap.baseCash || 600) * 1.5);
  if (totalUpfront > 0 && (os.cash - totalUpfront) < maxOverdraft) {
    return {
      ok: false,
      reason: 'CREDIT_LIMIT_EXCEEDED',
      message: `⚠️ 俱乐部公账与授信额度不足（聘帅解约/挖角需 ${totalUpfront} 万，当前公账 ${os.cash} 万），请先注资或融资！`,
    };
  }
  if (severance > 0) os.cash -= severance;
  if (buyoutFee > 0) os.cash -= buyoutFee;
  if (os.hiredCoach?.key) {
    world.meta.detachedCoachKeys = Array.from(new Set([...(world.meta.detachedCoachKeys || []), String(os.hiredCoach.key).toLowerCase()]));
  }
  if (coachInfo.currentClub && world.clubs?.[coachInfo.currentClub]) {
    const oldClub = world.clubs[coachInfo.currentClub];
    if (
      String(oldClub.coachName || '').toLowerCase() === String(coachInfo.name || '').toLowerCase() ||
      String(oldClub.coachKey || '').toLowerCase() === String(coachInfo.key || '').toLowerCase()
    ) {
      oldClub.coachKey = '';
      oldClub.coachName = `${oldClub.tag} 临时主教练`;
    }
    world.meta.detachedCoachKeys = Array.from(new Set([...(world.meta.detachedCoachKeys || []), String(coachInfo.key || coachInfo.name || '').toLowerCase()]));
  }

  os.coachMode = 'hired';
  const cleanAttrs = {
    draft: toSafeNum(coachInfo.attributes?.draft, 78, 1),
    macro: toSafeNum(coachInfo.attributes?.macro, 78, 1),
    adapt: toSafeNum(coachInfo.attributes?.adapt, 77, 1),
    morale: toSafeNum(coachInfo.attributes?.morale, 77, 1),
    scouting: toSafeNum(coachInfo.attributes?.scouting, 75, 1),
    composure: toSafeNum(coachInfo.attributes?.composure, 77, 1),
  };
  os.hiredCoach = {
    key: coachInfo.key || coachInfo.name,
    name: coachInfo.name,
    attributes: cleanAttrs,
    salary: finalSalary,
    contractYears: 2,
    trust: 80,
  };
  club.coachKey = String(coachInfo.key || coachInfo.name || '').toLowerCase();
  club.coachName = os.hiredCoach.name;

  // 雇专职主帅后自动卸下老板/经理的“兼任主教练”帽子，并同步更新头衔
  const hats = ensureActiveHats(world);
  const isBossLike =
    world.meta.primaryRole === 'owner' ||
    world.meta.primaryRole === 'gm' ||
    world.meta.mode === 'owner' ||
    world.meta.mode === 'gm' ||
    hats.owner ||
    hats.gm;
  if (isBossLike) {
    hats.coach = false;
    const isOwner = os.identityType !== 'gm';
    os.jobTitle = isOwner
      ? (hats.player ? '俱乐部老板兼注册选手' : '俱乐部老板（Owner）')
      : '俱乐部总经理（GM）';
    if (world.userCareer) world.userCareer.jobTitle = os.jobTitle;
  }

  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'COACH_HIRED',
    title: coachInfo.currentClub
      ? `${club.tag} 豪掷 ${buyoutFee} 万违约金从 ${coachInfo.currentClub} 挖角名帅「${os.hiredCoach.name}」`
      : `${club.tag} 官宣签约名帅「${os.hiredCoach.name}」出任主教练`,
    detail: `年薪 ${finalSalary} 万 RMB（${buyoutFee > 0 ? `挖角违约金 ${buyoutFee} 万，` : ''}解约前任赔偿 ${severance} 万），新帅正式接管一队 BP 与赛训大权。`,
  });
  return { ok: true, coach: os.hiredCoach, severance, buyoutFee, wasConcurrentCoach, controlMode: resolveMatchDayControlMode(world) };
}

export function fireHeadCoach(world, { takeOverConcurrent = false } = {}) {
  const os = world?.ownerState;
  const club = world?.clubs?.[world?.meta?.userClubTag];
  if (!os || !club || !os.hiredCoach) return { ok: false, reason: 'NO_HIRED_COACH' };

  const fired = os.hiredCoach;
  const softPenalty = (os.weaknesses || []).includes('soft_hearted') ? 0.75 : 0.5;
  const severance = Math.round((fired.salary || 100) * softPenalty);
  os.cash -= severance;
  if (fired.key) {
    world.meta.detachedCoachKeys = Array.from(new Set([...(world.meta.detachedCoachKeys || []), String(fired.key).toLowerCase()]));
  }
  os.hiredCoach = null;

  if (takeOverConcurrent) {
    toggleUserHat(world, 'coach', true, { waiveSeverance: true });
  } else {
    // 提拔助教临时过渡
    const tempSalary = estimateEraCoachSalary(73, world.meta.currentSeasonNum);
    os.hiredCoach = {
      key: `interim_${club.tag}_${Date.now()}`,
      name: `${club.tag} 临时代理主帅`,
      attributes: { draft: 73, macro: 73, adapt: 72, morale: 72, scouting: 71, composure: 73 },
      salary: tempSalary,
      contractYears: 1,
      trust: 74,
    };
    club.coachKey = '';
    club.coachName = os.hiredCoach.name;
  }

  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'COACH_FIRED',
    title: `${club.tag} 官宣解雇主教练 ${fired.name}！`,
    detail: `俱乐部支付违约赔偿 ${severance} 万，${takeOverConcurrent ? `${world.meta.userName} 亲自兼任主教练接管教鞭！` : '暂由队内助教代理指挥。'}`,
  });
  return { ok: true, firedName: fired.name, severance, takeOverConcurrent };
}

/**
 * 10a. 计算本赛季青训球探试训额度（首季 5 次覆盖五路空缺；后续赛季 常规 2 次 / 顶级 3 次）
 */
export function getAcademyScoutQuota(world) {
  const os = world?.ownerState;
  const sn = world?.meta?.currentSeasonNum || 15;
  const eco = getEraEconomyProfile(sn, os?.capPolicy || 'auto');
  if (!os) return { max: 0, used: 0, remaining: 0, isFirstSeason: false, trialCost: 0 };
  const tier = ACADEMY_TIERS[os.academyTier] || ACADEMY_TIERS.none;
  const curYear = world.meta?.currentYear || 2025;
  const foundedYear = os.foundedYear || world.meta?.startYear || curYear;
  const isFirstSeason = curYear <= foundedYear;
  let max = 0;
  if (tier.maxProspects > 0) {
    max = isFirstSeason ? 5 : (os.academyTier === 'elite' ? 3 : 2);
  }
  const used = Math.max(0, Number(os.academyScoutsUsed) || 0);
  const trialCost = isFirstSeason ? Math.max(2, Math.round(eco.baseOps * 0.02)) : Math.max(4, Math.round(eco.baseOps * 0.04));
  return {
    max,
    used,
    remaining: Math.max(0, max - used),
    isFirstSeason,
    trialCost,
  };
}

const KNOWN_ACADEMY_CLUB_PATTERNS = [
  { tag: 'GRF', alwaysPro: true, re: /\bGriffin\b|\bGRF\b/i },
  { tag: 'YM', alwaysPro: true, re: /Young\s*Miracles|\bYM\b/i },
  { tag: 'EEW', alwaysPro: true, re: /Ever8\s*Winners|\bEEW\b/i },
  { tag: 'T1', re: /\bT1\b|SK\s*Telecom|\bSKT\b/i },
  { tag: 'SKT', re: /SK\s*Telecom|\bSKT\b/i },
  { tag: 'IG', re: /Invictus\s*Gaming|\biG\b|\bIG\.Y\b/i },
  { tag: 'WE', re: /Team\s*WE|\bWE\b|WE三代青训|WE\.A/i },
  { tag: 'EDG', re: /EDward\s*Gaming|\bEDG\b|EDG\.Y/i },
  { tag: 'RNG', re: /Royal\s*Never\s*Give\s*Up|\bRNG\b|\bRYL\b/i },
  { tag: 'GEN', re: /Gen\.G|\bGEN\b|Samsung\s*Galaxy|\bSSG\b/i },
  { tag: 'SSG', re: /Samsung\s*Galaxy|\bSSG\b/i },
  { tag: 'DK', re: /DAMWON|\bDWG\b|\bDK\b/i },
  { tag: 'KT', re: /kt\s*Rolster|\bKT\b/i },
  { tag: 'DRX', re: /\bDRX\b|Kingzone|\bKZ\b|Longzhu/i },
  { tag: 'HLE', re: /Hanwha\s*Life|\bHLE\b|\bROX\b/i },
  { tag: 'FPX', re: /FunPlus\s*Phoenix|\bFPX\b|FPB/i },
  { tag: 'TES', re: /Top\s*Esports|\bTES\b|\bTOP\b/i },
  { tag: 'JDG', re: /JD\s*Gaming|\bJDG\b|JDM/i },
  { tag: 'BLG', re: /Bilibili\s*Gaming|\bBLG\b|BLG\.J/i },
  { tag: 'SN', re: /\bSuning\b|\bSN\b|\bSNG\b/i },
  { tag: 'WBG', re: /Weibo\s*Gaming|\bWBG\b/i },
  { tag: 'LNG', re: /\bLNG\b|\bSnake\b/i },
  { tag: 'OMG', re: /\bOMG\b|OMD/i },
  { tag: 'LGD', re: /\bLGD\b/i },
];

/**
 * 10b. 构建别队青训/二队归属锁定表：已在其他现役俱乐部青训营或二队效力的历史新秀，绝不作为无主白捡苗子出现！
 */
export function buildLeagueAcademyBindings(world, rookieClasses = null, db = null) {
  const bindings = {};
  if (!world || !rookieClasses) return bindings;
  const curYear = world.meta?.currentYear || 2025;
  const nextSid = seasonNumToId((world.meta?.currentSeasonNum || 15) + 1);
  const curSid = world.meta?.currentSeason || seasonNumToId(world.meta?.currentSeasonNum || 15);
  const userTag = String(world.meta?.userClubTag || '').toUpperCase();
  const clubs = world.clubs || {};
  const pool = [
    ...(rookieClasses?.classes?.[nextSid] || []),
    ...(rookieClasses?.classes?.[curSid] || []),
  ];

  for (const r of pool) {
    const rk = String(r.key || r.id || '').toLowerCase();
    if (!rk || bindings[rk]) continue;
    const dbP = db?.people?.[r.key] || db?.people?.[rk] || null;
    // 读取「曾用与现用ID」完整履历段（前 720 字，覆盖主播改ID后的真实战队签约时间线！）
    const bioHead = `${r.trait || ''}\n${String(dbP?.summary || '').slice(0, 720)}`;
    const clauses = bioHead.split(/[\n；;，,]+/);
    for (const cl of clauses) {
      if (bindings[rk]) break;
      // 仅检查明确提及「加入/加盟/效力/青训/二队/出道」的履历片段
      if (!/(加入|加盟|效力|青训|二队|出道|升入|战队)/.test(cl)) continue;
      // 若片段里标注了起始年份，仅当年份 <= curYear（当年或更早已被别队签入青训/二队）才锁定！
      const yrM = cl.match(/(20\d{2})/);
      if (yrM && Number(yrM[1]) > curYear) continue;
      for (const pat of KNOWN_ACADEMY_CLUB_PATTERNS) {
        if (pat.re.test(cl) && pat.tag !== userTag && (clubs[pat.tag] || pat.alwaysPro)) {
          bindings[rk] = pat.tag;
          break;
        }
      }
    }
  }

  // 2) 同赛区排名前 5 的豪门 AI 俱乐部每季额外各自锁定 1 名高潜自由新秀进入自家二队，避免玩家一家把所有 S 级未来超巨打包白嫖！
  const reg = String(world.meta?.userRegion || 'LPL').toUpperCase();
  const topAiClubs = Object.values(clubs)
    .filter((c) => c.region === reg && c.tag !== userTag)
    .sort((a, b) => getClubAverageOvr(world, b.tag) - getClubAverageOvr(world, a.tag))
    .slice(0, 5);
  const rng = makeEraRng((world.meta?.rngState || 99) + curYear * 733);
  const unboundStars = pool
    .filter((r) => !bindings[String(r.key || r.id || '').toLowerCase()] && (Number(r.potential || r.peakOvr) || 80) >= 90);
  for (let i = 0; i < Math.min(topAiClubs.length, Math.max(0, unboundStars.length - 2)); i++) {
    const pickIdx = Math.floor(rng() * unboundStars.length);
    const chosen = unboundStars.splice(pickIdx, 1)[0];
    if (chosen) bindings[String(chosen.key || chosen.id || '').toLowerCase()] = `${topAiClubs[i].tag}二队`;
  }

  return bindings;
}

/**
 * 10c. 轻量 5 人二队/青训营：按【可选位置】试训 3 名候选人（严控每季次数 + 零重复 + 排除别队青训/二队已签选手 + 真实难度曲线）
 */
export function scoutAcademyProspects(world, rookieClasses = null, { role = 'ANY', db = null } = {}) {
  const os = world?.ownerState;
  if (!os) return { ok: false, reason: 'NO_OWNER_STATE' };
  const tier = ACADEMY_TIERS[os.academyTier] || ACADEMY_TIERS.none;
  if (tier.maxProspects <= 0) {
    return { ok: false, reason: 'ACADEMY_DISABLED', message: '请先把「青训投入」调至常规或顶级造血工厂，才能派出球探试训新秀' };
  }

  const quota = getAcademyScoutQuota(world);
  if (quota.remaining <= 0) {
    return {
      ok: false,
      reason: 'QUOTA_EXHAUSTED',
      message: `本赛季球探试训次数已用完（${quota.used}/${quota.max} 次），下赛季休赛期将刷新新额度！`,
    };
  }

  const targetRole = ROLES.includes(String(role || '').toUpperCase()) ? String(role).toUpperCase() : 'ANY';
  const nextYear = (world.meta.currentYear || 2025) + 1;
  const curYear = world.meta.currentYear || 2025;
  const nextSid = seasonNumToId((world.meta.currentSeasonNum || 15) + 1);
  const curSid = world.meta.currentSeason || seasonNumToId(world.meta.currentSeasonNum || 15);
  const sn = world.meta.currentSeasonNum || 15;
  const eco = getEraEconomyProfile(sn, os.capPolicy);

  if (!world.leagueAcademyBindings || typeof world.leagueAcademyBindings !== 'object') {
    world.leagueAcademyBindings = buildLeagueAcademyBindings(world, rookieClasses, db);
  }
  const academyBindings = world.leagueAcademyBindings || {};

  // 彻底去重：同时收集 id / ign / key（修复此前 academyRoster 用 p.id 导致 Kiin 重复刷出的 bug！）
  os.scoutedSeenKeys = Array.isArray(os.scoutedSeenKeys) ? os.scoutedSeenKeys : [];
  const excludedSet = new Set();
  const addExcl = (v) => { if (v) excludedSet.add(String(v).trim().toLowerCase()); };
  for (const p of Object.values(world.players || {})) {
    addExcl(p?.key); addExcl(p?.id); addExcl(p?.ign);
  }
  for (const ap of os.academyRoster || []) {
    addExcl(ap?.key); addExcl(ap?.id); addExcl(ap?.ign);
  }
  for (const sk of os.scoutedSeenKeys) {
    addExcl(sk);
  }

  const rng = makeEraRng(
    (world.meta.rngState || 1) +
      curYear * 911 +
      (os.academyScoutsUsed || 0) * 197 +
      (targetRole === 'ANY' ? 7 : ROLES.indexOf(targetRole) * 53)
  );

  // 过滤出：未在世界出现 + 未在二队 + 本季未试训过 + 未被别队青训/二队锁定 + 符合所选位置；并按本赛区本土优先！
  const userClubReg = String(world.clubs?.[world.meta.userClubTag]?.region || world.meta.userRegion || 'LPL').toUpperCase();
  const homeNat = userClubReg === 'LCK' ? 'KR' : 'CN';
  const realPool = [
    ...(rookieClasses?.classes?.[nextSid] || []),
    ...(rookieClasses?.classes?.[curSid] || []),
  ]
    .map((r) => {
      const dbP = db?.people?.[r.key] || db?.people?.[String(r.id || '').toLowerCase()] || null;
      const nat = inferPersonNationality(dbP, r.nationality || homeNat, r.key);
      return { ...r, nationality: nat };
    })
    .filter((r) => {
      const rk = String(r.key || '').toLowerCase();
      const rid = String(r.id || r.ign || '').toLowerCase();
      if (!rid) return false;
      if (excludedSet.has(rk) || excludedSet.has(rid)) return false;
      if (academyBindings[rk] || academyBindings[rid]) return false;
      if (targetRole !== 'ANY' && r.role !== targetRole) return false;
      // LCK 青训严守纯韩传统，不招募非韩外援青训生！
      if (userClubReg === 'LCK' && isImportForClub({ nationality: r.nationality }, 'LCK')) return false;
      return true;
    });

  const isAjax = (os.advantages || []).includes('ajax_factory');
  const scoutSkillMod = ((os.attributes?.scouting || 75) - 75) * 0.008;
  // 真实概率：不再点一下就全员 96 潜力！普通青训 ~22% 刷到 S 级，顶级造血工厂 ~42%
  const sChance = Math.max(0.08, Math.min(0.68, (os.academyTier === 'elite' ? 0.42 : 0.2) + (isAjax ? 0.14 : 0) + scoutSkillMod));

  const prospects = [];
  const usedThisBatch = new Set();
  const pickLane = (i) => (targetRole !== 'ANY' ? targetRole : ROLES[(os.academyScoutsUsed + i) % ROLES.length]);

  // 槽位 1：重点考察位（本土青训优先约 75%，偶尔出现韩援/海外试训生并醒目标注外援）
  const nativePool = realPool.filter((r) => !isImportForClub({ nationality: r.nationality }, userClubReg));
  const foreignPool = realPool.filter((r) => isImportForClub({ nationality: r.nationality }, userClubReg));
  const preferForeign = userClubReg !== 'LCK' && foreignPool.length > 0 && (nativePool.length === 0 || rng() < 0.25);
  const chosenPool = preferForeign ? foreignPool : (nativePool.length ? nativePool : realPool);
  const shuffledReal = [...chosenPool].sort(() => rng() - 0.5);
  const realPick = shuffledReal.find((r) => {
    const potVal = Number(r.potential || r.peakOvr) || 82;
    if (potVal >= 90 && rng() > sChance) return false;
    return true;
  }) || shuffledReal.find((r) => (Number(r.potential || r.peakOvr) || 82) < 90);

  if (realPick) {
    const potVal = Number(realPick.potential || realPick.peakOvr) || 83;
    const baseOvr = Math.max(64, Math.min(79, (Number(realPick.debutOvr || realPick.baseOvr) || 73) - 4));
    const pot = Math.max(baseOvr + 5, Math.min(96, potVal));
    const dispIgn = realPick.id || realPick.ign || realPick.name || 'Rookie';
    const rKey = String(realPick.key || dispIgn).toLowerCase();
    usedThisBatch.add(rKey);
    usedThisBatch.add(dispIgn.toLowerCase());
    prospects.push({
      id: `aca_${rKey}_${curYear}_${os.academyScoutsUsed}`,
      key: realPick.key || `aca_${rKey}`,
      ign: dispIgn,
      name: realPick.name || dispIgn,
      role: ROLES.includes(realPick.role) ? realPick.role : pickLane(0),
      nationality: realPick.nationality || homeNat,
      age: Math.max(16, Math.min(19, realPick.birthYear ? curYear - Number(realPick.birthYear) : (Number(realPick.age) || 17))),
      ovr: baseOvr,
      potential: pot,
      signFee: Math.max(10, Math.round(eco.baseOps * (pot >= 90 ? 0.52 : 0.26))),
      salary: Math.max(4, Math.round(estimateEraPlayerSalary(baseOvr, sn, { age: 17 }) * 0.45)),
      isHistoricalRookie: true,
      debutYear: nextYear,
      note: pot >= 90 ? '★ 罕见无主 S 级历史苗子（球探重磅挖掘！）' : '无主次级联赛潜力历史新秀',
    });
  }

  // 补齐本批共 3 名候选人（本土青训生为主，避免自家青训营刷出满屋子外援！）
  const genPrefixes = userClubReg === 'LCK'
    ? ['Min', 'Jun', 'Hyun', 'Tae', 'Seo', 'Jin', 'Kuro', 'Sora', 'Woo', 'Ho']
    : ['Xiao', 'Lin', 'Chen', 'Han', 'Yue', 'Feng', 'Miao', 'Zhe', 'Bai', 'Qiu', 'Jiu', 'Ran', 'Shu', 'Hao', 'Yu', 'Ke', 'Ming', 'Sen'];
  const slotProfiles = [
    { label: '本土次级联赛尖子', ovrMin: 68, ovrSpan: 7, potMin: 80, potSpan: 9, feeMult: 0.24 },
    { label: '本土稳健青训实用型', ovrMin: 67, ovrSpan: 6, potMin: 77, potSpan: 8, feeMult: 0.16 },
    { label: '高分段路人王彩票苗子', ovrMin: 62, ovrSpan: 7, potMin: 74, potSpan: 17, feeMult: 0.12 },
  ];
  let guard = 0;
  while (prospects.length < 3 && guard < 40) {
    guard++;
    const idx = prospects.length;
    const prof = slotProfiles[idx] || slotProfiles[2];
    const lane = pickLane(idx);
    const ign = `${genPrefixes[Math.floor(rng() * genPrefixes.length)]}${Math.floor(11 + rng() * 88)}`;
    if (excludedSet.has(ign.toLowerCase()) || usedThisBatch.has(ign.toLowerCase())) continue;
    usedThisBatch.add(ign.toLowerCase());
    const ovr = Math.round(prof.ovrMin + rng() * prof.ovrSpan);
    const eliteBonus = os.academyTier === 'elite' ? 2 : 0;
    const pot = Math.min(93, Math.max(ovr + 5, Math.round(prof.potMin + rng() * prof.potSpan + eliteBonus)));
    prospects.push({
      id: `aca_gen_${ign.toLowerCase()}_${curYear}_${os.academyScoutsUsed}`,
      key: `aca_gen_${ign.toLowerCase()}_${curYear}`,
      ign,
      name: `${ign}（${prof.label}）`,
      role: lane,
      nationality: homeNat,
      age: 16 + Math.floor(rng() * 3),
      ovr,
      potential: pot,
      signFee: Math.max(5, Math.round(eco.baseOps * prof.feeMult)),
      salary: Math.max(4, Math.round(estimateEraPlayerSalary(ovr, sn, { age: 17 }) * 0.4)),
      isHistoricalRookie: false,
      debutYear: nextYear,
      note: pot >= 89 ? `🔥 ${prof.label}（球探评估具备高潜天赋！）` : prof.label,
    });
  }

  // 扣减 1 次试训额度与少量差旅试训费（现金不足时拒绝对冲免费漏洞），并把这 3 人加入已见名单防止重复刷出！
  if (quota.trialCost > 0 && os.cash < quota.trialCost) {
    return {
      ok: false,
      reason: 'INSUFFICIENT_CASH',
      message: `⚠️ 俱乐部公账余额不足（需 ${quota.trialCost} 万球探差旅试训费，当前 ${os.cash} 万），可先注资、拉赞助或申请过桥贷！`,
    };
  }
  os.academyScoutsUsed = (Number(os.academyScoutsUsed) || 0) + 1;
  if (quota.trialCost > 0) {
    os.cash -= quota.trialCost;
  }
  for (const pr of prospects) {
    if (pr.key) os.scoutedSeenKeys.push(String(pr.key).toLowerCase());
    if (pr.ign) os.scoutedSeenKeys.push(String(pr.ign).toLowerCase());
  }
  os.scoutedProspects = prospects;
  return {
    ok: true,
    prospects,
    role: targetRole,
    trialCost: quota.trialCost,
    quota: getAcademyScoutQuota(world),
    lockedRivalCount: Object.keys(academyBindings).length,
  };
}

export function signAcademyProspect(world, prospectId) {
  const os = world?.ownerState;
  if (!os) return { ok: false, reason: 'NO_OWNER_STATE' };
  if ((os.academyRoster || []).length >= 5) {
    return { ok: false, reason: 'ACADEMY_FULL', message: '二队/青训营已满（上限 5 人），请先提拔一队或挂牌出售腾出名额' };
  }
  const idx = (os.scoutedProspects || []).findIndex((p) => p.id === prospectId);
  if (idx < 0) return { ok: false, reason: 'NOT_FOUND' };
  const signFee = Number(os.scoutedProspects[idx]?.signFee) || 0;
  const ecoCap = getEraEconomyProfile(world.meta.currentSeasonNum, os.capPolicy || 'auto');
  const maxOverdraft = -Math.round((ecoCap.baseCash || 600) * 1.5);
  if (signFee > 0 && (os.cash - signFee) < maxOverdraft) {
    return {
      ok: false,
      reason: 'CREDIT_LIMIT_EXCEEDED',
      message: `⚠️ 俱乐部公账与授信额度不足（青训签约费 ${signFee} 万，当前公账 ${os.cash} 万），请先注资或融资！`,
    };
  }
  const p = os.scoutedProspects.splice(idx, 1)[0];
  os.cash -= signFee;
  os.academyRoster.push({ ...p, signedYear: world.meta.currentYear, isHomegrown: true });
  return { ok: true, prospect: p, cash: os.cash };
}

export function promoteAcademyPlayer(world, prospectId) {
  const os = world?.ownerState;
  const club = world?.clubs?.[world?.meta?.userClubTag];
  if (!os || !club) return { ok: false, reason: 'NO_STATE' };
  const idx = (os.academyRoster || []).findIndex((x) => x.id === prospectId);
  if (idx < 0) return { ok: false, reason: 'NOT_FOUND' };
  const peek = os.academyRoster[idx];
  const homeNat = club.region === 'LCK' ? 'KR' : 'CN';
  const nat = peek.nationality || inferPersonNationality(null, homeNat, peek.key || peek.ign);
  if (club.region === 'LCK' && isImportForClub({ nationality: nat }, 'LCK')) {
    return { ok: false, reason: 'LCK_NO_IMPORTS', message: '🚫 LCK 赛区坚持纯韩班传统，不可提拔非韩籍外援上一队！' };
  }
  const removed = os.academyRoster.splice(idx, 1)[0];
  const pk = removed.key || removed.id;
  world.players[pk] = {
    key: pk,
    id: removed.ign,
    ign: removed.ign,
    name: removed.name || removed.ign,
    role: removed.role,
    nationality: nat,
    age: removed.age || 18,
    ovr: removed.ovr,
    potential: removed.potential,
    clubTag: club.tag,
    retired: false,
    morale: 1,
    condition: 90,
    contractYears: 3,
    yearsAtClub: 3, // 自家青训自动享受功勋工资帽减免！
    isHomegrown: true,
    salary: removed.salary,
    careerTitles: 0,
    isGeneratedRookie: !removed.isHistoricalRookie,
    signatures: [],
  };
  club.bench = club.bench || [];
  let importWarning = '';
  const slotEmpty = !club.roster[removed.role] || !world.players[club.roster[removed.role]];
  const canStartByImport = canClubSignPlayerByImportRule(world, club, world.players[pk], removed.role);
  if (slotEmpty && canStartByImport) {
    club.roster[removed.role] = pk;
  } else {
    club.bench.unshift(pk);
    if (slotEmpty && !canStartByImport) {
      importWarning = `⚠️ 首发外援已达上限（${getClubImportLimit(club.region)}人），外援 ${removed.ign}[${nat}] 已暂入替补席，需换下现有外援才可同时首发！`;
    }
  }
  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'ACADEMY_PROMOTED',
    title: `${club.tag} 官宣提拔二队新星「${removed.ign}」上一队！`,
    detail: `自家青训苗子（${ROLE_CN[removed.role] || removed.role} · ${nat} · 战力 ${removed.ovr} / 潜力 ${removed.potential}）正式升入一队大名单，且享受自家青训工资帽减免条款！`,
  });
  applyOwnerActionGrowth(world, 'academy', { bonus: (removed.potential || 80) >= 90 });
  if ((removed.potential || 80) >= 90) {
    grantIdentityHonorGrowth(world, { target: 'owner', honorType: 'academy_gold' });
  }
  return { ok: true, playerKey: pk, player: world.players[pk], placedInStarter: club.roster[removed.role] === pk, importWarning };
}

export function sellAcademyPlayer(world, prospectId) {
  const os = world?.ownerState;
  if (!os) return { ok: false, reason: 'NO_STATE' };
  const idx = (os.academyRoster || []).findIndex((p) => p.id === prospectId);
  if (idx < 0) return { ok: false, reason: 'NOT_FOUND' };
  const p = os.academyRoster.splice(idx, 1)[0];
  const eco = getEraEconomyProfile(world.meta.currentSeasonNum, os.capPolicy);
  const scoutSaleMod = 1 + Math.max(-0.15, Math.min(0.25, ((os.attributes?.scouting || 75) - 75) * 0.008));
  const salePrice = Math.max(25, Math.round(eco.baseOps * (p.potential >= 90 ? 1.85 : p.ovr >= 78 ? 1.15 : 0.65) * scoutSaleMod));
  os.cash += salePrice;
  os.seasonTransferIncome = (os.seasonTransferIncome || 0) + salePrice;
  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'ACADEMY_SOLD',
    title: `${world.meta.userClubTag} 青训造血变现：${salePrice} 万售出「${p.ign}」`,
    detail: `俱乐部将二队高潜新秀 ${p.ign}（潜力 ${p.potential}）高价售往外部战队，净回笼转会资金 ${salePrice} 万 RMB！`,
  });
  return { ok: true, soldName: p.ign, salePrice, cash: os.cash };
}

/**
 * 11. 老板直接买断挖墙脚 / 签约自由人（支持 Story-First 正文谈成价格覆盖！）
 */
export function estimateBuyoutFee(world, playerKey) {
  const p = world?.players?.[playerKey];
  if (!p) return 0;
  const sn = world.meta.currentSeasonNum || 15;
  const sal = Number(p.salary) || estimateEraPlayerSalary(p.ovr, sn);
  if (!p.clubTag) return 0; // 自由人零买断费
  const years = Math.max(1, Number(p.contractYears) || 1);
  const starMult = p.ovr >= 91 ? 1.65 : p.ovr >= 85 ? 1.35 : 1.1;
  return Math.round(sal * years * starMult);
}

export function poachOrSignPlayerAsOwner(world, playerKey, { storyNegotiatedFee = null, storyNegotiatedSalary = null } = {}) {
  const os = world?.ownerState;
  const club = world?.clubs?.[world?.meta?.userClubTag];
  const p = world?.players?.[playerKey];
  if (!os || !club || !p) return { ok: false, reason: 'INVALID_ARGS' };
  if (p.retired) return { ok: false, reason: 'PLAYER_RETIRED', message: `${p.id || p.ign} 已退役，请先通过「名宿劝说复出」令其重返自由市场后再签约！` };
  if (p.clubTag === club.tag) return { ok: false, reason: 'ALREADY_IN_CLUB' };
  if (club.region === 'LCK' && isImportForClub(p, 'LCK')) {
    return { ok: false, reason: 'LCK_NO_IMPORTS', message: `🚫 LCK 赛区坚持纯韩班传统，不可签约非韩籍外援 ${p.id || p.ign}！` };
  }

  const fromTag = p.clubTag;
  const defaultFee = estimateBuyoutFee(world, playerKey);
  const negDiscount = Math.max(0.88, Math.min(1.12, 1 - ((os.attributes?.negotiation || 75) - 75) * 0.006));
  const tycoonBuyoutMod = (os.advantages || []).includes('tycoon_aura') ? 0.92 : 1.0;
  const hasNegFee =
    storyNegotiatedFee !== null &&
    storyNegotiatedFee !== undefined &&
    storyNegotiatedFee !== '' &&
    Number.isFinite(Number(storyNegotiatedFee)) &&
    Number(storyNegotiatedFee) >= 0;
  const buyoutFee = hasNegFee
    ? Number(storyNegotiatedFee)
    : Math.round(defaultFee * negDiscount * tycoonBuyoutMod);
  const pieBonus = (os.advantages || []).includes('pie_master') ? 0.9 : 1.0;
  const stingyPenalty = (os.weaknesses || []).includes('stingy') ? 1.08 : 1.0;
  const baseSal = Number(p.salary) || estimateEraPlayerSalary(p.ovr, world.meta.currentSeasonNum);
  const hasNegSal =
    storyNegotiatedSalary !== null &&
    storyNegotiatedSalary !== undefined &&
    storyNegotiatedSalary !== '' &&
    Number.isFinite(Number(storyNegotiatedSalary)) &&
    Number(storyNegotiatedSalary) >= 0;
  const annualSalary = hasNegSal
    ? Number(storyNegotiatedSalary)
    : Math.max(5, Math.round(baseSal * pieBonus * stingyPenalty * negDiscount));
  const ecoCap = getEraEconomyProfile(world.meta.currentSeasonNum, os.capPolicy || 'auto');
  const maxOverdraft = -Math.round((ecoCap.baseCash || 600) * 1.5);
  if (buyoutFee > 0 && (os.cash - buyoutFee) < maxOverdraft) {
    return {
      ok: false,
      reason: 'CREDIT_LIMIT_EXCEEDED',
      message: `⚠️ 俱乐部公账与授信额度不足（买断需 ${buyoutFee} 万，当前公账 ${os.cash} 万），请先申请过桥贷、股权融资或老板注资！`,
    };
  }

  // 从原俱乐部移除（如在首发则用替补顶上）
  if (fromTag && world.clubs[fromTag]) {
    const oldClub = world.clubs[fromTag];
    oldClub.bench = (oldClub.bench || []).filter((k) => k !== playerKey);
    for (const lane of ROLES) {
      if (oldClub.roster[lane] === playerKey) {
        oldClub.roster[lane] = null;
        const subIdx = oldClub.bench.findIndex((k) => world.players[k]?.role === lane && canClubSignPlayerByImportRule(world, oldClub, world.players[k], lane));
        if (subIdx >= 0) {
          oldClub.roster[lane] = oldClub.bench.splice(subIdx, 1)[0];
        } else {
          const anySubIdx = oldClub.bench.findIndex((k) => world.players[k] && canClubSignPlayerByImportRule(world, oldClub, world.players[k], lane));
          if (anySubIdx >= 0) {
            oldClub.roster[lane] = oldClub.bench.splice(anySubIdx, 1)[0];
          } else {
            // 从自由池紧急补位
            const faIdx = world.freeAgents.findIndex((k) => world.players[k]?.role === lane && canClubSignPlayerByImportRule(world, oldClub, world.players[k], lane));
            if (faIdx >= 0) {
              const npk = world.freeAgents.splice(faIdx, 1)[0];
              world.players[npk].clubTag = fromTag;
              oldClub.roster[lane] = npk;
            }
          }
        }
      }
    }
  } else {
    world.freeAgents = (world.freeAgents || []).filter((k) => k !== playerKey);
  }

  p.clubTag = club.tag;
  p.salary = annualSalary;
  p.contractYears = 2;
  p.yearsAtClub = 0;
  if (hasNegSal) p.storyNegotiatedSalaryLocked = true;
  club.bench = club.bench || [];
  let importWarning = '';
  const slotEmpty = !club.roster[p.role] || !world.players[club.roster[p.role]];
  const canStartByImport = canClubSignPlayerByImportRule(world, club, p, p.role);
  if (slotEmpty && canStartByImport) {
    club.roster[p.role] = playerKey;
  } else if (!Object.values(club.roster || {}).includes(playerKey) && !club.bench.includes(playerKey)) {
    club.bench.unshift(playerKey);
    if (slotEmpty && !canStartByImport) {
      importWarning = `⚠️ 首发外援已满（${getClubImportLimit(club.region)}人），外援 ${p.id || p.ign} 已暂入替补席，需换下现有外援才可同时首发！`;
    }
  }
  os.cash -= buyoutFee;

  const pDisp = p.id || p.ign || playerKey;
  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'OWNER_TRANSFER',
    title: fromTag
      ? `重磅挖角！${club.tag} 豪掷 ${buyoutFee} 万买断签下 ${fromTag} ${pDisp}`
      : `${club.tag} 官宣签下自由人 ${pDisp}（年薪 ${annualSalary} 万）`,
    detail: `${world.meta.userName} 拍板敲定重磅引援，${pDisp}（${ROLE_CN[p.role] || p.role} · 战力 ${p.ovr}）正式加盟 ${club.tag}！`,
  });
  applyOwnerActionGrowth(world, 'transfer', { bonus: (p.ovr || 75) >= 88 });

  return { ok: true, player: p, fromTag, buyoutFee, annualSalary, cash: os.cash, importWarning };
}

/**
 * 12. 借贷豪赌 / 股权融资 / 突发公关危机（开卡车/冲官博/罚款）
 */
export function takeBridgeLoan(world, amount = null) {
  const os = world?.ownerState;
  if (!os || os.identityType !== 'owner') return { ok: false, reason: 'OWNER_ONLY', message: '只有俱乐部真老板才能签署过桥借贷，打工经理请向老板申请预算' };
  const eco = getEraEconomyProfile(world.meta.currentSeasonNum, os.capPolicy);
  const activeLoans = (os.loans || []).filter((l) => (Number(l.remaining) || 0) > 0);
  const totalDebt = activeLoans.reduce((sum, l) => sum + (Number(l.remaining) || 0), 0);
  const maxDebtCap = Math.round((eco.baseCash || 600) * 1.5);
  const loanAmt = Math.max(50, Math.round(toSafeNum(amount, eco.baseCash * 0.45, 1)));
  if (activeLoans.length >= 2 || (totalDebt + loanAmt) > maxDebtCap) {
    return {
      ok: false,
      reason: 'LOAN_LIMIT_REACHED',
      message: `⚠️ 银行授信已达上限（在途过桥贷 ${activeLoans.length}/2 笔，当前总负债 ${totalDebt} 万 / 上限 ${maxDebtCap} 万），请先偿还旧债、股权融资或老板私账注资！`,
    };
  }
  const capRateDelta = ((os.attributes?.capital || 75) - 75) * 0.0025;
  const rate = Math.max(0.08, Math.min(0.28, ((os.weaknesses || []).includes('gambler') ? 0.21 : 0.18) - capRateDelta));
  os.loans.push({
    id: `loan_${world.meta.currentYear}_${Date.now()}`,
    label: `${world.meta.currentYear} 应急过桥贷（年息 ${Math.round(rate * 100)}%）`,
    principal: loanAmt,
    remaining: loanAmt,
    interestRate: rate,
    seasonsLeft: 2,
  });
  os.cash += loanAmt;
  return { ok: true, loanAmt, rate, cash: os.cash };
}

export function raiseEquityFinancing(world) {
  const os = world?.ownerState;
  if (!os || os.identityType !== 'owner') return { ok: false, reason: 'OWNER_ONLY' };
  if ((os.equityPct || 0) <= 35) {
    return { ok: false, reason: 'MIN_EQUITY', message: '你当前持股已逼近控股权红线（≤35%），再卖股权将失去俱乐部控制权！' };
  }
  const eco = getEraEconomyProfile(world.meta.currentSeasonNum, os.capPolicy);
  const capValMod = 1 + Math.max(-0.15, Math.min(0.25, ((os.attributes?.capital || 75) - 75) * 0.01));
  const raised = Math.round(eco.baseCash * 0.75 * capValMod);
  os.equityPct = Math.max(20, (os.equityPct || 85) - 15);
  os.cash += raised;
  os.boardTrust = Math.max(40, (os.boardTrust || 80) - 8);
  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'EQUITY_FINANCING',
    title: `${world.meta.userClubTag} 完成新一轮战略融资 +${raised} 万`,
    detail: `${world.meta.userName} 出让 15% 股权引入外部资方注资（当前持股 ${os.equityPct}%），缓解俱乐部现金流压力。`,
  });
  return { ok: true, raised, equityPct: os.equityPct, cash: os.cash };
}

export function checkAndSpawnPrCrisis(world) {
  const os = world?.ownerState;
  const club = world?.clubs?.[world?.meta?.userClubTag];
  if (!os || !club) return null;
  if ((os.activeCrises || []).length >= 2) return null;
  const eco = getEraEconomyProfile(world.meta.currentSeasonNum, os.capPolicy);
  const isControversial = (os.weaknesses || []).includes('controversy_magnet');
  const prAttrMod = Math.max(0.75, Math.min(1.2, 1 - ((os.attributes?.pr || 75) - 75) * 0.008));
  const prDiscount = ((os.advantages || []).includes('pr_firefighter') ? 0.65 : 1.0) * prAttrMod;

  // 连败 >= 2 或粉丝满意度 < 42 触发开卡车/冲官博危机
  if ((club.streak <= -2) || (os.fanApproval < 42) || (isControversial && club.streak <= -1)) {
    const crisis = {
      id: `pr_${world.meta.currentYear}_${Date.now()}`,
      type: 'TRUCK_PROTEST',
      title: '🚚 粉丝在基地门口开卡车 & 官博沦陷！',
      desc: `因近期战绩低迷，愤怒粉丝租下 LED 应援卡车堵在 ${club.tag} 基地门口要求管理层下台、换教练，赞助商也发来关切函！`,
      suppressCost: Math.max(15, Math.round(eco.baseOps * 0.35 * prDiscount)),
      fanHitIfIgnore: 12,
    };
    os.activeCrises.push(crisis);
    return crisis;
  }
  return null;
}

export function resolvePrCrisis(world, crisisId, action = 'suppress') {
  const os = world?.ownerState;
  if (!os) return { ok: false, reason: 'NO_OWNER_STATE' };
  const idx = (os.activeCrises || []).findIndex((c) => c.id === crisisId);
  if (idx < 0) return { ok: false, reason: 'NOT_FOUND' };
  const crisis = os.activeCrises.splice(idx, 1)[0];
  if (action === 'suppress') {
    os.cash -= crisis.suppressCost;
    os.seasonPrSpent = (os.seasonPrSpent || 0) + crisis.suppressCost;
    os.fanApproval = Math.min(100, (os.fanApproval || 70) + 6);
    return { ok: true, action, cost: crisis.suppressCost, crisis };
  }
  if (action === 'apologize') {
    os.fanApproval = Math.max(10, (os.fanApproval || 70) - Math.round(crisis.fanHitIfIgnore * 0.45));
    return { ok: true, action, cost: 0, crisis };
  }
  // 'story'：交由酒馆正文亲自化解！
  os.fanApproval = Math.min(100, (os.fanApproval || 70) + 4);
  return { ok: true, action: 'story', cost: 0, crisis };
}

/**
 * 13. VIP 包厢越权钦点首发 + 纯老板关键战判定 + 普通场快进周报
 */
export function ownerForceStarterOverride(world, benchPlayerKey) {
  const os = world?.ownerState;
  const club = world?.clubs?.[world?.meta?.userClubTag];
  const bp = world?.players?.[benchPlayerKey];
  if (!os || !club || !bp) return { ok: false, reason: 'INVALID_ARGS' };
  const lane = bp.role;
  const oldStarterKey = club.roster[lane];
  if (oldStarterKey === benchPlayerKey) return { ok: false, reason: 'ALREADY_STARTER' };
  if (!canClubSignPlayerByImportRule(world, club, bp, lane)) {
    const limit = getClubImportLimit(club.region);
    return {
      ok: false,
      reason: 'IMPORT_LIMIT_EXCEEDED',
      message: club.region === 'LCK'
        ? `🚫 联盟红线：LCK 不可上场非韩籍外援！`
        : `🚫 联盟红线：${club.region} 首发最多同时上场 ${limit} 名外援，即便老板越权也无法违规注册超过 ${limit} 名外援！`,
    };
  }
  club.bench = (club.bench || []).filter((k) => k !== benchPlayerKey);
  if (oldStarterKey) club.bench.unshift(oldStarterKey);
  club.roster[lane] = benchPlayerKey;
  os.vipOverridesThisSplit = (os.vipOverridesThisSplit || 0) + 1;

  let trustDrop = 0;
  if (os.coachMode === 'hired' && os.hiredCoach) {
    const isIron = (os.advantages || []).includes('iron_boss');
    const prestigeBuffer = Math.max(-2, Math.min(3, Math.round(((os.attributes?.prestige || 75) - 75) / 6)));
    trustDrop = Math.max(2, (isIron ? 4 : 9) - prestigeBuffer);
    os.hiredCoach.trust = Math.max(10, (os.hiredCoach.trust || 78) - trustDrop);
  }
  return {
    ok: true,
    starterIgn: bp.id || bp.ign || benchPlayerKey,
    benchedIgn: world.players[oldStarterKey]?.id || world.players[oldStarterKey]?.ign || '原首发',
    lane,
    trustDrop,
    coachTrust: os.hiredCoach?.trust ?? null,
  };
}

/**
 * 判定该场比赛对纯老板是否属于“关键战”（强同步正文）还是“普通弱队场”（可自选快进）
 */
export function isKeyMatchForOwner(world, match) {
  if (!world || !match) return true;
  if (match.stage !== 'regular') return true; // 季后赛/MSI/世界赛全部强同步
  if (match.week <= 1) return true; // 揭幕战强同步
  const club = world.clubs?.[world.meta.userClubTag];
  if (club && club.streak <= -2) return true; // 连败危机强同步
  const oppTag = match.blueTag === world.meta.userClubTag ? match.redTag : match.blueTag;
  const standings = getRegionStandings(world, world.meta.userRegion);
  const oppRank = standings.findIndex((s) => s.tag === oppTag) + 1;
  if (oppRank > 0 && oppRank <= 4) return true; // 强强对话/前四卡位战强同步
  const oppAvg = getClubAverageOvr(world, oppTag);
  if (oppAvg >= 86) return true; // 顶级豪门德比强同步
  return false;
}

/**
 * 纯老板 VIP 包厢快进普通场（由雇佣的主教练按真实六维带队自动打，遇到下一场关键战或赛段结束自动停下！）
 */
export function simulateOwnerOrdinaryMatches(world, { maxSkip = 3 } = {}) {
  const os = world?.ownerState;
  const club = world?.clubs?.[world?.meta?.userClubTag];
  if (!os || !club) return { ok: false, reason: 'NO_OWNER_STATE' };
  const missingRoles = getClubRosterMissingRoles(world, club.tag);
  if (missingRoles.length > 0) {
    return {
      ok: false,
      reason: 'INCOMPLETE_ROSTER',
      missingRoles,
      message: `首发 5 人尚未凑齐（缺少：${missingRoles.map((r) => ROLE_CN[r] || r).join('、')}），请先签满 5 人再开赛！`,
    };
  }
  const impCheck = getClubImportRuleStatus(world, club.tag);
  if (!impCheck.ok) {
    return { ok: false, reason: 'IMPORT_LIMIT_EXCEEDED', importStatus: impCheck, message: impCheck.message };
  }
  if (resolveMatchDayControlMode(world) !== 'vip_box') {
    return { ok: false, reason: 'NOT_VIP_BOX', message: '当前处于亲自上场或兼任主教练模式，请正常进入比赛日逐场执教/操作' };
  }

  const rng = makeEraRng((world.meta.rngState || 100) + Date.now() % 99991);
  const coachDims = ['draft', 'macro', 'adapt', 'morale', 'scouting', 'composure'];
  const coachAvg = os.hiredCoach?.attributes
    ? coachDims.reduce((a, k) => a + toSafeNum(os.hiredCoach.attributes[k], 75, 1), 0) / 6
    : 75;
  const coachBonus = (coachAvg - 76) * 0.25;
  const facBonus = (FACILITY_TIERS[os.facilityTier]?.conditionBonus || 0) * 0.2;

  const playedMatches = [];
  let stopReason = 'MAX_SKIP_REACHED';

  for (const m of world.schedule || []) {
    if (m.played) continue;
    if (!m.isUserMatch) {
      // 同步自动推进 AI 队比赛
      const bAvg = getClubAverageOvr(world, m.blueTag);
      const rAvg = getClubAverageOvr(world, m.redTag);
      const need = m.bo === 'BO5' ? 3 : m.bo === 'BO1' ? 1 : 2;
      let bw = 0; let rw = 0;
      while (bw < need && rw < need) {
        if ((bAvg - rAvg) + (rng() - 0.5) * 10 >= 0) bw++; else rw++;
      }
      const wTag = bw > rw ? m.blueTag : m.redTag;
      const lTag = wTag === m.blueTag ? m.redTag : m.blueTag;
      m.played = true; m.winnerTag = wTag; m.scoreText = `${bw}:${rw}`;
      if (world.clubs[wTag]) { world.clubs[wTag].wins++; world.clubs[wTag].gameWins += Math.max(bw, rw); world.clubs[wTag].gameLosses += Math.min(bw, rw); world.clubs[wTag].streak = world.clubs[wTag].streak >= 0 ? world.clubs[wTag].streak + 1 : 1; }
      if (world.clubs[lTag]) { world.clubs[lTag].losses++; world.clubs[lTag].gameWins += Math.min(bw, rw); world.clubs[lTag].gameLosses += Math.max(bw, rw); world.clubs[lTag].streak = world.clubs[lTag].streak <= 0 ? world.clubs[lTag].streak - 1 : -1; }
      continue;
    }

    // 遇到玩家自己的比赛：若已是关键战，先停下！
    if (isKeyMatchForOwner(world, m)) {
      stopReason = 'KEY_MATCH_AHEAD';
      break;
    }
    if (playedMatches.length >= maxSkip) {
      stopReason = 'MAX_SKIP_REACHED';
      break;
    }

    // 由雇佣主教练按六维带队自动打完普通场
    const isBlue = m.blueTag === club.tag;
    const oppTag = isBlue ? m.redTag : m.blueTag;
    const myPower = getClubAverageOvr(world, club.tag) + coachBonus + facBonus;
    const oppPower = getClubAverageOvr(world, oppTag);
    const need = m.bo === 'BO5' ? 3 : m.bo === 'BO1' ? 1 : 2;
    let myW = 0; let oppW = 0;
    while (myW < need && oppW < need) {
      if ((myPower - oppPower) + (rng() - 0.5) * 11 >= 0) myW++; else oppW++;
    }
    const won = myW > oppW;
    const bw = isBlue ? myW : oppW;
    const rw = isBlue ? oppW : myW;
    m.played = true;
    m.winnerTag = won ? club.tag : oppTag;
    m.scoreText = `${bw}:${rw}`;
    world.meta.week = Math.max(world.meta.week || 1, m.week || 1);

    if (won) {
      club.wins++; club.gameWins += myW; club.gameLosses += oppW;
      club.streak = club.streak >= 0 ? club.streak + 1 : 1;
      os.fanApproval = Math.min(100, (os.fanApproval || 70) + 2);
      if (os.hiredCoach) os.hiredCoach.trust = Math.min(100, (os.hiredCoach.trust || 75) + 2);
    } else {
      club.losses++; club.gameWins += myW; club.gameLosses += oppW;
      club.streak = club.streak <= 0 ? club.streak - 1 : -1;
      os.fanApproval = Math.max(10, (os.fanApproval || 70) - 4);
      if (os.hiredCoach) os.hiredCoach.trust = Math.max(10, (os.hiredCoach.trust || 75) - 5);
    }
    const oppClub = world.clubs[oppTag];
    if (oppClub) {
      if (won) { oppClub.losses++; oppClub.gameWins += oppW; oppClub.gameLosses += myW; oppClub.streak = oppClub.streak <= 0 ? oppClub.streak - 1 : -1; }
      else { oppClub.wins++; oppClub.gameWins += oppW; oppClub.gameLosses += myW; oppClub.streak = oppClub.streak >= 0 ? oppClub.streak + 1 : 1; }
    }

    playedMatches.push({
      id: m.id,
      dateStr: m.dateStr,
      roundName: m.roundName,
      oppTag,
      won,
      scoreText: `${myW}:${oppW}`,
      coachName: os.hiredCoach?.name || club.coachName,
    });

    const spawnedCrisis = checkAndSpawnPrCrisis(world);
    if (spawnedCrisis) {
      stopReason = 'PR_CRISIS_TRIGGERED';
      break;
    }
  }

  return {
    ok: true,
    playedMatches,
    stopReason,
    clubRecord: `${club.wins}-${club.losses}`,
    activeCrises: os.activeCrises || [],
  };
}

/**
 * 14. 休赛期年度经营大结算（五收五支实际入账、赞助对赌结算、贷款本息、奢侈税、二队成长、破产/GM下课校验）
 */
export function settleOwnerSeasonFinance(world) {
  const os = world?.ownerState;
  if (!os) return null;
  const preview = previewSeasonCashflow(world);
  if (!preview) return null;

  // 赞助对赌尾款 & 奖惩结算
  let sponsorBalance = 0;
  const sponsorLogs = [];
  for (const sp of os.sponsors || []) {
    const remainingBase = (sp.baseFee || 0) - (sp.upfrontPaid || 0);
    const achieved = preview.rank <= (sp.targetRank || 6);
    const delta = achieved ? (sp.bonusFee || 0) : -(sp.penaltyFee || 0);
    const net = remainingBase + delta;
    sponsorBalance += net;
    sponsorLogs.push(`${sp.brand}：${achieved ? `达成「${sp.targetDesc}」获对赌奖金 +${sp.bonusFee} 万` : `未达「${sp.targetDesc}」被扣违约金 -${sp.penaltyFee} 万`}（尾款净入 ${net >= 0 ? '+' : ''}${net} 万）`);
  }

  // 扣减本季阶段模拟中已提前入账的流水，彻底杜绝年度大结算双重计费！
  const preInc = Math.max(0, Number(os.seasonPreSettledIncome) || 0);
  const preExp = Math.max(0, Number(os.seasonPreSettledExpense) || 0);
  const remainMedia = Math.max(0, preview.income.mediaAndArena - preInc);
  const rawAnnualExpense = preview.expense.payroll + preview.expense.facilityOps + preview.expense.academyOps + preview.expense.loanAndTax;
  const remainExpense = Math.max(0, rawAnnualExpense - preExp);
  const totalActualIncome = sponsorBalance + remainMedia + preview.income.estPrize;
  const totalActualExpense = remainExpense;
  const netDelta = totalActualIncome - totalActualExpense;
  os.cash += netDelta;
  const hadFullSponsorsThisSeason = (os.sponsors || []).length >= 3;

  // 扣减贷款剩余期数
  for (const ln of os.loans || []) {
    if ((ln.seasonsLeft || 0) > 0 && (ln.remaining || 0) > 0) {
      const paid = Math.round(ln.remaining / ln.seasonsLeft);
      ln.remaining = Math.max(0, ln.remaining - paid);
      ln.seasonsLeft = Math.max(0, ln.seasonsLeft - 1);
    }
  }
  os.loans = (os.loans || []).filter((ln) => ln.remaining > 0 && ln.seasonsLeft > 0);

  // 二队青训年度成长
  const isAjax = (os.advantages || []).includes('ajax_factory');
  const isEliteAca = os.academyTier === 'elite';
  for (const ap of os.academyRoster || []) {
    const gain = (isEliteAca ? 3 : 2) + (isAjax ? 1 : 0);
    ap.age = (ap.age || 17) + 1;
    ap.ovr = Math.min(ap.potential || 90, (ap.ovr || 72) + gain);
  }

  // 在队选手效力年限 +1（累积触发功勋工资帽减免！）
  const club = world.clubs?.[world.meta.userClubTag];
  if (club) {
    for (const pk of [...Object.values(club.roster || {}), ...(club.bench || [])]) {
      const p = world.players[pk];
      if (p) p.yearsAtClub = (p.yearsAtClub || 0) + 1;
    }
  }

  // 爱插手赛训词条：不兼任主帅时每赛季自然损耗主教练信任 -6
  if (os.coachMode === 'hired' && os.hiredCoach && (os.weaknesses || []).includes('micromanager')) {
    os.hiredCoach.trust = Math.max(10, (os.hiredCoach.trust || 75) - 6);
  }
  // 公关操盘属性高于 75 时自然微幅修复粉丝舆情
  if ((os.attributes?.pr || 75) > 75) {
    os.fanApproval = Math.min(100, (os.fanApproval || 70) + Math.round(((os.attributes.pr - 75) / 5)));
  }

  // 老板破产预警 / GM 满意度考核
  let statusEvent = 'OK';
  if (os.identityType === 'owner') {
    if (os.cash < 0) {
      os.bankruptcyWarnings = (os.bankruptcyWarnings || 0) + 1;
      statusEvent = os.bankruptcyWarnings >= 2 ? 'BANKRUPTCY_FORCED_SALE' : 'CASHFLOW_RED_ALERT';
    } else {
      os.bankruptcyWarnings = 0;
    }
  } else {
    // GM 考核
    const trustDelta = preview.rank <= 4 ? 10 : preview.rank <= 8 ? 2 : -18;
    const cashDelta = netDelta < -preview.eco.baseOps * 2 ? -10 : 4;
    os.boardTrust = Math.max(0, Math.min(100, (os.boardTrust || 75) + trustDelta + cashDelta));
    if (os.boardTrust < 25) {
      os.gmJobStatus = 'fired_free_agent';
      statusEvent = 'GM_FIRED';
      const oldTag = world.meta.userClubTag;
      world.meta.userClubTag = null;
      for (const m of world.schedule || []) {
        if (!m.played) m.isUserMatch = false;
      }
      const reg = world.meta.userRegion || 'LPL';
      os.pendingGmOffers = Object.values(world.clubs || {})
        .filter((c) => c.region === reg && c.tag !== oldTag)
        .slice(0, 3)
        .map((c) => ({ tag: c.tag, name: c.fullName || c.name || c.tag, region: c.region, avgOvr: Math.round(getClubAverageOvr(world, c.tag)) }));
    }
  }

  const record = {
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    rank: preview.rank,
    income: totalActualIncome + (Number(os.seasonTransferIncome) || 0),
    expense: totalActualExpense,
    luxuryTax: preview.payroll.luxuryTax,
    netDelta,
    endingCash: os.cash,
    sponsorLogs,
    statusEvent,
  };
  os.ledgerHistory.push(record);
  // 多年商业赞助合约保留生效（剩余年限 -1，到期自动终止；续期合约次年全额结算！）
  os.sponsors = (os.sponsors || [])
    .map((sp) => ({
      ...sp,
      yearsLeft: Math.max(0, (Number(sp.yearsLeft ?? sp.seasons) || 1) - 1),
      upfrontPaid: 0,
    }))
    .filter((sp) => sp.yearsLeft > 0);
  // 按下赛季年份与时代物价生成新赞助邀约（避免跨年时停留在旧年份与旧物价！）
  const nextSnPreview = Math.min(25, (world.meta.currentSeasonNum || 15) + 1);
  const nextYrPreview = (world.meta.currentYear || 2025) + 1;
  const savedSn = world.meta.currentSeasonNum;
  const savedYr = world.meta.currentYear;
  world.meta.currentSeasonNum = nextSnPreview;
  world.meta.currentYear = nextYrPreview;
  world.leagueSponsorBindings = buildLeagueSponsorBindings(world);
  os.sponsorOffers = generateSponsorOffers(world);
  world.meta.currentSeasonNum = savedSn;
  world.meta.currentYear = savedYr;
  os.seasonTransferIncome = 0;
  os.seasonPrSpent = 0;
  os.seasonPreSettledIncome = 0;
  os.seasonPreSettledExpense = 0;
  os.vipOverridesThisSplit = 0;
  // 新赛季刷新：青训球探试训额度、本季已见名单 + 结算老板年度成长、商业大满贯/榜首荣誉与舒适区固化！
  os.academyScoutsUsed = 0;
  os.scoutedSeenKeys = [];
  os.scoutedProspects = [];
  world.leagueAcademyBindings = null;
  const sponsorFullAndProfit = hadFullSponsorsThisSeason && netDelta > 0;
  applyOwnerActionGrowth(world, 'season_settle', { bonus: preview.rank <= 3 || netDelta > 0 });
  if (sponsorFullAndProfit) {
    grantIdentityHonorGrowth(world, { target: 'owner', honorType: 'commercial_slam' });
  }
  if (preview.rank === 1) {
    grantIdentityHonorGrowth(world, { target: 'owner', honorType: 'league_title' });
    if (world.userCoach && (world.meta.mode === 'coach' || world.meta.activeHats?.coach)) {
      grantIdentityHonorGrowth(world, { target: 'coach', honorType: 'best_coach' });
    }
  }
  applySeasonIdentityDecline(world);

  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'OWNER_FINANCE_SETTLED',
    title: `${world.meta.currentYear} ${world.meta.userClubTag} 年度财报：${netDelta >= 0 ? `盈利 +${netDelta}` : `亏损 ${netDelta}`} 万`,
    detail: `年末现金余额 ${os.cash} 万${preview.payroll.luxuryTax > 0 ? `（缴纳超帽奢侈税 ${preview.payroll.luxuryTax} 万）` : ''}。${statusEvent === 'BANKRUPTCY_FORCED_SALE' ? '🚨 连续两季现金流爆雷，触发资本托管预警！请立刻私账注资、股权融资或出售核心止血！' : statusEvent === 'CASHFLOW_RED_ALERT' ? '⚠️ 现金流告急，需融资或卖核回血！' : statusEvent === 'GM_FIRED' ? '⚠️ 董事会不满下课，进入管理层自由市场！' : ''}`,
  });

  return record;
}

/**
 * 14b. GM 遭解雇后接手新俱乐部 Offer（兼容历史 GM 存档，杜绝死档！）
 */
export function acceptGmJobOffer(world, targetClubTag) {
  const os = world?.ownerState;
  const tag = String(targetClubTag || '').toUpperCase();
  if (!os || !world?.clubs?.[tag]) return { ok: false, reason: 'INVALID_TARGET' };
  const club = world.clubs[tag];
  world.meta.userClubTag = tag;
  world.meta.userRegion = club.region;
  os.gmJobStatus = 'employed';
  os.boardTrust = 72;
  os.pendingGmOffers = [];
  for (const m of world.schedule || []) {
    if (!m.played) m.isUserMatch = m.blueTag === tag || m.redTag === tag;
  }
  return { ok: true, clubTag: tag, region: club.region };
}

const POWERHOUSE_BRAND_TAGS = new Set([
  'T1', 'SKT', 'GEN', 'GEN.G', 'SSG', 'SSW', 'SSB', 'DK', 'DWG', 'KT', 'HLE', 'ROX',
  'EDG', 'RNG', 'IG', 'FPX', 'JDG', 'TES', 'BLG', 'WE', 'LNG', 'WBG', 'SN', 'OMG', 'G2', 'FNC',
]);

/**
 * 按「年份时代 × 赛区 × 俱乐部体量（席位基准 + 现役阵容合同估值 + 豪门品牌底蕴）」动态估算俱乐部收购/自建价格（万 RMB）
 */
export function estimateClubAcquisitionPrice(world, clubTag = null, { action = 'acquire' } = {}) {
  const sn = Math.max(1, Number(world?.meta?.currentSeasonNum) || 15);
  const eco = getEraEconomyProfile(sn, 'auto');
  const tag = String(clubTag || world?.meta?.userClubTag || '').toUpperCase();
  const club = tag && world?.clubs?.[tag] ? world.clubs[tag] : null;
  const region = String(club?.region || world?.meta?.userRegion || 'LPL').toUpperCase();

  // 1) 时代联赛席位基准价（严格贴合 S1-S3 草创 / S4-S6 烧钱 / S7-S12 联盟化巅峰 / S13-S16 寒冬回调）
  let rawSeatBase = 5400;
  let eraTierNote = 'S13–S16 寒冬回调期（席位回落）';
  if (sn <= 3) {
    rawSeatBase = 110;
    eraTierNote = 'S1–S3 草创网吧/小别墅时代';
  } else if (sn <= 6) {
    rawSeatBase = 1400;
    eraTierNote = 'S4–S6 直播资本涌入期';
  } else if (sn <= 12) {
    rawSeatBase = 9000;
    eraTierNote = 'S7–S12 联盟化天价席位巅峰期';
  }
  const regionMult = region === 'LPL' ? 1.0 : region === 'LCK' ? (sn >= 13 ? 0.94 : 0.88) : 0.68;
  const seatBase = Math.max(60, Math.round(rawSeatBase * regionMult));

  if (action === 'found') {
    const foundPrice = Math.round(seatBase * (sn <= 3 ? 1.1 : 1.0));
    return {
      action: 'found',
      clubTag: tag || 'NEW',
      region,
      seasonNum: sn,
      eraName: eco.eraName,
      eraTierNote,
      seatBase,
      rosterValue: 0,
      brandPremium: 0,
      tierLabel: '全新建队席位（空阵容）',
      totalPrice: foundPrice,
      breakdownText: `席位/建队准入 ${seatBase} 万（不含主力阵容，需另行签约/青训）`,
    };
  }

  // 2) 现役阵容合同估值（主力 5 人 + 替补席，高 OVR 巨星拉高收购总价）
  let rosterValue = 0;
  let avgOvr = 78;
  if (club) {
    avgOvr = getClubAverageOvr(world, club.tag) || 78;
    const starterKeys = ROLES.map((r) => club.roster?.[r]).filter(Boolean);
    const benchKeys = Array.isArray(club.bench) ? club.bench : [];
    for (const pk of starterKeys) {
      const p = world?.players?.[pk];
      if (!p) continue;
      const sal = estimateEraPlayerSalary(p.ovr || 78, sn, { age: p.age || 21 });
      rosterValue += Math.round(sal * 1.15);
    }
    for (const pk of benchKeys.slice(0, 4)) {
      const p = world?.players?.[pk];
      if (!p) continue;
      const sal = estimateEraPlayerSalary(p.ovr || 74, sn, { age: p.age || 20 });
      rosterValue += Math.round(sal * 0.45);
    }
  }

  // 3) 俱乐部豪门底蕴、战力层级与荣誉溢价
  const titleCount = Array.isArray(club?.titles) ? club.titles.length : 0;
  const prestige = Number(club?.prestige) || 70;
  const isLegacyPowerhouse = POWERHOUSE_BRAND_TAGS.has(tag);
  let brandMult = 0.08;
  let tierLabel = '重建 / 下游战队';
  if (avgOvr >= 89 || (isLegacyPowerhouse && avgOvr >= 85) || titleCount >= 2) {
    brandMult = 0.95 + Math.min(0.45, titleCount * 0.12 + (isLegacyPowerhouse ? 0.2 : 0));
    tierLabel = '顶级豪门';
  } else if (avgOvr >= 83 || isLegacyPowerhouse || prestige >= 80) {
    brandMult = 0.42 + (isLegacyPowerhouse ? 0.16 : 0);
    tierLabel = '季后赛劲旅';
  } else if (avgOvr >= 79) {
    brandMult = 0.20;
    tierLabel = '中游战队';
  }
  const brandPremium = Math.round(seatBase * brandMult);
  const totalPrice = Math.max(80, Math.round((seatBase + rosterValue + brandPremium) / 10) * 10);

  return {
    action: 'acquire',
    clubTag: tag,
    region,
    seasonNum: sn,
    eraName: eco.eraName,
    eraTierNote,
    seatBase,
    rosterValue,
    brandPremium,
    tierLabel,
    totalPrice,
    breakdownText: `席位基准 ${seatBase} 万 + 现役阵容估值 ${rosterValue} 万 + ${tierLabel}品牌底蕴 ${brandPremium} 万`,
  };
}

/**
 * 获取当前时代选手/教练转型老板的最低门槛（自建席位基准，彻底取代写死的 5000 万）
 */
export function getMinOwnerThresholdForEra(world) {
  return estimateClubAcquisitionPrice(world, world?.meta?.userClubTag, { action: 'found' }).totalPrice;
}

/**
 * 15. 老存档转型老板：选手/教练攒够实打实个人存款（严禁个人无门槛贷款买队！）收购现役俱乐部或自建新俱乐部
 */
export function transitionToOwnerMode(world, {
  action = 'acquire', // 'acquire' | 'found'
  targetClubTag = null,
  customClubPayload = null,
  capitalBackground = 'industrial',
  concurrentCoach = false,
  concurrentPlayer = false,
  storyInvestorApproved = false, // 仅当玩家在正文谈判拉到真实财团投资并明确落地时允许合资
  investorEquityPct = 0,
  db = null,
} = {}) {
  if (!world?.meta) return { ok: false, reason: 'NO_WORLD' };
  const resolvedTag = action === 'found'
    ? String(customClubPayload?.tag || world.meta.userClubTag || 'NEW').toUpperCase()
    : String(targetClubTag || world.meta.userClubTag || 'BLG').toUpperCase();
  const valuation = estimateClubAcquisitionPrice(world, resolvedTag, { action });
  const wealth = Number(world.userCareer?.personalWealth) || 0;
  const needCost = valuation.totalPrice;
  const gap = Math.max(0, needCost - wealth);

  if (world.userCareer) {
    world.userCareer.ownerThreshold = getMinOwnerThresholdForEra(world);
  }

  // 严禁选手/教练直接靠个人贷款 0 首付空手套白狼买俱乐部！
  if (gap > 0 && !storyInvestorApproved) {
    return {
      ok: false,
      reason: 'INSUFFICIENT_WEALTH',
      needCost,
      wealth,
      gap,
      valuation,
      message: `个人资产不足！${world.meta.currentYear}年（${world.meta.currentSeason}）${action === 'found' ? '自建新俱乐部席位' : `收购 ${resolvedTag}（${valuation.tierLabel}）`}需实缴 ${needCost} 万 RMB（${valuation.breakdownText}），你当前个人存款仅 ${wealth} 万（还差 ${gap} 万）。选手/教练严禁个人无门槛贷款买队，请继续攒钱，或在酒馆正文谈判拉入投资财团合资！`,
    };
  }

  const prevClubTag = world.meta.userClubTag;
  const prevClub = prevClubTag ? world.clubs?.[prevClubTag] : null;
  let customInfo = null;
  if (action === 'found' && customClubPayload) {
    const res = createCustomClubInWorld(world, { ...customClubPayload, db });
    if (!res.ok) return res;
    customInfo = res.club;
  } else {
    const tag = String(targetClubTag || world.meta.userClubTag || 'BLG').toUpperCase();
    if (world.clubs[tag]) {
      world.meta.userClubTag = tag;
      world.meta.userRegion = world.clubs[tag].region;
    }
  }

  // 同步更新未打赛程归属，并清理旧俱乐部残留的玩家席位与教练挂名
  const newClubTag = world.meta.userClubTag;
  for (const m of world.schedule || []) {
    if (!m.played) m.isUserMatch = m.blueTag === newClubTag || m.redTag === newClubTag;
  }
  if (prevClub && prevClub.tag !== newClubTag) {
    if (String(prevClub.coachName || '') === String(world.meta.userName || '')) {
      prevClub.coachKey = '';
      prevClub.coachName = `${prevClub.tag} 临时主教练`;
    }
  }
  const userPKey = world.meta.userPlayerKey || '__user_player__';
  if (!concurrentPlayer && prevClub) {
    prevClub.bench = (prevClub.bench || []).filter((k) => k !== userPKey);
    for (const lane of ROLES) {
      if (prevClub.roster?.[lane] === userPKey) {
        prevClub.roster[lane] = null;
        const rep = prevClub.bench.find((bk) => world.players[bk]?.role === lane && canClubSignPlayerByImportRule(world, prevClub, world.players[bk], lane))
          || prevClub.bench.find((bk) => world.players[bk] && canClubSignPlayerByImportRule(world, prevClub, world.players[bk], lane));
        if (rep) {
          prevClub.bench = prevClub.bench.filter((bk) => bk !== rep);
          prevClub.roster[lane] = rep;
        }
      }
    }
    delete world.players[userPKey];
  }

  if (world.userCareer) {
    world.userCareer.personalWealth = Math.max(0, wealth - Math.min(wealth, needCost));
    world.userCareer.careerHistory = world.userCareer.careerHistory || [];
    world.userCareer.careerHistory.push({
      year: world.meta.currentYear,
      season: world.meta.currentSeason,
      clubTag: world.meta.userClubTag,
      roleTitle: '俱乐部老板（Owner）',
      note: action === 'found'
        ? `正式注资创立全新俱乐部 ${world.meta.userClubTag}，转型电竞老板！`
        : `正式收购 ${world.meta.userClubTag} 股权入主董事会，转型俱乐部老板！`,
    });
  }

  const os = initOwnerWorldState(world, {
    identityType: 'owner',
    capitalBackground,
    concurrentCoach,
    concurrentPlayer,
    customClubInfo: customInfo,
    seatCostFinanced: 0,
    preservePersonalWealth: true,
    db,
  });
  if (storyInvestorApproved && gap > 0 && os) {
    const share = Math.max(15, Math.min(80, Number(investorEquityPct) || Math.round((gap / Math.max(1, needCost)) * 100)));
    os.equityPct = Math.max(20, 100 - share);
  }

  return { ok: true, clubTag: world.meta.userClubTag, ownerState: os, financedGap: 0, needCost, valuation };
}

/**
 * 16. 全模式通用：模拟 1 场 / 一键模拟 X 场（含后台同步推演、真实收支结算、选手与青训成长、声望/舆情更新与关键战暂停）
 */
export function simulateMatchesBatch(world, { count = 1, stopOnKeyMatch = false } = {}) {
  if (!world?.meta || !world?.clubs) return { ok: false, reason: 'NO_WORLD' };
  const club = world.clubs[world.meta.userClubTag];
  if (!club) return { ok: false, reason: 'NO_CLUB', message: '当前未加入俱乐部，无法模拟比赛' };
  const missingRoles = getClubRosterMissingRoles(world, club.tag);
  if (missingRoles.length > 0) {
    return {
      ok: false,
      reason: 'INCOMPLETE_ROSTER',
      missingRoles,
      message: `首发 5 人尚未凑齐（缺少：${missingRoles.map((r) => ROLE_CN[r] || r).join('、')}）！请先去「自由市场」「侦察别队挖墙脚」或「二队青训提拔」签满 5 人再开赛！`,
    };
  }
  const impCheck = getClubImportRuleStatus(world, club.tag);
  if (!impCheck.ok) {
    return { ok: false, reason: 'IMPORT_LIMIT_EXCEEDED', importStatus: impCheck, message: impCheck.message };
  }

  const targetCount = Math.max(1, Math.min(20, Number(count) || 1));
  const mode = world.meta.mode || 'player';
  const os = world.ownerState || null;
  const uc = world.userCoach || null;
  const sn = world.meta.currentSeasonNum || 15;
  const eco = getEraEconomyProfile(sn, os?.capPolicy || 'auto');
  const rng = makeEraRng((world.meta.rngState || 2026) + (club.wins + club.losses + 1) * 977 + targetCount * 31);

  // 计算执教与基地综合战力加成（严格只取 6 维数值，防止 coachStats.style 字符串导致 NaN 0% 胜率！）
  const coachDims = ['draft', 'macro', 'adapt', 'morale', 'scouting', 'composure'];
  const avgSix = (obj) => coachDims.reduce((a, k) => a + toSafeNum(obj?.[k], 75, 1), 0) / 6;
  let coachBonus = 0;
  if (os && os.coachMode === 'hired' && os.hiredCoach?.attributes) {
    coachBonus = (avgSix(os.hiredCoach.attributes) - 76) * 0.25;
  } else if (uc?.attributes) {
    coachBonus = (avgSix(uc.attributes) - 76) * 0.25;
  }
  const facBonus = os ? (FACILITY_TIERS[os.facilityTier]?.conditionBonus || 0) * 0.22 : 0;

  const playedMatches = [];
  const growthLogs = [];
  const events = [];
  let periodIncome = 0;
  let periodExpense = 0;
  let personalIncome = 0;
  let repDelta = 0;
  let trustDelta = 0;
  let fanDelta = 0;
  let stopReason = 'COMPLETED';
  let backgroundAiSimulated = 0;

  const simAiMatch = (m) => {
    const bAvg = getClubAverageOvr(world, m.blueTag);
    const rAvg = getClubAverageOvr(world, m.redTag);
    const need = m.bo === 'BO5' ? 3 : m.bo === 'BO1' ? 1 : 2;
    let bw = 0; let rw = 0;
    while (bw < need && rw < need) {
      if ((bAvg - rAvg) + (rng() - 0.5) * 10 >= 0) bw++; else rw++;
    }
    const wTag = bw > rw ? m.blueTag : m.redTag;
    const lTag = wTag === m.blueTag ? m.redTag : m.blueTag;
    m.played = true; m.winnerTag = wTag; m.scoreText = `${bw}:${rw}`;
    if (world.clubs[wTag]) {
      world.clubs[wTag].wins++; world.clubs[wTag].gameWins += Math.max(bw, rw); world.clubs[wTag].gameLosses += Math.min(bw, rw);
      world.clubs[wTag].streak = world.clubs[wTag].streak >= 0 ? world.clubs[wTag].streak + 1 : 1;
    }
    if (world.clubs[lTag]) {
      world.clubs[lTag].losses++; world.clubs[lTag].gameWins += Math.min(bw, rw); world.clubs[lTag].gameLosses += Math.max(bw, rw);
      world.clubs[lTag].streak = world.clubs[lTag].streak <= 0 ? world.clubs[lTag].streak - 1 : -1;
    }
    backgroundAiSimulated++;
  };

  for (const m of world.schedule || []) {
    if (m.played) continue;
    const isMine = Boolean(m.isUserMatch || m.blueTag === club.tag || m.redTag === club.tag);
    if (!isMine) {
      if (playedMatches.length >= targetCount) break;
      simAiMatch(m);
      continue;
    }

    if (playedMatches.length >= targetCount) break;
    if (stopOnKeyMatch && targetCount > 1 && isKeyMatchForOwner(world, m)) {
      stopReason = 'KEY_MATCH_AHEAD';
      events.push(`🔥 已在关键战「${m.blueTag} vs ${m.redTag}（${m.roundName}）」前自动暂停，留给你亲手指挥/演绎！`);
      break;
    }

    // 模拟本场玩家队伍比赛
    const isBlue = m.blueTag === club.tag;
    const oppTag = isBlue ? m.redTag : m.blueTag;
    const myPower = getClubAverageOvr(world, club.tag) + coachBonus + facBonus + (club.streak > 0 ? Math.min(2, club.streak * 0.5) : Math.max(-2, club.streak * 0.5));
    const oppPower = getClubAverageOvr(world, oppTag);
    const need = m.bo === 'BO5' ? 3 : m.bo === 'BO1' ? 1 : 2;
    let myW = 0; let oppW = 0;
    while (myW < need && oppW < need) {
      if ((myPower - oppPower) + (rng() - 0.5) * 11 >= 0) myW++; else oppW++;
    }
    const won = myW > oppW;
    const bw = isBlue ? myW : oppW;
    const rw = isBlue ? oppW : myW;
    m.played = true;
    m.winnerTag = won ? club.tag : oppTag;
    m.scoreText = `${bw}:${rw}`;
    world.meta.week = Math.max(world.meta.week || 1, m.week || 1);

    // 选出本场 MVP 与 KDA
    const winClub = world.clubs[m.winnerTag];
    const winStarters = winClub ? ROLES.map((r) => world.players?.[winClub.roster?.[r]]).filter(Boolean) : [];
    const mvpPlayer = winStarters.sort((a, b) => (b.ovr || 75) - (a.ovr || 75))[Math.floor(rng() * Math.min(3, Math.max(1, winStarters.length)))] || null;
    const mvpK = 4 + Math.floor(rng() * 6);
    const mvpD = Math.floor(rng() * 3);
    const mvpA = 5 + Math.floor(rng() * 8);
    const mvpText = mvpPlayer ? `${mvpPlayer.id || mvpPlayer.ign}（${ROLE_CN[mvpPlayer.role] || mvpPlayer.role} · ${mvpK}/${mvpD}/${mvpA}）` : '全场最佳';

    // 更新双方战绩
    if (won) {
      club.wins++; club.gameWins += myW; club.gameLosses += oppW;
      club.streak = club.streak >= 0 ? club.streak + 1 : 1;
    } else {
      club.losses++; club.gameWins += myW; club.gameLosses += oppW;
      club.streak = club.streak <= 0 ? club.streak - 1 : -1;
    }
    const oppClub = world.clubs[oppTag];
    if (oppClub) {
      if (won) { oppClub.losses++; oppClub.gameWins += oppW; oppClub.gameLosses += myW; oppClub.streak = oppClub.streak <= 0 ? oppClub.streak - 1 : -1; }
      else { oppClub.wins++; oppClub.gameWins += oppW; oppClub.gameLosses += myW; oppClub.streak = oppClub.streak >= 0 ? oppClub.streak + 1 : 1; }
    }

    // 1) 阶段财务/个人收入结算
    if (os) {
      applyWeeklyIdentityGrowth(world, { target: 'owner', weeks: 1 });
      const cf = previewSeasonCashflow(world);
      // 按全年约 14 场均衡摊销阶段媒体与主场流水，杜绝春+夏两赛段合计重复进账 200%！
      const matchRev = Math.max(8, Math.round(((cf?.income?.mediaAndArena || eco.baseMedia) / 14) * (won ? 1.18 : 0.85)));
      const matchCost = Math.max(6, Math.round(((cf?.expense?.payroll || eco.baseOps) + (cf?.expense?.facilityOps || 0) + (cf?.expense?.academyOps || 0)) / 14));
      periodIncome += matchRev;
      periodExpense += matchCost;
      os.seasonPreSettledIncome = (Number(os.seasonPreSettledIncome) || 0) + matchRev;
      os.seasonPreSettledExpense = (Number(os.seasonPreSettledExpense) || 0) + matchCost;
      os.cash += (matchRev - matchCost);

      const fD = won ? 3 : -4;
      os.fanApproval = Math.max(10, Math.min(100, (os.fanApproval || 70) + fD));
      fanDelta += fD;
      if (os.hiredCoach) {
        const tD = won ? 2 : -4;
        os.hiredCoach.trust = Math.max(10, Math.min(100, (os.hiredCoach.trust || 75) + tD));
        trustDelta += tD;
      }
      const spawned = checkAndSpawnPrCrisis(world);
      if (spawned) {
        events.push(`🚨 触发突发公关危机：${spawned.title}`);
        if (stopOnKeyMatch) {
          stopReason = 'PR_CRISIS_TRIGGERED';
        }
      }
    } else {
      // 选手 / 教练个人薪资与赢球奖金入账
      const baseMatchPay = Math.max(2, Math.round(eco.baseOps * 0.045));
      const winBonus = won ? Math.max(2, Math.round(baseMatchPay * 0.8)) : 0;
      const gain = baseMatchPay + winBonus;
      personalIncome += gain;
      if (world.userCareer) {
        world.userCareer.personalWealth = (world.userCareer.personalWealth || 0) + gain;
      }
    }

    // 2) 教练战绩与转正/信任结算
    if (uc && (mode === 'coach' || world.meta.activeHats?.coach)) {
      if (won) {
        uc.careerWins = (uc.careerWins || 0) + 1;
        if (uc.isInterim) uc.interimWins = (uc.interimWins || 0) + 1;
        uc.reputation = Math.min(99, (uc.reputation || 75) + 2);
        uc.boardTrust = Math.min(100, (uc.boardTrust || 75) + 3);
        repDelta += 2; trustDelta += 3;
      } else {
        uc.careerLosses = (uc.careerLosses || 0) + 1;
        uc.reputation = Math.max(40, (uc.reputation || 75) - 2);
        uc.boardTrust = Math.max(10, (uc.boardTrust || 75) - 4);
        repDelta -= 2; trustDelta -= 4;
      }
      if (uc.isInterim && uc.interimWins >= (uc.interimTargetWins || 3)) {
        events.push(`🎉 代理主教练考核达标（已获 ${uc.interimWins} 胜）！可前往「转型」或「个人」页正式签署主帅长约！`);
      }
      const isPureCoachBatch = mode === 'coach' && !world.meta.activeHats?.owner && !world.meta.activeHats?.gm;
      if (isPureCoachBatch && !won) {
        if (club.streak <= -3 && uc.boardTrust <= 45) {
          uc.warnings = (uc.warnings || 0) + 1;
          events.push(`⚠️ 管理层因连败发出第 ${uc.warnings} 次正式警告（当前信任 ${uc.boardTrust}）！`);
        }
        if (uc.boardTrust <= 20 || (uc.warnings || 0) >= 3) {
          const oldClubTag = club.tag;
          uc.jobStatus = 'free_agent';
          uc.clubTag = null;
          world.meta.userClubTag = null;
          club.coachKey = '';
          club.coachName = `${club.tag} 临时主教练`;
          for (const sm of world.schedule || []) {
            if (!sm.played) sm.isUserMatch = false;
          }
          uc.pendingOffers = buildFreeCoachJobOffers(world);
          world.chronicle.push({
            year: world.meta.currentYear,
            season: world.meta.currentSeason,
            type: 'COACH_FIRED',
            title: `${world.meta.currentYear} 主教练 ${uc.name || world.meta.userName} 遭 ${oldClubTag} 解雇`,
            detail: `因战绩低于管理层预期，${oldClubTag} 宣布换帅，${uc.name || world.meta.userName} 进入自由教练市场并已收到 ${uc.pendingOffers.length} 份新东家试训/执教邀约。`,
          });
          events.push(`🚨 战绩崩盘！俱乐部已正式宣布解除 ${uc.name || world.meta.userName} 主教练职务（已收到 ${uc.pendingOffers.length} 份自由教练新邀约）！`);
          stopReason = 'COACH_FIRED';
        }
      }
      const cg = applyCoachMatchGrowth(world, { won, isKeyMatch: false, wonCoachDuel: won });
      for (const gl of cg.grew || []) growthLogs.push(gl);
      if (stopReason === 'COACH_FIRED') break;
    }

    // 3) 队员与青训实战成长结算（年轻主力 / 替补 / 二队青训）
    const myKeys = [...Object.values(club.roster || {}), ...(club.bench || [])].filter(Boolean);
    const youngCandidates = myKeys
      .map((k) => world.players?.[k])
      .filter((p) => p && !p.retired && (p.age || 21) <= 23 && (p.ovr || 75) < (p.potential || 85));
    if (youngCandidates.length && rng() < (won ? 0.55 : 0.25)) {
      const lucky = youngCandidates[Math.floor(rng() * youngCandidates.length)];
      const oldOvr = lucky.ovr;
      lucky.ovr = Math.min(lucky.potential, lucky.ovr + 1);
      if (lucky.ovr > oldOvr) {
        growthLogs.push(`📈 一队小将 ${lucky.id || lucky.ign}（${ROLE_CN[lucky.role] || lucky.role}）实战涨球：OVR ${oldOvr} → ${lucky.ovr}`);
      }
    }
    if (os?.academyRoster?.length && rng() < (os.academyTier === 'elite' ? 0.65 : 0.35)) {
      const ap = os.academyRoster[Math.floor(rng() * os.academyRoster.length)];
      if (ap && (ap.ovr || 70) < (ap.potential || 85)) {
        const oldOvr = ap.ovr;
        ap.ovr = Math.min(ap.potential, ap.ovr + 1);
        if (ap.ovr > oldOvr) {
          growthLogs.push(`🌱 二队青训 ${ap.ign}（${ROLE_CN[ap.role] || ap.role}）训练突破：OVR ${oldOvr} → ${ap.ovr}`);
        }
      }
    }

    playedMatches.push({
      id: m.id,
      dateStr: m.dateStr,
      roundName: m.roundName,
      eventName: m.eventName,
      blueTag: m.blueTag,
      redTag: m.redTag,
      oppTag,
      won,
      scoreText: `${myW}:${oppW}`,
      mvpText,
    });

    if (stopReason === 'PR_CRISIS_TRIGGERED') break;
  }

  // 检查是否已无剩余用户比赛 -> 自动结算本赛段剩余 AI 赛程并提示下一赛段
  const remainUser = (world.schedule || []).filter((m) => !m.played && (m.isUserMatch || m.blueTag === club.tag || m.redTag === club.tag));
  if (remainUser.length === 0 && playedMatches.length > 0) {
    for (const m of world.schedule || []) {
      if (!m.played) simAiMatch(m);
    }
    stopReason = 'SPLIT_FINISHED';
    events.push(`🏁 本赛段全部赛程已收官！请点击「推进赛程」或进入休赛期转会窗。`);
  }

  world.meta.rngState = ((world.meta.rngState || 2026) + 131 * Math.max(1, playedMatches.length)) >>> 0;
  const standings = getRegionStandings(world, world.meta.userRegion);
  const rank = Math.max(1, standings.findIndex((s) => s.tag === club.tag) + 1);

  return {
    ok: true,
    mode,
    clubTag: club.tag,
    playedMatches,
    backgroundAiSimulated,
    stopReason,
    rank,
    totalTeamsInRegion: standings.length,
    clubRecord: `${club.wins}-${club.losses}`,
    settlement: {
      isOwner: Boolean(os),
      periodIncome,
      periodExpense,
      netCashDelta: periodIncome - periodExpense,
      endingCash: os ? os.cash : null,
      personalIncome,
      personalWealth: world.userCareer?.personalWealth ?? 0,
      repDelta,
      trustDelta,
      fanDelta,
      growthLogs,
      events,
    },
  };
}

