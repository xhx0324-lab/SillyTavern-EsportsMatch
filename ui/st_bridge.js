/**
 * SillyTavern & 《英雄联盟电竞之路 V2.5》MVU 双向桥接器
 * 兼顾酒馆内运行（读取/同步 stat_data + 一键发送）与独立浏览器预览（安全降级）
 */

import { CN_TO_ROLE } from '../engine/match_rules.js';

export function isSillyTavernEnv() {
  return Boolean(window.SillyTavern?.getContext || window.parent?.SillyTavern?.getContext);
}

function getMvuApi() {
  return window.Mvu || window.parent?.Mvu || null;
}

/**
 * 从《电竞之路V1.5》MVU 变量中解析活卡实时首发与蝴蝶效应转会（遵循原卡「以世界.选手状态为准」铁律）
 */
export function parseLiveRosterOverrides(sd) {
  const ownLineup = {};
  const transfersByTeam = {};
  if (!sd || typeof sd !== 'object') return { ownLineup, transfersByTeam };

  const cleanName = (val) =>
    String(val || '')
      .replace(/（[^）]*）/g, '')
      .replace(/\([^)]*\)/g, '')
      .split(/[｜|/,，]/)[0]
      .trim();

  // 1. 解析 sd.所属战队.首发（如 { 上单: "Letme", 中单: "Xiaohu" }）
  const rawOwn = sd.所属战队?.首发;
  if (rawOwn && typeof rawOwn === 'object') {
    for (const [k, v] of Object.entries(rawOwn)) {
      const roleKey = CN_TO_ROLE[String(k).trim()] || (['TOP', 'JUG', 'MID', 'ADC', 'SUP'].includes(String(k).toUpperCase()) ? String(k).toUpperCase() : null);
      const ign = cleanName(v);
      if (roleKey && ign && !['待定', '无', '空缺'].includes(ign)) {
        ownLineup[roleKey] = ign;
      }
    }
  }

  // 2. 解析 sd.世界.选手状态（如 { "Uzi": "EDG/ADC/首发/转会加盟", "Faker": "RNG/中单/首发" }）
  const rawStates = sd.世界?.选手状态;
  if (rawStates && typeof rawStates === 'object') {
    for (const [playerKey, descRaw] of Object.entries(rawStates)) {
      const ign = cleanName(playerKey);
      const desc = String(descRaw || '');
      if (!ign || !desc) continue;
      // 跳过明确标明退役/替补/离队/伤病/自由人的状态，不顶替首发
      if (/(退役|替补|离队|休赛|伤病|自由人|解约|青训)/.test(desc) && !/首发/.test(desc)) continue;

      const roleMatch = desc.match(/(上单|打野|中单|射手|下路|辅助|TOP|JUG|JG|MID|ADC|BOT|SUP)/i);
      if (!roleMatch) continue;
      const rawR = roleMatch[1].toUpperCase();
      const roleKey =
        CN_TO_ROLE[roleMatch[1]] ||
        (rawR === 'JG' ? 'JUG' : rawR === 'BOT' ? 'ADC' : ['TOP', 'JUG', 'MID', 'ADC', 'SUP'].includes(rawR) ? rawR : null);
      if (!roleKey) continue;

      // 提取战队代号（位于最前或“加盟/转会至/效力”后，如 "EDG/ADC/首发" 或 "转会至 BLG"）
      const teamMatch =
        desc.match(/^\s*([A-Za-z0-9]{2,6})\s*[/｜|·\s]/) ||
        desc.match(/(?:加盟|转会至?|效力于?)\s*([A-Za-z0-9]{2,6})/);
      if (!teamMatch) continue;
      const teamTag = teamMatch[1].toUpperCase();
      if (!transfersByTeam[teamTag]) transfersByTeam[teamTag] = {};
      transfersByTeam[teamTag][roleKey] = ign;
    }
  }

  return { ownLineup, transfersByTeam };
}

const MASTERY_LABEL_TO_NUM = {
  陌生: 57,
  入门: 70,
  熟练: 80,
  精通: 87,
  招牌: 92,
  绝活: 97,
};

function extractMasteryScore(rawVal) {
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    return Math.max(50, Math.min(100, Math.round(rawVal)));
  }
  if (rawVal && typeof rawVal === 'object') {
    const nested = rawVal.熟练度 ?? rawVal.prof ?? rawVal.proficiency ?? rawVal.score ?? rawVal.value ?? rawVal.等级;
    return extractMasteryScore(nested);
  }
  if (typeof rawVal === 'string') {
    const m = rawVal.match(/(\d+(?:\.\d+)?)/);
    if (m) return Math.max(50, Math.min(100, Math.round(Number(m[1]))));
    for (const [label, score] of Object.entries(MASTERY_LABEL_TO_NUM)) {
      if (rawVal.includes(label)) return score;
    }
  }
  return NaN;
}

function parseHeroLineEntry(entry, out) {
  const s = String(entry || '').trim();
  if (!s) return;
  // 支持 "沙皇 100"、"狐狸: 95（绝活）"、"发条(92)"、"EZ=98"、"盲僧 绝活"
  const m = s.match(/^([^\d:：=\-—–（(\[【]+?)\s*(?:[:：=\-—–]\s*)?(?:[（(\[【]\s*)?(\d+(?:\.\d+)?|绝活|招牌|精通|熟练|会玩|生疏)(?:\s*[）)\]】])?.*$/);
  if (!m) return;
  const hero = m[1].trim();
  const score = extractMasteryScore(m[2]);
  if (hero && Number.isFinite(score)) {
    out[hero] = Number.isFinite(out[hero]) ? Math.max(out[hero], score) : score;
  }
}

/**
 * 解析主角英雄池深度（支持对象 {"沙皇": 100, "阿兹尔": "95（绝活）"}、数组 ["沙皇 100"] 或文本 "沙皇 100、狐狸 100"）
 */
export function parseHeroProficiencyMap(champPool) {
  const out = {};
  if (!champPool) return out;
  if (typeof champPool === 'string') {
    for (const part of champPool.split(/[、,，;；\n|｜]+/)) {
      parseHeroLineEntry(part, out);
    }
    return out;
  }
  if (Array.isArray(champPool)) {
    for (const item of champPool) {
      if (typeof item === 'string') {
        parseHeroLineEntry(item, out);
      } else if (Array.isArray(item) && item.length >= 2) {
        const key = String(item[0] || '').trim();
        const score = extractMasteryScore(item[1]);
        if (key && Number.isFinite(score)) out[key] = Number.isFinite(out[key]) ? Math.max(out[key], score) : score;
      } else if (item && typeof item === 'object') {
        const key = String(item.name || item.hero || item.champ || item.id || '').trim();
        const score = extractMasteryScore(item.prof ?? item.proficiency ?? item.熟练度 ?? item.score ?? item.value);
        if (key && Number.isFinite(score)) out[key] = Number.isFinite(out[key]) ? Math.max(out[key], score) : score;
      }
    }
    return out;
  }
  if (typeof champPool !== 'object') return out;
  for (const [heroName, rawVal] of Object.entries(champPool)) {
    const key = String(heroName || '').trim();
    if (!key) continue;
    const score = extractMasteryScore(rawVal);
    if (Number.isFinite(score)) {
      out[key] = Number.isFinite(out[key]) ? Math.max(out[key], score) : score;
    }
  }
  return out;
}

/**
 * 尝试从《英雄联盟电竞之路V2.0》最新楼层的 MVU 变量中读取主角与当前赛季信息
 */
export function readProtagonistContext() {
  try {
    const M = getMvuApi();
    const mvuData = M?.getMvuData?.({ type: 'message', message_id: 'latest' });
    const sd = mvuData?.stat_data;
    if (sd && sd.主角 && sd.世界) {
      const rawRole = String(sd.主角.擅长位置 || '中单').split('/')[0].trim();
      const role = CN_TO_ROLE[rawRole] || 'MID';
      const champPool = sd.主角.英雄池深度 || {};
      const signatureProfMap = parseHeroProficiencyMap(champPool);
      const parsedKeys = Object.keys(signatureProfMap);
      const signatures = parsedKeys.length
        ? parsedKeys
        : (champPool && typeof champPool === 'object' && !Array.isArray(champPool) ? Object.keys(champPool) : []);
      const mechanicsBonus =
        sd.选手评估?.机制加成 && typeof sd.选手评估.机制加成 === 'object'
          ? { ...sd.选手评估.机制加成 }
          : {};
      const cond = sd.主角.竞技状态 || {};
      const avgCond = Math.round(((Number(cond.体能) || 90) + (Number(cond.心态) || 90) + (Number(cond.手感) || 85)) / 3);
      const { ownLineup, transfersByTeam } = parseLiveRosterOverrides(sd);
      const parseTagList = (raw) =>
        Array.isArray(raw)
          ? raw.map((x) => String(x || '').trim()).filter((x) => x && x !== '暂无')
          : String(raw || '')
              .split(/[、,，/｜|;\n]+/)
              .map((x) => x.trim())
              .filter((x) => x && x !== '暂无');
      return {
        fromLiveCard: true,
        seasonId: String(sd.世界.赛季ID || 'S15').toUpperCase(),
        region: String(sd.世界.赛区重心 || 'LPL').toUpperCase(),
        location: String(sd.世界.地点 || '上海'),
        nationality: String(sd.主角.国籍 || '中国本土'),
        date: String(sd.世界.日期 || '2025-03-15'),
        ign: String(sd.主角.游戏ID || sd.主角.姓名 || 'NewPlayer'),
        age: Number(sd.主角.年龄) || 19,
        advantages: parseTagList(sd.主角.优势能力),
        weaknesses: parseTagList(sd.主角.弱点风险),
        role,
        teamTag: String(sd.所属战队?.战队名称 || sd.主角.合同?.战队 || 'BLG'),
        ability: sd.选手评估?.赛场能力 || {},
        signatures,
        signatureProfMap,
        mechanicsBonus,
        condition: avgCond,
        opponentTag: String(sd.比赛?.当前?.对手 || ''),
        currentMatchEvent: String(sd.比赛?.当前?.赛事 || ''),
        currentMatchRound: String(sd.比赛?.当前?.轮次 || ''),
        currentMatchBo: sd.比赛?.当前?.BO ?? null,
        currentMatchScore: String(sd.比赛?.当前?.局分 || ''),
        ntlMode: String(sd.主角?.NTL倾向 || sd.世界?.私生活倾向 || '自然暗流'),
        genderBendMode: String(sd.世界?.性转模式 || sd.主角?.性转模式 || '关闭'),
        ownLineup,
        transfersByTeam,
      };
    }
  } catch (_) {
    // 忽略跨域或未初始化异常，走默认演示档案
  }

  return {
    fromLiveCard: false,
    seasonId: 'S15',
    region: 'LPL',
    location: '上海',
    nationality: '中国本土',
    date: '2025-03-15',
    ign: 'Starlight',
    age: 19,
    advantages: ['对线换血判断', '走A与拉扯'],
    weaknesses: [],
    role: 'MID',
    teamTag: 'BLG',
    ability: {
      进攻: 88, 防守: 80, 发育: 86, 团战: 87, 支援: 84,
      操作: 90, 反应: 89, 意识: 85, 沟通: 80, 适应: 84,
    },
    signatures: ['阿狸', '阿兹尔', '塞拉斯', '奥莉安娜'],
    signatureProfMap: { 阿狸: 92, 阿兹尔: 95, 塞拉斯: 88, 奥莉安娜: 90 },
    mechanicsBonus: {},
    condition: 92,
    opponentTag: 'TES',
    currentMatchEvent: '',
    currentMatchRound: '',
    currentMatchBo: null,
    currentMatchScore: '',
    ntlMode: '自然暗流',
    genderBendMode: '关闭',
    ownLineup: {},
    transfersByTeam: {},
  };
}

/**
 * 复制文本到剪贴板（含 textarea 降级）
 */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return { ok: true, method: 'clipboard' };
    }
  } catch (_) {}

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return { ok, method: 'execCommand' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * 方式 A：一键将战报发送到 SillyTavern 对话，并同步更新 MVU 状态变量
 */
export async function sendDirectiveToSillyTavern(directiveText, mvuPatch) {
  if (!isSillyTavernEnv()) {
    return {
      ok: false,
      previewOnly: true,
      message: '当前处于独立浏览器预览模式，请点击【一键复制战报】后粘贴到酒馆。装入 SillyTavern 扩展后将自动解锁一键发送！',
    };
  }

  // 1. 尝试同步 MVU 变量增量
  let mvuSynced = false;
  try {
    const M = getMvuApi();
    if (M?.getMvuData && M?.replaceMvuData && mvuPatch) {
      const full = M.getMvuData({ type: 'message', message_id: 'latest' });
      if (full?.stat_data?.主角?.竞技状态) {
        const cs = full.stat_data.主角.竞技状态;
        const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
        cs.体能 = clamp((Number(cs.体能) || 80) + (mvuPatch.deltas.体能 || 0));
        cs.心态 = clamp((Number(cs.心态) || 80) + (mvuPatch.deltas.心态 || 0));
        cs.手感 = clamp((Number(cs.手感) || 80) + (mvuPatch.deltas.手感 || 0));
        if (full.stat_data.比赛?.当前) {
          full.stat_data.比赛.当前.赛事 = mvuPatch.matchSnapshot.赛事;
          full.stat_data.比赛.当前.轮次 = mvuPatch.matchSnapshot.轮次;
          full.stat_data.比赛.当前.对手 = mvuPatch.matchSnapshot.对手;
          full.stat_data.比赛.当前.局内 = {
            结果: mvuPatch.matchSnapshot.结果,
            主角数据: mvuPatch.matchSnapshot.主角数据,
            MVP: mvuPatch.matchSnapshot.MVP,
          };
        }
        await M.replaceMvuData(full, { type: 'message', message_id: 'latest' });
        mvuSynced = true;
      }
    }
  } catch (err) {
    console.warn('[EsportsMatch] MVU 同步跳过:', err);
  }

  // 2. 通过酒馆输入框或 triggerSlash 发送战报并触发 AI 回复
  try {
    const triggerSlash = window.triggerSlash || window.parent?.triggerSlash;
    if (typeof triggerSlash === 'function') {
      await triggerSlash(`/send ${directiveText} | /trigger`);
      return { ok: true, mvuSynced, message: mvuSynced ? '战报已发送给 AI，且已同步体能/心态/赛果到 MVU 变量！' : '战报已发送给 AI！' };
    }
    const ta = document.querySelector('#send_textarea');
    const btn = document.querySelector('#send_but');
    if (ta && btn) {
      ta.value = directiveText;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      btn.click();
      return { ok: true, mvuSynced, message: mvuSynced ? '战报已发送给 AI，且已同步 MVU 变量！' : '战报已发送给 AI！' };
    }
  } catch (err) {
    return { ok: false, message: `发送失败：${err.message}，请改用【一键复制战报】手动粘贴。` };
  }

  return { ok: false, message: '未找到酒馆发送接口，请点击【一键复制战报】手动粘贴。' };
}

/**
 * 读取/保存当前聊天存档专属的活数据库蝴蝶效应补丁（绑定 chat_metadata，换存档不串台）
 */
const OVERLAY_LS_KEY = 'esports_match_live_db_overlay_v2';
const CUSTOM_PEOPLE_LS_KEY = 'esports_match_custom_people_global_v1';

function getStCtx() {
  return window.SillyTavern?.getContext?.() || window.parent?.SillyTavern?.getContext?.() || null;
}

function readGlobalCustomPeople() {
  try {
    const raw = localStorage.getItem(CUSTOM_PEOPLE_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (_) {}
  return {};
}

function writeGlobalCustomPeople(map) {
  try {
    localStorage.setItem(CUSTOM_PEOPLE_LS_KEY, JSON.stringify(map && typeof map === 'object' ? map : {}));
  } catch (_) {}
}

export function loadArchiveOverlay(defaultStartYear = 2025) {
  const globalCustom = readGlobalCustomPeople();
  const fallback = {
    startYear: Number(defaultStartYear) || 2025,
    playerChanges: {},
    customPeople: { ...globalCustom },
    archiveEvents: [],
  };
  try {
    const stCtx = getStCtx();
    if (stCtx?.chatMetadata) {
      if (!stCtx.chatMetadata.esports_live_db) {
        stCtx.chatMetadata.esports_live_db = { ...fallback };
      }
      const ov = stCtx.chatMetadata.esports_live_db;
      ov.customPeople = { ...globalCustom, ...(ov.customPeople || {}) };
      return ov;
    }
    const raw = localStorage.getItem(OVERLAY_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...fallback, ...parsed, customPeople: { ...globalCustom, ...(parsed.customPeople || {}) } };
    }
  } catch (_) {}
  return fallback;
}

export function saveArchiveOverlay(overlay) {
  try {
    // 始终将自定义人物双写持久化到 localStorage 全局键，避免更新扩展或刷新页面时因酒馆异步未落盘导致丢失
    writeGlobalCustomPeople(overlay?.customPeople || {});
    try { localStorage.setItem(OVERLAY_LS_KEY, JSON.stringify(overlay || {})); } catch (_) {}
    const stCtx = getStCtx();
    if (stCtx?.chatMetadata) {
      stCtx.chatMetadata.esports_live_db = overlay;
      if (typeof stCtx.saveMetadata === 'function') stCtx.saveMetadata();
    }
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * 读取酒馆当前聊天的最近 N 条消息与输入框草稿，用于发消息前精准匹配提到的人物/俱乐部
 */
export function getRecentChatText(limit = 2) {
  try {
    const stCtx = getStCtx();
    const parts = [];
    if (Array.isArray(stCtx?.chat) && stCtx.chat.length) {
      const tail = stCtx.chat.slice(-limit);
      for (const m of tail) {
        if (m?.mes) parts.push(String(m.mes));
      }
    }
    const ta = document.querySelector('#send_textarea');
    if (ta?.value) parts.push(String(ta.value));
    return parts.join('\n');
  } catch (_) {
    return '';
  }
}

/**
 * 通过 SillyTavern 官方 setExtensionPrompt 接口，把本轮按需检索的活档案静默注入给正文 AI
 */
export function applyLiveDbExtensionPrompt(text) {
  try {
    const stCtx = getStCtx();
    if (typeof stCtx?.setExtensionPrompt === 'function') {
      // position=1 (in-chat / after scenario), depth=2, scan=false
      stCtx.setExtensionPrompt('esports_live_db', text || '', 1, 2, false);
      return true;
    }
  } catch (err) {
    console.warn('[EsportsMatch] setExtensionPrompt 跳过:', err);
  }
  return false;
}

/**
 * 订阅 SillyTavern 生成前事件：每轮用户发消息给 AI 前，自动刷新一次活数据库静默注入
 */
export function subscribeStLiveDbHook(onRefresh) {
  try {
    const stCtx = getStCtx();
    const evSrc = stCtx?.eventSource;
    const evTypes = stCtx?.event_types;
    if (evSrc && evTypes && typeof evSrc.on === 'function') {
      if (evTypes.GENERATION_STARTED) evSrc.on(evTypes.GENERATION_STARTED, onRefresh);
      if (evTypes.CHAT_CHANGED) evSrc.on(evTypes.CHAT_CHANGED, onRefresh);
      return true;
    }
  } catch (_) {}
  return false;
}

/**
 * 从最近正文自动识别主角方/敌方处于蓝色方还是红色方（未提及则返回 null）
 */
export function detectSideFromChatText(recentText = '', userTeamTag = '', enemyTeamTag = '') {
  const txt = String(recentText || '');
  if (!txt) return null;
  const escRe = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const uTag = escRe(userTeamTag);
  const eTag = escRe(enemyTeamTag);

  const sep = '[^\\n。！？，,；;]';
  if (uTag) {
    if (new RegExp(`(?:蓝方|蓝色方)${sep}{0,8}${uTag}|${uTag}${sep}{0,8}(?:在蓝方|位于蓝方|位于蓝色方|选蓝|选择蓝方|选择蓝色方|蓝色方)`, 'i').test(txt)) {
      return 'BLUE';
    }
    if (new RegExp(`(?:红方|红色方)${sep}{0,8}${uTag}|${uTag}${sep}{0,8}(?:在红方|位于红方|位于红色方|选红|选择红方|选择红色方|红色方)`, 'i').test(txt)) {
      return 'RED';
    }
  }
  if (eTag) {
    if (new RegExp(`(?:蓝方|蓝色方)${sep}{0,8}${eTag}|${eTag}${sep}{0,8}(?:在蓝方|位于蓝方|位于蓝色方|选蓝|选择蓝方|选择蓝色方)`, 'i').test(txt)) {
      return 'RED';
    }
    if (new RegExp(`(?:红方|红色方)${sep}{0,8}${eTag}|${eTag}${sep}{0,8}(?:在红方|位于红方|位于红色方|选红|选择红方|选择红色方)`, 'i').test(txt)) {
      return 'BLUE';
    }
  }
  if (/主角方[^\\n。！？]{0,6}(?:蓝方|蓝色方)|我方[^\\n。！？]{0,6}(?:蓝方|蓝色方|选蓝)/.test(txt)) return 'BLUE';
  if (/主角方[^\\n。！？]{0,6}(?:红方|红色方)|我方[^\\n。！？]{0,6}(?:红方|红色方|选红)/.test(txt)) return 'RED';
  return null;
}

/**
 * 全自动识别当前对局属于「内部训练赛（Scrim）」还是「正式公开赛（Official）」
 * - 优先读角色卡 MVU 变量 /比赛/当前/赛事 与 轮次
 * - 其次扫描最近 2–3 条正文，若同时出现则以靠后（最新）出现的语境为准
 */
export function detectMatchTypeFromChatText(recentText = '', currentMatchObj = null) {
  const mvuStr = `${currentMatchObj?.赛事 || currentMatchObj?.event || ''} ${currentMatchObj?.轮次 || currentMatchObj?.round || ''}`.trim();
  const scrimRe = /(?:训练赛|队内对抗|队内赛|试训赛|试训对抗|内部对抗|内部赛|约战训练|热身训练|\bscrims?\b)/gi;
  const officialRe = /(?:常规赛|季后赛|冒泡赛|资格赛|升降级赛|德玛西亚杯|德杯|先锋赛|全球总决赛|世界赛|季中冠军赛|\bMSI\b|全明星|洲际赛|登台调试|官方解说|解说席|现场观众|场馆舞台)/gi;

  if (mvuStr) {
    if (scrimRe.test(mvuStr)) return 'scrim';
    if (officialRe.test(mvuStr)) return 'official';
  }

  const txt = String(recentText || '');
  if (!txt) return 'official';

  let lastScrimIdx = -1;
  let lastOfficialIdx = -1;
  scrimRe.lastIndex = 0;
  officialRe.lastIndex = 0;
  let m;
  while ((m = scrimRe.exec(txt)) !== null) lastScrimIdx = m.index;
  while ((m = officialRe.exec(txt)) !== null) lastOfficialIdx = m.index;

  if (lastScrimIdx >= 0 && lastScrimIdx > lastOfficialIdx) return 'scrim';
  return 'official';
}

/**
 * 静默调用 SillyTavern 当前主 API（供「新增人物」懒人一键补全功能使用）
 */
export async function generateWithMainApi(prompt) {
  try {
    const stCtx = getStCtx();
    if (typeof stCtx?.generateQuietPrompt === 'function') {
      const res = await stCtx.generateQuietPrompt({ quietPrompt: prompt, quietName: '联盟资料库补全' });
      if (res && String(res).trim()) return { ok: true, text: String(res).trim() };
    }
    if (typeof window?.generateQuietPrompt === 'function') {
      const res = await window.generateQuietPrompt(prompt, false, false);
      if (res && String(res).trim()) return { ok: true, text: String(res).trim() };
    }
    if (typeof stCtx?.generateRaw === 'function') {
      const res = await stCtx.generateRaw({ prompt });
      if (res && String(res).trim()) return { ok: true, text: String(res).trim() };
    }
    return { ok: false, error: '当前环境未检测到酒馆主 API（generateQuietPrompt），请确保在 SillyTavern 内且已连接主模型。' };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}
