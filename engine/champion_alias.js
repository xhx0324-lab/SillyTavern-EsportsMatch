/**
 * 英雄名称 / 俗称 / 英文 ID / 异体写法 统一识别与熟练度解析器
 * 解决主角英雄池（如“沙皇 100”“狐狸 100”“发条（绝活）”“azir”）与 NPC 绝活（含数组元组/俗称）匹配失败掉回兜底值的问题。
 */

const indexCache = new WeakMap();

/**
 * 归一化单个英雄 token：去首尾空格、转小写、去掉中点/撇号/连字符/空格等连接符
 */
export function normalizeChampToken(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s·•.'’\-_—–]+/g, '');
}

/**
 * 从带有括号/标注的英雄池键名中提取候选词
 * 例："沙皇（绝活）" -> ["沙皇（绝活）", "沙皇", "绝活"]
 *     "中单(阿兹尔)" -> ["中单(阿兹尔)", "中单", "阿兹尔"]
 *     "发条 - 招牌"  -> ["发条 - 招牌", "发条", "招牌"]
 */
function extractCandidateTokens(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return [];
  const out = [str];

  // 去掉括号内容后的主体，例如 "沙皇（绝活）" -> "沙皇"
  const withoutParens = str
    .replace(/[（(\[【][^）)\]】]*[）)\]】]/g, ' ')
    .replace(/(?:绝活|招牌|主力|本命|熟练度|中单|上单|打野|辅助|下路|ADC|TOP|JUG|MID|SUP|[\d.%％]+)\s*$/gi, '')
    .trim();
  if (withoutParens && withoutParens !== str) out.push(withoutParens);

  // 括号内的文本作为备选，例如 "招牌（沙皇）" -> "沙皇"
  const parenRegex = /[（(\[【]([^）)\]】]+)[）)\]】]/g;
  let m;
  while ((m = parenRegex.exec(str)) !== null) {
    const inner = m[1].trim();
    if (inner) out.push(inner);
  }

  // 用斜杠 / 竖线 / 短横线 / 冒号分隔的片段，例如 "沙皇/阿兹尔" 或 "发条:绝活"
  const parts = str.split(/[/｜|：:\-—–]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    for (const part of parts) out.push(part);
  }

  return out;
}

/**
 * 构建英雄别名索引（支持 WeakMap 缓存，直接传入 champions 数组也是 O(1)）
 */
export function buildChampionAliasIndex(champions) {
  if (!champions) return { byToken: new Map(), byId: new Map() };
  if (champions.byToken instanceof Map && champions.byId instanceof Map) return champions;
  if (!Array.isArray(champions)) return { byToken: new Map(), byId: new Map() };

  const cached = indexCache.get(champions);
  if (cached) return cached;

  const byToken = new Map();
  const byId = new Map();

  // 第一遍：先登记全部官方 ID 与官方中文名，确保官方名拥有最高优先级
  for (const c of champions) {
    if (!c || !c.id) continue;
    byId.set(c.id, c);
    const idKey = normalizeChampToken(c.id);
    const nameKey = normalizeChampToken(c.name);
    if (idKey) byToken.set(idKey, c);
    if (nameKey) byToken.set(nameKey, c);
  }

  // 第二遍：登记全部俗称 / 别名 / 常见错别字（不覆盖官方名与官方 ID）
  for (const c of champions) {
    if (!c || !c.id) continue;
    for (const alias of (c.aliases || [])) {
      const key = normalizeChampToken(alias);
      if (key && !byToken.has(key)) {
        byToken.set(key, c);
      }
    }
  }

  const index = { byToken, byId };
  indexCache.set(champions, index);
  return index;
}

/**
 * 将任意写法（官方名 / 俗称 / 大小写英文 ID / 带括号标注）解析为规范英雄对象
 */
export function resolveChampion(rawNameOrObj, indexOrChampions) {
  if (!rawNameOrObj) return null;
  const index = buildChampionAliasIndex(indexOrChampions);

  if (typeof rawNameOrObj === 'object' && rawNameOrObj.id) {
    return index.byId.get(rawNameOrObj.id) || rawNameOrObj;
  }

  for (const candidate of extractCandidateTokens(rawNameOrObj)) {
    const key = normalizeChampToken(candidate);
    if (!key) continue;
    const hit = index.byToken.get(key);
    if (hit) return hit;
  }
  return null;
}

/**
 * 将任意英雄写法解析为规范英文 ID（如 "沙皇" -> "Azir"，"狐狸" -> "Ahri"）
 */
export function resolveChampionId(rawNameOrObj, indexOrChampions) {
  const champ = resolveChampion(rawNameOrObj, indexOrChampions);
  return champ?.id || null;
}

/**
 * 归一化单条绝活记录（兼容对象 {id, name, prof}、数据库元组 ["千珏", 98] 及纯字符串 "沙皇"）
 */
export function normalizeSignatureEntry(sg, indexOrChampions = null) {
  if (!sg) return null;
  let rawId = '';
  let rawName = '';
  let prof = 90;
  let fromS = 1;
  let toS = 16;

  if (Array.isArray(sg)) {
    rawName = String(sg[0] ?? '').trim();
    prof = Number.isFinite(Number(sg[1])) ? Number(sg[1]) : 90;
  } else if (typeof sg === 'string') {
    rawName = sg.trim();
  } else if (typeof sg === 'object') {
    rawId = String(sg.id ?? '').trim();
    rawName = String(sg.name ?? '').trim();
    prof = Number.isFinite(Number(sg.prof)) ? Number(sg.prof) : 90;
    if (Number.isFinite(Number(sg.fromS))) fromS = Number(sg.fromS);
    if (Number.isFinite(Number(sg.toS))) toS = Number(sg.toS);
  }

  if (!rawId && !rawName) return null;

  const resolved = indexOrChampions
    ? (resolveChampion(rawId, indexOrChampions) || resolveChampion(rawName, indexOrChampions))
    : null;

  return {
    id: resolved?.id || rawId || rawName,
    name: resolved?.name || rawName || rawId,
    prof: Math.max(50, Math.min(100, Math.round(prof))),
    fromS,
    toS,
  };
}

/**
 * 查询主角在某一英雄上的实际熟练度
 * - 命中官方名、俗称/别名、大小写英文 ID、带括号标注时返回真实熟练度（多个别名同时存在时取最高值）
 * - 未命中且英雄池非空时返回 fallbackWithPool（默认 72），英雄池为空时返回 fallbackEmptyPool（默认 80）
 */
export function resolveProtagonistProficiency(
  champObjOrId,
  signatureProfMap,
  indexOrChampions,
  { fallbackWithPool = 72, fallbackEmptyPool = 80 } = {}
) {
  const pMap = signatureProfMap && typeof signatureProfMap === 'object' ? signatureProfMap : {};
  const entries = Object.entries(pMap);
  const hasPool = entries.length > 0;
  if (!hasPool) return fallbackEmptyPool;

  const index = buildChampionAliasIndex(indexOrChampions);
  const target = resolveChampion(champObjOrId, index);
  const targetId = target?.id || (typeof champObjOrId === 'string' ? champObjOrId : champObjOrId?.id) || '';
  const targetName = target?.name || (typeof champObjOrId === 'object' ? champObjOrId?.name : '') || '';
  const targetTokenSet = new Set(
    [targetId, targetName, ...(target?.aliases || [])].map(normalizeChampToken).filter(Boolean)
  );

  let best = NaN;
  for (const [rawKey, rawVal] of entries) {
    const num = Number(rawVal);
    if (!Number.isFinite(num)) continue;

    // 1. 直接字面命中
    if (rawKey === targetName || rawKey === targetId) {
      best = Number.isFinite(best) ? Math.max(best, num) : num;
      continue;
    }

    // 2. 经由别名索引归一化解析命中（如 "沙皇" / "狐狸（绝活）" / "azir" -> targetId）
    const resolvedKey = resolveChampion(rawKey, index);
    if (resolvedKey && targetId && resolvedKey.id === targetId) {
      best = Number.isFinite(best) ? Math.max(best, num) : num;
      continue;
    }

    // 3. 兜底 token 比对（即使调用方未传完整 index）
    const keyCandidates = extractCandidateTokens(rawKey).map(normalizeChampToken).filter(Boolean);
    if (keyCandidates.some((tk) => targetTokenSet.has(tk))) {
      best = Number.isFinite(best) ? Math.max(best, num) : num;
    }
  }

  return Number.isFinite(best) ? best : fallbackWithPool;
}

/**
 * 查询 NPC 选手在某一英雄上的绝活熟练度（兼容对象/数组元组/俗称别名）
 */
export function resolveNpcProficiency(champObjOrId, signatures, indexOrChampions, fallback = 84) {
  if (!Array.isArray(signatures) || !signatures.length) return fallback;
  const index = buildChampionAliasIndex(indexOrChampions);
  const target = resolveChampion(champObjOrId, index);
  const targetId = target?.id || (typeof champObjOrId === 'string' ? champObjOrId : champObjOrId?.id) || '';
  const targetName = target?.name || (typeof champObjOrId === 'object' ? champObjOrId?.name : '') || '';

  let best = NaN;
  for (const rawSg of signatures) {
    const sg = normalizeSignatureEntry(rawSg, index);
    if (!sg || !Number.isFinite(sg.prof)) continue;
    const matched =
      (targetId && sg.id === targetId) ||
      (targetName && sg.name === targetName) ||
      (targetId && resolveChampionId(sg.name, index) === targetId);
    if (matched) {
      best = Number.isFinite(best) ? Math.max(best, sg.prof) : sg.prof;
    }
  }
  return Number.isFinite(best) ? best : fallback;
}

/**
 * 判断某英雄是否属于给定的绝活列表（支持俗称、大小写英文 ID、带括号标注、元组与对象）
 */
export function isChampionInSignatureList(champObjOrId, signatureList, indexOrChampions) {
  if (!Array.isArray(signatureList) || !signatureList.length) return false;
  const index = buildChampionAliasIndex(indexOrChampions);
  const target = resolveChampion(champObjOrId, index);
  const targetId = target?.id || (typeof champObjOrId === 'string' ? champObjOrId : champObjOrId?.id) || '';
  if (!targetId) return false;

  for (const item of signatureList) {
    const raw = Array.isArray(item)
      ? item[0]
      : (typeof item === 'object' && item ? (item.id || item.name) : item);
    if (!raw) continue;
    const cid = resolveChampionId(raw, index);
    if (cid === targetId) return true;
  }
  return false;
}
