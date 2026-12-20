/**
 * 职业赛场 BP 状态机引擎
 * 支持 S1-S6 (3 Ban) 与 S7-S16 (5 Ban) 完整顺序、全局无畏征召锁英雄、智能 AI 禁选与位置交换
 */

import { ROLES } from './match_rules.js';

export const BP_SEQUENCE_5BAN = [
  // 第一轮 Ban (6)
  { type: 'BAN', side: 'BLUE', slot: 0, phase: '第一轮禁用' },
  { type: 'BAN', side: 'RED', slot: 0, phase: '第一轮禁用' },
  { type: 'BAN', side: 'BLUE', slot: 1, phase: '第一轮禁用' },
  { type: 'BAN', side: 'RED', slot: 1, phase: '第一轮禁用' },
  { type: 'BAN', side: 'BLUE', slot: 2, phase: '第一轮禁用' },
  { type: 'BAN', side: 'RED', slot: 2, phase: '第一轮禁用' },
  // 第一轮 Pick (6)
  { type: 'PICK', side: 'BLUE', slot: 0, phase: '第一轮选用' },
  { type: 'PICK', side: 'RED', slot: 0, phase: '第一轮选用' },
  { type: 'PICK', side: 'RED', slot: 1, phase: '第一轮选用' },
  { type: 'PICK', side: 'BLUE', slot: 1, phase: '第一轮选用' },
  { type: 'PICK', side: 'BLUE', slot: 2, phase: '第一轮选用' },
  { type: 'PICK', side: 'RED', slot: 2, phase: '第一轮选用' },
  // 第二轮 Ban (4)
  { type: 'BAN', side: 'RED', slot: 3, phase: '第二轮禁用' },
  { type: 'BAN', side: 'BLUE', slot: 3, phase: '第二轮禁用' },
  { type: 'BAN', side: 'RED', slot: 4, phase: '第二轮禁用' },
  { type: 'BAN', side: 'BLUE', slot: 4, phase: '第二轮禁用' },
  // 第二轮 Pick (4)
  { type: 'PICK', side: 'RED', slot: 3, phase: '第二轮选用' },
  { type: 'PICK', side: 'BLUE', slot: 3, phase: '第二轮选用' },
  { type: 'PICK', side: 'BLUE', slot: 4, phase: '第二轮选用' },
  { type: 'PICK', side: 'RED', slot: 4, phase: '第二轮选用' },
];

export const BP_SEQUENCE_3BAN = [
  { type: 'BAN', side: 'BLUE', slot: 0, phase: '禁用阶段' },
  { type: 'BAN', side: 'RED', slot: 0, phase: '禁用阶段' },
  { type: 'BAN', side: 'BLUE', slot: 1, phase: '禁用阶段' },
  { type: 'BAN', side: 'RED', slot: 1, phase: '禁用阶段' },
  { type: 'BAN', side: 'BLUE', slot: 2, phase: '禁用阶段' },
  { type: 'BAN', side: 'RED', slot: 2, phase: '禁用阶段' },
  { type: 'PICK', side: 'BLUE', slot: 0, phase: '选用阶段' },
  { type: 'PICK', side: 'RED', slot: 0, phase: '选用阶段' },
  { type: 'PICK', side: 'RED', slot: 1, phase: '选用阶段' },
  { type: 'PICK', side: 'BLUE', slot: 1, phase: '选用阶段' },
  { type: 'PICK', side: 'BLUE', slot: 2, phase: '选用阶段' },
  { type: 'PICK', side: 'RED', slot: 2, phase: '选用阶段' },
  { type: 'PICK', side: 'RED', slot: 3, phase: '选用阶段' },
  { type: 'PICK', side: 'BLUE', slot: 3, phase: '选用阶段' },
  { type: 'PICK', side: 'BLUE', slot: 4, phase: '选用阶段' },
  { type: 'PICK', side: 'RED', slot: 4, phase: '选用阶段' },
];

export function createBpState({
  banCountPerTeam = 5,
  seasonNum = 16,
  fearless = false,
  fearlessUsedIds = [],
  userSide = 'BLUE',
  blueTeam = { tag: 'BLUE', players: [] },
  redTeam = { tag: 'RED', players: [] },
} = {}) {
  const sequence = banCountPerTeam === 3 ? BP_SEQUENCE_3BAN : BP_SEQUENCE_5BAN;
  return {
    banCountPerTeam: banCountPerTeam === 3 ? 3 : 5,
    seasonNum: Number(seasonNum) || 16,
    fearless: !!fearless,
    fearlessLocked: [...new Set(fearlessUsedIds)],
    userSide,
    sequence,
    stepIndex: 0,
    finished: false,
    bans: {
      BLUE: Array(banCountPerTeam === 3 ? 3 : 5).fill(null),
      RED: Array(banCountPerTeam === 3 ? 3 : 5).fill(null),
    },
    picks: {
      BLUE: ROLES.map((role, idx) => ({
        role,
        player: blueTeam.players?.[idx] || { ign: `Blue${idx + 1}`, role },
        champId: null,
      })),
      RED: ROLES.map((role, idx) => ({
        role,
        player: redTeam.players?.[idx] || { ign: `Red${idx + 1}`, role },
        champId: null,
      })),
    },
    history: [],
  };
}

export function getCurrentBpStep(bp) {
  if (bp.finished || bp.stepIndex >= bp.sequence.length) return null;
  return bp.sequence[bp.stepIndex];
}

export function getUnavailableChampIds(bp) {
  const set = new Set();
  for (const id of bp.bans.BLUE) if (id) set.add(id);
  for (const id of bp.bans.RED) if (id) set.add(id);
  for (const s of bp.picks.BLUE) if (s.champId) set.add(s.champId);
  for (const s of bp.picks.RED) if (s.champId) set.add(s.champId);
  if (bp.fearless) {
    for (const id of bp.fearlessLocked) set.add(id);
  }
  return set;
}

export function canSelectChampion(bp, champId, championsById = null) {
  if (bp.finished || !champId) return false;
  if (championsById && championsById[champId]) {
    const rs = Number(championsById[champId].releaseSeason) || 1;
    if (rs > (bp.seasonNum || 16)) return false;
  }
  return !getUnavailableChampIds(bp).has(champId);
}

/**
 * 执行一步 Ban 或 Pick
 */
export function applyBpAction(bp, champId, championsById) {
  const step = getCurrentBpStep(bp);
  if (!step) return { ok: false, reason: 'BP 已完成' };
  if (!canSelectChampion(bp, champId, championsById)) {
    const c = championsById?.[champId];
    if (c && (Number(c.releaseSeason) || 1) > (bp.seasonNum || 16)) {
      return { ok: false, reason: `${c.name} 于 S${c.releaseSeason} 才上线，S${bp.seasonNum} 赛季尚未登场` };
    }
    return { ok: false, reason: '该英雄已被禁用、选用或处于全局 BP 锁定中' };
  }

  if (step.type === 'BAN') {
    bp.bans[step.side][step.slot] = champId;
  } else {
    // 优先放入符合该英雄位置的空槽，否则放入第一个空槽
    const slots = bp.picks[step.side];
    const champ = championsById?.[champId];
    let target = null;
    if (champ && Array.isArray(champ.roles)) {
      target = slots.find((s) => !s.champId && champ.roles.includes(s.role));
    }
    if (!target) {
      target = slots.find((s) => !s.champId);
    }
    if (!target) return { ok: false, reason: '该方已选满 5 位英雄' };
    target.champId = champId;
  }

  bp.history.push({
    stepIndex: bp.stepIndex,
    type: step.type,
    side: step.side,
    phase: step.phase,
    champId,
  });
  bp.stepIndex += 1;
  if (bp.stepIndex >= bp.sequence.length) {
    bp.finished = true;
  }
  return { ok: true, step };
}

/**
 * 撤销上一步 BP
 */
export function undoBpAction(bp) {
  if (!bp.history.length) return false;
  const last = bp.history.pop();
  if (last.type === 'BAN') {
    const idx = bp.bans[last.side].lastIndexOf(last.champId);
    if (idx >= 0) bp.bans[last.side][idx] = null;
  } else {
    const slot = bp.picks[last.side].find((s) => s.champId === last.champId);
    if (slot) slot.champId = null;
  }
  bp.stepIndex = last.stepIndex;
  bp.finished = false;
  return true;
}

/**
 * 交换同方两个位置的已选英雄（用于 BP 完成后或中途摇摆位换位）
 */
export function swapPickRoles(bp, side, roleA, roleB) {
  const slots = bp.picks[side];
  if (!slots) return false;
  const a = slots.find((s) => s.role === roleA);
  const b = slots.find((s) => s.role === roleB);
  if (!a || !b || a === b) return false;
  const tmp = a.champId;
  a.champId = b.champId;
  b.champId = tmp;
  return true;
}

// 偏门/娱乐/非主流常规赛英雄（AI BP 除非版本 OP 或选手绝活，否则极低优先级，杜绝莫名选出死歌打野等奇葩阵容）
const NICHE_OFFMETA_IDS = new Set([
  'Karthus', 'Shaco', 'Teemo', 'MasterYi', 'Singed', 'Tryndamere', 'Yorick', 'Nasus',
  'Warwick', 'Amumu', 'Rammus', 'Nunu', 'Evelynn', 'Fiddlesticks', 'Kayn', 'Briar',
  'Fizz', 'Katarina', 'Lux', 'Brand', 'Velkoz', 'Xerath', 'Heimerdinger', 'Malzahar',
  'Quinn', 'Illaoi', 'Garen', 'Darius', 'Mordekaiser', 'DrMundo', 'Twitch', 'Vayne',
]);

/**
 * 智能 AI 教练推荐下一步 Ban 或 Pick
 */
export function pickAiBpMove(bp, champions, { protagonistSignatures = [], opChampIds = [], rng = Math.random } = {}) {
  const step = getCurrentBpStep(bp);
  if (!step) return null;
  const used = getUnavailableChampIds(bp);
  const maxSeason = bp.seasonNum || 16;
  const pool = champions.filter((c) => !used.has(c.id) && (Number(c.releaseSeason) || 1) <= maxSeason);
  if (!pool.length) return null;
  const opSet = new Set(opChampIds);

  if (step.type === 'BAN') {
    // 若是敌方 Ban，优先针对主角绝活英雄或当季版本 OP
    if (step.side !== bp.userSide && protagonistSignatures.length) {
      const targetSigs = pool.filter((c) =>
        protagonistSignatures.includes(c.name) || protagonistSignatures.includes(c.id)
      );
      if (targetSigs.length && rng() < 0.55) {
        return targetSigs[Math.floor(rng() * targetSigs.length)].id;
      }
    }
    const opPool = pool.filter((c) => opSet.has(c.id));
    if (opPool.length && rng() < 0.65) {
      return opPool[Math.floor(rng() * opPool.length)].id;
    }
    const priority = pool.filter((c) => ['engage', 'hypercarry', 'assassin'].includes(c.archetype));
    const candidates = priority.length ? priority : pool;
    return candidates[Math.floor(rng() * Math.min(20, candidates.length))].id;
  }

  // PICK：先找当前队伍还缺哪些位置
  const emptyRoles = bp.picks[step.side].filter((s) => !s.champId).map((s) => s.role);
  // 优先只从“主分路（roles[0]）精确命中空位”的常规职业英雄里选，并过滤偏门娱乐英雄，避免选出死歌打野等离谱阵容
  const primaryMatches = pool.filter((c) => emptyRoles.includes(c.roles[0]));
  const proPrimary = primaryMatches.filter((c) => !NICHE_OFFMETA_IDS.has(c.id) || opSet.has(c.id));
  const roleMatches = proPrimary.length
    ? proPrimary
    : primaryMatches.length
      ? primaryMatches
      : pool.filter((c) => c.roles.some((r) => emptyRoles.includes(r)));
  const candidates = roleMatches.length ? roleMatches : pool;

  // 若是我方选人且包含主角绝活/招牌英雄，优先抢主角拿手英雄（更贴合实战）
  if (step.side === bp.userSide && protagonistSignatures.length) {
    const sigMatches = candidates.filter((c) => protagonistSignatures.includes(c.name) || protagonistSignatures.includes(c.id));
    if (sigMatches.length && rng() < 0.65) {
      return sigMatches[Math.floor(rng() * sigMatches.length)].id;
    }
  }

  // 高优先级抢当季版本 OP 英雄（提高职业赛场阵容合理性）
  const opRoleMatches = candidates.filter((c) => opSet.has(c.id));
  if (opRoleMatches.length && rng() < 0.78) {
    return opRoleMatches[Math.floor(rng() * opRoleMatches.length)].id;
  }

  // 若队伍缺开团/前排，后几手强力倾向补开团或战士前排
  const pickedArchs = bp.picks[step.side]
    .filter((s) => s.champId)
    .map((s) => champions.find((c) => c.id === s.champId)?.archetype);
  if (!pickedArchs.includes('engage') && !pickedArchs.includes('bruiser')) {
    const front = candidates.filter((c) => c.archetype === 'engage' || c.archetype === 'bruiser');
    if (front.length && rng() < 0.72) {
      return front[Math.floor(rng() * front.length)].id;
    }
  }
  return candidates[Math.floor(rng() * candidates.length)].id;
}
