/**
 * 全要素数值联动引擎 (V6.0)
 * 真正打通：版本 OP 英雄 + 数值怪 + 经典赛场 Combo 羁绊 + 阵容前中后期/前排检测 + 召唤师技能 + 符文/老符文页 + 实时装备成型曲线
 */

const ITEM_CDN_BY_ERA = {
  CLASSIC: 'https://ddragon.leagueoflegends.com/cdn/6.24.1/img/item/',     // S1-S7 老版本经典画风与老装备
  PRE_MYTHIC: 'https://ddragon.leagueoflegends.com/cdn/9.24.2/img/item/',  // S8-S10 符文重铸老商城时代
  MYTHIC: 'https://ddragon.leagueoflegends.com/cdn/13.24.1/img/item/',     // S11-S13 神话装备时代
  MODERN: 'https://ddragon.leagueoflegends.com/cdn/16.11.1/img/item/',     // S14-S16 现代取消神话时代
};

export function resolveItemEra(seasonNum = 15) {
  const s = Number(seasonNum) || 15;
  if (s <= 7) return 'CLASSIC';
  if (s <= 10) return 'PRE_MYTHIC';
  if (s <= 13) return 'MYTHIC';
  return 'MODERN';
}

// 天生赛场机制/数值怪基准表（额外机制红利）
export const STAT_MONSTER_IDS = new Set([
  'KSante', 'Ambessa', 'Aatrox', 'Azir', 'Kaisa', 'Viego', 'Vi', 'Zeri',
  'Ahri', 'Orianna', 'LeeSin', 'Smolder', 'Aurora', 'Mel', 'Yone', 'Akali', 'Jax', 'Rumble',
]);

// 通用射手标签池（彻底修复“韦鲁斯+寒冰 / 卡莉斯塔+寒冰 / 女警+寒冰”不被识别为双射手体系的硬编码漏洞！）
export const MARKSMAN_IDS = new Set([
  'Ashe', 'Varus', 'Caitlyn', 'Kalista', 'Tristana', 'Corki', 'Lucian', 'Jinx',
  'Aphelios', 'Kaisa', 'Xayah', 'Zeri', 'Ezreal', 'Jhin', 'Sivir', 'Draven',
  'KogMaw', 'Smolder', 'Senna', 'Vayne', 'MissFortune', 'Kindred', 'Akshan',
  'Twitch', 'Quinn', 'Yunara', 'Samira', 'Nilah', 'Graves',
]);

// 发条“带球进场”通用突进前排池（补齐芮尔、盲僧、猴子、青钢影、猪妹、纳尔、扎克、蝎子、泰坦等全部经典进场配合！）
export const BALL_DELIVERY_IDS = new Set([
  'JarvanIV', 'Nocturne', 'Malphite', 'Vi', 'Rakan', 'Rell', 'LeeSin', 'MonkeyKing',
  'Wukong', 'Camille', 'Sejuani', 'Zac', 'Gnar', 'Alistar', 'Nautilus', 'Hecarim',
  'Maokai', 'Skarner', 'Ambessa', 'Diana', 'XinZhao', 'Pantheon', 'Leona',
]);

// 塞拉斯“高价值偷大”目标池
const SYLAS_PRIME_ULTS = new Set([
  'Orianna', 'Rell', 'Malphite', 'Alistar', 'Gnar', 'Amumu', 'Maokai', 'Neeko',
  'Swain', 'Ashe', 'Sejuani', 'Azir', 'Rumble', 'Leona', 'Rakan', 'Skarner',
  'Kennen', 'Fiddlesticks', 'Bard', 'Renata', 'Taric', 'Diana', 'Ornn',
]);

// 强锁头突进点杀手 vs 无位移核心脆皮池
const POINT_CLICK_LOCK_IDS = new Set(['Vi', 'Nocturne', 'Nautilus', 'Camille', 'Malzahar', 'Lissandra']);
const IMMOBILE_CARRY_IDS = new Set([
  'Orianna', 'Syndra', 'Viktor', 'Varus', 'Jinx', 'Aphelios', 'Ashe', 'KogMaw',
  'Hwei', 'Cassiopeia', 'Taliyah', 'Jhin', 'MissFortune', 'Velkoz', 'Xerath', 'Anivia', 'Senna',
]);
const HEAVY_DASH_IDS = new Set([
  'LeeSin', 'Rell', 'Rakan', 'Lucian', 'Tristana', 'Kaisa', 'Jax', 'Camille',
  'Renekton', 'Akali', 'Ahri', 'Leblanc', 'Vi', 'Ambessa', 'KSante', 'Yone', 'Yasuo', 'Irelia', 'Zeri', 'Pyke',
]);

// 经典赛场搭配组合（标签驱动 + 专属体系双轨制）
export const CLASSIC_COMBOS = [
  {
    id: 'xayah_rakan',
    name: '霞洛双飞',
    desc: '下路默契开团与反手拉扯拉满',
    match: (ids) => ids.has('Xayah') && ids.has('Rakan'),
    bonus: 2.8,
    phase: 'ALL',
  },
  {
    id: 'lucian_nami',
    name: '卢娜组合',
    desc: '前中期下路极强对线压制与爆发',
    match: (ids) => ids.has('Lucian') && (ids.has('Nami') || ids.has('Milio')),
    bonus: 2.8,
    phase: 'EARLY',
  },
  {
    id: 'caitlyn_lane_bully',
    name: '女警长手压线组合',
    desc: '超远射程配合控制/消耗软辅持续压塔吃镀层，牢牢锁死下半区线权',
    match: (ids) => ids.has('Caitlyn') && (ids.has('Lux') || ids.has('Karma') || ids.has('Morgana') || ids.has('Ashe') || ids.has('Heimerdinger') || ids.has('Varus')),
    bonus: 2.6,
    phase: 'EARLY',
  },
  {
    id: 'zeri_enchanter',
    name: '泽丽软辅体系',
    desc: '中后期团战无限拉扯接管收割',
    match: (ids) => ids.has('Zeri') && (ids.has('Yuumi') || ids.has('Lulu') || ids.has('Milio')),
    bonus: 2.8,
    phase: 'LATE',
  },
  {
    id: 'ball_delivery',
    name: '经典带球进场',
    desc: '发条魔偶绑定突进前排强开进场，拉扯瞬间引爆毁天灭地团战',
    match: (ids) => ids.has('Orianna') && [...ids].some((id) => BALL_DELIVERY_IDS.has(id)),
    bonus: 3.0,
    phase: 'TEAMFIGHT',
  },
  {
    id: 'global_dive',
    name: '全球流双飞抓边',
    desc: '中期超远距离多打少瞬间形成包夹',
    match: (ids) => [ids.has('TwistedFate'), ids.has('Nocturne'), ids.has('Taliyah'), ids.has('Pantheon'), ids.has('Galio'), ids.has('Shen')].filter(Boolean).length >= 2,
    bonus: 2.8,
    phase: 'MID',
  },
  {
    id: 'knockup_chain',
    name: '击飞接大毁灭链',
    desc: '多段击飞配合亚索/永恩瞬间蒸发后排',
    match: (ids) => (ids.has('Yasuo') || ids.has('Yone')) && (ids.has('Malphite') || ids.has('Diana') || ids.has('Gragas') || ids.has('LeeSin') || ids.has('Rakan') || ids.has('Alistar') || ids.has('Rell') || ids.has('Nautilus')),
    bonus: 2.8,
    phase: 'TEAMFIGHT',
  },
  {
    id: 'protect_carry',
    name: '四保一大核',
    desc: '后期团战极限保护超级大核输出',
    match: (ids) => (ids.has('Jinx') || ids.has('Aphelios') || ids.has('KogMaw') || ids.has('Smolder')) && (ids.has('Lulu') || ids.has('Milio') || ids.has('Braum') || ids.has('TahmKench')),
    bonus: 2.8,
    phase: 'LATE',
  },
  {
    id: 'double_marksman',
    name: '双射手推塔推进',
    desc: '双射手体系提供超强线权、推塔与河道阵地拉扯压制力',
    match: (ids) => [...ids].filter((id) => MARKSMAN_IDS.has(id)).length >= 2,
    bonus: 2.6,
    phase: 'EARLY',
  },
  {
    id: 'river_zoning_frontline',
    name: '河道阵地争夺体系',
    desc: '纳尔/兰博/沙皇强地形控制护航长手核心，龙坑河道阵地拉扯优势明显',
    match: (ids) => (ids.has('Gnar') || ids.has('Rumble') || ids.has('Azir')) && ([...ids].filter((id) => MARKSMAN_IDS.has(id)).length >= 2 || ids.has('Orianna') || ids.has('Varus') || ids.has('Jinx') || ids.has('Caitlyn')),
    bonus: 2.2,
    phase: 'MID',
  },
];

/**
 * 细粒度 BP 对位克制与联动分析（塞拉斯偷大 / 蔚梦魇锁无位移核心 / 波比岩雀反突进 / 女警长手压线等）
 */
export function evaluateDraftMatchupCounters(myPlayers = [], enemyPlayers = [], championsById = null) {
  const myIds = new Set((myPlayers || []).map((p) => (typeof p === 'string' ? p : p?.champId)).filter(Boolean));
  const enIds = new Set((enemyPlayers || []).map((p) => (typeof p === 'string' ? p : p?.champId)).filter(Boolean));
  if (!myIds.size || !enIds.size) return { bonus: 0, counters: [] };
  const cName = (id) => championsById?.[id]?.name || id;
  const counters = [];

  if (myIds.has('Sylas')) {
    const juicyUlts = [...enIds].filter((id) => SYLAS_PRIME_ULTS.has(id));
    if (juicyUlts.length >= 2) {
      counters.push({
        id: 'sylas_ult_feast',
        phase: 'TEAMFIGHT',
        bonus: 1.4,
        label: `塞拉斯偷大天堂（可针对性窃取 ${juicyUlts.slice(0, 3).map(cName).join('、')} 关键团战大招）`,
      });
    }
  }

  const myLockers = [...myIds].filter((id) => POINT_CLICK_LOCK_IDS.has(id));
  const enImmobile = [...enIds].filter((id) => IMMOBILE_CARRY_IDS.has(id));
  if (myLockers.length >= 1 && enImmobile.length >= 1) {
    counters.push({
      id: 'lock_immobile_carry',
      phase: 'MID',
      bonus: 1.2,
      label: `${myLockers.slice(0, 2).map(cName).join('/')}强开锁头针对敌方无位移核心（${enImmobile.slice(0, 2).map(cName).join('、')}）`,
    });
  }

  const myAntiDash = [...myIds].filter((id) => id === 'Poppy' || id === 'Taliyah' || id === 'Cassiopeia');
  const enDashers = [...enIds].filter((id) => HEAVY_DASH_IDS.has(id));
  if (myAntiDash.length >= 1 && enDashers.length >= 2) {
    counters.push({
      id: 'anti_dash_counter',
      phase: 'TEAMFIGHT',
      bonus: 1.2,
      label: `${myAntiDash.map(cName).join('/')}天然反制敌方多位移突进（${enDashers.slice(0, 3).map(cName).join('、')}）`,
    });
  }

  if (myIds.has('Caitlyn') && (myIds.has('Lux') || myIds.has('Karma') || myIds.has('Morgana') || myIds.has('Ashe'))) {
    const enHasShortBot = enIds.has('Kaisa') || enIds.has('Lucian') || enIds.has('Samira') || enIds.has('Vayne') || enIds.has('Nilah') || enIds.has('Zeri');
    if (enHasShortBot) {
      counters.push({
        id: 'cait_range_bully',
        phase: 'EARLY',
        bonus: 1.1,
        label: '女警长手下路组合显著压制敌方短手下路前期线权与镀层',
      });
    }
  }

  const totalBonus = Math.min(3.0, counters.reduce((s, x) => s + x.bonus, 0));
  return { bonus: Number(totalBonus.toFixed(2)), counters };
}

// Riot Data Dragon 真实官方装备池（按 10 种真实英雄出装流派：先出第一件核心大件，再补二级鞋，随后 2~5 件成装）
export const ITEM_BUILDS = {
  ap_assassin: [
    { id: 6655, name: '卢登的伙伴', cost: 2850 },
    { id: 3020, name: '法师之靴', cost: 1100 },
    { id: 4645, name: '影焰', cost: 3200 },
    { id: 3157, name: '中娅沙漏', cost: 3250 },
    { id: 3089, name: '灭世者的死亡之帽', cost: 3600 },
    { id: 3135, name: '虚空之杖', cost: 3000 },
  ],
  ap_mage: [
    { id: 6653, name: '兰德里的折磨', cost: 3000 },
    { id: 3020, name: '法师之靴', cost: 1100 },
    { id: 4645, name: '影焰', cost: 3200 },
    { id: 3157, name: '中娅沙漏', cost: 3250 },
    { id: 3089, name: '灭世者的死亡之帽', cost: 3600 },
    { id: 3135, name: '虚空之杖', cost: 3000 },
  ],
  ap_bruiser: [
    { id: 6653, name: '兰德里的折磨', cost: 3000 },
    { id: 3111, name: '水银之靴', cost: 1200 },
    { id: 4633, name: '峡谷制造者', cost: 3100 },
    { id: 3157, name: '中娅沙漏', cost: 3250 },
    { id: 3089, name: '灭世者的死亡之帽', cost: 3600 },
    { id: 3102, name: '女妖面纱', cost: 3100 },
  ],
  ad_assassin: [
    { id: 3142, name: '幽梦之灵', cost: 2800 },
    { id: 3158, name: '明朗之靴', cost: 900 },
    { id: 6692, name: '星蚀', cost: 2900 },
    { id: 3814, name: '夜之锋刃', cost: 3000 },
    { id: 6694, name: '赛瑞尔达的怨恨', cost: 3000 },
    { id: 3026, name: '守护天使', cost: 3200 },
  ],
  ad_bruiser: [
    { id: 3078, name: '三相之力', cost: 3333 },
    { id: 3047, name: '铁板靴', cost: 1100 },
    { id: 6610, name: '焚天', cost: 3100 },
    { id: 3053, name: '斯特拉克的挑战护手', cost: 3200 },
    { id: 6333, name: '死亡之舞', cost: 3200 },
    { id: 3026, name: '守护天使', cost: 3200 },
  ],
  adc_crit: [
    { id: 6672, name: '海妖杀手', cost: 3100 },
    { id: 3006, name: '狂战士胫甲', cost: 1100 },
    { id: 3031, name: '无尽之刃', cost: 3400 },
    { id: 3036, name: '多米尼克领主的致意', cost: 3000 },
    { id: 3046, name: '幻影之舞', cost: 2650 },
    { id: 3072, name: '饮血剑', cost: 3400 },
  ],
  adc_onhit: [
    { id: 3153, name: '破败王者之刃', cost: 3200 },
    { id: 3006, name: '狂战士胫甲', cost: 1100 },
    { id: 3124, name: '鬼索的狂暴之刃', cost: 3000 },
    { id: 6672, name: '海妖杀手', cost: 3100 },
    { id: 3091, name: '智慧末刃', cost: 2800 },
    { id: 3026, name: '守护天使', cost: 3200 },
  ],
  tank: [
    { id: 3068, name: '日炎圣盾', cost: 2700 },
    { id: 3111, name: '水银之靴', cost: 1200 },
    { id: 3075, name: '荆棘之甲', cost: 2700 },
    { id: 3143, name: '兰顿之兆', cost: 2700 },
    { id: 4401, name: '自然之力', cost: 2800 },
    { id: 3083, name: '狂徒铠甲', cost: 3100 },
  ],
  support_tank: [
    { id: 3190, name: '钢铁烈阳之匣', cost: 2200 },
    { id: 3158, name: '明朗之靴', cost: 900 },
    { id: 3050, name: '基克的聚合', cost: 2200 },
    { id: 3109, name: '骑士之誓', cost: 2200 },
    { id: 3075, name: '荆棘之甲', cost: 2700 },
    { id: 3026, name: '守护天使', cost: 3200 },
  ],
  support_enchanter: [
    { id: 6617, name: '月石再生器', cost: 2200 },
    { id: 3158, name: '明朗之靴', cost: 900 },
    { id: 3504, name: '炽热香炉', cost: 2200 },
    { id: 3107, name: '救赎', cost: 2300 },
    { id: 3222, name: '米凯尔的祝福', cost: 2300 },
    { id: 6616, name: '流水法杖', cost: 2250 },
  ],
};

// 全 172 英雄精准出装流派映射（彻底区分法刺/物理刺客、AP战士/AD战士、硬辅/软辅、暴击/特效射手）
const BUILD_GROUPS = {
  ap_assassin: [
    'Leblanc', 'Akali', 'Fizz', 'Katarina', 'Ekko', 'Evelynn', 'Elise',
    'Diana', 'Ahri', 'Aurora', 'Nidalee', 'Zoe', 'Kassadin',
  ],
  ap_mage: [
    'Orianna', 'Syndra', 'Viktor', 'Azir', 'Ryze', 'Cassiopeia', 'Annie',
    'Anivia', 'AurelionSol', 'Taliyah', 'Karthus', 'Ziggs', 'Lux', 'Xerath',
    'Hwei', 'Mel', 'Malzahar', 'Vex', 'Veigar', 'Velkoz', 'Heimerdinger',
    'Neeko', 'Lissandra', 'TwistedFate', 'Brand', 'Zyra', 'Morgana', 'Teemo', 'Kennen',
  ],
  ap_bruiser: [
    'Rumble', 'Mordekaiser', 'Gwen', 'Lillia', 'Sylas', 'Vladimir', 'Gragas',
    'Swain', 'Singed', 'Fiddlesticks', 'Shyvana', 'Galio', 'Kayle',
  ],
  ad_assassin: [
    'Zed', 'Talon', 'Qiyana', 'Khazix', 'Rengar', 'Kayn', 'Naafiri',
    'Pyke', 'Nocturne', 'Jayce', 'Shaco',
  ],
  ad_bruiser: [
    'Aatrox', 'Fiora', 'Camille', 'Jax', 'Renekton', 'Darius', 'Garen',
    'Olaf', 'LeeSin', 'Vi', 'Viego', 'JarvanIV', 'XinZhao', 'MonkeyKing',
    'Ambessa', 'Riven', 'Sett', 'Irelia', 'Hecarim', 'Volibear', 'Udyr',
    'Warwick', 'RekSai', 'Kled', 'Illaoi', 'Urgot', 'Pantheon', 'Gangplank',
    'Gnar', 'Nasus', 'Yorick', 'Trundle', 'Briar', 'Belveth', 'Zaahen',
  ],
  adc_crit: [
    'Jinx', 'Aphelios', 'Xayah', 'Caitlyn', 'Draven', 'Tristana', 'Lucian',
    'Jhin', 'Sivir', 'MissFortune', 'Zeri', 'Twitch', 'Samira', 'Nilah',
    'Quinn', 'Corki', 'Smolder', 'Kindred', 'Graves', 'Akshan', 'Senna',
    'Yasuo', 'Yone', 'Tryndamere', 'Yunara',
  ],
  adc_onhit: [
    'Kaisa', 'Vayne', 'KogMaw', 'Varus', 'Ashe', 'Kalista', 'Ezreal', 'MasterYi',
  ],
  tank: [
    'Ornn', 'KSante', 'Sion', 'Malphite', 'Maokai', 'Chogath', 'DrMundo',
    'Shen', 'Skarner', 'Sejuani', 'Zac', 'Amumu', 'Poppy', 'Rammus',
    'Nunu', 'TahmKench',
  ],
  support_tank: [
    'Alistar', 'Leona', 'Nautilus', 'Thresh', 'Braum', 'Blitzcrank', 'Rakan',
    'Rell', 'Taric', 'Bard',
  ],
  support_enchanter: [
    'Lulu', 'Nami', 'Janna', 'Karma', 'Milio', 'Yuumi', 'Sona', 'Soraka',
    'Renata', 'Seraphine', 'Zilean', 'Ivern',
  ],
};

const CHAMPION_BUILD_MAP = new Map();
for (const [buildType, ids] of Object.entries(BUILD_GROUPS)) {
  for (const id of ids) CHAMPION_BUILD_MAP.set(id, buildType);
}

/**
 * 解析英雄对应的真实出装流派
 */
export function resolveBuildProfile(player) {
  const byId = player?.champId ? CHAMPION_BUILD_MAP.get(player.champId) : null;
  if (byId) {
    // 若坦克/硬辅英雄走辅助位，优先按辅助经济体系出装（如波比/慎/茂凯/塔姆打辅助）
    if (player.role === 'SUP' && byId === 'tank') return 'support_tank';
    return byId;
  }
  if (player?.role === 'ADC') return 'adc_crit';
  if (player?.role === 'SUP') return player?.champArchetype === 'engage' ? 'support_tank' : 'support_enchanter';
  if (player?.champArchetype === 'bruiser') return 'ad_bruiser';
  if (player?.champArchetype === 'engage') return 'tank';
  if (player?.champArchetype === 'assassin') return 'ap_assassin';
  return 'ap_mage';
}

// 历史三时代专属成装覆盖（全部验证对应 Riot Data Dragon 历史补丁图标 HTTP 200，绝不出现穿越装备）
export const ERA_ITEM_BUILDS = {
  CLASSIC: {
    ap_assassin: [
      { id: 3165, name: '莫雷洛秘典（鬼书）', cost: 2900 },
      { id: 3020, name: '法师之靴', cost: 1100 },
      { id: 3157, name: '中娅沙漏', cost: 2900 },
      { id: 3089, name: '灭世者的死亡之帽', cost: 3800 },
      { id: 3135, name: '虚空之杖', cost: 2650 },
      { id: 3116, name: '瑞莱的冰晶节杖', cost: 2600 },
    ],
    ap_mage: [
      { id: 3174, name: '雅典娜的邪恶圣杯', cost: 2100 },
      { id: 3020, name: '法师之靴', cost: 1100 },
      { id: 3165, name: '莫雷洛秘典', cost: 2900 },
      { id: 3157, name: '中娅沙漏', cost: 2900 },
      { id: 3089, name: '灭世者的死亡之帽', cost: 3800 },
      { id: 3135, name: '虚空之杖', cost: 2650 },
    ],
    ap_bruiser: [
      { id: 3151, name: '兰德里的折磨', cost: 3100 },
      { id: 3111, name: '水银之靴', cost: 1100 },
      { id: 3116, name: '瑞莱的冰晶节杖', cost: 2600 },
      { id: 3157, name: '中娅沙漏', cost: 2900 },
      { id: 3146, name: '海克斯科技枪刃', cost: 3400 },
      { id: 3089, name: '灭世者的死亡之帽', cost: 3800 },
    ],
    ad_assassin: [
      { id: 3142, name: '幽梦之灵', cost: 2900 },
      { id: 3158, name: '明朗之靴', cost: 900 },
      { id: 3071, name: '黑色切割者', cost: 3100 },
      { id: 3814, name: '夜之锋刃', cost: 3100 },
      { id: 3036, name: '多米尼克领主的致意', cost: 2700 },
      { id: 3026, name: '守护天使', cost: 2400 },
    ],
    ad_bruiser: [
      { id: 3078, name: '三相之力', cost: 3733 },
      { id: 3047, name: '忍者足具', cost: 1100 },
      { id: 3071, name: '黑色切割者', cost: 3100 },
      { id: 3053, name: '斯特拉克的挑战护手', cost: 2600 },
      { id: 3143, name: '兰顿之兆', cost: 2900 },
      { id: 3026, name: '守护天使', cost: 2400 },
    ],
    adc_crit: [
      { id: 3031, name: '无尽之刃', cost: 3600 },
      { id: 3006, name: '狂战士胫甲', cost: 1100 },
      { id: 3087, name: '斯塔提克电刃', cost: 2600 },
      { id: 3094, name: '疾射火炮', cost: 2600 },
      { id: 3036, name: '多米尼克领主的致意', cost: 2700 },
      { id: 3072, name: '饮血剑', cost: 3700 },
    ],
    adc_onhit: [
      { id: 3153, name: '破败王者之刃', cost: 3400 },
      { id: 3006, name: '狂战士胫甲', cost: 1100 },
      { id: 3085, name: '卢安娜的飓风', cost: 2600 },
      { id: 3124, name: '鬼索的狂暴之刃', cost: 3600 },
      { id: 3091, name: '智慧末刃', cost: 2500 },
      { id: 3026, name: '守护天使', cost: 2400 },
    ],
    tank: [
      { id: 3068, name: '日炎斗篷', cost: 2900 },
      { id: 3111, name: '水银之靴', cost: 1100 },
      { id: 3110, name: '冰霜之心', cost: 2700 },
      { id: 3143, name: '兰顿之兆', cost: 2900 },
      { id: 3075, name: '荆棘之甲', cost: 2350 },
      { id: 3083, name: '狂徒铠甲', cost: 2850 },
    ],
    support_tank: [
      { id: 3190, name: '钢铁烈阳之匣', cost: 2200 },
      { id: 3158, name: '明朗之靴', cost: 900 },
      { id: 3109, name: '骑士之誓', cost: 2300 },
      { id: 3050, name: '基克的先驱', cost: 2250 },
      { id: 3143, name: '兰顿之兆', cost: 2900 },
      { id: 3026, name: '守护天使', cost: 2400 },
    ],
    support_enchanter: [
      { id: 3504, name: '炽热香炉', cost: 2300 },
      { id: 3158, name: '明朗之靴', cost: 900 },
      { id: 3107, name: '救赎', cost: 2100 },
      { id: 3222, name: '米凯尔的坩埚', cost: 2100 },
      { id: 3190, name: '钢铁烈阳之匣', cost: 2200 },
      { id: 3174, name: '雅典娜的邪恶圣杯', cost: 2100 },
    ],
  },
  PRE_MYTHIC: {
    ap_assassin: [
      { id: 3285, name: '卢登的回声', cost: 3200 },
      { id: 3020, name: '法师之靴', cost: 1100 },
      { id: 3165, name: '莫雷洛秘典', cost: 3000 },
      { id: 3157, name: '中娅沙漏', cost: 2900 },
      { id: 3089, name: '灭世者的死亡之帽', cost: 3600 },
      { id: 3135, name: '虚空之杖', cost: 2650 },
    ],
    ap_mage: [
      { id: 3285, name: '卢登的回声', cost: 3200 },
      { id: 3020, name: '法师之靴', cost: 1100 },
      { id: 3165, name: '莫雷洛秘典', cost: 3000 },
      { id: 3157, name: '中娅沙漏', cost: 2900 },
      { id: 3089, name: '灭世者的死亡之帽', cost: 3600 },
      { id: 3135, name: '虚空之杖', cost: 2650 },
    ],
    ap_bruiser: [
      { id: 3151, name: '兰德里的折磨', cost: 3100 },
      { id: 3111, name: '水银之靴', cost: 1100 },
      { id: 3116, name: '瑞莱的冰晶节杖', cost: 2600 },
      { id: 3157, name: '中娅沙漏', cost: 2900 },
      { id: 3146, name: '海克斯科技枪刃', cost: 3400 },
      { id: 3089, name: '灭世者的死亡之帽', cost: 3600 },
    ],
    ad_assassin: [
      { id: 3147, name: '德拉克萨的暮刃', cost: 2900 },
      { id: 3158, name: '明朗之靴', cost: 900 },
      { id: 3142, name: '幽梦之灵', cost: 2900 },
      { id: 3814, name: '夜之锋刃', cost: 2900 },
      { id: 3036, name: '多米尼克领主的致意', cost: 2800 },
      { id: 3026, name: '守护天使', cost: 2800 },
    ],
    ad_bruiser: [
      { id: 3078, name: '三相之力', cost: 3733 },
      { id: 3047, name: '忍者足具', cost: 1100 },
      { id: 3053, name: '斯特拉克的挑战护手', cost: 3200 },
      { id: 3071, name: '黑色切割者', cost: 3000 },
      { id: 3026, name: '守护天使', cost: 2800 },
      { id: 3143, name: '兰顿之兆', cost: 2900 },
    ],
    adc_crit: [
      { id: 3031, name: '无尽之刃', cost: 3400 },
      { id: 3006, name: '狂战士胫甲', cost: 1100 },
      { id: 3094, name: '疾射火炮', cost: 2600 },
      { id: 3046, name: '幻影之舞', cost: 2600 },
      { id: 3036, name: '多米尼克领主的致意', cost: 2800 },
      { id: 3072, name: '饮血剑', cost: 3500 },
    ],
    adc_onhit: [
      { id: 3153, name: '破败王者之刃', cost: 3300 },
      { id: 3006, name: '狂战士胫甲', cost: 1100 },
      { id: 3124, name: '鬼索的狂暴之刃', cost: 3100 },
      { id: 3085, name: '卢安娜的飓风', cost: 2600 },
      { id: 3091, name: '智慧末刃', cost: 2900 },
      { id: 3026, name: '守护天使', cost: 2800 },
    ],
    tank: [
      { id: 3068, name: '日炎斗篷', cost: 2750 },
      { id: 3111, name: '水银之靴', cost: 1100 },
      { id: 3075, name: '荆棘之甲', cost: 2900 },
      { id: 3143, name: '兰顿之兆', cost: 2900 },
      { id: 3065, name: '振奋盔甲', cost: 2800 },
      { id: 3083, name: '狂徒铠甲', cost: 2850 },
    ],
    support_tank: [
      { id: 3050, name: '基克的聚合', cost: 2250 },
      { id: 3158, name: '明朗之靴', cost: 900 },
      { id: 3109, name: '骑士之誓', cost: 2200 },
      { id: 3190, name: '钢铁烈阳之匣', cost: 2200 },
      { id: 3075, name: '荆棘之甲', cost: 2900 },
      { id: 3026, name: '守护天使', cost: 2800 },
    ],
    support_enchanter: [
      { id: 3174, name: '雅典娜的邪恶圣杯', cost: 2100 },
      { id: 3158, name: '明朗之靴', cost: 900 },
      { id: 3504, name: '炽热香炉', cost: 2300 },
      { id: 3107, name: '救赎', cost: 2100 },
      { id: 3222, name: '米凯尔的坩埚', cost: 2100 },
      { id: 3190, name: '钢铁烈阳之匣', cost: 2200 },
    ],
  },
  MYTHIC: {
    ap_assassin: [
      { id: 6655, name: '卢登的激荡（神话）', cost: 3200 },
      { id: 3020, name: '法师之靴', cost: 1100 },
      { id: 4645, name: '影焰', cost: 3000 },
      { id: 3157, name: '中娅沙漏', cost: 3000 },
      { id: 3089, name: '灭世者的死亡之帽', cost: 3600 },
      { id: 3135, name: '虚空之杖', cost: 2800 },
    ],
    ap_mage: [
      { id: 6653, name: '兰德里的苦楚（神话）', cost: 3200 },
      { id: 3020, name: '法师之靴', cost: 1100 },
      { id: 4645, name: '影焰', cost: 3000 },
      { id: 3157, name: '中娅沙漏', cost: 3000 },
      { id: 3089, name: '灭世者的死亡之帽', cost: 3600 },
      { id: 3135, name: '虚空之杖', cost: 2800 },
    ],
    ap_bruiser: [
      { id: 4633, name: '峡谷制造者（神话）', cost: 3200 },
      { id: 3111, name: '水银之靴', cost: 1100 },
      { id: 3157, name: '中娅沙漏', cost: 3000 },
      { id: 3089, name: '灭世者的死亡之帽', cost: 3600 },
      { id: 3102, name: '女妖面纱', cost: 2600 },
      { id: 3135, name: '虚空之杖', cost: 2800 },
    ],
    ad_assassin: [
      { id: 6692, name: '星蚀（神话）', cost: 3100 },
      { id: 3158, name: '明朗之靴', cost: 950 },
      { id: 3142, name: '幽梦之灵', cost: 3100 },
      { id: 3814, name: '夜之锋刃', cost: 2900 },
      { id: 6694, name: '赛瑞尔达的怨恨', cost: 3200 },
      { id: 3026, name: '守护天使', cost: 3000 },
    ],
    ad_bruiser: [
      { id: 6630, name: '渴血战斧（神话）', cost: 3200 },
      { id: 3047, name: '铁板靴', cost: 1100 },
      { id: 3071, name: '黑色切割者', cost: 3100 },
      { id: 3053, name: '斯特拉克的挑战护手', cost: 3000 },
      { id: 6333, name: '死亡之舞', cost: 3300 },
      { id: 3026, name: '守护天使', cost: 3000 },
    ],
    adc_crit: [
      { id: 6671, name: '狂风之力（神话）', cost: 3400 },
      { id: 3006, name: '狂战士胫甲', cost: 1100 },
      { id: 3031, name: '无尽之刃', cost: 3400 },
      { id: 3036, name: '多米尼克领主的致意', cost: 3000 },
      { id: 3046, name: '幻影之舞', cost: 2800 },
      { id: 3072, name: '饮血剑', cost: 3400 },
    ],
    adc_onhit: [
      { id: 6672, name: '海妖杀手', cost: 3000 },
      { id: 3006, name: '狂战士胫甲', cost: 1100 },
      { id: 3153, name: '破败王者之刃', cost: 3300 },
      { id: 3124, name: '鬼索的狂暴之刃（神话）', cost: 3200 },
      { id: 3091, name: '智慧末刃', cost: 3200 },
      { id: 3026, name: '守护天使', cost: 3000 },
    ],
    tank: [
      { id: 3068, name: '日炎圣盾', cost: 2700 },
      { id: 3111, name: '水银之靴', cost: 1100 },
      { id: 3075, name: '荆棘之甲', cost: 2700 },
      { id: 3143, name: '兰顿之兆', cost: 2700 },
      { id: 4401, name: '自然之力', cost: 2800 },
      { id: 3083, name: '狂徒铠甲', cost: 3000 },
    ],
    support_tank: [
      { id: 3190, name: '钢铁烈阳之匣（神话）', cost: 2300 },
      { id: 3158, name: '明朗之靴', cost: 950 },
      { id: 3050, name: '基克的聚合', cost: 2200 },
      { id: 3109, name: '骑士之誓', cost: 2200 },
      { id: 3075, name: '荆棘之甲', cost: 2700 },
      { id: 3026, name: '守护天使', cost: 3000 },
    ],
    support_enchanter: [
      { id: 6617, name: '月石再生器（神话）', cost: 2300 },
      { id: 3158, name: '明朗之靴', cost: 950 },
      { id: 3504, name: '炽热香炉', cost: 2300 },
      { id: 3107, name: '救赎', cost: 2300 },
      { id: 3222, name: '米凯尔的祝福', cost: 2300 },
      { id: 6616, name: '流水法杖', cost: 2300 },
    ],
  },
  MODERN: ITEM_BUILDS,
};

// 按时代与定位区分的真实出门装（全部经 Riot 对应历史版本 item.json 校验，严格 350~450g 召唤师峡谷出门装）
const ERA_STARTERS = {
  CLASSIC: {
    SUP_TANK: { id: 3302, name: '圣物之盾', cost: 350, kind: 'starter' },
    SUP_ENCH: { id: 3303, name: '窃法之刃', cost: 350, kind: 'starter' },
    JUG_AD: { id: 1041, name: '猎人的宽刃刀', cost: 350, kind: 'starter' },
    JUG_AP: { id: 1039, name: '猎人的护身符', cost: 350, kind: 'starter' },
    ap: { id: 1056, name: '多兰之戒', cost: 400, kind: 'starter' },
    tank: { id: 1054, name: '多兰之盾', cost: 450, kind: 'starter' },
    ad: { id: 1055, name: '多兰之刃', cost: 450, kind: 'starter' },
  },
  PRE_MYTHIC: {
    SUP_TANK: { id: 3858, name: '圣物之盾', cost: 400, kind: 'starter' },
    SUP_ENCH: { id: 3850, name: '窃法之刃', cost: 400, kind: 'starter' },
    JUG_AD: { id: 1041, name: '猎人的宽刃刀', cost: 350, kind: 'starter' },
    JUG_AP: { id: 1039, name: '猎人的护身符', cost: 350, kind: 'starter' },
    ap: { id: 1056, name: '多兰之戒', cost: 400, kind: 'starter' },
    tank: { id: 1054, name: '多兰之盾', cost: 450, kind: 'starter' },
    ad: { id: 1055, name: '多兰之刃', cost: 450, kind: 'starter' },
  },
  MYTHIC: {
    SUP_TANK: { id: 3858, name: '圣物之盾', cost: 400, kind: 'starter' },
    SUP_ENCH: { id: 3850, name: '窃法之刃', cost: 400, kind: 'starter' },
    JUG_AD: { id: 1101, name: '焰爪猫幼崽', cost: 450, kind: 'starter' },
    JUG_AP: { id: 1102, name: '风行狐幼体', cost: 450, kind: 'starter' },
    JUG_TANK: { id: 1103, name: '踏苔蜥幼苗', cost: 450, kind: 'starter' },
    ap: { id: 1056, name: '多兰之戒', cost: 400, kind: 'starter' },
    tank: { id: 1054, name: '多兰之盾', cost: 450, kind: 'starter' },
    ad: { id: 1055, name: '多兰之刃', cost: 450, kind: 'starter' },
  },
  MODERN: {
    SUP_TANK: { id: 3865, name: '云游图鉴', cost: 400, kind: 'starter' },
    SUP_ENCH: { id: 3865, name: '云游图鉴', cost: 400, kind: 'starter' },
    JUG_AD: { id: 1101, name: '焰爪猫幼崽', cost: 450, kind: 'starter' },
    JUG_AP: { id: 1102, name: '风行狐幼体', cost: 450, kind: 'starter' },
    JUG_TANK: { id: 1103, name: '踏苔蜥幼苗', cost: 450, kind: 'starter' },
    ap: { id: 1056, name: '多兰之戒', cost: 400, kind: 'starter' },
    tank: { id: 1054, name: '多兰之盾', cost: 450, kind: 'starter' },
    ad: { id: 1055, name: '多兰之刃', cost: 450, kind: 'starter' },
  },
};

// 通用消耗品与基础草鞋
const BASIC_BOOTS = { id: 1001, name: '速度之靴', cost: 300, kind: 'component' };
const ITEM_REFILLABLE = { id: 2031, name: '复用型药水', cost: 150, kind: 'consumable' };
const ITEM_HP_POT = { id: 2003, name: '生命药水', cost: 50, kind: 'consumable' };
const ITEM_CONTROL_WARD = { id: 2055, name: '控制守卫', cost: 75, kind: 'consumable' };

// 按时代区分的散件池（老版本用 和谐圣杯/幽魂面具/黄叉狂热/战锤/巨人腰带/锁子甲；绝不出现跨时代新散件！）
const CLASSIC_COMPONENTS = {
  ap_assassin: [
    { id: 1058, name: '无用大棒', cost: 1250 },
    { id: 3108, name: '恶魔法典', cost: 900 },
    { id: 1026, name: '爆裂魔杖', cost: 850 },
    { id: 1052, name: '增幅典籍', cost: 435 },
  ],
  ap_mage: [
    { id: 3028, name: '和谐圣杯', cost: 800 },
    { id: 3108, name: '恶魔法典', cost: 900 },
    { id: 1026, name: '爆裂魔杖', cost: 850 },
    { id: 1052, name: '增幅典籍', cost: 435 },
  ],
  ap_bruiser: [
    { id: 3136, name: '幽魂面具（小面具）', cost: 1500 },
    { id: 1026, name: '爆裂魔杖', cost: 850 },
    { id: 1011, name: '巨人腰带', cost: 1000 },
    { id: 1028, name: '红水晶', cost: 400 },
  ],
  ad_assassin: [
    { id: 3134, name: '锯齿短匕', cost: 1100 },
    { id: 3133, name: '考尔菲德的战锤', cost: 1100 },
    { id: 1037, name: '十字镐', cost: 875 },
    { id: 1036, name: '长剑', cost: 350 },
  ],
  ad_bruiser: [
    { id: 3044, name: '净蚀', cost: 1250 },
    { id: 3057, name: '耀光', cost: 1050 },
    { id: 1037, name: '十字镐', cost: 875 },
    { id: 1028, name: '红水晶', cost: 400 },
  ],
  adc_crit: [
    { id: 1038, name: '暴风之剑', cost: 1300 },
    { id: 3086, name: '狂热（黄叉）', cost: 1300 },
    { id: 1037, name: '十字镐', cost: 875 },
    { id: 1036, name: '长剑', cost: 350 },
  ],
  adc_onhit: [
    { id: 3086, name: '狂热（黄叉）', cost: 1300 },
    { id: 1037, name: '十字镐', cost: 875 },
    { id: 1036, name: '长剑', cost: 350 },
  ],
  tank: [
    { id: 1011, name: '巨人腰带', cost: 1000 },
    { id: 1031, name: '锁子甲', cost: 800 },
    { id: 1057, name: '负极斗篷', cost: 720 },
    { id: 1028, name: '红水晶', cost: 400 },
  ],
  support_tank: [
    { id: 3067, name: '燃烧宝石', cost: 800 },
    { id: 1031, name: '锁子甲', cost: 800 },
    { id: 1028, name: '红水晶', cost: 400 },
  ],
  support_enchanter: [
    { id: 3028, name: '和谐圣杯', cost: 800 },
    { id: 3114, name: '禁忌雕像', cost: 800 },
    { id: 1004, name: '仙女护符', cost: 125 },
  ],
};

const COMPONENT_POOLS = {
  ap_assassin: [
    { id: 3802, name: '遗失的章节', cost: 1200 },
    { id: 1058, name: '无用大棒', cost: 1200 },
    { id: 3108, name: '恶魔法典', cost: 850 },
    { id: 1026, name: '爆裂魔杖', cost: 850 },
    { id: 1052, name: '增幅典籍', cost: 400 },
  ],
  ap_mage: [
    { id: 3802, name: '遗失的章节', cost: 1200 },
    { id: 1026, name: '爆裂魔杖', cost: 850 },
    { id: 3108, name: '恶魔法典', cost: 850 },
    { id: 1052, name: '增幅典籍', cost: 400 },
    { id: 1028, name: '红水晶', cost: 400 },
  ],
  ap_bruiser: [
    { id: 3145, name: '海克斯科技发电机', cost: 1100 },
    { id: 1026, name: '爆裂魔杖', cost: 850 },
    { id: 3067, name: '燃烧宝石', cost: 800 },
    { id: 1052, name: '增幅典籍', cost: 400 },
    { id: 1028, name: '红水晶', cost: 400 },
  ],
  ad_assassin: [
    { id: 3134, name: '锯齿短匕', cost: 1000 },
    { id: 1037, name: '十字镐', cost: 875 },
    { id: 1036, name: '长剑', cost: 350 },
  ],
  ad_bruiser: [
    { id: 3044, name: '净蚀', cost: 1100 },
    { id: 3057, name: '耀光', cost: 900 },
    { id: 1037, name: '十字镐', cost: 875 },
    { id: 1028, name: '红水晶', cost: 400 },
    { id: 1036, name: '长剑', cost: 350 },
  ],
  adc_crit: [
    { id: 1038, name: '暴风之剑', cost: 1300 },
    { id: 1037, name: '十字镐', cost: 875 },
    { id: 1018, name: '灵巧披风', cost: 600 },
    { id: 1036, name: '长剑', cost: 350 },
    { id: 1042, name: '短剑', cost: 250 },
  ],
  adc_onhit: [
    { id: 1037, name: '十字镐', cost: 875 },
    { id: 1036, name: '长剑', cost: 350 },
    { id: 1042, name: '短剑', cost: 250 },
  ],
  tank: [
    { id: 6660, name: '斑比的熔渣', cost: 900 },
    { id: 3067, name: '燃烧宝石', cost: 800 },
    { id: 1028, name: '红水晶', cost: 400 },
    { id: 1033, name: '抗魔斗篷', cost: 400 },
    { id: 1029, name: '布甲', cost: 300 },
  ],
  support_tank: [
    { id: 3067, name: '燃烧宝石', cost: 800 },
    { id: 1031, name: '锁子甲', cost: 800 },
    { id: 1028, name: '红水晶', cost: 400 },
    { id: 1033, name: '抗魔斗篷', cost: 400 },
    { id: 1029, name: '布甲', cost: 300 },
  ],
  support_enchanter: [
    { id: 3067, name: '燃烧宝石', cost: 800 },
    { id: 3114, name: '禁忌雕像', cost: 600 },
    { id: 1052, name: '增幅典籍', cost: 400 },
    { id: 1004, name: '仙女护符', cost: 200 },
  ],
};

function resolveComponentPool(era, profile) {
  if (era === 'CLASSIC') return CLASSIC_COMPONENTS[profile] || CLASSIC_COMPONENTS.ap_mage;
  if (era === 'PRE_MYTHIC') {
    if (profile === 'adc_crit') return [{ id: 1038, name: '暴风之剑', cost: 1300 }, { id: 3086, name: '狂热（黄叉）', cost: 1400 }, { id: 1037, name: '十字镐', cost: 875 }];
    if (profile === 'ap_bruiser') return [{ id: 1026, name: '爆裂魔杖', cost: 850 }, { id: 1011, name: '巨人腰带', cost: 1000 }, { id: 3067, name: '燃烧宝石', cost: 800 }];
    if (profile === 'tank') return [{ id: 1011, name: '巨人腰带', cost: 1000 }, { id: 3067, name: '燃烧宝石', cost: 800 }, { id: 1028, name: '红水晶', cost: 400 }];
    return COMPONENT_POOLS[profile] || COMPONENT_POOLS.ap_mage;
  }
  if (era === 'MYTHIC' && profile === 'adc_crit') {
    return [{ id: 6670, name: '正午箭袋', cost: 1300 }, { id: 1038, name: '暴风之剑', cost: 1300 }, { id: 1037, name: '十字镐', cost: 875 }, { id: 1018, name: '灵巧披风', cost: 600 }];
  }
  return COMPONENT_POOLS[profile] || COMPONENT_POOLS.ap_mage;
}

function resolveStarterItem(player, profile, era = 'MODERN') {
  const map = ERA_STARTERS[era] || ERA_STARTERS.MODERN;
  if (player?.role === 'SUP') {
    return (profile === 'support_tank' || profile === 'tank') ? map.SUP_TANK : map.SUP_ENCH;
  }
  if (player?.role === 'JUG') {
    if (profile === 'tank' && map.JUG_TANK) return map.JUG_TANK;
    if (profile.startsWith('ap_') || profile === 'tank') return map.JUG_AP;
    return map.JUG_AD;
  }
  if (profile.startsWith('ap_')) return map.ap;
  if (profile === 'tank') return map.tank;
  return map.ad;
}

/**
 * 根据选手当前总经济、英雄真实出装流派与当前赛季年代，动态计算完整 6 格装备栏（成装 + 时代散件 + 草鞋 + 时代出门装 + 真眼/药水）
 */
export function computePlayerItems(player, seasonNum = 15) {
  const era = resolveItemEra(seasonNum);
  const cdn = ITEM_CDN_BY_ERA[era] || ITEM_CDN_BY_ERA.MODERN;
  const profile = resolveBuildProfile(player);
  const eraBuilds = ERA_ITEM_BUILDS[era] || ITEM_BUILDS;
  const build = eraBuilds[profile] || eraBuilds.ap_mage || ITEM_BUILDS.ap_mage;
  const totalGold = Math.max(500, Number(player.gold) || 500);
  const starter = resolveStarterItem(player, profile, era);

  // 先按成装预算计算已合成的核心大件与二级鞋
  let budget = Math.max(0, totalGold - starter.cost);
  const completed = [];
  for (const it of build) {
    if (budget >= it.cost) {
      budget -= it.cost;
      completed.push({ ...it, kind: 'completed', isCompleted: true, icon: `${cdn}${it.id}.png` });
    } else {
      break;
    }
  }

  const owned = [...completed];
  const hasTier2Boots = completed.length >= 2;

  // 若尚未满 6 格，按真实赛场习惯填充：基础草鞋 → 下一件核心装的时代散件 → 时代出门装 → 控制守卫(真眼) → 药水
  if (owned.length < 6 && !hasTier2Boots && budget >= BASIC_BOOTS.cost) {
    budget -= BASIC_BOOTS.cost;
    owned.push({ ...BASIC_BOOTS, isCompleted: false, icon: `${cdn}${BASIC_BOOTS.id}.png` });
  }

  const pool = resolveComponentPool(era, profile);
  let compCount = 0;
  for (const comp of pool) {
    if (owned.length >= 5 || compCount >= 2) break;
    if (budget >= comp.cost) {
      budget -= comp.cost;
      owned.push({ ...comp, kind: 'component', isCompleted: false, icon: `${cdn}${comp.id}.png` });
      compCount++;
    }
  }

  // 前中期（成装<=3）保留时代出门装（多兰/上古钱币/窃法之刃/云游图鉴/宽刃刀/打野蛋）
  if (owned.length < 6 && completed.length <= 3) {
    owned.push({ ...starter, isCompleted: false, icon: `${cdn}${starter.id}.png` });
  }

  // 有空位且留有余钱时补真眼（控制守卫）
  if (owned.length < 6 && budget >= ITEM_CONTROL_WARD.cost) {
    budget -= ITEM_CONTROL_WARD.cost;
    owned.push({ ...ITEM_CONTROL_WARD, isCompleted: false, icon: `${cdn}${ITEM_CONTROL_WARD.id}.png` });
  }

  // 前中期留有空位时补复用型药水或红药
  if (owned.length < 6 && completed.length <= 2) {
    if (budget >= ITEM_REFILLABLE.cost) {
      budget -= ITEM_REFILLABLE.cost;
      owned.push({ ...ITEM_REFILLABLE, isCompleted: false, icon: `${cdn}${ITEM_REFILLABLE.id}.png` });
    } else if (budget >= ITEM_HP_POT.cost || totalGold <= 600) {
      owned.push({ ...ITEM_HP_POT, isCompleted: false, icon: `${cdn}${ITEM_HP_POT.id}.png` });
    }
  }

  return owned.slice(0, 6);
}

/**
 * 检测某一方阵容激活的所有经典 Combo 羁绊
 */
export function detectTeamCombos(players = []) {
  const ids = new Set(players.map((p) => p.champId).filter(Boolean));
  return CLASSIC_COMBOS.filter((c) => c.match(ids));
}

// 全 172 英雄真实 [前期(0-10m), 中期(12-25m), 后期(28m+)] 三段发力曲线（-3 ~ +3）
export const CHAMPION_POWER_CURVES = {
  Renekton: [3, 1, -2], Elise: [3, 1, -3], LeeSin: [3, 2, -2], Draven: [3, 1, -2],
  Kalista: [3, 1, -2], Pantheon: [3, 1, -2], RekSai: [3, 1, -2], Nidalee: [3, 2, -2],
  Jayce: [3, 2, -1], Lucian: [3, 2, -1], Leblanc: [3, 2, -2], XinZhao: [3, 1, -2],
  Olaf: [3, 1, -2], Darius: [3, 1, -1], Pyke: [3, 1, -3], Karma: [3, 1, -2],
  Heimerdinger: [3, 1, -2], Warwick: [3, 1, -2], Talon: [2, 2, -2], Shaco: [3, 1, -2],
  Quinn: [3, 1, -2], Kled: [3, 2, -2], Trundle: [2, 2, -1], Volibear: [2, 2, -1],
  Udyr: [2, 2, -1], Sett: [2, 2, -1], Blitzcrank: [2, 1, -1], Leona: [2, 2, -1],
  Nautilus: [2, 2, -1], Thresh: [2, 2, 0], Alistar: [1, 2, 1], Rell: [1, 2, 1],
  Braum: [1, 2, 1], Rakan: [1, 2, 1], Renata: [0, 2, 2], TahmKench: [2, 1, 0],
  JarvanIV: [2, 2, -1], Vi: [1, 3, 0], Sejuani: [1, 2, 0], Maokai: [1, 2, 1],
  Gragas: [1, 2, 0], Rumble: [2, 3, 0], Aatrox: [1, 3, 0], Poppy: [2, 2, 0],
  Skarner: [1, 2, 1], MonkeyKing: [1, 3, 0], Hecarim: [1, 2, -1], Nocturne: [1, 3, -1],
  Khazix: [1, 2, -1], Rengar: [1, 2, -1], Graves: [1, 2, 1], Viego: [1, 2, 1],
  Kindred: [1, 2, 3], Lillia: [0, 2, 2], Ivern: [1, 2, 1], Zac: [0, 2, 2],
  Amumu: [0, 2, 1], Nunu: [2, 1, -2], Rammus: [0, 2, 1], Shyvana: [0, 2, 1],
  Briar: [1, 2, -1], Naafiri: [1, 2, -1], Kayn: [-1, 2, 2], Ekko: [0, 2, 2],
  Evelynn: [-1, 2, 1], Fiddlesticks: [0, 3, 1], Diana: [0, 2, 1],
  Gnar: [1, 2, 1], Kennen: [1, 2, 1], Mordekaiser: [1, 2, 0], Illaoi: [1, 2, -1],
  Urgot: [1, 2, 0], Shen: [1, 2, 0], Garen: [1, 2, 0], DrMundo: [-1, 1, 2],
  Malphite: [0, 2, 2], Chogath: [0, 1, 2], Ornn: [-1, 2, 3], Sion: [-1, 1, 2],
  KSante: [-1, 2, 2], Ambessa: [0, 2, 2], Zaahen: [0, 2, 2], Yorick: [0, 2, 1],
  Singed: [-1, 2, 1], Tryndamere: [0, 2, 2], Riven: [1, 2, 0], Irelia: [2, 2, -1],
  Fiora: [-1, 2, 3], Jax: [-1, 2, 3], Camille: [-1, 2, 3], Gwen: [-2, 1, 3],
  Gangplank: [-1, 2, 3], Kayle: [-3, 0, 3], Nasus: [-3, 2, 2],
  Zed: [1, 2, -1], Qiyana: [1, 3, -1], Fizz: [0, 2, -1], Katarina: [-1, 2, 0],
  Akali: [0, 3, 1], Akshan: [2, 2, -1], Ahri: [1, 2, 0], Lissandra: [1, 2, 0],
  Galio: [1, 2, 0], TwistedFate: [1, 2, 0], Taliyah: [1, 2, 1], Neeko: [2, 2, -1],
  Annie: [1, 2, 0], Zoe: [2, 2, -1], Vex: [1, 2, 0], Sylas: [0, 3, 1],
  Yone: [-2, 2, 3], Yasuo: [-1, 2, 2], Orianna: [0, 2, 2], Syndra: [1, 2, 2],
  Viktor: [-1, 2, 3], Azir: [-1, 2, 3], Ryze: [-1, 2, 2], Cassiopeia: [-1, 2, 3],
  Anivia: [-1, 2, 2], Kassadin: [-3, 1, 3], Vladimir: [-2, 1, 3], Veigar: [-2, 1, 3],
  AurelionSol: [-2, 1, 3], Karthus: [-1, 2, 3], Malzahar: [0, 2, 1], Brand: [1, 2, 1],
  Lux: [1, 2, 0], Xerath: [1, 2, 1], Velkoz: [1, 2, 1], Ziggs: [1, 2, 1],
  Swain: [0, 2, 1], Hwei: [0, 2, 2], Aurora: [0, 2, 2], Mel: [0, 2, 2],
  Corki: [-1, 2, 2],
  Caitlyn: [3, 0, 2], Varus: [2, 2, 0], Ashe: [2, 2, 0], MissFortune: [2, 2, 0],
  Jhin: [1, 2, 1], Ezreal: [1, 3, 1], Samira: [1, 2, 0], Nilah: [-1, 2, 2],
  Tristana: [2, 1, 2], Xayah: [-1, 2, 2], Kaisa: [-1, 2, 3], Yunara: [0, 2, 2],
  Jinx: [-2, 1, 3], KogMaw: [-2, 1, 3], Twitch: [-2, 1, 3], Aphelios: [-2, 1, 3],
  Zeri: [-2, 1, 3], Sivir: [-2, 1, 3], Vayne: [-2, 1, 3], Senna: [-2, 1, 3],
  Smolder: [-3, 0, 3],
  Nami: [2, 1, 0], Zyra: [2, 1, -1], Morgana: [1, 1, 0], Janna: [0, 1, 2],
  Lulu: [0, 1, 2], Soraka: [1, 1, 2], Sona: [-2, 1, 3], Yuumi: [-2, 1, 3],
  Milio: [-1, 1, 3], Seraphine: [-1, 2, 3], Bard: [1, 2, 1], Taric: [-1, 2, 2],
  Zilean: [-1, 2, 3], Teemo: [2, 1, -1], MasterYi: [-2, 1, 3], Belveth: [-1, 2, 3],
};

export function getChampionPowerCurve(champOrId) {
  if (champOrId && typeof champOrId === 'object') {
    if (Array.isArray(champOrId.champPowerCurve) && champOrId.champPowerCurve.length === 3) return champOrId.champPowerCurve;
    if (Array.isArray(champOrId.powerCurve) && champOrId.powerCurve.length === 3) return champOrId.powerCurve;
    const id = champOrId.champId || champOrId.id;
    if (id && CHAMPION_POWER_CURVES[id]) return CHAMPION_POWER_CURVES[id];
  } else if (typeof champOrId === 'string' && CHAMPION_POWER_CURVES[champOrId]) {
    return CHAMPION_POWER_CURVES[champOrId];
  }
  return [0, 1, 0];
}

/**
 * 评估五人阵容在指定阶段（stageGroup 0=大前期, 1=中前期, 2=大龙中期, 3=决胜大后期）的真实发力期曲线
 */
export function evaluateTeamPowerCurve(players = [], stageGroup = 0) {
  const list = Array.isArray(players) ? players : [];
  if (!list.length) {
    return { phaseBonus: 0, earlySum: 0, midSum: 0, lateSum: 0, earlyStrongCount: 0, lateCarryCount: 0, profileLabel: '均衡曲线阵' };
  }
  let earlySum = 0;
  let midSum = 0;
  let lateSum = 0;
  let earlyStrongCount = 0;
  let lateCarryCount = 0;
  for (const p of list) {
    const [e, m, l] = getChampionPowerCurve(p);
    earlySum += e;
    midSum += m;
    lateSum += l;
    if (e >= 2) earlyStrongCount++;
    if (l >= 3 || (e <= -2 && l >= 2)) lateCarryCount++;
  }

  let rawStageScore = 0;
  if (stageGroup <= 0) {
    rawStageScore = earlySum;
  } else if (stageGroup === 1) {
    rawStageScore = earlySum * 0.4 + midSum * 0.6;
  } else if (stageGroup === 2) {
    rawStageScore = midSum * 0.55 + lateSum * 0.45;
  } else {
    rawStageScore = lateSum;
  }

  // 相对基准居中，使大前期三核后期阵真有前期弱势期(-6~-8)，真前期怪阵大后期会掉队(-4~-6)
  const baseline = stageGroup === 1 ? 6.5 : stageGroup === 2 ? 6.0 : 1.0;
  const phaseBonus = Number(Math.max(-8.0, Math.min(8.0, (rawStageScore - baseline) * 0.68)).toFixed(2));

  let profileLabel = '均衡发力阵';
  if (earlySum - lateSum >= 7) profileLabel = '前中期提速爆发阵';
  else if (lateSum - earlySum >= 8) profileLabel = '中后期大核发育阵';
  else if (midSum >= 10) profileLabel = '中期团战强势阵';

  return {
    phaseBonus,
    earlySum,
    midSum,
    lateSum,
    earlyStrongCount,
    lateCarryCount,
    profileLabel,
  };
}

// 纯坦克 / 护阵大肉名单（低击杀抢头率、低输出倍率、高承伤倍率、极低 1v1 对线单杀威胁——彻底告别「奥恩10头5万伤」「加里奥单杀奎桑提」）
const PURE_TANK_IDS = new Set([
  'Ornn', 'Sion', 'Maokai', 'Sejuani', 'Skarner', 'Malphite', 'Chogath', 'Shen', 'Poppy',
  'Zac', 'Amumu', 'Rammus', 'DrMundo', 'TahmKench', 'KSante', 'Galio', 'Nunu',
]);

// 工具人中单/功能位（偏支援控制、低抢头/中低输出）
const UTILITY_MAGE_IDS = new Set([
  'Lissandra', 'TwistedFate', 'Karma', 'Zilean', 'Seraphine', 'Malzahar', 'Morgana', 'Ivern',
]);

// 高爆发单挑手 / 线霸（更容易在 1v1 对位中打出零助攻单杀）
const HIGH_DUEL_THREAT_IDS = new Set([
  'Fiora', 'Jax', 'Irelia', 'Renekton', 'Darius', 'Camille', 'Riven', 'Aatrox', 'Gwen', 'Sylas',
  'Zed', 'Talon', 'Qiyana', 'Jayce', 'Akali', 'Leblanc', 'Fizz', 'Katarina', 'Yone', 'Yasuo',
  'Pantheon', 'Olaf', 'Kled', 'Sett', 'Tryndamere', 'Lucian', 'Draven', 'Kalista', 'Tristana',
  'Vayne', 'Akshan', 'LeeSin', 'Khazix', 'Rengar', 'Elise', 'Nidalee', 'Pyke', 'Naafiri', 'Ambessa',
]);

// 英雄专属视野机制加成（艾希E、稻草人被动、大树树苗、派克/赛娜排眼刀、巴德游走、提莫蘑菇、盲僧摸眼等）
const CHAMPION_VISION_BONUS = {
  Fiddlesticks: 0.48,
  Ashe: 0.42,
  Pyke: 0.38,
  Bard: 0.34,
  Maokai: 0.30,
  Teemo: 0.28,
  Senna: 0.26,
  Zyra: 0.24,
  LeeSin: 0.22,
  Kalista: 0.22,
  TwistedFate: 0.20,
  Nidalee: 0.18,
  Jhin: 0.16,
  RekSai: 0.16,
  Shaco: 0.16,
  Caitlyn: 0.12,
};

/**
 * 获取英雄真实局内战斗画像（击杀权重 / 助攻权重 / 伤害倍率 / 承伤倍率 / 单杀威胁度 / 视野加成）
 */
export function getChampionCombatRoleProfile(playerOrChampId, roleHint = '') {
  const champId = typeof playerOrChampId === 'string' ? playerOrChampId : (playerOrChampId?.champId || playerOrChampId?.id || '');
  const role = roleHint || (typeof playerOrChampId === 'object' ? playerOrChampId?.role : '') || 'MID';
  const build = resolveBuildProfile({ champId, role, champArchetype: playerOrChampId?.champArchetype });
  const visionBonus = CHAMPION_VISION_BONUS[champId] || 0;

  if (role === 'SUP' || build === 'support_tank' || build === 'support_enchanter') {
    const isTankSup = build === 'support_tank' || PURE_TANK_IDS.has(champId);
    return {
      combatClass: isTankSup ? 'support_tank' : 'support_enchanter',
      killWeight: champId === 'Pyke' ? 0.65 : isTankSup ? 0.14 : 0.16,
      assistWeight: isTankSup ? 1.85 : 1.92,
      dmgMult: champId === 'Pyke' || champId === 'Zyra' || champId === 'Brand' || champId === 'Senna' ? 0.68 : isTankSup ? 0.34 : 0.38,
      takenMult: isTankSup ? 1.28 : 0.65,
      soloKillThreat: champId === 'Pyke' ? 0.55 : 0.08,
      visionBonus,
    };
  }

  if (PURE_TANK_IDS.has(champId) || build === 'tank') {
    return {
      combatClass: 'pure_tank',
      killWeight: 0.36,
      assistWeight: 1.48,
      dmgMult: 0.48,
      takenMult: 1.56,
      soloKillThreat: 0.16,
      visionBonus,
    };
  }

  if (UTILITY_MAGE_IDS.has(champId)) {
    return {
      combatClass: 'utility_mage',
      killWeight: 0.72,
      assistWeight: 1.38,
      dmgMult: 0.78,
      takenMult: 0.88,
      soloKillThreat: 0.42,
      visionBonus,
    };
  }

  if (build === 'adc_crit' || build === 'adc_onhit') {
    return {
      combatClass: 'marksman',
      killWeight: 1.42,
      assistWeight: 0.92,
      dmgMult: 1.34,
      takenMult: 0.62,
      soloKillThreat: HIGH_DUEL_THREAT_IDS.has(champId) ? 0.84 : 0.62,
      visionBonus,
    };
  }

  if (build === 'ad_assassin' || build === 'ap_assassin') {
    return {
      combatClass: 'assassin',
      killWeight: 1.36,
      assistWeight: 0.86,
      dmgMult: 1.14,
      takenMult: 0.78,
      soloKillThreat: 0.98,
      visionBonus,
    };
  }

  if (build === 'ad_bruiser' || build === 'ap_bruiser') {
    const isDuelist = HIGH_DUEL_THREAT_IDS.has(champId);
    return {
      combatClass: 'bruiser',
      killWeight: isDuelist ? 1.02 : 0.88,
      assistWeight: 1.08,
      dmgMult: isDuelist ? 1.02 : 0.90,
      takenMult: 1.20,
      soloKillThreat: isDuelist ? 0.96 : 0.72,
      visionBonus,
    };
  }

  // carry_mage (ap_mage)
  return {
    combatClass: 'carry_mage',
    killWeight: 1.20,
    assistWeight: 1.02,
    dmgMult: 1.24,
    takenMult: 0.72,
    soloKillThreat: HIGH_DUEL_THREAT_IDS.has(champId) ? 0.88 : 0.70,
    visionBonus,
  };
}

/**
 * 计算全要素战力明细（版本 T0/T1/T2/T3 梯度 + 数值怪 + 羁绊 + 英雄三段发力曲线 + 符文 + 召唤师技能 + 装备成型）
 */
export function evaluateTeamTacticalBonus({
  team,
  enemyTeam = null,
  nodeIndex = 0,
  stageGroup = null,
  choiceId,
  opChampIds = [],
  t1ChampIds = [],
  t3ChampIds = [],
  loadouts = {},
  seasonNum = 15,
}) {
  const opSet = new Set(opChampIds);
  const t1Set = new Set(t1ChampIds);
  const t3Set = new Set(t3ChampIds);
  const players = team.players || [];
  const sg = Number.isInteger(stageGroup) ? stageGroup : Math.min(3, Math.floor((Number(nodeIndex) || 0) / 3));
  let bonus = 0;
  const tags = [];

  // 1. 版本四级梯度（T0/OP +1.9、T1 +0.85、T2 0、T3冷门 -0.7 除非绝活）与数值怪红利
  let t0Count = 0;
  let t1Count = 0;
  let t3Count = 0;
  let monsterCount = 0;
  let engageCount = 0;
  let hyperCount = 0;
  let pokeCount = 0;
  let completedItems = 0;

  for (const p of players) {
    if (opSet.has(p.champId)) {
      t0Count++;
    } else if (t1Set.has(p.champId)) {
      t1Count++;
    } else if (t3Set.has(p.champId) && (Number(p.proficiency) || 80) < 92) {
      t3Count++;
    }
    if (STAT_MONSTER_IDS.has(p.champId)) monsterCount++;
    if (p.champArchetype === 'engage') engageCount++;
    if (p.champArchetype === 'hypercarry') hyperCount++;
    if (p.champArchetype === 'poke') pokeCount++;
    const items = p.isProtagonist && Array.isArray(p.items) ? p.items : computePlayerItems(p, seasonNum);
    // 仅统计已合成的核心大件/二级鞋数量（散件、药水、真眼不虚增成装战力）
    completedItems += items.filter((it) => it.isCompleted).length;
  }

  if (t0Count > 0) {
    const b = Math.min(5.2, t0Count * 1.9);
    bonus += b;
    tags.push(`版本T0×${t0Count} (+${b.toFixed(1)})`);
  }
  if (t1Count > 0) {
    const b = Math.min(2.6, t1Count * 0.85);
    bonus += b;
    tags.push(`版本T1×${t1Count} (+${b.toFixed(1)})`);
  }
  if (t3Count > 0) {
    const pPen = Math.min(2.1, t3Count * 0.7);
    bonus -= pPen;
    tags.push(`⚠️冷门T3×${t3Count} (-${pPen.toFixed(1)})`);
  }
  if (monsterCount > 0) {
    bonus += Math.min(3, monsterCount * 0.8);
  }

  // 2. 经典 Combo 羁绊 + 对位克制联动（严格按 4 大阶段 stageGroup 激活）
  const combos = detectTeamCombos(players);
  for (const cb of combos) {
    const activeNow =
      cb.phase === 'ALL' ||
      (cb.phase === 'EARLY' && sg === 0) ||
      (cb.phase === 'MID' && sg >= 1 && sg <= 2) ||
      (cb.phase === 'LATE' && sg >= 2) ||
      (cb.phase === 'TEAMFIGHT' && sg >= 1);
    if (activeNow) {
      bonus += cb.bonus;
      tags.push(`羁绊·${cb.name} (+${cb.bonus})`);
    }
  }
  if (enemyTeam?.players?.length) {
    const counterEval = evaluateDraftMatchupCounters(players, enemyTeam.players);
    for (const ct of counterEval.counters) {
      const activeNow =
        (ct.phase === 'EARLY' && sg === 0) ||
        (ct.phase === 'MID' && sg >= 1 && sg <= 2) ||
        (ct.phase === 'TEAMFIGHT' && sg >= 1);
      if (activeNow) {
        bonus += ct.bonus;
        tags.push(`对位克制·${ct.label} (+${ct.bonus})`);
      }
    }
  }

  // 3. 英雄前/中/后期三段真实发力曲线（核心胜负手，前期阵速龙压制后期核，后期大核熬过弱势期接管团战）
  const curve = evaluateTeamPowerCurve(players, sg);
  if (Math.abs(curve.phaseBonus) >= 0.8) {
    bonus += curve.phaseBonus;
    const sign = curve.phaseBonus > 0 ? '+' : '';
    const stageWord = sg === 0 ? '前期曲线' : sg === 1 ? '中前期曲线' : sg === 2 ? '中期曲线' : '大后期曲线';
    tags.push(`${curve.profileLabel}·${stageWord} (${sign}${curve.phaseBonus.toFixed(1)})`);
  }

  // 战术与阵容发力期契合度（前期阵提速压制 / 后期阵避战发育额外收益）
  if (sg <= 1 && curve.earlyStrongCount >= 2 && ['AGGRESSIVE_LANE', 'JUNGLE_OBJECTIVE', 'CONTEST_DRAGON', 'DIVE_SIDELANE', 'CONTEST_HERALD'].includes(choiceId)) {
    bonus += 1.6;
    tags.push('前期强势提速契合 (+1.6)');
  }
  if (['SAFE_FARM', 'DEFEND_SCALE', 'CROSS_MAP_TRADE'].includes(choiceId) && (curve.lateCarryCount >= 2 || hyperCount >= 1)) {
    bonus += 1.2;
    tags.push('后期大核发育契合 (+1.2)');
  }

  const isHardEngageChoice = ['CONTEST_HERALD', 'CONTEST_DRAGON', 'FORCE_BARON', 'ALL_IN_ENGAGE', 'CLUTCH_TEAMFIGHT'].includes(choiceId);
  if (isHardEngageChoice) {
    if (engageCount >= 2) {
      bonus += 3.0;
      tags.push('强开前排扎实 (+3.0)');
    } else if (engageCount === 0) {
      bonus -= 3.2;
      tags.push('⚠️缺前排强开 (-3.2)');
    }
  }
  if (choiceId === 'POKE_SIEGE') {
    if (pokeCount >= 1) {
      bonus += 2.5;
      tags.push('Poke拉扯契合 (+2.5)');
    } else if (hyperCount >= 1) {
      bonus += 1.8;
      tags.push('远程推塔拉扯 (+1.8)');
    }
  }

  // 4. 召唤师技能真实加成
  let tpCount = 0, igniteCount = 0, smiteCount = 0, defSpellCount = 0;
  let burstRune = 0, sustainRune = 0, scaleRune = 0, tankRune = 0;
  for (const p of players) {
    const lo = loadouts?.[p.role];
    if (!lo) continue;
    const sp = [lo.spellD, lo.spellF];
    if (sp.includes('Teleport')) tpCount++;
    if (sp.includes('Ignite')) igniteCount++;
    if (sp.includes('Smite')) smiteCount++;
    if (sp.includes('Barrier') || sp.includes('Heal') || sp.includes('Cleanse') || sp.includes('Exhaust')) defSpellCount++;

    const ks = String(lo.keystoneId || '');
    if (['Electrocute', 'HailOfBlades', 'DarkHarvest', 'PressTheAttack', 'Thunderlords'].includes(ks)) burstRune++;
    else if (['Conqueror', 'LethalTempo', 'Fervor', 'Warlords'].includes(ks)) sustainRune++;
    else if (['FleetFootwork', 'PhaseRush', 'FirstStrike', 'Spellbook', 'Stormraiders'].includes(ks)) scaleRune++;
    else if (['Grasp', 'Aftershock', 'Guardian', 'GraspClassic', 'Courage'].includes(ks)) tankRune++;
  }

  if (['AGGRESSIVE_LANE', 'DIVE_SIDELANE', 'PICK_OFF'].includes(choiceId) && (igniteCount >= 1 || burstRune >= 2)) {
    const b = (igniteCount >= 1 ? 1.5 : 0) + (burstRune >= 2 ? 1.5 : 0);
    bonus += b;
    tags.push(`引燃/爆发符文 (+${b.toFixed(1)})`);
  }
  if (['CROSS_MAP_TRADE', 'BASE_RACE'].includes(choiceId) && tpCount >= 2) {
    bonus += 2.4;
    tags.push(`多TP支援牵制 (+2.4)`);
  }
  if (['SAFE_FARM', 'DEFEND_SCALE', 'COUNTER_ENGAGE'].includes(choiceId) && (defSpellCount >= 1 || tankRune >= 1 || scaleRune >= 1)) {
    bonus += 1.6;
    tags.push('防守技能/发育符文 (+1.6)');
  }
  if (isHardEngageChoice && sustainRune >= 2) {
    bonus += 2.2;
    tags.push('持续团战符文 (+2.2)');
  }
  if (['JUNGLE_OBJECTIVE', 'CONTEST_DRAGON', 'FORCE_BARON', 'SMITE_OBJECTIVE'].includes(choiceId) && Object.keys(loadouts || {}).length > 0) {
    if (smiteCount === 0) {
      bonus -= 4.5;
      tags.push('⚠️无惩戒控龙大劣 (-4.5)');
    } else if (choiceId === 'CONTEST_DRAGON' || choiceId === 'JUNGLE_OBJECTIVE') {
      bonus += 1.6;
      tags.push('惩戒控龙视野 (+1.6)');
    }
  }

  // 5. 装备成型度强势期加成（每件成装 +0.7 团队均摊）
  const itemPower = Number((completedItems * 0.7).toFixed(1));
  if (itemPower > 0) {
    bonus += itemPower;
    tags.push(`成装×${completedItems} (+${itemPower})`);
  }

  return { bonus: Number(bonus.toFixed(2)), tags, combos, completedItems, curve };
}
