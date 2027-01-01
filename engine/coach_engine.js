/**
 * V3.0 教练模式核心引擎（Coach Mode Engine）
 * 核心设计原则：
 * 1. 单局进行中严禁手动微操（Zero In-Game Micro）——完全由赛前 BP、2 项赛前战术板与 5 位选手自身特性/心态自动推演；
 * 2. 赛前排首发/替补 + 1 项轻量赛训 + 2 项赛前战术板；
 * 3. BO3 / BO5 局间休息室开放 3 项高参与感操作：临场换替补、复盘喊话 3 选 1、调整下局 BP 与战术板；
 * 4. 每场结束后输出完整更衣室与战术摘要供酒馆正文强同步演绎。
 */

import { ROLES, ABILITY_DIMS, resolveSeasonMechanics } from './match_rules.js';
import { createSimState, stepSimNode, resolveSpecialChoice, protagonistAutoBuy } from './sim_engine.js';
import { resolveTeamCoach } from './bp_engine.js';
import { makeEraRng, canClubSignPlayerByImportRule, getClubImportLimit } from './era_sandbox.js';

export const COACH_ROLE_ORIGINS = {
  analyst: {
    id: 'analyst',
    label: '📊 数据分析师（临危代理主教练）',
    originalRole: '数据分析师',
    jobTitle: '代理主教练',
    isInterim: true,
    bonuses: { draft: 6, macro: 5, adapt: 2, morale: 0, scouting: 5, composure: 2 },
    reputationBase: 66,
    trustBase: 70,
    aiHook: '主角原本是战队数据分析师，开局因原主教练突发离职/身体不适，临危受命暂任【代理主教练】主持 BP 与赛训（原主教练离场具体缘由由正文结合当年队史自然展开）。',
  },
  youth_coach: {
    id: 'youth_coach',
    label: '🌱 青训/二队教练（临危代理主教练）',
    originalRole: '青训/二队教练',
    jobTitle: '代理主教练',
    isInterim: true,
    bonuses: { draft: 2, macro: 3, adapt: 4, morale: 5, scouting: 8, composure: 2 },
    reputationBase: 68,
    trustBase: 72,
    aiHook: '主角原本执教俱乐部二队/青训梯队，开局因一队原主教练离职或健康原因被紧急提拔为【代理主教练】救火（原主教练离场缘由由正文自然演绎）。',
  },
  assistant_coach: {
    id: 'assistant_coach',
    label: '🎧 一队助教/分路教练（临危代理主教练）',
    originalRole: '一队助教',
    jobTitle: '代理主教练',
    isInterim: true,
    bonuses: { draft: 4, macro: 3, adapt: 6, morale: 6, scouting: 2, composure: 3 },
    reputationBase: 70,
    trustBase: 74,
    aiHook: '主角原本是一队助教兼分路教练，开局因原主教练突发离职/身体抱恙，被俱乐部推上台担任【代理主教练】接管 BP 与更衣室（原主教练具体去向由正文演绎）。',
  },
  interim_head: {
    id: 'interim_head',
    label: '📋 救火代理主教练',
    originalRole: '代理主教练',
    jobTitle: '代理主教练',
    isInterim: true,
    bonuses: { draft: 4, macro: 4, adapt: 6, morale: 4, scouting: 2, composure: 6 },
    reputationBase: 71,
    trustBase: 70,
    aiHook: '主角临危受命空降担任【代理主教练】救火，签下短期考核合约，需尽快用胜场赢得管理层转正信任。',
  },
  head_coach: {
    id: 'head_coach',
    label: '👔 正式主教练（直接执掌教鞭）',
    originalRole: '正式主教练',
    jobTitle: '正式主教练',
    isInterim: false,
    isExPro: false,
    bonuses: { draft: 4, macro: 4, adapt: 4, morale: 4, scouting: 3, composure: 5 },
    reputationBase: 76,
    trustBase: 78,
    aiHook: '主角以【正式主教练】身份正式签约上任，全权负责一队 BP、首发轮换、赛训体系与休赛期引援建议。',
  },
  ex_pro_coach: {
    id: 'ex_pro_coach',
    label: '🏆 前职业选手转型主教练（名宿执教 · 兼任选手可解锁高属性！）',
    originalRole: '前职业选手',
    jobTitle: '正式主教练',
    isInterim: false,
    isExPro: true,
    bonuses: { draft: 4, macro: 5, adapt: 6, morale: 7, scouting: 4, composure: 5 },
    reputationBase: 82,
    trustBase: 80,
    aiHook: '主角曾是驰骋职业赛场的知名【前职业选手】，退役转型正式主教练后凭借极高更衣室威望与职业选手视角的临场嗅觉迅速服众；若临危复出兼任选手上场救火，也保留远超普通学院派教练的职业功底！',
  },
  director: {
    id: 'director',
    label: '🏛️ 赛训总监 / 传奇名帅',
    originalRole: '赛训总监',
    jobTitle: '赛训总监兼主教练',
    isInterim: false,
    bonuses: { draft: 6, macro: 6, adapt: 5, morale: 5, scouting: 6, composure: 6 },
    reputationBase: 86,
    trustBase: 85,
    aiHook: '主角以业内资深名帅兼【赛训总监】身份空降，手握极高话语权，统筹一队 BP 与俱乐部青训体系建设。',
  },
};

export const FAMILY_BACKGROUNDS = {
  ordinary: { id: 'ordinary', label: '普通家庭（白手起家）', initialWealth: 18 },
  well_off: { id: 'well_off', label: '小康之家（衣食无忧）', initialWealth: 120 },
  tycoon: { id: 'tycoon', label: '商界富二代（家里有矿 · 未来收购战队快车道）', initialWealth: 2800 },
};

export const COACH_EARLY_PLANS = {
  TOP_CAMP: {
    id: 'TOP_CAMP',
    label: '前期保上越塔',
    effectTag: '上野前14分战力 +1.8 · 克制「野区控图」',
    desc: '打野高频照顾上半区与巢虫，强压对线与越塔滚雪球（被「避战稳健发育」反制）',
    preferredChoices: ['AGGRESSIVE_LANE', 'DIVE_SIDELANE', 'CONTEST_HERALD', 'JUNGLE_OBJECTIVE'],
    bonusRoles: ['TOP', 'JUG'],
    earlyPowerBonus: 1.4,
    counters: 'OBJ_CONTROL',
  },
  BOT_PRIORITY: {
    id: 'BOT_PRIORITY',
    label: '保下抢线控龙',
    effectTag: '下野前14分战力 +1.8 · 控龙加成 · 克制「避战发育」',
    desc: '围绕下路双人组建立推线权，优先控下前两条元素小龙（被「野区控图」反制）',
    preferredChoices: ['CONTEST_DRAGON', 'JUNGLE_OBJECTIVE', 'DIVE_SIDELANE', 'AGGRESSIVE_LANE'],
    bonusRoles: ['ADC', 'SUP'],
    earlyPowerBonus: 1.4,
    counters: 'SCALE_SAFE',
  },
  OBJ_CONTROL: {
    id: 'OBJ_CONTROL',
    label: '野区控图控资源',
    effectTag: '野辅联动 +1.6 · 视野资源加成 · 克制「保下控龙」',
    desc: '重视野区视野与河道联动，稳拿先锋/巢虫/小龙建立节奏主动权（被「保上越塔」反制）',
    preferredChoices: ['JUNGLE_OBJECTIVE', 'CONTEST_DRAGON', 'CONTEST_HERALD', 'PICK_OFF'],
    bonusRoles: ['JUG', 'SUP', 'MID'],
    earlyPowerBonus: 1.35,
    counters: 'BOT_PRIORITY',
  },
  SCALE_SAFE: {
    id: 'SCALE_SAFE',
    label: '避战稳健发育',
    effectTag: '前期抗压防滚雪球 +1.5 · 克制「保上越塔」',
    desc: '前期规避无谓越塔风险，稳守兵线吃发育熬过对手强势期（被「保下抢线控龙」压制）',
    preferredChoices: ['SAFE_FARM', 'CROSS_MAP_TRADE', 'DEFEND_SCALE', 'COUNTER_ENGAGE'],
    bonusRoles: ['ADC', 'MID'],
    earlyPowerBonus: 1.3,
    counters: 'TOP_CAMP',
  },
};

export const COACH_FIGHT_PLANS = {
  HARD_ENGAGE: {
    id: 'HARD_ENGAGE',
    label: '正面强开逼团',
    effectTag: '中后期正面团战 +1.7 · 克制「拉扯消耗推进」',
    desc: '利用视野差开龙逼团一锤定音打穿正面（被「四保一反手保核」反打克制）',
    preferredChoices: ['FORCE_BARON', 'ALL_IN_ENGAGE', 'CONTEST_DRAGON', 'DIVE_SIDELANE'],
    synergyBonus: 1.5,
    counters: 'POKE_MACRO',
  },
  POKE_MACRO: {
    id: 'POKE_MACRO',
    label: '拉扯消耗推进',
    effectTag: '兵线推进与远古资源 +1.6 · 克制「边带牵制抓单」',
    desc: '减少硬碰硬赌命团，靠兵线推进、视野压制与远古资源蚕食（被「正面强开」克制）',
    preferredChoices: ['POKE_SIEGE', 'SMITE_OBJECTIVE', 'CROSS_MAP_TRADE', 'PICK_OFF'],
    synergyBonus: 1.45,
    counters: 'SPLIT_PRESSURE',
  },
  PROTECT_CARRY: {
    id: 'PROTECT_CARRY',
    label: '四保一反手保核',
    effectTag: '双C团战输出保护 +1.7 · 克制「正面强开逼团」',
    desc: '死保核心输出位，后手反打稳守接管大后期（被「边带牵制抓单」拉扯克制）',
    preferredChoices: ['COUNTER_ENGAGE', 'DEFEND_SCALE', 'SMITE_OBJECTIVE', 'SAFE_FARM'],
    synergyBonus: 1.5,
    counters: 'HARD_ENGAGE',
  },
  SPLIT_PRESSURE: {
    id: 'SPLIT_PRESSURE',
    label: '边带牵制抓单',
    effectTag: '单带牵制与抓单收益 +1.6 · 克制「四保一反手保核」',
    desc: '制造边线兵线压力与河道蹲伏抓单，打乱对手抱团节奏（被「拉扯消耗推进」克制）',
    preferredChoices: ['CROSS_MAP_TRADE', 'PICK_OFF', 'BASE_RACE', 'POKE_SIEGE'],
    synergyBonus: 1.45,
    counters: 'PROTECT_CARRY',
  },
};

export const COACH_TRAINING_OPTIONS = {
  hero_pool: {
    id: 'hero_pool',
    label: '英雄池专项加练',
    desc: '本场全员选用英雄熟练度 +3，减少生疏失误',
    profBonus: 3,
    moraleDelta: 0,
    conditionDelta: -2,
  },
  team_synergy: {
    id: 'team_synergy',
    label: '战术体系复盘磨合',
    desc: '本场赛前战术板执行默契度提升（全员临场状态 +3）',
    profBonus: 1,
    moraleDelta: 0,
    conditionDelta: 3,
  },
  mental_rest: {
    id: 'mental_rest',
    label: '放假团建心理疏导',
    desc: '缓解高压疲劳，全员心态 +1（清除轻度红温）且状态恢复 +5',
    profBonus: 0,
    moraleDelta: 1,
    conditionDelta: 5,
  },
};

export const LOCKER_ROOM_SPEECHES = {
  CALM: {
    id: 'CALM',
    label: '🧊 温和安抚 · 稳住心态',
    desc: '平复失利队员焦躁情绪，全员心态向 0/+1 恢复，防下局继续红温送头',
    moraleDelta: 1,
    conditionDelta: 3,
    bpInsightBonus: 0,
    quote: '“上一局翻篇了，把呼吸放慢，按训练赛打的节奏一步一步来，我兜底。”',
  },
  SCOLD: {
    id: 'SCOLD',
    label: '🔥 拍桌骂醒 · 激发血性',
    desc: '狠狠点名失误细节！下局全员激进爆发与状态大幅拉升（+6），但抗压差选手存在轻微波动风险',
    moraleDelta: 0,
    conditionDelta: 6,
    bpInsightBonus: 1,
    quote: '“打得像在梦游！畏手畏脚输给对面你们甘心吗？下一把敢不敢把操作打出来！”',
  },
  VOD_BREAKDOWN: {
    id: 'VOD_BREAKDOWN',
    label: '📋 拆解录像 · 针对布置',
    desc: '快速复盘对面上一局打野路线与开团点，下局全员英雄熟练度 +2、战术执行力 +4',
    moraleDelta: 0,
    conditionDelta: 4,
    bpInsightBonus: 2,
    quote: '“看回放！他们前 8 分钟打野必绕下河道，下把我们直接反蹲加改 BP 拆了他们这套！”',
  },
};

/**
 * 1. 排兵布阵：将指定替补换上对应位置首发（原首发降入替补席）
 */
export function swapClubStarterAndBench(world, clubTag, benchPlayerKey) {
  const club = world?.clubs?.[String(clubTag || '').toUpperCase()];
  if (!club) return { ok: false, reason: 'CLUB_NOT_FOUND' };
  const sub = world.players?.[benchPlayerKey];
  if (!sub || !club.bench.includes(benchPlayerKey)) {
    return { ok: false, reason: 'BENCH_PLAYER_NOT_FOUND' };
  }
  const role = sub.role || 'MID';
  if (!canClubSignPlayerByImportRule(world, club, sub, role)) {
    const limit = getClubImportLimit(club.region);
    return {
      ok: false,
      reason: 'IMPORT_LIMIT_EXCEEDED',
      message: club.region === 'LCK'
        ? `🚫 外援限制：LCK 赛区坚持纯韩班传统（外援上限 0 人），无法将外援 ${sub.id || sub.ign} 排入首发！`
        : `🚫 外援超限：${club.region} 首发最多同时上场 ${limit} 名外援，请先将现有外援下放替补后再换上 ${sub.id || sub.ign}！`,
    };
  }
  const prevStarterKey = club.roster[role];
  club.roster[role] = benchPlayerKey;
  club.bench = club.bench.filter((k) => k !== benchPlayerKey);
  if (prevStarterKey && prevStarterKey !== benchPlayerKey) {
    club.bench.push(prevStarterKey);
  }
  return {
    ok: true,
    role,
    inPlayer: sub.id,
    outPlayer: world.players?.[prevStarterKey]?.id || null,
  };
}

/**
 * 1b. 将指定位置首发下放至替补席（用于调整超限外援或腾出首发空位）
 */
export function demoteClubStarterToBench(world, clubTag, lane) {
  const club = world?.clubs?.[String(clubTag || '').toUpperCase()];
  if (!club || !ROLES.includes(lane)) return { ok: false, reason: 'INVALID_ARGS' };
  const pk = club.roster?.[lane];
  if (!pk || !world.players?.[pk]) return { ok: false, reason: 'EMPTY_SLOT' };
  club.roster[lane] = null;
  club.bench = club.bench || [];
  if (!club.bench.includes(pk)) club.bench.unshift(pk);
  return { ok: true, lane, demoted: world.players[pk].id || world.players[pk].ign || pk };
}

/**
 * 2. 设置本场赛前 1 项轻量赛训重点
 */
export function setCoachPreMatchTraining(world, trainingId) {
  const opt = COACH_TRAINING_OPTIONS[trainingId];
  if (!world?.userCoach || !opt) return { ok: false, reason: 'INVALID_TRAINING' };
  const prevId = world.userCoach.trainingFocus;
  if (prevId === opt.id) {
    return { ok: true, training: opt, alreadyApplied: true };
  }
  const prevOpt = prevId ? COACH_TRAINING_OPTIONS[prevId] : null;
  world.userCoach.trainingFocus = opt.id;
  const club = world.clubs?.[world.meta.userClubTag];
  if (club) {
    for (const pk of [...Object.values(club.roster || {}), ...(club.bench || [])]) {
      const p = world.players?.[pk];
      if (!p) continue;
      // 切换赛训时先回滚上一项未消费增量，杜绝单场赛前无限连点刷满 100 体能/+2 心态！
      const undoCond = prevOpt ? -(Number(prevOpt.conditionDelta) || 0) : 0;
      const undoMorale = prevOpt && prevOpt.moraleDelta > 0 ? -prevOpt.moraleDelta : 0;
      p.condition = Math.max(60, Math.min(100, (p.condition || 92) + undoCond + opt.conditionDelta));
      const nextMorale = (p.morale || 0) + undoMorale + (opt.moraleDelta > 0 ? opt.moraleDelta : 0);
      p.morale = Math.max(-2, Math.min(2, nextMorale));
    }
  }
  return { ok: true, training: opt };
}

/**
 * 3. 设置赛前 2 项战术板指令（前期节奏 + 中后期团战思路）
 */
export function setCoachTacticalBoard(world, { earlyPlan = 'OBJ_CONTROL', fightPlan = 'HARD_ENGAGE' } = {}) {
  if (!world?.userCoach) return { ok: false, reason: 'NO_COACH' };
  const ep = COACH_EARLY_PLANS[earlyPlan] || COACH_EARLY_PLANS.OBJ_CONTROL;
  const fp = COACH_FIGHT_PLANS[fightPlan] || COACH_FIGHT_PLANS.HARD_ENGAGE;
  world.userCoach.nextMatchPlan = { earlyPlan: ep.id, fightPlan: fp.id };
  return { ok: true, earlyPlan: ep, fightPlan: fp };
}

/**
 * 4. 根据教练赛前战术板自动为本波决策评分选策（单局进行中严禁人工干预微操！）
 */
export function pickCoachAutoChoiceForNode(sim, node, coachPlan = null, rng = Math.random) {
  const choices = node?.choices || [];
  if (!choices.length) return null;
  if (choices.length === 1) return choices[0];

  const plan = coachPlan || sim?.coachPlan || { earlyPlan: 'OBJ_CONTROL', fightPlan: 'HARD_ENGAGE' };
  const ep = COACH_EARLY_PLANS[plan.earlyPlan] || COACH_EARLY_PLANS.OBJ_CONTROL;
  const fp = COACH_FIGHT_PLANS[plan.fightPlan] || COACH_FIGHT_PLANS.HARD_ENGAGE;
  const stageGroup = node.stageGroup ?? Math.min(3, Math.floor((sim.nodeIndex || 0) / 3));
  const userTeam = sim.teams[sim.userSide];
  const enemyTeam = sim.teams[sim.userSide === 'BLUE' ? 'RED' : 'BLUE'];
  const goldDiff = sim.userSide === 'BLUE'
    ? sim.teams.BLUE.gold - sim.teams.RED.gold
    : sim.teams.RED.gold - sim.teams.BLUE.gold;

  let best = choices[0];
  let bestScore = -999;

  for (const ch of choices) {
    let sc = (rng() - 0.5) * 3.0;
    const prefList = stageGroup <= 1 ? ep.preferredChoices : fp.preferredChoices;
    const idx = prefList.indexOf(ch.id);
    if (idx === 0) sc += 5.5;
    else if (idx === 1) sc += 3.8;
    else if (idx >= 2) sc += 2.2;

    // 真实临场形势修正（大领先主攻、大劣势避险、龙魂点控龙）
    if (goldDiff >= 2500 && ['FORCE_BARON', 'ALL_IN_ENGAGE', 'DIVE_SIDELANE', 'CONTEST_HERALD', 'POKE_SIEGE'].includes(ch.id)) {
      sc += 3.4;
    } else if (goldDiff <= -2500 && ['SAFE_FARM', 'DEFEND_SCALE', 'CROSS_MAP_TRADE', 'COUNTER_ENGAGE', 'PICK_OFF'].includes(ch.id)) {
      sc += 3.6;
    }
    if ((userTeam.dragons >= 3 || enemyTeam.dragons >= 3) && (ch.id === 'CONTEST_DRAGON' || ch.id === 'SMITE_OBJECTIVE')) {
      sc += 3.2;
    }

    if (sc > bestScore) {
      bestScore = sc;
      best = ch;
    }
  }
  return best;
}

/**
 * 5. 教练单局全自动观战：逐波推进（严禁传入手动 choiceId！自动按赛前战术板与队员临场发挥执行）
 */
export function stepCoachAutoWave(sim, { coachPlan = null, spellsByChampId = {} } = {}) {
  if (!sim || sim.finished || sim.nodeIndex >= sim.nodes.length) {
    return { ok: false, finished: true, reason: 'MATCH_FINISHED' };
  }
  // 若上波触发赛中特殊事件（1557/50滴血/残血贪塔皮），教练模式由场上队员按局势自动决断
  if (sim.pendingSpecialChoice) {
    const sp = sim.pendingSpecialChoice;
    const autoAction =
      sp.type === 'SPEEDRUN_1557'
        ? 'SPEEDRUN_PUSH'
        : sp.type === 'NEXUS_50HP'
          ? 'MIRACLE_DEFENSE'
          : 'SAFE_RECALL';
    resolveSpecialChoice(sim, autoAction);
    if (sim.finished) {
      return { ok: true, finished: true, specialResolved: sp.type, winner: sim.winner };
    }
  }

  sim.isCoachWatchMode = true;
  if (coachPlan) sim.coachPlan = { ...coachPlan };
  // 教练观战模式下，全员 10 人全部自动购置当季装备（避免出现空装备提示或属性吃亏）
  try { protagonistAutoBuy(sim); } catch (_) {}
  const node = sim.nodes[sim.nodeIndex];
  const rng = makeEraRng((sim.rngState || 999) + sim.nodeIndex * 503);
  const autoChoice = pickCoachAutoChoiceForNode(sim, node, sim.coachPlan, rng);
  const res = stepSimNode(sim, autoChoice.id, spellsByChampId);
  return {
    ...res,
    autoExecutedChoice: { id: autoChoice.id, label: autoChoice.label },
    manualControlLocked: true,
  };
}

/**
 * 6. 一键自动观战跑完当前整小局（供 3× 倍速或“跳过本局直接进休息室”使用）
 */
export function runCoachAutoFullGame(sim, { coachPlan = null, spellsByChampId = {} } = {}) {
  const waveResults = [];
  let guard = 0;
  while (!sim.finished && sim.nodeIndex < sim.nodes.length && guard < 24) {
    guard += 1;
    const w = stepCoachAutoWave(sim, { coachPlan, spellsByChampId });
    if (!w.ok) break;
    waveResults.push(w);
  }
  return {
    ok: true,
    finished: sim.finished,
    winner: sim.winner,
    minute: sim.minute,
    waveCount: waveResults.length,
    manualControlLocked: true,
    mvp: sim.mvp,
    svp: sim.svp,
  };
}

/**
 * 7. BO3 / BO5 局间休息室调整（临场换替补 + 复盘喊话 3 选 1 + 调整下局战术板）
 */
export function applyLockerRoomAdjustment({
  world,
  clubTag = null,
  subBenchKey = null,
  speechId = 'CALM',
  nextPlan = null,
  lastGameLost = false,
} = {}) {
  const tag = String(clubTag || world?.meta?.userClubTag || '').toUpperCase();
  const club = world?.clubs?.[tag];
  if (!club) return { ok: false, reason: 'CLUB_NOT_FOUND' };

  const actions = [];
  let subInfo = null;
  if (subBenchKey) {
    const sw = swapClubStarterAndBench(world, tag, subBenchKey);
    if (sw.ok) {
      subInfo = sw;
      actions.push(`🔄 局间临场换人：派上替补 ${sw.inPlayer}（${sw.role}）换下 ${sw.outPlayer || '原首发'}`);
    }
  }

  const activeCoach = resolveActiveClubCoach(world);
  const speech = LOCKER_ROOM_SPEECHES[speechId] || LOCKER_ROOM_SPEECHES.CALM;
  const coachMoraleStat = Number(activeCoach.attributes?.morale) || 75;
  const advs = activeCoach.advantages || [];
  const hasCommissar = advs.some((a) => String(a).includes('更衣室政委'));
  const hasTyrant = advs.some((a) => String(a).includes('铁血暴君'));
  const moraleBoostScale = coachMoraleStat >= 85 ? 2 : 0;

  for (const r of ROLES) {
    const p = world.players?.[club.roster?.[r]];
    if (!p) continue;
    const extraCond = speech.id === 'SCOLD' && hasTyrant ? 4 : moraleBoostScale;
    p.condition = Math.max(65, Math.min(100, (p.condition || 90) + speech.conditionDelta + extraCond));
    if (speech.id === 'CALM') {
      const mGain = hasCommissar ? 2 : 1;
      p.morale = Math.min(2, Math.max(0, (p.morale || 0) + mGain));
    } else if (speech.id === 'SCOLD') {
      // 拍桌骂醒：铁血暴君/老将燃起斗志，但年轻选手抗压差仍有轻微风险
      p.morale = p.age <= 19 && lastGameLost && !hasCommissar ? Math.max(-1, (p.morale || 0)) : Math.min(2, (p.morale || 0) + (hasTyrant ? 2 : 1));
    }
  }
  const traitNote = speech.id === 'CALM' && hasCommissar ? '（✨「更衣室政委」生效：心态修复翻倍！）' : speech.id === 'SCOLD' && hasTyrant ? '（🔥「铁血暴君」生效：全队爆发状态额外 +4！）' : '';
  const speakerPrefix = activeCoach.isVipBox ? `主帅「${activeCoach.name}」` : '';
  actions.push(`${speakerPrefix}${speech.label}${traitNote}：${speech.quote}`);

  // 真实落盘局间洞察加成与上一局战术板记录（用于第 2–5 局双帅应变博弈与头铁弱点检测！）
  const buffObj = {
    speechId: speech.id,
    bpInsightBonus: speech.bpInsightBonus + (coachMoraleStat >= 88 ? 1 : 0),
    conditionBurst: speech.id === 'SCOLD' ? (hasTyrant ? 1.6 : 1.0) : speech.id === 'VOD_BREAKDOWN' ? 1.2 : 0.7,
  };
  if (activeCoach.isVipBox && world.ownerState?.hiredCoach) {
    world.ownerState.hiredCoach.activeLockerBuff = buffObj;
  } else if (world.userCoach) {
    world.userCoach.prevMatchPlan = world.userCoach.nextMatchPlan ? { ...world.userCoach.nextMatchPlan } : null;
    world.userCoach.activeLockerBuff = buffObj;
  }

  let updatedPlan = activeCoach.isVipBox ? null : (world.userCoach?.nextMatchPlan || null);
  if (nextPlan && !activeCoach.isVipBox) {
    const setRes = setCoachTacticalBoard(world, nextPlan);
    if (setRes.ok) {
      updatedPlan = world.userCoach.nextMatchPlan;
      actions.push(`📋 下局战术调整：${setRes.earlyPlan.label} + ${setRes.fightPlan.label}`);
    }
  }

  return {
    ok: true,
    subInfo,
    speech,
    updatedPlan,
    bpInsightBonus: speech.bpInsightBonus,
    logText: actions.join('；'),
  };
}

/**
 * 8. 从 EraWorld 动态俱乐部名单构建可直接送入 createSimState 的 5 名选手数据（吃齐替补轮换/动态 OVR/赛训加成/心态）
 */
export function buildCoachSimPlayersFromWorld(world, clubTag, db = null, champPickByRole = {}) {
  const tag = String(clubTag || '').toUpperCase();
  const club = world?.clubs?.[tag];
  if (!club) return [];
  const isUserClub = tag === world.meta.userClubTag;
  const training = isUserClub && world.userCoach?.trainingFocus ? COACH_TRAINING_OPTIONS[world.userCoach.trainingFocus] : null;
  const profBonus = training?.profBonus || 0;

  return ROLES.map((role) => {
    const pk = club.roster?.[role];
    const wp = world.players?.[pk];
    const dbP = db?.people?.[pk];
    const ign = wp?.id || `${tag}_${role}`;
    const ovr = wp?.ovr || 78;
    const picked = champPickByRole[role] || {};
    const seasonStat = dbP?.seasonStats?.[world.meta.currentSeason];
    const dims = Array.isArray(seasonStat?.dims) && seasonStat.dims.length === 10 ? seasonStat.dims : null;
    const ability = dims
      ? Object.fromEntries(ABILITY_DIMS.map((d, i) => [d, Number(dims[i]) || ovr]))
      : Object.fromEntries(ABILITY_DIMS.map((d) => [d, ovr]));

    return {
      role,
      ign,
      fullName: `${tag} ${ign}`,
      champId: picked.champId || (role === 'TOP' ? 'Renekton' : role === 'JUG' ? 'LeeSin' : role === 'MID' ? 'Orianna' : role === 'ADC' ? 'Kaisa' : 'Nautilus'),
      champName: picked.champName || (role === 'TOP' ? '荒漠屠夫' : role === 'JUG' ? '盲僧' : role === 'MID' ? '发条魔灵' : role === 'ADC' ? '虚空之女' : '深海泰坦'),
      champArchetype: picked.archetype || picked.champArchetype || (role === 'TOP' || role === 'SUP' ? 'engage' : role === 'JUG' ? 'skirmish' : role === 'MID' ? 'control' : 'scaling'),
      age: wp?.age || 21,
      trait: dbP?.trait || '',
      signatures: wp?.signatures || dbP?.signatures || [],
      ovr,
      condition: wp?.condition || 94,
      morale: Math.max(-2, Math.min(2, Number(wp?.morale) || 0)),
      proficiency: Math.min(100, 84 + profBonus + (ovr >= 90 ? 6 : 0)),
      isProtagonist: false, // 教练模式无选手主角光环，5 名队员真实平等博弈！
      ability,
    };
  });
}

/**
 * 8B. 根据敌方真实主教练风格与当前局数，自动推演敌方教练的赛前战术板与局间变招
 */
export function resolveEnemyCoachForMatch(world, match, db = null) {
  const userTag = world?.meta?.userClubTag;
  const oppTag = match?.blueTag === userTag ? match?.redTag : match?.blueTag;
  const oppClub = world?.clubs?.[oppTag];
  const excludeIds = [world?.userCoach?.name, world?.ownerState?.hiredCoach?.name, world?.ownerState?.hiredCoach?.key].filter(Boolean);
  let raw = null;
  if (oppClub?.coachKey && db?.people?.[oppClub.coachKey] && !excludeIds.some((x) => String(x).toLowerCase() === String(oppClub.coachKey).toLowerCase())) {
    const c = db.people[oppClub.coachKey];
    raw = { id: c.id || oppClub.coachName, name: c.name || c.id || oppClub.coachName, coachStats: c.coachStats };
  }
  if (!raw) {
    raw = resolveTeamCoach(db, oppTag, world?.meta?.currentSeason || 'S15', oppClub?.region || '', excludeIds);
  }
  const cs = raw?.coachStats || {};
  return {
    id: raw?.id || `${oppTag}主教练`,
    name: raw?.name || raw?.id || `${oppTag} 主教练`,
    clubTag: oppTag,
    style: cs.style || '均衡稳健运营',
    stats: {
      draft: Number(cs.draft) || 80,
      macro: Number(cs.macro) || 80,
      adapt: Number(cs.adapt) || 78,
      morale: Number(cs.morale) || 79,
      scouting: Number(cs.scouting) || 78,
      composure: Number(cs.composure) || 79,
    },
  };
}

export function pickEnemyCoachPlan(enemyCoach, gameNum = 1, seed = 2026) {
  const rng = makeEraRng(seed + gameNum * 617);
  const style = String(enemyCoach?.style || '');
  const earlyKeys = Object.keys(COACH_EARLY_PLANS);
  const fightKeys = Object.keys(COACH_FIGHT_PLANS);
  let earlyPlan = earlyKeys[Math.floor(rng() * earlyKeys.length)];
  let fightPlan = fightKeys[Math.floor(rng() * fightKeys.length)];
  if (gameNum === 1) {
    if (/打架|莽|前期|进攻|野核|节奏/.test(style)) earlyPlan = rng() < 0.55 ? 'TOP_CAMP' : 'OBJ_CONTROL';
    else if (/下路|保核|香炉|四保一/.test(style)) { earlyPlan = 'BOT_PRIORITY'; fightPlan = 'PROTECT_CARRY'; }
    else if (/运营|控图|宏观|视野/.test(style)) { earlyPlan = 'OBJ_CONTROL'; fightPlan = 'POKE_MACRO'; }
    else if (/发育|稳健|后期/.test(style)) { earlyPlan = 'SCALE_SAFE'; fightPlan = 'PROTECT_CARRY'; }
  }
  return { earlyPlan, fightPlan };
}

/**
 * 8B-2. 统一解析当前执掌我方俱乐部赛场 BP 与临场指挥的真实主教练：
 * - 若主角为老板/经理且已聘请专职主帅（未开启兼任主帅），返回在任专职主帅（isVipBox: true, isUserCoach: false）；
 * - 否则返回主角本人（world.userCoach）。
 */
export function resolveActiveClubCoach(world) {
  const perms = getIdentityPermissions(world);
  const os = world?.ownerState;
  const club = world?.clubs?.[world?.meta?.userClubTag];
  const hc = os?.hiredCoach || null;
  const isVipBoxHired = Boolean(perms.isBossOrGm && !perms.hasCoachHat && (os?.coachMode === 'hired' || hc));
  const pickDims = (rawA) => {
    const src = rawA && typeof rawA === 'object' ? rawA : {};
    const pick = (k, def = 75) => (Number.isFinite(Number(src[k])) && Number(src[k]) > 0 ? Number(src[k]) : def);
    return {
      draft: pick('draft', 76),
      macro: pick('macro', 76),
      adapt: pick('adapt', 75),
      morale: pick('morale', 75),
      scouting: pick('scouting', 74),
      composure: pick('composure', 75),
    };
  };
  if (isVipBoxHired) {
    return {
      isUserCoach: false,
      isVipBox: true,
      key: hc?.key || club?.coachKey || 'hired_coach',
      name: hc?.name || club?.coachName || `${club?.tag || '我方'} 主教练`,
      jobTitle: '专职主教练',
      trust: (hc?.trust !== null && hc?.trust !== undefined && Number.isFinite(Number(hc.trust))) ? Number(hc.trust) : 78,
      attributes: pickDims(hc?.attributes),
      advantages: Array.isArray(hc?.advantages) ? hc.advantages : [],
      weaknesses: Array.isArray(hc?.weaknesses) ? hc.weaknesses : [],
      nextMatchPlan: hc?.nextMatchPlan || null,
      prevMatchPlan: hc?.prevMatchPlan || null,
      activeLockerBuff: hc?.activeLockerBuff || null,
    };
  }
  const uc = world?.userCoach || {};
  return {
    isUserCoach: true,
    isVipBox: false,
    key: '__user_coach__',
    name: uc.name || world?.meta?.userName || '主教练',
    jobTitle: perms.jobTitle || uc.jobTitle || '主教练',
    trust: (uc.boardTrust !== null && uc.boardTrust !== undefined && Number.isFinite(Number(uc.boardTrust))) ? Number(uc.boardTrust) : 75,
    attributes: pickDims(uc.attributes),
    advantages: Array.isArray(uc.advantages) ? uc.advantages : [],
    weaknesses: Array.isArray(uc.weaknesses) ? uc.weaknesses : [],
    nextMatchPlan: uc.nextMatchPlan || null,
    prevMatchPlan: uc.prevMatchPlan || null,
    activeLockerBuff: uc.activeLockerBuff || null,
  };
}

/**
 * 8C. 双帅博弈核心裁定器（真刀真枪把教练六维、优势特质、弱点词条、战术板克制与局间洞察折算成局内真实战力！）
 */
export function evaluateCoachDuel({
  world,
  match,
  db = null,
  gameNum = 1,
  userPlan = null,
  enemyPlan = null,
  userOpHits = 0,
  enemyOpHits = 0,
  seed = 2026,
} = {}) {
  const activeCoach = resolveActiveClubCoach(world);
  const uStats = { ...activeCoach.attributes };
  const enemyCoach = resolveEnemyCoachForMatch(world, match, db);
  const eStats = enemyCoach.stats;
  const uPlan = activeCoach.isVipBox
    ? (userPlan || activeCoach.nextMatchPlan || pickEnemyCoachPlan({ id: activeCoach.key, name: activeCoach.name, stats: uStats }, gameNum, seed + 53))
    : (userPlan || activeCoach.nextMatchPlan || { earlyPlan: 'OBJ_CONTROL', fightPlan: 'HARD_ENGAGE' });
  const ePlan = enemyPlan || pickEnemyCoachPlan(enemyCoach, gameNum, seed);

  const advs = activeCoach.advantages || [];
  const weaks = activeCoach.weaknesses || [];
  const hasAdv = (kw) => advs.some((a) => String(a).includes(kw));
  const hasWeak = (kw) => weaks.some((w) => String(w).includes(kw));

  const triggers = [];
  const lockerBuff = activeCoach.activeLockerBuff || null;

  // 1) BP 博弈对拼（教练 draft 维度 + 版本先知 + BP心理战大师 + 局间录像拆解洞察）
  let bpScore = (uStats.draft - eStats.draft) * 0.45 + (userOpHits - enemyOpHits) * 3.5;
  if (hasAdv('BP心理战')) {
    bpScore += 5.5;
    triggers.push('🧠 优势「BP心理战大师」：赛前康特博弈 +5.5 分');
  }
  if (hasAdv('版本先知') && userOpHits > 0) {
    bpScore += 4.0;
    triggers.push(`✨ 优势「版本先知」：精准抢下 ${userOpHits} 个版本强势英雄`);
  }
  if (gameNum >= 2 && lockerBuff?.bpInsightBonus) {
    bpScore += lockerBuff.bpInsightBonus * 2.2;
    triggers.push(`📋 局间「拆解录像」生效：洞察敌方习惯，BP 博弈 +${(lockerBuff.bpInsightBonus * 2.2).toFixed(1)}`);
  }
  if (hasWeak('科研怪癖')) {
    const rng = makeEraRng(seed + gameNum * 139);
    const hit = rng() < 0.45;
    bpScore += hit ? 4.5 : -4.2;
    triggers.push(hit ? '🧪 弱点「科研怪癖」出奇制胜：黑科技阵容打懵对面！' : '🧪 弱点「科研怪癖」翻车：强行黑科技导致阵容割裂（BP -4.2）');
  }

  const bpPowerDelta = Math.max(-2.2, Math.min(2.6, Number((bpScore * 0.16).toFixed(2))));
  const bpVerdict = bpScore >= 5 ? 'BP 博弈完胜' : bpScore >= 1.5 ? 'BP 略占上风' : bpScore <= -5 ? 'BP 遭对面算计' : bpScore <= -1.5 ? 'BP 稍处下风' : 'BP 势均力敌';

  // 2) 战术板猜拳克制（前期 + 中后期双轨独立克制 + 战术板基础协同加成）
  const uEarlyObj = COACH_EARLY_PLANS[uPlan.earlyPlan] || COACH_EARLY_PLANS.OBJ_CONTROL;
  const eEarlyObj = COACH_EARLY_PLANS[ePlan.earlyPlan] || COACH_EARLY_PLANS.OBJ_CONTROL;
  const uFightObj = COACH_FIGHT_PLANS[uPlan.fightPlan] || COACH_FIGHT_PLANS.HARD_ENGAGE;
  const eFightObj = COACH_FIGHT_PLANS[ePlan.fightPlan] || COACH_FIGHT_PLANS.HARD_ENGAGE;

  let earlyCounterDelta = 0;
  let earlyVerdict = '前期战术均势';
  if (uEarlyObj.counters === eEarlyObj.id) {
    earlyCounterDelta = 1.8;
    earlyVerdict = `⚡ 前期克制！我方「${uEarlyObj.label}」精准拿捏对方「${eEarlyObj.label}」`;
  } else if (eEarlyObj.counters === uEarlyObj.id) {
    earlyCounterDelta = -1.6;
    earlyVerdict = `⚠️ 前期被克！对方「${eEarlyObj.label}」针对了我方「${uEarlyObj.label}」`;
  }

  let lateCounterDelta = 0;
  let lateVerdict = '中后期团战均势';
  if (uFightObj.counters === eFightObj.id) {
    lateCounterDelta = 1.8;
    lateVerdict = `⚡ 团战克制！我方「${uFightObj.label}」克制对方「${eFightObj.label}」`;
  } else if (eFightObj.counters === uFightObj.id) {
    lateCounterDelta = -1.6;
    lateVerdict = `⚠️ 团战被克！对方「${eFightObj.label}」克制了我方「${uFightObj.label}」`;
  }

  // 弱点「头铁倔强」：第 2 局起若死磕同一战术板，被敌方教练识破反制
  let stubbornPenalty = 0;
  if (gameNum >= 2 && hasWeak('头铁倔强') && activeCoach.prevMatchPlan && activeCoach.prevMatchPlan.earlyPlan === uPlan.earlyPlan && activeCoach.prevMatchPlan.fightPlan === uPlan.fightPlan) {
    stubbornPenalty = -1.3;
    triggers.push('🪨 弱点「头铁倔强」：连续两局不变阵被对面主教练看穿套路（战力 -1.3）');
  }

  // 3) 宏观运营(macro) + 局间临场应变(adapt) + 教练其他优势特质真实加成
  const macroDelta = Number(Math.max(-1.6, Math.min(1.8, (uStats.macro - eStats.macro) * 0.11)).toFixed(2));
  const adaptDelta = gameNum >= 2
    ? Number(Math.max(-1.8, Math.min(2.2, (uStats.adapt - eStats.adapt) * 0.14 + (lockerBuff?.conditionBurst || 0) * 0.45)).toFixed(2))
    : 0;
  if (gameNum >= 2 && Math.abs(adaptDelta) >= 0.6) {
    triggers.push(adaptDelta > 0
      ? `🔄 局间应变占优（应变 ${uStats.adapt} vs ${eStats.adapt}）：第 ${gameNum} 局针对性变招奏效 (+${adaptDelta})`
      : `🔄 敌方教练 ${enemyCoach.name} 局间变招成功（应变 ${eStats.adapt} vs ${uStats.adapt}，我方 ${adaptDelta}）`);
  }

  let traitPowerBonus = 0;
  const myClub = world?.clubs?.[world?.meta?.userClubTag];
  const starters = myClub ? ROLES.map((r) => world.players?.[myClub.roster?.[r]]).filter(Boolean) : [];
  if (hasAdv('点石成金')) {
    const youngCount = starters.filter((p) => (p.age || 22) <= 21).length;
    if (youngCount > 0) {
      const b = Math.min(1.8, youngCount * 0.65);
      traitPowerBonus += b;
      triggers.push(`🌱 优势「点石成金」：${youngCount} 名年轻小将临场爆发 (+${b.toFixed(1)})`);
    }
  }
  if (hasAdv('双语沟通')) {
    const nats = new Set(starters.map((p) => p.nationality || 'CN'));
    if (nats.size >= 2) {
      traitPowerBonus += 1.0;
      triggers.push('🗣️ 优势「双语沟通官」：中韩混编团队配合顺畅 (+1.0)');
    }
  }
  if (hasAdv('BO5大心脏') && match?.bo === 'BO5' && gameNum >= 4) {
    traitPowerBonus += 1.8;
    triggers.push(`🔥 优势「BO5大心脏」：第 ${gameNum} 局生死战全队顶住压力 (+1.8)`);
  }

  const totalEarlyBonus = Number((bpPowerDelta + earlyCounterDelta + macroDelta + adaptDelta + traitPowerBonus + stubbornPenalty + (uEarlyObj.earlyPowerBonus - 1.2)).toFixed(2));
  const totalLateBonus = Number((bpPowerDelta + lateCounterDelta + macroDelta + adaptDelta + traitPowerBonus + stubbornPenalty + (uFightObj.synergyBonus - 1.3)).toFixed(2));

  return {
    gameNum,
    userCoachName: activeCoach.name,
    userCoachIsHired: activeCoach.isVipBox,
    userCoachStats: uStats,
    enemyCoach,
    userPlan: { early: uEarlyObj, fight: uFightObj },
    enemyPlan: { early: eEarlyObj, fight: eFightObj },
    bpScore: Number(bpScore.toFixed(1)),
    bpPowerDelta,
    bpVerdict,
    earlyCounterDelta,
    earlyVerdict,
    lateCounterDelta,
    lateVerdict,
    macroDelta,
    adaptDelta,
    traitPowerBonus: Number(traitPowerBonus.toFixed(2)),
    totalEarlyBonus,
    totalLateBonus,
    triggers,
  };
}

/**
 * 9. 便捷创建一场教练观战小局（全面接入双帅 BP/战术板/六维/词条真实数值加成！）
 */
export function createCoachWatchSim({
  world,
  match,
  db = null,
  blueChamps = {},
  redChamps = {},
  coachPlan = null,
  gameNum = 1,
  userOpHits = 0,
  enemyOpHits = 0,
  seed = 2026,
} = {}) {
  const mech = resolveSeasonMechanics(world.meta.currentSeason, match.dateStr || `${world.meta.currentYear}-03-01`);
  const userSide = match.blueTag === world.meta.userClubTag ? 'BLUE' : 'RED';
  const bluePlayers = buildCoachSimPlayersFromWorld(world, match.blueTag, db, blueChamps);
  const redPlayers = buildCoachSimPlayersFromWorld(world, match.redTag, db, redChamps);
  const activeCoach = resolveActiveClubCoach(world);
  const coachDuel = evaluateCoachDuel({
    world,
    match,
    db,
    gameNum,
    userPlan: activeCoach.isVipBox ? null : (coachPlan || world.userCoach?.nextMatchPlan),
    userOpHits,
    enemyOpHits,
    seed,
  });
  const sim = createSimState({
    matchMeta: {
      tournament: match.eventName,
      round: match.roundName,
      bo: match.bo,
      blueTag: match.blueTag,
      redTag: match.redTag,
      seasonId: world.meta.currentSeason,
      region: match.region,
    },
    mechanics: mech,
    bluePlayers,
    redPlayers,
    userSide,
    userRole: 'MID',
    realismMode: 'REALISTIC',
    seed,
  });
  sim.isCoachWatchMode = true;
  sim.coachPlan = activeCoach.isVipBox
    ? { earlyPlan: coachDuel.userPlan?.early?.id || 'OBJ_CONTROL', fightPlan: coachDuel.userPlan?.fight?.id || 'HARD_ENGAGE' }
    : (coachPlan || world.userCoach?.nextMatchPlan || { earlyPlan: 'OBJ_CONTROL', fightPlan: 'HARD_ENGAGE' });
  sim.coachDuel = coachDuel;
  return sim;
}

/**
 * 10. 统一身份与多帽兼任权限评估器（驱动悬浮球终端的灰色锁定态与清晰解锁提示）
 * 支持：纯选手 / 纯教练 / 教练兼任选手 / 老板(Owner) / 经理(GM) / 老板或经理兼任主教练 / 老板兼任选手
 */
export function getIdentityPermissions(world) {
  const mode = world?.meta?.mode || 'player';
  const rawHats = world?.meta?.activeHats || {
    player: mode === 'player',
    coach: mode === 'coach',
    gm: mode === 'gm',
    owner: mode === 'owner',
  };
  const coach = world?.userCoach || {};
  const career = world?.userCareer || {};
  const ownerState = world?.ownerState || null;
  const isOwner = mode === 'owner' || Boolean(rawHats.owner);
  const isGm = mode === 'gm' || Boolean(rawHats.gm);
  const isBossOrGm = isOwner || isGm;
  const hasDedicatedHiredCoach = Boolean(isBossOrGm && ownerState && ownerState.coachMode === 'hired' && ownerState.hiredCoach);
  const hats = {
    player: Boolean(rawHats.player),
    coach: hasDedicatedHiredCoach ? false : Boolean(rawHats.coach),
    gm: Boolean(rawHats.gm),
    owner: Boolean(rawHats.owner),
  };
  const isCoachPrimary = mode === 'coach' && !isBossOrGm;
  const hasCoachHat = isCoachPrimary || Boolean(hats.coach);
  const isPlayerPrimary = mode === 'player' && !isBossOrGm && !isCoachPrimary;
  const hasPlayerHat = isPlayerPrimary || Boolean(hats.player);

  const employed = isBossOrGm
    ? (!isGm || ownerState?.gmJobStatus !== 'fired_free_agent')
    : (!isCoachPrimary || coach.jobStatus === 'employed');
  const isInterim = Boolean(isCoachPrimary && !isBossOrGm && coach.isInterim);
  const canPromoteInterim = Boolean(
    isInterim &&
    employed &&
    ((coach.interimWins || 0) >= (coach.interimTargetWins || 3) || (coach.boardTrust || 0) >= 80)
  );
  const wealth = Number(career.personalWealth) || 0;
  const sn = Number(world?.meta?.currentSeasonNum) || 15;
  const eraThreshold = sn <= 3 ? 120 : sn <= 6 ? 1400 : sn <= 12 ? 9000 : 5400;
  const threshold = Number(career.ownerThreshold) && Number(career.ownerThreshold) !== 5000
    ? Number(career.ownerThreshold)
    : eraThreshold;

  // 计算展示头衔
  let jobTitle = career.jobTitle || '职业选手';
  if (isOwner) {
    jobTitle = hats.coach && hats.player
      ? '俱乐部老板兼主帅/选手'
      : hats.coach
        ? '俱乐部老板兼主教练'
        : hats.player
          ? '俱乐部老板兼注册选手'
          : '俱乐部老板（Owner）';
  } else if (isGm) {
    jobTitle = ownerState?.gmJobStatus === 'fired_free_agent'
      ? '自由经理（待业）'
      : hats.coach
        ? '俱乐部总经理兼主教练'
        : '俱乐部总经理（GM）';
  } else if (isCoachPrimary) {
    const baseCoachTitle = coach.jobStatus === 'free_agent'
      ? '自由教练（待业）'
      : (coach.jobTitle || (isInterim ? '代理主教练' : '正式主教练'));
    jobTitle = hats.player && coach.jobStatus === 'employed' ? `${baseCoachTitle}兼注册选手` : baseCoachTitle;
  }

  return {
    mode,
    activeHats: { ...hats },
    isOwner,
    isGm,
    isBossOrGm,
    hasCoachHat,
    hasPlayerHat,
    jobTitle,
    isInterim,
    canPlayPlayerMatch: hasPlayerHat && employed,
    canControlCoachBp: hasCoachHat && employed,
    canManageRosterAndTactics: (hasCoachHat || isBossOrGm) && employed,
    canSubmitWishlist: hasCoachHat && !isBossOrGm && employed && !isInterim,
    canManageOffseasonTransfers: (isBossOrGm || (hasCoachHat && !isInterim)) && employed,
    canManageClubFinance: isBossOrGm && employed,
    canPromoteInterim,
    canRetireToCoach: isPlayerPrimary,
    canAcquireClub: !isOwner,
    locks: {
      playerMatch: hasPlayerHat ? '' : '开启「兼任选手」并排入首发 5 人后可亲自上场操作英雄',
      coachBp: !hasCoachHat
        ? (isBossOrGm ? '当前已聘专职主帅；开启「兼任主教练」即可亲自上台 BP' : '需处于「代理主教练 / 正式主教练」或「兼任主教练」身份才可上台 BP')
        : (!employed ? '当前处于待业状态，请先签约新俱乐部' : ''),
      rosterEdit: !(hasCoachHat || isBossOrGm) ? '仅主教练 / 代理主教练有权调整首发替补与战术板（老板/经理可前往经营面板干预）' : (!employed ? '请先签约俱乐部' : ''),
      wishlist: isBossOrGm
        ? '你已是俱乐部决策层，可直接签人/买断/雇帅，无需递交心愿单'
        : !hasCoachHat
          ? '仅正式主教练可向俱乐部经理递交休赛期引援心愿单'
          : isInterim
            ? `代理主教练需先完成转正考核（再赢 ${Math.max(0, (coach.interimTargetWins || 3) - (coach.interimWins || 0))} 场或信任度 ≥ 80）后解锁`
            : '',
      acquireClub: isOwner
        ? '你已是俱乐部老板'
        : `需个人实缴存款达标才可收购现役战队或自建俱乐部（当前个人资产 ${wealth} 万 / ${world?.meta?.currentSeason || '当前时代'}席位基准约 ${threshold} 万；严禁选手/教练个人贷款买队）`,
    },
  };
}

/**
 * 11. 代理主教练完成考核 → 正式转正（解锁完整主教练权限 + 涨薪 + 写入生涯履历）
 */
export function promoteInterimCoachToPermanent(world) {
  if (!world?.userCoach) return { ok: false, reason: 'NO_COACH' };
  const c = world.userCoach;
  if (!c.isInterim) return { ok: false, reason: 'ALREADY_PERMANENT' };
  const meets = (c.interimWins || 0) >= (c.interimTargetWins || 3) || (c.boardTrust || 0) >= 80;
  if (!meets) {
    return { ok: false, reason: 'REQUIREMENT_NOT_MET', message: `尚未达到转正条件（当前代理胜场 ${c.interimWins || 0}/${c.interimTargetWins || 3}，信任度 ${c.boardTrust || 0}/80）` };
  }
  c.isInterim = false;
  c.jobTitle = '正式主教练';
  c.reputation = Math.min(99, (c.reputation || 70) + 5);
  c.boardTrust = Math.min(100, (c.boardTrust || 75) + 8);
  if (world.userCareer) {
    world.userCareer.jobTitle = '正式主教练';
    world.userCareer.personalWealth = (world.userCareer.personalWealth || 0) + 40; // 转正签字奖金
    world.userCareer.careerHistory = world.userCareer.careerHistory || [];
    world.userCareer.careerHistory.push({
      year: world.meta.currentYear,
      season: world.meta.currentSeason,
      clubTag: world.meta.userClubTag,
      roleTitle: '正式主教练',
      note: `由${c.originalRole || '代理主教练'}考核过关，正式转正执掌 ${world.meta.userClubTag} 教鞭（获 40 万转正奖金）`,
    });
  }
  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'COACH_PROMOTED',
    title: `${world.meta.currentYear} ${c.name} 正式转正出任 ${world.meta.userClubTag} 主教练`,
    detail: `凭亮眼执教表现征服管理层，${world.meta.userClubTag} 官宣移除代理头衔，正式扶正 ${c.name}！`,
  });
  return { ok: true, jobTitle: c.jobTitle, clubTag: world.meta.userClubTag };
}

/**
 * 12. 跨身份职业转型：现役选手退役转教练（支持选代理主教练或名宿直聘正式主教练，自动折算教练六维）
 */
export function transitionPlayerToCoach(world, { targetOrigin = 'assistant_coach', clubTag = null, playerAbility = null } = {}) {
  if (!world?.meta) return { ok: false, reason: 'NO_WORLD' };
  const origin = COACH_ROLE_ORIGINS[targetOrigin] || COACH_ROLE_ORIGINS.assistant_coach;
  const tag = String(clubTag || world.meta.userClubTag || Object.keys(world.clubs || {})[0] || 'BLG').toUpperCase();
  const ab = playerAbility || {};
  const aw = Number(ab.意识) || 82;
  const com = Number(ab.沟通) || 80;
  const adp = Number(ab.适应) || 82;
  const tf = Number(ab.团战) || 82;
  const clampAttr = (v) => Math.max(60, Math.min(96, Math.round(v)));

  const derivedAttrs = {
    draft: clampAttr(aw * 0.6 + adp * 0.4 + (origin.bonuses.draft || 0)),
    macro: clampAttr(aw * 0.55 + tf * 0.45 + (origin.bonuses.macro || 0)),
    adapt: clampAttr(adp * 0.6 + tf * 0.4 + (origin.bonuses.adapt || 0)),
    morale: clampAttr(com * 0.7 + 24 + (origin.bonuses.morale || 0)),
    scouting: clampAttr(aw * 0.5 + 36 + (origin.bonuses.scouting || 0)),
    composure: clampAttr(com * 0.5 + adp * 0.5 + (origin.bonuses.composure || 0)),
  };

  world.meta.mode = 'coach';
  world.meta.primaryRole = 'coach';
  world.meta.activeHats = { player: false, coach: true, gm: false, owner: false };
  // 清理主角原选手席位（含 __user_player__ 或同名注册选手），优先用合规同位替补顶替
  const userPKey = world.meta.userPlayerKey || '__user_player__';
  const prevClub = world.clubs?.[world.meta.userClubTag];
  if (prevClub && world.players?.[userPKey]) {
    world.players[userPKey].retired = true;
    world.players[userPKey].clubTag = null;
    prevClub.bench = (prevClub.bench || []).filter((k) => k !== userPKey);
    for (const lane of ROLES) {
      if (prevClub.roster?.[lane] === userPKey) {
        prevClub.roster[lane] = null;
        const rep = prevClub.bench.find((bk) => world.players[bk]?.role === lane && canClubSignPlayerByImportRule(world, prevClub, world.players[bk], lane));
        if (rep) {
          prevClub.bench = prevClub.bench.filter((bk) => bk !== rep);
          prevClub.roster[lane] = rep;
        }
      }
    }
  }
  world.meta.userClubTag = tag;
  if (world.clubs[tag]) {
    world.meta.userRegion = world.clubs[tag].region;
    world.clubs[tag].coachKey = '';
    world.clubs[tag].coachName = world.meta.userName || '主教练';
  }
  world.userCoach = {
    ...(world.userCoach || {}),
    name: world.meta.userName || '主教练',
    clubTag: tag,
    roleOrigin: origin.id,
    originalRole: `退役选手转${origin.originalRole}`,
    jobTitle: origin.jobTitle,
    isInterim: origin.isInterim,
    interimWins: 0,
    interimTargetWins: 3,
    jobStatus: 'employed',
    reputation: Math.max(world.userCoach?.reputation || 72, origin.reputationBase + 4),
    boardTrust: origin.trustBase,
    warnings: 0,
    attributes: derivedAttrs,
    trainingFocus: null,
    nextMatchPlan: null,
  };
  if (!world.userCareer) {
    world.userCareer = { familyBackground: 'ordinary', personalWealth: 80, ownerThreshold: 5000, careerHistory: [] };
  }
  world.userCareer.jobTitle = origin.jobTitle;
  world.userCareer.careerHistory = world.userCareer.careerHistory || [];
  world.userCareer.careerHistory.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    clubTag: tag,
    roleTitle: origin.jobTitle,
    note: `正式结束选手生涯，退役转型加盟 ${tag} 担任${origin.jobTitle}！`,
  });
  for (const m of world.schedule || []) {
    if (!m.played) m.isUserMatch = m.blueTag === tag || m.redTag === tag;
  }
  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'CAREER_TRANSITION',
    title: `${world.meta.currentYear} ${world.meta.userName} 正式退役转型 ${tag} ${origin.jobTitle}`,
    detail: `脱下战袍拿起战术板！${world.meta.userName} 带着赛场意识与人脉正式开启执教新篇章。`,
  });
  return { ok: true, clubTag: tag, jobTitle: origin.jobTitle, attributes: derivedAttrs };
}
