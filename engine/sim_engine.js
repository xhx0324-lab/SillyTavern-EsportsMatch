/**
 * 局内半自动策略比赛模拟引擎 V4.0
 * 升级点：
 * - 对照真实小地图截图逐座像素级校准 22 座防御塔、三路对线与大小龙坑精确坐标
 * - 新增「极限反应 · 子弹时间局部地形特写剧本 skirmishScene」：
 *   锁定交战区域中心 (focusX, focusY) 自动局部放大地图，记录闪现位移前后坐标、真实技能图标、
 *   指向单目标/多目标的技能弹道与伤害/控制效果！
 */

import { ROLES, ROLE_CN, calcOvr } from './match_rules.js';
import { computePlayerItems, detectTeamCombos, evaluateTeamTacticalBonus } from './tactics_engine.js';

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

// 像素级校准后的 22 座召唤师峡谷防御塔百分比坐标（严格贴合实景石座塔基）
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

// 精准校准后的各路对线站位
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
  TOP_LANE: { x: 21.0, y: 22.0, label: '上路河道与外塔' },
  BARON: { x: 38.5, y: 34.0, label: '纳什男爵坑与上河道' },
  MID_CLASH: { x: 49.5, y: 49.5, label: '中路核心交锋区' },
  DRAGON: { x: 66.5, y: 64.0, label: '小龙坑与下河道' },
  BLUE_HIGH: { x: 26.0, y: 72.0, label: '蓝方高地门牙防线' },
  RED_HIGH: { x: 73.0, y: 27.0, label: '红方高地门牙防线' },
};

const SKILL_PROFILES = {
  engage: [
    { key: 'R', name: '闪现大招强开', icon: `${SPELL_CDN}SummonerFlash.png`, aoe: true, effect: '击飞控场', flash: true },
    { key: 'E', name: '海克斯先手留人', icon: `${SPELL_CDN}SummonerExhaust.png`, aoe: false, effect: '定身减速', flash: false },
  ],
  assassin: [
    { key: 'R', name: '闪现瞬秒连招', icon: `${SPELL_CDN}SummonerDot.png`, aoe: false, effect: '爆发斩杀', flash: true },
    { key: 'Q', name: '绕后突进收割', icon: `${SPELL_CDN}SummonerFlash.png`, aoe: false, effect: '致命暴击', flash: true },
  ],
  hypercarry: [
    { key: 'R', name: '极限走A拉满输出', icon: `${SPELL_CDN}SummonerBarrier.png`, aoe: true, effect: '暴击穿甲', flash: false },
    { key: 'F', name: '极限闪现躲致命控', icon: `${SPELL_CDN}SummonerFlash.png`, aoe: false, effect: '极限拉扯', flash: true },
  ],
  poke: [
    { key: 'Q', name: '超远狙击精准命中', icon: `${SPELL_CDN}SummonerBoost.png`, aoe: true, effect: '远程消耗', flash: false },
    { key: 'R', name: '全技能火力倾泻', icon: `${SPELL_CDN}SummonerDot.png`, aoe: true, effect: '范围爆破', flash: false },
  ],
  bruiser: [
    { key: 'R', name: 'TP绕后冲阵斩杀', icon: `${SPELL_CDN}SummonerTeleport.png`, aoe: true, effect: '破甲重创', flash: true },
    { key: 'Q', name: '一打二极限反杀', icon: `${SPELL_CDN}SummonerHaste.png`, aoe: false, effect: '吸血反打', flash: false },
  ],
  balanced: [
    { key: 'R', name: '完美技能链衔接', icon: `${SPELL_CDN}SummonerFlash.png`, aoe: true, effect: '团控爆发', flash: true },
    { key: 'F', name: '关键惩戒/技能锁杀', icon: `${SPELL_CDN}SummonerSmite.png`, aoe: false, effect: '精准斩杀', flash: false },
  ],
};

export function buildMatchNodes(mechanics) {
  return [
    {
      id: 'EARLY_LANE',
      minute: 7,
      title: '前期对线与首轮节奏',
      objective: mechanics.hasGrubs ? '第一波虚空巢虫 / 首条小龙' : '首条小龙与河道视野',
      choices: [
        { id: 'AGGRESSIVE_LANE', label: '强压换血寻单杀', desc: '拼进攻与操作，力争打出一血或逼闪压刀，高风险高回报', mods: { 进攻: 7, 操作: 5, 反应: 3, 防守: -4 }, variance: 1.3 },
        { id: 'JUNGLE_OBJECTIVE', label: '联动打野控资源', desc: '拼支援与意识，放弃部分兵线优先控河道与首轮野区资源', mods: { 支援: 8, 意识: 6, 沟通: 4, 发育: -3 }, variance: 1.0 },
        { id: 'SAFE_FARM', label: '稳健发育避战止损', desc: '拼发育与防守，控线防 Gank，保证核心经济不掉队', mods: { 发育: 7, 防守: 7, 意识: 3, 进攻: -4 }, variance: 0.7 },
      ],
    },
    {
      id: 'PLATES_HERALD',
      minute: 13,
      title: mechanics.hasPlates ? '镀层争夺与峡谷先锋' : mechanics.hasHerald ? '峡谷先锋与外塔争夺' : '外塔推进与中期转线',
      objective: mechanics.hasHerald ? (mechanics.hasPlates ? '峡谷先锋与一血塔' : '峡谷先锋与外塔推进') : '外塔推进与第二条小龙',
      choices: [
        {
          id: 'CONTEST_HERALD',
          label: mechanics.hasHerald ? '全员集结强接先锋团' : '全员集结抱团推外塔',
          desc: mechanics.hasHerald
            ? (mechanics.hasPlates ? '拼团战与沟通，争夺先锋撞一塔拿一血塔' : '拼团战与沟通，争夺峡谷先锋推进外塔')
            : '拼团战与沟通，提前抱团强推外塔并接小龙团',
          mods: { 团战: 7, 沟通: 6, 支援: 4, 发育: -3 },
          variance: 1.25,
        },
        {
          id: 'CROSS_MAP_TRADE',
          label: '跨图换资源推边塔',
          desc: mechanics.hasPlates
            ? '拼意识与发育，避开对手强势期，换取另一侧镀层与小龙'
            : '拼意识与发育，避开对手强势期，换取另一侧外塔与小龙',
          mods: { 意识: 8, 发育: 6, 适应: 4, 团战: -2 },
          variance: 0.85,
        },
        { id: 'DIVE_SIDELANE', label: '越塔强杀滚雪球', desc: '拼进攻与操作，四包二或中野越塔彻底打穿一路', mods: { 进攻: 8, 操作: 6, 防守: -5 }, variance: 1.4 },
      ],
    },
    {
      id: 'MID_ROTATION',
      minute: 19,
      title: mechanics.hasDragonSoul ? '中期运营与听牌龙争夺' : '中期运营与小龙团战',
      objective: mechanics.hasDragonSoul ? '听牌小龙与中一塔' : '小龙控制权与中一塔视野压制',
      choices: [
        { id: 'SETUP_VISION_TRAP', label: '提前布控龙坑视野埋伏', desc: '拼意识与支援，抓对手探视野落单减员', mods: { 意识: 9, 支援: 5, 沟通: 4, 发育: -2 }, variance: 1.15 },
        { id: 'FRONT_TO_BACK', label: '正面阵型拉扯打团', desc: '拼团战与操作，正面 5v5 凭硬实力决胜负', mods: { 团战: 8, 操作: 5, 反应: 4 }, variance: 1.2 },
        { id: 'SPLIT_PUSH', label: '1-3-1 / 4-1 边线拉扯', desc: '拼发育与适应，用兵线压力迫使对手疲于奔命', mods: { 发育: 7, 适应: 7, 进攻: 3, 团战: -3 }, variance: 0.9 },
      ],
    },
    {
      id: 'BARON_ATAKHAN',
      minute: 24,
      title: mechanics.hasAtakhan ? '厄塔汗刷新与大龙视野博弈' : '大龙逼团与中后期转折',
      objective: mechanics.hasAtakhan ? '厄塔汗增益 / 首条纳什男爵' : '首条纳什男爵',
      choices: [
        { id: 'FORCE_BARON', label: '果断 Rush 大龙 / 逼团接战', desc: '拼团战与沟通，利用视野差强行打开突破口', mods: { 团战: 7, 沟通: 7, 反应: 4, 防守: -4 }, variance: 1.35 },
        { id: 'PICK_OFF', label: '绕后抓单寻找击杀窗口', desc: '拼操作与进攻，先秒对方核心再转资源', mods: { 操作: 8, 进攻: 6, 反应: 5, 沟通: -2 }, variance: 1.3 },
        { id: 'DEFEND_SCALE', label: '守线放资源拖后期发力', desc: '拼防守与发育，守住高地等待核心装备成型', mods: { 防守: 8, 发育: 6, 适应: 4, 进攻: -3 }, variance: 0.8 },
      ],
    },
    {
      id: 'SOUL_HIGHGROUND',
      minute: 29,
      title: mechanics.hasDragonSoul ? '龙魂决战与高地攻防' : '大龙推进与高地攻防',
      objective: mechanics.hasDragonSoul ? '龙魂 / 高地水晶' : '高地防御塔与水晶',
      choices: [
        { id: 'ALL_IN_ENGAGE', label: '果断开团一战定乾坤', desc: '拼团战与反应，寻找完美开团角度一波终结', mods: { 团战: 9, 反应: 6, 操作: 4, 防守: -3 }, variance: 1.35 },
        { id: 'POKE_SIEGE', label: '拉扯消耗磨掉高地塔', desc: '拼沟通与意识，不给对手强开机会稳步蚕食', mods: { 沟通: 7, 意识: 7, 防守: 4 }, variance: 0.95 },
        { id: 'BASE_RACE', label: 'TP 绕后偷家 / 兵线牵制', desc: '拼适应与支援，奇兵突袭打乱对手阵脚', mods: { 适应: 9, 支援: 7, 进攻: 4, 团战: -4 }, variance: 1.45 },
      ],
    },
    {
      id: 'ELDER_FINAL',
      minute: 35,
      title: mechanics.hasElderDragon ? '远古巨龙终极决战' : '终极团战与基地水晶',
      objective: mechanics.hasElderDragon ? '远古巨龙与基地水晶' : '基地水晶',
      choices: [
        { id: 'CLUTCH_TEAMFIGHT', label: '背水一战 · 拼极限操作', desc: '全员孤注一掷，操作与反应拉满决定胜负', mods: { 操作: 9, 反应: 8, 团战: 6 }, variance: 1.4 },
        { id: 'SMITE_OBJECTIVE', label: '卡位控龙 · 稳拿终极资源', desc: '拼意识与沟通，保打野惩戒控下终极资源', mods: { 意识: 8, 沟通: 8, 防守: 4 }, variance: 1.05 },
        { id: 'COUNTER_ENGAGE', label: '后手反打 · 保护核心输出', desc: '拼防守与团战，引诱对手先手脱节后反杀', mods: { 防守: 8, 团战: 8, 适应: 4 }, variance: 1.0 },
      ],
    },
  ];
}

function makeSeededRng(seed) {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export function createSimState({
  matchMeta,
  mechanics,
  bluePlayers,
  redPlayers,
  userSide = 'BLUE',
  userRole = 'MID',
  opChampIds = [],
  loadouts = { BLUE: {}, RED: {} },
  seed = Date.now(),
}) {
  const initRoster = (arr, side, tag) =>
    ROLES.map((role, idx) => {
      const p = arr[idx] || {};
      const ability = p.ability || {};
      const ovr = p.ovr || calcOvr(ability, role);
      const ign = p.ign || `${role}`;
      const spot = LANE_SPOTS[side][role];
      return {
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
        proficiency: Number(p.proficiency) || 80,
        clutchBonus: Number(p.clutchBonus) || 0,
        condition: Number(p.condition) || 90,
        ability,
        ovr,
        k: 0,
        d: 0,
        a: 0,
        streak: 0,
        cs: 0,
        gold: 500,
        items: computePlayerItems({ ...p, gold: 500 }, mechanics.seasonNum),
        damage: 0,
        taken: 0,
        vision: 0,
        decisionBonus: 0,
        x: spot.x,
        y: spot.y,
        alive: true,
        justKilled: false,
      };
    });

  const blueTag = matchMeta.blueTag || 'BLUE';
  const redTag = matchMeta.redTag || 'RED';

  return {
    matchMeta,
    mechanics,
    opChampIds,
    loadouts,
    mapAsset: resolveRiftMapAsset(mechanics.seasonNum),
    userSide,
    userRole,
    nodes: buildMatchNodes(mechanics),
    nodeIndex: 0,
    finished: false,
    winner: null,
    mvp: null,
    svp: null,
    lastTacticDuel: null,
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
        atakhan: 0,
        gold: 2500,
        players: initRoster(bluePlayers, 'BLUE', blueTag),
      },
      RED: {
        tag: redTag,
        kills: 0,
        towers: 0,
        dragons: 0,
        heralds: 0,
        grubs: 0,
        barons: 0,
        atakhan: 0,
        gold: 2500,
        players: initRoster(redPlayers, 'RED', redTag),
      },
    },
    goldTimeline: [{ minute: 0, diff: 0 }],
    events: [],
    lastBanner: null,
    lastSkirmish: null,
  };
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

function teamEffectivePower(team, mods = {}, nodeIndex = 0) {
  let sum = 0;
  let superstarBonus = 0;
  for (const p of team.players) {
    const stateFactor = 0.85 + 0.15 * (p.condition / 100);
    const profFactor = getProficiencyFactor(p.proficiency);
    let modBonus = 0;
    for (const [dim, delta] of Object.entries(mods)) {
      const baseVal = Number(p.ability?.[dim]) || p.ovr;
      modBonus += (baseVal / 100) * delta;
    }
    const clutchEdge = nodeIndex >= 3 && p.clutchBonus ? Number(p.clutchBonus) * 18 : 0;
    const goldEdge = Math.max(-6, Math.min(8, (p.gold - 3000) / 1800));
    sum += p.ovr * stateFactor * profFactor + modBonus + clutchEdge + goldEdge;
    // 超级巨星 / 无敌流单核统治力：94+ OVR 开始产生额外单核托底，99-100 无敌流实现真正降维打击
    if (p.ovr >= 94) {
      superstarBonus += Math.pow(p.ovr - 93, 1.45) * (p.isProtagonist ? 1.65 : 0.65);
    }
  }
  return sum / 5 + superstarBonus;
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

// 6 节点战术克制链（剪刀石头布博弈：克制 +6.5 战力，被反制 -5.5 战力，让临场指挥真正能以弱胜强）
const TACTIC_COUNTER_MAP = {
  AGGRESSIVE_LANE: 'SAFE_FARM',
  JUNGLE_OBJECTIVE: 'AGGRESSIVE_LANE',
  SAFE_FARM: 'JUNGLE_OBJECTIVE',
  DIVE_SIDELANE: 'CROSS_MAP_TRADE',
  CONTEST_HERALD: 'DIVE_SIDELANE',
  CROSS_MAP_TRADE: 'CONTEST_HERALD',
  SETUP_VISION_TRAP: 'FRONT_TO_BACK',
  SPLIT_PUSH: 'SETUP_VISION_TRAP',
  FRONT_TO_BACK: 'SPLIT_PUSH',
  PICK_OFF: 'DEFEND_SCALE',
  FORCE_BARON: 'PICK_OFF',
  DEFEND_SCALE: 'FORCE_BARON',
  ALL_IN_ENGAGE: 'POKE_SIEGE',
  POKE_SIEGE: 'BASE_RACE',
  BASE_RACE: 'ALL_IN_ENGAGE',
  CLUTCH_TEAMFIGHT: 'SMITE_OBJECTIVE',
  COUNTER_ENGAGE: 'CLUTCH_TEAMFIGHT',
  SMITE_OBJECTIVE: 'COUNTER_ENGAGE',
};

const COMBAT_CHOICES = new Set(['AGGRESSIVE_LANE', 'DIVE_SIDELANE', 'FRONT_TO_BACK', 'PICK_OFF', 'ALL_IN_ENGAGE', 'CLUTCH_TEAMFIGHT']);
const MACRO_CHOICES = new Set(['SAFE_FARM', 'CROSS_MAP_TRADE', 'SPLIT_PUSH', 'DEFEND_SCALE', 'POKE_SIEGE', 'BASE_RACE']);
const VISION_CHOICES = new Set(['JUNGLE_OBJECTIVE', 'CONTEST_HERALD', 'SETUP_VISION_TRAP', 'FORCE_BARON', 'SMITE_OBJECTIVE', 'COUNTER_ENGAGE']);

function evaluateTacticDuel(userChoice, enemyChoice) {
  if (!userChoice || !enemyChoice) {
    return { verdict: 'EVEN', bonus: 0, summary: '双方战术正面碰撞（均势博弈）' };
  }
  if (TACTIC_COUNTER_MAP[userChoice.id] === enemyChoice.id) {
    return {
      verdict: 'COUNTER',
      bonus: 6.5,
      userChoiceLabel: userChoice.label,
      enemyChoiceLabel: enemyChoice.label,
      summary: `🎯 战术克制！我方【${userChoice.label}】完克敌方【${enemyChoice.label}】（+6.5 战力）`,
    };
  }
  if (TACTIC_COUNTER_MAP[enemyChoice.id] === userChoice.id) {
    return {
      verdict: 'COUNTERED',
      bonus: -5.5,
      userChoiceLabel: userChoice.label,
      enemyChoiceLabel: enemyChoice.label,
      summary: `⚠️ 战术被反制！敌方【${enemyChoice.label}】克制我方【${userChoice.label}】（-5.5 战力）`,
    };
  }
  return {
    verdict: 'EVEN',
    bonus: 0,
    userChoiceLabel: userChoice.label,
    enemyChoiceLabel: enemyChoice.label,
    summary: `⚔️ 战术对撞：我方【${userChoice.label}】 vs 敌方【${enemyChoice.label}】（硬实力对决）`,
  };
}

export function stepSimNode(sim, choiceId, spellsByChampId = {}) {
  if (sim.finished || sim.nodeIndex >= sim.nodes.length) {
    return { ok: false, reason: '比赛已结束' };
  }
  const node = sim.nodes[sim.nodeIndex];
  const choice = node.choices.find((c) => c.id === choiceId) || node.choices[0];
  const rng = makeSeededRng(sim.rngState + sim.nodeIndex * 7919);
  sim.rngState = (sim.rngState + 104729) >>> 0;

  const userTeam = sim.teams[sim.userSide];
  const enemySide = sim.userSide === 'BLUE' ? 'RED' : 'BLUE';
  const enemyTeam = sim.teams[enemySide];
  const enemyChoice = node.choices[Math.floor(rng() * node.choices.length)];

  const userTactic = evaluateTeamTacticalBonus({
    team: userTeam,
    nodeIndex: sim.nodeIndex,
    choiceId: choice.id,
    opChampIds: sim.opChampIds,
    loadouts: sim.loadouts?.[sim.userSide] || {},
    seasonNum: sim.mechanics?.seasonNum,
  });
  const enemyTactic = evaluateTeamTacticalBonus({
    team: enemyTeam,
    nodeIndex: sim.nodeIndex,
    choiceId: enemyChoice.id,
    opChampIds: sim.opChampIds,
    loadouts: sim.loadouts?.[enemySide] || {},
    seasonNum: sim.mechanics?.seasonNum,
  });

  const tacticDuel = evaluateTacticDuel(choice, enemyChoice);
  sim.lastTacticDuel = tacticDuel;
  const userProtag = userTeam.players.find((p) => p.isProtagonist);
  const isInvincibleProtag = Boolean(userProtag && userProtag.ovr >= 97);
  const userPower = teamEffectivePower(userTeam, choice.mods, sim.nodeIndex) + userTactic.bonus + tacticDuel.bonus;
  const enemyPower = teamEffectivePower(enemyTeam, enemyChoice.mods, sim.nodeIndex) + enemyTactic.bonus;
  let roll = (rng() - 0.5) * 14 * (choice.variance || 1.0);
  if (isInvincibleProtag && roll < 0) roll *= 0.2;
  const diff = userPower - enemyPower + roll;

  // 若我方靠战术克制赢下该节点，给主角与核心执行者记入关键决策评分加成
  if (tacticDuel.verdict === 'COUNTER' && diff >= 0) {
    if (userProtag) userProtag.decisionBonus = (userProtag.decisionBonus || 0) + 0.35;
    const jg = userTeam.players.find((p) => p.role === 'JUG');
    const sup = userTeam.players.find((p) => p.role === 'SUP');
    if (VISION_CHOICES.has(choice.id)) {
      if (jg) jg.decisionBonus = (jg.decisionBonus || 0) + 0.25;
      if (sup) sup.decisionBonus = (sup.decisionBonus || 0) + 0.3;
    }
  }

  const roundWinnerSide = diff >= 0 ? sim.userSide : enemySide;
  const roundLoserSide = roundWinnerSide === 'BLUE' ? 'RED' : 'BLUE';
  const wTeam = sim.teams[roundWinnerSide];
  const lTeam = sim.teams[roundLoserSide];

  const absDiff = Math.abs(diff);
  const outcomeTier = absDiff >= 9 ? 'CRUSH' : absDiff >= 3.5 ? 'WIN' : 'EVEN';
  const prevMin = sim.minute;
  const prevGoldDiff = sim.teams.BLUE.gold - sim.teams.RED.gold;
  sim.minute = node.minute;
  const deltaMin = Math.max(4, sim.minute - prevMin);
  const isFirstBloodRound = sim.teams.BLUE.kills === 0 && sim.teams.RED.kills === 0;

  for (const side of ['BLUE', 'RED']) {
    const t = sim.teams[side];
    const isWin = side === roundWinnerSide;
    const sideChoice = side === sim.userSide ? choice : enemyChoice;
    const isMacro = MACRO_CHOICES.has(sideChoice?.id);
    const isCombat = COMBAT_CHOICES.has(sideChoice?.id);
    const isVision = VISION_CHOICES.has(sideChoice?.id);
    t.players.forEach((p) => {
      const csRate = p.role === 'SUP' ? 1.4 : p.role === 'JUG' ? 6.2 : 8.4;
      const macroMult = isMacro ? 1.18 : 1.0;
      const combatMult = isCombat ? 1.16 : 1.0;
      const gainCs = Math.round(deltaMin * csRate * macroMult * (isWin ? 1.06 : 0.94) + (rng() - 0.4) * 6);
      p.cs += Math.max(2, gainCs);
      p.gold += Math.round(deltaMin * (isMacro ? 142 : 125) + gainCs * (p.role === 'SUP' ? 28 : 22));
      p.damage += Math.round(deltaMin * (p.role === 'SUP' ? 320 : 620) * combatMult * (isWin ? 1.15 : 0.92));
      p.taken += Math.round(deltaMin * (p.champArchetype === 'engage' || p.role === 'TOP' ? 880 : 520) * combatMult);
      const baseVisRate = p.role === 'SUP' ? 2.5 : p.role === 'JUG' ? 1.45 : 0.85;
      const awFactor = 0.8 + ((Number(p.ability?.意识) || p.ovr) / 100) * 0.4;
      const visMult = isVision ? 1.38 : 1.0;
      p.vision = (p.vision || 0) + Math.max(2, Math.round(deltaMin * baseVisRate * awFactor * visMult * (isWin ? 1.08 : 0.95)));
      p.alive = true;
      p.justKilled = false;
    });
  }

  const combatShift = COMBAT_CHOICES.has(choice.id) ? 1 : MACRO_CHOICES.has(choice.id) ? -1 : 0;
  const winnerKills = Math.max(1, (outcomeTier === 'CRUSH' ? (isInvincibleProtag && roundWinnerSide === sim.userSide ? 5 : 4) : outcomeTier === 'WIN' ? 3 : 2) + (combatShift > 0 ? 1 : 0));
  const loserKills = Math.max(0, (outcomeTier === 'CRUSH' ? (isInvincibleProtag && roundWinnerSide === sim.userSide ? 0 : 1) : outcomeTier === 'WIN' ? 1 : 2) + (combatShift < 0 ? -1 : 0));

  const killLines = [];
  const killCountByPlayer = new Map();
  let highlightKiller = null;

  const registerKills = (atkTeam, defTeam, count, recordHighlight) => {
    for (let i = 0; i < count; i++) {
      const killerPool = atkTeam.players.filter((p) => p.role !== 'SUP');
      const useMomentum = i > 0 && highlightKiller && atkTeam === wTeam && (highlightKiller.isProtagonist || highlightKiller.ovr >= 88) && rng() < 0.22;
      const killer = useMomentum
        ? highlightKiller
        : pickWeightedPlayer(
            killerPool.length ? killerPool : atkTeam.players,
            (p) => {
              const carryStat = ((Number(p.ability?.进攻) || p.ovr) + (Number(p.ability?.操作) || p.ovr)) / 2;
              let w = Math.pow(Math.max(1, (p.ovr - 68) / 8), 2.5) * (0.55 + carryStat / 120);
              if (p.role === 'MID' || p.role === 'ADC') w *= 1.15;
              if (p.isProtagonist) w *= p.ovr >= 97 ? 4.2 : 1.55;
              return w;
            },
            rng
          ) || atkTeam.players[0];
      const aliveDefs = defTeam.players.filter((p) => p.alive);
      const victimPool = aliveDefs.length ? aliveDefs : defTeam.players;
      const victim = pickWeightedPlayer(
        victimPool,
        (p) => {
          const survStat = ((Number(p.ability?.防守) || p.ovr) + (Number(p.ability?.意识) || p.ovr)) / 2;
          let w = Math.pow(Math.max(0.45, (108 - (p.ovr * 0.7 + survStat * 0.3)) / 14), 2.2);
          if (p.role === 'SUP' || p.champArchetype === 'engage') w *= 1.25;
          if (p.isProtagonist) w *= p.ovr >= 97 ? 0.05 : p.ovr >= 90 ? 0.6 : 0.85;
          return w;
        },
        rng
      ) || victimPool[0];

      killer.k += 1;
      killer.streak += 1;
      killer.gold += 350;
      killer.damage += 1200 + Math.round(rng() * 800);
      killer.justKilled = true;
      victim.d += 1;
      victim.streak = 0;
      victim.taken += 1500 + Math.round(rng() * 700);
      victim.alive = false;
      atkTeam.kills += 1;

      killCountByPlayer.set(killer, (killCountByPlayer.get(killer) || 0) + 1);
      if (recordHighlight && !highlightKiller) highlightKiller = killer;

      const assistants = atkTeam.players
        .filter((p) => p !== killer)
        .sort(() => rng() - 0.5)
        .slice(0, Math.min(3, 1 + Math.floor(rng() * 3)));
      assistants.forEach((ap) => {
        ap.a += 1;
        ap.gold += 150;
        ap.damage += 450;
      });
      killLines.push(`${killer.fullName}(${killer.champName}) 击杀 ${victim.fullName}(${victim.champName})`);
    }
  };

  registerKills(wTeam, lTeam, winnerKills, true);
  registerKills(lTeam, wTeam, loserKills, false);

  let maxMulti = 1;
  let godlikeHit = false;
  for (const [pl, cnt] of killCountByPlayer.entries()) {
    if (cnt > maxMulti) maxMulti = cnt;
    if (pl.streak >= 7) godlikeHit = true;
  }

  let calloutType = 'DOUBLE_KILL';
  if (isFirstBloodRound) calloutType = 'FIRST_BLOOD';
  else if (maxMulti >= 5) calloutType = 'PENTA_KILL';
  else if (maxMulti === 4) calloutType = 'QUADRA_KILL';
  else if (maxMulti === 3) calloutType = 'TRIPLE_KILL';
  else if (godlikeHit) calloutType = 'GODLIKE';
  else if (outcomeTier === 'CRUSH') calloutType = 'ACE';

  // 确定本节点焦点地形（用于全景坐标 + 真实峡谷局部放大镜头）
  let focusSpot = OBJECTIVE_SPOTS.MID_CLASH;
  if (sim.nodeIndex === 0) {
    if (sim.userRole === 'MID') focusSpot = { x: 50, y: 50, label: '中路核心对线区' };
    else if (sim.userRole === 'TOP') focusSpot = OBJECTIVE_SPOTS.TOP_LANE;
    else if (sim.userRole === 'ADC' || sim.userRole === 'SUP') focusSpot = { x: 75, y: 76, label: '下路核心对线区' };
    else focusSpot = { x: 44, y: 44, label: '河道野区遭遇点' };
  } else if (sim.nodeIndex === 1) focusSpot = OBJECTIVE_SPOTS.BARON;
  else if (sim.nodeIndex === 2) focusSpot = OBJECTIVE_SPOTS.DRAGON;
  else if (sim.nodeIndex === 3) focusSpot = OBJECTIVE_SPOTS.BARON;
  else if (sim.nodeIndex === 4) focusSpot = roundWinnerSide === 'BLUE' ? OBJECTIVE_SPOTS.RED_HIGH : OBJECTIVE_SPOTS.BLUE_HIGH;
  else focusSpot = OBJECTIVE_SPOTS.MID_CLASH;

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

  const objLogs = [];
  if (sim.nodeIndex === 0) {
    if (sim.mechanics.hasGrubs) {
      const g = outcomeTier === 'EVEN' ? 2 : 3;
      wTeam.grubs += g;
      objLogs.push(`${wTeam.tag} 控下 ${g} 只虚空巢虫`);
    } else {
      wTeam.dragons += 1;
      objLogs.push(`${wTeam.tag} 拿下首条小龙`);
    }
  } else if (sim.nodeIndex === 1) {
    if (sim.mechanics.hasHerald) { wTeam.heralds += 1; objLogs.push(`${wTeam.tag} 控下峡谷先锋`); }
    const tGain = outcomeTier === 'CRUSH' ? 2 : 1;
    wTeam.towers = Math.min(11, wTeam.towers + tGain);
    wTeam.players.forEach((p) => (p.gold += tGain * 200));
    objLogs.push(`${wTeam.tag} 推掉 ${tGain} 座外塔`);
    if (calloutType === 'DOUBLE_KILL') calloutType = 'TOWER';
  } else if (sim.nodeIndex === 2) {
    wTeam.dragons += 1;
    wTeam.towers = Math.min(11, wTeam.towers + (outcomeTier === 'EVEN' ? 1 : 2));
    wTeam.players.forEach((p) => (p.gold += 250));
    objLogs.push(`${wTeam.tag} 控下关键小龙并推进中路外塔`);
    if (calloutType === 'DOUBLE_KILL') calloutType = 'DRAGON';
  } else if (sim.nodeIndex === 3) {
    if (sim.mechanics.hasAtakhan && wTeam.atakhan === 0) {
      wTeam.atakhan += 1;
      wTeam.players.forEach((p) => (p.gold += 300));
      objLogs.push(`${wTeam.tag} 抢下厄塔汗全队增益`);
    } else {
      wTeam.barons += 1;
      wTeam.players.forEach((p) => (p.gold += 450));
      objLogs.push(`${wTeam.tag} 拿下纳什男爵`);
    }
    wTeam.towers = Math.min(11, wTeam.towers + (outcomeTier === 'CRUSH' ? 2 : 1));
    if (calloutType === 'DOUBLE_KILL') calloutType = 'BARON';
  } else if (sim.nodeIndex === 4) {
    wTeam.dragons += 1;
    const soulTag = sim.mechanics.hasDragonSoul && wTeam.dragons >= 4 ? '（锁定龙魂！）' : '';
    wTeam.towers = Math.min(11, wTeam.towers + (outcomeTier === 'CRUSH' ? 3 : 2));
    wTeam.players.forEach((p) => (p.gold += 400));
    objLogs.push(`${wTeam.tag} 控下小龙${soulTag} 并攻破高地防御塔`);
  } else {
    objLogs.push(sim.mechanics.hasElderDragon ? `${wTeam.tag} 拿下远古巨龙一波终结比赛` : `${wTeam.tag} 赢下终极团战一波推平水晶`);
    wTeam.towers = Math.min(11, Math.max(wTeam.towers + 2, 9));
  }

  for (const side of ['BLUE', 'RED']) {
    sim.teams[side].players.forEach((p) => {
      p.items = computePlayerItems(p, sim.mechanics?.seasonNum);
    });
    sim.teams[side].gold = sim.teams[side].players.reduce((s, p) => s + p.gold, 0);
  }
  const goldDiff = sim.teams.BLUE.gold - sim.teams.RED.gold;
  const userGoldDelta = sim.userSide === 'BLUE' ? goldDiff - prevGoldDiff : -(goldDiff - prevGoldDiff);
  sim.goldTimeline.push({ minute: sim.minute, diff: goldDiff });

  const userWonNode = roundWinnerSide === sim.userSide;
  const summaryText =
    `[${sim.minute}分钟 · ${node.title}] 我方执行「${choice.label}」，敌方应对「${enemyChoice.label}」。` +
    `${wTeam.tag}打出 ${winnerKills} 换 ${loserKills}（${outcomeTier === 'CRUSH' ? '大获全胜' : outcomeTier === 'WIN' ? '占得上风' : '势均力敌'}）。` +
    `${objLogs.join('；')}。当前经济差：${goldDiff >= 0 ? sim.teams.BLUE.tag : sim.teams.RED.tag} 领先 ${(Math.abs(goldDiff) / 1000).toFixed(1)}k。`;

  const bannerTitles = {
    FIRST_BLOOD: 'FIRST BLOOD · 第一滴血！',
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

  // 动态判定本波特写实际参战人数（绝不塞满血看戏的路人！所有入镜英雄全员参与走位、放技能与掉血）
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

  let blueCount = 2;
  let redCount = 2;
  let battleScaleLabel = '2v2 河道碰撞';
  if (sim.nodeIndex === 0 && choice.id === 'AGGRESSIVE_LANE') {
    blueCount = 1; redCount = 1; battleScaleLabel = '1v1 极限单挑';
  } else if (sim.nodeIndex === 0) {
    blueCount = 2; redCount = 2; battleScaleLabel = '2v2 中野联动';
  } else if (sim.nodeIndex === 1 && choice.id === 'DIVE_SIDELANE') {
    blueCount = sim.userSide === 'BLUE' ? 3 : 2;
    redCount = sim.userSide === 'RED' ? 3 : 2;
    battleScaleLabel = '3v2 越塔强杀';
  } else if (sim.nodeIndex === 1 && choice.id === 'CROSS_MAP_TRADE') {
    blueCount = 2; redCount = 2; battleScaleLabel = '2v2 边路交锋';
  } else {
    blueCount = 3; redCount = 3; battleScaleLabel = '3v3 核心团战';
  }

  // 安全区坐标（x: 26%~74%, y: 28%~70%），保证技能框与名字永不贴边裁切
  const SLOT_PRESETS = {
    BLUE: {
      1: [{ x: 34, y: 52 }],
      2: [{ x: 34, y: 40 }, { x: 28, y: 64 }],
      3: [{ x: 36, y: 34 }, { x: 28, y: 52 }, { x: 34, y: 69 }],
    },
    RED: {
      1: [{ x: 66, y: 48 }],
      2: [{ x: 66, y: 40 }, { x: 72, y: 64 }],
      3: [{ x: 64, y: 34 }, { x: 72, y: 52 }, { x: 66, y: 69 }],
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

  const wList = roundWinnerSide === 'BLUE' ? blueFighters : redFighters;
  const lList = roundWinnerSide === 'BLUE' ? redFighters : blueFighters;
  const w0 = wList[0];
  const w1 = wList[1] || wList[0];
  const w2 = wList[2] || null;
  const l0 = lList[0];
  const l1 = lList[1] || lList[0];
  const l2 = lList[2] || null;
  const dirToEnemy = roundWinnerSide === 'BLUE' ? 1 : -1;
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

  // Frame 1: 先手开团（若第3人在场也同步前压施放控制/消耗，绝不看戏）
  const w0OpenSkill = w0.spells[2] || w0.spells[0];
  const d1 = 320 + Math.round(rng() * 140);
  const ov1 = {
    [w0.id]: { x: clampX(w0.initX + dirToEnemy * 13), y: clampY(l0.initY - 2), lunge: true, cast: w0OpenSkill },
    [l0.id]: { hp: 66, hit: true, dmg: d1 },
  };
  if (w2) ov1[w2.id] = { x: clampX(w2.initX + dirToEnemy * 10), y: clampY(w2.initY - 4), lunge: true };
  if (l2) ov1[l2.id] = { x: clampX(l2.initX - dirToEnemy * 8), y: clampY(l2.initY - 4), hp: 84, hit: true, dmg: 190 };
  const f1 = snap(ov1);

  // Frame 2: 敌方极限闪现拉开身位 + 敌方反手放真实技能
  const lCounter = l1 !== l0 ? l1 : l0;
  const lCounterSkill = lCounter.spells[0] || lCounter.spells[3];
  const d2 = 290 + Math.round(rng() * 150);
  const l0FlashX = clampX(l0.initX + dirToEnemy * 8);
  const l0FlashY = clampY(l0.initY - 12);
  const ov2 = {
    [w0.id]: { x: clampX(w0.initX + dirToEnemy * 11), y: clampY(l0.initY), hp: 64, hit: true, dmg: d2 },
    [l0.id]: { x: l0FlashX, y: l0FlashY, hp: 66, flashGhost: { x: l0.initX, y: l0.initY }, cast: FLASH_SPELL },
  };
  if (l1 !== l0) {
    ov2[l1.id] = { x: clampX(l1.initX - dirToEnemy * 12), y: clampY(w0.initY + 8), lunge: true, cast: lCounterSkill };
  }
  if (w2 && l2) {
    ov2[w2.id] = { x: clampX(w2.initX + dirToEnemy * 12), y: clampY(l2.initY + 2), hp: 76, hit: true, dmg: 220 };
    ov2[l2.id] = { x: clampX(l2.initX - dirToEnemy * 10), y: clampY(l2.initY), hp: 72, lunge: true, cast: l2.spells[1] || l2.spells[0] };
  }
  const f2 = snap(ov2);

  // Frame 3: 残血后撤逃跑 + 胜方追击撞击与技能压血（若 3v3，第 3 人同步跟进收割/压血）
  const wChase = w1 !== w0 ? w1 : w0;
  const wChaseSkill = wChase.spells[0] || wChase.spells[1];
  const d3 = 340 + Math.round(rng() * 150);
  const l0FleeX = clampX(l0FlashX + dirToEnemy * 6);
  const ov3 = {
    [w0.id]: { x: clampX(l0FleeX - dirToEnemy * 11), y: clampY(l0FlashY + 5), hp: 59, lunge: true },
    [l0.id]: { x: l0FleeX, y: l0FlashY, hp: 32, hit: true, dmg: d3 },
  };
  if (w1 !== w0) {
    ov3[w1.id] = { x: clampX(l0FleeX - dirToEnemy * 14), y: clampY(l0FlashY - 12), hp: 82, lunge: true, cast: wChaseSkill };
  } else {
    ov3[w0.id].cast = wChaseSkill;
  }
  if (l1 !== l0) ov3[l1.id] = { x: clampX(l1.initX - dirToEnemy * 4), y: clampY(l1.initY + 4), hp: 52, hit: true, dmg: 260 };
  if (w2) ov3[w2.id] = { x: clampX(w2.initX + dirToEnemy * 15), y: clampY(w2.initY - 8), hp: 70, lunge: true, cast: w2.spells[0] };
  if (l2) ov3[l2.id] = { x: clampX(l2.initX - dirToEnemy * 4), y: clampY(l2.initY + 6), hp: 44, hit: true, dmg: 290 };
  const f3 = snap(ov3);

  // Frame 4: 终极技能 [R] 终结击杀！
  const w0Ult = w0.spells[3] || w0.spells[0];
  const d4 = 520 + Math.round(rng() * 260);
  const l1Dead = l1 !== l0 && (!l1.aliveFinal || outcomeTier === 'CRUSH');
  const ov4 = {
    [w0.id]: { x: clampX(l0FleeX - dirToEnemy * 9), y: clampY(l0FlashY + 3), hp: 54, lunge: true, cast: w0Ult },
    [l0.id]: { x: l0FleeX, y: l0FlashY, hp: 0, alive: false, hit: true, dmg: d4 },
  };
  if (w1 !== w0) ov4[w1.id] = { x: clampX(l0FleeX - dirToEnemy * 15), y: clampY(l0FlashY - 13), hp: 78 };
  if (l1 !== l0) ov4[l1.id] = { x: clampX(l1.initX), y: clampY(l1.initY + 4), hp: l1Dead ? 0 : 28, alive: !l1Dead, hit: l1Dead, dmg: l1Dead ? 480 : 0 };
  if (w2) ov4[w2.id] = { x: clampX(w2.initX + dirToEnemy * 18), y: clampY(w2.initY - 6), hp: 66 };
  if (l2) ov4[l2.id] = { x: clampX(l2.initX + dirToEnemy * 4), y: clampY(l2.initY + 8), hp: 24, hit: true, dmg: 210 };
  const f4 = snap(ov4);

  const frames = [
    { step: 0, delay: 0, beat: null, caption: `【${battleScaleLabel}】双方在${focusSpot.label}遭遇，全员满血蓄势待发！`, states: f0 },
    { step: 1, delay: 750, beat: 'SKILL_HIT', caption: `${w0.fullName} 率先冲锋，施放 [${w0OpenSkill.key}] ${w0OpenSkill.name} 命中 ${l0.fullName}（-${d1}）！`, states: f1 },
    { step: 2, delay: 1700, beat: 'FLASH', caption: `${l0.fullName} 极限闪现拉开身位！${lCounter.fullName} 反手施放 [${lCounterSkill.key}] ${lCounterSkill.name} 回敬一击（-${d2}）！`, states: f2 },
    { step: 3, delay: 2650, beat: 'AUTO_CHASE', caption: `${l0.fullName} 残血后撤逃跑，${wChase.fullName} 贴脸追击接 [${wChaseSkill.key}] ${wChaseSkill.name} 与平A持续压血（-${d3}）！`, states: f3 },
    { step: 4, delay: 3600, beat: 'ULT_KILL', caption: `${w0.fullName} 施放终极技能 [${w0Ult.key}] ${w0Ult.name} 完成终结击杀（-${d4}）！${objLogs[0] || ''}`, states: f4 },
  ];

  sim.lastSkirmish = {
    id: `${sim.nodeIndex}-${Date.now()}`,
    minute: sim.minute,
    title: node.title,
    areaLabel: `${focusSpot.label} · ${battleScaleLabel}`,
    focusX: focusSpot.x,
    focusY: focusSpot.y,
    calloutType,
    headline: bannerTitles[calloutType] || '赛场激战！',
    subline: killLines[0] || objLogs[0] || '',
    objective: objLogs[0] || '',
    winnerSide: roundWinnerSide,
    userWonNode,
    outcomeTier,
    userGoldDelta,
    tacticDuel,
    fighters: allFighters,
    frames,
  };
  sim.lastBanner = sim.lastSkirmish;

  const eventRecord = {
    nodeIndex: sim.nodeIndex,
    minute: sim.minute,
    title: node.title,
    userChoice: choice.label,
    enemyChoice: enemyChoice.label,
    tacticDuel,
    winnerSide: roundWinnerSide,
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

  const earlyEnd =
    sim.nodeIndex === 5 &&
    Math.abs(goldDiff) >= 8500 &&
    Math.max(sim.teams.BLUE.towers, sim.teams.RED.towers) >= 8;

  if (sim.nodeIndex >= sim.nodes.length || earlyEnd) {
    finalizeSim(sim, earlyEnd ? (goldDiff >= 0 ? 'BLUE' : 'RED') : roundWinnerSide);
  }

  return { ok: true, event: eventRecord, skirmish: sim.lastSkirmish, finished: sim.finished };
}

function finalizeSim(sim, winnerSide) {
  sim.finished = true;
  sim.winner = winnerSide;
  const wTeam = sim.teams[winnerSide];
  const lSide = winnerSide === 'BLUE' ? 'RED' : 'BLUE';
  const lTeam = sim.teams[lSide];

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
      const lolRating = Math.min(10.0, Math.max(2.0, Number((lolBase + rolePerf * 1.45 + decBonus - Math.max(0, p.d - 4) * 0.22).toFixed(1))));
      p.lolRating = lolRating;

      if (side === winnerSide) {
        p.rating = Math.min(10.0, Math.max(6.2, lolRating));
        if (lolRating > bestWinScore) {
          bestWinScore = lolRating;
          bestWinner = p;
        }
      } else {
        const deathPenalty = Math.max(0, p.d - 2) * 0.32;
        p.rating = Math.min(7.6, Math.max(1.1, Number((2.2 + Math.min(4.8, kda * 0.62) + (kp - 50) * 0.016 - deathPenalty).toFixed(1))));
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
