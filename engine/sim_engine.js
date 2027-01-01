/**
 * 局内半自动策略比赛模拟引擎 V5.5 (V2.5 深度平衡与特性大升级)
 * 升级点：
 * - S1–S16 全时代严格适配的 4 核心阶段（绝无远古赛季出现先锋/镀层/巢虫/厄塔汗等穿越文案）
 * - 五位置专属决策博弈（TOP/JUG/MID/ADC/SUP 随时代动态生成对应位置战术选项）
 * - 42 英雄时代限定专属机制（如 S7-S9 洛 R闪W、S8-S9 阿卡丽真隐身、S6-S13 飞机炸药包、卡莉斯塔拔矛惩）
 * - 资源争夺 vs 团战胜负「双轨独立结算」（自然产生 拿龙且赢团 / 抢龙被团灭 / 丢龙反打团灭 / 双线溃败）
 * - 弹性比赛节奏：1557 极速平推窗口、22 分钟大龙一波、Stage 5–6 50 分钟史诗膀胱局、基地 50 滴血翻盘
 * - 玩家自由装备商店联动：以玩家实际购买的装备/真眼/闪现反向驱动局内突发事件与团战容错
 */

import { ROLES, ROLE_CN, calcOvr } from './match_rules.js';
import { computePlayerItems, detectTeamCombos, evaluateTeamTacticalBonus, evaluateTeamPowerCurve, getChampionCombatRoleProfile } from './tactics_engine.js';
import { rollChampionMechanicsForPhase } from './champion_mechanics.js';
import {
  detectTournamentContext,
  resolvePlayerTraitProfile,
  evaluatePlayerTraitForWave,
  getMoraleMeta,
  updatePlayerMoraleAfterWave,
  generateTeammateVoiceCall,
} from './player_traits.js';
import {
  SHOP_ITEMS_BY_ID,
  getItemIconUrl,
  buyShopItem,
  sellShopItem,
  getRecommendedItemIds,
  evaluateInventoryCombatState,
} from './shop_data.js';

const SPELL_CDN = 'https://ddragon.leagueoflegends.com/cdn/16.11.1/img/spell/';

export function formatPlayerFullName(teamTag, ign) {
  const t = String(teamTag || '').trim();
  const n = String(ign || '').trim();
  if (!t) return n;
  if (n.toUpperCase().startsWith(t.toUpperCase() + ' ')) return n;
  return `${t} ${n}`;
}

export function resolveRiftMapAsset(seasonNum = 15) {
  if (seasonNum <= 4) return { file: 'rift_map_0.jpg', eraLabel: 'S1–S4 经典远古峡谷' };
  if (seasonNum <= 9) return { file: 'rift_map_1.jpg', eraLabel: 'S5–S9 重做召唤师峡谷' };
  return { file: 'rift_map_2.jpg', eraLabel: 'S10–S16 现代召唤师峡谷' };
}

export const RIFT_TOWERS = {
  BLUE: [
    { id: 'BT_T1', lane: 'TOP', x: 11.5, y: 34.0 },
    { id: 'BT_M1', lane: 'MID', x: 41.0, y: 56.0 },
    { id: 'BT_B1', lane: 'BOT', x: 66.5, y: 85.5 },
    { id: 'BT_T2', lane: 'TOP', x: 13.0, y: 52.0 },
    { id: 'BT_M2', lane: 'MID', x: 34.5, y: 62.0 },
    { id: 'BT_B2', lane: 'BOT', x: 46.5, y: 84.5 },
    { id: 'BT_T3', lane: 'TOP', x: 12.0, y: 65.5 },
    { id: 'BT_M3', lane: 'MID', x: 27.0, y: 69.5 },
    { id: 'BT_B3', lane: 'BOT', x: 31.5, y: 83.5 },
    { id: 'BT_N1', lane: 'NEXUS', x: 15.0, y: 75.5 },
    { id: 'BT_N2', lane: 'NEXUS', x: 19.0, y: 80.5 },
  ],
  RED: [
    { id: 'RT_T1', lane: 'TOP', x: 36.5, y: 17.5 },
    { id: 'RT_M1', lane: 'MID', x: 57.5, y: 43.0 },
    { id: 'RT_B1', lane: 'BOT', x: 87.5, y: 64.5 },
    { id: 'RT_T2', lane: 'TOP', x: 54.5, y: 18.0 },
    { id: 'RT_M2', lane: 'MID', x: 64.0, y: 36.5 },
    { id: 'RT_B2', lane: 'BOT', x: 85.5, y: 48.0 },
    { id: 'RT_T3', lane: 'TOP', x: 67.5, y: 16.5 },
    { id: 'RT_M3', lane: 'MID', x: 71.5, y: 29.5 },
    { id: 'RT_B3', lane: 'BOT', x: 85.0, y: 34.0 },
    { id: 'RT_N1', lane: 'NEXUS', x: 78.0, y: 21.0 },
    { id: 'RT_N2', lane: 'NEXUS', x: 82.5, y: 25.5 },
  ],
};

const LANE_SPOTS = {
  BLUE: {
    TOP: { x: 16.0, y: 24.0 },
    JUG: { x: 32.0, y: 46.0 },
    MID: { x: 46.5, y: 51.5 },
    ADC: { x: 76.0, y: 83.5 },
    SUP: { x: 72.5, y: 81.0 },
  },
  RED: {
    TOP: { x: 22.5, y: 18.0 },
    JUG: { x: 67.0, y: 54.0 },
    MID: { x: 52.5, y: 46.5 },
    ADC: { x: 83.5, y: 76.5 },
    SUP: { x: 80.5, y: 73.5 },
  },
};

const OBJECTIVE_SPOTS = {
  TOP_LANE: { x: 18.0, y: 20.0, label: '上路边线与外塔草丛' },
  BOT_LANE: { x: 80.0, y: 80.0, label: '下路边线与外塔草丛' },
  BARON: { x: 36.5, y: 31.5, label: '纳什男爵 / 先锋龙坑' },
  MID_CLASH: { x: 49.5, y: 49.5, label: '中路核心交锋区' },
  DRAGON: { x: 66.5, y: 65.5, label: '元素小龙坑与下河道' },
  BLUE_HIGH: { x: 24.0, y: 74.0, label: '蓝方高地门牙防线' },
  RED_HIGH: { x: 75.0, y: 25.0, label: '红方高地门牙防线' },
};

/**
 * 时代 × 五位置专属决策工厂（严格按 mechanics 开关防穿越）
 */
function buildEarlyChoices(mechanics, userRole) {
  const s = Number(mechanics?.seasonNum) || 15;
  const hasGrubs = Boolean(mechanics?.hasGrubs);
  const hasPlates = Boolean(mechanics?.hasPlates);
  const hasHerald = Boolean(mechanics?.hasHerald);
  const isAncient = s <= 4;

  if (userRole === 'TOP') {
    return [
      {
        id: 'AGGRESSIVE_LANE',
        label: hasPlates ? '上路强压换血吃塔皮' : isAncient ? '上路极限换血寻单杀' : '上路强压换血寻单杀',
        desc: hasPlates
          ? '拼进攻与操作，压血线逼闪或完成上路单杀并猛吃镀层经济'
          : '拼进攻与操作，利用兵线与技能差力争打出上路一血单杀',
        mods: { 进攻: 7, 操作: 6, 反应: 3, 防守: -4 },
        variance: 1.3,
      },
      {
        id: 'JUNGLE_OBJECTIVE',
        label: hasGrubs ? '推线协防6分钟虚空巢虫' : hasHerald ? '上中野联动控河道视野' : '留TP支援下路4包2',
        desc: hasGrubs
          ? '拼支援与意识，先手抢推线权帮打野控下第一波虚空巢虫'
          : '拼支援与意识，盯紧小地图准备绕后传送或协防野区遭遇战',
        mods: { 支援: 8, 意识: 6, 沟通: 4, 发育: -3 },
        variance: 1.0,
      },
      {
        id: 'SAFE_FARM',
        label: isAncient ? '抗压控线防越塔发育' : '稳健控线防Gank发育',
        desc: '拼发育与防守，稳住血量防敌方上野强越，保证中期团战等级',
        mods: { 发育: 7, 防守: 7, 意识: 3, 进攻: -4 },
        variance: 0.7,
      },
    ];
  }

  if (userRole === 'JUG') {
    return [
      {
        id: 'AGGRESSIVE_LANE',
        label: isAncient ? '1级抱团入侵野区抢Buff' : '控双河蟹强势反野压级',
        desc: isAncient
          ? '拼进攻与操作，经典远古入侵节奏打乱敌方打野开局路线'
          : '拼进攻与操作，强抢河道蟹并入侵敌方野区逼出拼惩与野区单杀',
        mods: { 进攻: 8, 操作: 5, 反应: 4, 防守: -4 },
        variance: 1.3,
      },
      {
        id: 'JUNGLE_OBJECTIVE',
        label: hasGrubs ? '速刷第一波虚空巢虫/控龙' : '抓边路节奏联动控首龙',
        desc: hasGrubs
          ? '拼意识与沟通，围绕巢虫与小龙节奏建立团队资源领先'
          : '拼意识与支援，抓完线权立刻转控首条小龙与河道视野',
        mods: { 支援: 8, 意识: 7, 沟通: 4, 发育: -2 },
        variance: 1.05,
      },
      {
        id: 'SAFE_FARM',
        label: '全清野区速6稳健反蹲',
        desc: '拼发育与防守，高效刷野到6级并精准反蹲敌方Gank路线',
        mods: { 发育: 7, 防守: 6, 意识: 5, 进攻: -3 },
        variance: 0.75,
      },
    ];
  }

  if (userRole === 'ADC') {
    return [
      {
        id: 'AGGRESSIVE_LANE',
        label: isAncient ? '下路抢二级对拼/换线速推' : '下路抢二级强拼寻线杀',
        desc: isAncient
          ? '拼进攻与操作，利用远古版本双人路强势期打穿下路或换线速推'
          : '拼进攻与操作，卡抢二经验差打穿下路双人组拿一血压刀',
        mods: { 进攻: 7, 操作: 6, 反应: 4, 防守: -4 },
        variance: 1.3,
      },
      {
        id: 'JUNGLE_OBJECTIVE',
        label: '抢下路线权协防首条小龙',
        desc: '拼支援与沟通，把兵线送进敌方塔下后第一时间集结控首条小龙',
        mods: { 支援: 7, 意识: 6, 沟通: 5, 发育: -2 },
        variance: 1.0,
      },
      {
        id: 'SAFE_FARM',
        label: '稳健补刀防四包二等大件',
        desc: '拼发育与防守，控住兵线防中野越塔，确保第一件核心大件不延误',
        mods: { 发育: 8, 防守: 7, 意识: 3, 进攻: -4 },
        variance: 0.7,
      },
    ];
  }

  if (userRole === 'SUP') {
    return [
      {
        id: 'AGGRESSIVE_LANE',
        label: '抢二级先手闪现开团留人',
        desc: '拼进攻与反应，果断先手控制逼出敌方双招甚至拿下下路一血',
        mods: { 进攻: 7, 反应: 6, 操作: 4, 防守: -4 },
        variance: 1.3,
      },
      {
        id: 'JUNGLE_OBJECTIVE',
        label: isAncient ? '400先知排眼游走联动中野' : hasGrubs ? '游走上河道协防巢虫与中路' : '游走中路联动打野控河道',
        desc: isAncient
          ? '拼意识与支援，远古辅助极致视野压制，排光河道眼位带起全图节奏'
          : '拼支援与意识，把握回城时间差游走河道与中路打开团队突破口',
        mods: { 支援: 9, 意识: 7, 沟通: 4, 发育: -2 },
        variance: 1.05,
      },
      {
        id: 'SAFE_FARM',
        label: s === 7 ? '保核发育速憋香炉防越塔' : '贴身护核反手保护防Gank',
        desc: '拼防守与意识，做足三角草与河道防守眼，确保己方下路零阵亡发育',
        mods: { 防守: 8, 意识: 6, 沟通: 4, 进攻: -3 },
        variance: 0.75,
      },
    ];
  }

  // Default: MID
  return [
    {
      id: 'AGGRESSIVE_LANE',
      label: '强压换血寻单杀',
      desc: '拼进攻与操作，中路1v1细节拉满，力争打出一血或逼闪压刀',
      mods: { 进攻: 7, 操作: 6, 反应: 3, 防守: -4 },
      variance: 1.3,
    },
    {
      id: 'JUNGLE_OBJECTIVE',
      label: hasGrubs ? '推线游走联动控巢虫/河道' : isAncient ? '清线刷F4游走边路控小龙' : '推线游走联动打野控资源',
      desc: hasGrubs
        ? '拼支援与意识，放弃部分补刀先抢线权支援打野控巢虫与小龙'
        : '拼支援与意识，先手推线游走上下路帮打野控下河道与首条小龙',
      mods: { 支援: 8, 意识: 6, 沟通: 4, 发育: -3 },
      variance: 1.0,
    },
    {
      id: 'SAFE_FARM',
      label: '稳健发育避战止损',
      desc: '拼发育与防守，控线防中野联动Gank，保证核心装备曲线不掉队',
      mods: { 发育: 7, 防守: 7, 意识: 3, 进攻: -4 },
      variance: 0.7,
    },
  ];
}

function buildMidTransitionChoices(mechanics, userRole) {
  const hasPlates = Boolean(mechanics?.hasPlates);
  const hasHerald = Boolean(mechanics?.hasHerald);
  const roleTag = ROLE_CN[userRole] || '核心';
  return [
    {
      id: 'CONTEST_HERALD',
      label: hasHerald
        ? (userRole === 'JUG' ? '全员集结拼惩强抢峡谷先锋' : '全员集结强接先锋团')
        : '全员集结抱团强推外塔',
      desc: hasHerald
        ? (hasPlates ? '拼团战与沟通，争夺峡谷先锋撞塔拿一血塔' : '拼团战与沟通，争夺峡谷先锋推进外塔')
        : '拼团战与沟通，提前抱团强推中路外塔并接第二条小龙团',
      mods: { 团战: 7, 沟通: 6, 支援: 4, 发育: -3 },
      variance: 1.25,
    },
    {
      id: 'CROSS_MAP_TRADE',
      label: userRole === 'TOP' ? '边线单带换塔牵制运营' : '跨图换资源推边塔',
      desc: hasPlates
        ? `拼意识与发育，${roleTag}避开敌方强势期，换取另一侧镀层与小龙`
        : `拼意识与发育，${roleTag}避开敌方强势期，换取另一侧外塔与小龙`,
      mods: { 意识: 8, 发育: 6, 适应: 4, 团战: -2 },
      variance: 0.85,
    },
    {
      id: 'DIVE_SIDELANE',
      label: userRole === 'SUP' || userRole === 'JUG' ? '越塔强杀滚雪球打穿边路' : '越塔强杀滚雪球',
      desc: '拼进攻与操作，四包二或中野越塔彻底打穿一路（大优势可触发1557速通窗口）',
      mods: { 进攻: 8, 操作: 6, 防守: -5 },
      variance: 1.4,
    },
  ];
}

function buildBaronChoices(mechanics, userRole) {
  const hasAtakhan = Boolean(mechanics?.hasAtakhan);
  const hasDragonSoul = Boolean(mechanics?.hasDragonSoul);
  return [
    {
      id: 'FORCE_BARON',
      label: hasAtakhan ? '果断 Rush 厄塔汗 / 大龙逼团' : '果断 Rush 大龙 / 逼团接战',
      desc: hasAtakhan
        ? '拼团战与沟通，利用视野差强行争夺厄塔汗或首条纳什男爵打开突破口'
        : '拼团战与沟通，利用视野差强行逼大龙团打开局势突破口',
      mods: { 团战: 7, 沟通: 7, 反应: 4, 防守: -4 },
      variance: 1.35,
    },
    {
      id: 'PICK_OFF',
      label: userRole === 'SUP' ? '排光河道视野蹲草抓单开团' : '绕后抓单寻找击杀窗口',
      desc: hasDragonSoul
        ? '拼操作与进攻，听牌龙前夕先秒敌方落单核心再轻松转大龙/听牌龙'
        : '拼操作与进攻，提前蹲草先秒对方核心再顺势转资源推进',
      mods: { 操作: 8, 进攻: 6, 反应: 5, 沟通: -2 },
      variance: 1.3,
    },
    {
      id: 'DEFEND_SCALE',
      label: '守线放资源拖后期发力',
      desc: '拼防守与发育，利用清线守住二塔与高地，等待己方三件套发力',
      mods: { 防守: 8, 发育: 6, 适应: 4, 进攻: -3 },
      variance: 0.8,
    },
  ];
}

function buildFinalChoices(mechanics, userRole) {
  const hasElder = Boolean(mechanics?.hasElderDragon);
  return [
    {
      id: 'ALL_IN_ENGAGE',
      label: '果断开团一战定乾坤',
      desc: '拼团战与反应，寻找完美开团角度打赢终极团战一波推平水晶',
      mods: { 团战: 9, 反应: 6, 操作: 4, 防守: -3 },
      variance: 1.35,
    },
    {
      id: 'SMITE_OBJECTIVE',
      label: hasElder ? '卡位控龙 · 稳拿远古巨龙' : '卡位控大龙 · 稳步推进高地',
      desc: hasElder
        ? '拼意识与沟通，保打野惩戒控下远古巨龙斩杀增益一波结束比赛'
        : '拼意识与沟通，稳拿终极资源后步步蚕食推平高地水晶',
      mods: { 意识: 8, 沟通: 8, 防守: 4 },
      variance: 1.05,
    },
    {
      id: 'COUNTER_ENGAGE',
      label: userRole === 'TOP' ? 'TP绕后反打 / 极限偷家牵制' : '后手反打 · 保护核心输出',
      desc: '拼防守与团战，引诱对手先手脱节后由核心完成收割翻盘',
      mods: { 防守: 8, 团战: 8, 适应: 4 },
      variance: 1.0,
    },
  ];
}

/**
 * 构建 S1-S16 全时代自适应 4 大阶段 × 每阶段 3 波差异化决策（共 12 节点，每波独立战术卡池 + 完整小龙团 + 四阶段逻辑递进）
 */
export function buildMatchNodes(mechanics, userRole = 'MID') {
  const hasGrubs = Boolean(mechanics?.hasGrubs);
  const hasPlates = Boolean(mechanics?.hasPlates);
  const hasHerald = Boolean(mechanics?.hasHerald);
  const hasDragonSoul = Boolean(mechanics?.hasDragonSoul);
  const hasAtakhan = Boolean(mechanics?.hasAtakhan);
  const hasElder = Boolean(mechanics?.hasElderDragon);

  const earlyChoices = buildEarlyChoices(mechanics, userRole);
  const midChoices = buildMidTransitionChoices(mechanics, userRole);
  const baronChoices = buildBaronChoices(mechanics, userRole);
  const finalChoices = buildFinalChoices(mechanics, userRole);

  // 第 1 阶段差异化决策：Wave 1 对线抢权 / Wave 2 首龙与巢虫 / Wave 3 边路游走与镀层收官
  const earlyWave2Choices = [
    {
      id: 'CONTEST_DRAGON',
      label: hasGrubs ? '全员下靠强抢首条元素小龙' : '集结下河道强控首条小龙',
      desc: '拼支援与团战，优先拿下首条小龙建立前期龙区节奏',
      mods: { 团战: 6, 支援: 7, 沟通: 4, 发育: -2 },
      variance: 1.15,
    },
    earlyChoices[1],
    earlyChoices[2],
  ];
  const earlyWave3Choices = [
    earlyChoices[0],
    {
      id: 'DIVE_SIDELANE',
      label: hasPlates ? '联动中野越塔吃满塔皮' : '联动中野越塔强杀边路',
      desc: '拼进攻与操作，对线期收官前打穿一路拉开经济差',
      mods: { 进攻: 8, 操作: 6, 防守: -4 },
      variance: 1.35,
    },
    earlyChoices[2],
  ];

  // 第 2 阶段差异化决策：Wave 1 二龙与边塔 / Wave 2 先锋团 / Wave 3 中一塔与视野转线
  const midWave1Choices = [
    {
      id: 'CONTEST_DRAGON',
      label: '提前落位强接第二条小龙团',
      desc: '拼团战与沟通，围绕下河道小龙坑打响中期第一场正面团',
      mods: { 团战: 7, 沟通: 6, 支援: 4, 发育: -2 },
      variance: 1.2,
    },
    midChoices[1],
    midChoices[2],
  ];
  const midWave3Choices = [
    {
      id: 'PICK_OFF',
      label: '排光河道视野蹲草抓单开团',
      desc: '拼意识与爆发，中一塔拉扯期先秒敌方转线落单英雄',
      mods: { 操作: 8, 进攻: 6, 意识: 5, 防守: -3 },
      variance: 1.3,
    },
    midChoices[1],
    {
      id: 'POKE_SIEGE',
      label: '中路抱团推进强拆中一塔',
      desc: '拼沟通与推进，凭兵线与射程优势稳步拔掉中路关键外塔',
      mods: { 沟通: 7, 发育: 6, 意识: 4 },
      variance: 0.95,
    },
  ];

  // 第 3 阶段差异化决策：Wave 1 听牌龙/厄塔汗 / Wave 2 纳什男爵逼团 / Wave 3 大龙推进与抓单
  const baronWave1Choices = [
    {
      id: 'CONTEST_DRAGON',
      label: hasDragonSoul ? '全力争夺听牌小龙（龙魂前哨战）' : '全员集结争夺关键元素小龙',
      desc: hasDragonSoul ? '拼团战与沟通，抢下听牌龙给对手施加巨大龙魂压力' : '拼团战与沟通，掌控下半区小龙资源与视野',
      mods: { 团战: 8, 沟通: 6, 支援: 4, 发育: -2 },
      variance: 1.25,
    },
    baronChoices[1],
    baronChoices[2],
  ];
  const baronWave3Choices = [
    {
      id: 'POKE_SIEGE',
      label: '借兵线优势稳步磨掉二塔/高地塔',
      desc: '拼沟通与意识，不给对手强开机会，用兵线运营蚕食外塔',
      mods: { 沟通: 7, 意识: 7, 防守: 4 },
      variance: 0.95,
    },
    baronChoices[1],
    baronChoices[0],
  ];

  // 第 4 阶段逻辑递进：Wave 1 龙魂/高地拉扯（绝不写一战定乾坤！） / Wave 2 远古龙双龙博弈 / Wave 3 基地水晶一战定乾坤！
  const finalWave1Choices = [
    {
      id: 'CONTEST_DRAGON',
      label: hasDragonSoul ? '龙魂团决胜 · 争夺终极龙魂' : '高地外围强接关键龙区团战',
      desc: hasDragonSoul ? '拼团战与反应，拿下龙魂增益为最终推进奠定胜局' : '拼团战与沟通，赢下关键团战直逼高地防线',
      mods: { 团战: 8, 反应: 6, 沟通: 5, 防守: -3 },
      variance: 1.3,
    },
    {
      id: 'POKE_SIEGE',
      label: '分推拉扯消耗磨掉高地防御塔',
      desc: '拼意识与运营，避免草率开团，利用超级兵与消耗压低敌方血线',
      mods: { 意识: 8, 沟通: 7, 发育: 4 },
      variance: 0.95,
    },
    {
      id: 'PICK_OFF',
      label: '绕后蹲伏抓单寻找破高地窗口',
      desc: '拼操作与进攻，先抓死敌方核心 C 位再顺势破掉一路高地',
      mods: { 操作: 8, 进攻: 7, 反应: 5, 防守: -3 },
      variance: 1.35,
    },
  ];
  const finalWave2Choices = [
    finalChoices[1],
    {
      id: 'PICK_OFF',
      label: '龙坑视野埋伏抓单减员',
      desc: '拼意识与爆发，在终极资源刷新前抓死敌方打野或核心',
      mods: { 意识: 8, 操作: 7, 进攻: 5, 防守: -3 },
      variance: 1.3,
    },
    finalChoices[2],
  ];

  const s1Name = '第一阶段 · 前期对线期';
  const s2Name = hasPlates
    ? '第二阶段 · 镀层与峡谷先锋期'
    : hasHerald
    ? '第二阶段 · 峡谷先锋与外塔期'
    : '第二阶段 · 外塔推进与二龙期';
  const s3Name = hasAtakhan
    ? '第三阶段 · 厄塔汗与大龙博弈期'
    : hasDragonSoul
    ? '第三阶段 · 听牌龙与大龙博弈期'
    : '第三阶段 · 纳什男爵与中期转折';
  const s4Name = hasElder
    ? (hasDragonSoul ? '第四阶段 · 龙魂与远古巨龙决战' : '第四阶段 · 远古巨龙与高地决战')
    : '第四阶段 · 终极团战与基地水晶决战';

  return [
    // === 第一阶段（3 波决策：4m / 8m / 11m） ===
    { id: 'EARLY_1', stageGroup: 0, subIndex: 1, subTotal: 3, stageName: s1Name, isStageEnd: false, phaseKey: 'early', minute: 4, title: '一阶段 ① · 开局抢线与首轮碰撞', objective: '一级线权与首波野区视野', choices: earlyChoices },
    { id: 'EARLY_2', stageGroup: 0, subIndex: 2, subTotal: 3, stageName: s1Name, isStageEnd: false, phaseKey: 'early', minute: 8, title: '一阶段 ② · 首条小龙与野区资源', objective: hasGrubs ? '首条元素小龙 / 第一波虚空巢虫' : '首条小龙与河道蟹控制', choices: earlyWave2Choices },
    { id: 'EARLY_3', stageGroup: 0, subIndex: 3, subTotal: 3, stageName: s1Name, isStageEnd: true, phaseKey: 'early', minute: 11, title: '一阶段 ③ · 对线收官与越塔游走', objective: hasPlates ? '对线压刀与首轮塔皮争夺' : '对线收官与边路越塔节奏', choices: earlyWave3Choices },

    // === 第二阶段（3 波决策：14m / 17m / 20m） ===
    { id: 'MID_1', stageGroup: 1, subIndex: 1, subTotal: 3, stageName: s2Name, isStageEnd: false, phaseKey: 'mid', minute: 14, title: '二阶段 ① · 第二条小龙与外塔压制', objective: hasPlates ? '第二条小龙与镀层倒计时' : '第二条小龙与边路外塔', choices: midWave1Choices },
    { id: 'MID_2', stageGroup: 1, subIndex: 2, subTotal: 3, stageName: s2Name, isStageEnd: false, phaseKey: 'mid', minute: 17, title: hasHerald ? '二阶段 ② · 峡谷先锋团战' : '二阶段 ② · 中路抱团推进战', objective: hasHerald ? '峡谷先锋与中路外塔' : '中路外塔与视野控制', choices: midChoices },
    { id: 'MID_3', stageGroup: 1, subIndex: 3, subTotal: 3, stageName: s2Name, isStageEnd: true, phaseKey: 'mid', minute: 20, title: '二阶段 ③ · 中一塔攻防与河道抓单', objective: '中一塔控制权与河道视野网', choices: midWave3Choices },

    // === 第三阶段（3 波决策：23m / 26m / 29m） ===
    { id: 'BARON_1', stageGroup: 2, subIndex: 1, subTotal: 3, stageName: s3Name, isStageEnd: false, phaseKey: 'mid', minute: 23, title: hasAtakhan ? '三阶段 ① · 听牌小龙与厄塔汗前哨' : '三阶段 ① · 听牌小龙与野区抓单', objective: hasAtakhan ? '听牌小龙 / 厄塔汗增益' : '听牌小龙与下半区视野', choices: baronWave1Choices },
    { id: 'BARON_2', stageGroup: 2, subIndex: 2, subTotal: 3, stageName: s3Name, isStageEnd: false, phaseKey: 'mid', minute: 26, title: '三阶段 ② · 纳什男爵逼团决战', objective: '首条纳什男爵控制权', choices: baronChoices },
    { id: 'BARON_3', stageGroup: 2, subIndex: 3, subTotal: 3, stageName: s3Name, isStageEnd: true, phaseKey: 'mid', minute: 29, title: '三阶段 ③ · 大龙推进与二塔攻防', objective: '大龙增益推进与高地前哨战', choices: baronWave3Choices },

    // === 第四阶段（3 波决策：32m / 35m / 38m） ===
    { id: 'FINAL_1', stageGroup: 3, subIndex: 1, subTotal: 3, stageName: s4Name, isStageEnd: false, phaseKey: 'late', minute: 32, title: hasDragonSoul ? '四阶段 ① · 龙魂团与高地拉扯' : '四阶段 ① · 高地攻防前哨战', objective: hasDragonSoul ? '元素龙魂与外围高地塔' : '高地防御塔与兵线拉扯', choices: finalWave1Choices },
    { id: 'FINAL_2', stageGroup: 3, subIndex: 2, subTotal: 3, stageName: s4Name, isStageEnd: false, phaseKey: 'late', minute: 35, title: hasElder ? '四阶段 ② · 远古巨龙视野决战' : '四阶段 ② · 终极前夕双龙博弈', objective: hasElder ? '远古巨龙斩杀增益' : '关键大龙与高地水晶', choices: finalWave2Choices },
    { id: 'FINAL_3', stageGroup: 3, subIndex: 3, subTotal: 3, stageName: s4Name, isStageEnd: true, phaseKey: 'late', minute: 38, title: '四阶段 ③ · 基地水晶一战定乾坤', objective: '双门牙塔与敌方主水晶（直接决出胜负！）', choices: finalChoices },
  ];
}

function buildOvertimeNode(overtimeNum, mechanics) {
  const hasElder = Boolean(mechanics?.hasElderDragon);
  if (overtimeNum === 1) {
    return {
      id: 'BLADDER_OVERTIME_1',
      stageIndex: 4,
      phaseKey: 'late',
      isOvertime: true,
      minute: 45,
      title: '第五阶段（加时）· 45分钟六神装大龙拉扯',
      objective: hasElder ? '双龙汇（大龙 + 远古巨龙）终极博弈' : '第二条大龙与三路高地拉扯',
      choices: [
        {
          id: 'ALL_IN_ENGAGE',
          label: '六神装闪现强开秒核心',
          desc: '全员六神装+合剂拉满，找准无闪现敌方C位强开一波',
          mods: { 团战: 9, 操作: 7, 反应: 6, 防守: -4 },
          variance: 1.4,
        },
        {
          id: 'SMITE_OBJECTIVE',
          label: '视野窒息控龙逼团',
          desc: '步步为营排光大龙/远古龙区视野，逼对手肉身探草失误',
          mods: { 意识: 9, 沟通: 8, 防守: 4 },
          variance: 1.0,
        },
        {
          id: 'COUNTER_ENGAGE',
          label: '守高地兵线防偷家反打',
          desc: '稳守超级兵线，等对手强拆门牙塔脱节时全员反打',
          mods: { 防守: 9, 团战: 7, 适应: 5 },
          variance: 0.95,
        },
      ],
    };
  }
  return {
    id: 'BLADDER_OVERTIME_2',
    stageIndex: 5,
    phaseKey: 'late',
    isOvertime: true,
    minute: 52,
    title: '第六阶段（史诗膀胱局）· 52分钟65秒复活终极一搏',
    objective: '基地水晶 · 一波定生死（复活时间 65 秒）',
    choices: [
      {
        id: 'CLUTCH_TEAMFIGHT',
        label: '50分钟屏息终极团战',
        desc: '复活时间超过65秒，任何一次阵亡都是直接被一波，操作与心态拉满！',
        mods: { 操作: 10, 反应: 9, 团战: 8 },
        variance: 1.45,
      },
      {
        id: 'BASE_RACE',
        label: '极限换家 / 绕后TP偷水晶',
        desc: '趁敌方全员在龙坑纠缠，果断传送偷拆门牙与主水晶！',
        mods: { 适应: 10, 支援: 8, 进攻: 6, 防守: -4 },
        variance: 1.5,
      },
      {
        id: 'COUNTER_ENGAGE',
        label: '门牙塔下绝境守家反杀',
        desc: '背靠泉水与门牙塔极限拉扯，打赢这波就能反推一波创造奇迹！',
        mods: { 防守: 10, 团战: 8, 反应: 6 },
        variance: 1.1,
      },
    ],
  };
}

function makeSeededRng(seed) {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function parseAgeFromBirth(birth, dateStr) {
  const bMatch = String(birth || '').match(/(19\d{2}|20\d{2})/);
  const cMatch = String(dateStr || '').match(/(20\d{2})/);
  if (bMatch && cMatch) {
    const age = Number(cMatch[1]) - Number(bMatch[1]);
    if (age >= 15 && age <= 40) return age;
  }
  return 21;
}

export function createSimState({
  matchMeta,
  mechanics,
  bluePlayers,
  redPlayers,
  userSide = 'BLUE',
  userRole = 'MID',
  opChampIds = [],
  t1ChampIds = [],
  t3ChampIds = [],
  loadouts = { BLUE: {}, RED: {} },
  coaches = { BLUE: null, RED: null },
  realismMode = 'REALISTIC',
  seriesContext = null,
  seed = Date.now(),
}) {
  const initRng = makeSeededRng((seed ^ 0x51a7b3) >>> 0);
  const tCtx = detectTournamentContext(
    { ...matchMeta, gameNum: seriesContext?.gameNum || matchMeta?.gameNum },
    mechanics
  );

  const initRoster = (arr, side, tag) =>
    ROLES.map((role, idx) => {
      const p = arr[idx] || {};
      const ability = p.ability || {};
      const ovr = p.ovr || calcOvr(ability, role);
      const ign = p.ign || `${role}`;
      const spot = LANE_SPOTS[side][role];
      const age = Number(p.age) || parseAgeFromBirth(p.birth, mechanics?.date);
      const playerObj = {
        side,
        teamTag: tag,
        role,
        roleCn: ROLE_CN[role],
        ign,
        fullName: formatPlayerFullName(tag, ign),
        isProtagonist: !!p.isProtagonist,
        champId: p.champId || 'Ahri',
        champName: p.champName || p.champId || '阿狸',
        champIcon: p.champIcon || `https://ddragon.leagueoflegends.com/cdn/16.11.1/img/champion/${p.champId || 'Ahri'}.png`,
        champArchetype: p.champArchetype || 'balanced',
        champPowerCurve: Array.isArray(p.champPowerCurve) ? p.champPowerCurve : null,
        proficiency: Number(p.proficiency) || 80,
        clutchBonus: Number(p.clutchBonus) || 0,
        condition: Number(p.condition) || 90,
        trait: p.trait || '',
        advantages: p.advantages || [],
        weaknesses: p.weaknesses || [],
        age,
        ability,
        ovr,
        morale: Math.max(-2, Math.min(2, Number(p.morale) || 0)),
        laneLead: 0,
        k: 0,
        d: 0,
        a: 0,
        streak: 0,
        cs: 0,
        gold: 500,
        items: p.isProtagonist ? [] : computePlayerItems({ ...p, gold: 500 }, mechanics.seasonNum),
        damage: 0,
        taken: 0,
        vision: 0,
        decisionBonus: 0,
        x: spot.x,
        y: spot.y,
        alive: true,
        justKilled: false,
      };
      const traitProfile = resolvePlayerTraitProfile(playerObj, tCtx, initRng);
      playerObj.traitProfile = traitProfile;
      playerObj.traitState = traitProfile.state || {};
      playerObj.traitShortTag = traitProfile.shortTag || '';
      return playerObj;
    });

  const blueTag = matchMeta.blueTag || 'BLUE';
  const redTag = matchMeta.redTag || 'RED';
  const blueRoster = initRoster(bluePlayers, 'BLUE', blueTag);
  const redRoster = initRoster(redPlayers, 'RED', redTag);

  // BO3 / BO5 跨局状态延续（上局 MVP 手感、惨败心态压力、第 4-5 局老将体力与大心脏觉醒）
  const seriesEffects = [];
  const prevSum = seriesContext?.prevGameSummary || null;
  if (prevSum && tCtx.gameNum >= 2) {
    const allPlayers = [...blueRoster, ...redRoster];
    if (prevSum.mvpIgn) {
      const mvpPl = allPlayers.find((p) => p.ign === prevSum.mvpIgn);
      if (mvpPl) {
        mvpPl.morale = Math.min(2, mvpPl.morale + 1);
        seriesEffects.push(`🔥 ${mvpPl.fullName} 延续上局 MVP 火热手感（开场士气 +1）`);
      }
    }
    const isStomp = prevSum.specialEnding === 'SPEEDRUN_1557' || prevSum.specialEnding === 'NEXUS_50HP' || (prevSum.goldDiffAbs || 0) >= 8000;
    if (isStomp && prevSum.loserTag) {
      const affected = [];
      for (const p of allPlayers) {
        if (p.teamTag === prevSum.loserTag && !p.traitProfile?.tiltImmune) {
          p.morale = Math.max(-2, p.morale - 1);
          affected.push(p.ign);
        }
      }
      if (affected.length) {
        seriesEffects.push(`🧊 ${prevSum.loserTag} 受上局失利影响开场承压（${affected.slice(0, 3).join('、')} 士气 -1，大心脏选手豁免）`);
      }
    }
  }
  if (tCtx.isBo5Late) {
    const tired = [];
    const awakened = [];
    for (const p of [...blueRoster, ...redRoster]) {
      const hasIronWill = Array.isArray(p.advantages) && p.advantages.includes('铁人自律');
      if (p.age >= 25 && !hasIronWill) {
        const drop = tCtx.isGame5 ? 9 : 5;
        p.condition = Math.max(64, p.condition - drop);
        tired.push(`${p.ign}(${p.age}岁)`);
      }
      if (p.traitProfile?.tiltImmune || p.clutchBonus > 0) {
        p.morale = Math.min(2, p.morale + 1);
        awakened.push(p.ign);
      }
    }
    if (awakened.length) seriesEffects.push(`💎 BO5 第 ${tCtx.gameNum} 局战歌响起！大心脏觉醒：${awakened.slice(0, 4).join('、')}`);
    if (tired.length) seriesEffects.push(`💦 BO5 拉满体能考验：老将 ${tired.slice(0, 4).join('、')} 出现轻微疲劳`);
  }

  const userRoster = userSide === 'BLUE' ? blueRoster : redRoster;
  const protagonist = userRoster.find((p) => p.isProtagonist) || userRoster.find((p) => p.role === userRole) || userRoster[0];
  const nodes = buildMatchNodes(mechanics, userRole);

  const protagLoadout = loadouts?.[userSide]?.[userRole] || null;
  const hasFlashSpell = !protagLoadout || protagLoadout.spellD === 'Flash' || protagLoadout.spellF === 'Flash';

  const sim = {
    matchMeta,
    mechanics,
    tCtx,
    realismMode: realismMode === 'LEGEND' ? 'LEGEND' : 'REALISTIC',
    seriesContext,
    seriesEffects,
    opChampIds,
    t1ChampIds,
    t3ChampIds,
    loadouts,
    coaches,
    mapAsset: resolveRiftMapAsset(mechanics.seasonNum),
    userSide,
    userRole,
    nodes,
    nodeIndex: 0,
    finished: false,
    winner: null,
    mvp: null,
    svp: null,
    lastTacticDuel: null,
    specialEnding: null, // 'SPEEDRUN_1557' | 'MID_STOMP' | 'BLADDER_50M' | 'NEXUS_50HP'
    isBladderGame: false,
    pendingSpecialChoice: null, // 1557 / NEXUS_50HP / LOW_HP_RECALL 弹窗抉择
    sentStageIndices: [],
    sentEventUpTo: 0, // 已经发给正文 AI 的事件截止游标（支持多阶段攒着一起发）
    laneStates: Object.fromEntries(
      ROLES.map((r) => [r, { role: r, roleCn: ROLE_CN[r], blueLead: 0, goldGap: 0, status: 'EVEN' }])
    ),
    activeVoiceCall: null,
    voiceCallHistory: [],
    unifiedShotcall: Boolean(matchMeta?.unifiedShotcall),
    shop: {
      unspentGold: protagonist ? protagonist.gold : 500,
      inventoryIds: [],
      manualShopUsed: false,
      trinket: 'YELLOW_WARD', // 免费独立饰品格：YELLOW_WARD(监视图腾/假眼) | ORACLE_LENS(神谕透镜/扫描) | FARSIGHT(远见改造/蓝眼)
      autoBuyEnabled: Boolean(matchMeta?.autoBuyEnabled),
      hasFlash: hasFlashSpell,
      flashReady: hasFlashSpell,
      itemEvents: [],
    },
    minute: 0,
    seed,
    rngState: seed,
    teams: {
      BLUE: {
        tag: blueTag,
        kills: 0,
        towers: 0,
        dragons: 0,
        heralds: 0,
        grubs: 0,
        barons: 0,
        elders: 0,
        atakhan: 0,
        baronBuffWaves: 0,
        elderBuffWaves: 0,
        heraldPendingPush: false,
        gold: 2500,
        players: blueRoster,
      },
      RED: {
        tag: redTag,
        kills: 0,
        towers: 0,
        dragons: 0,
        heralds: 0,
        grubs: 0,
        barons: 0,
        elders: 0,
        atakhan: 0,
        baronBuffWaves: 0,
        elderBuffWaves: 0,
        heraldPendingPush: false,
        gold: 2500,
        players: redRoster,
      },
    },
    goldTimeline: [{ minute: 0, diff: 0 }],
    events: [],
    lastBanner: null,
    lastSkirmish: null,
  };

  sim.activeVoiceCall = sim.unifiedShotcall ? null : generateTeammateVoiceCall({ sim, node: nodes[0], rng: initRng });
  return sim;
}

function getProtagonist(sim) {
  const t = sim.teams[sim.userSide];
  return t.players.find((p) => p.isProtagonist) || t.players.find((p) => p.role === sim.userRole) || t.players[0];
}

function syncProtagonistShopItemsToPlayer(sim) {
  const protag = getProtagonist(sim);
  if (!protag || !sim.shop) return;
  protag.items = (sim.shop.inventoryIds || [])
    .map((id) => SHOP_ITEMS_BY_ID[id])
    .filter(Boolean)
    .map((it) => ({
      id: it.id,
      name: it.name,
      cost: it.cost,
      icon: getItemIconUrl(it),
      isCompleted:
        ['LEGENDARY', 'MYTHIC', 'BOOTS', 'COMPLETED'].includes(String(it.tier || '').toUpperCase()) &&
        String(it.id) !== '1001',
      kind: it.tier,
    }));
}

/**
 * 判定 S15+ 先机任务（三阶进化鞋：灵能使之靴等）是否已解锁
 * 条件：比赛推进到第 3 阶段（≥20 分钟）且主角已拥有 ≥2 件传说装备（或己方推塔≥2且控≥2组资源）
 */
export function isFeatsQuestUnlocked(sim) {
  if (!sim) return false;
  if ((sim.mechanics?.seasonNum || 15) < 15) return false;
  if ((sim.minute || 0) < 20) return false;
  const legendaryCnt = (sim.shop?.inventoryIds || []).filter((id) => SHOP_ITEMS_BY_ID[String(id)]?.tier === 'LEGENDARY').length;
  const uTeam = sim.teams?.[sim.userSide];
  const epicObj = (uTeam?.dragons || 0) + (uTeam?.heralds || 0) + (uTeam?.grubs >= 3 ? 1 : 0) + (uTeam?.barons || 0);
  return legendaryCnt >= 2 || ((uTeam?.towers || 0) >= 2 && epicObj >= 2);
}

/**
 * 玩家在局内装备商店自由购买装备（实时扣除未花费金币 + 合成件自动抵扣 + S15+三阶鞋先机校验）
 */
export function protagonistBuyItem(sim, itemId) {
  if (!sim || !sim.shop) return { ok: false, reason: '商店未就绪' };
  const res = buyShopItem(sim.shop.inventoryIds, sim.shop.unspentGold, itemId, {
    featsUnlocked: isFeatsQuestUnlocked(sim),
    seasonNum: sim.mechanics?.seasonNum || 15,
  });
  if (!res.ok) return res;
  sim.shop.unspentGold = res.gold;
  sim.shop.inventoryIds = res.inventoryIds;
  sim.shop.manualShopUsed = true;
  syncProtagonistShopItemsToPlayer(sim);
  return res;
}

/**
 * 玩家出售指定装备栏位（70% 折价返还金币）
 */
export function protagonistSellItem(sim, slotIdx) {
  if (!sim || !sim.shop) return { ok: false, reason: '商店未就绪' };
  const res = sellShopItem(sim.shop.inventoryIds, sim.shop.unspentGold, slotIdx);
  if (!res.ok) return res;
  sim.shop.unspentGold = res.gold;
  sim.shop.inventoryIds = res.inventoryIds;
  sim.shop.manualShopUsed = true;
  syncProtagonistShopItemsToPlayer(sim);
  return { ...res, soldItem: res.item };
}

/**
 * 免费切换独立饰品格（不占 6 格装备栏、0 金币：黄眼假眼 / 红扫描 / 蓝远见）
 */
export const TRINKET_OPTIONS = {
  YELLOW_WARD: { id: 'YELLOW_WARD', name: '监视图腾（假眼）', icon: '🟡', desc: '免费插假眼保护对线与河道视野，大幅降低没买真眼被抓风险' },
  ORACLE_LENS: { id: 'ORACLE_LENS', name: '神谕透镜（扫描）', icon: '🔴', desc: '免费排眼清视野，提升抢龙与游走先手成功率' },
  FARSIGHT: { id: 'FARSIGHT', name: '远见改造（蓝眼）', icon: '🔵', desc: '中后期远距离照亮大龙/远古龙草丛，防脸探草丛被开' },
};

export function setProtagonistTrinket(sim, trinketId = 'YELLOW_WARD') {
  if (!sim?.shop || !TRINKET_OPTIONS[trinketId]) return { ok: false, reason: 'INVALID_TRINKET' };
  sim.shop.trinket = trinketId;
  return { ok: true, trinket: TRINKET_OPTIONS[trinketId] };
}

/**
 * 懒人一键按推荐出装购买
 */
export function protagonistAutoBuy(sim) {
  if (!sim || !sim.shop) return { ok: false, bought: [] };
  const protag = getProtagonist(sim);
  const seasonNum = sim.mechanics?.seasonNum || 15;
  const recIds = getRecommendedItemIds(protag?.role || sim.userRole, protag?.champArchetype || 'balanced', seasonNum, protag?.champId || '');
  const bought = [];
  for (const id of recIds) {
    if (sim.shop.inventoryIds.includes(id)) continue;
    const res = protagonistBuyItem(sim, id);
    if (res.ok) bought.push(res.item.name);
  }
  return { ok: bought.length > 0, bought };
}

/**
 * 英雄熟练度系数（严格对齐世界书 [选手]能力体系 6 档标准）
 */
export function getProficiencyFactor(prof) {
  const v = Number(prof) || 75;
  if (v >= 95) return 1.10;
  if (v >= 90) return 1.06;
  if (v >= 85) return 1.03;
  if (v >= 75) return 1.00;
  if (v >= 65) return 0.92;
  return 0.85;
}

export function setSimRealismMode(sim, mode) {
  if (!sim) return 'REALISTIC';
  sim.realismMode = mode === 'LEGEND' ? 'LEGEND' : 'REALISTIC';
  return sim.realismMode;
}

/**
 * 敌方 NPC 对称视野/保命装/合剂评估（与主角商店单人维度严格对称，绝不双边重复计分）
 */
function evaluateEnemyInventoryCombatState(enemyTeam, stageGroup, rng, sideLabel = '敌方') {
  const logs = [];
  let bonus = 0;
  const players = enemyTeam?.players || [];
  if (!players.length) return { bonus: 0, logs: [], saveHolderSet: new Set() };

  const avgGold = players.reduce((s, p) => s + (p.gold || 500), 0) / players.length;
  const saveHolderSet = new Set();
  const sup = players.find((p) => p.role === 'SUP') || players[0];
  const jug = players.find((p) => p.role === 'JUG') || players[0];
  const visAvg = ((Number(sup?.ability?.意识) || sup?.ovr || 80) + (Number(jug?.ability?.意识) || jug?.ovr || 80)) / 2;

  if (stageGroup <= 1) {
    const wardChance = Math.min(0.62, Math.max(0.28, (visAvg - 70) / 42));
    if (rng() < wardChance) {
      bonus += 1.2;
      logs.push(`👁️ ${sideLabel}视野严谨：${enemyTeam.tag} 提前布下控制守卫化解河道绕后（${sideLabel} +1.2 战力）`);
    } else if (rng() < 0.30) {
      bonus -= 1.2;
      logs.push(`⚠️ ${sideLabel}视野出现盲区：${enemyTeam.tag} 边路缺乏真眼保护露出破绽（${sideLabel} -1.2 战力）`);
    }
  } else if (stageGroup >= 2) {
    const carries = players.filter((p) => p.role === 'MID' || p.role === 'ADC' || p.role === 'TOP');
    const explicitSave = carries.find((p) =>
      (p.items || []).some((it) => /中娅|沙漏|守护天使|复活甲|水银|饮魔刀|女妖/.test(it.name || ''))
    );
    const highGoldCarry = carries.sort((a, b) => (b.gold || 0) - (a.gold || 0))[0];
    if (explicitSave && rng() < 0.60) {
      saveHolderSet.add(explicitSave);
      bonus += 1.5;
      logs.push(`🛡️ ${sideLabel}保命装立功：${explicitSave.fullName} 关键保命装规避集火（${sideLabel} +1.5 战力）`);
    } else if (avgGold >= 9200 && highGoldCarry && rng() < 0.34) {
      saveHolderSet.add(highGoldCarry);
      bonus += 1.3;
      logs.push(`🛡️ ${sideLabel}保命装生效：${highGoldCarry.fullName} 掏出秒表/复活甲顶住先手秒杀（${sideLabel} +1.3 战力）`);
    }
  }

  if (stageGroup >= 3 && avgGold >= 11500 && rng() < 0.55) {
    bonus += 1.1;
    logs.push(`🧪 ${sideLabel}终极合剂拉满：${enemyTeam.tag} 全员嗑药迎战决胜团（${sideLabel} +1.1 战力）`);
  }

  return { bonus, logs, saveHolderSet };
}

/**
 * 智能敌方 AI 教练决策引擎（读取经济差、龙魂听牌、教练风格/应变、优势路压制，告别纯随机瞎选！）
 */
function pickSmartEnemyChoice({ sim, node, enemyTeam, userTeam, enemyCoach, rng }) {
  const choices = node.choices || [];
  if (!choices.length) return null;
  if (choices.length === 1) return choices[0];

  const enemySide = sim.userSide === 'BLUE' ? 'RED' : 'BLUE';
  const enemyGoldLead = enemySide === 'BLUE'
    ? sim.teams.BLUE.gold - sim.teams.RED.gold
    : sim.teams.RED.gold - sim.teams.BLUE.gold;
  const style = String(enemyCoach?.coachStats?.style || '均衡');
  const macro = Number(enemyCoach?.coachStats?.macro) || 82;
  const adapt = Number(enemyCoach?.coachStats?.adapt) || 82;
  const soulPoint = (enemyTeam.dragons >= 3 || userTeam.dragons >= 3);

  let enemyBestLaneLead = 0;
  let enemyLosingLanes = 0;
  for (const r of ROLES) {
    const ls = sim.laneStates?.[r];
    if (!ls) continue;
    const eLead = enemySide === 'BLUE' ? ls.blueLead : -ls.blueLead;
    if (eLead > enemyBestLaneLead) enemyBestLaneLead = eLead;
    if (eLead <= -1.2) enemyLosingLanes += 1;
  }

  const stageGroup = node.stageGroup ?? Math.min(3, Math.floor((sim.nodeIndex || 0) / 3));
  const enemyCurve = evaluateTeamPowerCurve(enemyTeam.players, stageGroup);
  const userCurve = evaluateTeamPowerCurve(userTeam.players, stageGroup);
  const curveEdge = enemyCurve.phaseBonus - userCurve.phaseBonus;

  // 统计敌方近期连续避战/换资源波次，防止后期阵容 AI 变成“千年缩头乌龟”把把不接团
  let consecEnemyAvoid = 0;
  for (let i = (sim.events || []).length - 1; i >= 0; i--) {
    const ev = sim.events[i];
    if (ev?.isMacroExchange) consecEnemyAvoid += 1;
    else break;
  }
  const enemyDragonDeficit = (userTeam.dragons || 0) - (enemyTeam.dragons || 0);

  const scored = choices.map((ch) => {
    const tac = evaluateTeamTacticalBonus({
      team: enemyTeam,
      nodeIndex: sim.nodeIndex,
      stageGroup,
      choiceId: ch.id,
      opChampIds: sim.opChampIds,
      t1ChampIds: sim.t1ChampIds,
      t3ChampIds: sim.t3ChampIds,
      loadouts: sim.loadouts?.[enemySide] || {},
      seasonNum: sim.mechanics?.seasonNum,
    });
    let score = (tac.bonus || 0) * 1.1;

    // 阵容前中后期曲线驱动：温和体现风格，不再叠加 3 遍把后期阵锁死在无脑避战
    if (stageGroup <= 1 && curveEdge <= -2.4) {
      if (ch.id === 'SAFE_FARM' || ch.id === 'DEFEND_SCALE' || ch.id === 'CROSS_MAP_TRADE') score += 2.6;
      if (ch.id === 'CONTEST_DRAGON' || ch.id === 'CONTEST_HERALD' || ch.id === 'DIVE_SIDELANE' || ch.id === 'AGGRESSIVE_LANE') score -= 1.8;
    } else if (stageGroup <= 1 && curveEdge >= 2.4) {
      if (ch.id === 'JUNGLE_OBJECTIVE' || ch.id === 'CONTEST_DRAGON' || ch.id === 'CONTEST_HERALD' || ch.id === 'AGGRESSIVE_LANE' || ch.id === 'DIVE_SIDELANE') score += 3.4;
      if (ch.id === 'SAFE_FARM' || ch.id === 'DEFEND_SCALE') score -= 3.2;
    } else if (stageGroup >= 2 && curveEdge >= 2.4) {
      if (ch.id === 'FORCE_BARON' || ch.id === 'ALL_IN_ENGAGE' || ch.id === 'CONTEST_DRAGON' || ch.id === 'SMITE_OBJECTIVE') score += 3.2;
    }

    // 连续避战疲劳衰减 + 丢龙压力：连避后逐步提升接团/抢资源意愿，已有经济优势则不继续缩壳
    if (consecEnemyAvoid >= 1 && (AVOID_CHOICES.has(ch.id) || ch.id === 'CROSS_MAP_TRADE')) {
      score -= consecEnemyAvoid * 2.4;
    }
    if (enemyDragonDeficit >= 2 && (ch.id === 'CONTEST_DRAGON' || ch.id === 'SMITE_OBJECTIVE' || ch.id === 'CONTEST_HERALD')) {
      score += 3.2;
    }
    if (enemyGoldLead >= 900 && AVOID_CHOICES.has(ch.id)) {
      score -= 2.8;
    }

    if (enemyGoldLead >= 2200) {
      if (COMBAT_CHOICES.has(ch.id) || ch.id === 'FORCE_BARON' || ch.id === 'CONTEST_HERALD') score += 5.0;
      if (ch.id === 'SAFE_FARM' || ch.id === 'DEFEND_SCALE') score -= 4.2;
    } else if (enemyGoldLead <= -2200) {
      if (MACRO_CHOICES.has(ch.id) || ch.id === 'COUNTER_ENGAGE' || ch.id === 'PICK_OFF') score += 4.2;
      if (ch.id === 'ALL_IN_ENGAGE' || ch.id === 'DIVE_SIDELANE') score -= 3.0;
    } else if (soulPoint && (ch.id === 'CONTEST_DRAGON' || ch.id === 'SMITE_OBJECTIVE')) {
      score += 4.5;
    }

    if (enemyBestLaneLead >= 1.6 && (ch.id === 'DIVE_SIDELANE' || ch.id === 'AGGRESSIVE_LANE' || ch.id === 'CROSS_MAP_TRADE')) {
      score += 2.4;
    }
    if (enemyLosingLanes >= 2 && (ch.id === 'CROSS_MAP_TRADE' || ch.id === 'PICK_OFF' || ch.id === 'DEFEND_SCALE')) {
      score += 2.0;
    }

    if (/进攻|打架|血腥|压制/.test(style) && COMBAT_CHOICES.has(ch.id)) score += 2.6;
    if (/运营|韩式|控图|稳健/.test(style) && (MACRO_CHOICES.has(ch.id) || VISION_CHOICES.has(ch.id))) score += 1.6;
    if (/奇招|科研|团战/.test(style) && (ch.id === 'PICK_OFF' || ch.id === 'BASE_RACE' || ch.id === 'ALL_IN_ENGAGE')) score += 2.2;

    const noiseScale = Math.max(2.2, 8.2 - ((macro + adapt) / 2 - 72) * 0.24);
    score += (rng() - 0.5) * noiseScale;
    return { ch, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].ch;
}

/**
 * 计算单人有效战力（支持真实 5v5 对称生态 vs 传奇主角模式）
 */
function calcPlayerEffectiveScore(p, mods = {}, stageGroup = 0, traitEval = null, realismMode = 'REALISTIC', oppGold = null) {
  const stateFactor = 0.85 + 0.15 * (p.condition / 100);
  const profFactor = getProficiencyFactor(p.proficiency);
  let modBonus = 0;
  for (const [dim, delta] of Object.entries(mods)) {
    const baseVal = Number(p.ability?.[dim]) || p.ovr;
    modBonus += (baseVal / 100) * delta;
  }
  const clutchEdge =
    realismMode === 'LEGEND' && stageGroup >= 2 && p.clutchBonus ? Number(p.clutchBonus) * 18 : 0;
  // 按对位相对有效装备经济差计算压制（主角扣除未花金币，杜绝揣着 15000G 空装白嫖满额 goldEdge！）
  const refGold = Number.isFinite(oppGold) ? oppGold : 3000;
  const effGold = p.isProtagonist ? Math.max(500, (p.gold || 500) - (Number(p._unspentGold) || 0)) : (p.gold || 500);
  const goldEdge = Math.max(-3.0, Math.min(3.5, (effGold - refGold) / 1450));
  const moraleBonus = getMoraleMeta(p.morale).powerBonus * 0.72;
  const traitPower = (traitEval?.fightBonus || 0) + (traitEval?.laneBonus || 0) * 0.42;
  return p.ovr * stateFactor * profFactor + modBonus + clutchEdge + goldEdge + moraleBonus + traitPower;
}

/**
 * 严格判定当前对局状态下 35 分钟+ 是否满足「远古巨龙」真实刷新条件：
 * - S1–S5（2016.05 前）：无远古龙（false）
 * - S6–S9（2016.05–2019.10，龙魂机制前）：35 分钟后直接刷新远古巨龙（true）
 * - S10–S16（2019.11 起，元素龙魂时代）：必须已有任意一方率先集齐 4 条小龙锁定龙魂，才允许刷新远古巨龙！
 */
export function canElderDragonSpawn(sim) {
  if (!sim?.mechanics?.hasElderDragon) return false;
  if (sim.mechanics.hasDragonSoul) {
    const bDrakes = Number(sim.teams?.BLUE?.dragons) || 0;
    const rDrakes = Number(sim.teams?.RED?.dragons) || 0;
    return bDrakes >= 4 || rDrakes >= 4;
  }
  return true;
}

/**
 * 结合五路对位与「团队木桶短板效应」评估全队团战综合战力
 */
function evaluateTeamPowerWithBarrel({
  team,
  oppTeam,
  mods = {},
  oppMods = {},
  stageGroup = 0,
  coach = null,
  traitMap,
  realismMode = 'REALISTIC',
  laneStates = {},
  side = 'BLUE',
}) {
  let sum = 0;
  let superstarBonus = 0;
  let teamAura = 0;
  let losingLanesCount = 0;
  const collapsingRoles = [];

  for (let i = 0; i < team.players.length; i++) {
    const p = team.players[i];
    const opp = oppTeam.players[i] || oppTeam.players[0];
    const pTrait = traitMap.get(p) || {};
    const oTrait = traitMap.get(opp) || {};

    const myScore = calcPlayerEffectiveScore(p, mods, stageGroup, pTrait, realismMode, opp?.gold);
    const oppScore = calcPlayerEffectiveScore(opp, oppMods, stageGroup, oTrait, realismMode, p?.gold);
    const roleDiff = myScore - oppScore;

    // 真实 5v5 模式：单点领先超过 +6 后收益递减（单点血C难凭一己之力抵消三路全崩）
    let adjustedScore = myScore;
    if (realismMode === 'REALISTIC' && roleDiff > 6) {
      adjustedScore = oppScore + 6 + (roleDiff - 6) * 0.45;
    }

    sum += adjustedScore;
    teamAura += pTrait.teamAura || 0;

    // 94+ 巨星溢价：真实 5v5 模式下严格按 5 人均值折算（除以 5 且温和线性封顶），彻底根治双 96 银河战舰凭空白嫖 +6.91 战力、96.5% 碾压全联盟的失真！
    if (p.ovr >= 94) {
      if (realismMode === 'LEGEND') {
        const mult = p.isProtagonist ? 1.5 : 0.45;
        superstarBonus += Math.pow(p.ovr - 93, 1.4) * mult;
      } else {
        superstarBonus += Math.min(2.4, (p.ovr - 93) * 0.65) / 5;
      }
    }

    // 严禁“看身份证直接判崩盘”：必须有真实对位经济落后（≥950G）或多次阵亡伴随经济劣势（≥2死且落后≥500G）才算真正短板！
    const ls = laneStates?.[p.role];
    const cumLead = ls ? (side === 'BLUE' ? ls.blueLead : -ls.blueLead) : 0;
    const myGold = Number(p.gold) || 500;
    const oppGold = Number(opp?.gold) || 500;
    const realGoldBehind = oppGold - myGold;
    const realDeaths = Number(p.d) || 0;
    const trulyCollapsing =
      realGoldBehind >= 950 ||
      (realDeaths >= 2 && realGoldBehind >= 500) ||
      (cumLead <= -2.2 && realGoldBehind >= 600);
    if (trulyCollapsing) {
      losingLanesCount += 1;
      collapsingRoles.push(`${p.roleCn}(${p.ign})`);
    }
  }

  // 木桶短板拖累：因为经济差已通过 goldEdge 生效，此处只对真正被打爆的多路突破口施加温和协同扣分，杜绝双重重罚
  let barrelDrag = 0;
  if (realismMode === 'REALISTIC') {
    if (losingLanesCount === 2) barrelDrag = -0.6;
    else if (losingLanesCount === 3) barrelDrag = -1.2;
    else if (losingLanesCount >= 4) barrelDrag = -1.8;
  }

  // 团队光环同样按 5v5 尺度收敛（REALISTIC 封顶 [-1.2, +1.5]，不再动辄 +4.5 盖过全队实力差）
  const boundedAura = realismMode === 'LEGEND'
    ? Math.max(-2.5, Math.min(3.2, teamAura * 0.75))
    : Math.max(-1.2, Math.min(1.5, teamAura * 0.42));

  const coachMacro = coach?.coachStats?.macro ? (coach.coachStats.macro - 80) * 0.14 : 0;
  const coachAdapt = stageGroup >= 2 && coach?.coachStats?.adapt ? (coach.coachStats.adapt - 80) * 0.12 : 0;

  return {
    power: sum / 5 + superstarBonus + boundedAura + barrelDrag + coachMacro + coachAdapt,
    barrelDrag,
    losingLanesCount,
    collapsingRoles,
  };
}

function pickWeightedPlayer(players, weightFn, rng) {
  if (!players.length) return null;
  const weights = players.map((p) => Math.max(0.01, Number(weightFn(p)) || 0.01));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < players.length; i++) {
    r -= weights[i];
    if (r <= 0) return players[i];
  }
  return players[players.length - 1];
}

// 战术博弈克制链（克制 +2.2 / 被反制 -2.2：避免纯剪刀石头布碾压阵容曲线与硬实力！避战 vs 控资源走和平换资源而非克制团灭）
const TACTIC_COUNTER_MAP = {
  JUNGLE_OBJECTIVE: 'AGGRESSIVE_LANE',
  CONTEST_DRAGON: 'DIVE_SIDELANE',
  DIVE_SIDELANE: 'CROSS_MAP_TRADE',
  CONTEST_HERALD: 'DIVE_SIDELANE',
  CROSS_MAP_TRADE: 'CONTEST_HERALD',
  POKE_SIEGE: 'PICK_OFF',
  PICK_OFF: 'DEFEND_SCALE',
  FORCE_BARON: 'PICK_OFF',
  ALL_IN_ENGAGE: 'COUNTER_ENGAGE',
  SMITE_OBJECTIVE: 'ALL_IN_ENGAGE',
  COUNTER_ENGAGE: 'SMITE_OBJECTIVE',
  CLUTCH_TEAMFIGHT: 'BASE_RACE',
  BASE_RACE: 'COUNTER_ENGAGE',
};

const COMBAT_CHOICES = new Set(['AGGRESSIVE_LANE', 'DIVE_SIDELANE', 'PICK_OFF', 'ALL_IN_ENGAGE', 'CLUTCH_TEAMFIGHT']);
const MACRO_CHOICES = new Set(['SAFE_FARM', 'CROSS_MAP_TRADE', 'DEFEND_SCALE', 'BASE_RACE', 'POKE_SIEGE']);
const VISION_CHOICES = new Set(['JUNGLE_OBJECTIVE', 'CONTEST_HERALD', 'CONTEST_DRAGON', 'FORCE_BARON', 'SMITE_OBJECTIVE', 'COUNTER_ENGAGE']);
const AVOID_CHOICES = new Set(['SAFE_FARM', 'DEFEND_SCALE']);
const OBJECTIVE_CONTEST_CHOICES = new Set(['JUNGLE_OBJECTIVE', 'CONTEST_DRAGON', 'CONTEST_HERALD', 'FORCE_BARON', 'SMITE_OBJECTIVE']);

const CHOICE_EFFECT_LABEL = {
  AGGRESSIVE_LANE: '强压换血·单杀爆发↑',
  JUNGLE_OBJECTIVE: '野区联动·控龙视野↑',
  SAFE_FARM: '稳健控线·补刀防守↑',
  CONTEST_DRAGON: '集结龙坑·元素小龙↑',
  CONTEST_HERALD: '抱团接团·先锋推塔↑',
  CROSS_MAP_TRADE: '跨图换塔·发育牵制↑',
  DIVE_SIDELANE: '多人越塔·滚雪球爆发↑',
  POKE_SIEGE: '兵线消耗·拆塔拉扯↑',
  FORCE_BARON: '大龙逼团·团战沟通↑',
  PICK_OFF: '蹲草抓单·先手秒核↑',
  DEFEND_SCALE: '守线发育·高地防守↑',
  ALL_IN_ENGAGE: '果断强开·全员爆发↑',
  SMITE_OBJECTIVE: '卡位拼惩·龙区掌控↑',
  COUNTER_ENGAGE: '后手反打·保核拉扯↑',
  CLUTCH_TEAMFIGHT: '终极决战·操作拉满↑',
  BASE_RACE: '奇兵偷家·兵线牵制↑',
};

function evaluateTacticDuel(userChoice, enemyChoice) {
  const uEff = CHOICE_EFFECT_LABEL[userChoice?.id] || '标准运营';
  const eEff = CHOICE_EFFECT_LABEL[enemyChoice?.id] || '标准应对';
  if (!userChoice || !enemyChoice) {
    return { verdict: 'EVEN', bonus: 0, userEffect: uEff, enemyEffect: eEff, summary: '双方战术正面碰撞（均势博弈）' };
  }
  // 一方避战发育、另一方控资源：属于合理的「资源换发育」博弈，不触发离谱猜拳克制
  if (
    (AVOID_CHOICES.has(userChoice.id) && OBJECTIVE_CONTEST_CHOICES.has(enemyChoice.id)) ||
    (AVOID_CHOICES.has(enemyChoice.id) && OBJECTIVE_CONTEST_CHOICES.has(userChoice.id))
  ) {
    return {
      verdict: 'TRADE',
      bonus: 0,
      userChoiceId: userChoice.id,
      enemyChoiceId: enemyChoice.id,
      userChoiceLabel: userChoice.label,
      enemyChoiceLabel: enemyChoice.label,
      userEffect: uEff,
      enemyEffect: eEff,
      summary: `🔄 资源与发育置换：我方【${userChoice.label}】 vs 敌方【${enemyChoice.label}】（避开正面硬拼，各取所需）`,
    };
  }
  if (TACTIC_COUNTER_MAP[userChoice.id] === enemyChoice.id) {
    return {
      verdict: 'COUNTER',
      bonus: 2.2,
      userChoiceId: userChoice.id,
      enemyChoiceId: enemyChoice.id,
      userChoiceLabel: userChoice.label,
      enemyChoiceLabel: enemyChoice.label,
      userEffect: uEff,
      enemyEffect: eEff,
      summary: `🎯 战术先手占优：我方【${userChoice.label}】压制敌方【${enemyChoice.label}】（+2.2 战术红利）`,
    };
  }
  if (TACTIC_COUNTER_MAP[enemyChoice.id] === userChoice.id) {
    return {
      verdict: 'COUNTERED',
      bonus: -2.2,
      userChoiceId: userChoice.id,
      enemyChoiceId: enemyChoice.id,
      userChoiceLabel: userChoice.label,
      enemyChoiceLabel: enemyChoice.label,
      userEffect: uEff,
      enemyEffect: eEff,
      summary: `⚠️ 战术略处下风：敌方【${enemyChoice.label}】针对我方【${userChoice.label}】（-2.2 战术红利）`,
    };
  }
  return {
    verdict: 'EVEN',
    bonus: 0,
    userChoiceId: userChoice.id,
    enemyChoiceId: enemyChoice.id,
    userChoiceLabel: userChoice.label,
    enemyChoiceLabel: enemyChoice.label,
    userEffect: uEff,
    enemyEffect: eEff,
    summary: `⚔️ 决策正面碰撞：我方【${userChoice.label}】 vs 敌方【${enemyChoice.label}】（硬实力与阵容发力期对决）`,
  };
}

/**
 * 处理弹性节奏 / 特殊抉择（1557 速通 / 50 滴血守家 / 残血贪塔皮 vs 回城逛商店）
 */
export function resolveSpecialChoice(sim, actionId) {
  if (!sim || !sim.pendingSpecialChoice) return { ok: false, reason: '当前无待处理特殊事件' };
  const sp = sim.pendingSpecialChoice;
  sim.pendingSpecialChoice = null;
  const rng = makeSeededRng(sim.rngState + 31337);
  sim.rngState = (sim.rngState + 9973) >>> 0;

  if (sp.type === 'SPEEDRUN_1557') {
    if (actionId === 'SPEEDRUN_PUSH') {
      const leadSide = sp.leadSide || sim.userSide;
      const wTeam = sim.teams[leadSide];
      const lSide = leadSide === 'BLUE' ? 'RED' : 'BLUE';
      const lTeam = sim.teams[lSide];
      sim.minute = Math.min(17, Math.max(15, sim.minute));
      wTeam.towers = Math.max(wTeam.towers, 9);
      sim.specialEnding = 'SPEEDRUN_1557';
      const ev = {
        nodeIndex: sim.nodeIndex,
        minute: sim.minute,
        title: '名场面速通 · 1557 极速平推',
        userChoice: '🔥 1557 一波平推！',
        enemyChoice: '高地绝望防守',
        winnerSide: leadSide,
        userWonNode: leadSide === sim.userSide,
        outcomeTier: 'CRUSH',
        calloutType: 'ACE',
        kills: [`${wTeam.tag} 借巨大经济差强拆中路高地与双门牙，${sim.minute} 分钟闪电推平 ${lTeam.tag} 水晶！`],
        objectives: [`${wTeam.tag} 达成 ${sim.minute} 分钟 1557 级极速速通！`],
        goldDiff: sim.teams.BLUE.gold - sim.teams.RED.gold,
        userGoldDelta: 1500,
        summary: `[${sim.minute}分钟 · 1557 极速平推] ${wTeam.tag} 放弃慢运营，凭 ${(Math.abs(sim.teams.BLUE.gold - sim.teams.RED.gold) / 1000).toFixed(1)}k 恐怖经济差直接中推平掉高地与主水晶，缔造载入史册的极速碾压局！`,
      };
      sim.events.push(ev);
      finalizeSim(sim, leadSide);
      return { ok: true, finished: true, event: ev, specialEnding: 'SPEEDRUN_1557' };
    }
    return { ok: true, finished: false, message: '选择稳健运营，进入下一阶段' };
  }

  if (sp.type === 'NEXUS_50HP') {
    const userTeam = sim.teams[sim.userSide];
    const enemySide = sim.userSide === 'BLUE' ? 'RED' : 'BLUE';
    const enemyTeam = sim.teams[enemySide];
    const protag = getProtagonist(sim);
    const invState = evaluateInventoryCombatState(sim.shop?.inventoryIds || []).flags;
    const defenseBonus = (invState.hasZhonya || invState.hasGA ? 0.18 : 0) + (protag && protag.ovr >= 90 ? 0.12 : 0);
    const success = actionId === 'MIRACLE_DEFENSE' ? rng() < 0.62 + defenseBonus : rng() < 0.48 + defenseBonus;
    const winSide = success ? sim.userSide : enemySide;
    const winTeam = sim.teams[winSide];
    const loseTeam = sim.teams[winSide === 'BLUE' ? 'RED' : 'BLUE'];
    // 物理自洽守恒：任何通过 50 滴血翻盘/偷家点爆主水晶的胜方，必然已推进破掉高地与双门牙（至少 ≥7 座塔；败方若曾压到 50 血也至少 ≥6 座塔）
    winTeam.towers = Math.min(11, Math.max(winTeam.towers || 0, 7));
    loseTeam.towers = Math.min(11, Math.max(loseTeam.towers || 0, 6));
    sim.specialEnding = 'NEXUS_50HP';
    sim.minute = Math.max(sim.minute, 48);
    const ev = {
      nodeIndex: sim.nodeIndex,
      minute: sim.minute,
      title: '史诗名场面 · 基地 50 滴血生死一线',
      userChoice: actionId === 'MIRACLE_DEFENSE' ? '🛡️ 基地 50 滴血极限守家反推！' : '⚡ 孤注一掷换家偷水晶！',
      enemyChoice: '全员强拆主水晶',
      winnerSide: winSide,
      userWonNode: winSide === sim.userSide,
      outcomeTier: 'WIN',
      calloutType: 'ACE',
      kills: [
        success
          ? `主水晶仅剩 50 滴血瞬间，${protag ? protag.fullName : userTeam.tag} 极限反杀敌方拆家核心，全员残血顺着兵线连破高地与双门牙塔完成史诗反推！`
          : `${enemyTeam.tag} 借大后期超级兵一波推穿高地与双门牙塔，顶着最后集火点爆主水晶！`,
      ],
      objectives: [success ? `${userTeam.tag} 缔造基地 50 滴血史诗级翻盘！` : `${enemyTeam.tag} 推穿双门牙惊险点爆水晶赢下膀胱大战`],
      goldDiff: sim.teams.BLUE.gold - sim.teams.RED.gold,
      userGoldDelta: 0,
      summary: `[${sim.minute}分钟 · 基地 50 滴血翻盘战] ${success ? `${userTeam.tag} 在主水晶只剩 50 滴血的绝境下完成惊天反杀并顺势连破高地与双门牙一波反推，全场解说嘶吼失声！` : `${enemyTeam.tag} 趁势推穿高地与双门牙塔，在最后 0.5 秒顶住集火点爆主水晶，惊险拿下这场史诗级对决！`}`,
    };
    sim.events.push(ev);
    finalizeSim(sim, winSide);
    return { ok: true, finished: true, event: ev, specialEnding: 'NEXUS_50HP' };
  }

  if (sp.type === 'LOW_HP_RECALL') {
    const protag = getProtagonist(sim);
    if (actionId === 'GREED_PLATE') {
      const invState = evaluateInventoryCombatState(sim.shop?.inventoryIds || []).flags;
      const caughtChance = invState.hasControlWard ? 0.25 : 0.58;
      const caught = rng() < caughtChance;
      if (caught) {
        const enemySide = sim.userSide === 'BLUE' ? 'RED' : 'BLUE';
        const enemyJug = sim.teams[enemySide].players.find((p) => p.role === 'JUG') || sim.teams[enemySide].players[0];
        if (protag) {
          protag.d += 1;
          protag.streak = 0;
        }
        if (enemyJug) {
          enemyJug.k += 1;
          enemyJug.gold += 300;
          sim.teams[enemySide].kills += 1;
        }
        const hasFlash = sim.shop.hasFlash !== false;
        if (hasFlash) sim.shop.flashReady = false;
        const msg = invState.hasControlWard
          ? (hasFlash
              ? `⚠️ 贪线吃塔皮被敌方打野绕后强杀（虽交闪现仍阵亡，敌方 ${enemyJug?.ign || '打野'} 拿走 300G）`
              : `⚠️ 贪线吃塔皮被敌方打野绕后强杀（虽拉满技能拉扯仍未能脱身，敌方 ${enemyJug?.ign || '打野'} 拿走 300G）`)
          : (hasFlash
              ? `⚠️ 没插真眼又贪线吃塔皮！被敌方打野 ${enemyJug?.ign || '打野'} 无视野绕后抓死，被迫交闪还送人头！`
              : `⚠️ 没插真眼又贪线吃塔皮！被敌方打野 ${enemyJug?.ign || '打野'} 无视野绕后抓死，未能脱身！`);
        sim.shop.itemEvents.push(msg);
        return { ok: true, finished: false, caught: true, message: msg };
      } else {
        const bonusGold = sim.mechanics?.hasPlates ? 320 : 220;
        if (protag) {
          protag.gold += bonusGold;
          protag.cs += 9;
          sim.shop.unspentGold += bonusGold;
          sim.teams[sim.userSide].gold += bonusGold;
        }
        const msg = `💰 艺高人胆大！残血推完兵线并吃下 ${bonusGold}G 额外经济后安然回城！`;
        sim.shop.itemEvents.push(msg);
        return { ok: true, finished: false, caught: false, message: msg };
      }
    }
    return { ok: true, finished: false, openShop: true, message: '稳健回城补满状态，可随时打开装备商店选购新装备！' };
  }

  return { ok: true, finished: sim.finished };
}

export function stepSimNode(sim, choiceId, spellsByChampId = {}, customWaveNote = '') {
  if (sim.finished || sim.nodeIndex >= sim.nodes.length) {
    return { ok: false, reason: '比赛已结束' };
  }
  // 兼容自动测试循环：若上一步留有未处理的特殊事件，默认选安全续打清除
  if (sim.pendingSpecialChoice) {
    sim.pendingSpecialChoice = null;
  }

  const node = sim.nodes[sim.nodeIndex];
  const choice = node.choices.find((c) => c.id === choiceId) || node.choices[0];
  const rng = makeSeededRng(sim.rngState + sim.nodeIndex * 7919);
  sim.rngState = (sim.rngState + 104729) >>> 0;

  const userTeam = sim.teams[sim.userSide];
  const enemySide = sim.userSide === 'BLUE' ? 'RED' : 'BLUE';
  const enemyTeam = sim.teams[enemySide];
  const userCoach = sim.coaches?.[sim.userSide] || null;
  const enemyCoach = sim.coaches?.[enemySide] || null;
  const stageGroup = node.stageGroup ?? Math.min(3, Math.floor(sim.nodeIndex / 3));
  const realismMode = sim.realismMode === 'LEGEND' ? 'LEGEND' : 'REALISTIC';

  // 智能敌方教练决策（读取经济差、龙魂、教练风格与优势路）
  const enemyChoice = pickSmartEnemyChoice({ sim, node, enemyTeam, userTeam, enemyCoach, rng });

  const userTactic = evaluateTeamTacticalBonus({
    team: userTeam,
    enemyTeam,
    nodeIndex: sim.nodeIndex,
    stageGroup,
    choiceId: choice.id,
    opChampIds: sim.opChampIds,
    t1ChampIds: sim.t1ChampIds,
    t3ChampIds: sim.t3ChampIds,
    loadouts: sim.loadouts?.[sim.userSide] || {},
    seasonNum: sim.mechanics?.seasonNum,
  });
  const enemyTactic = evaluateTeamTacticalBonus({
    team: enemyTeam,
    enemyTeam: userTeam,
    nodeIndex: sim.nodeIndex,
    stageGroup,
    choiceId: enemyChoice.id,
    opChampIds: sim.opChampIds,
    t1ChampIds: sim.t1ChampIds,
    t3ChampIds: sim.t3ChampIds,
    loadouts: sim.loadouts?.[enemySide] || {},
    seasonNum: sim.mechanics?.seasonNum,
  });

  // 0. 评估 10 位选手本波局内特性（369 摇骰子、Chovy 补刀/小心脏、Xiaohu 春虎夏捞、Ruler 绝境血C 等）
  const traitRng = makeSeededRng(sim.rngState + sim.nodeIndex * 6133 + 31);
  const curBlueGoldDiff = sim.teams.BLUE.gold - sim.teams.RED.gold;
  const traitMap = new Map();
  const rawTraitTriggers = [];
  for (let i = 0; i < ROLES.length; i++) {
    const bp = sim.teams.BLUE.players[i];
    const rp = sim.teams.RED.players[i];
    if (bp) {
      const ev = evaluatePlayerTraitForWave({
        player: bp,
        stageGroup,
        choiceId: sim.userSide === 'BLUE' ? choice.id : enemyChoice.id,
        enemyChoiceId: sim.userSide === 'BLUE' ? enemyChoice.id : choice.id,
        teamGoldDiff: curBlueGoldDiff,
        laneOppOvr: rp?.ovr || 82,
        tCtx: sim.tCtx || {},
        rng: traitRng,
      });
      traitMap.set(bp, ev);
      if (ev.triggered) rawTraitTriggers.push(ev.triggered);
    }
    if (rp) {
      const ev = evaluatePlayerTraitForWave({
        player: rp,
        stageGroup,
        choiceId: sim.userSide === 'RED' ? choice.id : enemyChoice.id,
        enemyChoiceId: sim.userSide === 'RED' ? enemyChoice.id : choice.id,
        teamGoldDiff: -curBlueGoldDiff,
        laneOppOvr: bp?.ovr || 82,
        tCtx: sim.tCtx || {},
        rng: traitRng,
      });
      traitMap.set(rp, ev);
      if (ev.triggered) rawTraitTriggers.push(ev.triggered);
    }
  }
  const triggeredTraitsBlue = rawTraitTriggers.filter((t) => t.side === 'BLUE').sort((a, b) => b.priority - a.priority).slice(0, 2);
  const triggeredTraitsRed = rawTraitTriggers.filter((t) => t.side === 'RED').sort((a, b) => b.priority - a.priority).slice(0, 2);
  const allTriggeredTraits = [...triggeredTraitsBlue, ...triggeredTraitsRed];

  // 0.5 队内语音 Call 协同判定（若开启“队内战术已统一”或主角具备高指挥威望且队友心态平稳，则全队顺畅协同执行，不再频繁强行制造指挥分歧！）
  const curVoiceCall = sim.unifiedShotcall ? null : (sim.activeVoiceCall || null);
  let voiceCallBonus = 0;
  let voiceCallOutcome = null;
  if (curVoiceCall) {
    if (curVoiceCall.choiceId === choice.id) {
      voiceCallBonus = 1.1;
      voiceCallOutcome = {
        status: 'FOLLOWED',
        callerIgn: curVoiceCall.callerIgn,
        callerRoleCn: curVoiceCall.callerRoleCn,
        choiceLabel: choice.label,
        text: `🤝 采纳 ${curVoiceCall.callerRoleCn} ${curVoiceCall.callerIgn} 队内语音建议执行【${choice.label}】，全队执行协同（+1.1 战力）`,
      };
    } else {
      const callerObj = userTeam.players.find((p) => p.ign === curVoiceCall.callerIgn);
      const curProtag = getProtagonist(sim);
      const protagAuth = (Number(curProtag?.ability?.沟通) || 75) >= 84 || (Number(curProtag?.ovr) || 78) >= 87;
      const callerCalm = (callerObj?.morale ?? 0) >= 0;
      if (protagAuth && callerCalm) {
        voiceCallBonus = 0.4;
        voiceCallOutcome = {
          status: 'ALIGNED',
          callerIgn: curVoiceCall.callerIgn,
          callerRoleCn: curVoiceCall.callerRoleCn,
          suggestedLabel: curVoiceCall.choiceLabel,
          choiceLabel: choice.label,
          text: `🎙️ ${curVoiceCall.callerIgn} 沟通确认后迅速响应主角统一指挥，全队步调一致执行【${choice.label}】`,
        };
      } else {
        voiceCallOutcome = {
          status: 'OVERRIDDEN',
          callerIgn: curVoiceCall.callerIgn,
          callerRoleCn: curVoiceCall.callerRoleCn,
          suggestedLabel: curVoiceCall.choiceLabel,
          choiceLabel: choice.label,
          text: `👑 主角拍板以【${choice.label}】为主导（${curVoiceCall.callerIgn} 原本倾向【${curVoiceCall.choiceLabel}】）`,
        };
      }
    }
  }

  // 1. 42 英雄时代限定专属机制判定（按真实 stageGroup 阶段，而非 12 波 nodeIndex！）
  const mechRng = makeSeededRng(sim.rngState + sim.nodeIndex * 4999 + 17);
  const phaseType = stageGroup === 0 ? 'lane' : stageGroup === 2 ? 'objective' : 'teamfight';
  const rawMechs = rollChampionMechanicsForPhase({
    bluePlayers: sim.teams.BLUE.players,
    redPlayers: sim.teams.RED.players,
    seasonNum: sim.mechanics?.seasonNum || 15,
    phaseType,
    rng: mechRng,
  }).map((m) => ({ ...m, title: m.mechanicName, desc: m.callout }));
  const blueMechs = rawMechs.filter((m) => m.side === 'BLUE');
  const redMechs = rawMechs.filter((m) => m.side === 'RED');
  const userMechs = sim.userSide === 'BLUE' ? blueMechs : redMechs;
  const enemyMechs = sim.userSide === 'BLUE' ? redMechs : blueMechs;
  const userMechFightBonus = userMechs.reduce((s, m) => s + (m.fightBonus || 0), 0);
  const enemyMechFightBonus = enemyMechs.reduce((s, m) => s + (m.fightBonus || 0), 0);
  const userMechObjBonus = userMechs.reduce((s, m) => s + (m.objectiveBonus || 0), 0);
  const enemyMechObjBonus = enemyMechs.reduce((s, m) => s + (m.objectiveBonus || 0), 0);

  // 2. 玩家真实装备/真眼/闪现 vs 敌方对称装备/视野/保命装评估（全部严格按 stageGroup 0~3 判定！）
  const protag = getProtagonist(sim);
  if (protag) {
    protag._unspentGold = sim.isCoachWatchMode ? 0 : Math.max(0, Number(sim.shop?.unspentGold) || 0);
  }
  const invEval = evaluateInventoryCombatState(sim.shop?.inventoryIds || []);
  const hasFlash = sim.shop?.hasFlash !== false;
  const invState = { ...invEval.flags, hasFlash, flashReady: hasFlash && sim.shop?.flashReady !== false };
  const itemEventLogs = [];
  let itemEventBonus = 0;

  if (sim.nodeIndex >= 2 && !sim.isCoachWatchMode) {
    const unspent = sim.shop?.unspentGold || 0;
    const itemCount = (sim.shop?.inventoryIds || []).length;
    const expectedProtagPower = Math.max(0, ((protag?.gold || 500) - 500) / 1400);
    if (itemCount === 0 && unspent >= 2000) {
      itemEventBonus -= Math.min(4.8, 2.0 + unspent / 3500);
      itemEventLogs.push(`⚠️ 身上揣着 ${unspent}G 却空着装备栏！缺乏属性支撑，对拼与团战大幅吃亏（请打开商店买装备）`);
    } else if (invEval.totalPower > 0) {
      // 仅对“高于/低于同经济基准的精明出装差”计入小额加成，避免把正常买装算成全队单边白嫖
      const relDelta = invEval.totalPower * 0.20 - expectedProtagPower * 0.13;
      itemEventBonus += Math.max(-0.9, Math.min(2.0, relDelta));
    }
  }

  let userTeamSaveHolderSet = new Set();
  if (sim.isCoachWatchMode) {
    // 教练/VIP 观战模式下对称使用全队 5 人出装评估（传“我方”标签并保留保命装免死权重，绝不把自家写成“敌方”！）
    const userTeamEval = evaluateEnemyInventoryCombatState(userTeam, stageGroup, makeSeededRng(sim.rngState + sim.nodeIndex * 3191), '我方');
    itemEventBonus += userTeamEval.bonus;
    userTeamSaveHolderSet = userTeamEval.saveHolderSet;
    if (userTeamEval.logs.length) itemEventLogs.push(...userTeamEval.logs);
  } else if (stageGroup <= 1) {
    const trinket = sim.shop?.trinket || 'YELLOW_WARD';
    const curUnspent = Number(sim.shop?.unspentGold) || 0;
    if (invState.hasControlWard) {
      itemEventBonus += 1.4;
      itemEventLogs.push('👁️ 控制守卫立功：提前照出敌方打野绕后动向，反手化险为夷（+1.4 战力）');
    } else if (trinket === 'ORACLE_LENS') {
      itemEventBonus += 0.7;
      itemEventLogs.push('🔴 神谕透镜排空视野：提前扫清河道关键眼位，掌握资源区与绕后先手（+0.7 战力）');
    } else if (trinket === 'YELLOW_WARD') {
      // 拥有免费黄饰品假眼护航：刚合完大件买不起 75G 真眼时绝不强行按头扣分，有余钱买真眼改为加分项！
      if (rng() < 0.30) {
        itemEventBonus += 0.5;
        itemEventLogs.push('🟡 监视图腾(假眼)发挥作用：免费饰品眼及时点亮河道草丛，稳健防住敌方打野 Gank（+0.5 战力）');
      } else if (sim.shop?.manualShopUsed && curUnspent >= 75 && rng() < 0.08) {
        itemEventBonus -= 0.7;
        itemEventLogs.push('⚠️ 敌方真眼排空假眼：饰品眼被敌方反排，边路视野短暂出现空档（-0.7 战力）');
      }
    } else if (sim.shop?.manualShopUsed && curUnspent >= 75 && rng() < 0.14) {
      itemEventBonus -= 0.9;
      itemEventLogs.push('⚠️ 视野出现盲区：未带真眼且饰品在冷却，河道草丛险遭敌方打野绕后（-0.9 战力）');
    }
  } else if (stageGroup >= 2) {
    const trinketLate = sim.shop?.trinket || 'YELLOW_WARD';
    if (trinketLate === 'FARSIGHT') {
      itemEventBonus += 0.7;
      itemEventLogs.push('🔵 远见改造(蓝眼)探草立功：远距离照亮大龙与河道盲区，完美规避脸探草丛被开（+0.7 战力）');
    } else if (trinketLate === 'ORACLE_LENS') {
      itemEventBonus += 0.6;
      itemEventLogs.push('🔴 神谕透镜排空龙区视野：提前清光敌方真假眼，迫使对手肉身探路（+0.6 战力）');
    }
    if (invState.hasZhonya || invState.hasGA || invState.hasQss || invState.hasMaw) {
      const saveName = invState.hasZhonya ? '中娅沙漏' : invState.hasGA ? '守护天使' : invState.hasQss ? '水银饰带' : '饮魔刀';
      itemEventBonus += 1.6;
      itemEventLogs.push(`🛡️ 关键保命装生效：【${saveName}】关键时刻规避敌方集火秒杀，团战容错拉满（+1.6 战力）`);
    } else if (sim.shop?.manualShopUsed && !invState.flashReady && rng() < (hasFlash ? 0.36 : 0.24)) {
      itemEventBonus -= 1.5;
      itemEventLogs.push(
        hasFlash
          ? '💀 无保命装且无闪现：团战被敌方开团手精准锁头，未能拉出足够输出（-1.5 战力）'
          : '💀 无保命装且未携带闪现：团战被敌方开团手精准强开留人，生存容错偏低（-1.5 战力）'
      );
    }
  }
  if (!sim.isCoachWatchMode && invState.hasElixir && stageGroup >= 3) {
    itemEventBonus += 1.3;
    itemEventLogs.push('🧪 500G 终极合剂生效：后期团战属性临时拉满（+1.3 战力）');
  }

  const enemyItemEval = evaluateEnemyInventoryCombatState(enemyTeam, stageGroup, makeSeededRng(sim.rngState + sim.nodeIndex * 3571));
  const enemyItemBonus = realismMode === 'LEGEND' ? enemyItemEval.bonus * 0.55 : enemyItemEval.bonus;
  if (enemyItemEval.logs.length) {
    itemEventLogs.push(...enemyItemEval.logs);
  }
  if (sim.shop && itemEventLogs.length) {
    sim.shop.itemEvents.push(...itemEventLogs);
  }
  if (sim.shop && hasFlash && !sim.shop.flashReady && rng() < 0.75) {
    sim.shop.flashReady = true;
  }

  // 2.5 先独立结算五条路各自的线权与对位强弱（绑定真实经济差 + K/D 滚雪球，告别纯看身份证空转累加！）
  const laneRng = makeSeededRng(sim.rngState + sim.nodeIndex * 8819);
  const roleEdgeByPlayer = new Map();
  for (let i = 0; i < ROLES.length; i++) {
    const r = ROLES[i];
    const bp = sim.teams.BLUE.players[i];
    const rp = sim.teams.RED.players[i];
    if (!bp || !rp) continue;
    const bTr = traitMap.get(bp) || {};
    const rTr = traitMap.get(rp) || {};
    const realGoldGap = (bp.gold || 500) - (rp.gold || 500);
    const kdSwing = ((bp.k || 0) - (bp.d || 0)) - ((rp.k || 0) - (rp.d || 0));
    const bLaneRaw =
      bp.ovr * (0.88 + 0.12 * (bp.condition / 100)) * getProficiencyFactor(bp.proficiency) +
      (bTr.laneBonus || 0) +
      getMoraleMeta(bp.morale).powerBonus +
      (bp.isProtagonist ? itemEventBonus * 0.45 : 0);
    const rLaneRaw =
      rp.ovr * (0.88 + 0.12 * (rp.condition / 100)) * getProficiencyFactor(rp.proficiency) +
      (rTr.laneBonus || 0) +
      getMoraleMeta(rp.morale).powerBonus +
      (rp.isProtagonist ? itemEventBonus * 0.45 : 0);
    const varMult = Math.max(bp.traitProfile?.varianceMult || 1, rp.traitProfile?.varianceMult || 1);
    const laneDiff = bLaneRaw - rLaneRaw + (realGoldGap / 450) + kdSwing * 1.4 + (laneRng() - 0.5) * 9.5 * varMult;
    const rawStepLead = Math.max(-1.6, Math.min(1.6, laneDiff / 7.2));
    const ls = sim.laneStates[r] || { role: r, roleCn: ROLE_CN[r], blueLead: 0, goldGap: 0, status: 'EVEN' };
    const snowballAnchor = Math.max(-3.6, Math.min(3.6, (realGoldGap / 650) + kdSwing * 0.45));
    let nextLead = (ls.blueLead || 0) * 0.55 + rawStepLead * 0.45 + snowballAnchor * 0.35;
    // 和平发育且无真实经济/人头差距时，线权压力严格封顶在 ±1.15，绝不会 0/0/0 差 80G 就凭身份证被判崩盘！
    const isPeacefulEvenLane = (bp.k || 0) === 0 && (bp.d || 0) === 0 && (rp.k || 0) === 0 && (rp.d || 0) === 0 && Math.abs(realGoldGap) < 350;
    if (isPeacefulEvenLane) {
      nextLead = Math.max(-1.15, Math.min(1.15, nextLead));
    }
    ls.blueLead = Number(Math.max(-5, Math.min(5, nextLead)).toFixed(2));
    bp.laneLead = ls.blueLead;
    rp.laneLead = -ls.blueLead;
    roleEdgeByPlayer.set(bp, laneDiff);
    roleEdgeByPlayer.set(rp, -laneDiff);
    sim.laneStates[r] = ls;
  }

  const tacticDuel = evaluateTacticDuel(choice, enemyChoice);
  sim.lastTacticDuel = tacticDuel;
  const isInvincibleProtag = realismMode === 'LEGEND' && Boolean(protag && protag.ovr >= 97);

  const userEval = evaluateTeamPowerWithBarrel({
    team: userTeam,
    oppTeam: enemyTeam,
    mods: choice.mods,
    oppMods: enemyChoice.mods,
    stageGroup,
    coach: userCoach,
    traitMap,
    realismMode,
    laneStates: sim.laneStates,
    side: sim.userSide,
  });
  const enemyEval = evaluateTeamPowerWithBarrel({
    team: enemyTeam,
    oppTeam: userTeam,
    mods: enemyChoice.mods,
    oppMods: choice.mods,
    stageGroup,
    coach: enemyCoach,
    traitMap,
    realismMode,
    laneStates: sim.laneStates,
    side: enemySide,
  });

  // 2.8 中立资源真实局内增益（小龙层数 + 四龙龙魂 + 纳什男爵1波Buff + 远古巨龙1波Buff + 厄塔汗 + 巢虫推塔）
  const evalObjectiveBuffs = (t) => {
    let power = 0;
    const notes = [];
    const drakes = Number(t?.dragons) || 0;
    if (drakes > 0) {
      const stackPower = Math.min(3, drakes) * 0.85;
      power += stackPower;
      if (sim.mechanics?.hasDragonSoul && drakes >= 4) {
        power += 3.6;
        notes.push(`🐉${t.tag}龙魂激活(+${(stackPower + 3.6).toFixed(1)})`);
      } else if (drakes >= 2) {
        notes.push(`🐉${t.tag}${drakes}条小龙(+${stackPower.toFixed(1)})`);
      }
    }
    const hasBaronBuff = (Number(t?.baronBuffWaves) || 0) > 0;
    if (hasBaronBuff) {
      power += 4.6;
      notes.push(`🟣${t.tag}大龙Buff推进(+4.6)`);
    }
    const hasElderBuff = (Number(t?.elderBuffWaves) || 0) > 0;
    if (hasElderBuff) {
      power += 6.2;
      notes.push(`🔥${t.tag}远古巨龙斩杀Buff(+6.2)`);
    }
    if (sim.mechanics?.hasAtakhan && (Number(t?.atakhan) || 0) > 0) {
      power += 2.6;
      notes.push(`🩸${t.tag}厄塔汗增益(+2.6)`);
    }
    return { power, hasBaronBuff, hasElderBuff, notes };
  };
  const userObjBuff = evalObjectiveBuffs(userTeam);
  const enemyObjBuff = evalObjectiveBuffs(enemyTeam);
  const activeObjBuffNotes = [...userObjBuff.notes, ...enemyObjBuff.notes];

  const userItemWeight = realismMode === 'LEGEND' ? 1.0 : 0.72;
  const enemyItemWeight = realismMode === 'LEGEND' ? 1.0 : 0.72;

  // V3.0 教练模式双帅博弈、六维属性、战术板克制与教练特质真实战力入算（仅教练观战模式生效，零影响选手模式）
  const coachDuelBonus = sim.isCoachWatchMode && sim.coachDuel
    ? (stageGroup <= 1 ? (Number(sim.coachDuel.totalEarlyBonus) || 0) : (Number(sim.coachDuel.totalLateBonus) || 0))
    : 0;

  const userPower =
    userEval.power +
    userTactic.bonus +
    userObjBuff.power +
    tacticDuel.bonus +
    userMechFightBonus +
    voiceCallBonus +
    coachDuelBonus +
    itemEventBonus * userItemWeight;
  const enemyPower =
    enemyEval.power +
    enemyTactic.bonus +
    enemyObjBuff.power +
    enemyMechFightBonus +
    enemyItemBonus * enemyItemWeight;

  const avgTeamVar = [...userTeam.players, ...enemyTeam.players].reduce((s, p) => s + (p.traitProfile?.varianceMult || 1), 0) / 10;
  let roll = (rng() - 0.5) * 14 * (choice.variance || 1.0) * avgTeamVar;
  if (isInvincibleProtag && roll < 0) roll *= 0.2;
  const fightDiff = userPower - enemyPower + roll;

  let barrelDragNote = '';
  if (userEval.barrelDrag <= -1.2) {
    barrelDragNote = `⚠️ 团队短板拖累：我方 ${userEval.collapsingRoles.join('、')} 多线实质落后（${userEval.barrelDrag.toFixed(1)} 团战容错），单点优势极难独自撑起正面 5v5！`;
  } else if (enemyEval.barrelDrag <= -1.2) {
    barrelDragNote = `🔥 撕开敌方突破口：敌方 ${enemyEval.collapsingRoles.join('、')} 多线实质落后（${enemyEval.barrelDrag.toFixed(1)} 团战容错），我方团战摧枯拉朽！`;
  }

  // 3. 双轨独立结算：Track A（资源控龙/拼惩）vs Track B（团战胜负）
  const userJg = userTeam.players.find((p) => p.role === 'JUG') || userTeam.players[0];
  const enemyJg = enemyTeam.players.find((p) => p.role === 'JUG') || enemyTeam.players[0];
  const userTraitObjBonus = userTeam.players.reduce((s, p) => s + (traitMap.get(p)?.objBonus || 0), 0);
  const enemyTraitObjBonus = enemyTeam.players.reduce((s, p) => s + (traitMap.get(p)?.objBonus || 0), 0);
  const smiteGap = ((Number(userJg?.ability?.意识) || userJg?.ovr || 80) - (Number(enemyJg?.ability?.意识) || enemyJg?.ovr || 80)) * 0.25;
  const visionChoiceEdge = (VISION_CHOICES.has(choice.id) ? 3.2 : 0) - (VISION_CHOICES.has(enemyChoice.id) ? 3.2 : 0);
  const objRoll = (rng() - 0.5) * 13;
  const objDiff = fightDiff * 0.55 + smiteGap + visionChoiceEdge + (userMechObjBonus - enemyMechObjBonus) + (userTraitObjBonus - enemyTraitObjBonus) + objRoll;

  const fightWinnerSide = fightDiff >= 0 ? sim.userSide : enemySide;
  const fightLoserSide = fightWinnerSide === 'BLUE' ? 'RED' : 'BLUE';
  let objWinnerSide = objDiff >= 0 ? sim.userSide : enemySide;

  let dualTrackCode = 'DOMINANT_WIN';
  let dualTrackText = '';
  if (fightWinnerSide === objWinnerSide) {
    dualTrackCode = fightWinnerSide === sim.userSide ? 'DOMINANT_WIN' : 'DOUBLE_LOSS';
    dualTrackText =
      fightWinnerSide === sim.userSide
        ? '🏆 团战与资源双收！打赢团战并稳稳控下战略目标'
        : '📉 团战与资源双线失守，敌方借机扩大节奏优势';
  } else if (objWinnerSide === sim.userSide && fightWinnerSide !== sim.userSide) {
    dualTrackCode = 'STEAL_BUT_WIPED';
    dualTrackText = '⚡ 拼死抢下资源但团战落败！打野/关键技惊险抢龙，但全队阵型脱节被敌方反打收割';
  } else {
    dualTrackCode = 'LOST_OBJ_WON_FIGHT';
    dualTrackText = '🔥 虽丢资源但团战大胜！敌方强抢目标交光关键技能，我方果断反打团灭对手反赚经济！';
  }

  if (voiceCallOutcome) {
    const callerObj = userTeam.players.find((p) => p.ign === voiceCallOutcome.callerIgn);
    if (voiceCallOutcome.status === 'FOLLOWED' || voiceCallOutcome.status === 'ALIGNED') {
      if (callerObj && fightWinnerSide === sim.userSide) {
        callerObj.morale = Math.min(2, (callerObj.morale || 0) + 1);
      }
    } else {
      if (fightWinnerSide === sim.userSide) {
        if (protag) protag.decisionBonus = (protag.decisionBonus || 0) + 0.25;
        voiceCallOutcome.text += ' → 指挥神决策打赢这波，全队服气！';
      } else if ((callerObj?.morale ?? 0) < 0 || (Number(protag?.ability?.沟通) || 75) < 78) {
        voiceCallOutcome.text += ` → 团战失利，队内麦克风出现短暂分歧（${voiceCallOutcome.callerIgn} 提出下波需重新对齐节奏）`;
      } else {
        voiceCallOutcome.text += ' → 这波虽未打赢，但全队迅速调整站位准备下一轮反扑';
      }
    }
    sim.voiceCallHistory.push({ minute: node.minute, ...voiceCallOutcome });
  }

  if (tacticDuel.verdict === 'COUNTER' && fightDiff >= 0) {
    if (protag) protag.decisionBonus = (protag.decisionBonus || 0) + 0.35;
    const jg = userTeam.players.find((p) => p.role === 'JUG');
    const sup = userTeam.players.find((p) => p.role === 'SUP');
    if (VISION_CHOICES.has(choice.id)) {
      if (jg) jg.decisionBonus = (jg.decisionBonus || 0) + 0.25;
      if (sup) sup.decisionBonus = (sup.decisionBonus || 0) + 0.3;
    }
  }

  const wTeam = sim.teams[fightWinnerSide];
  const lTeam = sim.teams[fightLoserSide];
  let objTeam = sim.teams[objWinnerSide];

  const absDiff = Math.abs(fightDiff);
  const outcomeTier = absDiff >= 9 ? 'CRUSH' : absDiff >= 3.5 ? 'WIN' : 'EVEN';
  const prevMin = sim.minute;
  const prevGoldDiff = sim.teams.BLUE.gold - sim.teams.RED.gold;
  sim.minute = node.minute;
  const deltaMin = Math.max(2, sim.minute - prevMin);
  const isFirstBloodRound = sim.teams.BLUE.kills === 0 && sim.teams.RED.kills === 0;
  const userWonNode = fightWinnerSide === sim.userSide;

  // 判定是否为「非直接团战 / 避战让资源换发育 / 跨图资源互换 / 双方和平发育」场景（绝不强行把避战止损打成 5v5 1换5！）
  const pairSet = new Set([choice.id, enemyChoice.id]);
  const userAvoid = AVOID_CHOICES.has(choice.id);
  const enemyAvoid = AVOID_CHOICES.has(enemyChoice.id);
  const userObj = OBJECTIVE_CONTEST_CHOICES.has(choice.id) || choice.id === 'POKE_SIEGE';
  const enemyObj = OBJECTIVE_CONTEST_CHOICES.has(enemyChoice.id) || enemyChoice.id === 'POKE_SIEGE';
  const isAvoidVsObjPair = (userAvoid && enemyObj) || (enemyAvoid && userObj);
  const isBaronVsDefend = pairSet.has('FORCE_BARON') && pairSet.has('DEFEND_SCALE');
  // 一方避战止损、一方控资源：默认 100% 走「让资源换发育」（大前期/中期零假团战！仅大后期强守大龙时极小概率被抓死 1 个探视野位）
  const isAvoidCatch = isAvoidVsObjPair && !isBaronVsDefend && stageGroup >= 2 && rng() < 0.16;
  const isAvoidTrade = isAvoidVsObjPair && !isBaronVsDefend && !isAvoidCatch;
  const isCrossTrade =
    (pairSet.has('CONTEST_HERALD') && pairSet.has('CROSS_MAP_TRADE')) ||
    (pairSet.has('CONTEST_DRAGON') && pairSet.has('CROSS_MAP_TRADE')) ||
    (pairSet.has('POKE_SIEGE') && pairSet.has('CROSS_MAP_TRADE')) ||
    (choice.id === 'CROSS_MAP_TRADE' && enemyChoice.id === 'CROSS_MAP_TRADE') ||
    isBaronVsDefend;
  const isPeacefulFarm =
    (userAvoid && enemyAvoid) ||
    (choice.id === 'SAFE_FARM' && enemyChoice.id === 'SAFE_FARM') ||
    (choice.id === 'DEFEND_SCALE' && enemyChoice.id === 'DEFEND_SCALE');
  const isMacroExchange = isCrossTrade || isPeacefulFarm || isAvoidTrade;

  // 确定资源交换双方的归属（避战换资源时，控资源方必拿目标，避战方零阵亡拿发育）
  const avoidSide = userAvoid ? sim.userSide : enemyAvoid ? enemySide : null;
  const objSideForAvoid = avoidSide ? (avoidSide === 'BLUE' ? 'RED' : 'BLUE') : null;
  if (isAvoidTrade && objSideForAvoid) {
    objWinnerSide = objSideForAvoid;
    objTeam = sim.teams[objWinnerSide];
    dualTrackCode = 'AVOID_TRADE';
    dualTrackText = `🔄 有序让资源换发育：${sim.teams[avoidSide].tag} 主动避战零阵亡，${objTeam.tag} 无伤控下目标`;
  }

  // 先确定本波交锋的真实参战人数（1v1 / 2v2 / 3v1 / 3v3 / 4v2 / 5v5 / 全景运营），大前期严禁莫名爆发 5v5 团灭！
  let blueCount = 2;
  let redCount = 2;
  let battleScaleLabel = '2v2 河道碰撞';
  const setUserVsEnemyCounts = (uCnt, eCnt, label) => {
    blueCount = sim.userSide === 'BLUE' ? uCnt : eCnt;
    redCount = sim.userSide === 'RED' ? uCnt : eCnt;
    battleScaleLabel = label;
  };

  if (isMacroExchange) {
    blueCount = 5;
    redCount = 5;
    battleScaleLabel = isPeacefulFarm
      ? '全景沙盘 · 双方稳健发育避战'
      : isAvoidTrade
        ? '全景沙盘 · 避战让资源换发育（零阵亡）'
        : '全景沙盘 · 跨图资源无伤互换';
  } else if (isAvoidCatch && avoidSide) {
    // 避战方极小概率做视野被抓单，最多 3v1 抓掉 1 人，绝不打成 5v5 团灭！
    if (avoidSide === sim.userSide) setUserVsEnemyCounts(1, 3, '1v3 避战期探视野惨遭抓单');
    else setUserVsEnemyCounts(3, 1, '3v1 抓死敌方避战期做视野落单者');
  } else if (choice.id === 'PICK_OFF') {
    if (userWonNode) setUserVsEnemyCounts(3, 1, '3v1 完美抓单包夹');
    else setUserVsEnemyCounts(2, 4, '2v4 抓单惨遭敌方反包');
  } else if (enemyChoice.id === 'PICK_OFF' && !userWonNode) {
    setUserVsEnemyCounts(1, 3, '1v3 落单遭敌方精准抓单');
  } else if (stageGroup === 0 && (choice.id === 'AGGRESSIVE_LANE' || (enemyChoice.id === 'AGGRESSIVE_LANE' && userAvoid))) {
    if (choice.id === 'AGGRESSIVE_LANE' && enemyChoice.id === 'JUNGLE_OBJECTIVE' && tacticDuel.verdict === 'COUNTERED') {
      setUserVsEnemyCounts(1, 2, userWonNode ? '1v2 极限反杀敌方中野' : '1v2 压线遭敌方打野抓死');
    } else if (sim.userRole === 'ADC' || sim.userRole === 'SUP') {
      setUserVsEnemyCounts(2, 2, '2v2 下路双人组强拼线杀');
    } else {
      setUserVsEnemyCounts(1, 1, '1v1 极限对位单挑');
    }
  } else if (stageGroup === 0 && (choice.id === 'CONTEST_DRAGON' || enemyChoice.id === 'CONTEST_DRAGON')) {
    setUserVsEnemyCounts(3, 3, '3v3 前期龙坑小规模遭遇战');
  } else if (stageGroup === 0 && choice.id === 'JUNGLE_OBJECTIVE') {
    if (userWonNode) setUserVsEnemyCounts(3, 2, '3v2 河道多打少强控资源');
    else setUserVsEnemyCounts(2, 3, '2v3 河道少打多遭支援包夹');
  } else if (stageGroup === 0 && (choice.id === 'DIVE_SIDELANE' || enemyChoice.id === 'DIVE_SIDELANE')) {
    if (userWonNode) setUserVsEnemyCounts(3, 2, '3v2 前期边路越塔强杀');
    else setUserVsEnemyCounts(2, 3, '2v3 越塔反遭敌方支援反蹲');
  } else if (stageGroup === 0) {
    setUserVsEnemyCounts(2, 2, '2v2 中野河道联动');
  } else if (choice.id === 'DIVE_SIDELANE') {
    if (userWonNode) setUserVsEnemyCounts(4, 2, '4v2 经典四包二越塔强杀');
    else setUserVsEnemyCounts(3, 4, '3v4 越塔惨遭敌方TP反蹲包夹');
  } else if (choice.id === 'BASE_RACE' || choice.id === 'CROSS_MAP_TRADE') {
    if (userWonNode) setUserVsEnemyCounts(2, 1, '2v1 边线强抓破塔牵制');
    else setUserVsEnemyCounts(1, 3, '1v3 边线带线惨遭三人围剿');
  } else {
    setUserVsEnemyCounts(5, 5, '5v5 史诗级十人正面团战');
  }

  const isSoloDuel = !isMacroExchange && blueCount === 1 && redCount === 1;
  const isLane2v2 = !isMacroExchange && stageGroup === 0 && (sim.userRole === 'ADC' || sim.userRole === 'SUP') && blueCount === 2 && redCount === 2 && (choice.id === 'AGGRESSIVE_LANE' || enemyChoice.id === 'AGGRESSIVE_LANE');

  // 坦克/低爆发对位防假单杀（如加里奥 vs 奎桑提、奥恩 vs 塞恩：前期 1v1 只换血逼回城吃镀层，不强行单杀！）
  const duelRole = sim.userRole || 'MID';
  const blueDuelist = sim.teams.BLUE.players.find((p) => p.role === duelRole);
  const redDuelist = sim.teams.RED.players.find((p) => p.role === duelRole);
  const bDuelProf = getChampionCombatRoleProfile(blueDuelist);
  const rDuelProf = getChampionCombatRoleProfile(redDuelist);
  const duelGoldGap = Math.abs((blueDuelist?.gold || 0) - (redDuelist?.gold || 0));
  const isTankLaneTrade = isSoloDuel && bDuelProf.soloKillThreat <= 0.30 && rDuelProf.soloKillThreat <= 0.30 && duelGoldGap < 2400;
  // 强压对线 vs 塔下稳健发育：除非碾压级实力/操作差，大概率走“推线压刀吃镀层（0 阵亡）”，告别塔下稳健发育仍每波硬死人！
  const isAggroVsSafeHold =
    !isMacroExchange &&
    !isTankLaneTrade &&
    stageGroup === 0 &&
    pairSet.has('AGGRESSIVE_LANE') &&
    pairSet.has('SAFE_FARM') &&
    outcomeTier !== 'CRUSH' &&
    rng() < 0.62;
  if (isTankLaneTrade) {
    battleScaleLabel = '1v1 坦克对线换血逼回城（0 阵亡）';
  } else if (isAggroVsSafeHold) {
    battleScaleLabel = '对线压制换血吃镀层（塔下稳守 0 阵亡）';
  }

  let protagGoldEarnedThisStage = 0;
  // 真实 LOL 兵线 1:30 才上线，开局第 1 波（0→4m）有效刷钱时间扣除 1.5 分钟空窗
  const effectiveFarmMin = sim.nodeIndex === 0 ? Math.max(2.0, deltaMin - 1.5) : deltaMin;

  for (const side of ['BLUE', 'RED']) {
    const t = sim.teams[side];
    const isWin = side === fightWinnerSide;
    const sideChoice = side === sim.userSide ? choice : enemyChoice;
    const isMacro = MACRO_CHOICES.has(sideChoice?.id);
    const isCombat = COMBAT_CHOICES.has(sideChoice?.id);
    const isVision = VISION_CHOICES.has(sideChoice?.id);
    t.players.forEach((p) => {
      const pTr = traitMap.get(p) || {};
      const laneEdge = Math.max(-8, Math.min(8, roleEdgeByPlayer.get(p) || 0));
      const laneCsMult = 1 + laneEdge * 0.0065;
      const laneDmgMult = 1 + laneEdge * 0.02 + (pTr.personalCarryBoost || 0) * 0.045;
      const csRate = p.role === 'SUP' ? 1.3 : p.role === 'JUG' ? 6.0 : 8.2;
      const macroMult = isMacro ? 1.04 : 1.0;
      const combatMult = isCombat ? 1.12 : 1.0;
      const gainCs = Math.round(effectiveFarmMin * csRate * macroMult * (pTr.csMult || 1) * laneCsMult * (isWin ? 1.02 : 0.98) + (rng() - 0.45) * 2.5);
      // 真实职业赛自然工资（双方自然跳钱速率完全一致，绝不因点“稳健发育”凭空加速印钱！）
      const passivePerMin = p.role === 'SUP' ? 148 : 108;
      const csUnitGold = p.role === 'SUP' ? 18 : 20;
      const plateTrickle = Math.max(0, Math.round(laneEdge * 4));
      // 落后方兵线回推高地集中收线补经济（仅在真正大劣势 <= -5000G 且非大龙换守线波温和生效，防莫名反超）
      const sideGoldDiffNow = side === 'BLUE' ? curBlueGoldDiff : -curBlueGoldDiff;
      const catchupBonus = !isBaronVsDefend && sideGoldDiffNow <= -5000 ? Math.min(120, Math.round((-sideGoldDiffNow - 4200) * 0.018)) : 0;
      const cProf = getChampionCombatRoleProfile(p);
      const gainGold = Math.round(effectiveFarmMin * passivePerMin + Math.max(1, gainCs) * csUnitGold + plateTrickle + catchupBonus);
      p.cs += Math.max(1, gainCs);
      p.gold += gainGold;
      if (p === protag) protagGoldEarnedThisStage += gainGold;
      // 真实定位差异化伤害/承伤：纯肉(0.48×输出 / 1.56×承伤) 绝不再反推出 5 万伤害盖过 ADC！
      const baseDpm = 610 * cProf.dmgMult;
      const baseTpm = 560 * cProf.takenMult;
      p.damage += Math.round(effectiveFarmMin * baseDpm * combatMult * Math.max(0.7, laneDmgMult) * (isWin ? 1.10 : 0.94));
      p.taken += Math.round(effectiveFarmMin * baseTpm * combatMult * (isWin ? 0.96 : 1.08));
      // 视野分全面差异化：五路不同基准 + 英雄视野机制(艾希E/大树树苗/稻草人/派克等) + 个人意识差 + 控图优势 + 真眼
      const roleVisBase = { SUP: 2.65, JUG: 1.58, MID: 1.08, TOP: 0.86, ADC: 0.72 }[p.role] || 0.9;
      const baseVisRate = roleVisBase + (cProf.visionBonus || 0);
      const awVal = Number(p.ability?.意识) || p.ovr || 80;
      const awFactor = 0.65 + (awVal / 100) * 0.70;
      const mapCtrlFactor = sideGoldDiffNow >= 2500 ? 1.14 : sideGoldDiffNow <= -2500 ? 0.88 : 1.0;
      const visMult = isVision ? 1.32 : 1.0;
      const protagWardBonus = p === protag && invState.hasControlWard ? 3 : 0;
      const personalJitter = (rng() - 0.5) * 2.2 + (laneEdge * 0.08);
      p.vision = (p.vision || 0) + Math.max(1, Math.round(deltaMin * baseVisRate * awFactor * mapCtrlFactor * visMult * (isWin ? 1.05 : 0.95) + protagWardBonus + personalJitter));
      p.alive = true;
      p.justKilled = false;
    });
  }

  // 严格以在场敌方人数为击杀上限；大前期严格控杀（绝不出现 1 换 5），避战换资源/和平发育/坦克换血/压线塔下稳守零击杀！
  const noKillWave = isMacroExchange || isTankLaneTrade || isAggroVsSafeHold;
  const earlyKillCap = stageGroup === 0 ? (sim.nodeIndex === 0 ? 2 : 3) : 5;
  const maxWinKills = noKillWave ? 0 : Math.min(earlyKillCap, fightWinnerSide === 'BLUE' ? redCount : blueCount);
  const maxLoseKills = noKillWave ? 0 : Math.min(stageGroup === 0 ? 1 : 5, fightLoserSide === 'BLUE' ? redCount : blueCount);
  const combatShift = COMBAT_CHOICES.has(choice.id) ? 1 : MACRO_CHOICES.has(choice.id) ? -1 : 0;
  const baseWinKills =
    outcomeTier === 'CRUSH'
      ? (isInvincibleProtag && fightWinnerSide === sim.userSide ? 4 : (stageGroup >= 1 && maxWinKills >= 4 ? (rng() < 0.58 ? 4 : 3) : 3))
      : outcomeTier === 'WIN'
        ? (stageGroup >= 1 && maxWinKills >= 3 ? (rng() < 0.48 ? 3 : 2) : 2)
        : (stageGroup >= 1 && maxWinKills >= 2 ? 2 : 1);
  const rawWinKills = noKillWave ? 0 : Math.max(1, baseWinKills + (combatShift > 0 ? 1 : 0));

  // 即使面对弱队大优碾压（CRUSH），中后期强开/越塔/推高地时败方也有真实概率集火换掉 1 名先手前排，告别 90% 零阵亡假局！
  let baseLoseKills = 0;
  if (!noKillWave) {
    if (outcomeTier === 'CRUSH') {
      const canTradeBack = stageGroup >= 1 && maxLoseKills >= 2 && !(isInvincibleProtag && fightWinnerSide === sim.userSide);
      baseLoseKills = canTradeBack && rng() < 0.62 ? 1 : 0;
    } else if (outcomeTier === 'WIN') {
      baseLoseKills = stageGroup >= 2 && maxLoseKills >= 3 && rng() < 0.42 ? 2 : 1;
    } else {
      baseLoseKills = stageGroup >= 2 && maxLoseKills >= 2 && rng() < 0.55 ? 2 : 1;
    }
  }
  let rawLoseKills = noKillWave ? 0 : Math.max(0, baseLoseKills + (combatShift < 0 && baseLoseKills > 1 ? -1 : 0));

  // 败方若存在明显血 C 大核（如 Ruler 或大优对线的主角），即便团队输团也有机会极限强换 1 人头（还原绝境血 C SVP！）
  const standoutLoserCarry = lTeam.players
    .filter((p) => p.role !== 'SUP')
    .find((p) => (p.laneLead || 0) >= 1.35 || (traitMap.get(p)?.personalCarryBoost || 0) >= 3.0);
  if (!noKillWave && !isSoloDuel && maxLoseKills >= 1 && standoutLoserCarry && rawLoseKills === 0 && rng() < 0.65) {
    rawLoseKills = 1;
  }

  // 坦克 1v1 换血或强压 vs 塔下稳守（0 阵亡）：压线/胜方稳吃兵线与镀层建立经济差
  if (isTankLaneTrade || isAggroVsSafeHold) {
    const aggroSide = isAggroVsSafeHold
      ? (choice.id === 'AGGRESSIVE_LANE' ? sim.userSide : enemySide)
      : fightWinnerSide;
    const aggroTeam = sim.teams[aggroSide];
    const winLaner = aggroTeam.players.find((p) => p.role === duelRole) || aggroTeam.players[0];
    if (winLaner) {
      winLaner.cs += isAggroVsSafeHold ? 6 : 10;
      const plateBonus = isAggroVsSafeHold ? (sim.mechanics?.hasPlates ? 160 : 120) : 180;
      winLaner.gold += plateBonus;
      if (winLaner === protag) protagGoldEarnedThisStage += plateBonus;
    }
  }

  let winnerKills = Math.min(maxWinKills, rawWinKills);
  let loserKills = isSoloDuel ? 0 : (maxWinKills <= 1 && !standoutLoserCarry ? 0 : Math.min(maxLoseKills, rawLoseKills));

  const killLines = [];
  const soloKills = [];
  const killCountByPlayer = new Map();
  const deathCountByPlayer = new Map();
  let highlightKiller = null;

  const commitKill = (atkTeam, defTeam, killer, victim, { solo = false, assistCandidates = null, tagPrefix = '' } = {}) => {
    const kProf = getChampionCombatRoleProfile(killer);
    const vProf = getChampionCombatRoleProfile(victim);
    const shutdownBounty = victim.streak >= 3 ? Math.min(500, (victim.streak - 2) * 150) : 0;
    const fbBonus = isFirstBloodRound && atkTeam.kills === 0 && defTeam.kills === 0 ? 100 : 0;
    const killGold = 300 + fbBonus + shutdownBounty;
    killer.k += 1;
    killer.streak += 1;
    killer.gold += killGold;
    if (killer === protag) protagGoldEarnedThisStage += killGold;
    killer.damage += Math.round((950 + rng() * 650) * Math.max(0.45, kProf.dmgMult));
    killer.justKilled = true;
    victim.d += 1;
    victim.streak = 0;
    victim.taken += Math.round((1350 + rng() * 650) * Math.max(0.7, vProf.takenMult));
    victim.alive = false;
    atkTeam.kills += 1;

    killCountByPlayer.set(killer, (killCountByPlayer.get(killer) || 0) + 1);
    deathCountByPlayer.set(victim, (deathCountByPlayer.get(victim) || 0) + 1);
    if (!highlightKiller && atkTeam === wTeam) highlightKiller = killer;

    let assistants = [];
    if (!solo) {
      const pool = Array.isArray(assistCandidates)
        ? assistCandidates.filter((p) => p && p !== killer)
        : atkTeam.players.filter((p) => p !== killer);
      const atkOnField = atkTeam === sim.teams.BLUE ? blueCount : redCount;
      let targetAst = pool.length;
      if (!Array.isArray(assistCandidates)) {
        if (atkOnField <= 2) targetAst = 1;
        else if (atkOnField === 3) targetAst = rng() < 0.72 ? 2 : 1;
        else {
          const rAst = rng();
          targetAst = rAst < 0.28 ? 4 : rAst < 0.88 ? 3 : 2;
        }
      }
      targetAst = Math.min(pool.length, targetAst);
      // 按助攻参与度加权挑选助攻队友（辅助 1.9x、开团纯肉 1.48x 优先高参团率！）
      const remain = [...pool];
      for (let ai = 0; ai < targetAst && remain.length; ai++) {
        const picked = pickWeightedPlayer(
          remain,
          (ap) => {
            const aProf = getChampionCombatRoleProfile(ap);
            return Math.max(0.2, aProf.assistWeight * (0.85 + rng() * 0.35));
          },
          rng
        );
        if (!picked) break;
        assistants.push(picked);
        const rIdx = remain.indexOf(picked);
        if (rIdx >= 0) remain.splice(rIdx, 1);
      }
      const assistEach = assistants.length ? Math.max(38, Math.round(150 / assistants.length)) : 0;
      assistants.forEach((ap) => {
        const aProf = getChampionCombatRoleProfile(ap);
        ap.a += 1;
        ap.gold += assistEach;
        if (ap === protag) protagGoldEarnedThisStage += assistEach;
        ap.damage += Math.round(420 * Math.max(0.42, aProf.dmgMult));
      });
    }

    const bountyTag = shutdownBounty > 0 ? `【终结 +${shutdownBounty}G】` : '';
    if (solo) {
      const prefix = tagPrefix || '🔥【1v1 对位单杀】';
      const line = `${prefix}${killer.fullName}(${killer.champName}) 零助攻单杀 ${victim.fullName}(${victim.champName})${bountyTag}`;
      killLines.push(line);
      soloKills.push({
        role: killer.role,
        killer: killer.fullName,
        killerChamp: killer.champName,
        victim: victim.fullName,
        victimChamp: victim.champName,
        line,
      });
    } else {
      const prefix = tagPrefix || '';
      killLines.push(`${prefix}${killer.fullName}(${killer.champName}) 击杀 ${victim.fullName}(${victim.champName})${bountyTag}`);
    }
  };

  const registerKills = (atkTeam, defTeam, count, recordHighlight) => {
    for (let i = 0; i < count; i++) {
      // 1v1 极限对位单挑：严格锁死对位两人 + 严格 0 助攻！
      if (isSoloDuel) {
        const duelRole = sim.userRole || 'MID';
        const killer = atkTeam.players.find((p) => p.role === duelRole) || atkTeam.players[0];
        const victim = defTeam.players.find((p) => p.role === duelRole) || defTeam.players[0];
        if (recordHighlight && !highlightKiller) highlightKiller = killer;
        commitKill(atkTeam, defTeam, killer, victim, { solo: true, tagPrefix: `🔥【${ROLE_CN[duelRole] || '对位'} 1v1 单杀】` });
        continue;
      }

      // 下路 2v2 对拼线杀：严格锁死下路双人组，最多仅同路搭档 1 助攻
      if (isLane2v2) {
        const botAtk = atkTeam.players.filter((p) => p.role === 'ADC' || p.role === 'SUP');
        const botDefAlive = defTeam.players.filter((p) => (p.role === 'ADC' || p.role === 'SUP') && p.alive);
        const botDef = botDefAlive.length ? botDefAlive : defTeam.players.filter((p) => p.role === 'ADC' || p.role === 'SUP');
        const killer = botAtk.find((p) => p.role === 'ADC') || botAtk[0] || atkTeam.players[0];
        const victim = botDef[Math.floor(rng() * botDef.length)] || defTeam.players[0];
        if (recordHighlight && !highlightKiller) highlightKiller = killer;
        commitKill(atkTeam, defTeam, killer, victim, {
          solo: false,
          assistCandidates: botAtk,
          tagPrefix: '⚔️【下路 2v2 线杀】',
        });
        continue;
      }

      const killerPool = atkTeam.players.filter((p) => p.role !== 'SUP' || p.champId === 'Pyke');
      const hlProf = highlightKiller ? getChampionCombatRoleProfile(highlightKiller) : null;
      const momentumChance = realismMode === 'LEGEND' ? 0.22 : 0.10;
      const useMomentum =
        i > 0 &&
        highlightKiller &&
        atkTeam === wTeam &&
        (hlProf?.killWeight || 1) >= 0.85 &&
        (highlightKiller.ovr >= 88 || (realismMode === 'LEGEND' && highlightKiller.isProtagonist)) &&
        rng() < momentumChance;
      const atkTotalKills = atkTeam.players.reduce((s, x) => s + (x.k || 0), 0);
      const killer = useMomentum
        ? highlightKiller
        : pickWeightedPlayer(
            killerPool.length ? killerPool : atkTeam.players,
            (p) => {
              const pTr = traitMap.get(p) || {};
              const cProf = getChampionCombatRoleProfile(p);
              const carryStat = ((Number(p.ability?.进攻) || p.ovr) + (Number(p.ability?.操作) || p.ovr)) / 2;
              let w;
              if (realismMode === 'LEGEND') {
                const laneEdge = Math.max(-6, Math.min(8, roleEdgeByPlayer.get(p) || 0));
                w = Math.pow(Math.max(1, (p.ovr - 68) / 8), 2.1) * (0.55 + carryStat / 120) * cProf.killWeight;
                if (p.role === 'MID' || p.role === 'ADC') w *= 1.12;
                w *= Math.max(0.55, 1 + laneEdge * 0.08 + (pTr.personalCarryBoost || 0) * 0.14);
                w *= pTr.killWeightMult || 1;
                if ((p.morale || 0) > 0) w *= 1 + p.morale * 0.12;
                if (p.isProtagonist) w *= p.ovr >= 97 ? 4.2 : 1.55;
              } else {
                // 真实 5v5 曲线：抬高低分地板防 0 杀工具人 + 压平次方（2.1 -> 1.38），既保留核心 C 位突出表现，又彻底告别 38~50x 人头垄断！
                const laneEdge = Math.max(-5, Math.min(5, roleEdgeByPlayer.get(p) || 0));
                w = Math.pow(Math.max(0.70, (p.ovr - 55) / 25), 1.38) * (0.72 + carryStat / 220) * cProf.killWeight;
                if (p.role === 'MID' || p.role === 'ADC') w *= 1.12;
                w *= Math.max(0.76, Math.min(1.26, 1 + laneEdge * 0.045 + (pTr.personalCarryBoost || 0) * 0.10));
                w *= pTr.killWeightMult || 1;
                if ((p.morale || 0) > 0) w *= 1 + Math.min(2, p.morale) * 0.07;
                // 单场防垄断软阻尼：若单人已吸走全队超 50% 人头（且全队已有 ≥5 杀），温和衰减后续抢头权重
                if (atkTotalKills >= 5 && (p.k || 0) / atkTotalKills > 0.50) {
                  w *= 0.68;
                }
              }
              return w;
            },
            rng
          ) || atkTeam.players[0];
      const aliveDefs = defTeam.players.filter((p) => p.alive);
      const victimPool = aliveDefs.length ? aliveDefs : defTeam.players;
      const defAvgDeaths = defTeam.players.reduce((s, x) => s + (x.d || 0), 0) / Math.max(1, defTeam.players.length);
      const victim = pickWeightedPlayer(
        victimPool,
        (p) => {
          const pTr = traitMap.get(p) || {};
          const survStat = ((Number(p.ability?.防守) || p.ovr) + (Number(p.ability?.意识) || p.ovr)) / 2;
          let w;
          if (realismMode === 'LEGEND') {
            const laneEdge = Math.max(-8, Math.min(6, roleEdgeByPlayer.get(p) || 0));
            w = Math.pow(Math.max(0.45, (108 - (p.ovr * 0.7 + survStat * 0.3)) / 14), 2.2);
            const roleDeathMult = (p.role === 'SUP' || p.champArchetype === 'engage') ? 1.12 : 1.0;
            const traitDeathMult = pTr.deathWeightMult || 1.0;
            const moraleDeathMult = (p.morale || 0) <= -1 ? 1.12 : 1.0;
            w *= Math.min(1.55, roleDeathMult * traitDeathMult * moraleDeathMult);
            w *= Math.max(0.55, 1 - laneEdge * 0.08);
          } else {
            // 真实 5v5 曲线：95 分超巨生存优势清晰保留，同时封顶弱势阵亡底数并叠加单场防背锅阻尼，告别 15~24x 极端失真！
            const laneEdge = Math.max(-5, Math.min(5, roleEdgeByPlayer.get(p) || 0));
            w = Math.pow(Math.min(1.56, Math.max(0.46, (110 - (p.ovr * 0.7 + survStat * 0.3)) / 25)), 1.52);
            const roleDeathMult = (p.role === 'SUP' || p.champArchetype === 'engage') ? 1.08 : 1.0;
            const traitDeathMult = Math.max(0.85, Math.min(1.28, pTr.deathWeightMult || 1.0));
            const moraleDeathMult = (p.morale || 0) <= -1 ? 1.08 : 1.0;
            w *= Math.min(1.36, roleDeathMult * traitDeathMult * moraleDeathMult);
            w *= Math.max(0.74, Math.min(1.28, 1 - laneEdge * 0.05));
            // 单场防无限背锅阻尼：若某人已比队内平均阵亡多出 ≥3 次，温和降低继续吸死概率
            if ((p.d || 0) - defAvgDeaths >= 3) {
              w *= 0.72;
            }
          }
          const hasProtagSave = p.isProtagonist && (invState.hasZhonya || invState.hasGA || invState.hasQss);
          const hasTeamSave = !p.isProtagonist && (userTeamSaveHolderSet.has(p) || enemyItemEval.saveHolderSet.has(p));
          if (hasProtagSave || hasTeamSave) w *= 0.62;
          if (p.isProtagonist && realismMode === 'LEGEND') {
            w *= p.ovr >= 97 ? 0.05 : p.ovr >= 90 ? 0.6 : 0.85;
          }
          return w;
        },
        rng
      ) || victimPool[0];

      if (recordHighlight && !highlightKiller) highlightKiller = killer;
      commitKill(atkTeam, defTeam, killer, victim, { solo: false });
    }
  };

  registerKills(wTeam, lTeam, winnerKills, true);
  registerKills(lTeam, wTeam, loserKills, false);

  // 独立对线期单杀环节：前中期非和平发育波中，仅当强势方为具备单杀爆发的英雄（绝不让纯肉坦克乱单杀大肉！）才自然触发 0 助攻单杀
  if (!noKillWave && !isSoloDuel && stageGroup <= 1) {
    const soloRoles = ['TOP', 'MID'];
    for (const sr of soloRoles) {
      const bp = sim.teams.BLUE.players.find((p) => p.role === sr);
      const rp = sim.teams.RED.players.find((p) => p.role === sr);
      if (!bp || !rp || !bp.alive || !rp.alive) continue;
      const edge = roleEdgeByPlayer.get(bp) || 0;
      const killer = edge > 0 ? bp : rp;
      const victim = edge > 0 ? rp : bp;
      const kProf = getChampionCombatRoleProfile(killer);
      const vProf = getChampionCombatRoleProfile(victim);
      if (kProf.soloKillThreat < 0.55 && vProf.soloKillThreat < 0.45) continue;
      if (Math.abs(edge) >= 9.5 && rng() < 0.30 * Math.max(0.4, kProf.soloKillThreat)) {
        const atkTeam = edge > 0 ? sim.teams.BLUE : sim.teams.RED;
        const defTeam = edge > 0 ? sim.teams.RED : sim.teams.BLUE;
        commitKill(atkTeam, defTeam, killer, victim, { solo: true, tagPrefix: `🔥【${ROLE_CN[sr]}对线单杀】` });
        if (atkTeam === wTeam) winnerKills += 1;
        else loserKills += 1;
        break;
      }
    }
  }

  // 更新 10 位选手本波动态心态/士气（零阵亡和平运营波绝不因虚假战败或特性倒扣红温！）
  for (const side of ['BLUE', 'RED']) {
    const t = sim.teams[side];
    const sideWon = noKillWave ? true : (side === fightWinnerSide);
    for (const p of t.players) {
      const pTr = traitMap.get(p) || {};
      const safeMoraleHint = noKillWave ? Math.max(0, pTr.moraleHint || 0) : (pTr.moraleHint || 0);
      updatePlayerMoraleAfterWave({
        player: p,
        wonFight: sideWon,
        wonLane: (roleEdgeByPlayer.get(p) || 0) >= 0.8,
        killsThisWave: killCountByPlayer.get(p) || 0,
        deathsThisWave: deathCountByPlayer.get(p) || 0,
        moraleHint: safeMoraleHint,
      });
    }
  }

  let maxMulti = 1;
  let godlikeHit = false;
  for (const [pl, cnt] of killCountByPlayer.entries()) {
    if (cnt > maxMulti) maxMulti = cnt;
    if (pl.streak >= 7) godlikeHit = true;
  }

  let calloutType = noKillWave
    ? (isPeacefulFarm || isTankLaneTrade || isAggroVsSafeHold ? 'PEACEFUL_FARM' : 'MACRO_TRADE')
    : (winnerKills >= 2 ? 'DOUBLE_KILL' : 'SOLO_KILL');
  if (!noKillWave) {
    if (isFirstBloodRound) calloutType = 'FIRST_BLOOD';
    else if (maxMulti >= 5 && maxWinKills >= 5) calloutType = 'PENTA_KILL';
    else if (maxMulti === 4 && maxWinKills >= 4) calloutType = 'QUADRA_KILL';
    else if (maxMulti === 3 && maxWinKills >= 3) calloutType = 'TRIPLE_KILL';
    else if (godlikeHit) calloutType = 'GODLIKE';
    else if (outcomeTier === 'CRUSH' && maxWinKills >= 4) calloutType = 'ACE';
    else if (winnerKills === 1 && choice.id === 'PICK_OFF') calloutType = 'PICK_OFF';
  }

  // 严格按「玩家位置 + 决策类型 + 阶段目标」锁定召唤师峡谷真实地形画面！
  let focusSpot = OBJECTIVE_SPOTS.MID_CLASH;
  if (choice.id === 'CONTEST_DRAGON') {
    focusSpot = OBJECTIVE_SPOTS.DRAGON;
  } else if (choice.id === 'CONTEST_HERALD' || choice.id === 'FORCE_BARON') {
    focusSpot = OBJECTIVE_SPOTS.BARON;
  } else if (choice.id === 'PICK_OFF' || choice.id === 'CROSS_MAP_TRADE' || choice.id === 'BASE_RACE') {
    focusSpot = (sim.userRole === 'TOP' || sim.userRole === 'JUG')
      ? { x: 18.0, y: 20.0, label: '上路边线带线区' }
      : { x: 80.0, y: 80.0, label: '下路边线带线区' };
  } else if (choice.id === 'DIVE_SIDELANE') {
    focusSpot = sim.userRole === 'TOP'
      ? { x: 18.0, y: 20.0, label: '上路防御塔下强越区' }
      : { x: 80.0, y: 80.0, label: '下路防御塔下四包二越塔区' };
  } else if (choice.id === 'POKE_SIEGE') {
    focusSpot = stageGroup >= 3
      ? (fightWinnerSide === 'BLUE' ? OBJECTIVE_SPOTS.RED_HIGH : OBJECTIVE_SPOTS.BLUE_HIGH)
      : OBJECTIVE_SPOTS.MID_CLASH;
  } else if (stageGroup === 0) {
    if (choice.id === 'JUNGLE_OBJECTIVE') {
      focusSpot = sim.mechanics.hasGrubs ? { x: 36.5, y: 31.5, label: '上河道虚空巢虫龙坑' } : OBJECTIVE_SPOTS.DRAGON;
    } else if (sim.userRole === 'MID') focusSpot = { x: 49.5, y: 49.5, label: '中路核心对线区' };
    else if (sim.userRole === 'TOP') focusSpot = { x: 18.0, y: 20.0, label: '上路核心对线区' };
    else if (sim.userRole === 'ADC' || sim.userRole === 'SUP') focusSpot = { x: 80.0, y: 80.0, label: '下路双人组对线区' };
    else focusSpot = { x: 43.0, y: 43.0, label: '河道野区遭遇点' };
  } else if (stageGroup === 1) {
    focusSpot = sim.mechanics.hasHerald ? OBJECTIVE_SPOTS.BARON : OBJECTIVE_SPOTS.DRAGON;
  } else if (stageGroup === 2) {
    focusSpot = OBJECTIVE_SPOTS.BARON;
  } else {
    focusSpot = choice.id === 'SMITE_OBJECTIVE'
      ? (sim.mechanics.hasElderDragon ? OBJECTIVE_SPOTS.DRAGON : OBJECTIVE_SPOTS.BARON)
      : (fightWinnerSide === 'BLUE' ? OBJECTIVE_SPOTS.RED_HIGH : OBJECTIVE_SPOTS.BLUE_HIGH);
  }

  for (const side of ['BLUE', 'RED']) {
    sim.teams[side].players.forEach((p, idx) => {
      if (sim.nodeIndex === 0) {
        const base = LANE_SPOTS[side][p.role];
        p.x = Math.min(92, Math.max(8, base.x + (rng() - 0.5) * 3));
        p.y = Math.min(92, Math.max(8, base.y + (rng() - 0.5) * 3));
      } else {
        const angle = (idx / 5) * Math.PI * 2 + (side === 'BLUE' ? 0.5 : 3.6);
        const radius = 3.5 + rng() * 4.5;
        p.x = Math.min(90, Math.max(10, focusSpot.x + Math.cos(angle) * radius + (side === 'BLUE' ? -3 : 3)));
        p.y = Math.min(90, Math.max(10, focusSpot.y + Math.sin(angle) * radius + (side === 'BLUE' ? 3 : -3)));
      }
    });
  }

  // 资源结算严格归属 objTeam（双轨独立！），推塔归属团战胜方 wTeam
  const objLogs = [];
  const addTeamGold = (team, perPlayer) => {
    team.players.forEach((p) => {
      p.gold += perPlayer;
      if (p === protag) protagGoldEarnedThisStage += perPlayer;
    });
  };

  // 消费上一波带入的 1 波限期大龙/远古龙 Buff（保证纳什男爵与远古巨龙 Buff 严格只持续 1 波！）
  const wHadBaronBuff = (Number(wTeam.baronBuffWaves) || 0) > 0;
  for (const side of ['BLUE', 'RED']) {
    const t = sim.teams[side];
    if ((Number(t.baronBuffWaves) || 0) > 0) {
      t.baronBuffWaves = Math.max(0, t.baronBuffWaves - 1);
      addTeamGold(t, 120);
      objLogs.push(`🟣 ${t.tag} 借纳什男爵 Buff 强化兵线推进（本波生效后大龙 Buff 到期）`);
    }
    if ((Number(t.elderBuffWaves) || 0) > 0) {
      t.elderBuffWaves = Math.max(0, t.elderBuffWaves - 1);
      objLogs.push(`🔥 ${t.tag} 远古巨龙斩杀 Buff 在本波团战中完全释放（本波后到期）`);
    }
  }
  const grubExtraTower = (t) => (sim.mechanics?.hasGrubs && (Number(t.grubs) || 0) >= 3 && rng() < ((Number(t.grubs) || 0) >= 5 ? 0.65 : 0.35) ? 1 : 0);

  if (isMacroExchange) {
    // 避战让资源换发育 / 跨图资源互换 / 和平发育：双方各自按真实 LOL 价值无伤结算，严禁避战方凭空印钞倒挂控资源方！
    if (isPeacefulFarm) {
      addTeamGold(sim.teams.BLUE, 100);
      addTeamGold(sim.teams.RED, 100);
      objLogs.push(`${sim.teams.BLUE.tag} 与 ${sim.teams.RED.tag} 均选择稳健避战发育，双方零阵亡和平补刀运营`);
    } else if (isBaronVsDefend) {
      // 专属分支优先判定（修复被 isAvoidTrade 截胡的短路 Bug）：大龙真实 +1500G，守线收兵止损 +500G，绝不倒挂！
      const baronSide = choice.id === 'FORCE_BARON' ? sim.userSide : enemySide;
      const defSide = baronSide === 'BLUE' ? 'RED' : 'BLUE';
      const bTeam = sim.teams[baronSide];
      const dTeam = sim.teams[defSide];
      bTeam.barons += 1;
      bTeam.baronBuffWaves = 1;
      addTeamGold(bTeam, 300);
      dTeam.players.forEach((p) => {
        if (p.role !== 'SUP') p.cs += 4;
        p.gold += 100;
        if (p === protag) protagGoldEarnedThisStage += 100;
      });
      objLogs.push(`${bTeam.tag} 趁敌方守线无伤 Rush 拿下纳什男爵（全队 +1500G，下 1 波获得大龙强推 Buff）`);
      objLogs.push(`${dTeam.tag} 稳守高地清线未丢人头，收线止损（全队 +500G）继续拖核心装`);
    } else if (isAvoidTrade && avoidSide && objSideForAvoid) {
      const aTeam = sim.teams[avoidSide];
      const oTeam = sim.teams[objSideForAvoid];
      let targetLabel = '河道中立资源';
      if (node.id === 'EARLY_2') {
        if (sim.mechanics.hasGrubs) {
          oTeam.grubs += 3;
          addTeamGold(oTeam, 65);
          targetLabel = '3 只虚空巢虫与河道野区收益';
        } else {
          oTeam.dragons += 1;
          addTeamGold(oTeam, 65);
          targetLabel = '首条小龙与下河道控制权';
        }
      } else if (node.id === 'EARLY_1' || node.id === 'EARLY_3') {
        addTeamGold(oTeam, 100);
        targetLabel = sim.mechanics.hasPlates ? '河道视野与边路镀层' : '河道蟹与野区视野控制权';
      } else if (node.id === 'MID_1' || node.id === 'BARON_1' || node.id === 'FINAL_1') {
        if (node.id === 'BARON_1' && sim.mechanics.hasAtakhan && oTeam.atakhan === 0) {
          oTeam.atakhan += 1;
          addTeamGold(oTeam, 180);
          targetLabel = '厄塔汗全队增益';
        } else {
          oTeam.dragons += 1;
          addTeamGold(oTeam, 60);
          targetLabel = '元素小龙';
        }
      } else if (node.id === 'MID_2') {
        if (sim.mechanics.hasHerald) {
          oTeam.heralds += 1;
          oTeam.towers = Math.min(11, oTeam.towers + 1);
          addTeamGold(oTeam, 150);
          targetLabel = '峡谷先锋（顺势撞掉 1 座外塔）';
        } else {
          oTeam.dragons += 1;
          addTeamGold(oTeam, 65);
          targetLabel = '第二条小龙';
        }
      } else if (node.id === 'BARON_2') {
        oTeam.barons += 1;
        oTeam.baronBuffWaves = 1;
        addTeamGold(oTeam, 300);
        targetLabel = '纳什男爵（全队 +1500G，下 1 波获得大龙推进 Buff）';
      } else if (node.id === 'FINAL_2') {
        if (canElderDragonSpawn(sim)) {
          oTeam.elders = (oTeam.elders || 0) + 1;
          oTeam.elderBuffWaves = 1;
          addTeamGold(oTeam, 240);
          targetLabel = '远古巨龙（下 1 波获得终极斩杀 Buff）';
        } else if (sim.mechanics.hasDragonSoul) {
          oTeam.dragons += 1;
          addTeamGold(oTeam, 80);
          targetLabel = oTeam.dragons >= 4 ? '第四条元素小龙（锁定四龙龙魂！）' : '关键元素小龙（推进龙魂听牌进度）';
        } else {
          oTeam.barons += 1;
          oTeam.baronBuffWaves = 1;
          addTeamGold(oTeam, 300);
          targetLabel = '纳什男爵（全队 +1500G，下 1 波获得大龙推进 Buff）';
        }
      } else {
        oTeam.towers = Math.min(11, oTeam.towers + 1);
        addTeamGold(oTeam, 140);
        targetLabel = '1 座防御外塔';
      }
      // 避战方零阵亡转收边线兵线止损（真实 1-2 波兵线差约 +325G，绝不再凭空印出 +925G 空气钱！）
      aTeam.players.forEach((p) => {
        if (p.role !== 'SUP') p.cs += 4;
        p.gold += 65;
        if (p === protag) protagGoldEarnedThisStage += 65;
      });
      objLogs.push(`${oTeam.tag} 借人数与线权无伤控下${targetLabel}`);
      objLogs.push(`${aTeam.tag} 果断避战止损（0 阵亡），边线稳收兵线维持发育曲线（全队 +325G）`);
    } else if (pairSet.has('CONTEST_DRAGON') && pairSet.has('CROSS_MAP_TRADE')) {
      // 补齐原漏写分支：一方控小龙、一方跨图换边路外塔（不再吞龙！）
      const dragonSide = choice.id === 'CONTEST_DRAGON' ? sim.userSide : enemySide;
      const tradeSide = dragonSide === 'BLUE' ? 'RED' : 'BLUE';
      const dTeam = sim.teams[dragonSide];
      const tTeam = sim.teams[tradeSide];
      dTeam.dragons += 1;
      addTeamGold(dTeam, 65);
      tTeam.towers = Math.min(11, tTeam.towers + 1);
      addTeamGold(tTeam, 120);
      objLogs.push(`${dTeam.tag} 提前落位下半区无伤控下元素小龙`);
      objLogs.push(`${tTeam.tag} 果断跨图避战，无伤拆掉另一侧 1 座边路外塔完成龙塔置换`);
    } else if (pairSet.has('POKE_SIEGE') && pairSet.has('CROSS_MAP_TRADE')) {
      // 补齐原漏写分支：中路抱团推进拆中塔 vs 边路单带换边塔
      const siegeSide = choice.id === 'POKE_SIEGE' ? sim.userSide : enemySide;
      const tradeSide = siegeSide === 'BLUE' ? 'RED' : 'BLUE';
      const sTeam = sim.teams[siegeSide];
      const tTeam = sim.teams[tradeSide];
      sTeam.towers = Math.min(11, sTeam.towers + 1);
      addTeamGold(sTeam, 130);
      tTeam.towers = Math.min(11, tTeam.towers + 1);
      addTeamGold(tTeam, 120);
      objLogs.push(`${sTeam.tag} 中路抱团拉扯推进，稳步拔掉中路关键外塔`);
      objLogs.push(`${tTeam.tag} 边线牵制避战，顺势换掉另一路边线外塔`);
    } else if (pairSet.has('CONTEST_HERALD') && pairSet.has('CROSS_MAP_TRADE')) {
      const heraldSide = choice.id === 'CONTEST_HERALD' ? sim.userSide : enemySide;
      const tradeSide = heraldSide === 'BLUE' ? 'RED' : 'BLUE';
      const hTeam = sim.teams[heraldSide];
      const tTeam = sim.teams[tradeSide];
      if (sim.mechanics.hasHerald) {
        hTeam.heralds += 1;
        addTeamGold(hTeam, 160);
        objLogs.push(`${hTeam.tag} 全员集结上河道无伤控下峡谷先锋`);
      } else {
        hTeam.towers = Math.min(11, hTeam.towers + 1);
        addTeamGold(hTeam, 160);
        objLogs.push(`${hTeam.tag} 抱团推掉上/中路外塔`);
      }
      tTeam.dragons += 1;
      tTeam.towers = Math.min(11, tTeam.towers + 1);
      addTeamGold(tTeam, 170);
      objLogs.push(`${tTeam.tag} 果断跨图避战，无伤换掉小龙与另一侧边路外塔！`);
    } else {
      sim.teams.BLUE.towers = Math.min(11, sim.teams.BLUE.towers + 1);
      sim.teams.RED.towers = Math.min(11, sim.teams.RED.towers + 1);
      addTeamGold(sim.teams.BLUE, 130);
      addTeamGold(sim.teams.RED, 130);
      objLogs.push(`双方各自带线跨图互换 1 座边路外塔，零人头完成资源交换`);
    }
  } else if (node.id === 'EARLY_2') {
    if (sim.mechanics.hasGrubs) {
      const g = outcomeTier === 'EVEN' ? 2 : 3;
      objTeam.grubs += g;
      objLogs.push(`${objTeam.tag} 控下 ${g} 只虚空巢虫`);
    } else {
      objTeam.dragons += 1;
      objLogs.push(`${objTeam.tag} 拿下首条小龙`);
    }
  } else if (node.id === 'EARLY_1' || node.id === 'EARLY_3') {
    if (outcomeTier === 'CRUSH') {
      addTeamGold(wTeam, 120);
      objLogs.push(sim.mechanics.hasPlates ? `${wTeam.tag} 压线吃下塔皮镀层` : `${wTeam.tag} 掌握前期线权与野区视野`);
    } else {
      objLogs.push(`${wTeam.tag} 稳住对线节奏`);
    }
  } else if (node.id === 'MID_1') {
    const tGain = (outcomeTier === 'CRUSH' ? 2 : 1) + grubExtraTower(wTeam);
    wTeam.towers = Math.min(11, wTeam.towers + tGain);
    addTeamGold(wTeam, tGain * 110);
    // 修复 S10–S16 节点标题写着“第二条小龙”却未入账小龙的问题，保证 32m 前后自然形成听牌/龙魂节奏
    const maxDrakes = Math.max(sim.teams.BLUE.dragons || 0, sim.teams.RED.dragons || 0);
    if (!sim.mechanics.hasDragonSoul || maxDrakes < 4) {
      objTeam.dragons += 1;
      objLogs.push(`${objTeam.tag} 控下元素小龙，${wTeam.tag} 顺势推掉 ${tGain} 座防御塔${(wTeam.grubs || 0) >= 3 ? '（巢虫推塔加速）' : ''}`);
    } else {
      objLogs.push(`${wTeam.tag} 推掉 ${tGain} 座防御塔${(wTeam.grubs || 0) >= 3 ? '（巢虫推塔加速）' : ''}`);
    }
  } else if (node.id === 'MID_3') {
    const tGain = (outcomeTier === 'CRUSH' ? 2 : 1) + grubExtraTower(wTeam);
    wTeam.towers = Math.min(11, wTeam.towers + tGain);
    addTeamGold(wTeam, tGain * 110);
    objLogs.push(`${wTeam.tag} 推掉 ${tGain} 座防御塔${(wTeam.grubs || 0) >= 3 ? '（巢虫推塔加速）' : ''}`);
  } else if (node.id === 'MID_2') {
    if (sim.mechanics.hasHerald) {
      objTeam.heralds += 1;
      objLogs.push(`${objTeam.tag} 控下峡谷先锋并直接撞击外塔`);
    } else {
      objTeam.dragons += 1;
      objLogs.push(`${objTeam.tag} 控下第二条小龙`);
    }
    const heraldBonusT = sim.mechanics.hasHerald && objTeam === wTeam ? 1 : 0;
    const tGain = Math.min(3, (outcomeTier === 'CRUSH' ? 2 : 1) + heraldBonusT);
    wTeam.towers = Math.min(11, wTeam.towers + tGain);
    addTeamGold(wTeam, tGain * 110);
    objLogs.push(`${wTeam.tag} 借资源推掉 ${tGain} 座外塔`);
  } else if (node.id === 'BARON_1') {
    if (sim.mechanics.hasAtakhan && objTeam.atakhan === 0) {
      objTeam.atakhan += 1;
      addTeamGold(objTeam, 200);
      const maxDrakes = Math.max(sim.teams.BLUE.dragons || 0, sim.teams.RED.dragons || 0);
      if (maxDrakes < 4) {
        objTeam.dragons += 1;
        objLogs.push(`${objTeam.tag} 抢下厄塔汗全队增益（后续团战 +2.6 战力）并顺势收下关键元素小龙`);
      } else {
        objLogs.push(`${objTeam.tag} 抢下厄塔汗全队增益（后续团战 +2.6 战力）`);
      }
    } else {
      objTeam.dragons += 1;
      objLogs.push(`${objTeam.tag} 控下关键元素小龙`);
    }
  } else if (node.id === 'BARON_2') {
    objTeam.barons += 1;
    objTeam.baronBuffWaves = 1;
    addTeamGold(objTeam, 300);
    objLogs.push(`${objTeam.tag} 拿下纳什男爵（下 1 波获得大龙推进 Buff +4.6 战力！）`);
  } else if (node.id === 'BARON_3') {
    const tGain = (outcomeTier === 'CRUSH' ? 2 : 1) + (wHadBaronBuff ? 1 : 0) + grubExtraTower(wTeam);
    wTeam.towers = Math.min(11, wTeam.towers + tGain);
    addTeamGold(wTeam, tGain * 110);
    objLogs.push(`${wTeam.tag} ${wHadBaronBuff ? '借大龙 Buff 推进' : '借推进节奏'}拔掉 ${tGain} 座防御塔`);
  } else if (node.id === 'FINAL_1') {
    const maxDrakesBefore = Math.max(sim.teams.BLUE.dragons || 0, sim.teams.RED.dragons || 0);
    if (!sim.mechanics.hasDragonSoul || maxDrakesBefore < 4) {
      objTeam.dragons += 1;
    }
    const soulTag = sim.mechanics.hasDragonSoul && objTeam.dragons >= 4 ? '（🐉 锁定四龙龙魂！后续团战永久强势！）' : '';
    wTeam.towers = Math.min(11, wTeam.towers + 1 + (wHadBaronBuff ? 1 : 0));
    objLogs.push(`${objTeam.tag} 控下小龙${soulTag}，${wTeam.tag} 持续施压高地`);
  } else if (node.id === 'FINAL_2') {
    if (canElderDragonSpawn(sim)) {
      objTeam.elders = (objTeam.elders || 0) + 1;
      objTeam.elderBuffWaves = 1;
      wTeam.towers = Math.min(11, wTeam.towers + (outcomeTier === 'CRUSH' ? 2 : 1));
      objLogs.push(`${objTeam.tag} 斩获远古巨龙（下 1 波获得终极斩杀 Buff +6.2 战力！），${wTeam.tag} 攻破高地塔`);
    } else if (sim.mechanics.hasDragonSoul) {
      // S10+ 尚未出龙魂前绝不非法刷新远古巨龙，改为继续争夺元素小龙（达成4龙即锁定龙魂）与高地塔！
      objTeam.dragons += 1;
      const soulNow = objTeam.dragons >= 4 ? '（🐉 锁定四龙龙魂！）' : '（推进至龙魂听牌节奏）';
      wTeam.towers = Math.min(11, wTeam.towers + (outcomeTier === 'CRUSH' ? 2 : 1));
      objLogs.push(`${objTeam.tag} 控下关键元素小龙${soulNow}，${wTeam.tag} 乘势攻破高地防御塔`);
    } else {
      objTeam.barons += 1;
      objTeam.baronBuffWaves = 1;
      wTeam.towers = Math.min(11, wTeam.towers + (outcomeTier === 'CRUSH' ? 2 : 1));
      objLogs.push(`${objTeam.tag} 拿下纳什男爵（下 1 波获得大龙 Buff +4.6 战力！），${wTeam.tag} 攻破高地塔`);
    }
  } else {
    const estBlueGold = sim.teams.BLUE.players.reduce((s, p) => s + p.gold, 0);
    const estRedGold = sim.teams.RED.players.reduce((s, p) => s + p.gold, 0);
    const estDiff = Math.abs(estBlueGold - estRedGold);
    const loserWaveDeaths = winnerKills;
    const winnerSurvivors = Math.max(0, 5 - loserKills);
    const isDecisiveAcePush =
      !isMacroExchange &&
      ((loserWaveDeaths >= 4 && winnerSurvivors >= 3) ||
        (loserWaveDeaths >= 5 && winnerSurvivors >= 2) ||
        (outcomeTier === 'CRUSH' && (wTeam.towers || 0) >= 6));
    const likelyOvertime =
      !isDecisiveAcePush &&
      ((node.id === 'FINAL_3' && sim.nodes.length === 12 && (estDiff <= 3200 || outcomeTier === 'EVEN')) ||
        (node.id === 'BLADDER_OVERTIME_1' && sim.nodes.length === 13 && (estDiff <= 2800 || outcomeTier === 'EVEN')));
    if (likelyOvertime) {
      wTeam.towers = Math.min(9, wTeam.towers + 1);
      objLogs.push(`${wTeam.tag} 强冲高地但己方残血难以为继，对手极限守家将比赛拖入加时决战！`);
    } else {
      wTeam.towers = Math.min(11, Math.max(wTeam.towers + 2, 9));
      objLogs.push(
        isDecisiveAcePush
          ? `${wTeam.tag} 打出 ${winnerKills} 换 ${loserKills} 决定性团战（对手超长复活倒计时），顺势长驱直入推平高地与主水晶！`
          : canElderDragonSpawn(sim)
            ? `${objTeam.tag} 掌控终极龙区，${wTeam.tag} 赢下决战直扑主水晶`
            : `${wTeam.tag} 赢下终极团战一波推平水晶`
      );
    }
  }

  // 战略点赏金（Objective Bounty）：落后 ≥3.5k 的一方抢回资源或赢下团战时获得翻盘赏金，防经济差无上限滚成 20k+
  const wPrevBehind = (fightWinnerSide === 'BLUE' ? -prevGoldDiff : prevGoldDiff);
  if (!isMacroExchange && wPrevBehind >= 3500) {
    const bountyPerPlayer = wPrevBehind >= 7000 ? 160 : 110;
    addTeamGold(wTeam, bountyPerPlayer);
    objLogs.push(`💰 战略点赏金触发：${wTeam.tag} 逆境扳回一城，全队额外追回 +${bountyPerPlayer * 5}G 赏金`);
  }

  // 每次决策后自动消耗一次性消耗品（真眼、红药、400先知、500G合剂），绝不买一次永久白嫖！
  const ONE_TIME_CONSUMABLES = new Set(['2055', '2003', '2047', '2138', '2139', '2140']);
  const consumedNames = [];
  if (sim.shop && Array.isArray(sim.shop.inventoryIds) && sim.shop.inventoryIds.length) {
    const nextInv = [];
    for (const id of sim.shop.inventoryIds) {
      const sid = String(id);
      const it = SHOP_ITEMS_BY_ID[sid];
      if (ONE_TIME_CONSUMABLES.has(sid) || it?.flags?.isControlWard || it?.flags?.isElixir) {
        consumedNames.push(it?.name || sid);
      } else {
        nextInv.push(id);
      }
    }
    sim.shop.inventoryIds = nextInv;
  }
  if (consumedNames.length) {
    itemEventLogs.push(`消耗品已生效并消耗：${consumedNames.join('、')}（下波需重新购买）`);
  }

  // 同步主角商店可消费金币 & 其余 9 人自动出装（主角严格只显示自己在商店实际购买的装备，绝不白嫖！）
  if (sim.shop) {
    sim.shop.unspentGold += protagGoldEarnedThisStage;
  }
  for (const side of ['BLUE', 'RED']) {
    sim.teams[side].players.forEach((p) => {
      if (p === protag && !sim.isCoachWatchMode) {
        syncProtagonistShopItemsToPlayer(sim);
      } else {
        p.items = computePlayerItems(p, sim.mechanics?.seasonNum);
      }
    });
    sim.teams[side].gold = sim.teams[side].players.reduce((s, p) => s + p.gold, 0);
  }

  const goldDiff = sim.teams.BLUE.gold - sim.teams.RED.gold;
  const userGoldDelta = sim.userSide === 'BLUE' ? goldDiff - prevGoldDiff : -(goldDiff - prevGoldDiff);
  sim.goldTimeline.push({ minute: sim.minute, diff: goldDiff });

  // 更新五路真实对位经济差与状态标签（供五路态势条与战报直观展示「谁在血C、谁是突破口」）
  for (let i = 0; i < ROLES.length; i++) {
    const r = ROLES[i];
    const bp = sim.teams.BLUE.players[i];
    const rp = sim.teams.RED.players[i];
    if (!bp || !rp) continue;
    const gap = bp.gold - rp.gold;
    const ls = sim.laneStates[r] || { role: r, roleCn: ROLE_CN[r], blueLead: 0, goldGap: 0, status: 'EVEN' };
    ls.goldGap = gap;
    ls.blueIgn = bp.ign;
    ls.redIgn = rp.ign;
    // 更新五路真实对位经济差与状态标签：必须以真实对位经济差为硬门槛，杜绝 0/0/0 差 80G 就凭身份证显示“崩盘”！
    ls.status = gap >= 1100 || (gap >= 650 && ls.blueLead >= 2.2)
      ? 'BLUE_CRUSH'
      : gap >= 400 || (gap >= 220 && ls.blueLead >= 1.1)
        ? 'BLUE_LEAD'
        : gap <= -1100 || (gap <= -650 && ls.blueLead <= -2.2)
          ? 'RED_CRUSH'
          : gap <= -400 || (gap <= -220 && ls.blueLead <= -1.1)
            ? 'RED_LEAD'
            : 'EVEN';
    sim.laneStates[r] = ls;
  }

  // 跨图无伤互换/和平发育/零阵亡波严格校验英雄机制与选手特性播报（彻底杜绝“0 阵亡却播报 ON 脱节送先手 / 绕后开团”穿帮！）
  const allTriggeredMechs = noKillWave ? [] : [...blueMechs, ...redMechs];
  const deathsBySideIgn = new Map();
  for (const [pl, cnt] of deathCountByPlayer.entries()) {
    deathsBySideIgn.set(`${pl.side}:${pl.ign}`, cnt);
  }
  const filteredTriggeredTraits = allTriggeredTraits.filter((t) => {
    if (noKillWave) return Boolean(t.isMacroSafe);
    if (t.requiresDeath) {
      const pDeaths = deathsBySideIgn.get(`${t.side}:${t.playerIgn}`) || 0;
      return pDeaths >= 1;
    }
    return true;
  });
  const mechSummary = allTriggeredMechs.length
    ? `【英雄高光】${allTriggeredMechs.map((m) => `${m.playerIgn}(${m.champName})触发「${m.title}」`).join('；')}。`
    : '';
  const traitSummary = filteredTriggeredTraits.length
    ? `【选手特性】${filteredTriggeredTraits.map((t) => `${t.fullName}触发「${t.badge}」`).join('；')}。`
    : '';
  const itemSummary = itemEventLogs.length ? `【装备与视野事件】${itemEventLogs.join('；')}。` : '';
  const barrelSummary = barrelDragNote ? `${barrelDragNote}` : '';

  // 简明因果战况拆解（交代双方发力曲线对比 + 为何打成此规模/为何换资源，告别“没过程直接甩结论”）
  const userCurve = userTactic.curve || evaluateTeamPowerCurve(userTeam.players, stageGroup);
  const enemyCurve = enemyTactic.curve || evaluateTeamPowerCurve(enemyTeam.players, stageGroup);
  const curveGap = Number((userCurve.phaseBonus - enemyCurve.phaseBonus).toFixed(1));
  const stageWord = stageGroup === 0 ? '前期' : stageGroup === 1 ? '中前期' : stageGroup === 2 ? '中期' : '大后期';
  let curveReason = '';
  if (curveGap >= 2.2) {
    curveReason = `我方【${userCurve.profileLabel}】正值${stageWord}发力期（曲线领先 +${curveGap.toFixed(1)}），正面压制敌方【${enemyCurve.profileLabel}】；`;
  } else if (curveGap <= -2.2) {
    curveReason = `敌方【${enemyCurve.profileLabel}】在${stageWord}发力期占优（领先 +${Math.abs(curveGap).toFixed(1)}），我方【${userCurve.profileLabel}】正面硬拼吃亏；`;
  }

  const objBuffReason = activeObjBuffNotes.length ? `【资源增益生效】${activeObjBuffNotes.join(' / ')}；` : '';
  let processNote = '';
  if (isPeacefulFarm) {
    processNote = `${objBuffReason}${curveReason}双方均以发育为主、放缓节奏，全程避开正面交火。`;
  } else if (isAvoidTrade && avoidSide && objSideForAvoid) {
    processNote = `${objBuffReason}${curveReason}${sim.teams[objSideForAvoid].tag}率先落位掌控目标区，${sim.teams[avoidSide].tag}审时度势主动放掉中立资源、零阵亡转收兵线完成止损交换。`;
  } else if (isCrossTrade) {
    processNote = `${objBuffReason}${curveReason}双方选择错位运营，避开正面硬碰硬，各自拿下己侧资源完成跨图置换。`;
  } else if (isTankLaneTrade) {
    processNote = `${objBuffReason}${curveReason}双方${ROLE_CN[duelRole] || '对位'}均为坦克/功能型英雄（${blueDuelist?.champName || ''} vs ${redDuelist?.champName || ''}），缺乏单杀爆发；${wTeam.tag}凭换血细节逼退对手回城，稳吃兵线与塔皮建立对线领先（0 阵亡）。`;
  } else if (isAggroVsSafeHold) {
    const aggroTag = (choice.id === 'AGGRESSIVE_LANE' ? userTeam : enemyTeam).tag;
    const safeTag = (choice.id === 'SAFE_FARM' ? userTeam : enemyTeam).tag;
    processNote = `${objBuffReason}${curveReason}${aggroTag}主动压线强换血抢夺线权并蹭下镀层，${safeTag}紧缩塔下稳健补刀防住线杀（0 阵亡）。`;
  } else if (isSoloDuel) {
    processNote = `${objBuffReason}${curveReason}双方${ROLE_CN[sim.userRole] || '对位'}展开纯粹 1v1 换血拉扯，${wTeam.tag}凭细节操作完成零助攻单杀。`;
  } else if (isLane2v2) {
    processNote = `${objBuffReason}${curveReason}下路双人组正面抢线对拼，${wTeam.tag}下路配合更胜一筹打出 2v2 线杀。`;
  } else if (isAvoidCatch) {
    processNote = `${objBuffReason}${curveReason}避战方探查河道视野时不慎露头，被敌方 ${battleScaleLabel} 抓单收掉，其余队友果断后撤止损。`;
  } else {
    processNote = `${objBuffReason}${curveReason}双方在${focusSpot.label}爆发「${battleScaleLabel}」，${wTeam.tag}凭更强的当下战力与先手配合占得上风。`;
  }

  const soloSummary = soloKills.length && !isSoloDuel
    ? `【对线单杀】${soloKills.map((sk) => sk.line).join('；')}。`
    : '';

  const summaryText = noKillWave
    ? `[${sim.minute}分钟 · ${node.title}] 我方执行「${choice.label}」，敌方应对「${enemyChoice.label}」。${processNote}${isMacroExchange ? '双方避开正面团战（0 换 0），' : ''}${objLogs.join('；')}。${traitSummary}${mechSummary}${itemSummary}当前经济差：${goldDiff >= 0 ? sim.teams.BLUE.tag : sim.teams.RED.tag} 领先 ${(Math.abs(goldDiff) / 1000).toFixed(1)}k。`
    : `[${sim.minute}分钟 · ${node.title}] 我方执行「${choice.label}」，敌方应对「${enemyChoice.label}」。${processNote}` +
      `${wTeam.tag}打出 ${winnerKills} 换 ${loserKills}（${outcomeTier === 'CRUSH' ? '大获全胜' : outcomeTier === 'WIN' ? '占得上风' : '势均力敌'}）。` +
      `${dualTrackText}。${objLogs.join('；')}。${soloSummary}${traitSummary}${mechSummary}${itemSummary}${barrelSummary}` +
      `当前经济差：${goldDiff >= 0 ? sim.teams.BLUE.tag : sim.teams.RED.tag} 领先 ${(Math.abs(goldDiff) / 1000).toFixed(1)}k。`;

  const bannerTitles = {
    FIRST_BLOOD: 'FIRST BLOOD · 第一滴血！',
    SOLO_KILL: 'SOLO KILL · 精准击杀！',
    PICK_OFF: 'PICK OFF · 完美抓单秒杀！',
    MACRO_TRADE: 'MACRO EXCHANGE · 跨图资源互换（零阵亡）！',
    PEACEFUL_FARM: 'PEACEFUL FARM · 稳健发育运营！',
    DOUBLE_KILL: 'DOUBLE KILL · 双杀！',
    TRIPLE_KILL: 'TRIPLE KILL · 三杀！',
    QUADRA_KILL: 'QUADRA KILL · 四杀！',
    PENTA_KILL: 'PENTAKILL · 五杀封神！',
    GODLIKE: 'GODLIKE · 超越神啦！',
    ACE: 'ACE · 团灭碾压！',
    BARON: 'BARON NASHOR · 纳什男爵易主！',
    DRAGON: 'DRAGON SLAIN · 关键小龙掌控！',
    TOWER: 'TURRET DESTROYED · 防御塔告破！',
  };

  // 子弹时间特写剧本构建
  const getSpells = (champId) => {
    const arr = spellsByChampId?.[champId];
    if (Array.isArray(arr) && arr.length >= 4) return arr;
    return [
      { key: 'Q', name: '核心输出技', icon: `${SPELL_CDN}SummonerDot.png` },
      { key: 'W', name: '位移强化技', icon: `${SPELL_CDN}SummonerHaste.png` },
      { key: 'E', name: '先手控制技', icon: `${SPELL_CDN}SummonerExhaust.png` },
      { key: 'R', name: '终极绝招', icon: `${SPELL_CDN}SummonerSmite.png` },
    ];
  };
  const FLASH_SPELL = { key: 'F', name: '闪现 · 极限拉扯', icon: `${SPELL_CDN}SummonerFlash.png` };

  const SLOT_PRESETS = {
    BLUE: {
      1: [{ x: 34, y: 52 }],
      2: [{ x: 34, y: 40 }, { x: 28, y: 64 }],
      3: [{ x: 36, y: 34 }, { x: 28, y: 52 }, { x: 34, y: 69 }],
      4: [{ x: 35, y: 30 }, { x: 27, y: 44 }, { x: 27, y: 60 }, { x: 36, y: 72 }],
      5: [{ x: 38, y: 28 }, { x: 30, y: 40 }, { x: 24, y: 52 }, { x: 30, y: 64 }, { x: 38, y: 74 }],
    },
    RED: {
      1: [{ x: 66, y: 48 }],
      2: [{ x: 66, y: 40 }, { x: 72, y: 64 }],
      3: [{ x: 64, y: 34 }, { x: 72, y: 52 }, { x: 66, y: 69 }],
      4: [{ x: 65, y: 30 }, { x: 73, y: 44 }, { x: 73, y: 60 }, { x: 64, y: 72 }],
      5: [{ x: 62, y: 28 }, { x: 70, y: 40 }, { x: 76, y: 52 }, { x: 70, y: 64 }, { x: 62, y: 74 }],
    },
  };

  const partnerRoleMap = { TOP: 'JUG', JUG: 'MID', MID: 'JUG', ADC: 'SUP', SUP: 'ADC' };
  const primaryRole = sim.userRole || 'MID';
  const partnerRole = partnerRoleMap[primaryRole] || 'JUG';

  const makeFighters = (team, count) => {
    const posArr = SLOT_PRESETS[team.players[0].side][count];
    const rolePriority = (p) => {
      if (p.role === primaryRole) return 3;
      if (count >= 2 && p.role === partnerRole) return 2;
      if (p.justKilled) return 1;
      return 0;
    };
    const sorted = [...team.players].sort(
      (a, b) => rolePriority(b) - rolePriority(a) || (b.isProtagonist ? 1 : 0) - (a.isProtagonist ? 1 : 0)
    );
    return sorted.slice(0, count).map((p, idx) => ({
      id: `${p.side}_${idx}`,
      role: p.role,
      fullName: p.fullName,
      champId: p.champId,
      champName: p.champName,
      champIcon: p.champIcon,
      isProtagonist: p.isProtagonist,
      side: p.side,
      aliveFinal: p.alive,
      spells: getSpells(p.champId),
      initX: posArr[idx].x,
      initY: posArr[idx].y,
    }));
  };

  const blueFighters = makeFighters(sim.teams.BLUE, blueCount);
  const redFighters = makeFighters(sim.teams.RED, redCount);
  const allFighters = [...blueFighters, ...redFighters];

  const wList = fightWinnerSide === 'BLUE' ? blueFighters : redFighters;
  const lList = fightWinnerSide === 'BLUE' ? redFighters : blueFighters;
  const w0 = wList[0];
  const w1 = wList[1] || wList[0];
  const w2 = wList[2] || null;
  const l0 = lList[0];
  const l1 = lList[1] || lList[0];
  const l2 = lList[2] || null;
  const dirToEnemy = fightWinnerSide === 'BLUE' ? 1 : -1;
  const clampX = (v) => Math.min(72, Math.max(24, Math.round(v)));
  const clampY = (v) => Math.min(68, Math.max(30, Math.round(v)));

  const snap = (overrides = {}) =>
    Object.fromEntries(
      allFighters.map((f) => [
        f.id,
        {
          x: f.initX,
          y: f.initY,
          hp: 100,
          alive: true,
          hit: false,
          lunge: false,
          flashGhost: null,
          dmg: 0,
          cast: null,
          ...(overrides[f.id] || {}),
        },
      ])
    );

  const f0 = snap();
  const w0OpenSkill = w0.spells[2] || w0.spells[0];
  const d1 = 320 + Math.round(rng() * 140);
  const ov1 = {
    [w0.id]: { x: clampX(w0.initX + dirToEnemy * 13), y: clampY(l0.initY - 2), lunge: true, cast: w0OpenSkill },
    [l0.id]: { hp: 66, hit: true, dmg: d1 },
  };
  wList.slice(2).forEach((wf) => { ov1[wf.id] = { x: clampX(wf.initX + dirToEnemy * 9), y: clampY(wf.initY - 3), lunge: true }; });
  lList.slice(2).forEach((lf) => { ov1[lf.id] = { x: clampX(lf.initX - dirToEnemy * 7), y: clampY(lf.initY - 3), hp: 85, hit: true, dmg: 185 }; });
  const f1 = snap(ov1);

  const lCounter = l1 !== l0 ? l1 : l0;
  const lCounterSkill = lCounter.spells[0] || lCounter.spells[3];
  const d2 = 290 + Math.round(rng() * 150);
  const l0FlashX = clampX(l0.initX + dirToEnemy * 8);
  const l0FlashY = clampY(l0.initY - 12);
  const ov2 = {
    [w0.id]: { x: clampX(w0.initX + dirToEnemy * 11), y: clampY(l0.initY), hp: 64, hit: true, dmg: d2 },
    [l0.id]: { x: l0FlashX, y: l0FlashY, hp: 66, flashGhost: { x: l0.initX, y: l0.initY }, cast: FLASH_SPELL },
  };
  if (l1 !== l0) ov2[l1.id] = { x: clampX(l1.initX - dirToEnemy * 12), y: clampY(w0.initY + 8), lunge: true, cast: lCounterSkill };
  wList.slice(2).forEach((wf) => { ov2[wf.id] = { x: clampX(wf.initX + dirToEnemy * 11), y: clampY(wf.initY + 2), hp: 76, hit: true, dmg: 210 }; });
  lList.slice(2).forEach((lf) => { ov2[lf.id] = { x: clampX(lf.initX - dirToEnemy * 10), y: clampY(lf.initY), hp: 72, lunge: true, cast: lf.spells[1] || lf.spells[0] }; });
  const f2 = snap(ov2);

  const wChase = w1 !== w0 ? w1 : w0;
  const wChaseSkill = wChase.spells[0] || wChase.spells[1];
  const d3 = 340 + Math.round(rng() * 150);
  const l0FleeX = clampX(l0FlashX + dirToEnemy * 6);
  const ov3 = {
    [w0.id]: { x: clampX(l0FleeX - dirToEnemy * 11), y: clampY(l0FlashY + 5), hp: 59, lunge: true },
    [l0.id]: { x: l0FleeX, y: l0FlashY, hp: 32, hit: true, dmg: d3 },
  };
  if (w1 !== w0) ov3[w1.id] = { x: clampX(l0FleeX - dirToEnemy * 14), y: clampY(l0FlashY - 12), hp: 82, lunge: true, cast: wChaseSkill };
  else ov3[w0.id].cast = wChaseSkill;
  if (l1 !== l0) ov3[l1.id] = { x: clampX(l1.initX - dirToEnemy * 4), y: clampY(l1.initY + 4), hp: 52, hit: true, dmg: 260 };
  wList.slice(2).forEach((wf) => { ov3[wf.id] = { x: clampX(wf.initX + dirToEnemy * 14), y: clampY(wf.initY - 6), hp: 70, lunge: true, cast: wf.spells[0] }; });
  lList.slice(2).forEach((lf) => { ov3[lf.id] = { x: clampX(lf.initX - dirToEnemy * 4), y: clampY(lf.initY + 5), hp: 44, hit: true, dmg: 280 }; });
  const f3 = snap(ov3);

  const w0Ult = w0.spells[3] || w0.spells[0];
  const d4 = 520 + Math.round(rng() * 260);
  const l1Dead = l1 !== l0 && (!l1.aliveFinal || outcomeTier === 'CRUSH');
  const ov4 = {
    [w0.id]: { x: clampX(l0FleeX - dirToEnemy * 9), y: clampY(l0FlashY + 3), hp: 54, lunge: true, cast: w0Ult },
    [l0.id]: { x: l0FleeX, y: l0FlashY, hp: 0, alive: false, hit: true, dmg: d4 },
  };
  if (w1 !== w0) ov4[w1.id] = { x: clampX(l0FleeX - dirToEnemy * 15), y: clampY(l0FlashY - 13), hp: 78 };
  if (l1 !== l0) ov4[l1.id] = { x: clampX(l1.initX), y: clampY(l1.initY + 4), hp: l1Dead ? 0 : 28, alive: !l1Dead, hit: l1Dead, dmg: l1Dead ? 480 : 0 };
  wList.slice(2).forEach((wf) => { ov4[wf.id] = { x: clampX(wf.initX + dirToEnemy * 16), y: clampY(wf.initY - 4), hp: 66 }; });
  lList.slice(2).forEach((lf) => {
    const dead = !lf.aliveFinal || outcomeTier === 'CRUSH';
    ov4[lf.id] = { x: clampX(lf.initX + dirToEnemy * 4), y: clampY(lf.initY + 6), hp: dead ? 0 : 24, alive: !dead, hit: true, dmg: dead ? 410 : 210 };
  });
  const f4 = snap(ov4);

  let frames;
  if (isMacroExchange) {
    // 全景沙盘推演剧本：10 人缩小头像在完整召唤师峡谷分路落位与跨图资源互换（绝不强行打假团战！）
    const macroSnap = (posFn) =>
      Object.fromEntries(
        allFighters.map((f, idx) => {
          const pos = posFn(f, idx);
          return [
            f.id,
            { x: pos.x, y: pos.y, hp: 100, alive: true, hit: false, lunge: false, flashGhost: null, dmg: 0, cast: null },
          ];
        })
      );

    const m0 = macroSnap((f) => LANE_SPOTS[f.side][f.role]);
    const getSideTarget = (side) => {
      const sideChoiceId = side === sim.userSide ? choice.id : enemyChoice.id;
      if (sideChoiceId === 'CONTEST_HERALD' || sideChoiceId === 'FORCE_BARON') return { x: 37.5, y: 33.5 }; // 精确锁定上河道先锋/大龙坑
      if (sideChoiceId === 'CONTEST_DRAGON') return { x: 66.5, y: 64.0 }; // 精确锁定元素小龙坑
      if (sideChoiceId === 'CROSS_MAP_TRADE') return { x: 74.0, y: 76.0 }; // 精确锁定下路边塔与小龙区
      if (sideChoiceId === 'DEFEND_SCALE') return side === 'BLUE' ? { x: 25.0, y: 74.0 } : { x: 75.0, y: 26.0 }; // 精确锁定高地门牙防线
      return null; // SAFE_FARM 留在各自对线位置
    };
    const m1 = macroSnap((f, idx) => {
      const tgt = getSideTarget(f.side);
      if (!tgt) return LANE_SPOTS[f.side][f.role];
      const angle = (idx % 5) * 1.25;
      return {
        x: Math.min(90, Math.max(10, Math.round(tgt.x + Math.cos(angle) * 5))),
        y: Math.min(90, Math.max(10, Math.round(tgt.y + Math.sin(angle) * 5))),
      };
    });
    const m2 = macroSnap((f, idx) => {
      const tgt = getSideTarget(f.side);
      if (!tgt) {
        const base = LANE_SPOTS[f.side][f.role];
        return { x: base.x + (f.side === 'BLUE' ? 2 : -2), y: base.y + (f.side === 'BLUE' ? -2 : 2) };
      }
      const angle = (idx % 5) * 1.25 + 0.5;
      return {
        x: Math.min(90, Math.max(10, Math.round(tgt.x + Math.cos(angle) * 3.5))),
        y: Math.min(90, Math.max(10, Math.round(tgt.y + Math.sin(angle) * 3.5))),
      };
    });

    frames = [
      { step: 0, delay: 0, beat: null, caption: `【${battleScaleLabel}】双方明确战术意图，各自开始转线落位，未爆发正面团战。`, states: m0 },
      { step: 1, delay: 950, beat: null, caption: `${objLogs[0] || '我方按计划集结目标区域推进资源'}！`, states: m1 },
      { step: 2, delay: 1950, beat: null, caption: `${objLogs.join('；')}（全程 0 阵亡，纯运营博弈！）`, states: m2 },
    ];
  } else {
    frames = [
      { step: 0, delay: 0, beat: null, caption: `【${battleScaleLabel}】双方在${focusSpot.label}遭遇，全员满血蓄势待发！`, states: f0 },
      { step: 1, delay: 750, beat: 'SKILL_HIT', caption: `${w0.fullName} 率先冲锋，施放 [${w0OpenSkill.key}] ${w0OpenSkill.name} 命中 ${l0.fullName}（-${d1}）！`, states: f1 },
      { step: 2, delay: 1700, beat: 'FLASH', caption: `${l0.fullName} 极限闪现拉开身位！${lCounter.fullName} 反手施放 [${lCounterSkill.key}] ${lCounterSkill.name} 回敬一击（-${d2}）！`, states: f2 },
      { step: 3, delay: 2650, beat: 'AUTO_CHASE', caption: `${l0.fullName} 残血后撤逃跑，${wChase.fullName} 贴脸追击接 [${wChaseSkill.key}] ${wChaseSkill.name} 与平A持续压血（-${d3}）！`, states: f3 },
      { step: 4, delay: 3600, beat: 'ULT_KILL', caption: `${w0.fullName} 施放终极技能 [${w0Ult.key}] ${w0Ult.name} 完成终结击杀（-${d4}）！${objLogs[0] || ''}`, states: f4 },
    ];
  }

  sim.lastSkirmish = {
    id: `${sim.nodeIndex}-${Date.now()}`,
    minute: sim.minute,
    title: node.title,
    isMacroExchange,
    areaLabel: isMacroExchange ? `全景召唤师峡谷 · ${battleScaleLabel}` : `${focusSpot.label} · ${battleScaleLabel}`,
    focusX: focusSpot.x,
    focusY: focusSpot.y,
    calloutType,
    headline: bannerTitles[calloutType] || '赛场激战！',
    subline: killLines[0] || objLogs[0] || '',
    objective: objLogs[0] || '',
    winnerSide: fightWinnerSide,
    objWinnerSide,
    dualTrack: { code: dualTrackCode, text: dualTrackText },
    championMechanics: allTriggeredMechs,
    playerTraits: filteredTriggeredTraits,
    voiceCallOutcome,
    barrelDragNote,
    itemEvents: itemEventLogs,
    userWonNode,
    outcomeTier,
    userGoldDelta,
    tacticDuel,
    processNote,
    soloKills,
    curveSummary: { user: userCurve, enemy: enemyCurve },
    fighters: allFighters,
    frames,
  };
  sim.lastBanner = sim.lastSkirmish;

  const cleanCustomWaveNote = String(customWaveNote || '').trim();
  const eventRecord = {
    nodeIndex: sim.nodeIndex,
    minute: sim.minute,
    title: node.title,
    userChoice: choice.label,
    enemyChoice: enemyChoice.label,
    customWaveNote: cleanCustomWaveNote,
    tacticDuel,
    processNote,
    soloKills,
    curveSummary: { user: userCurve, enemy: enemyCurve },
    battleScaleLabel,
    isMacroExchange,
    winnerSide: fightWinnerSide,
    objWinnerSide,
    dualTrack: { code: dualTrackCode, text: dualTrackText },
    championMechanics: allTriggeredMechs,
    playerTraits: filteredTriggeredTraits,
    voiceCallOutcome,
    barrelDragNote,
    laneSnapshot: Object.fromEntries(ROLES.map((r) => [r, { ...sim.laneStates[r] }])),
    itemEvents: itemEventLogs,
    userWonNode,
    outcomeTier,
    calloutType,
    kills: killLines,
    objectives: objLogs,
    goldDiff,
    userGoldDelta,
    summary: summaryText,
  };
  sim.events.push(eventRecord);
  sim.nodeIndex += 1;

  // 4. 弹性比赛节奏控制（1557 速通 / 29m 大龙一波 / Stage 5-6 50m 膀胱局 / 50 滴血守家 / 残血贪塔皮）
  const userGoldLead = sim.userSide === 'BLUE' ? goldDiff : -goldDiff;

  // (A) 第 2 阶段 17m 节点结束后：1557 极速平推窗口
  if (node.id === 'MID_2' && userGoldLead >= 4800 && (outcomeTier === 'CRUSH' || userGoldLead >= 6200)) {
    sim.pendingSpecialChoice = {
      type: 'SPEEDRUN_1557',
      leadSide: sim.userSide,
      title: '🔥 1557 极速平推窗口已开启！',
      desc: `我方在 ${sim.minute} 分钟已领先 ${(userGoldLead / 1000).toFixed(1)}k 经济并刚打赢一波碾压团！是否直接中推一波 17 分钟平掉主水晶，缔造 1557 级速通名场面？`,
      options: [
        { id: 'SPEEDRUN_PUSH', label: '🔥 1557 一波平推！（直接结束比赛）' },
        { id: 'SAFE_MACRO', label: '🛡️ 稳健运营（回城买装备，继续下一波）' },
      ],
    };
  } else if (!sim.isCoachWatchMode && node.id === 'EARLY_2' && userWonNode && rng() < 0.65) {
    sim.pendingSpecialChoice = {
      type: 'LOW_HP_RECALL',
      title: '⚔️ 击杀后残血抉择：贪一波线还是立刻回城？',
      desc: `刚打完前期关键碰撞，你目前残血但兵线正要进塔。${invState.hasControlWard ? '（身上有真眼，视野较安全）' : '（身上没带控制守卫，贪线有被敌方打野抓死风险！）'}`,
      options: [
        { id: 'SAFE_RECALL', label: '🏠 立刻回城补状态（可打开装备商店自由选购）' },
        { id: 'GREED_PLATE', label: sim.mechanics?.hasPlates ? '💰 残血贪线吃一层塔皮（高风险高回报）' : '💰 残血推完兵线磨塔血（高风险高回报）' },
      ],
    };
  }

  // 在进入 FINAL_2 (35m) 前动态校准其标题与目标：S10+ 若尚未出龙魂则改为「元素龙魂/听牌龙争夺」，绝不预告非法远古龙！
  if (node.id === 'FINAL_1' && sim.nodes[10]?.id === 'FINAL_2') {
    if (canElderDragonSpawn(sim)) {
      sim.nodes[10].title = '四阶段 ② · 远古巨龙视野决战';
      sim.nodes[10].objective = '远古巨龙斩杀增益';
    } else if (sim.mechanics?.hasDragonSoul) {
      sim.nodes[10].title = '四阶段 ② · 听牌龙与龙魂决胜团';
      sim.nodes[10].objective = '关键元素龙魂（未出龙魂前不刷新远古龙）';
    }
  }

  // (B) 第 3 阶段 29m 结束后超大优势，或第 4 阶段第 2 波（35m）碾压且领先方自身推塔≥7 且赢下该波团战：直接一波结束比赛！
  const leadSideNow = goldDiff >= 0 ? 'BLUE' : 'RED';
  const leadTowersNow = sim.teams[leadSideNow]?.towers || 0;
  const midStompEnd =
    (node.id === 'BARON_3' && Math.abs(goldDiff) >= 8500 && leadTowersNow >= 6 && fightWinnerSide === leadSideNow) ||
    (node.id === 'FINAL_2' && outcomeTier === 'CRUSH' && leadTowersNow >= 7 && fightWinnerSide === leadSideNow);

  // 决定性团灭/准团灭判定：38m+ 复活时间长达 50–65 秒，打出 4 换 1 及以上大胜直接一波终结，严禁强行拖入“连续守家加时”！
  const loserWaveDeathsNow = winnerKills;
  const winnerSurvivorsNow = Math.max(0, 5 - loserKills);
  const isDecisiveAcePushNow =
    !isMacroExchange &&
    ((loserWaveDeathsNow >= 4 && winnerSurvivorsNow >= 3) ||
      (loserWaveDeathsNow >= 5 && winnerSurvivorsNow >= 2) ||
      (outcomeTier === 'CRUSH' && (wTeam.towers || 0) >= 6));

  // (C) 第 4 阶段 38m 结束后：仅当未发生准团灭一波且局面胶着时，动态追加 Stage 5（45 分钟膀胱加时）
  if (node.id === 'FINAL_3' && sim.nodes.length === 12 && !isDecisiveAcePushNow && (Math.abs(goldDiff) <= 3200 || outcomeTier === 'EVEN')) {
    const ot1 = buildOvertimeNode(1, sim.mechanics);
    ot1.stageGroup = 4; ot1.stageName = '第五阶段 · 45m 膀胱加时'; ot1.subIndex = 1; ot1.subTotal = 1; ot1.isStageEnd = true;
    sim.nodes.push(ot1);
    if (eventRecord?.objLogs) {
      eventRecord.objLogs = eventRecord.objLogs.map((l) => l.replace(/赢下终极团战一波推平水晶|赢下决战直扑主水晶/g, '强攻高地遭极限防守，比赛拖入加时'));
    }
  }

  // (D) 第 5 阶段 45m 结束后：同样仅当未打出准团灭一波且仍未分胜负时，追加 Stage 6（52 分钟史诗大膀胱局）
  if (node.id === 'BLADDER_OVERTIME_1' && sim.nodes.length === 13 && !isDecisiveAcePushNow && (Math.abs(goldDiff) <= 2800 || outcomeTier === 'EVEN')) {
    sim.isBladderGame = true;
    sim.specialEnding = 'BLADDER_50M';
    const ot2 = buildOvertimeNode(2, sim.mechanics);
    ot2.stageGroup = 5; ot2.stageName = '第六阶段 · 52m 史诗膀胱局'; ot2.subIndex = 1; ot2.subTotal = 1; ot2.isStageEnd = true;
    sim.nodes.push(ot2);
    if (eventRecord?.objLogs) {
      eventRecord.objLogs = eventRecord.objLogs.map((l) => l.replace(/赢下终极团战一波推平水晶|赢下决战直扑主水晶/g, '双龙拉扯未分胜负，激战延入 52 分钟史诗膀胱局'));
    }
    const enemySideTmp = sim.userSide === 'BLUE' ? 'RED' : 'BLUE';
    const enemyTowers = sim.teams[enemySideTmp]?.towers || 0;
    const userTowers = sim.teams[sim.userSide]?.towers || 0;
    if (enemyTowers >= 6 && userTowers >= 5) {
      sim.pendingSpecialChoice = {
        type: 'NEXUS_50HP',
        title: '💥 基地 50 滴血生死一线！',
        desc: `比赛已拖入大后期膀胱局！敌方已推掉 ${enemyTowers} 座防御塔攻破高地门牙，带着超级兵强冲主水晶，基地血量骤降至最后 50 滴血！`,
        options: [
          { id: 'MIRACLE_DEFENSE', label: '🛡️ 绝境守家反杀一波翻盘！（50 滴血奇迹）' },
          { id: 'BASE_RACE_GAMBLE', label: '⚡ 孤注一掷 TP 换家偷基地！' },
        ],
      };
    }
  }

  if (midStompEnd) {
    sim.specialEnding = 'MID_STOMP';
    finalizeSim(sim, goldDiff >= 0 ? 'BLUE' : 'RED');
    sim.activeVoiceCall = null;
  } else if (sim.nodeIndex >= sim.nodes.length) {
    if (sim.isBladderGame && !sim.specialEnding) sim.specialEnding = 'BLADDER_50M';
    finalizeSim(sim, fightWinnerSide);
    sim.activeVoiceCall = null;
  } else {
    // 队内战术已统一时静音队友反向建议；常规模式下保留真实 Mic Check 队友报点（配合上方 ALIGNED 协同判定不再强行制造指挥分歧）
    sim.activeVoiceCall = sim.unifiedShotcall
      ? null
      : generateTeammateVoiceCall({
          sim,
          node: sim.nodes[sim.nodeIndex],
          rng: makeSeededRng(sim.rngState + sim.nodeIndex * 4211),
        });
  }

  return {
    ok: true,
    event: eventRecord,
    skirmish: sim.lastSkirmish,
    stageCompleted: Boolean(node.isStageEnd) && !sim.finished,
    completedStageGroup: stageGroup,
    completedStageName: node.stageName || node.title,
    pendingSpecialChoice: sim.pendingSpecialChoice,
    finished: sim.finished,
  };
}

function finalizeSim(sim, winnerSide) {
  sim.finished = true;
  sim.winner = winnerSide;
  const wTeam = sim.teams[winnerSide];
  const lSide = winnerSide === 'BLUE' ? 'RED' : 'BLUE';
  const lTeam = sim.teams[lSide];

  // LOL 物理守恒法则：拆毁基地水晶前至少必须先推平 1 条线（外塔+二塔+高地塔）+ 双门牙塔 = 至少 5 座塔（常规 30 分钟+ 对局至少 ≥7 座塔）；
  // 同时非 50 滴血极限换家局时，败方推塔数上限为 10 座（防止出现败方 11 塔胜方 4 塔的荒诞穿帮！）
  const prevWinTowers = Number(wTeam.towers) || 0;
  const minWinTowers = (sim.minute || 30) >= 30 ? 7 : 5;
  wTeam.towers = Math.min(11, Math.max(prevWinTowers, minWinTowers));
  if (wTeam.towers > prevWinTowers && Array.isArray(sim.events) && sim.events.length) {
    const lastEv = sim.events[sim.events.length - 1];
    if (Array.isArray(lastEv.objLogs)) {
      lastEv.objLogs.push(`🏰 借着对手大后期超长复活倒计时，${wTeam.tag} 顺势连拔剩余防线（共推平 ${wTeam.towers} 座防御塔）直取主水晶！`);
    }
  }
  if (sim.specialEnding !== 'NEXUS_50HP') {
    lTeam.towers = Math.min(10, lTeam.towers || 0);
  }

  let bestWinner = null;
  let bestWinScore = -1;
  let bestLoser = null;
  let bestLoseScore = -1;

  for (const side of ['BLUE', 'RED']) {
    const t = sim.teams[side];
    const tKills = Math.max(1, t.kills);
    const tDmg = Math.max(1, t.players.reduce((s, x) => s + (x.damage || 0), 0));
    const tTaken = Math.max(1, t.players.reduce((s, x) => s + (x.taken || 0), 0));
    const objControl = (t.dragons || 0) * 0.12 + (t.barons || 0) * 0.28 + (t.heralds || 0) * 0.1 + (t.grubs || 0) * 0.04;

    t.players.forEach((p) => {
      const kda = (p.k + p.a * 0.75) / Math.max(1, p.d);
      const kp = Math.min(100, Math.round(((p.k + p.a) / tKills) * 100));
      const dmgShare = Math.round(((p.damage || 0) / tDmg) * 100);
      const takenShare = Math.round(((p.taken || 0) / tTaken) * 100);
      const vis = p.vision || Math.round(sim.minute * (p.role === 'SUP' ? 2.2 : p.role === 'JUG' ? 1.3 : 0.8));
      p.kp = kp;
      p.dmgShare = dmgShare;
      p.takenShare = takenShare;
      p.vision = vis;

      const kdaScore = Math.min(3.4, kda * 0.42) + (p.d === 0 && (p.k + p.a) >= 5 ? 0.5 : 0);
      const kpScore = (kp / 100) * 2.2;
      const csPerMin = p.cs / Math.max(10, sim.minute || 25);
      const csScore = Math.min(1.6, csPerMin * 0.18);
      const dmgScore = Math.min(2.4, (dmgShare / 28) * 1.9);
      const tankScore = Math.min(2.0, (takenShare / 28) * 1.7);
      const visScore = Math.min(2.2, (vis / Math.max(20, (sim.minute || 25) * (p.role === 'SUP' ? 2.4 : 1.2))) * 1.6);
      const decBonus = Math.min(0.8, Number(p.decisionBonus) || 0);

      let rolePerf = 0;
      if (p.role === 'MID' || p.role === 'ADC') {
        rolePerf = kdaScore * 0.35 + dmgScore * 0.35 + csScore * 0.15 + kpScore * 0.15;
      } else if (p.role === 'JUG') {
        rolePerf = kpScore * 0.30 + kdaScore * 0.25 + (dmgScore + tankScore) * 0.15 + visScore * 0.15 + objControl * 0.45;
      } else if (p.role === 'TOP') {
        rolePerf = tankScore * 0.25 + dmgScore * 0.25 + csScore * 0.20 + kdaScore * 0.20 + kpScore * 0.10;
      } else {
        rolePerf = kpScore * 0.38 + visScore * 0.32 + kdaScore * 0.22 + tankScore * 0.08;
      }

      const lolBase = side === winnerSide ? 5.6 : 3.6;
      const isZeroDeathCarry = side !== winnerSide && p.d === 0 && (p.k + p.a) >= 2 && dmgShare >= 30;
      const heroicCarryBoost =
        side !== winnerSide && (kda >= 2.0 || isZeroDeathCarry || (dmgShare >= 28 && p.k >= 3 && p.d <= 4)) && (dmgShare >= 24 || (p.k >= 4 && p.d <= 3))
          ? Math.min(1.75, Math.max(isZeroDeathCarry ? 1.25 : 0.35, (kda - 1.6) * 0.32 + Math.max(0, dmgShare - 22) * 0.06))
          : 0;
      const lolRating = Math.min(10.0, Math.max(2.0, Number((lolBase + rolePerf * 1.45 + decBonus + heroicCarryBoost - Math.max(0, p.d - 4) * 0.22).toFixed(1))));
      p.lolRating = lolRating;

      if (side === winnerSide) {
        p.rating = Math.min(10.0, Math.max(6.2, lolRating));
        if (lolRating > bestWinScore) {
          bestWinScore = lolRating;
          bestWinner = p;
        }
      } else {
        const deathPenalty = Math.max(0, p.d - 2) * 0.32;
        const maxLoserComm = heroicCarryBoost >= 0.8 ? 8.5 : 7.6;
        p.rating = Math.min(maxLoserComm, Math.max(1.1, Number((2.2 + Math.min(5.2, kda * 0.62) + (kp - 50) * 0.016 + heroicCarryBoost * 0.6 - deathPenalty).toFixed(1))));
        if (lolRating > bestLoseScore) {
          bestLoseScore = lolRating;
          bestLoser = p;
        }
      }
    });
  }

  sim.mvp = bestWinner
    ? {
        side: winnerSide,
        teamTag: wTeam.tag,
        ign: bestWinner.ign,
        fullName: bestWinner.fullName,
        roleCn: bestWinner.roleCn,
        champId: bestWinner.champId,
        champName: bestWinner.champName,
        kda: `${bestWinner.k}/${bestWinner.d}/${bestWinner.a}`,
        kp: bestWinner.kp,
        dmgShare: bestWinner.dmgShare,
        vision: bestWinner.vision,
        damage: bestWinner.damage,
        rating: bestWinner.lolRating,
      }
    : null;

  sim.svp = bestLoser
    ? {
        side: lSide,
        teamTag: lTeam.tag,
        ign: bestLoser.ign,
        fullName: bestLoser.fullName,
        roleCn: bestLoser.roleCn,
        champId: bestLoser.champId,
        champName: bestLoser.champName,
        kda: `${bestLoser.k}/${bestLoser.d}/${bestLoser.a}`,
        kp: bestLoser.kp,
        dmgShare: bestLoser.dmgShare,
        vision: bestLoser.vision,
        damage: bestLoser.damage,
        rating: bestLoser.lolRating,
      }
    : null;
}
