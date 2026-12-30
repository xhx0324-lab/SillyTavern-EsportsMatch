/**
 * 职业赛场 BP 状态机引擎
 * 支持 S1-S6 (3 Ban) 与 S7-S16 (5 Ban) 完整顺序、全局无畏征召锁英雄、智能 AI 禁选与位置交换
 */

import { ROLES } from './match_rules.js';
import {
  buildChampionAliasIndex,
  resolveChampionId,
  normalizeSignatureEntry,
} from './champion_alias.js';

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
      // 优先放入主位置（roles[0]），再回退次位置，杜绝 20 名摇摆英雄先选落错槽位！
      target =
        slots.find((s) => !s.champId && s.role === champ.roles[0]) ||
        slots.find((s) => !s.champId && champ.roles.includes(s.role));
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

// 常见 AP 伤害英雄集合（用于防止 AI 选出全 AD 菜刀队或全 AP 铁桶阵）
const AP_CHAMP_IDS = new Set([
  'Ahri', 'Akali', 'Anivia', 'Annie', 'AurelionSol', 'Aurora', 'Azir', 'Brand', 'Cassiopeia',
  'Diana', 'Ekko', 'Elise', 'Evelynn', 'Fiddlesticks', 'Fizz', 'Galio', 'Gragas', 'Gwen',
  'Heimerdinger', 'Hwei', 'Karma', 'Karthus', 'Kassadin', 'Katarina', 'Kennen', 'Leblanc',
  'Lillia', 'Lissandra', 'Lux', 'Malzahar', 'Maokai', 'Mordekaiser', 'Morgana', 'Neeko',
  'Nidalee', 'Orianna', 'Rumble', 'Ryze', 'Seraphine', 'Shyvana', 'Singed', 'Swain', 'Sylas',
  'Syndra', 'Taliyah', 'Teemo', 'TwistedFate', 'Veigar', 'Velkoz', 'Vex', 'Viktor', 'Vladimir',
  'Xerath', 'Ziggs', 'Zoe', 'Zyra', 'Sejuani', 'Amumu', 'Zac', 'Nunu', 'Kaisa', 'Corki',
]);

// 经典职业赛场强羁绊组合表（相互拉高 BP 权重）
const PRO_COMBO_PAIRS = {
  Xayah: ['Rakan'],
  Rakan: ['Xayah', 'Kaisa', 'Orianna'],
  Lucian: ['Nami', 'Milio', 'Braum'],
  Nami: ['Lucian'],
  Milio: ['Lucian', 'Jinx', 'KogMaw'],
  Zeri: ['Lulu', 'Yuumi', 'Rakan'],
  Lulu: ['Zeri', 'KogMaw', 'Jinx', 'Aphelios'],
  Yuumi: ['Zeri', 'Sivir'],
  Kalista: ['Renata', 'Nautilus', 'Thresh', 'Alistar', 'Rell'],
  Renata: ['Kalista', 'Varus', 'Draven'],
  Yasuo: ['Gragas', 'Diana', 'MonkeyKing', 'Malphite', 'Alistar', 'Nautilus'],
  Orianna: ['JarvanIV', 'Nocturne', 'Vi', 'Rell', 'Wukong', 'MonkeyKing'],
  JarvanIV: ['Orianna', 'Galio', 'Rumble', 'MissFortune'],
  Kaisa: ['Nautilus', 'Rell', 'Rakan', 'Alistar', 'Leona'],
  Caitlyn: ['Lux', 'Karma', 'Morgana'],
  Aphelios: ['Thresh', 'Lulu', 'TahmKench', 'Milio'],
  Jinx: ['Thresh', 'Lulu', 'TahmKench', 'Braum'],
  KogMaw: ['Lulu', 'Milio', 'Braum'],
  Draven: ['Nautilus', 'Renata', 'Thresh', 'Blitzcrank'],
  Sivir: ['Yuumi', 'Karma', 'Lulu'],
};

function getSidePlayerSignatures(bp, side, onlyRoles = null, aliasIndex = null) {
  const sigMap = new Map(); // canonicalChampId (and fallback name/id) -> maxProf
  for (const slot of (bp.picks?.[side] || [])) {
    if (onlyRoles && !onlyRoles.includes(slot.role)) continue;
    for (const rawSg of (slot.player?.signatures || [])) {
      const sg = normalizeSignatureEntry(rawSg, aliasIndex);
      if (!sg) continue;
      const prof = Number(sg.prof) || 90;
      if (sg.id) sigMap.set(sg.id, Math.max(sigMap.get(sg.id) || 0, prof));
      if (sg.name) sigMap.set(sg.name, Math.max(sigMap.get(sg.name) || 0, prof));
    }
  }
  return sigMap;
}

/**
 * 按战队与赛季解析主教练及其 4 维属性（供 BP 画面与 6 维 AI BP 脑联动）
 * @param {object} esportsDb
 * @param {string} teamTag
 * @param {string} seasonId
 * @param {string} regionHint
 * @param {string[]} excludeCoachIds 同场对手已占用的教练 id/name 列表（硬锁防蓝红双面教练！）
 */
export function resolveTeamCoach(esportsDb, teamTag = '', seasonId = 'S15', regionHint = '', excludeCoachIds = []) {
  const rawTag = String(teamTag || '').trim().toUpperCase();
  const TAG_ALIAS = {
    'GEN.G': 'GEN',
    'GENG': 'GEN',
    'ROGUE': 'RGE',
    'ORIGEN': 'OG',
    'SUNING': 'SN',
    'DAMWON': 'DWG',
    'DWG KIA': 'DK',
    'DPLUS KIA': 'DK',
    'TOP ESPORTS': 'TES',
    'JD GAMING': 'JDG',
    'BILIBILI GAMING': 'BLG',
    'ANYONE\'S LEGEND': 'AL',
    'EDWARD GAMING': 'EDG',
    'INVICTUS GAMING': 'IG',
    'WEIBO GAMING': 'WBG',
    'HANWHA LIFE': 'HLE',
  };
  const tag = TAG_ALIAS[rawTag] || rawTag;
  const sNum = Number(String(seasonId || 'S15').replace(/\D/g, '')) || 15;
  const yr = 2010 + sNum;
  const people = esportsDb?.people || {};
  const excludedSet = new Set(
    (Array.isArray(excludeCoachIds) ? excludeCoachIds : [excludeCoachIds])
      .filter(Boolean)
      .map((x) => String(x).trim().toLowerCase())
  );
  const isExcluded = (c) => {
    if (!c || !excludedSet.size) return false;
    return excludedSet.has(String(c.id || '').toLowerCase()) || excludedSet.has(String(c.name || '').toLowerCase());
  };

  // 全赛区主流豪门与常驻战队真实主教练直连（按真实历史年份严格切分，杜绝同赛季双队共用同一主帅）
  const FAMOUS_TEAM_COACH = {
    // LCK
    T1: yr >= 2026 ? 'tom' : (yr >= 2024 ? 'kkoma' : (yr === 2023 ? 'tom' : (yr === 2022 ? 'bengi' : (yr === 2021 ? 'daeny' : (yr === 2020 ? 'kim' : 'kkoma'))))),
    SKT: 'kkoma',
    GEN: yr >= 2026 ? 'ryu' : (yr >= 2024 ? 'kim' : (yr >= 2022 ? 'score' : (yr === 2021 ? 'helper' : 'edgar'))),
    SSG: 'edgar',
    SSW: 'homme',
    SSB: 'heart',
    HLE: yr >= 2026 ? 'homme' : (yr >= 2023 ? 'dandy' : (yr >= 2020 ? 'kezman' : 'nofe')),
    ROX: 'nofe',
    KT: yr >= 2025 ? 'score' : (yr >= 2020 ? 'hirai' : 'mafa'),
    DK: yr >= 2026 ? 'cvmax' : (yr === 2025 ? 'bengi' : (yr === 2024 ? 'zefa' : (yr === 2023 ? 'gorilla' : (yr === 2022 ? 'daeny' : (yr === 2021 ? 'kkoma' : 'zefa'))))),
    DWG: yr >= 2021 ? 'kkoma' : (yr === 2020 ? 'zefa' : 'kim'),
    NS: yr >= 2026 ? 'dandy' : (yr >= 2022 ? 'comet' : 'ssong'),
    DRX: yr >= 2026 ? 'joker_kr' : (yr === 2025 ? 'ssong' : (yr === 2024 ? 'joker_kr' : (yr === 2023 ? 'shine' : (yr === 2022 ? 'ssong' : 'cvmax')))),
    LZ: 'hirai',
    KZ: 'hirai',
    BRO: 'edgar',
    BFX: yr >= 2026 ? 'vinylcat' : 'ryu',
    FOX: 'ryu',
    LSB: yr >= 2023 ? 'ryu' : 'joker_kr',
    SB: 'yamatocannon',
    KDF: yr >= 2023 ? 'cvmax' : 'cain',
    DNF: 'ggoong',
    AF: 'vinylcat',
    AFS: 'vinylcat',
    GRF: 'cvmax',
    // LPL
    BLG: yr >= 2026 ? 'daeny' : (yr >= 2024 ? 'bigwei' : (yr === 2023 ? 'tabe' : (yr === 2022 ? 'chashao' : (yr === 2021 ? 'kim' : 'sim')))),
    JDG: yr >= 2026 ? 'tabe' : (yr === 2025 ? 'clearlove' : (yr === 2024 ? 'mafa' : (yr >= 2018 ? 'homme' : 'dgc'))),
    TES: yr >= 2026 ? 'poppy' : (yr === 2025 ? 'homme' : (yr === 2024 ? 'despa1r' : '白色月牙')),
    TOP: '白色月牙',
    EDG: yr >= 2025 ? 'maokai' : (yr === 2024 ? 'clearlove' : (yr >= 2021 ? 'maokai' : (yr === 2020 ? 'clearlove' : (yr === 2019 ? 'heart' : (yr >= 2017 ? 'nofe' : '阿布'))))),
    WBG: yr >= 2026 ? 'clearlove' : (yr === 2025 ? 'nofe' : (yr >= 2023 ? 'daeny' : 'easyhoon')),
    SN: yr >= 2020 ? 'chashao' : 'sim',
    SNG: 'sim',
    AL: yr >= 2026 ? 'bigwei' : (yr >= 2024 ? 'tabe' : (yr >= 2022 ? 'bobo' : 'steak')),
    RW: yr >= 2020 ? 'hoon' : 'steak',
    LNG: yr >= 2025 ? 'lvmao' : (yr === 2024 ? 'maokai' : (yr >= 2022 ? 'poppy' : 'corgi')),
    IG: yr >= 2026 ? 'mafa' : (yr === 2025 ? 'daeny' : (yr === 2024 ? 'noname' : (yr === 2023 ? 'despa1r' : (yr >= 2020 ? 'fly' : (yr === 2019 ? 'mafa' : (yr === 2018 ? 'kim' : 'mafa')))))),
    RNG: yr >= 2024 ? 'xiaopeng' : (yr === 2023 ? '朱开' : (yr >= 2021 ? 'tabe' : (yr === 2020 ? 'mata' : (yr === 2019 ? 'greentea' : (yr === 2018 ? 'heart' : (yr === 2017 ? 'firefox' : 'fly')))))),
    FPX: yr >= 2023 ? 'bobo' : (yr >= 2021 ? 'steak' : 'warhorse'),
    WE: yr >= 2025 ? 'teacherma' : (yr >= 2023 ? 'warhorse' : (yr >= 2020 ? 'domo' : (yr >= 2018 ? 'weixiao' : (yr === 2017 ? 'homme' : 'hiro')))),
    OMG: '明哲',
    LGD: yr >= 2022 ? '1874' : 'maizijian',
    NIP: 'maizijian',
    V5: yr >= 2022 ? 'nofe' : 'assassin',
    TT: 'chengz',
    UP: 'xiaobai',
    RA: 'loong',
    VG: yr === 2020 ? 'kkoma' : 'poohmandu',
    // LEC / EU LCS
    G2: yr >= 2026 ? 'perkz' : (yr >= 2022 ? 'dylanfalco' : 'grabbz'),
    FNC: yr >= 2025 ? 'grabbz' : (yr >= 2023 ? 'jesiz' : (yr >= 2021 ? 'yamatocannon' : (yr === 2020 ? 'mithy' : 'dylanfalco'))),
    MAD: yr >= 2024 ? 'melzhet' : 'mac',
    MDK: 'melzhet',
    MKOI: 'melzhet',
    KC: yr >= 2026 ? 'reapered' : 'yamatocannon',
    VIT: yr >= 2024 ? 'mac' : 'yamatocannon',
    RGE: 'trashy',
    BDS: 'grabbz',
    TH: yr >= 2026 ? 'nukeduck' : 'mac',
    OG: 'amazing',
    // LCS / LTA
    TL: yr >= 2024 ? 'spawn' : (yr >= 2021 ? 'reignover' : 'cain'),
    C9: yr >= 2026 ? 'mithy' : (yr >= 2024 ? 'reapered' : (yr >= 2022 ? 'mithy' : 'reapered')),
    FLY: yr >= 2024 ? 'nukeduck' : (yr >= 2021 ? 'ssong' : 'cain'),
    TSM: yr >= 2022 ? 'chawy' : 'parth',
    '100T': yr >= 2024 ? 'goldenglue' : (yr >= 2021 ? 'reapered' : 'amazing'),
    EG: yr >= 2022 ? 'damonte' : 'reapered',
    CLG: 'cain',
    IMT: 'ssong',
    // LMS / PCS / LCP / VCS
    CFO: yr >= 2025 ? 'chawy' : 'corgi',
    PSG: 'corgi',
    FW: yr >= 2019 ? 'corgi' : 'warhorse',
    AHQ: 'greentea',
    JT: 'firefox',
    GAM: 'archie',
    MVK: 'sofm',
    TSW: 'noname',
  };

  const presetKey = FAMOUS_TEAM_COACH[tag];
  if (presetKey && people[presetKey] && !isExcluded(people[presetKey])) {
    const c = people[presetKey];
    const st = c.coachStats || { draft: 86, macro: 86, adapt: 85, morale: 85, style: '职业赛训教练' };
    return { id: c.id, name: c.name || c.id, stats: st, coachStats: st };
  }

  // 分赛区兜底：避免欧美/外卡战队随机抽到 LPL/LCK 教练，同时强制跳过 excludeCoachIds
  const inferredRegion = String(regionHint || esportsDb?.clubs?.[tag]?.region || '').toUpperCase();
  const WESTERN_KEYS = ['dylanfalco', 'grabbz', 'yamatocannon', 'mac', 'melzhet', 'reapered', 'spawn', 'nukeduck', 'parth', 'mithy', 'amazing', 'jesiz', 'trashy', 'damonte'];
  const APAC_KEYS = ['chawy', 'corgi', 'archie', 'sofm', 'warhorse', 'firefox', 'chashao', 'greentea', 'dog8', 'domo'];
  let coachPool = Object.values(people).filter((p) => p?.coachStats && !isExcluded(p));
  if (/LEC|EU|LCS|NA|LTA|LLA|CBLOL/.test(inferredRegion)) {
    const wPool = WESTERN_KEYS.map((k) => people[k]).filter((p) => p?.coachStats && !isExcluded(p));
    if (wPool.length) coachPool = wPool;
  } else if (/LMS|PCS|LCP|VCS|LJL|SEA/.test(inferredRegion)) {
    const aPool = APAC_KEYS.map((k) => people[k]).filter((p) => p?.coachStats && !isExcluded(p));
    if (aPool.length) coachPool = aPool;
  }

  if (coachPool.length) {
    let h = 0;
    for (let i = 0; i < tag.length; i++) h = (h * 33 + tag.charCodeAt(i) + sNum) >>> 0;
    const picked = coachPool[h % coachPool.length];
    return { id: picked.id, name: picked.name || picked.id, stats: picked.coachStats, coachStats: picked.coachStats };
  }
  const fallbackSt = { draft: 82, macro: 82, adapt: 80, morale: 82, style: '均衡体系教练' };
  return { id: `${tag || 'Team'}主教练`, name: '主教练', stats: fallbackSt, coachStats: fallbackSt, isFallback: true };
}

/**
 * 职业级 6 维加权评分 AI 教练推荐下一步 Ban 或 Pick
 * - 维度1：场上全部 10 位职业选手的真实绝活池（Ban 针对敌方绝活，Pick 优先己方绝活）
 * - 维度2：第二轮 Ban 精准锁位（只针对对手剩余未选的空缺位置）
 * - 维度3：AP/AD 伤害结构均衡（杜绝 5 AD 菜刀队 / 4 AP 铁桶阵）
 * - 维度4：经典职业强羁绊组合（霞洛、卢娜、泽丽露露、卡莉斯塔烈娜塔等）
 * - 维度5：前排与开团硬底线
 * - 维度6：红蓝方出招顺序（1-3手抢摇摆/野核/下路，B4/B5/R5留上中 Counter 位）+ 教练 Draft 属性联动
 */
export function pickAiBpMove(
  bp,
  champions,
  {
    protagonistSignatures = [],
    opChampIds = [],
    t1ChampIds = [],
    t3ChampIds = [],
    coachDraftRating = 86,
    rng = Math.random,
  } = {}
) {
  const step = getCurrentBpStep(bp);
  if (!step) return null;
  const used = getUnavailableChampIds(bp);
  const maxSeason = bp.seasonNum || 16;
  const pool = champions.filter((c) => !used.has(c.id) && (Number(c.releaseSeason) || 1) <= maxSeason);
  if (!pool.length) return null;

  const aliasIndex = buildChampionAliasIndex(champions);
  const protagSigIdSet = new Set();
  for (const rawSig of (protagonistSignatures || [])) {
    const cid = resolveChampionId(rawSig, aliasIndex);
    if (cid) protagSigIdSet.add(cid);
    if (typeof rawSig === 'string' && rawSig.trim()) protagSigIdSet.add(rawSig.trim());
  }
  const opSet = new Set(opChampIds);
  const t1Set = new Set(t1ChampIds);
  const t3Set = new Set(t3ChampIds);
  const mySide = step.side;
  const enemySide = mySide === 'BLUE' ? 'RED' : 'BLUE';
  const myEmptyRoles = bp.picks[mySide].filter((s) => !s.champId).map((s) => s.role);
  const enemyEmptyRoles = bp.picks[enemySide].filter((s) => !s.champId).map((s) => s.role);
  const myPickedIds = bp.picks[mySide].filter((s) => s.champId).map((s) => s.champId);
  const enemyPickedIds = bp.picks[enemySide].filter((s) => s.champId).map((s) => s.champId);
  const isPhase2 = step.slot >= 3;
  const draftSkill = Number(coachDraftRating) || 86;

  // 教练水平决定决策精准度：名帅(>=90)只从 Top2 选；普通(78-89) Top3；头铁教练(<78) Top6（偶有放OP/阴间BP）
  const pickFromScored = (scored) => {
    scored.sort((a, b) => b.score - a.score);
    const topK = draftSkill >= 91 ? 2 : draftSkill >= 80 ? 3 : 6;
    const slice = scored.slice(0, Math.min(topK, scored.length));
    const idx = draftSkill >= 90 && rng() < 0.72 ? 0 : Math.floor(rng() * slice.length);
    return slice[idx].champ.id;
  };

  if (step.type === 'BAN') {
    const enemySigs = getSidePlayerSignatures(bp, enemySide, isPhase2 ? enemyEmptyRoles : null, aliasIndex);
    const scored = pool.map((c) => {
      let score = 10 + rng() * (draftSkill >= 90 ? 5 : 14);
      const primaryRole = c.roles?.[0];
      const matchesEnemyEmpty = (c.roles || []).some((r) => enemyEmptyRoles.includes(r));

      // 维度2：二轮 Ban 严格锁定对手空缺位置！
      if (isPhase2) {
        if (matchesEnemyEmpty) score += 42;
        else score -= 60;
      }

      // 维度1：针对敌方明星与主角绝活（仅当主角对应位置仍为空时才给绝活 Ban 加成）
      const sigProf = enemySigs.get(c.id) || enemySigs.get(c.name) || 0;
      if (sigProf > 0) score += 26 + (sigProf - 85) * 1.4;
      const protagRoleStillOpen = !bp.userRole || enemyEmptyRoles.includes(bp.userRole);
      if (mySide !== bp.userSide && protagRoleStillOpen && (protagSigIdSet.has(c.id) || protagSigIdSet.has(c.name))) {
        score += 30;
      }

      // 版本 T0 (OP) / T1 优先级
      if (opSet.has(c.id)) score += draftSkill >= 82 ? 32 : 16;
      else if (t1Set.has(c.id)) score += draftSkill >= 82 ? 12 : 6;

      // 维度4：拆散对面已亮出的强组合（比如对面已经一抢了霞，立刻 Ban 洛！）
      for (const eid of enemyPickedIds) {
        if ((PRO_COMBO_PAIRS[eid] || []).includes(c.id)) score += 36;
      }

      if ((NICHE_OFFMETA_IDS.has(c.id) || t3Set.has(c.id)) && !sigProf && !opSet.has(c.id) && !t1Set.has(c.id)) score -= 40;
      if (primaryRole === 'MID' || primaryRole === 'JUG' || primaryRole === 'ADC') score += 4;
      return { champ: c, score };
    });
    return pickFromScored(scored);
  }

  // ===== PICK 阶段（6 维加权评分） =====
  const mySigs = getSidePlayerSignatures(bp, mySide, myEmptyRoles, aliasIndex);
  const myPickedChamps = myPickedIds.map((id) => champions.find((c) => c.id === id)).filter(Boolean);
  const myApCount = myPickedChamps.filter((c) => AP_CHAMP_IDS.has(c.id)).length;
  const myAdCount = myPickedChamps.filter((c) => !AP_CHAMP_IDS.has(c.id) && c.roles?.[0] !== 'SUP').length;
  const hasFrontline = myPickedChamps.some((c) => c.archetype === 'engage' || c.archetype === 'bruiser');
  const myPickCount = myPickedIds.length;

  // 严格优先从主分路命中空位的合法职业英雄中评分
  const primaryPool = pool.filter((c) => myEmptyRoles.includes(c.roles?.[0]));
  const candidatePool = primaryPool.length ? primaryPool : pool.filter((c) => (c.roles || []).some((r) => myEmptyRoles.includes(r)));
  const activePool = candidatePool.length ? candidatePool : pool;

  const scored = activePool.map((c) => {
    let score = 20 + rng() * (draftSkill >= 90 ? 6 : 15);
    const pRole = c.roles?.[0];
    const isAp = AP_CHAMP_IDS.has(c.id);

    // 偏门/T3 过滤（除非绝活或版本 T0/T1；仅当主角位置空缺时才套用主角招牌加成）
    const sigProf = mySigs.get(c.id) || mySigs.get(c.name) || 0;
    const myProtagOpen = !bp.userRole || myEmptyRoles.includes(bp.userRole);
    const isProtSig = mySide === bp.userSide && myProtagOpen && (protagSigIdSet.has(c.id) || protagSigIdSet.has(c.name));
    if ((NICHE_OFFMETA_IDS.has(c.id) || t3Set.has(c.id)) && !sigProf && !isProtSig && !opSet.has(c.id) && !t1Set.has(c.id)) {
      score -= 65;
    }

    // 维度1：全员绝活与主角招牌
    if (sigProf > 0) score += 28 + (sigProf - 85) * 1.5;
    if (isProtSig) score += 34;

    // 版本梯度：T0(OP) > T1(强势) > T2(常规)
    if (opSet.has(c.id)) score += 30;
    else if (t1Set.has(c.id)) score += 14;

    // 维度3：AP / AD 伤害结构硬平衡
    if (myPickCount >= 2 && pRole !== 'SUP') {
      if (myAdCount >= 2 && myApCount === 0) {
        score += isAp ? 34 : -22;
      } else if (myApCount >= 3 && isAp) {
        score -= 28;
      }
    }

    // 维度4：经典职业组合强羁绊
    for (const mid of myPickedIds) {
      if ((PRO_COMBO_PAIRS[mid] || []).includes(c.id)) score += 38;
    }

    // 维度5：前排与开团硬底线
    if (myPickCount >= 2 && !hasFrontline) {
      if (c.archetype === 'engage' || c.archetype === 'bruiser') score += 32;
      else if (myPickCount >= 3 && (pRole === 'TOP' || pRole === 'SUP' || pRole === 'JUG')) score -= 18;
    }

    // 维度6：红蓝方出招顺序（1-3手抢摇摆/野核/下路/中路，把上/中 Counter 留到后两手）
    if (!isPhase2) {
      if (pRole === 'JUG' || pRole === 'ADC' || pRole === 'MID') score += 10;
      if ((c.roles || []).length >= 2) score += 8; // 摇摆位加分
      if (pRole === 'TOP' && myPickCount === 0) score -= 8; // 一楼尽量不盲亮上单被康特
    } else {
      if (pRole === 'TOP' || pRole === 'MID') score += 12; // 后两手康特位
    }

    return { champ: c, score };
  });

  return pickFromScored(scored);
}
