/**
 * S1–S16 英雄联盟赛季机制规则与能力权重引擎
 * 与《电竞之路V1.5》mvu_zod 及 [核心]版本与时代 保持 100% 同口径
 */

export const ROLES = ['TOP', 'JUG', 'MID', 'ADC', 'SUP'];

export const ROLE_CN = {
  TOP: '上单',
  JUG: '打野',
  MID: '中单',
  ADC: '射手',
  SUP: '辅助',
};

export const CN_TO_ROLE = {
  上单: 'TOP',
  打野: 'JUG',
  中单: 'MID',
  射手: 'ADC',
  下路: 'ADC',
  辅助: 'SUP',
};

export const ABILITY_DIMS = ['进攻', '防守', '发育', '团战', '支援', '操作', '反应', '意识', '沟通', '适应'];

export const POSITION_WEIGHTS = {
  TOP: [22, 18, 14, 12, 4, 10, 5, 5, 5, 5],
  JUG: [4, 4, 12, 12, 28, 8, 5, 14, 10, 3],
  MID: [18, 8, 18, 13, 18, 8, 3, 5, 6, 3],
  ADC: [14, 8, 24, 24, 3, 14, 5, 3, 3, 2],
  SUP: [3, 8, 4, 18, 24, 7, 6, 18, 10, 2],
};

/**
 * 解析赛季号 (S1-S16) 与日期 (YYYY-MM-DD)，返回精确到日的版本机制开关
 */
export function resolveSeasonMechanics(seasonId = 'S15', dateStr = '') {
  const sm = String(seasonId || 'S15').toUpperCase().match(/S(\d{1,2})/);
  const seasonNum = sm ? Math.min(16, Math.max(1, Number(sm[1]))) : 15;
  const normalizedSeason = `S${seasonNum}`;
  const defaultYear = 2010 + seasonNum;

  const dm = String(dateStr || '').match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  const year = dm ? Number(dm[1]) : defaultYear;
  const month = dm ? Number(dm[2]) : (seasonNum === 16 ? 2 : 3);
  const day = dm ? Number(dm[3] || 15) : 15;
  const ym = year * 100 + month;
  const ymd = year * 10000 + month * 100 + day;

  const hasElementalDragons = ym >= 201605;
  const hasElderDragon = ym >= 201605;
  const hasHerald = ym >= 201511;
  const hasPlates = ym >= 201811;
  const hasDragonSoul = ym >= 201911;
  const hasGrubs = ym >= 202401;
  // 厄塔汗仅存在于 2025-01-01 至 2026-01-07 (S16 V26.01 起移除)
  const hasAtakhan = ymd >= 20250101 && ymd < 20260108;
  const hasRoleQuests = ymd >= 20260108;
  const banCountPerTeam = seasonNum >= 7 ? 5 : 3;
  const fearlessDefault = seasonNum >= 15;

  const summaryTags = [];
  summaryTags.push(`${banCountPerTeam} Ban`);
  if (fearlessDefault) summaryTags.push('全局无畏征召');
  if (hasPlates) summaryTags.push('防御塔镀层');
  if (hasElementalDragons) summaryTags.push('元素龙');
  if (hasDragonSoul) summaryTags.push('龙魂');
  if (hasGrubs) summaryTags.push('虚空巢虫');
  if (hasHerald) summaryTags.push('峡谷先锋');
  if (hasAtakhan) summaryTags.push('厄塔汗');
  if (hasRoleQuests) summaryTags.push('五路分路任务');

  return {
    seasonId: normalizedSeason,
    seasonNum,
    date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    banCountPerTeam,
    fearlessDefault,
    hasElementalDragons,
    hasElderDragon,
    hasHerald,
    hasPlates,
    hasDragonSoul,
    hasGrubs,
    hasAtakhan,
    hasRoleQuests,
    summaryTags,
  };
}

export const SEASON_SPLIT_LABELS = {
  SPRING: '春季赛 / 第一赛段',
  MSI: '季中赛 (MSI)',
  SUMMER: '夏季赛 / 赛中版本',
  WORLDS: '全球总决赛版本',
};

/**
 * 按赛事名称与日期识别当前所属版本赛段（SPRING / MSI / SUMMER / WORLDS）
 */
export function resolveSeasonSplit(dateStr = '', tournament = '') {
  const t = String(tournament || '').trim();
  if (/全球总决赛|世界赛|Worlds|S\d+\s*总决赛/i.test(t)) return 'WORLDS';
  if (/MSI|季中|全球先锋赛|First\s*Stand/i.test(t)) return 'MSI';
  if (/夏季|Summer|第三赛段|石油杯|EWC|亚运|冒泡赛|资格赛/i.test(t)) return 'SUMMER';
  if (/春季|Spring|第一赛段|德玛西亚杯|KeSPA|LCK\s*Cup|季前赛/i.test(t)) return 'SPRING';

  const dm = String(dateStr || '').match(/^(\d{4})-(\d{2})/);
  if (dm) {
    const month = Number(dm[2]);
    if (month <= 4) return 'SPRING';
    if (month === 5) return 'MSI';
    if (month <= 8) return 'SUMMER';
    return 'WORLDS';
  }
  return 'SUMMER';
}

// 赛场常青 T1 候选基准池（按上线赛季自动过滤，排除当期 T0 后构成各赛段 T1 强势英雄池）
const PRO_STAPLE_T1_POOL = [
  'LeeSin', 'Orianna', 'Azir', 'Thresh', 'Nautilus', 'Alistar', 'Braum', 'Rakan', 'Leona', 'Rell',
  'Gnar', 'Renekton', 'Aatrox', 'Jax', 'Camille', 'Ornn', 'Rumble', 'Gragas', 'Poppy', 'Shen',
  'Sejuani', 'JarvanIV', 'Vi', 'XinZhao', 'Maokai', 'Viego', 'Elise', 'Graves', 'Nidalee', 'Trundle',
  'Syndra', 'Ahri', 'Taliyah', 'Sylas', 'Viktor', 'Corki', 'Ryze', 'Leblanc', 'Lissandra', 'Galio', 'Akali',
  'Ezreal', 'Lucian', 'Varus', 'Ashe', 'Xayah', 'Kaisa', 'Jhin', 'Caitlyn', 'Aphelios', 'Jinx', 'Kalista', 'Zeri',
  'Lulu', 'Karma', 'Renata', 'TahmKench', 'KSante', 'Ambessa', 'Aurora', 'Skarner',
];

// 非版本常规路人/偏门冷门池（若当期不在 T0/T1，则归为 T3 冷门英雄）
export const OFFMETA_T3_BASE_IDS = [
  'Karthus', 'Shaco', 'Teemo', 'MasterYi', 'Singed', 'Tryndamere', 'Yorick', 'Nasus',
  'Warwick', 'Amumu', 'Rammus', 'Nunu', 'Evelynn', 'Fiddlesticks', 'Kayn', 'Briar',
  'Fizz', 'Katarina', 'Lux', 'Brand', 'Velkoz', 'Xerath', 'Heimerdinger', 'Malzahar',
  'Quinn', 'Illaoi', 'Garen', 'Darius', 'Mordekaiser', 'DrMundo', 'Twitch', 'Vayne',
  'Naafiri', 'Swain', 'Zyra', 'Belveth',
];

// 明确在某赛段被大砍跌出 T1 的典型版本案例（如 S13 MSI 后杰斯惨遭大砍，世界赛归回 T2）
const SPLIT_NERFED_OUT_OF_T1 = {
  'S13:SUMMER': ['Jayce'],
  'S13:WORLDS': ['Jayce', 'Zeri', 'Annie', 'Lulu'],
  'S14:WORLDS': ['TwistedFate', 'Corki', 'Tristana'],
};

/**
 * 判定英雄在当期版本的梯度等级：T0 (OP) / T1 (强势) / T2 (常规) / T3 (冷门)
 */
export function getChampionMetaTier(champId, opChampIds = [], t1ChampIds = [], t3ChampIds = []) {
  if (!champId) return 'T2';
  const opSet = opChampIds instanceof Set ? opChampIds : new Set(opChampIds);
  if (opSet.has(champId)) return 'T0';
  const t1Set = t1ChampIds instanceof Set ? t1ChampIds : new Set(t1ChampIds);
  if (t1Set.has(champId)) return 'T1';
  const t3Set = t3ChampIds instanceof Set ? t3ChampIds : new Set(t3ChampIds);
  if (t3Set.has(champId)) return 'T3';
  return 'T2';
}

/**
 * 按赛季 + 赛段/日期精准读取当期版本四级梯度（T0/OP、T1、T2、T3），兼容旧版单数组并过滤未上线英雄
 */
export function resolveSeasonOpChamps(seasonMeta = {}, seasonId = 'S15', { date = '', tournament = '', champions = null } = {}) {
  const sm = String(seasonId || 'S15').toUpperCase().match(/S(\d{1,2})/);
  const seasonNum = sm ? Math.min(16, Math.max(1, Number(sm[1]))) : 15;
  const key = `S${seasonNum}`;
  const entry = seasonMeta?.[key];
  const split = resolveSeasonSplit(date, tournament);
  const splitLabel = SEASON_SPLIT_LABELS[split] || '常规版本';
  const byId = Array.isArray(champions) && champions.length ? new Map(champions.map((c) => [c.id, c])) : null;
  const isReleased = (id) => {
    if (!byId) return true;
    const c = byId.get(id);
    return Boolean(c && (Number(c.releaseSeason) || 1) <= seasonNum);
  };

  let t0List = [];
  const otherSplitOp = [];
  if (Array.isArray(entry)) {
    t0List = entry;
  } else if (entry && typeof entry === 'object') {
    t0List = entry[split] || entry.WORLDS || entry.SUMMER || entry.SPRING || [];
    for (const [spKey, arr] of Object.entries(entry)) {
      if (spKey !== split && Array.isArray(arr)) otherSplitOp.push(...arr);
    }
  }

  const t0Set = new Set(t0List.filter(isReleased));
  const nerfedOut = new Set(SPLIT_NERFED_OUT_OF_T1[`${key}:${split}`] || []);

  // T1：同赛季其余赛段的强势英雄 + 该时代赛场常青强势英雄（排除已入 T0 与明确大砍跌出梯度的英雄）
  const t1Candidates = [...otherSplitOp, ...PRO_STAPLE_T1_POOL];
  const t1Set = new Set();
  for (const id of t1Candidates) {
    if (t0Set.has(id) || nerfedOut.has(id) || !isReleased(id)) continue;
    t1Set.add(id);
  }

  // T3：偏门冷门英雄（排除当期处于 T0 或 T1 的版本特例，例如 S5 诺手/铁男、S14 夏火男）
  const t3Set = new Set();
  for (const id of OFFMETA_T3_BASE_IDS) {
    if (t0Set.has(id) || t1Set.has(id) || !isReleased(id)) continue;
    t3Set.add(id);
  }

  const opChampIds = [...t0Set];
  const t1ChampIds = [...t1Set];
  const t3ChampIds = [...t3Set];

  return {
    seasonId: key,
    split,
    splitLabel,
    opChampIds,
    t0ChampIds: opChampIds,
    t1ChampIds,
    t3ChampIds,
  };
}

/**
 * 手动改名覆盖键：常规对阵按战队名绑定（换边自动随队走，绝不顶掉对手同位置）；同队内战才按红蓝边存储
 */
export function resolveRosterOverrideKey(side = 'BLUE', teamTag = '', blueTeamTag = '', redTeamTag = '') {
  const bTag = String(blueTeamTag || '').trim().toUpperCase();
  const rTag = String(redTeamTag || '').trim().toUpperCase();
  const t = String(teamTag || (side === 'BLUE' ? bTag : rTag)).trim().toUpperCase();
  if (bTag && rTag && bTag !== rTag && t) return `TEAM:${t}`;
  return `SIDE:${side === 'RED' ? 'RED' : 'BLUE'}`;
}

/**
 * 换边时互换同队内战（SIDE:BLUE <-> SIDE:RED）的手动名单覆盖；常规对阵的 TEAM:* 覆盖天然随战队名走无需互换
 */
export function swapSideRosterOverrides(overrides = {}) {
  if (!overrides || typeof overrides !== 'object') return {};
  const tmp = overrides['SIDE:BLUE'];
  overrides['SIDE:BLUE'] = overrides['SIDE:RED'] || {};
  overrides['SIDE:RED'] = tmp || {};
  return overrides;
}

/**
 * 统一解析 S1–S16 全赛区全赛段的真实赛制（BO1/BO2/BO3/BO5）、赛事标题与全局 BP 开关
 * 优先级：赛事/轮次显式写出 BO > MVU 显式非默认 BO > S1–S16 历史赛制表 & 正文关键词推导
 */
export function resolveMatchFormat({
  seasonId = 'S15',
  date = '',
  region = 'LPL',
  eventName = '',
  roundName = '',
  mvuBo = null,
  chatText = '',
  seasonName = '',
} = {}) {
  const sm = String(seasonId || 'S15').toUpperCase().match(/S(\d{1,2})/);
  const seasonNum = sm ? Math.min(16, Math.max(1, Number(sm[1]))) : 15;
  const year = 2010 + seasonNum;
  const dm = String(date || '').match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  const month = dm ? Number(dm[2]) : 3;
  const reg = String(region || 'LPL').toUpperCase();

  const cleanStr = (s) => {
    const t = String(s || '').trim();
    return /^(暂无|无|none|null|undefined|-)$/i.test(t) ? '' : t;
  };
  const ev = cleanStr(eventName);
  const rd = cleanStr(roundName);
  const metaText = `${ev} ${rd}`.trim();
  const recentText = String(chatText || '').slice(-1200);
  const scanText = metaText || recentText;

  const parseBoVal = (raw) => {
    if (raw === null || raw === undefined || raw === '') return null;
    const s = String(raw).toUpperCase();
    const m = s.match(/BO\s*([1235])/) || s.match(/^([1235])$/);
    if (!m) return null;
    return `BO${m[1]}`;
  };

  const explicitMetaBo = parseBoVal(metaText);
  const parsedMvuBo = parseBoVal(mvuBo);
  const explicitChatBo = (() => {
    const m = recentText.match(/\bBO\s*([1235])\b/i);
    return m ? `BO${m[1]}` : null;
  })();

  let inferredBo = 'BO3';
  let strongRule = false;
  let inferredFearless = seasonNum >= 15;
  let defaultTitle = `${seasonName || `${year} ${reg}`} 常规赛`;

  const isPlayoffOrKo = /季后赛|淘汰赛|骑士之路|冒泡赛|资格赛|决赛|半决赛|四强|八强|胜者组|败者组|Playoffs|Knockout|Finals/i.test(scanText);
  const isFirstStand = /全球先锋赛|先锋赛|First\s*Stand/i.test(scanText);
  const isWorlds = /全球总决赛|世界赛|Worlds|S\d+\s*总决赛/i.test(scanText);
  const isMsi = /\bMSI\b|季中冠军赛|季中赛/i.test(scanText);
  const isEwc = /\bEWC\b|石油杯|电竞世界杯/i.test(scanText);
  const isDemacia = /德玛西亚杯|德杯/i.test(scanText);

  if (isFirstStand) {
    defaultTitle = `${year} 全球先锋赛 (First Stand)`;
    inferredFearless = true;
    strongRule = true;
    if (seasonNum >= 16) {
      // 2026 起扩军 8 队，小组赛与淘汰赛全程 BO5
      inferredBo = 'BO5';
    } else {
      // 2025 首届先锋赛：循环赛 BO3，淘汰赛 BO5
      inferredBo = /淘汰|半决赛|决赛|四强/.test(scanText) ? 'BO5' : 'BO3';
    }
  } else if (isWorlds) {
    defaultTitle = `S${seasonNum} 全球总决赛`;
    strongRule = true;
    const wStage = rd || ev.replace(/全球总决赛|世界赛|S\d+\s*总决赛/gi, '');
    if (/瑞士轮|Swiss/i.test(scanText)) {
      inferredBo = /生死|晋级|淘汰|2-0|0-2|2-1|1-2|2-2|2胜|2负/.test(scanText) ? 'BO3' : 'BO1';
    } else if (/入围赛|Play-?In/i.test(scanText)) {
      if (seasonNum >= 15) inferredBo = 'BO5';
      else if (seasonNum === 14) inferredBo = 'BO3';
      else inferredBo = /小组|循环/.test(scanText) ? 'BO1' : 'BO5';
    } else if (/小组赛|循环赛/.test(scanText)) {
      inferredBo = 'BO1';
    } else if (/八强|四分之一/.test(wStage)) {
      inferredBo = seasonNum <= 3 ? 'BO3' : 'BO5';
    } else if (/半决赛|四强|决赛|冠亚|淘汰赛/.test(wStage)) {
      inferredBo = seasonNum <= 1 ? 'BO3' : 'BO5';
    } else {
      inferredBo = 'BO1';
    }
  } else if (isMsi) {
    defaultTitle = `${year} MSI 季中冠军赛`;
    strongRule = true;
    if (seasonNum >= 13) {
      if (/入围赛|Play-?In/i.test(scanText)) inferredBo = seasonNum >= 15 ? 'BO5' : 'BO3';
      else inferredBo = 'BO5';
    } else {
      inferredBo = /淘汰赛|半决赛|决赛|四强/.test(scanText) ? 'BO5' : 'BO1';
    }
  } else if (isEwc) {
    defaultTitle = `${year} EWC 电竞世界杯`;
    strongRule = true;
    inferredBo = (!/半决赛/.test(scanText) && /决赛|冠亚/.test(scanText)) ? 'BO5' : 'BO3';
  } else if (isDemacia) {
    defaultTitle = `${year} 德玛西亚杯`;
    strongRule = true;
    inferredBo = /小组赛|循环/.test(scanText) ? 'BO1' : 'BO5';
  } else if (seasonNum === 15 && /LPL/.test(reg) && (/第一赛段/.test(scanText) || (!metaText && month <= 2))) {
    // 2025 (S15) LPL 第一赛段（1-2月）：组内赛与淘汰赛全程 BO5 + 全局无畏征召
    defaultTitle = '2025 LPL 第一赛段';
    inferredBo = 'BO5';
    inferredFearless = true;
    strongRule = true;
  } else if (seasonNum === 15 && /LPL/.test(reg) && (/第二赛段/.test(scanText) || (!metaText && month >= 3 && month <= 6))) {
    defaultTitle = '2025 LPL 第二赛段';
    inferredFearless = true;
    if (isPlayoffOrKo) { inferredBo = 'BO5'; strongRule = true; }
    else if (/小组赛|双循环/.test(scanText)) { inferredBo = 'BO1'; strongRule = true; }
    else { inferredBo = 'BO3'; }
  } else if (seasonNum === 15 && /LPL/.test(reg) && (/第三赛段/.test(scanText) || (!metaText && month >= 7 && month <= 9))) {
    defaultTitle = '2025 LPL 第三赛段';
    inferredFearless = true;
    if (isPlayoffOrKo) { inferredBo = 'BO5'; strongRule = true; }
    else { inferredBo = 'BO3'; }
  } else if (seasonNum === 16 && /LPL/.test(reg) && (/第一赛段/.test(scanText) || (!metaText && month <= 3))) {
    // 2026 (S16) LPL 第一赛段：组内赛（登峰/坚毅/涅槃）双循环 BO3，骑士之路与淘汰赛 BO5
    defaultTitle = '2026 LPL 第一赛段';
    inferredFearless = true;
    if (isPlayoffOrKo) { inferredBo = 'BO5'; strongRule = true; }
    else { inferredBo = 'BO3'; }
  } else if (seasonNum === 16 && /LPL/.test(reg) && (/第二赛段|第三赛段/.test(scanText) || (!metaText && month >= 4 && month <= 9))) {
    defaultTitle = /第三赛段/.test(scanText) || (!metaText && month >= 7) ? '2026 LPL 第三赛段' : '2026 LPL 第二赛段';
    inferredFearless = true;
    if (isPlayoffOrKo) { inferredBo = 'BO5'; strongRule = true; }
    else { inferredBo = 'BO3'; }
  } else if (seasonNum >= 15 && /LCK/.test(reg) && (/LCK\s*Cup|第一赛段|杯赛/i.test(scanText) || (!metaText && month <= 2))) {
    defaultTitle = `${year} LCK Cup`;
    inferredFearless = true;
    if (isPlayoffOrKo) { inferredBo = 'BO5'; strongRule = true; }
    else { inferredBo = 'BO3'; }
  } else if (isPlayoffOrKo) {
    defaultTitle = `${seasonName || `${year} ${reg}`} 季后赛`;
    inferredBo = seasonNum <= 1 ? 'BO3' : 'BO5';
    strongRule = true;
  } else if (
    (seasonNum >= 3 && seasonNum <= 5 && /LPL/.test(reg)) ||
    (seasonNum >= 1 && seasonNum <= 4 && /LCK|OGN/.test(reg)) ||
    (seasonNum === 6 && /LEC|EU/.test(reg))
  ) {
    // S3–S5 LPL 常规赛、S1–S4 OGN 小组赛、S6 EU LCS 常规赛：经典 BO2 积分制
    defaultTitle = `${seasonName || `${year} ${reg}`} ${month >= 6 ? '夏季赛' : '春季赛'}`;
    inferredBo = 'BO2';
    strongRule = true;
  } else if (seasonNum === 14 && /LPL/.test(reg) && (/定组赛|全局|无畏/.test(scanText) || (month >= 6 && month <= 7 && !/MSI|季中/.test(scanText)))) {
    // 2024 (S14) LPL 夏季赛定组赛：历史首次启用无畏征召（全局 BP）
    defaultTitle = '2024 LPL 夏季赛定组赛';
    inferredBo = 'BO3';
    inferredFearless = true;
  } else if (/LEC|EU|LCS|NA/.test(reg) && !(seasonNum === 7 && /LCS|NA/.test(reg)) && !(seasonNum === 6 && month >= 6 && /LCS|NA/.test(reg))) {
    defaultTitle = `${seasonName || `${year} ${reg}`} 常规赛`;
    inferredBo = 'BO1';
    strongRule = true;
  } else {
    const splitCn = month <= 4 ? '春季赛' : month >= 6 && month <= 8 ? '夏季赛' : '常规赛';
    defaultTitle = `${seasonName || `${year} ${reg}`} ${splitCn}`;
    inferredBo = 'BO3';
  }

  // 全局 BP 显式覆盖检测
  if (/全局\s*BP|无畏征召|Fearless/i.test(scanText)) inferredFearless = true;

  // 决定最终 BO（严格避免 mvu_zod 默认值 3 覆盖明确的历史 BO5/BO2/BO1 赛制）
  let finalBo = inferredBo;
  let reason = '按赛季与赛段历史赛制自动推导';
  if (explicitMetaBo) {
    finalBo = explicitMetaBo;
    reason = '按当前赛事/轮次显式标注赛制';
  } else if (parsedMvuBo && parsedMvuBo !== 'BO3') {
    finalBo = parsedMvuBo;
    reason = '同步角色卡变量 比赛.当前.BO';
  } else if (parsedMvuBo === 'BO3' && !strongRule) {
    finalBo = 'BO3';
    reason = '同步角色卡变量 比赛.当前.BO';
  } else if (strongRule && explicitChatBo === 'BO3') {
    finalBo = 'BO3';
    reason = '正文显式声明 BO3';
  } else if (!strongRule && explicitChatBo) {
    finalBo = explicitChatBo;
    reason = '按正文显式赛制自动识别';
  }

  // 组装展示用赛事标题（优先保留角色卡真实赛事名 + 轮次）
  let tournament = defaultTitle;
  if (ev) {
    tournament = rd && !ev.includes(rd) ? `${ev} · ${rd}` : ev;
  } else if (rd) {
    tournament = `${defaultTitle} · ${rd}`;
  }

  return {
    bo: finalBo,
    tournament,
    fearless: inferredFearless,
    reason,
  };
}

/**
 * 计算十维综合评分 (OVR)
 */
export function calcOvr(abilityObj, role = 'MID') {
  const weights = POSITION_WEIGHTS[role] || POSITION_WEIGHTS.MID;
  const vals = ABILITY_DIMS.map((d) => Number(abilityObj?.[d]) || 70);
  const weighted = vals.reduce((sum, v, i) => sum + v * weights[i], 0);
  return Math.min(100, Math.max(0, Math.round(weighted / 100)));
}

// 历史顶级明星选手个人实力梯度修正（让 Uzi/Faker/Rookie/TheShy/Knight/Chovy 等核心选手与普通首发拉开真实 OVR 差距）
const STAR_OVR_BIAS = {
  faker: 8, uzi: 7, theshy: 7, rookie: 7, chovy: 7, ruler: 6, knight: 6, bin: 6,
  viper: 6, keria: 6, zeus: 6, canyon: 6, deft: 5, scout: 5, xiaohu: 5, meiko: 5,
  ming: 5, jackeylove: 5, gumayusi: 5, showmaker: 5, kanavi: 5, tarzan: 5, tian: 5,
  doinb: 5, caps: 5, elk: 5, xun: 4, on: 4, gala: 5, crisp: 4, mlxg: 4, karsa: 4,
  clearlove: 4, clearlove7: 4, pawN: 5, pawn: 5, mata: 6, imp: 5, smeb: 6, score: 5,
  peanut: 4, bang: 5, wolf: 4, cuvee: 4, ambition: 4, corejj: 5, nuguri: 5, beryl: 5,
  kiin: 5, zeka: 5, oner: 4, doran: 3, delight: 4, flandre: 4, jiejie: 4, wei: 4,
  '369': 4, creme: 4, shanks: 4, hope: 3, kael: 4,
};

/**
 * 根据战队层级与选手个人声望生成十维基准属性
 */
export function buildRosterStats(tier = '中游', role = 'MID', seedBias = 0, ign = '') {
  const baseMap = {
    顶级豪门: 85,
    争冠强队: 84,
    强队: 82,
    季后赛强队: 81,
    老牌俱乐部: 81,
    中上游: 79,
    中游: 77,
    中下游: 75,
    下游: 72,
    垫底: 70,
    青训: 68,
  };
  let base = 77;
  for (const [k, v] of Object.entries(baseMap)) {
    if (String(tier).includes(k)) {
      base = v;
      break;
    }
  }
  const starBonus = STAR_OVR_BIAS[String(ign || '').trim().toLowerCase()] || 0;
  const weights = POSITION_WEIGHTS[role] || POSITION_WEIGHTS.MID;
  const out = {};
  ABILITY_DIMS.forEach((d, idx) => {
    const roleBonus = weights[idx] >= 18 ? 4 : weights[idx] >= 12 ? 2 : -1;
    out[d] = Math.min(98, Math.max(60, Math.round(base + starBonus + roleBonus + seedBias)));
  });
  return out;
}
