/**
 * 1:1 还原英雄联盟局内装备商店全时代数据与合成树 (V2.4)
 * - 支持按赛季时代切换（S1-S4 远古装 / S5-S10 经典装 / S11-S13 神话装 / S14-S16 现代全装）
 * - 支持职业分类（战士/射手/刺客/法师/坦克/辅助/消耗品）与属性多选筛选
 * - 真实合成路线树（买小件后合成大件自动抵扣已拥有小件费用）+ 70% 折价出售
 * - 携带实战效果标签（isZhonya / isGA / isQss / isAntiHeal / isControlWard / isMaw / isElixir）反向驱动局内突发事件与团战保命判定！
 */

export const ITEM_ICON_CDN = 'https://ddragon.leagueoflegends.com/cdn/16.11.1/img/item/';

export const SHOP_CATEGORIES = [
  { id: 'RECOMMENDED', label: '★ 推荐' },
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
  { id: 'AD', label: '攻击力' },
  { id: 'CRIT', label: '暴击' },
  { id: 'AS', label: '攻速' },
  { id: 'AP', label: '法强' },
  { id: 'ARMOR', label: '护甲' },
  { id: 'MR', label: '魔抗' },
  { id: 'HP', label: '生命' },
  { id: 'AH', label: '急速' },
  { id: 'PEN', label: '穿甲/法穿' },
  { id: 'UTILITY', label: '保命/重伤/视野' },
];

export const SHOP_ITEMS = [
  // === 消耗品 & 视野 & 合剂 ===
  { id: '2055', name: '控制守卫（真眼）', cost: 75, tier: 1, cats: ['CONSUMABLE', 'SUPPORT', 'TANK', 'FIGHTER', 'MAGE', 'MARKSMAN', 'ASSASSIN'], stats: ['UTILITY'], desc: '暴露并禁用附近敌方隐形守卫。带真眼大幅降低被绕后 Gank 风险！', power: 1.2, flags: { isControlWard: true }, fromS: 1, toS: 16 },
  { id: '2140', name: '愤怒合剂', cost: 500, tier: 1, cats: ['CONSUMABLE', 'FIGHTER', 'MARKSMAN', 'ASSASSIN'], stats: ['AD', 'UTILITY'], desc: '大后期满神装必嗑！提供 30 攻击力与物理吸血，显著提升终局团战输出。', power: 4.0, flags: { isElixir: true }, fromS: 1, toS: 16 },
  { id: '2139', name: '巫术合剂', cost: 500, tier: 1, cats: ['CONSUMABLE', 'MAGE', 'SUPPORT'], stats: ['AP', 'UTILITY'], desc: '大后期满神装必嗑！提供 50 法术强度与对英雄/防御塔真实伤害。', power: 4.0, flags: { isElixir: true }, fromS: 1, toS: 16 },
  { id: '2138', name: '钢铁合剂', cost: 500, tier: 1, cats: ['CONSUMABLE', 'TANK', 'FIGHTER'], stats: ['HP', 'UTILITY'], desc: '大后期满神装必嗑！提供 300 生命值与 25% 韧性，前排抗伤拉满。', power: 4.0, flags: { isElixir: true }, fromS: 1, toS: 16 },
  { id: '2047', name: '先知药剂（400）', cost: 400, tier: 1, cats: ['CONSUMABLE', 'SUPPORT'], stats: ['UTILITY'], desc: '【S1–S3 远古专属】使你能够侦测隐形眼位与英雄，远古辅助全图排眼神器！', power: 3.5, flags: { isControlWard: true, isOracle: true }, fromS: 1, toS: 3, iconId: '2055' },

  // === 鞋子 ===
  { id: '1001', name: '草鞋（速度之靴）', cost: 300, tier: 1, cats: ['CONSUMABLE'], stats: ['UTILITY'], desc: '+25 移动速度', power: 1.0, fromS: 1, toS: 16 },
  { id: '3006', name: '狂战士胫甲', cost: 1100, tier: 2, from: ['1001'], cats: ['CONSUMABLE', 'MARKSMAN'], stats: ['AS'], desc: '+25% 攻速，+45 移速', power: 3.2, fromS: 1, toS: 16 },
  { id: '3020', name: '法师之靴', cost: 1100, tier: 2, from: ['1001'], cats: ['CONSUMABLE', 'MAGE', 'ASSASSIN'], stats: ['PEN'], desc: '+15 法术穿透，+45 移速', power: 3.2, fromS: 1, toS: 16 },
  { id: '3047', name: '铁板靴', cost: 1200, tier: 2, from: ['1001'], cats: ['CONSUMABLE', 'TANK', 'FIGHTER'], stats: ['ARMOR'], desc: '+25 护甲，减少普攻伤害', power: 3.4, fromS: 1, toS: 16 },
  { id: '3111', name: '水银之靴', cost: 1200, tier: 2, from: ['1001'], cats: ['CONSUMABLE', 'TANK', 'FIGHTER', 'MAGE'], stats: ['MR', 'UTILITY'], desc: '+20 魔抗，+30% 韧性防控制', power: 3.4, fromS: 1, toS: 16 },
  { id: '3158', name: '明朗之靴', cost: 900, tier: 2, from: ['1001'], cats: ['CONSUMABLE', 'SUPPORT', 'MAGE', 'FIGHTER'], stats: ['AH'], desc: '+15 技能急速，减少召唤师技能冷却', power: 3.0, fromS: 1, toS: 16 },

  // === 基础散件（供真实合成树抵扣差价） ===
  { id: '1036', name: '长剑', cost: 350, tier: 1, cats: ['FIGHTER', 'MARKSMAN', 'ASSASSIN'], stats: ['AD'], desc: '+10 攻击力', power: 1.2, fromS: 1, toS: 16 },
  { id: '1037', name: '十字镐', cost: 875, tier: 1, cats: ['FIGHTER', 'MARKSMAN', 'ASSASSIN'], stats: ['AD'], desc: '+25 攻击力', power: 2.6, fromS: 1, toS: 16 },
  { id: '1038', name: '暴风之剑', cost: 1300, tier: 1, cats: ['MARKSMAN', 'FIGHTER'], stats: ['AD'], desc: '+40 攻击力，前期对线核弹散件', power: 4.0, fromS: 1, toS: 16 },
  { id: '1052', name: '增幅典籍', cost: 400, tier: 1, cats: ['MAGE', 'SUPPORT'], stats: ['AP'], desc: '+20 法术强度', power: 1.2, fromS: 1, toS: 16 },
  { id: '1026', name: '爆裂魔杖', cost: 850, tier: 1, cats: ['MAGE'], stats: ['AP'], desc: '+45 法术强度', power: 2.6, fromS: 1, toS: 16 },
  { id: '1058', name: '无用大棒', cost: 1200, tier: 1, cats: ['MAGE'], stats: ['AP'], desc: '+65 法术强度', power: 3.8, fromS: 1, toS: 16 },
  { id: '3802', name: '遗失的章节', cost: 1200, tier: 2, from: ['1052'], cats: ['MAGE'], stats: ['AP', 'AH'], desc: '+40 法强，+10 急速，升级回蓝神器', power: 3.8, fromS: 6, toS: 16 },
  { id: '1028', name: '红水晶', cost: 400, tier: 1, cats: ['TANK', 'FIGHTER', 'SUPPORT'], stats: ['HP'], desc: '+150 生命值', power: 1.2, fromS: 1, toS: 16 },
  { id: '1031', name: '锁子甲', cost: 800, tier: 1, cats: ['TANK', 'FIGHTER'], stats: ['ARMOR'], desc: '+40 护甲', power: 2.4, fromS: 1, toS: 16 },
  { id: '3123', name: '死刑宣告', cost: 800, tier: 2, from: ['1036'], cats: ['MARKSMAN', 'FIGHTER', 'ASSASSIN'], stats: ['AD', 'UTILITY'], desc: '+15 攻击力，重伤压制敌方回血！', power: 2.8, flags: { isAntiHeal: true }, fromS: 1, toS: 16 },
  { id: '3916', name: '湮灭宝珠', cost: 800, tier: 2, from: ['1052'], cats: ['MAGE', 'SUPPORT'], stats: ['AP', 'UTILITY'], desc: '+25 法强，重伤压制敌方回血！', power: 2.8, flags: { isAntiHeal: true }, fromS: 8, toS: 16 },
  { id: '3076', name: '棘刺背心', cost: 800, tier: 2, cats: ['TANK', 'FIGHTER'], stats: ['ARMOR', 'UTILITY'], desc: '+30 护甲，反伤并施加物理重伤！', power: 2.8, flags: { isAntiHeal: true }, fromS: 7, toS: 16 },
  { id: '3140', name: '水银饰带', cost: 1300, tier: 2, cats: ['MARKSMAN', 'FIGHTER', 'ASSASSIN'], stats: ['MR', 'UTILITY'], desc: '+30 魔抗，主动解除致命控制（防开团秒杀核心装）！', power: 3.6, flags: { isQss: true }, fromS: 1, toS: 16 },
  { id: '3191', name: '探索者的护臂', cost: 1600, tier: 2, from: ['1052'], cats: ['MAGE'], stats: ['AP', 'ARMOR', 'UTILITY'], desc: '+40 法强，+25 护甲，带一次性凝滞金身！', power: 4.5, flags: { isZhonya: true }, fromS: 3, toS: 16 },

  // === 核心成装：射手 ===
  { id: '3031', name: '无尽之刃', cost: 3400, tier: 3, from: ['1038', '1037'], cats: ['MARKSMAN'], stats: ['AD', 'CRIT'], desc: '+70 攻击力，+25% 暴击，暴击伤害大幅飙升，射手核弹核心！', power: 9.5, fromS: 1, toS: 16 },
  { id: '6672', name: '海妖杀手', cost: 3100, tier: 3, from: ['1037'], cats: ['MARKSMAN'], stats: ['AD', 'AS'], desc: '+45 攻击力，+40% 攻速，三环额外伤害融化前排', power: 8.6, fromS: 11, toS: 16 },
  { id: '3036', name: '多米尼克领主的致意', cost: 3000, tier: 3, from: ['1036'], cats: ['MARKSMAN', 'ASSASSIN'], stats: ['AD', 'CRIT', 'PEN'], desc: '+35 攻击力，+35% 护甲穿透，后期打坦必出！', power: 8.8, fromS: 6, toS: 16 },
  { id: '3094', name: '疾射火炮', cost: 2650, tier: 3, cats: ['MARKSMAN'], stats: ['AS', 'CRIT'], desc: '+35% 攻速，+25% 暴击，充能超远距离点人安全输出', power: 7.8, fromS: 6, toS: 16 },
  { id: '3072', name: '饮血剑', cost: 3400, tier: 3, from: ['1038', '1037'], cats: ['MARKSMAN', 'FIGHTER'], stats: ['AD', 'UTILITY'], desc: '+80 攻击力，+15% 生命偷取，残血续航翻盘神器', power: 9.0, fromS: 1, toS: 16 },
  { id: '3026', name: '守护天使（复活甲）', cost: 3200, tier: 3, from: ['1038', '1031'], cats: ['MARKSMAN', 'FIGHTER', 'ASSASSIN'], stats: ['AD', 'ARMOR', 'UTILITY'], desc: '+55 攻击力，+45 护甲，阵亡后 4 秒原地复活！大后期防秒杀第一神装！', power: 9.2, flags: { isGA: true }, fromS: 1, toS: 16 },
  { id: '3156', name: '玛莫提乌斯之噬（饮魔刀）', cost: 3100, tier: 3, from: ['1037'], cats: ['MARKSMAN', 'FIGHTER', 'ASSASSIN'], stats: ['AD', 'MR', 'UTILITY'], desc: '+60 攻击力，+40 魔抗，残血自动触发巨额魔法护盾防 AP 秒杀！', power: 8.5, flags: { isMaw: true }, fromS: 2, toS: 16 },

  // === 核心成装：法师 ===
  { id: '3089', name: '灭世者的死亡之帽', cost: 3600, tier: 3, from: ['1058', '1058'], cats: ['MAGE'], stats: ['AP'], desc: '+130 法术强度，总法强提升 30%，法师终极伤害上限！', power: 10.0, fromS: 1, toS: 16 },
  { id: '3157', name: '中娅沙漏（金身）', cost: 3250, tier: 3, from: ['1058', '3191'], cats: ['MAGE', 'SUPPORT'], stats: ['AP', 'ARMOR', 'UTILITY'], desc: '+105 法强，+50 护甲，主动 2.5 秒不可选取无敌金身！规避致命爆发神装！', power: 9.4, flags: { isZhonya: true }, fromS: 1, toS: 16 },
  { id: '3135', name: '虚空之杖', cost: 3000, tier: 3, from: ['1026'], cats: ['MAGE'], stats: ['AP', 'PEN'], desc: '+95 法强，+40% 法术穿透，中后期融化魔抗前排必出！', power: 8.8, fromS: 1, toS: 16 },
  { id: '6655', name: '卢登的伙伴', cost: 2850, tier: 3, from: ['3802'], cats: ['MAGE'], stats: ['AP', 'AH'], desc: '+100 法强，+10 急速，推线清兵与爆发消耗核心', power: 8.4, fromS: 5, toS: 16 },
  { id: '6653', name: '兰德里的折磨', cost: 3000, tier: 3, from: ['1028', '1026'], cats: ['MAGE'], stats: ['AP', 'HP'], desc: '+70 法强，+300 生命，持续百分比灼烧打肉神器', power: 8.6, fromS: 3, toS: 16 },
  { id: '4645', name: '影焰', cost: 3200, tier: 3, from: ['1058'], cats: ['MAGE', 'ASSASSIN'], stats: ['AP', 'PEN'], desc: '+110 法强，+15 法穿，对残血敌人技能暴击斩杀！', power: 9.2, fromS: 12, toS: 16 },
  { id: '3128', name: '冥火之拥（远古神装）', cost: 3100, tier: 3, from: ['1058'], cats: ['MAGE', 'ASSASSIN'], stats: ['AP', 'AH'], desc: '【S1–S4 远古专属】+120 法强，主动造成 15% 最大生命伤害并增伤 20%，法刺一秒融化对手！', power: 9.8, fromS: 1, toS: 4, iconId: '3089' },

  // === 核心成装：战士 & 刺客 ===
  { id: '3078', name: '三相之力', cost: 3333, tier: 3, from: ['1036', '1028'], cats: ['FIGHTER', 'MARKSMAN'], stats: ['AD', 'AS', 'HP', 'AH'], desc: '全能战士神装，咒刃强化普攻爆发拆塔无解！', power: 9.2, fromS: 1, toS: 16 },
  { id: '3071', name: '黑色切割者', cost: 3000, tier: 3, from: ['1028', '1036'], cats: ['FIGHTER', 'ASSASSIN'], stats: ['AD', 'HP', 'AH', 'PEN'], desc: '+40 攻击，+400 生命，叠层削减 30% 护甲团队增益！', power: 8.7, fromS: 1, toS: 16 },
  { id: '3053', name: '斯特拉克的挑战护手（血手）', cost: 3200, tier: 3, from: ['1037', '1028'], cats: ['FIGHTER'], stats: ['AD', 'HP', 'UTILITY'], desc: '残血触发巨额救主灵刃护盾与韧性，重装战士团战防集火神装！', power: 9.0, flags: { isMaw: true }, fromS: 5, toS: 16 },
  { id: '6610', name: '焚天', cost: 3100, tier: 3, from: ['1028', '1036'], cats: ['FIGHTER'], stats: ['AD', 'HP', 'AH'], desc: '对每个英雄首次普攻必定暴击并巨额回血，现代战士一打多神装！', power: 9.0, fromS: 14, toS: 16 },
  { id: '3142', name: '幽梦之灵', cost: 2800, tier: 3, from: ['1036'], cats: ['ASSASSIN'], stats: ['AD', 'PEN'], desc: '+60 攻击，+18 穿甲，主动加速游走抓单神器', power: 8.5, fromS: 1, toS: 16 },
  { id: '6692', name: '星蚀', cost: 2900, tier: 3, from: ['1037'], cats: ['ASSASSIN', 'FIGHTER'], stats: ['AD', 'AH'], desc: '+60 攻击，两次命中触发百分比伤害与护盾', power: 8.6, fromS: 11, toS: 16 },
  { id: '6694', name: '赛瑞尔达的怨恨', cost: 3000, tier: 3, from: ['1036'], cats: ['ASSASSIN', 'FIGHTER'], stats: ['AD', 'PEN', 'AH'], desc: '+45 攻击，+30% 护穿，技能减速半血敌人留人斩杀', power: 8.6, fromS: 11, toS: 16 },

  // === 核心成装：坦克 & 辅助 ===
  { id: '3068', name: '日炎圣盾', cost: 2700, tier: 3, from: ['1028', '1031'], cats: ['TANK'], stats: ['HP', 'ARMOR'], desc: '+350 生命，+50 护甲，持续灼烧清线与前排抗伤核心', power: 8.2, fromS: 1, toS: 16 },
  { id: '3075', name: '荆棘之甲（反甲）', cost: 2450, tier: 3, from: ['3076', '1031'], cats: ['TANK', 'FIGHTER'], stats: ['ARMOR', 'HP', 'UTILITY'], desc: '+75 护甲，反伤普攻并施加物理重伤！', power: 8.4, flags: { isAntiHeal: true }, fromS: 1, toS: 16 },
  { id: '3143', name: '兰顿之兆', cost: 2700, tier: 3, from: ['1031', '1028'], cats: ['TANK'], stats: ['ARMOR', 'HP'], desc: '+75 护甲，减少 30% 暴击伤害并主动群体减速，专克无尽暴击 AD！', power: 8.6, fromS: 1, toS: 16 },
  { id: '2504', name: '败魔', cost: 2900, tier: 3, from: ['1028'], cats: ['TANK'], stats: ['MR', 'HP'], desc: '+80 魔抗，+400 生命，脱战生成巨额魔法护盾，法核噩梦！', power: 8.8, fromS: 14, toS: 16 },
  { id: '3190', name: '钢铁烈阳之匣（鸟盾）', cost: 2200, tier: 3, from: ['1028'], cats: ['SUPPORT', 'TANK'], stats: ['HP', 'ARMOR', 'MR', 'UTILITY'], desc: '主动为周围友军提供群体护盾，团战反手保核核心辅助装！', power: 8.0, fromS: 2, toS: 16 },
  { id: '3107', name: '救赎', cost: 2300, tier: 3, from: ['1028'], cats: ['SUPPORT'], stats: ['HP', 'AH', 'UTILITY'], desc: '超远距离降下群体治疗光柱，改变龙坑团战血线！', power: 8.0, fromS: 6, toS: 16 },
  { id: '3504', name: '炽热香炉', cost: 2200, tier: 3, from: ['1052'], cats: ['SUPPORT'], stats: ['AP', 'UTILITY'], desc: '为队友加盾/回血时大幅提升其攻速与普攻伤害（S7 香炉怪统治级神装！）', power: 8.6, flags: { isArdent: true }, fromS: 4, toS: 16 },
  { id: '3109', name: '骑士之誓', cost: 2200, tier: 3, from: ['1028', '1031'], cats: ['SUPPORT', 'TANK'], stats: ['HP', 'ARMOR', 'UTILITY'], desc: '绑定己方核心输出，帮其分担 12% 伤害并回血！', power: 8.0, fromS: 7, toS: 16 },
];

export const SHOP_ITEMS_BY_ID = Object.fromEntries(SHOP_ITEMS.map((it) => [it.id, it]));

export function getItemIconUrl(item) {
  const id = item?.iconId || item?.id || '1036';
  return `${ITEM_ICON_CDN}${id}.png`;
}

/**
 * 获取当前赛季合法的全部装备列表
 */
export function getSeasonShopItems(seasonNum = 15) {
  const s = Number(seasonNum) || 15;
  return SHOP_ITEMS.filter((it) => s >= (it.fromS || 1) && s <= (it.toS || 16));
}

/**
 * 计算合成装备的实际补差价（自动抵扣背包里已有的小件！）
 */
export function calcEffectiveItemCost(item, inventoryIds = []) {
  if (!item) return { cost: 99999, consumedIndices: [] };
  const from = item.from || [];
  if (!from.length) return { cost: item.cost, consumedIndices: [] };
  const used = new Set();
  let discount = 0;
  for (const compId of from) {
    const idx = inventoryIds.findIndex((id, i) => id === compId && !used.has(i));
    if (idx >= 0) {
      used.add(idx);
      discount += SHOP_ITEMS_BY_ID[compId]?.cost || 0;
    }
  }
  return { cost: Math.max(0, item.cost - discount), consumedIndices: [...used] };
}

/**
 * 购买一件装备（返回更新后的背包与剩余金币）
 */
export function buyShopItem(inventoryIds = [], gold = 0, itemId) {
  const item = SHOP_ITEMS_BY_ID[itemId];
  if (!item) return { ok: false, reason: '装备不存在' };
  const { cost, consumedIndices } = calcEffectiveItemCost(item, inventoryIds);
  if (gold < cost) return { ok: false, reason: `金币不足（还差 ${cost - gold}G）` };
  const nextInv = inventoryIds.filter((_, i) => !consumedIndices.includes(i));
  if (nextInv.length >= 6) return { ok: false, reason: '装备栏已满（6/6），请先出售旧装备或合成大件' };
  nextInv.push(item.id);
  return { ok: true, inventoryIds: nextInv, gold: gold - cost, spent: cost, item };
}

/**
 * 出售背包第 index 格装备（70% 折价退款）
 */
export function sellShopItem(inventoryIds = [], gold = 0, slotIndex) {
  const id = inventoryIds[slotIndex];
  const item = SHOP_ITEMS_BY_ID[id];
  if (!item) return { ok: false, reason: '该格为空' };
  const refund = Math.round(item.cost * 0.7);
  const nextInv = inventoryIds.filter((_, i) => i !== slotIndex);
  return { ok: true, inventoryIds: nextInv, gold: gold + refund, refund, item };
}

/**
 * 按位置与赛季生成推荐装备 ID 列表（用于商店「★ 推荐」栏与「⚡ 一键推荐购买」）
 */
export function getRecommendedItemIds(role = 'MID', archetype = 'balanced', seasonNum = 15) {
  const valid = new Set(getSeasonShopItems(seasonNum).map((x) => x.id));
  let base;
  if (role === 'ADC') base = ['3006', '6672', '3031', '3036', '3026', '3072', '3140', '2055', '2140'];
  else if (role === 'SUP') base = seasonNum <= 3 ? ['3158', '2047', '3190', '2055', '3157'] : (seasonNum === 7 ? ['3158', '3504', '3107', '3190', '2055'] : ['3158', '3190', '3109', '3107', '2055']);
  else if (role === 'MID' && archetype !== 'assassin') base = seasonNum <= 4 ? ['3020', '3128', '3089', '3157', '3135', '2055', '2139'] : ['3020', '6655', '4645', '3157', '3089', '3135', '2055', '2139'];
  else if (archetype === 'assassin') base = ['3111', '3142', '6692', '6694', '3026', '3156', '2055', '2140'];
  else if (archetype === 'engage') base = ['3047', '3068', '3075', '3143', '2504', '2055', '2138'];
  else base = ['3047', '3078', '6610', '3071', '3053', '3026', '2055', '2140'];
  return base.filter((id) => valid.has(id));
}

/**
 * 汇总主角当前背包的实战战力与保命/视野/重伤状态（反向驱动局内突发事件与团战判定！）
 */
export function evaluateInventoryCombatState(inventoryIds = []) {
  const items = inventoryIds.map((id) => SHOP_ITEMS_BY_ID[id]).filter(Boolean);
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
