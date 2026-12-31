/**
 * 1:1 还原英雄联盟局内装备商店全时代数据与递归合成树 (V2.4.2)
 * - 接入拳头官方 Data Dragon 214 件召唤师峡谷真实装备（含 出门/消耗、鞋子、基础、史诗、传说 与 S1-S13 经典时代装）
 * - 支持递归合成差价计算（拥有底层小件也能直接抵扣顶层大件价格并自动消耗小件）
 * - 支持 1:1 职业分类 + 左侧属性多选筛选 + 搜索 + 完整上下级树状合成图（Builds Into / Build Tree）
 */

export const ITEM_ICON_CDN = 'https://ddragon.leagueoflegends.com/cdn/16.11.1/img/item/';

export const SHOP_CATEGORIES = [
  { id: 'ALL', label: '全部装备' },
  { id: 'FIGHTER', label: '战士' },
  { id: 'MARKSMAN', label: '射手' },
  { id: 'ASSASSIN', label: '刺客' },
  { id: 'MAGE', label: '法师' },
  { id: 'TANK', label: '坦克' },
  { id: 'SUPPORT', label: '辅助' },
  { id: 'CONSUMABLE', label: '消耗/鞋子' },
];

export const SHOP_STAT_FILTERS = [
  { id: 'ALL', label: '全部属性' },
  { id: 'AD', label: '攻击力' },
  { id: 'CRIT', label: '暴击' },
  { id: 'AS', label: '攻速' },
  { id: 'AP', label: '法强' },
  { id: 'ARMOR', label: '护甲' },
  { id: 'MR', label: '魔抗' },
  { id: 'HP', label: '生命' },
  { id: 'AH', label: '急速' },
  { id: 'PEN', label: '穿甲/法穿' },
  { id: 'LIFESTEAL', label: '吸血' },
  { id: 'MANA', label: '法力' },
  { id: 'MS', label: '移速' },
  { id: 'UTILITY', label: '视野/保命' },
];

export const SHOP_TIERS = [
  { id: 'STARTER', label: '出门装与消耗品' },
  { id: 'BOOTS', label: '鞋子' },
  { id: 'BASIC', label: '基础装备' },
  { id: 'EPIC', label: '史诗装备' },
  { id: 'MYTHIC', label: '✨ 神话装备（S11–S13 限购 1 件）' },
  { id: 'LEGENDARY', label: '传说装备' },
];

// 内置精简兜底（浏览器端会由 index.js 注入完整 214 件 data/shop_items.json，Node 测试环境自动同步读取 JSON）
export let SHOP_ITEMS = [];
export let SHOP_ITEMS_BY_ID = {};

export function setShopItemsCatalog(items = []) {
  if (!Array.isArray(items) || !items.length) return;
  SHOP_ITEMS = items;
  SHOP_ITEMS_BY_ID = Object.fromEntries(items.map((it) => [String(it.id), it]));
}

// Node 环境（单元测试）自动同步加载完整 214 件装备库
if (typeof process !== 'undefined' && process.versions?.node) {
  try {
    const fs = await import('node:fs');
    const url = new URL('../data/shop_items.json', import.meta.url);
    const raw = JSON.parse(fs.readFileSync(url, 'utf8'));
    if (Array.isArray(raw?.items)) setShopItemsCatalog(raw.items);
  } catch (_) {}
}

export function getItemIconUrl(item) {
  const id = item?.iconId || item?.id || '1036';
  if (item?.iconCdn) return `${item.iconCdn}${id}.png`;
  return `${ITEM_ICON_CDN}${id}.png`;
}

export function isItemMythicInSeason(item, seasonNum = 15) {
  const s = Number(seasonNum) || 15;
  if (s < 11 || s > 13 || !item) return false;
  if (item.tier === 'MYTHIC') return true;
  if (Array.isArray(item.mythicRange) && item.mythicRange.length >= 2) {
    return s >= item.mythicRange[0] && s <= item.mythicRange[1];
  }
  return false;
}

export function getEffectiveItemTier(item, seasonNum = 15) {
  if (!item) return 'LEGENDARY';
  if (isItemMythicInSeason(item, seasonNum)) return 'MYTHIC';
  return item.tier === 'MYTHIC' ? 'LEGENDARY' : (item.tier || 'LEGENDARY');
}

export function isItemAvailableInSeason(item, seasonNum = 15) {
  if (!item) return false;
  const s = Math.min(16, Math.max(1, Number(seasonNum) || 15));
  return (
    s >= (item.fromS || 1) &&
    s <= (item.toS || 16) &&
    !(Array.isArray(item.excludedSeasons) && item.excludedSeasons.includes(s))
  );
}

export function getSeasonShopItems(seasonNum = 15) {
  return SHOP_ITEMS.filter((it) => isItemAvailableInSeason(it, seasonNum));
}

/**
 * 按当前赛季解析真实可购买的合成子件：
 * 若某件老版本已存在的大件在现代配方里引用了更晚赛季才上线的小件（如 S3-S13 兰德里引用 S14 命定灰烬/小灰烬，或燃烧宝石引用 S14 荧尘），
 * 自动递归展开为当季实际已上线的底层散件，彻底杜绝“合成树里画着买不了的幽灵小件”！
 */
export function getSeasonItemFrom(item, seasonNum = 15) {
  if (!item || !Array.isArray(item.from) || !item.from.length) return [];
  const resolved = [];
  const expand = (compId, depth = 0) => {
    if (depth > 4) return;
    const sub = SHOP_ITEMS_BY_ID[String(compId)];
    if (!sub) return;
    if (isItemAvailableInSeason(sub, seasonNum)) {
      resolved.push(String(sub.id));
      return;
    }
    if (Array.isArray(sub.from) && sub.from.length) {
      for (const grandSubId of sub.from) {
        expand(grandSubId, depth + 1);
      }
    }
  };
  for (const cid of item.from) expand(cid, 0);
  return resolved;
}

/**
 * 递归计算合成差价（完全还原 LOL 商店：拥有直接子件或更底层散件都会自动抵扣差价并标记消耗）
 */
export function calcEffectiveItemCost(item, inventoryIds = [], seasonNum = null) {
  if (!item) return { cost: 99999, consumedIndices: [] };
  const from = seasonNum != null ? getSeasonItemFrom(item, seasonNum) : (item.from || []);
  if (!from.length) return { cost: item.cost, consumedIndices: [] };

  const used = new Set();
  let discount = 0;

  const consumeRecursive = (compId) => {
    const idx = inventoryIds.findIndex((id, i) => String(id) === String(compId) && !used.has(i));
    if (idx >= 0) {
      used.add(idx);
      discount += SHOP_ITEMS_BY_ID[String(compId)]?.cost || 0;
      return;
    }
    const compItem = SHOP_ITEMS_BY_ID[String(compId)];
    const subList = seasonNum != null ? getSeasonItemFrom(compItem, seasonNum) : (compItem?.from || []);
    if (compItem && Array.isArray(subList) && subList.length) {
      for (const subId of subList) {
        consumeRecursive(subId);
      }
    }
  };

  for (const compId of from) {
    consumeRecursive(compId);
  }
  return { cost: Math.max(0, item.cost - discount), consumedIndices: [...used] };
}

export function buyShopItem(inventoryIds = [], gold = 0, itemId, opts = {}) {
  const item = SHOP_ITEMS_BY_ID[String(itemId)];
  if (!item) return { ok: false, reason: '装备不存在' };
  const seasonNum = Number(opts.seasonNum) || 15;
  if (!isItemAvailableInSeason(item, seasonNum)) {
    return { ok: false, reason: `【时代商店校验】「${item.name}」在 S${seasonNum} 版本尚未上线或已移除！` };
  }
  if (item.requiresFeatsQuest && !opts.featsUnlocked) {
    return { ok: false, reason: '【先机任务未完成】三阶进化鞋需比赛 ≥20 分钟（第 3 阶段）且持有 ≥2 件传说装后解锁！' };
  }
  // S11–S13 神话装备限购 1 件规则
  if (isItemMythicInSeason(item, seasonNum)) {
    const ownedMythicId = inventoryIds.find((id) => isItemMythicInSeason(SHOP_ITEMS_BY_ID[String(id)], seasonNum));
    if (ownedMythicId) {
      const ownedName = SHOP_ITEMS_BY_ID[String(ownedMythicId)]?.name || '神话装备';
      return { ok: false, reason: `【S11–S13 神话限购】已持有神话装备「${ownedName}」，每位英雄仅限装备 1 件神话装！` };
    }
  }
  // 唯一鞋类与唯一成装校验（防止刷买 6 双鞋或 6 件同款传说装无限叠加战力；消耗品除外）
  const isConsumable = item.category === 'consumable' || Boolean(item.flags?.isControlWard || item.flags?.isElixir);
  const isBootItem = item.category === 'boots' || /^3006$|^3009$|^3020$|^3047$|^3111$|^3117$|^3158$|^3010$|^3013$|^3170$|^3171$|^3172$|^3173$|^3174$|^3175$|^3176$/.test(String(item.id));
  const { cost, consumedIndices } = calcEffectiveItemCost(item, inventoryIds, seasonNum);
  if (gold < cost) return { ok: false, reason: `金币不足（还差 ${cost - gold}G）` };
  const nextInv = inventoryIds.filter((_, i) => !consumedIndices.includes(i));
  if (isBootItem && nextInv.some((id) => {
    const o = SHOP_ITEMS_BY_ID[String(id)];
    return o && (o.category === 'boots' || /^3006$|^3009$|^3020$|^3047$|^3111$|^3117$|^3158$|^3170$|^3171$|^3172$|^3173$|^3174$|^3175$|^3176$/.test(String(o.id)));
  })) {
    return { ok: false, reason: '【唯一装备】已持有鞋子，每位英雄仅可装备 1 双鞋！' };
  }
  if (!isConsumable && (Number(item.cost) || 0) >= 1800 && nextInv.includes(String(item.id))) {
    return { ok: false, reason: `【唯一传说装】已持有「${item.name}」，不可重复购买同款成装！` };
  }
  if (nextInv.length >= 6) return { ok: false, reason: '装备栏已满（6/6），请先出售旧装备或合成大件' };
  nextInv.push(item.id);
  return { ok: true, inventoryIds: nextInv, gold: gold - cost, spent: cost, item };
}

export function sellShopItem(inventoryIds = [], gold = 0, slotIndex) {
  const id = inventoryIds[slotIndex];
  const item = SHOP_ITEMS_BY_ID[String(id)];
  if (!item) return { ok: false, reason: '该格为空' };
  const refund = Math.round(item.cost * 0.7);
  const nextInv = inventoryIds.filter((_, i) => i !== slotIndex);
  return { ok: true, inventoryIds: nextInv, gold: gold + refund, refund, item };
}

const AD_MID_CHAMP_IDS = new Set([
  'Yasuo', 'Yone', 'Corki', 'Smolder', 'Akshan', 'Talon', 'Naafiri', 'Zed', 'Qiyana', 'Jayce', 'Tristana', 'Lucian', 'Irelia', 'Pantheon', 'Tryndamere',
]);

export function getRecommendedItemIds(role = 'MID', archetype = 'balanced', seasonNum = 15, champId = '') {
  const valid = new Set(getSeasonShopItems(seasonNum).map((x) => String(x.id)));
  const isAdMid = role === 'MID' && AD_MID_CHAMP_IDS.has(String(champId || ''));
  let base;
  if (role === 'ADC' || (isAdMid && ['Yasuo', 'Yone', 'Corki', 'Smolder', 'Akshan', 'Tristana', 'Lucian'].includes(String(champId || '')))) {
    base = ['1055', '2003', '2055', '3006', '6672', '3031', '3036', '3026', '3072', '3140', '2140'];
  } else if (role === 'SUP') {
    base = seasonNum <= 3
      ? ['2047', '2055', '3158', '3190', '3107', '3157']
      : seasonNum === 7
      ? ['3865', '2055', '3158', '3504', '3107', '3190']
      : ['3865', '2055', '3158', '3190', '3109', '3107', '3222'];
  } else if (role === 'MID' && archetype !== 'assassin' && !isAdMid) {
    base = seasonNum <= 4
      ? ['1056', '2003', '2055', '3020', '3128', '3089', '3157', '3135', '2139']
      : ['1056', '2003', '2055', '3020', '6655', '4645', '3157', '3089', '3135', '2139'];
  } else if (archetype === 'assassin' || isAdMid) {
    base = ['1036', '2003', '2055', '3111', '3142', '6692', '6694', '3026', '3156', '2140'];
  } else if (archetype === 'engage') {
    base = ['1054', '2003', '2055', '3047', '3068', '3075', '3143', '2504', '2138'];
  } else {
    base = ['1055', '2003', '2055', '3047', '3078', '6610', '3071', '3053', '3026', '2140'];
  }
  return base.filter((id) => valid.has(id));
}

export function evaluateInventoryCombatState(inventoryIds = []) {
  const items = inventoryIds.map((id) => SHOP_ITEMS_BY_ID[String(id)]).filter(Boolean);
  let totalPower = 0;
  const flags = {
    hasControlWard: false,
    hasZhonya: false,
    hasGA: false,
    hasQss: false,
    hasMaw: false,
    hasAntiHeal: false,
    hasElixir: false,
    hasArdent: false,
  };
  for (const it of items) {
    totalPower += it.power || 0;
    if (it.flags?.isControlWard) flags.hasControlWard = true;
    if (it.flags?.isZhonya) flags.hasZhonya = true;
    if (it.flags?.isGA) flags.hasGA = true;
    if (it.flags?.isQss) flags.hasQss = true;
    if (it.flags?.isMaw) flags.hasMaw = true;
    if (it.flags?.isAntiHeal) flags.hasAntiHeal = true;
    if (it.flags?.isElixir) flags.hasElixir = true;
    if (it.flags?.isArdent) flags.hasArdent = true;
  }
  return { items, totalPower: Number(totalPower.toFixed(1)), flags };
}
