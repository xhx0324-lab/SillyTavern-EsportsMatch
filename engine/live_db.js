/**
 * 《电竞之路》全联盟活数据库引擎 (V2.0)
 * - 静态底库：840 位真实人物（含 712 选手逐赛季精确十维与绝活熟练度）+ 87 家俱乐部
 * - 存档级蝴蝶效应补丁层：仅记录重大变故（转会、重伤、夺冠状态变化、原创 NPC），换存档不串台
 * - 双轨历史分歧点法则：
 *   · 轨道 A（赛果/夺冠/争议/带年份事件）：>= 开局年份 startYear 的原历史全部屏蔽，改由本存档真实事件接管
 *   · 轨道 B（自然世界线转会）：未受玩家干涉的战队按赛季自然演进，已受干涉的选手/战队永久锁定
 * - 静默按需注入：发消息前精准扫描相关人物与俱乐部，拼装精简档案通过 setExtensionPrompt 喂给正文 AI
 */

import { ABILITY_DIMS, buildRosterStats, calcOvr } from './match_rules.js';
import { normalizeSignatureEntry } from './champion_alias.js';
import { buildGenderBendProfile, STAR_GENDER_BEND_PROFILES } from './gender_bend_data.js';
export { buildGenderBendProfile, STAR_GENDER_BEND_PROFILES };

export function createEmptyOverlay(startYear = 2025) {
  return {
    startYear: Number(startYear) || 2025,
    lastEventDate: '',
    playerChanges: {}, // key(id.toLowerCase()) -> { ovrDelta, team, role, status, majorEvents: [] }
    customPeople: {},  // key(id.toLowerCase()) -> { id, name, types, role, ovr, trait, summary }
    archiveEvents: [], // [{ year, text, tags: [] }]
  };
}

function hashDateStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const LCK_BROADCAST_BY_ERA = [
  { maxS: 4, cast: ['全镛埈(咆哮帝)', '金东俊', '姜民', 'CloudTemplar'], hosts: ['赵恩娜', '权怡瑟', '赵恩静'] },
  { maxS: 7, cast: ['全镛埈(咆哮帝)', '金东俊', 'CloudTemplar'], hosts: ['赵恩静', '权怡瑟', '李贤京'] },
  { maxS: 10, cast: ['全镛埈(咆哮帝)', 'CloudTemplar', '金东俊'], hosts: ['金敏娜', '朴志宣', '尹秀彬'] },
  { maxS: 13, cast: ['全镛埈(咆哮帝)', 'CloudTemplar', 'Pony'], hosts: ['尹秀彬', '裴惠智', '李政贤'] },
  { maxS: 99, cast: ['全镛埈(咆哮帝)', 'CloudTemplar', 'Pony'], hosts: ['尹秀彬', '裴惠智', '李恩彬', '李政贤'] },
];

/**
 * S1–S16 全赛季确定性当日排班器：根据“赛季 + 日期 + 赛区”从当季真实在岗名单中稳定排出 2 位官方解说 + 1 位采访主持
 */
export function pickDailyBroadcastTeam(seasonObj, dateStr = '', region = 'LPL') {
  const reg = String(region || 'LPL').toUpperCase();
  const isLck = reg === 'LCK' || reg === 'OGN';
  const sNum = Number(String(seasonObj?.id || seasonObj?.name || 'S15').replace(/\D/g, '')) || 15;
  let cast;
  let hosts;
  if (isLck) {
    const era = LCK_BROADCAST_BY_ERA.find((e) => sNum <= e.maxS) || LCK_BROADCAST_BY_ERA[LCK_BROADCAST_BY_ERA.length - 1];
    cast = era.cast;
    hosts = era.hosts;
  } else {
    cast = Array.isArray(seasonObj?.cast) && seasonObj.cast.length ? seasonObj.cast : ['米勒', '管泽元'];
    hosts = Array.isArray(seasonObj?.hosts) ? seasonObj.hosts : [];
  }
  const seed = hashDateStr(`${reg}|${seasonObj?.name || 'S15'}|${dateStr || '2025-03-15'}`);
  const c1 = cast[seed % cast.length];
  const c2 = cast.length > 1 ? cast[(seed + 1 + (seed % Math.max(1, cast.length - 1))) % cast.length] : '';
  const casters = c2 && c2 !== c1 ? [c1, c2] : [c1];
  const host = hosts.length ? hosts[(seed >>> 3) % hosts.length] : '';
  return { casters, host, region: isLck ? (sNum <= 4 ? 'OGN' : 'LCK') : 'LPL' };
}

/**
 * 精准 4 天生涯事件计时器：按真实 YYYY-MM-DD 计算距上次随机事件的天数，绝不依赖 AI 自己数天数
 */
export function evaluateCareerEventTimer(overlay, dateStr = '', thresholdDays = 4) {
  if (!overlay || !dateStr) return { shouldTrigger: false, daysSince: 0, promptLine: '' };
  const curMs = Date.parse(String(dateStr).slice(0, 10));
  if (!Number.isFinite(curMs)) return { shouldTrigger: false, daysSince: 0, promptLine: '' };

  if (!overlay.lastEventDate) {
    overlay.lastEventDate = String(dateStr).slice(0, 10);
    return { shouldTrigger: false, daysSince: 0, promptLine: '' };
  }
  const prevMs = Date.parse(String(overlay.lastEventDate).slice(0, 10));
  if (!Number.isFinite(prevMs)) {
    overlay.lastEventDate = String(dateStr).slice(0, 10);
    return { shouldTrigger: false, daysSince: 0, promptLine: '' };
  }
  const daysSince = Math.floor((curMs - prevMs) / 86400000);
  if (daysSince >= thresholdDays) {
    return {
      shouldTrigger: true,
      daysSince,
      promptLine: `[导演计时提醒] 距上次生涯随机事件已过去 ${daysSince} 天，本轮可在剧情间隙自然埋入 1 个来自【生涯事件池】的轻事件钩子（如队内小摩擦、二创热搜、商单邀约、老友联系或状态波动），不必生硬强插。`,
    };
  }
  return { shouldTrigger: false, daysSince, promptLine: '' };
}

/**
 * 为活数据库建立快速索引（ID + 曾用ID + 外号/黑称/真名）
 */
export function buildLiveDbIndex(db) {
  const aliasToKeys = new Map();
  const people = db?.people || {};
  for (const [key, p] of Object.entries(people)) {
    const tokens = new Set([p.id, p.name, ...(p.aliases || [])].filter(Boolean));
    for (const tk of tokens) {
      const norm = String(tk).trim().toLowerCase();
      if (norm.length < 2) continue;
      if (!aliasToKeys.has(norm)) aliasToKeys.set(norm, []);
      const arr = aliasToKeys.get(norm);
      if (!arr.includes(key)) arr.push(key);
    }
  }
  return { aliasToKeys };
}

/**
 * 保存或更新玩家自定义新增人物（支持任意职业、亲属、跨行业明星）
 */
export function saveCustomPerson(overlay, person) {
  if (!overlay || !person?.id) return null;
  if (!overlay.customPeople || typeof overlay.customPeople !== 'object') overlay.customPeople = {};
  const key = String(person.key || person.id).trim().toLowerCase();
  const types = Array.isArray(person.types) && person.types.length ? person.types : ['自定义'];
  overlay.customPeople[key] = {
    id: String(person.id).trim(),
    name: String(person.name || person.id).trim(),
    gender: person.gender || '女',
    types,
    category: person.category || types[0] || '自定义',
    role: String(person.role || person.category || '').trim(),
    ovr: Number(person.ovr) || (types.includes('选手') ? 82 : 0),
    measurements: String(person.measurements || '').trim(),
    aliases: Array.isArray(person.aliases) ? person.aliases : String(person.aliases || '').split(/[/,，、\s]+/).filter(Boolean),
    linkedTo: String(person.linkedTo || '').trim(),
    relationType: String(person.relationType || '').trim(),
    triggerKeywords: Array.isArray(person.triggerKeywords) ? person.triggerKeywords : String(person.triggerKeywords || '').split(/[/,，、\s]+/).filter(Boolean),
    summary: String(person.summary || '').trim(),
    isCustom: true,
  };
  return key;
}

/**
 * 删除玩家自定义新增的人物
 */
export function deleteCustomPerson(overlay, personKey) {
  if (!overlay?.customPeople || !personKey) return false;
  const k = String(personKey).trim().toLowerCase();
  if (overlay.customPeople[k]) {
    delete overlay.customPeople[k];
    if (overlay.genderBentPeople?.[k]) delete overlay.genderBentPeople[k];
    return true;
  }
  return false;
}

/**
 * 按「4 套自适应模板」为酒馆主 API 生成精准补全提示词（支持职业选手 / 电竞圈非选手 / 女性余霜模板 / 跨行业自由模板）
 */
export function buildCustomPersonAiPrompt(form = {}) {
  const gender = form.gender || '女';
  const cat = String(form.category || '自定义').trim();
  const isPro = cat.includes('选手') && !cat.includes('亲属');
  const isEsportsStaff = /教练|解说|主持|老板|经理|领队/.test(cat);
  const isFemaleTemplate = gender === '女' && !isPro;

  let templateSpec;
  if (isPro) {
    templateSpec = `严格按【职业选手档案模板】输出纯文本（不要 markdown 代码块围栏）：
ID: ...
姓名: ...
生日: ...
常用位置: ...
曾用与现用ID:
- ...
昵称: ...
黑称: ...
性格标签: ...
打法与绝活: ...
黑料争议:
- ...
口头禅与语录:
- ...`;
  } else if (isFemaleTemplate) {
    templateSpec = `严格按【女性丰满结构化模板】输出纯文本（不要 markdown 代码块围栏）：
基本信息:
  姓名: ...
  外号或ID: ...
  身份定位: ...
  核心利益与诉求: ...
外貌与穿搭特征:
  身段与体态: ...
  身高与三围: xxxcm ｜ xx-xx-xx cm（x杯）
  五官与发型: ...
  标志性穿搭:
    镜头前正装: ...
    私下常服: ...
  气味特征: ...
黑料与梗:
  - ...
性格调色盘:
  概述: ...
  主色调:
    - ...
  底色: ...
  性格点缀: ...
  日常语料示例:
    工作语料: ...
    私下交谈语料: ...
    面对直球调情时的语料: ...
情感互动调色盘:
  概述: ...
  底色: ...
  初遇与防线松动衍生:
    衍生一: ...
    台词穿插: ...`;
  } else if (isEsportsStaff) {
    templateSpec = `严格按【电竞圈非选手档案模板】输出纯文本（不要 markdown 代码块围栏）：
基本信息:
  姓名: ...
  外号或ID: ...
  身份定位: ...
  所属赛区与阵营: ...
  核心利益与诉求: ...
风格与专长: ...
圈内人脉与名场面:
  - ...
性格与说话方式: ...
代表语录:
  - ...`;
  } else {
    templateSpec = `严格按【跨行业自由通用档案模板】输出纯文本（不要 markdown 代码块围栏）：
基本信息:
  姓名: ...
  外号或称呼: ...
  性别与年龄段: ...
  职业与身份背景: ...
外貌与气质特征: ...
性格与说话方式: ...
经历与记忆点:
  - ...
与主角/电竞圈的潜在交集: ...
代表台词:
  - ...`;
  }

  return [
    `请根据以下玩家填写的草稿信息，为《英雄联盟电竞之路》角色卡活数据库补全一份鲜活、立体、去套话的人物档案。`,
    `玩家已填信息：`,
    `- ID/称呼：${form.id || '待定'}`,
    `- 真实姓名：${form.name || form.id || '待定'}`,
    `- 性别：${gender}`,
    `- 职业/身份分类：${cat}`,
    form.role ? `- 位置/细分头衔：${form.role}` : '',
    form.measurements ? `- 身高三围参考：${form.measurements}` : '',
    form.linkedTo ? `- 关联人物与关系：${form.linkedTo}（${form.relationType || '相关人物'}）` : '',
    form.summary ? `- 玩家一句话设定/草稿：${form.summary}` : '',
    ``,
    templateSpec,
  ].filter(Boolean).join('\n');
}

/**
 * 按 ID / 曾用ID 查找人物档案（优先查存档自定义原创人物，再查 840 静态底库）
 */
export function findPersonInDb(db, index, rawId, overlay = null) {
  if (!rawId) return null;
  const norm = String(rawId).trim().toLowerCase();
  if (overlay?.customPeople?.[norm]) {
    return { key: norm, person: overlay.customPeople[norm], isCustom: true };
  }
  if (db?.people?.[norm]) {
    return { key: norm, person: db.people[norm], isCustom: false };
  }
  const hits = index?.aliasToKeys?.get(norm);
  if (hits && hits.length === 1 && db?.people?.[hits[0]]) {
    return { key: hits[0], person: db.people[hits[0]], isCustom: false };
  }
  // 兜底精确匹配单字符/特殊 key 的正式 ID（如 S1 Tyloo 射手 X）
  for (const [k, p] of Object.entries(db?.people || {})) {
    if (String(p?.id || '').trim().toLowerCase() === norm) {
      return { key: k, person: p, isCustom: false };
    }
  }
  return null;
}

/**
 * 解析选手在指定赛季的真实十维属性、OVR 与当季绝活英雄（严格按原卡逐赛季十维表，仅在重大变故时叠加修正）
 */
export function resolvePlayerSeasonProfile({
  db,
  index,
  ign,
  seasonId = 'S15',
  role = 'MID',
  tier = '中游',
  seedBias = 0,
  overlay = null,
}) {
  const sNum = Number(String(seasonId).replace(/\D/g, '')) || 15;
  const hit = findPersonInDb(db, index, ign, overlay);
  const change = hit ? overlay?.playerChanges?.[hit.key] : overlay?.playerChanges?.[String(ign || '').toLowerCase()];
  const ovrDelta = Number(change?.ovrDelta) || 0;

  if (hit && hit.isCustom) {
    const baseAbility = buildRosterStats(tier, role, 0);
    const targetOvr = Math.min(99, Math.max(55, (Number(hit.person.ovr) || 78) + ovrDelta));
    const curOvr = calcOvr(baseAbility, role);
    const shift = targetOvr - curOvr;
    const ability = Object.fromEntries(
      ABILITY_DIMS.map((d) => [d, Math.min(99, Math.max(50, Math.round(baseAbility[d] + shift)))])
    );
    return {
      foundInDb: true,
      isCustom: true,
      ability,
      ovr: calcOvr(ability, role),
      signatures: [],
      trait: hit.person.trait || '',
      birth: hit.person.birth || '',
      majorEvents: change?.majorEvents || [],
    };
  }

  if (hit && hit.person?.seasonStats && Object.keys(hit.person.seasonStats).length > 0) {
    const statsMap = hit.person.seasonStats;
    let picked = statsMap[seasonId];
    if (!picked) {
      // 找最接近当前赛季的真实数据（如跨赛季转会/提前出道/延迟退役）
      let bestDist = 999;
      for (const [sid, val] of Object.entries(statsMap)) {
        const n = Number(sid.slice(1)) || 1;
        const dist = Math.abs(n - sNum);
        if (dist < bestDist) {
          bestDist = dist;
          picked = val;
        }
      }
    }
    if (picked && Array.isArray(picked.dims) && picked.dims.length === 10) {
      const ability = Object.fromEntries(
        ABILITY_DIMS.map((d, i) => [d, Math.min(99, Math.max(45, Math.round(picked.dims[i] + ovrDelta)))])
      );
      // 仅保留当前赛季已上线且符合该选手该时期习惯的绝活英雄（统一归一化对象/元组/字符串）
      const sigs = (hit.person.signatures || [])
        .map((sg) => normalizeSignatureEntry(sg))
        .filter((sg) => sg && (sg.fromS || 1) <= sNum);
      return {
        foundInDb: true,
        isCustom: false,
        id: hit.person.id,
        key: hit.key,
        ability,
        ovr: calcOvr(ability, role),
        signatures: sigs,
        trait: hit.person.trait || '',
        birth: hit.person.birth || '',
        majorEvents: change?.majorEvents || [],
      };
    }
  }

  // 库内有档案但暂无逐赛季十维表（如教练兼选手期或新增档案）：仍标记命中并保留性格与绝活，十维按战队层级生成
  if (hit && hit.person) {
    const baseAbility = buildRosterStats(tier, role, seedBias, ign);
    const adjusted = ovrDelta
      ? Object.fromEntries(ABILITY_DIMS.map((d) => [d, Math.min(99, Math.max(45, Math.round(baseAbility[d] + ovrDelta)))]))
      : baseAbility;
    const sigs = (hit.person.signatures || [])
      .map((sg) => normalizeSignatureEntry(sg))
      .filter((sg) => sg && (sg.fromS || 1) <= sNum);
    return {
      foundInDb: true,
      isCustom: false,
      id: hit.person.id,
      key: hit.key,
      ability: adjusted,
      ovr: calcOvr(adjusted, role),
      signatures: sigs,
      trait: hit.person.trait || '',
      birth: hit.person.birth || '',
      majorEvents: change?.majorEvents || [],
    };
  }

  // 兜底：早期/冷门/海外小赛区未建档选手，按战队层级生成能力值
  const fallbackAbility = buildRosterStats(tier, role, seedBias, ign);
  const adjusted = ovrDelta
    ? Object.fromEntries(ABILITY_DIMS.map((d) => [d, Math.min(99, Math.max(45, Math.round(fallbackAbility[d] + ovrDelta)))]))
    : fallbackAbility;
  return {
    foundInDb: false,
    isCustom: false,
    ability: adjusted,
    ovr: calcOvr(adjusted, role),
    signatures: [],
    trait: '',
    birth: '',
    majorEvents: change?.majorEvents || [],
  };
}

function clauseHasFutureTime(clause, cutYear, cutSeason) {
  const s = String(clause || '');
  if (!s) return false;
  // 忽略出生年份段落（如 "生日: 2001-03-04" / "2001年生" / "生于2001"）
  const stripped = s
    .replace(/生日[:：]\s*\d{4}(?:[-./]\d{1,2}){0,2}/g, '')
    .replace(/出生(?:年月|日期)?[:：]\s*\d{4}(?:[-./]\d{1,2}){0,2}/g, '')
    .replace(/(?:生于|出生于)\s*\d{4}年?/g, '')
    .replace(/\b20\d{2}年生/g, '');
  const years = [...stripped.matchAll(/(?:^|[^\d])(20\d{2})(?!\d)/g)].map((m) => Number(m[1]));
  if (years.some((y) => y >= cutYear)) return true;
  // 精准捕捉 S1~S19 赛季标识（含 S8韩 / S8半决赛 / S8败 / S7加 / S14春 / 句尾 S9 等，不误伤 S级/S+）
  const seasons = [...stripped.matchAll(/(?:^|[^A-Za-z0-9])S(1?\d)(?!\d)/g)].map((m) => Number(m[1]));
  if (seasons.some((sn) => sn >= cutSeason)) return true;
  return false;
}

function pruneSlashFieldLine(prefix, body, cutYear, cutSeason) {
  const parts = body.split(/\s+\/\s+/).map((x) => x.trim()).filter(Boolean);
  const kept = parts.filter((part) => !clauseHasFutureTime(part, cutYear, cutSeason));
  if (!kept.length) return '';
  return `${prefix} ${kept.join(' / ')}`;
}

function prunePlaystyleLine(prefix, body, cutYear, cutSeason) {
  // 拆分主叙事与 "代表英雄：" 两段
  const repSplit = body.split(/(?=代表英雄[:：])/);
  let mainText = repSplit[0] || '';
  let repText = repSplit[1] || '';

  // 主叙事按句号/分号/竖线切分，仅删含未来年份的小句，保留基础打法风格与已发生赛场实绩
  const mainSentences = mainText.split(/(?<=[。；;｜\|])/).map((x) => x.trim()).filter(Boolean);
  const keptMain = mainSentences
    .filter((sent) => !clauseHasFutureTime(sent, cutYear, cutSeason))
    .map((sent) => sent.replace(/截至20\d{2}[.\d]*[，,、]?/g, '').trim())
    .filter(Boolean);

  // 代表英雄按顿号拆分，保留 fromS <= cutSeason 的英雄并把结束赛季上限裁剪到 cutSeason
  let keptRep = '';
  if (repText) {
    const repBody = repText.replace(/^代表英雄[:：]\s*/, '').replace(/（注：[^）]*）/g, '').trim();
    const heroItems = repBody.split('、').map((x) => x.trim()).filter(Boolean);
    const filteredHeroes = [];
    for (const hi of heroItems) {
      const sm = hi.match(/S(\d{1,2})(?:\s*[-–—~]\s*S(\d{1,2}))?/);
      if (sm) {
        const fromS = Number(sm[1]);
        const toS = sm[2] ? Number(sm[2]) : fromS;
        if (fromS > cutSeason) continue;
        let cleaned = hi;
        if (sm[2] && toS > cutSeason) {
          cleaned = cleaned.replace(sm[0], `S${fromS}-S${cutSeason}`);
        }
        // 去掉括号内夹带的未来年份补充（如 "2026年S16淘汰TES建功"）
        cleaned = cleaned.replace(/[，,][^，,（）]*?(?:20\d{2}|S\d{1,2})[^（）]*/g, (seg) =>
          clauseHasFutureTime(seg, cutYear, cutSeason) ? '' : seg
        );
        filteredHeroes.push(cleaned);
      } else if (!clauseHasFutureTime(hi, cutYear, cutSeason)) {
        filteredHeroes.push(hi);
      }
    }
    if (filteredHeroes.length) keptRep = `代表英雄：${filteredHeroes.join('、')}`;
  }

  const combined = [keptMain.join('').replace(/[｜\|]+$/, '').trim(), keptRep].filter(Boolean).join('｜');
  return combined ? `${prefix} ${combined}` : '';
}

/**
 * 双轨蝴蝶效应时间线裁剪（升级为分句级精准裁剪）：
 * - 轨道 A：裁掉所有包含 >= startYear 年份或 >= cutSeason 赛季的原历史赛果/夺冠/争议/情感小句
 * - 保留基础静态人设（真名、生日、基础性格、打法风格、当期绝活）以及 < startYear 的已成定局历史
 * - 追加本存档已记录的蝴蝶效应重大变故与实时状态
 */
export function filterProfileByDivergence(summary, { startYear = 2025, currentYear = 2025, majorEvents = [], liveStatusLine = '' } = {}) {
  const cutYear = Math.min(Number(startYear) || 2025, Number(currentYear) || 2025);
  const cutSeason = Math.max(1, cutYear - 2010);
  const lines = String(summary || '').split(/\r?\n/);
  const kept = [];
  let curSection = '';

  for (const ln of lines) {
    const t = ln.trim();
    if (!t) continue;

    // 识别纯分组标题行（如 "曾用与现用ID:" / "黑料争议:" / "口头禅与语录:" / "情感状态:" / "梗:"）
    const isSectionHeader = /^[^:：\-\s][^:：]{0,18}[:：]\s*$/.test(t);
    if (isSectionHeader) {
      curSection = t.replace(/[:：]\s*$/, '');
      kept.push(ln);
      continue;
    }

    // 曾用与现用ID 属于基础身份信息：若起始年份 < cutYear 则保留，并把 >= cutYear 的结束年份裁为“至今”，同时剃除括号内未来转会句
    if (curSection === '曾用与现用ID' && t.startsWith('-')) {
      const rangeM = t.match(/(20\d{2})(?:\.\d{1,2}(?:\.\d{1,2})?)?\s*[-~至—–]\s*(20\d{2}|至今)(?:\.\d{1,2}(?:\.\d{1,2})?)?/);
      if (rangeM) {
        const startY = Number(rangeM[1]);
        const endY = rangeM[2] === '至今' ? 2099 : Number(rangeM[2]);
        if (startY > cutYear) continue;
        let outLine = ln;
        if (endY >= cutYear) {
          outLine = outLine.replace(rangeM[0], `${rangeM[1]}-至今`);
        }
        // 清理括号内 ｜ 后面的未来年份小句
        const pipeIdx = outLine.indexOf('｜');
        if (pipeIdx > 0) {
          const head = outLine.slice(0, pipeIdx + 1);
          const tail = outLine.slice(pipeIdx + 1).replace(/）\s*$/, '');
          const hasClose = /）\s*$/.test(outLine);
          const subParts = tail.split(/[；;，,]/).map((x) => x.trim()).filter(Boolean);
          const keptSubs = subParts.filter((sp) => !clauseHasFutureTime(sp, cutYear, cutSeason));
          outLine = keptSubs.length ? `${head}${keptSubs.join('，')}${hasClose ? '）' : ''}` : head.replace(/｜$/, hasClose ? '）' : '');
        }
        kept.push(outLine);
        continue;
      }
      if (!clauseHasFutureTime(t, cutYear, cutSeason)) kept.push(ln);
      continue;
    }

    // 管理层任职履历：支持 2018-2026 / 2021.12-2026 / 2024底-2026 / 早期-2018初，防未来任职穿越并把跨开局年段改为“至今”
    if (curSection === '任职履历' && t.startsWith('-')) {
      const rangeM = t.match(/(早期|20\d{2})(?:\.\d{1,2}|[初底春夏季秋冬季]*)?\s*[-~至—–]\s*(20\d{2}|至今)(?:\.\d{1,2}|[初底春夏季秋冬季]*)?/);
      if (rangeM) {
        const startY = rangeM[1] === '早期' ? 2010 : Number(rangeM[1]);
        const endY = rangeM[2] === '至今' ? 2099 : Number(rangeM[2]);
        if (startY > cutYear) continue;
        const colonIdx = ln.search(/[:：]/);
        let prefix = colonIdx > 0 ? ln.slice(0, colonIdx + 1) : ln;
        let body = colonIdx > 0 ? ln.slice(colonIdx + 1).trim() : '';
        if (endY >= cutYear) {
          prefix = prefix.replace(rangeM[0], `${rangeM[1]}-至今`);
        }
        if (body) {
          const parts = body.split(/[；;]/).map((s) => s.trim()).filter(Boolean);
          const keptParts = [];
          for (const part of parts) {
            if (!clauseHasFutureTime(part, cutYear, cutSeason)) {
              keptParts.push(part);
            } else {
              const sub = part.split(/[，,]/).map((s) => s.trim()).filter((s) => s && !clauseHasFutureTime(s, cutYear, cutSeason));
              if (sub.length) keptParts.push(sub.join('，'));
            }
          }
          body = keptParts.join('；');
        }
        kept.push(body ? `${prefix}${body}` : prefix.replace(/[:：]\s*$/, ''));
        continue;
      }
      const singleM = t.match(/^-\s*(20\d{2})(?:\.\d{1,2})?/);
      if (singleM) {
        if (Number(singleM[1]) >= cutYear) continue;
        kept.push(ln);
        continue;
      }
      if (!clauseHasFutureTime(t, cutYear, cutSeason)) kept.push(ln);
      continue;
    }

    // 俱乐部“历任管理层”时间线分项裁剪（避免后面年份拖累前面已发生管理层整行被裁）
    if (/^-\s*历任管理层[:：]/.test(t)) {
      const colonIdx = ln.search(/[:：]/);
      const head = ln.slice(0, colonIdx + 1);
      const body = ln.slice(colonIdx + 1).trim();
      const segs = body.split('；').map((s) => s.trim()).filter(Boolean);
      const keptSegs = [];
      for (const seg of segs) {
        const rm = seg.match(/^(20\d{2})(?:\s*[-–—~]\s*(20\d{2}|至今))?/);
        if (rm) {
          const sY = Number(rm[1]);
          const eY = rm[2] ? (rm[2] === '至今' ? 2099 : Number(rm[2])) : sY;
          if (sY > cutYear) continue;
          let outSeg = seg;
          if (rm[2] && eY >= cutYear) {
            outSeg = seg.replace(rm[0], `${rm[1]}-至今`);
          }
          keptSegs.push(outSeg);
        } else if (!clauseHasFutureTime(seg, cutYear, cutSeason)) {
          keptSegs.push(seg);
        }
      }
      if (keptSegs.length) kept.push(`${head}${keptSegs.join('；')}`);
      continue;
    }

    // 管理层与女性模板静态性格段落：先剔除含未来年份的括号注记，再按句裁剪未来年份子句，绝不整段误删基础人设
    const personaFieldM = t.match(/^((?:性格底色|谈判与处事|说话腔调|身份定位|管理层风格与性格底色|管理层补充定位|核心利益与诉求|概述)[:：])\s*(.+)$/);
    if (personaFieldM) {
      curSection = '';
      const stripFutureParens = (str) =>
        str.replace(/（[^）]*）/g, (paren) => (clauseHasFutureTime(paren, cutYear, cutSeason) ? '' : paren)).trim();
      const bodyCleaned = stripFutureParens(personaFieldM[2]);
      if (!clauseHasFutureTime(bodyCleaned, cutYear, cutSeason)) {
        const indent = ln.match(/^\s*/)?.[0] || '';
        if (bodyCleaned) kept.push(`${indent}${personaFieldM[1]} ${bodyCleaned}`);
      } else {
        const indent = ln.match(/^\s*/)?.[0] || '';
        const sents = bodyCleaned.split(/(?<=[。；;])/).map((s) => s.trim()).filter(Boolean);
        const keptSents = sents.filter((s) => !clauseHasFutureTime(s, cutYear, cutSeason));
        if (keptSents.length) kept.push(`${indent}${personaFieldM[1]} ${keptSents.join('')}`);
      }
      continue;
    }

    // 多段斜杠字段（昵称 / 黑称 / 性格标签）：分句级裁剪，仅删含未来年份的分项
    const slashFieldM = t.match(/^((?:昵称|黑称|性格标签)[:：])\s*(.+)$/);
    if (slashFieldM) {
      curSection = '';
      const prunedLine = pruneSlashFieldLine(slashFieldM[1], slashFieldM[2], cutYear, cutSeason);
      if (prunedLine) kept.push(prunedLine);
      continue;
    }

    // 打法与绝活：按句与代表英雄精准裁剪，不整段抹杀
    const playstyleM = t.match(/^(打法与绝活[:：])\s*(.+)$/);
    if (playstyleM) {
      curSection = '';
      const prunedLine = prunePlaystyleLine(playstyleM[1], playstyleM[2], cutYear, cutSeason);
      if (prunedLine) kept.push(prunedLine);
      continue;
    }

    // 常用位置：保留基础位置，剃除括号里未来年份转型说明（如 "2026年转型主教练"）
    const posM = t.match(/^(常用位置[:：])\s*(.+)$/);
    if (posM) {
      curSection = '';
      const cleanedPos = posM[2]
        .split(/\s*\/\s*/)
        .filter((seg) => !clauseHasFutureTime(seg, cutYear, cutSeason))
        .map((seg) => seg.replace(/（[^）]*）/g, (paren) => (clauseHasFutureTime(paren, cutYear, cutSeason) ? '' : paren)))
        .filter(Boolean)
        .join(' / ');
      if (cleanedPos) kept.push(`${posM[1]} ${cleanedPos}`);
      continue;
    }

    // 生日/出生年月日/成立日期/基础静态属性不受年份裁剪
    if (/^(生日|出生年月日|成立|ID|姓名|位置|执教风格|招牌体系|简称|名称|赛区|城市|身高与三围)/.test(t)) {
      curSection = '';
      kept.push(ln);
      continue;
    }

    // 其余事件行（黑料争议 / 梗 / 口头禅与语录 / 情感状态 / 伤病隐患等）：出现 >= 分歧点年份或赛季即整条裁剪
    if (clauseHasFutureTime(t, cutYear, cutSeason)) {
      continue;
    }
    kept.push(ln);
  }

  // 自动清理裁剪后变成“空壳”的孤立分组标题（例如 黑料争议: / 口头禅与语录: 下面已无条目）
  const pruned = [];
  for (let i = 0; i < kept.length; i++) {
    const t = kept[i].trim();
    const isHeader = /^[^:：\-\s][^:：]{0,18}[:：]\s*$/.test(t);
    if (isHeader) {
      const next = kept[i + 1]?.trim() || '';
      const nextIsHeader = !next || /^[^:：\-\s][^:：]{0,18}[:：]\s*$/.test(next) || !next.startsWith('-');
      if (nextIsHeader) continue;
    }
    pruned.push(kept[i]);
  }

  if (liveStatusLine) pruned.push(`当前存档实时状态: ${liveStatusLine}`);
  if (majorEvents && majorEvents.length) {
    pruned.push(`本存档蝴蝶效应/重大变故: ${majorEvents.slice(-3).join('；')}`);
  }
  return pruned.join('\n').trim();
}

/**
 * 判定某位选手在当前游戏年份是否已处于转型教练/监督阶段（跨时代自动身份切换）
 */
export function resolveCoachStatus(person, currentYear = 2025) {
  const yr = Number(currentYear) || 2025;
  const periods = person?.coachPeriods;
  if (!Array.isArray(periods) || !periods.length) return null;
  for (const cp of periods) {
    const fromY = Number(cp.from) || 2099;
    const toY = Number(cp.to) || 2099;
    if (yr >= fromY && (yr <= toY || toY >= 2026)) {
      return { isCoach: true, role: cp.role || '教练', note: cp.note || '', from: fromY, to: toY };
    }
  }
  return null;
}

/**
 * 判定某位选手在当前游戏年份是否已处于退役转型主播/解说/老板阶段（跨时代自动身份切换）
 */
export function resolvePostCareerStatus(person, currentYear = 2025) {
  const yr = Number(currentYear) || 2025;
  const periods = person?.postCareerPeriods;
  if (!Array.isArray(periods) || !periods.length) return null;
  for (const pp of periods) {
    const fromY = Number(pp.from) || 2099;
    const toY = Number(pp.to) || 2099;
    if (yr >= fromY && (yr <= toY || toY >= 2026)) {
      return { isRetired: true, role: pp.role || '退役主播/解说', note: pp.note || '', from: fromY, to: toY };
    }
  }
  return null;
}

/**
 * 判定某位管理层/老板在当前游戏年份的真实在任状态（4道防时空穿越核心：未入行拦截 / 当年在任 / 已卸任前任 / 选手期尚未转管理）
 */
export function resolveManagementStatus(person, currentYear = 2025) {
  if (!person) return null;
  const yr = Number(currentYear) || 2025;
  const types = Array.isArray(person.types) ? person.types : [];
  const tenures = Array.isArray(person.managementTenure) ? person.managementTenure : [];
  if (!types.includes('管理层') && !tenures.length) return null;

  const isPureManagement =
    types.includes('管理层') &&
    !types.some((t) => ['选手', '教练', '解说', '主播'].includes(t));
  const firstYr =
    Number(person.firstActiveYear) ||
    (tenures.length ? Math.min(...tenures.map((t) => Number(t.from) || 2099)) : 2011);

  if (isPureManagement && yr < firstYr) {
    return {
      status: 'future',
      inOffice: false,
      isFuture: true,
      firstActiveYear: firstYr,
      tenures: [],
      primary: null,
      lastTenure: null,
    };
  }

  const active = tenures.filter((t) => {
    const f = Number(t.from) || 2099;
    const to = Number(t.to) || 2099;
    return yr >= f && (yr <= to || to >= 2026);
  });
  if (active.length) {
    return {
      status: 'active',
      inOffice: true,
      isFuture: false,
      firstActiveYear: firstYr,
      tenures: active,
      primary: active[active.length - 1],
      lastTenure: null,
    };
  }

  const past = tenures
    .filter((t) => (Number(t.to) || 0) < yr)
    .sort((a, b) => (Number(b.to) || 0) - (Number(a.to) || 0));
  if (past.length) {
    return {
      status: 'former',
      inOffice: false,
      isFuture: false,
      firstActiveYear: firstYr,
      tenures: [],
      primary: null,
      lastTenure: past[0],
    };
  }

  return {
    status: 'pre_management',
    inOffice: false,
    isFuture: false,
    firstActiveYear: firstYr,
    tenures: [],
    primary: null,
    lastTenure: null,
  };
}

export function isFutureManagementPerson(person, currentYear = 2025) {
  return Boolean(resolveManagementStatus(person, currentYear)?.isFuture);
}

/**
 * 动态分级精华截取器：
 * - 焦点人物（budget >= 1800）：几乎完整保留时间过滤后的全部丰满细节（绝不缩水）
 * - 配角（budget ~ 750）：按板块均衡抽取（昵称/黑称 + 性格 + 打法 + 黑料/梗 + 语录），避免硬截丢尾巴
 * - 路人/背景（budget ~ 280）：保留基础定位、外号、1句核心性格与打法
 */
export function formatTieredPersonSnippet(filteredText, maxChars = 750) {
  const full = String(filteredText || '').trim();
  if (!full || full.length <= maxChars) return full;

  // 若预算宽裕（焦点人物 1800~2500 字），优先保留全板块并仅对超长单段温和裁剪
  const lines = full.split(/\r?\n/);
  const sec = {
    meta: [],
    nick: '',
    black: '',
    persona: '',
    playstyle: '',
    drama: [],
    meme: [],
    quote: [],
    other: [],
  };
  let cur = '';
  for (const ln of lines) {
    const t = ln.trim();
    if (!t) continue;
    if (/^(黑料争议|黑料与梗|管理层黑料与梗)[:：]\s*$/.test(t)) { cur = 'drama'; continue; }
    if (/^梗[:：]\s*$/.test(t)) { cur = 'meme'; continue; }
    if (/^(口头禅与语录|代表语录)[:：]\s*$/.test(t)) { cur = 'quote'; continue; }
    if (/^(曾用与现用ID|伤病隐患|情感状态)[:：]\s*$/.test(t)) { cur = 'skip_list'; continue; }
    if (/^(ID|姓名|常用位置|身份定位|当前存档实时状态|本存档蝴蝶效应)/.test(t)) { cur = ''; sec.meta.push(t); continue; }
    if (/^昵称[:：]/.test(t)) { cur = ''; sec.nick = t; continue; }
    if (/^黑称[:：]/.test(t)) { cur = ''; sec.black = t; continue; }
    if (/^(性格标签|性格底色|管理层风格与性格底色)[:：]/.test(t)) { cur = ''; sec.persona = sec.persona ? `${sec.persona}；${t}` : t; continue; }
    if (/^(打法与绝活|谈判与处事|说话腔调)[:：]/.test(t)) { cur = ''; sec.playstyle = sec.playstyle ? `${sec.playstyle}；${t}` : t; continue; }
    if (cur === 'drama' && t.startsWith('-')) { sec.drama.push(t); continue; }
    if (cur === 'meme' && t.startsWith('-')) { sec.meme.push(t); continue; }
    if (cur === 'quote' && t.startsWith('-')) { sec.quote.push(t); continue; }
    if (cur !== 'skip_list') sec.other.push(t);
  }

  // 非职业选手模板（如余霜体女性模板）直接按预算温和截断
  if (!sec.persona && !sec.playstyle) {
    return full.slice(0, maxChars) + '…';
  }

  const cap = (str, n) => (str && str.length > n ? str.slice(0, n) + '…' : str);
  const out = [];
  if (maxChars >= 1600) {
    // 焦点档：极高完整度（保留全部性格/黑称/代表黑料/梗/语录）
    if (sec.meta.length) out.push(sec.meta.join(' ｜ '));
    if (sec.nick) out.push(cap(sec.nick, 180));
    if (sec.black) out.push(cap(sec.black, 280));
    if (sec.persona) out.push(cap(sec.persona, 480));
    if (sec.playstyle) out.push(cap(sec.playstyle, 460));
    if (sec.drama.length) out.push(`黑料争议:\n${sec.drama.slice(0, 3).map((x) => cap(x, 220)).join('\n')}`);
    if (sec.meme.length) out.push(`梗:\n${sec.meme.slice(0, 4).map((x) => cap(x, 120)).join('\n')}`);
    if (sec.quote.length) out.push(`口头禅与语录:\n${sec.quote.slice(0, 3).map((x) => cap(x, 150)).join('\n')}`);
  } else if (maxChars >= 550) {
    // 配角档：板块均衡精华
    if (sec.meta.length) out.push(sec.meta.join(' ｜ '));
    if (sec.nick) out.push(cap(sec.nick, 90));
    if (sec.black) out.push(cap(sec.black, 120));
    if (sec.persona) out.push(cap(sec.persona, 220));
    if (sec.playstyle) out.push(cap(sec.playstyle, 160));
    if (sec.drama.length) out.push(`黑料: ${cap(sec.drama[0], 110)}`);
    if (sec.quote.length) out.push(`语录: ${cap(sec.quote[0], 100)}`);
  } else {
    // 路人/背景档：极简卡片
    if (sec.meta.length) out.push(sec.meta.join(' ｜ '));
    if (sec.nick) out.push(cap(sec.nick, 60));
    if (sec.persona) out.push(cap(sec.persona, 110));
    if (sec.playstyle) out.push(cap(sec.playstyle, 95));
  }

  const joined = out.join('\n').trim();
  return joined.length > maxChars ? joined.slice(0, maxChars) + '…' : joined;
}

/**
 * 切换某位选手在当前存档中的“单独指定性转”状态
 */
export function togglePersonGenderBend(overlay, personKey, forceVal = undefined) {
  if (!overlay || !personKey) return false;
  if (!overlay.genderBentPeople || typeof overlay.genderBentPeople !== 'object') {
    overlay.genderBentPeople = {};
  }
  const k = String(personKey).toLowerCase();
  const next = forceVal === undefined ? !overlay.genderBentPeople[k] : Boolean(forceVal);
  if (next) overlay.genderBentPeople[k] = true;
  else delete overlay.genderBentPeople[k];
  return next;
}

/**
 * 查找某位选手的专属反差性转人设标签（支持 70+ 明星手写定制 + 普通选手数据驱动自动生成）
 */
export function getGenderBendPersona(personKey, personObj = null, prof = null) {
  if (!personKey && !personObj) return '';
  const gp = buildGenderBendProfile(personKey, personObj, prof);
  return `${gp.title}（身高三围：${gp.measurements}；外貌：${gp.appearance}；气质：${gp.voice}；反差：${gp.contrast}）`;
}

const PARTNER_LINKS = {
  uzi: [{ key: '奥咪咪', from: 2017 }],
  doinb: [{ key: '糖小幽', from: 2015 }],
  jackeylove: [{ key: '五五', from: 2021 }],
  rookie: [{ key: '小钰', from: 2018, to: 2025 }],
  泽元: [{ key: '余霜', from: 2017 }],
  管泽元: [{ key: '余霜', from: 2017 }],
  ning: [{ key: '徐乐鑫', from: 2017, to: 2019 }],
  mystic: [{ key: '金提莫', from: 2018, to: 2021 }, { key: '刘慧迪', from: 2022 }],
  white: [{ key: 'uu妹', from: 2013 }],
  pdd: [{ key: '沈灵敏', from: 2013 }],
  ambition: [{ key: '孟率智', from: 2014 }],
  doublelift: [{ key: 'leena_xu', from: 2019 }],
  perkz: [{ key: 'lola', from: 2020 }],
  sofm: [{ key: 'lily', from: 2016 }],
  knight: [{ key: '弯小弯', from: 2021, to: 2022 }, { key: '贝贝', from: 2022 }],
  zoom: [{ key: '徐小盼', from: 2020, to: 2022 }],
  lovelin: [{ key: '徐可', from: 2014, to: 2016 }],
  xun: [{ key: '小虞姬', from: 2022, to: 2024 }],
  // 5 对库里已有但未关联的伴侣
  bang: [{ key: '朴志宣', from: 2020 }],
  weixiao: [{ key: '苏小妍', from: 2012, to: 2016 }],
  微笑: [{ key: '苏小妍', from: 2012, to: 2016 }],
  leyan: [{ key: '周淑怡', from: 2020, to: 2020 }],
  娃娃: [{ key: '宝宝', from: 2014 }],
  记得: [{ key: '骆歆', from: 2018, to: 2024 }],
  // 新增核实公开亲属与伴侣
  oner: [{ key: '文慧真', from: 2024 }],
  gumayusi: [{ key: 'mongi', from: 2023 }],
  misaya: [{ key: '戚蓝尹', from: 2018 }],
  若风: [{ key: '戚蓝尹', from: 2018 }],
  letme: [{ key: '墨子', to: 2021 }],
  tian: [{ key: '墨子', from: 2022 }],
  imp: [{ key: '井田烧肉', from: 2017, to: 2021 }],
  san: [{ key: '树奈奈', from: 2015 }],
  小伞: [{ key: '树奈奈', from: 2015 }],
  zz1tai: [{ key: '紫琪', from: 2016 }],
  zztai: [{ key: '紫琪', from: 2016 }],
  姿态: [{ key: '紫琪', from: 2016 }],
  godv: [{ key: '蜜蜂仔', from: 2015 }],
  韦神: [{ key: '蜜蜂仔', from: 2015 }],
  kid: [{ key: '天气姐', from: 2017 }],
  小孩游神: [{ key: '天气姐', from: 2017 }],
  xiaoxiao: [{ key: '潘慧', from: 2014, to: 2018 }],
  笑笑: [{ key: '潘慧', from: 2014, to: 2018 }],
  westdoor: [{ key: '薇薇', from: 2015 }],
  toyz: [{ key: '篠崎泫', from: 2024 }],
  caps: [{ key: 'paula', from: 2023 }],
  sneaky: [{ key: 'esther_lynn', from: 2018 }],
  dyrus: [{ key: 'emiru', from: 2016, to: 2020 }],
  diamondprox: [{ key: 'darina', from: 2012, to: 2016 }],
  // 选手高颜值母亲与姐姐（亲属关系无论是否性转均完整保留）
  peyz: ['peyz妈妈', 'peyz姐姐'],
  lwx: ['lwx姐姐', 'lwx二姐', { key: '墨子', from: 2022 }],
};

const STREAMER_TRIGGER_RE = /直播|开播|连麦|查房|双排|二台|嘉年华|休赛期|商单|女主播|水友赛|娱乐赛/;
const CELEBRITY_TRIGGER_RE = /开幕式|主题曲|商拍|广告|综艺|庆功宴|酒会|联谊|女团|明星|艺人|爱豆|应援|颁奖|红毯|发布会/;
const MANAGEMENT_TRIGGER_RE = /转会|续约|合同|管理层|经理|老板|总裁|团长|CEO|试训|青训|薪资|报价|违约|开会|宫斗|下放|轮换|抽签|卖人|买人|银河战舰|预算|欠薪|卡合同|俱乐部|高层|谈判|资方|发奖|领队|经纪/i;

/**
 * 仅在近期对话出现转会/续约/合同/管理层/经理/老板等关键词时，按“当前俱乐部 + 当前年份”精准挑选最多 2 位当年真正在任的俱乐部管理层（平时 0 Token 消耗，绝不穿越）
 */
export function pickActiveClubManagement(db, clubKeys = [], currentYear = 2025, recentText = '', excludeKeys = []) {
  if (!db?.people || !Array.isArray(clubKeys) || !clubKeys.length) return [];
  if (!MANAGEMENT_TRIGGER_RE.test(String(recentText || ''))) return [];
  const yr = Number(currentYear) || 2025;
  const ex = new Set((excludeKeys || []).map((k) => String(k).toLowerCase()));
  const targetClubs = new Set(
    clubKeys
      .map((ck) => resolveClubKey(db, ck) || String(ck || '').trim().toUpperCase())
      .filter(Boolean)
  );
  if (!targetClubs.size) return [];

  const candidates = [];
  for (const [key, p] of Object.entries(db.people)) {
    if (ex.has(key.toLowerCase())) continue;
    const ms = resolveManagementStatus(p, yr);
    if (!ms || !ms.inOffice) continue;
    for (const t of ms.tenures) {
      const tClub = resolveClubKey(db, t.club) || String(t.club || '').trim().toUpperCase();
      if (!targetClubs.has(tClub)) continue;
      const isPure = !(p.types || []).some((tp) => ['选手', '教练'].includes(tp));
      const rolePriority = /经理|GM|团长/.test(t.role || '') ? 3 : (/CEO|总裁|总经理|负责人/.test(t.role || '') ? 2 : 1);
      candidates.push({
        key,
        person: p,
        tenure: t,
        score: (isPure ? 10 : 5) + rolePriority + (Number(t.from) || 0) * 0.001,
      });
      break;
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 2);
}

/**
 * 地点优先的跨国人物池判定：人在哪国就刷哪国的人（如 LPL 队伍飞首尔打世界赛 -> 刷韩国池；LCK 队伍飞上海 -> 刷中国池）
 */
export function resolveLocationCountry(location = '', region = 'LPL') {
  const loc = String(location || '');
  if (/首尔|釜山|仁川|光州|大邱|韩国|江南|钟路|LoL\s*Park|LCK|OGN/i.test(loc)) return 'KR';
  if (/上海|北京|成都|深圳|武汉|杭州|广州|苏州|西安|南京|重庆|中国|虹桥|LPL/i.test(loc)) return 'CN';
  if (/伦敦|巴黎|柏林|马德里|洛杉矶|纽约|旧金山|亚特兰大|温哥华|多伦多|雷克雅未克|欧美|欧洲|北美/i.test(loc)) return 'INTL';
  const reg = String(region || 'LPL').toUpperCase();
  return reg === 'LCK' || reg === 'OGN' ? 'KR' : 'CN';
}

/**
 * 仅在近期对话出现直播/查房/二台/休赛期等关键词时，按“当前所在国家 + 当前赛季”精准挑选 1–2 位活跃女主播（平时 0 Token 消耗）
 */
export function pickActiveFemaleStreamers(db, seasonId = 'S15', recentText = '', dateStr = '', { location = '', region = 'LPL' } = {}) {
  if (!db?.people || !STREAMER_TRIGGER_RE.test(String(recentText || ''))) return [];
  const sNum = Number(String(seasonId).replace(/\D/g, '')) || 15;
  const targetCountry = resolveLocationCountry(location, region);
  const preferLol = /二台|双排|水友赛|娱乐赛|峡谷|解说/.test(String(recentText || ''));
  const allPool = [];
  for (const [key, p] of Object.entries(db.people)) {
    if (!Array.isArray(p.types) || !p.types.includes('主播') || !p.types.includes('女')) continue;
    const range = Array.isArray(p.activeSeasons) && p.activeSeasons.length === 2 ? p.activeSeasons : [1, 16];
    if (sNum < range[0] || sNum > range[1]) continue;
    allPool.push({ key, person: p, country: p.country || 'CN' });
  }
  if (!allPool.length) return [];

  let pool;
  if (targetCountry === 'INTL') {
    pool = allPool;
  } else {
    const matched = allPool.filter((x) => x.country === targetCountry);
    pool = matched.length ? matched : allPool;
  }

  const lolPool = pool.filter((x) => x.person.streamerTier === 'LOL垂直/二台');
  const entPool = pool.filter((x) => x.person.streamerTier !== 'LOL垂直/二台');
  const seed = hashDateStr(`STREAMER|${targetCountry}|${seasonId}|${dateStr || ''}|${String(recentText).slice(-24)}`);
  const out = [];
  if (targetCountry === 'INTL') {
    const homeCountry = String(region || 'LPL').toUpperCase() === 'LCK' || String(region || 'LPL').toUpperCase() === 'OGN' ? 'KR' : 'CN';
    const homePool = allPool.filter((x) => x.country === homeCountry);
    const foreignPool = allPool.filter((x) => x.country !== homeCountry);
    if (homePool.length) out.push(homePool[seed % homePool.length]);
    if (foreignPool.length) out.push(foreignPool[(seed >>> 2) % foreignPool.length]);
  } else if (preferLol && lolPool.length) {
    out.push(lolPool[seed % lolPool.length]);
    if (lolPool.length > 1) {
      const second = lolPool[(seed + 3) % lolPool.length];
      if (second.key !== out[0].key) out.push(second);
    }
  } else {
    if (lolPool.length) out.push(lolPool[seed % lolPool.length]);
    if (entPool.length) out.push(entPool[(seed >>> 2) % entPool.length]);
    if (!out.length) out.push(pool[seed % pool.length]);
  }
  return out.slice(0, 2);
}

/**
 * 仅在近期对话出现开幕式/商拍/综艺/庆功宴/女团/明星等关键词时，按当前赛季挑选 1–2 位活跃女团/艺人（平时 0 Token 消耗）
 */
export function pickActiveCelebrities(db, seasonId = 'S15', recentText = '', dateStr = '', { location = '', region = 'LPL' } = {}) {
  if (!db?.people || !CELEBRITY_TRIGGER_RE.test(String(recentText || ''))) return [];
  const sNum = Number(String(seasonId).replace(/\D/g, '')) || 15;
  const targetCountry = resolveLocationCountry(location, region);
  const pool = [];
  for (const [key, p] of Object.entries(db.people)) {
    if (!Array.isArray(p.types) || !p.types.includes('艺人')) continue;
    const range = Array.isArray(p.activeSeasons) && p.activeSeasons.length === 2 ? p.activeSeasons : [1, 16];
    if (sNum < range[0] || sNum > range[1]) continue;
    pool.push({ key, person: p });
  }
  if (!pool.length) return [];
  const seed = hashDateStr(`CELEB|${targetCountry}|${seasonId}|${dateStr || ''}|${String(recentText).slice(-24)}`);
  const out = [pool[seed % pool.length]];
  if (pool.length > 1) {
    const second = pool[(seed + 5) % pool.length];
    if (second.key !== out[0].key) out.push(second);
  }
  return out.slice(0, 2);
}

/**
 * 查找某位选手/解说在活数据库中的关联伴侣 key 列表（支持可选 currentYear 按年份防时空剧透）
 */
export function findPartnerKeysForPerson(db, personKey, currentYear = null) {
  if (!db?.people || !personKey) return [];
  const k = String(personKey).toLowerCase();
  const list = PARTNER_LINKS[k] || PARTNER_LINKS[personKey] || [];
  const yr = currentYear != null ? Number(currentYear) : null;
  const out = [];
  for (const item of list) {
    if (typeof item === 'string') {
      if (db.people[item]) out.push(item);
    } else if (item && item.key && db.people[item.key]) {
      if (yr != null) {
        if (item.from != null && yr < Number(item.from)) continue;
        if (item.to != null && yr > Number(item.to)) continue;
      }
      out.push(item.key);
    }
  }
  return out;
}

// 俱乐部曾用名 / 简称 / 复合键归一映射表
export const CLUB_TAG_ALIASES = {
  SKT: 'T1',
  SKT1: 'T1',
  'SKT T1': 'T1',
  DWG: 'DK',
  DAMWON: 'DK',
  TOP: 'TES',
  SNG: 'WBG',
  SN: 'WBG',
  SUNING: 'WBG',
  LZ: 'DRX',
  LONGZHU: 'DRX',
  KZ: 'DRX',
  KINGZONE: 'DRX',
  SHRC: 'RNG',
  RYL: 'RNG',
  AF: 'AFS',
  KDF: 'AFS',
  DNF: 'AFS',
  DNS: 'AFS',
  M5: 'GMB / GAMBIT',
  GMB: 'GMB / GAMBIT',
  GAMBIT: 'GMB / GAMBIT',
  SSW: 'SSG',
  SSB: 'SSB',
  'SAMSUNG BLUE': 'SSB',
  SSO: 'SSG',
  'SAMSUNG OZONE': 'SSG',
  'AZUBU BLAZE': 'AZUBU BLAZE',
  'CJ BLAZE': 'AZUBU BLAZE',
  'CJ ENTUS BLAZE': 'AZUBU BLAZE',
  BLAZE: 'AZUBU BLAZE',
  'KT BULLETS': 'KT',
  'KT ARROWS': 'KT',
  KTB: 'KT',
  KTA: 'KT',
  'JIN AIR': 'JAG',
  'JIN AIR GREEN WINGS': 'JAG',
  'TEAM BDS': 'BDS',
  SPLYCE: 'SPY',
  IMMORTALS: 'IMT',
  'CLUTCH GAMING': 'CG',
  'G-REX': 'GRX',
  'TEAM XANADU': 'XANADU',
  'TEAM LIVEMORE': 'LIVEMORE',
  'TEAM VULCUN': 'VULCUN',
  XDG: 'VULCUN',
  LD: 'LEMONDOGS',
  'CLG.EU': 'CLG',
  'WOA黎明之翼': 'WOA',
  'EP.HK': 'EP',
  EPA: 'EP',
  'WE.A': 'M3',
  ALLIANCE: 'ALL',
  'APK PRINCE': 'SP',
  'SEOLHAEONE PRINCE': 'SP',
  'LOWKEY ESPORTS': 'LK',
  GEN: 'GEN.G / GEN',
  'GEN.G': 'GEN.G / GEN',
  GENG: 'GEN.G / GEN',
  IM: 'IMAY',
  MKOI: 'MAD / MDK',
  MAD: 'MAD / MDK',
  MDK: 'MAD / MDK',
  KOO: 'ROX',
  'KOO TIGERS': 'ROX',
  SB: 'BFX',
  LSB: 'BFX',
  FOX: 'BFX',
  DYN: 'NS',
  GRF: 'GRF / GRIFFIN',
  GRIFFIN: 'GRF / GRIFFIN',
  NJS: 'NJS / NAJIN',
  NJWS: 'NJS / NAJIN',
  NJBS: 'NJS / NAJIN',
  'NAJIN SWORD': 'NJS / NAJIN',
  'NAJIN BLACK SWORD': 'NJS / NAJIN',
  'NAJIN WHITE SHIELD': 'NJS / NAJIN',
  'AZUBU FROST': 'FROST',
  'CJ ENTUS': 'FROST',
  FNC: 'FNC / FNATIC',
  FNATIC: 'FNC / FNATIC',
  OG: 'OG / ORIGEN',
  MSF: 'MSF / MISFITS',
  VIT: 'VIT / VITALITY',
  RGE: 'RGE / ROGUE',
  C9: 'C9 / CLOUD9',
  '100T': '100T / 100',
  TL: 'TL / TEAM LIQUID',
  FLY: 'FLY / FLYQUEST',
  FW: 'FW / 闪电狼',
  MCX: 'MCX / MACHI',
};

export function resolveClubKey(db, rawTag) {
  if (!db?.clubs || !rawTag) return '';
  const k = String(rawTag).trim().toUpperCase();
  if (!k) return '';
  if (db.clubs[k]) return k;
  const mapped = CLUB_TAG_ALIASES[k];
  if (mapped && db.clubs[mapped]) return mapped;
  for (const ck of Object.keys(db.clubs)) {
    const parts = ck.split('/').map((s) => s.trim().toUpperCase());
    if (parts.includes(k)) return ck;
  }
  return '';
}

/**
 * 为正文 AI 拼装“本轮静默精准注入块”（通过 SillyTavern setExtensionPrompt 喂给 AI，0 冗余 Token）
 */
export function buildAiContextInjection({
  db,
  index,
  overlay,
  recentText = '',
  blueTag = '',
  redTag = '',
  bluePlayers = [],
  redPlayers = [],
  seasonId = 'S15',
  region = 'LPL',
  location = '',
  seasonObj = null,
  dateStr = '',
  currentYear = 2025,
  ntlMode = '自然暗流',
  genderBendMode = '关闭',
  eraWorld = null,
  seasonLore = null,
  maxPeople = 6,
  maxClubs = 2,
}) {
  if (!db || !db.people) return { text: '', matchedPeople: [], matchedClubs: [], broadcast: null, eventTimer: null };
  const startYear = Number(overlay?.startYear) || currentYear;
  const textLower = String(recentText || '').toLowerCase();
  const broadcast = seasonObj ? pickDailyBroadcastTeam(seasonObj, dateStr, region) : null;
  const eventTimer = evaluateCareerEventTimer(overlay, dateStr, 4);

  // 1. 优先收集最近 2 轮正文里明确提到的人物（支持 ID/真名/外号/黑称），再纳入今日值班采访主持，再补齐当前比赛核心选手
  const pickedPeopleKeys = [];
  const explicitMentionKeys = new Set();
  const addPersonKey = (k, isExplicit = false) => {
    if (!k || pickedPeopleKeys.includes(k) || pickedPeopleKeys.length >= maxPeople) return;
    if (db.people[k] || overlay?.customPeople?.[k]) {
      pickedPeopleKeys.push(k);
      if (isExplicit) explicitMentionKeys.add(k);
    }
  };

  if (textLower.length > 0 && index?.aliasToKeys) {
    // 按关键词长度倒序扫描，避免短词误撞；纯管理层未入行年份自动拦截防时空穿越
    const sortedAliases = [...index.aliasToKeys.entries()].sort((a, b) => b[0].length - a[0].length);
    for (const [alias, keys] of sortedAliases) {
      if (pickedPeopleKeys.length >= maxPeople) break;
      if (alias.length < 2) continue;
      const pickEligible = () => {
        for (const candKey of keys) {
          if (isFutureManagementPerson(db.people[candKey], currentYear)) continue;
          addPersonKey(candKey, true);
          break;
        }
      };
      // 纯英文短词要求单词边界，防止 "on" / "wei" 误命中英文单词
      if (/^[a-z0-9_]+$/.test(alias)) {
        if (alias.length <= 2) continue;
        const re = new RegExp(`(?:^|[^a-z0-9_])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9_])`, 'i');
        if (re.test(textLower)) pickEligible();
      } else if (textLower.includes(alias)) {
        pickEligible();
      }
    }
  }

  // 扫描存档自定义人物（置于内置人物之后，使 linkedTo 也能命中经由别名触发的内置人物，始终享焦点级预算）
  if (overlay?.customPeople && typeof overlay.customPeople === 'object') {
    for (const [ck, cp] of Object.entries(overlay.customPeople)) {
      if (pickedPeopleKeys.length >= maxPeople) break;
      const tokens = [cp.id, cp.name, ...(cp.aliases || []), ...(cp.triggerKeywords || [])].filter(Boolean);
      const linkedNorm = String(cp.linkedTo || '').trim().toLowerCase();
      const hitByText = tokens.some((t) => String(t).length >= 2 && textLower.includes(String(t).toLowerCase()));
      const hitByLink = linkedNorm && (textLower.includes(linkedNorm) || pickedPeopleKeys.includes(linkedNorm));
      if (hitByText || hitByLink) addPersonKey(ck, true);
    }
  }

  // 把今日值班采访女主持自动纳入本轮档案注入，方便赛前/赛后自然互动
  if (broadcast?.host) {
    const hostHit = findPersonInDb(db, index, broadcast.host, overlay);
    if (hostHit) addPersonKey(hostHit.key, false);
  }

  // 补齐当前对阵双方中的关键选手（如主角队友与对手核心）
  for (const p of [...bluePlayers, ...redPlayers]) {
    if (pickedPeopleKeys.length >= maxPeople) break;
    if (!p?.ign || p.isProtagonist) continue;
    const hit = findPersonInDb(db, index, p.ign, overlay);
    if (hit) addPersonKey(hit.key, false);
  }

  // 2. 收集相关俱乐部（当前蓝红双方 + 正文提到的俱乐部，支持曾用名/复合键归一）
  const pickedClubKeys = [];
  const addClubKey = (tag) => {
    const resolved = resolveClubKey(db, tag);
    if (!resolved || pickedClubKeys.includes(resolved) || pickedClubKeys.length >= maxClubs) return;
    pickedClubKeys.push(resolved);
  };
  addClubKey(blueTag);
  addClubKey(redTag);
  if (textLower.length > 0 && db.clubs) {
    for (const k of Object.keys(db.clubs)) {
      if (pickedClubKeys.length >= maxClubs) break;
      const tokens = k.split('/').map((s) => s.trim()).filter((s) => s.length >= 2);
      if (tokens.some((tk) => new RegExp(`(?:^|[^a-z0-9])${tk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`, 'i').test(textLower))) {
        addClubKey(k);
      }
    }
    for (const [alias, target] of Object.entries(CLUB_TAG_ALIASES)) {
      if (pickedClubKeys.length >= maxClubs) break;
      if (alias.length >= 2 && new RegExp(`(?:^|[^a-z0-9])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`, 'i').test(textLower)) {
        addClubKey(target);
      }
    }
  }

  const effectiveSeasonId = eraWorld?.meta?.currentSeason || seasonId || 'S15';
  const seasonLoreBlock = buildSeasonLoreAiBlock({
    seasonLore,
    seasonId: effectiveSeasonId,
    dateStr,
    eraWorld,
    recentText,
    startYear,
  });

  if (!pickedPeopleKeys.length && !pickedClubKeys.length && !seasonLoreBlock && !eraWorld?.meta) {
    return { text: '', matchedPeople: [], matchedClubs: [] };
  }

  const lines = [
    `<esports_live_db season="${effectiveSeasonId}" divergence_year="${startYear}">`,
    `说明：以下为扩展活数据库按当前剧情动态检索的人物与俱乐部实时档案（已自动屏蔽 >=${startYear} 年的原历史赛果以防蝴蝶效应冲突）。`,
  ];

  const matchedPeople = [];
  let focusAssigned = 0;
  for (const key of pickedPeopleKeys) {
    const isCustom = Boolean(overlay?.customPeople?.[key]);
    const p = overlay?.customPeople?.[key] || db.people[key];
    if (!p) continue;
    matchedPeople.push(p.id);
    const ch = overlay?.playerChanges?.[key];
    const coachInfo = !isCustom ? resolveCoachStatus(p, currentYear) : null;
    const postCareerInfo = !isCustom && !coachInfo ? resolvePostCareerStatus(p, currentYear) : null;
    const mgmtInfo = !isCustom ? resolveManagementStatus(p, currentYear) : null;
    const prof = resolvePlayerSeasonProfile({ db, index, ign: p.id, seasonId: effectiveSeasonId, role: p.role || 'MID', overlay });
    let liveLine = ch ? `${ch.team ? ch.team + ' / ' : ''}${ch.status || '正常'}（当前估算OVR ${prof.ovr}）` : (prof.foundInDb ? `${effectiveSeasonId} 综合 OVR ${prof.ovr}` : '');
    if (coachInfo) {
      liveLine = `已退役转型为${coachInfo.role}（${coachInfo.note}），剧情中请以教练/监督身份出场${liveLine ? '；选手期参考：' + liveLine : ''}`;
    } else if (postCareerInfo) {
      liveLine = `已退役转型为${postCareerInfo.role}（${postCareerInfo.note}），剧情中请以退役主播/解说/幕后身份出场${liveLine ? '；选手期参考：' + liveLine : ''}`;
    } else if (mgmtInfo?.inOffice) {
      const tenureStr = mgmtInfo.tenures.map((t) => `${t.club} ${t.role}`).join(' / ');
      const isPlayerActiveNow = (p.types || []).includes('选手') && prof.foundInDb && p.seasonStats?.[effectiveSeasonId];
      liveLine = isPlayerActiveNow
        ? `当前年份（${currentYear}）兼具现役选手与俱乐部管理层身份（${tenureStr}；${liveLine}）`
        : `当前年份（${currentYear}）在任管理层：${tenureStr}（请严格按此俱乐部与职务出场）`;
    } else if (mgmtInfo?.status === 'former' && mgmtInfo.lastTenure) {
      liveLine = `当前年份（${currentYear}）已卸任/离任（原 ${mgmtInfo.lastTenure.club} ${mgmtInfo.lastTenure.role}，已于 ${mgmtInfo.lastTenure.to} 年结束任期；请勿当作现役在任经理）`;
    }
    const filtered = filterProfileByDivergence(p.summary, {
      startYear,
      currentYear,
      majorEvents: ch?.majorEvents || [],
      liveStatusLine: liveLine,
    });
    // 动态分级预算：焦点互动人物（最多2人+自定义人物）最高 2200 字保持100%丰满；同场配角 750 字；背景名单 280 字
    const isExplicit = explicitMentionKeys.has(key);
    let charBudget = 280;
    if (isCustom || (isExplicit && focusAssigned < 2)) {
      charBudget = 2200;
      if (!isCustom) focusAssigned++;
    } else if (isExplicit) {
      charBudget = 750;
    }
    const compact = formatTieredPersonSnippet(filtered, charBudget);
    const coachBadge = coachInfo
      ? `｜🎓现任${coachInfo.role}`
      : mgmtInfo?.inOffice && mgmtInfo.primary
        ? `｜🏢现任${mgmtInfo.primary.club}${mgmtInfo.primary.role}`
        : mgmtInfo?.status === 'former' && mgmtInfo.lastTenure
          ? `｜🏢前${mgmtInfo.lastTenure.club}${mgmtInfo.lastTenure.role}`
          : '';
    lines.push(`[人物·${p.id}${p.name ? `(${p.name})` : ''}${coachBadge}]\n${compact}`);
  }

  // 自动关联伴侣与亲属注入（非“纯电竞”模式启用：亲属全部保留；选手性转时原配伴侣依然保留并转为【百合伴侣】）
  const matchedPartners = [];
  const modeStr = String(ntlMode || '自然暗流');
  const gbStr = String(genderBendMode || '关闭');
  const isGlobalGenderBend = gbStr.includes('全员性转') || gbStr.includes('性别反转');
  const isAllPlayersGb = gbStr.includes('选手全员性转');
  const isAllReverseGb = gbStr.includes('性别反转');
  const isDefeatGb = gbStr.includes('战败');
  const customGbMap = overlay?.genderBentPeople && typeof overlay.genderBentPeople === 'object' ? overlay.genderBentPeople : {};
  const isCustomGb = (k) => Boolean(customGbMap[String(k || '').toLowerCase()]);

  if (!modeStr.includes('纯电竞')) {
    const linkedEntries = [];
    const seenLinkKeys = new Set();
    for (const key of pickedPeopleKeys) {
      const ownerGenderBent = isAllPlayersGb || isCustomGb(key);
      for (const pk of findPartnerKeysForPerson(db, key, currentYear)) {
        if (!pickedPeopleKeys.includes(pk) && !seenLinkKeys.has(pk) && linkedEntries.length < 3) {
          seenLinkKeys.add(pk);
          linkedEntries.push({ pk, ownerKey: key, ownerGenderBent });
        }
      }
    }
    for (const { pk, ownerGenderBent } of linkedEntries) {
      const pp = db.people[pk];
      if (!pp) continue;
      matchedPartners.push(pp.id);
      const filtered = filterProfileByDivergence(pp.summary, { startYear, currentYear });
      const compact = filtered.length > 260 ? filtered.slice(0, 260) + '…' : filtered;
      const isRelative = pp.relationKind === 'relative' || (Array.isArray(pp.types) && pp.types.includes('亲属'));
      let tagLabel = '关联伴侣';
      if (isRelative) {
        tagLabel = '关联亲属（性转亦完全保留）';
      } else if (isAllReverseGb) {
        tagLabel = '反转伴侣';
      } else if (ownerGenderBent) {
        tagLabel = '百合伴侣（选手性转后保留为女女伴侣）';
      }
      lines.push(`[${tagLabel}·${pp.id}${pp.name ? `(${pp.name})` : ''}｜${pp.role || ''}]\n${compact}`);
    }
  }

  const matchedClubs = [];
  for (const ck of pickedClubKeys) {
    const c = db.clubs[ck];
    if (!c) continue;
    matchedClubs.push(c.tag);
    const filtered = filterProfileByDivergence(c.summary, { startYear, currentYear });
    const compact = filtered.length > 260 ? filtered.slice(0, 260) + '…' : filtered;
    lines.push(`[俱乐部·${c.tag}]\n${compact}`);
  }

  // 仅在转会/续约/合同/管理层场景自动按“当年在任”注入对应俱乐部管理层（平时 0 额外 Token，绝不时空穿越）
  const activeMgmt = pickActiveClubManagement(db, pickedClubKeys, currentYear, recentText, pickedPeopleKeys);
  const matchedManagement = [];
  if (activeMgmt.length) {
    for (const { person: mp, tenure } of activeMgmt) {
      matchedManagement.push(mp.id);
      const filtered = filterProfileByDivergence(mp.summary, {
        startYear,
        currentYear,
        liveStatusLine: `当前年份（${currentYear}）在任：${tenure.club} ${tenure.role}`,
      });
      const compact = formatTieredPersonSnippet(filtered, 520);
      lines.push(`[当季在任俱乐部管理层·${mp.id}${mp.name && mp.name !== mp.id ? `(${mp.name})` : ''}｜${tenure.club} ${tenure.role}]\n${compact}`);
    }
  }

  if (broadcast) {
    const regTag = broadcast.region && broadcast.region !== 'LPL' ? `${broadcast.region} 场馆` : '场馆';
    lines.push(`[今日${regTag}值班排班（${dateStr || seasonId}）] 官方解说席：${broadcast.casters.join('、')}${broadcast.host ? ` ｜ 赛后采访/现场主持：${broadcast.host}（比赛日或后台通道可自然产生交集互动）` : ''}`);
  }
  const activeStreamers = pickActiveFemaleStreamers(db, effectiveSeasonId, recentText, dateStr, { location, region });
  const matchedStreamers = [];
  if (activeStreamers.length) {
    const locCountry = resolveLocationCountry(location, region);
    const locTag = locCountry === 'KR' ? '韩国' : locCountry === 'INTL' ? '国际赛跨国' : '国内';
    const sLines = activeStreamers.map(({ person: sp }) => {
      matchedStreamers.push(sp.id);
      const safeSum = filterProfileByDivergence(sp.summary || '', { startYear, currentYear });
      const compact = String(safeSum || '').replace(/\r?\n/g, '；');
      return `- ${sp.id}（${sp.platform || '直播平台'}｜${sp.streamerTier || '主播'}）：${compact.length > 140 ? compact.slice(0, 140) + '…' : compact}`;
    });
    lines.push(`[当季活跃女主播参考（${effectiveSeasonId} · ${locTag}池 · 仅直播/二台/查房/休赛期触发）]\n${sLines.join('\n')}`);
  }
  const activeCelebs = pickActiveCelebrities(db, effectiveSeasonId, recentText, dateStr, { location, region });
  const matchedCelebrities = [];
  if (activeCelebs.length) {
    const cLines = activeCelebs.map(({ person: cp }) => {
      matchedCelebrities.push(cp.id);
      const safeSum = filterProfileByDivergence(cp.summary || '', { startYear, currentYear });
      const compact = String(safeSum || '').replace(/\r?\n/g, '；');
      return `- ${cp.id}（${cp.platform || '女团/艺人'}）：${compact.length > 150 ? compact.slice(0, 150) + '…' : compact}`;
    });
    lines.push(`[当季活跃女团/女明星参考（${effectiveSeasonId} · 仅开幕式/商拍/综艺/酒会/应援触发）]\n${cLines.join('\n')}`);
  }
  if (eventTimer?.shouldTrigger && eventTimer.promptLine) {
    lines.push(eventTimer.promptLine);
  }
  if (modeStr.includes('高能') || modeStr.includes('NTL')) {
    lines.push(`[私生活/NTL 导演提示（高能模式）] 当前存档已开启 NTL 驱动模式。若剧情进入休赛、基地探班、赛后庆功宴、客场酒店、直播连麦或选手失利与伴侣冷战等空窗期，可主动安排上述关联伴侣/现场女主持出场并制造独处、倾诉、试探拉扯与隐秘联系的张力桥段（循序渐进，保留心理挣扎与暴露风险）。`);
  } else if (!modeStr.includes('纯电竞') && (matchedPartners.length > 0 || broadcast?.host)) {
    lines.push(`[私生活导演提示（自然暗流）] 上述关联伴侣与现场女主持可在探班、庆功宴、客场酒店或后台采访自然出场；若主角主动试探或对方感情出现裂痕，可顺理成章展开暧昧与暗线。`);
  }
  // 单独指定性转名单（来自资料库“⚧ 单独性转”或长期战败契约；即使全局性转关闭也精准生效，其他未点名角色严格保持原版性别）
  const matchedCustomGb = pickedPeopleKeys.filter((k) => isCustomGb(k));
  if (!isGlobalGenderBend && matchedCustomGb.length > 0) {
    const customLines = matchedCustomGb.map((k) => {
      const p = db.people[k];
      const persona = getGenderBendPersona(k, p) || '保留原游戏 ID、性格、打法与黑话，外貌、声线与气质自然转化为反差电竞美少女';
      return `- ${p?.id || k}：${persona}`;
    });
    lines.push(`[单独指定性转名单（仅限以下人物）] 以下人物在本存档中已设定为性转女性形态，其余所有未点名选手/人物严格保持原版现实性别：\n${customLines.join('\n')}`);
  }

  if (isGlobalGenderBend || isDefeatGb) {
    const gbLines = [];
    for (const key of pickedPeopleKeys) {
      const p = db.people[key];
      const persona = getGenderBendPersona(key, p);
      if (persona) {
        gbLines.push(`- ${p?.id || key}：${persona}`);
      }
    }
    if (gbStr.includes('选手全员性转')) {
      lines.push(`[性转平行宇宙：选手全员性转] 本存档所有男职业选手均已性转为女性（保留原 ID、打法、黑话、性格与十维实力，转化为反差美少女外貌、声线与气质；女主持/女解说保持原样；原配女性伴侣依然完整保留并转为百合/女女伴侣关系，选手亲属关系全部保留不变；虎扑/贴吧评语可自然融入颜值/反差热梗）。${gbLines.length ? '\n本轮涉及选手性转人设参考：\n' + gbLines.join('\n') : ''}`);
    } else if (gbStr.includes('性别反转')) {
      lines.push(`[性转平行宇宙：全员性别反转] 本存档所有男选手/男解说/男教练均性转为女性，原女主持/女解说反转为帅气男性（保留原 ID、性格、打法与黑话）。${gbLines.length ? '\n本轮涉及选手性转人设参考：\n' + gbLines.join('\n') : ''}`);
    } else if (isDefeatGb) {
      lines.push(`[特殊规则：战败性转惩罚模式] 平时完全按原版现实性别运转！但凡正式赛/关键对决战败的一方（尤其是败方核心明星选手），赛后将触发「战败性转惩罚」——转为美少女形态并履行赛后战败惩罚（如 Cosplay/女仆装直播认输、专属陪练或私下服侍契约，依剧情与主角 NTL 倾向自然展开）。${gbLines.length ? '\n若以下选手战败触发性转，请按此反差人设演绎：\n' + gbLines.join('\n') : ''}`);
    }
  }
  if (overlay?.archiveEvents?.length) {
    lines.push(`[本存档已改写的关键历史]\n${overlay.archiveEvents.slice(-5).map((e) => `- ${e.year}年：${e.text}`).join('\n')}`);
  }
  if (seasonLoreBlock) {
    lines.splice(1, 0, seasonLoreBlock);
  }
  if (eraWorld && eraWorld.meta) {
    const eraBlock = buildEraWorldAiPromptBlock(eraWorld);
    if (eraBlock) lines.splice(1, 0, eraBlock);
  }
  // 总字符预算硬控（默认上限 6800 字符）：防止多焦点+满载伴侣/主播挤爆上下文窗口，按人物条目优先压缩较长正文
  const MAX_TOTAL_CHARS = 6800;
  let totalLen = lines.reduce((sum, l) => sum + String(l || '').length + 1, 20);
  if (totalLen > MAX_TOTAL_CHARS) {
    for (let i = lines.length - 1; i >= 0 && totalLen > MAX_TOTAL_CHARS; i--) {
      if (String(lines[i] || '').startsWith('[人物·') && lines[i].length > 520) {
        const prevLen = lines[i].length;
        lines[i] = lines[i].slice(0, 500) + '…';
        totalLen -= (prevLen - lines[i].length);
      }
    }
  }
  lines.push(`</esports_live_db>`);

  return {
    text: lines.join('\n'),
    matchedPeople,
    matchedManagement,
    matchedPartners,
    matchedStreamers,
    matchedCelebrities,
    matchedClubs,
    broadcast,
    eventTimer,
  };
}

/**
 * V3.0 年代沙盒与三身份+多帽兼任视角静默注入块（极简低 Token，让酒馆 AI 严格遵循当前身份、经营财务与动态大名单）
 */
export function buildEraWorldAiPromptBlock(eraWorld) {
  if (!eraWorld?.meta) return '';
  const m = eraWorld.meta;
  const uc = eraWorld.userCoach || {};
  const os = eraWorld.ownerState || null;
  const career = eraWorld.userCareer || {};
  const rawHats = m.activeHats || {
    player: m.mode === 'player',
    coach: m.mode === 'coach',
    gm: m.mode === 'gm',
    owner: m.mode === 'owner',
  };
  const isBossOrGm = m.mode === 'owner' || m.mode === 'gm' || Boolean(rawHats.owner) || Boolean(rawHats.gm);
  const hasDedicatedHiredCoach = Boolean(isBossOrGm && os && os.coachMode === 'hired' && os.hiredCoach);
  const hats = {
    player: Boolean(rawHats.player),
    coach: hasDedicatedHiredCoach ? false : Boolean(rawHats.coach),
    gm: Boolean(rawHats.gm),
    owner: Boolean(rawHats.owner),
  };

  const coachTitle = uc.jobStatus === 'free_agent'
    ? '自由教练（待业）'
    : uc.isInterim
      ? `代理主教练（原${uc.originalRole || '赛训岗位'}，临危受命暂掌 BP 与赛训，考核转正中）`
      : (uc.jobTitle || '正式主教练');

  let modeLabel = career.jobTitle || '职业选手';
  if (isBossOrGm) {
    const baseRole = hats.owner || m.mode === 'owner' ? '俱乐部老板(Owner)' : '俱乐部总经理(GM)';
    const hatNotes = [];
    if (hats.coach) hatNotes.push('兼任主教练(亲自BP与赛训)');
    if (hats.player) hatNotes.push('兼任注册职业选手(排入首发可亲自登台打比赛)');
    modeLabel = hatNotes.length
      ? `${baseRole} · ${hatNotes.join(' + ')}`
      : `${baseRole}（坐镇VIP包厢与管理层，专职主帅负责日常BP与赛训，老板握有财务/引援/雇解主帅与越权钦点首发最高权限）`;
  } else if (m.mode === 'coach') {
    modeLabel = hats.player
      ? `战队主教练·${coachTitle} + 兼任注册选手（可随时把自己排进首发救火上场，坐台下时主导BP与休息室）`
      : `战队主教练·${coachTitle}（不可上场打操作，主导BP、赛训、局间休息室与管理层沟通）`;
  }

  const club = m.userClubTag ? eraWorld.clubs?.[m.userClubTag] : null;
  const rosterStr = club
    ? Object.entries(club.roster || {})
        .map(([r, pk]) => `${r}:${eraWorld.players?.[pk]?.id || '空缺'}(${eraWorld.players?.[pk]?.ovr || 78})`)
        .join(' / ')
    : '自由身';
  const mgrStr = isBossOrGm
    ? `主角亲自掌舵（在任主教练：${os?.coachMode === 'concurrent' ? `${m.userName}兼任` : (os?.hiredCoach?.name || club?.coachName || '主帅')}）`
    : (club?.manager?.name ? `${club.manager.name}（${club.manager.role || '经理'}）` : '管理层');
  const recentChron = (eraWorld.chronicle || []).slice(-2).map((c) => c.title).join('；');
  const recentNews = (eraWorld.transferNews || []).slice(0, 2).join('；');
  const ca = uc.attributes;
  const cCaps = uc.attrCaps || {};
  const coachDimLine = ca
    ? `BP${Math.floor(ca.draft)}/${cCaps.draft || 90}・运营${Math.floor(ca.macro)}/${cCaps.macro || 90}・应变${Math.floor(ca.adapt)}/${cCaps.adapt || 90}・更衣室${Math.floor(ca.morale)}/${cCaps.morale || 90}・识才${Math.floor(ca.scouting)}/${cCaps.scouting || 90}・抗压${Math.floor(ca.composure)}/${cCaps.composure || 90}（突破${uc.breakthroughsUsed || 0}/4）`
    : '';

  const oa = os?.attributes;
  const oCaps = os?.attrCaps || {};
  const ownerDimLine = isBossOrGm && oa
    ? `｜六维(当前/上限)：商业${Math.floor(oa.commerce)}/${oCaps.commerce || 90}・谈判${Math.floor(oa.negotiation)}/${oCaps.negotiation || 90}・球探${Math.floor(oa.scouting)}/${oCaps.scouting || 90}・威望${Math.floor(oa.prestige)}/${oCaps.prestige || 90}・公关${Math.floor(oa.pr)}/${oCaps.pr || 90}・资本${Math.floor(oa.capital)}/${oCaps.capital || 90}（突破${os.breakthroughsUsed || 0}/4）`
    : '';

  const ownerLine = isBossOrGm && os
    ? `- **俱乐部经营与财务盘面**：俱乐部公账 **${os.cash ?? 0} 万 RMB**（老板私账 ${career.personalWealth ?? 0} 万）${os.identityType === 'owner' ? `｜持股 ${os.equityPct ?? 100}%` : `｜资方信任 ${os.boardTrust ?? 75}/100`}｜粉丝舆情 ${os.fanApproval ?? 70}/100｜在任主帅：${os.coachMode === 'concurrent' ? '主角兼任' : `${os.hiredCoach?.name || '主帅'}(信任${os.hiredCoach?.trust ?? 75})`}｜二队青训：${(os.academyRoster || []).length}/5人${(os.sponsors || []).length ? `｜生效赞助合约：${os.sponsors.map((s) => `${s.brand}(余${s.yearsLeft ?? s.seasons ?? 1}年/${s.baseFee}万/年·${s.targetDesc})`).join('、')}` : ''}${(os.activeCrises || []).length ? `｜🚨突发公关危机：${os.activeCrises.map((c) => c.title).join('；')}` : ''}${ownerDimLine}`
    : '';

  return [
    `[V3.0 年代动态世界线 · 唯一权威状态]`,
    `- **玩家身份**：${m.userName}｜**${modeLabel}**｜所属：${m.userClubTag || '自由身'}（${m.userRegion || 'LPL'}）｜个人资产：约 ${career.personalWealth ?? 0} 万｜时间：${m.currentYear}（${m.currentSeason} · ${m.splitName || ''} 第${m.week || 1}周）｜世界线：${m.worldlineMode === 'anchored' ? '历史锚定' : '自由沙盒'}`,
    club ? `- **当前动态首发名单**：${rosterStr}｜管理层与赛训：${mgrStr}` : '',
    ownerLine,
    m.mode === 'coach' && eraWorld.userCoach
      ? `- **教练声望与考核**：声望 ${uc.reputation}｜管理层信任 ${uc.boardTrust}/100${coachDimLine ? `｜六维：${coachDimLine}` : ''}${uc.isInterim ? `｜代理转正进度：${uc.interimWins || 0}/${uc.interimTargetWins || 3} 胜` : ''}｜本季目标：${uc.seasonTarget}`
      : '',
    recentChron ? `- **本档最新编年史**：${recentChron}` : '',
    recentNews ? `- **休赛期转会动态**：${recentNews}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function compareIsoDatePrefix(itemDate, curDate) {
  if (!itemDate || !curDate) return 0;
  const a = String(itemDate).slice(0, 10);
  const b = String(curDate).slice(0, 10);
  const len = Math.min(a.length, b.length);
  return a.slice(0, len).localeCompare(b.slice(0, len));
}

/**
 * V3.0.3 赛季年代包动态静默注入（完整承接原卡 130 条 [赛季] 世界书，并按当前日期防剧透裁剪）
 */
export function buildSeasonLoreAiBlock({
  seasonLore = null,
  seasonId = 'S15',
  dateStr = '',
  eraWorld = null,
  recentText = '',
  startYear = null,
} = {}) {
  const sId = String(eraWorld?.meta?.currentSeason || seasonId || 'S15').toUpperCase();
  const sData = seasonLore?.seasons?.[sId];
  if (!sData) return '';

  const curYear = Number(eraWorld?.meta?.currentYear) || Number(String(dateStr || '').slice(0, 4)) || sData.year || 2025;
  const divStartYear = Number(startYear) || Number(eraWorld?.meta?.startYear) || curYear;
  const isPostDivergence = curYear >= divStartYear;
  const curDate = /^\d{4}-\d{2}-\d{2}/.test(String(dateStr || ''))
    ? String(dateStr).slice(0, 10)
    : `${curYear}-01-15`;
  const curYM = curDate.slice(0, 7);

  // 迭代剥离含赛果/冠亚军/三连冠/八强淘汰/卡内正史的嵌套括号（解决嵌套括号与竖线分段剧透！）
  const spoilerKwRe = /(?:世界冠军|世界赛冠军|全球总决赛|总冠军|三连冠|二连冠|两连冠|四连冠|连冠|夺冠|冠军|亚军|四强|八强|十六强|淘汰|止步|出局|爆冷|逆转|梦碎|卡内正史|MSI|EWC|FST|FMVP|亚运|夺金|摘铜|击败|3-[0-2]|2-[0-3]|1-3|0-3)/i;
  const stripSpoilerParens = (text) => {
    let s = String(text || '');
    for (let pass = 0; pass < 4; pass++) {
      const next = s.replace(/[（(]([^（）()]*)[）)]/g, (full, inner) => (spoilerKwRe.test(inner) ? '' : full));
      if (next === s) break;
      s = next;
    }
    return s.replace(/[（(]\s*[）)]/g, '').replace(/\s{2,}/g, ' ').trim();
  };
  const isRealMatchOutcomeText = (text) => /(?:夺冠|三连冠|二连冠|四连冠|连冠|世界赛冠军|全球总决赛|总决赛|MSI\s*\d*\s*冠军|EWC\s*\d*\s*冠军|FST\s*\d*\s*冠军|冠军|亚军|四强|八强|十六强|淘汰|止步|出局|梦碎|3-2|3-1|3-0|2-3|1-3|0-3|击败.*夺|捧杯|卡内正史|亚运.*(?:夺金|金牌|摘铜))/i.test(String(text || ''));
  const curMonth = Number(curDate.slice(5, 7)) || 1;
  const sanitizeOverviewEco = (rawLine) => {
    const colonIdx = rawLine.search(/[:：]/);
    if (colonIdx < 0) return rawLine;
    const prefix = rawLine.slice(0, colonIdx + 1);
    const body = rawLine.slice(colonIdx + 1).trim();
    const sents = body.split(/(?<=[。；;!！])/).map((x) => x.trim()).filter(Boolean);
    const kept = [];
    for (const sent of sents) {
      // 若含未来月份（如当前 1 月却提到 2月/5月/8月/年底）或含赛事结局剧透词，一律剔除！
      const monthHits = [...sent.matchAll(/(?<!\d)(\d{1,2})\s*月/g)].map((m) => Number(m[1]));
      if (monthHits.some((m) => m >= 1 && m <= 12 && m > curMonth)) continue;
      if (curMonth < 11 && /(?:年底|年末|下半年|收官|封禁|假赛|倒闭|破产|惨败|滑铁卢|夺冠|首冠|连冠|亚军|夺金|摘铜|亚运会|决赛开幕式|官宣改赴|复出加盟|试水单边|鸟巢|一穿四|五冠卫冕)/.test(sent)) continue;
      if (isPostDivergence && isRealMatchOutcomeText(sent)) continue;
      const cleaned = stripSpoilerParens(sent);
      if (cleaned.length >= 6) kept.push(cleaned);
    }
    return kept.length ? `${prefix} ${kept.join('')}` : '';
  };
  const sanitizeFutureYearsInText = (text) => {
    const clean = filterProfileByDivergence(String(text || ''), { startYear: divStartYear, currentYear: curYear });
    return clean.replace(/\r?\n+/g, '；').trim();
  };

  const out = [`[当前赛季年代包 · ${sId}（${curYear}年 · 截至 ${curDate} 自动防剧透）]`];

  // 1. 总览：提取赛区 / 赛制 / 阶段 / 时代生态（时代生态按当前月份与分歧点自动过滤未来月份与战果剧透！）
  if (sData.overview) {
    const keep = [];
    for (const ln of sData.overview.split('\n')) {
      const t = ln.trim();
      if (/^(赛区|赛制|阶段)\s*[:：]/.test(t)) {
        const cleanT = (isPostDivergence || curMonth < 11) ? stripSpoilerParens(t) : t;
        keep.push(cleanT.length > 260 ? `${cleanT.slice(0, 260)}…` : cleanT);
      } else if (/^时代生态\s*[:：]/.test(t)) {
        const eco = sanitizeOverviewEco(t);
        if (eco) keep.push(eco.length > 260 ? `${eco.slice(0, 260)}…` : eco);
      }
    }
    if (keep.length) out.push(keep.join('\n'));
  }

  // 2. 当前日期生效的版本与机制（仅选带日期的版本块，绝不提前剧透下半年或年底版本！）
  if (Array.isArray(sData.patches) && sData.patches.length) {
    const datedPatches = sData.patches.filter((p) => /^\d{4}-\d{2}/.test(String(p.date || '')));
    const pool = datedPatches.length ? datedPatches : sData.patches;
    const eligible = pool.filter((p) => !p.date || compareIsoDatePrefix(p.date, curYM) <= 0);
    const activePatch = eligible.length ? eligible[eligible.length - 1] : pool[0];
    if (activePatch) {
      const patchSummary = activePatch.lines.slice(0, 4).join(' ｜ ');
      out.push(`- **当前生效版本 [${activePatch.patch}]（${activePatch.date || curYM}）**：${patchSummary.slice(0, 320)}`);
    }
  }

  // 3. 当年直播平台生态与活跃主播
  if (sData.streamers) {
    const sLines = sData.streamers.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('-'));
    const platLines = [];
    const hostLines = [];
    let inPlat = false;
    for (const raw of sData.streamers.split('\n')) {
      const t = raw.trim();
      if (t.includes('[平台生态]')) { inPlat = true; continue; }
      if (t.startsWith('[')) { inPlat = false; continue; }
      if (!t.startsWith('-')) continue;
      if (inPlat) {
        const parts = t.replace(/^-\s*/, '').split('｜').slice(0, 2).map((x) => x.trim()).filter(Boolean);
        platLines.push(parts.length >= 2 ? `${parts[0]}(${parts[1]})` : (parts[0] || ''));
      } else if (hostLines.length < 6) {
        hostLines.push(t.replace(/^-\s*/, '').split('｜')[0]);
      }
    }
    if (platLines.length || hostLines.length) {
      out.push(`- **当季平台与二路主播**：平台[${platLines.join('、') || '主流平台'}]；活跃主播[${hostLines.join('、') || sLines.slice(0, 5).join('；')}]（严禁出现未来年份平台或热词）`);
    }
  }

  // 4. 截至当前日期已发酵的社区热梗（未来日期与分歧后现实赛果热梗自动隐藏！）
  if (Array.isArray(sData.memes) && sData.memes.length) {
    const pastMemes = sData.memes.filter((m) => {
      if (!m.date || compareIsoDatePrefix(m.date, curDate) > 0) return false;
      if (isPostDivergence && isRealMatchOutcomeText(m.text)) return false;
      return true;
    });
    if (pastMemes.length) {
      const picked = pastMemes
        .slice(-6)
        .map((m) => {
          const cleanM = sanitizeFutureYearsInText(stripSpoilerParens(m.text.replace(/^(?:positive|negative|neutral)\s*[｜|]\s*/i, '')));
          return cleanM.length >= 3 ? `${m.date.slice(5)} ${cleanM}` : '';
        })
        .filter(Boolean);
      if (picked.length) {
        out.push(`- **截至 ${curDate} 已发酵社区热梗**：${picked.join('；').slice(0, 340)}`);
      }
    }
  }

  // 5. 其他赛区当季格局（简版；分歧年及 11 月前同时剥离括号剧透与竖线 `｜` 分段战绩，彻底杜绝 S16 首日泄露冠亚军与出局！）
  if (sData.otherRegions) {
    const rawLines = sData.otherRegions
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/^(赛季|主赛区)\s*[:：]/.test(l) && !/^\[.+\]$/.test(l))
      .slice(0, 6);
    const cleanedLines = rawLines.map((ln) => {
      if (!(isPostDivergence || curMonth < 11)) return ln;
      const segs = ln.split(/[｜|]/).map((x) => x.trim()).filter(Boolean);
      if (!segs.length) return '';
      const kept = [stripSpoilerParens(segs[0])];
      for (let i = 1; i < segs.length; i++) {
        const seg = segs[i];
        if (spoilerKwRe.test(seg) || isRealMatchOutcomeText(seg)) continue;
        const cSeg = stripSpoilerParens(seg);
        if (cSeg) kept.push(cSeg);
      }
      return kept.filter(Boolean).join('｜');
    }).filter((x) => x && x.length >= 4);
    const regLines = cleanedLines.slice(0, 4).join('；');
    if (regLines) out.push(`- **其他赛区当季格局**：${regLines.slice(0, 260)}`);
  }

  // 6. 截至当前日期已发生的当季事件（仅保留 <= curDate；分歧年份起屏蔽现实赛果并裁剪句内未来年份反转）
  if (Array.isArray(sData.events) && sData.events.length) {
    const pastEvents = sData.events.filter((ev) => {
      if (ev.section === '赛程' || !ev.date || compareIsoDatePrefix(ev.date, curDate) > 0) return false;
      if (isPostDivergence && isRealMatchOutcomeText(ev.text)) return false;
      return true;
    });
    if (pastEvents.length) {
      const cleaned = pastEvents
        .slice(-4)
        .map((e) => `${e.date} ${sanitizeFutureYearsInText(stripSpoilerParens(e.text))}`)
        .filter((s) => s.length > 12);
      if (cleaned.length) {
        out.push(`- **本季已发生大事（未来与现实赛果已自动屏蔽，按本档实际推进）**：${cleaned.join('；').slice(0, 320)}`);
      }
    }
  }

  // 7. 当正文涉及解说/主持/排班时，按需注入当季官方解说与排班
  if (/解说|主持|排班|采访|评论席/.test(String(recentText || ''))) {
    if (sData.casters) {
      const cLines = sData.casters.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('-')).slice(0, 8);
      if (cLines.length) out.push(`- **当季官方解说与主持阵容**：${cLines.map((l) => l.replace(/^-\s*/, '').split('｜')[0]).join('、')}`);
    }
    if (sData.casterSchedule) {
      const hitLine = sData.casterSchedule.split('\n').find((l) => dateStr && l.includes(String(dateStr).slice(5, 10)));
      if (hitLine) out.push(`- **当日解说排班参考**：${hitLine.trim()}`);
    }
  }

  return out.join('\n');
}
