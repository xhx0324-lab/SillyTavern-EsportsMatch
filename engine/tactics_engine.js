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

// 经典赛场搭配组合（Combo 羁绊）
export const CLASSIC_COMBOS = [
  {
    id: 'xayah_rakan',
    name: '霞洛双飞',
    desc: '下路默契开团与反手拉扯拉满',
    match: (ids) => ids.has('Xayah') && ids.has('Rakan'),
    bonus: 3.5,
    phase: 'ALL',
  },
  {
    id: 'lucian_nami',
    name: '卢娜组合',
    desc: '前中期下路极强对线压制与爆发',
    match: (ids) => ids.has('Lucian') && ids.has('Nami'),
    bonus: 3.5,
    phase: 'EARLY',
  },
  {
    id: 'zeri_enchanter',
    name: '泽丽软辅体系',
    desc: '中后期团战无限拉扯接管收割',
    match: (ids) => ids.has('Zeri') && (ids.has('Yuumi') || ids.has('Lulu') || ids.has('Milio')),
    bonus: 3.5,
    phase: 'LATE',
  },
  {
    id: 'ball_delivery',
    name: '经典带球进场',
    desc: '发条大招配合突进前排毁天灭地',
    match: (ids) => ids.has('Orianna') && (ids.has('JarvanIV') || ids.has('Nocturne') || ids.has('Malphite') || ids.has('Vi') || ids.has('Rakan')),
    bonus: 4.0,
    phase: 'TEAMFIGHT',
  },
  {
    id: 'global_dive',
    name: '全球流双飞抓边',
    desc: '中期超远距离多打少瞬间形成包夹',
    match: (ids) => [ids.has('TwistedFate'), ids.has('Nocturne'), ids.has('Taliyah'), ids.has('Pantheon'), ids.has('Galio'), ids.has('Shen')].filter(Boolean).length >= 2,
    bonus: 3.5,
    phase: 'MID',
  },
  {
    id: 'knockup_chain',
    name: '击飞接大毁灭链',
    desc: '多段击飞配合亚索/永恩瞬间蒸发后排',
    match: (ids) => (ids.has('Yasuo') || ids.has('Yone')) && (ids.has('Malphite') || ids.has('Diana') || ids.has('Gragas') || ids.has('LeeSin') || ids.has('Rakan') || ids.has('Alistar')),
    bonus: 3.5,
    phase: 'TEAMFIGHT',
  },
  {
    id: 'protect_carry',
    name: '四保一大核',
    desc: '后期团战极限保护超级大核输出',
    match: (ids) => (ids.has('Jinx') || ids.has('Aphelios') || ids.has('KogMaw') || ids.has('Smolder')) && (ids.has('Lulu') || ids.has('Milio') || ids.has('Braum') || ids.has('TahmKench')),
    bonus: 3.5,
    phase: 'LATE',
  },
  {
    id: 'double_marksman',
    name: '双射手推塔推进',
    desc: '前中期线权拉满，速推外塔滚雪球',
    match: (ids) => (ids.has('Tristana') || ids.has('Corki') || ids.has('Lucian')) && (ids.has('Varus') || ids.has('Caitlyn') || ids.has('Ashe') || ids.has('Kalista')),
    bonus: 3.0,
    phase: 'EARLY',
  },
];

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

/**
 * 计算全要素战力明细（版本 OP + 数值怪 + 羁绊 + 阵容发力期 + 符文 + 召唤师技能 + 装备成型）
 */
export function evaluateTeamTacticalBonus({
  team,
  nodeIndex,
  choiceId,
  opChampIds = [],
  loadouts = {},
  seasonNum = 15,
}) {
  const opSet = new Set(opChampIds);
  const players = team.players || [];
  let bonus = 0;
  const tags = [];

  // 1. 版本 OP 与数值怪红利
  let opCount = 0;
  let monsterCount = 0;
  let engageCount = 0;
  let hyperCount = 0;
  let pokeCount = 0;
  let earlyCount = 0;
  let completedItems = 0;

  for (const p of players) {
    if (opSet.has(p.champId)) opCount++;
    if (STAT_MONSTER_IDS.has(p.champId)) monsterCount++;
    if (p.champArchetype === 'engage') engageCount++;
    if (p.champArchetype === 'hypercarry') hyperCount++;
    if (p.champArchetype === 'poke') pokeCount++;
    if (p.champArchetype === 'assassin' || p.champArchetype === 'bruiser') earlyCount++;
    const items = p.isProtagonist && Array.isArray(p.items) ? p.items : computePlayerItems(p, seasonNum);
    // 仅统计已合成的核心大件/二级鞋数量（散件、药水、真眼不虚增成装战力）
    completedItems += items.filter((it) => it.isCompleted).length;
  }

  if (opCount > 0) {
    const b = Math.min(5, opCount * 1.8);
    bonus += b;
    tags.push(`版本OP×${opCount} (+${b.toFixed(1)})`);
  }
  if (monsterCount > 0) {
    bonus += Math.min(3, monsterCount * 0.8);
  }

  // 2. 经典 Combo 羁绊
  const combos = detectTeamCombos(players);
  for (const cb of combos) {
    const activeNow =
      cb.phase === 'ALL' ||
      (cb.phase === 'EARLY' && nodeIndex <= 1) ||
      (cb.phase === 'MID' && nodeIndex >= 1 && nodeIndex <= 3) ||
      (cb.phase === 'LATE' && nodeIndex >= 3) ||
      (cb.phase === 'TEAMFIGHT' && nodeIndex >= 2);
    if (activeNow) {
      bonus += cb.bonus;
      tags.push(`羁绊·${cb.name} (+${cb.bonus})`);
    }
  }

  // 3. 阵容前中后期曲线 & 缺前排惩罚（适配 12 节点 4 阶段节奏）
  if (nodeIndex <= 2 && earlyCount >= 2) {
    bonus += 2.4;
    tags.push('前期强势阵容 (+2.4)');
  }
  if (nodeIndex >= 6 && hyperCount >= 2) {
    bonus += 3.6;
    tags.push('后期双大核接管 (+3.6)');
  }
  const isHardEngageChoice = ['CONTEST_HERALD', 'CONTEST_DRAGON', 'FRONT_TO_BACK', 'FORCE_BARON', 'ALL_IN_ENGAGE', 'CLUTCH_TEAMFIGHT'].includes(choiceId);
  if (isHardEngageChoice) {
    if (engageCount >= 2) {
      bonus += 3.0;
      tags.push('强开前排扎实 (+3.0)');
    } else if (engageCount === 0) {
      bonus -= 3.2;
      tags.push('⚠️缺前排强开 (-3.2)');
    }
  }
  if (['POKE_SIEGE', 'SETUP_VISION_TRAP'].includes(choiceId)) {
    if (pokeCount >= 1) {
      bonus += 2.5;
      tags.push('Poke拉扯契合 (+2.5)');
    } else if (hyperCount >= 1) {
      bonus += 1.8;
      tags.push('远程推塔拉扯 (+1.8)');
    }
  }
  if (['SAFE_FARM', 'DEFEND_SCALE'].includes(choiceId) && hyperCount >= 1) {
    bonus += 2.0;
    tags.push('后期大核发育契合 (+2.0)');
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
  if (['CROSS_MAP_TRADE', 'SPLIT_PUSH', 'BASE_RACE'].includes(choiceId) && tpCount >= 2) {
    bonus += 2.8;
    tags.push(`多TP支援牵制 (+2.8)`);
  }
  if (['SAFE_FARM', 'DEFEND_SCALE', 'COUNTER_ENGAGE'].includes(choiceId) && (defSpellCount >= 1 || tankRune >= 1 || scaleRune >= 1)) {
    bonus += 2.4;
    tags.push('防守技能/发育符文 (+2.4)');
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

  return { bonus: Number(bonus.toFixed(2)), tags, combos, completedItems };
}
