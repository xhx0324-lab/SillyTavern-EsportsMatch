/**
 * 选手局内特性、动态心态（士气）与队内语音 Call 引擎 (V2.5)
 * 三层全覆盖体系：
 *  1. 55+ 顶流历史名将与现役明星定制特性（369 摇骰子、Chovy 补刀/世界赛小心脏、Xiaohu 春虎夏捞、Faker 大魔王、Ruler 绝境血C 等）
 *  2. 全库 1,150+ NPC 按 trait 性格文本 + 十维画像自动映射通用局内特质（人人有鲜明风格）
 *  3. 打通角色卡开场建档的「主角优势能力 / 弱点风险」，让主角词条在局内真刀真枪触发
 */

const EARLY_CHOICES = new Set(['AGGRESSIVE_LANE', 'JUNGLE_OBJECTIVE', 'SAFE_FARM']);
const AGGRO_CHOICES = new Set(['AGGRESSIVE_LANE', 'DIVE_SIDELANE', 'PICK_OFF', 'ALL_IN_ENGAGE', 'CLUTCH_TEAMFIGHT']);
const MACRO_CHOICES = new Set(['SAFE_FARM', 'CROSS_MAP_TRADE', 'DEFEND_SCALE', 'POKE_SIEGE']);
const OBJ_CHOICES = new Set(['JUNGLE_OBJECTIVE', 'CONTEST_HERALD', 'CONTEST_DRAGON', 'FORCE_BARON', 'SMITE_OBJECTIVE']);
const SPLIT_CHOICES = new Set(['AGGRESSIVE_LANE', 'CROSS_MAP_TRADE', 'BASE_RACE', 'PICK_OFF']);

export function detectTournamentContext(matchMeta = {}, mechanics = {}) {
  const tour = String(matchMeta.tournament || '');
  const round = String(matchMeta.round || '');
  const bo = String(matchMeta.bo || 'BO3').toUpperCase();
  const dateStr = String(mechanics.date || '');
  const month = Number(dateStr.slice(5, 7)) || 3;
  const seasonNum = Number(mechanics.seasonNum) || 15;
  const gameNum = Number(matchMeta.gameNum) || Number((round.match(/第\s*(\d+)/) || [])[1]) || 1;

  const isWorlds = /(世界赛|全球总决赛|Worlds|\bS\d{1,2}\s*(?:总决赛|淘汰赛|八强|四强|决赛|瑞士轮|小组赛))/i.test(tour + ' ' + round);
  const isMsi = /(MSI|季中冠军赛|季中赛|先锋赛|FST|石油杯|EWC)/i.test(tour);
  const isInternational = isWorlds || isMsi || /(亚运|洲际赛)/i.test(tour);
  const isKnockout = /(淘汰赛|八强|四强|半决赛|决赛|季后赛|冒泡赛|生死战|决胜)/i.test(tour + ' ' + round) || bo === 'BO5';
  const isWorldsKnockout = isWorlds && isKnockout;
  const isSpring = /春|MSI|先锋赛|FST|第一赛段/i.test(tour) || (month >= 1 && month <= 5 && !/夏/i.test(tour));
  const isSummer = /夏|第二赛段|第三赛段/i.test(tour) || (month >= 6 && month <= 8 && !/春|MSI/i.test(tour));
  const isBo5Late = bo === 'BO5' && gameNum >= 4;
  const isGame5 = bo === 'BO5' && gameNum >= 5;

  return {
    seasonNum,
    month,
    gameNum,
    bo,
    isWorlds,
    isMsi,
    isInternational,
    isKnockout,
    isWorldsKnockout,
    isSpring,
    isSummer,
    isBo5Late,
    isGame5,
  };
}

/**
 * 标准化选手 ID（处理战队前缀、大小写、常见中文外号）
 */
function normalizeStarKey(ign = '') {
  const raw = String(ign || '').trim();
  if (!raw) return '';
  const parts = raw.split(/\s+/);
  const tail = parts.length > 1 ? parts[parts.length - 1] : raw;
  const low = tail.toLowerCase();
  const ALIAS_TO_STAR = {
    '李哥': 'faker', '大魔王': 'faker', '李相赫': 'faker',
    '超威': 'chovy', '郑志勋': 'chovy',
    '小虎': 'xiaohu', '春之虎帝': 'xiaohu', '虎大将军': 'xiaohu',
    '乌兹': 'uzi', '简自豪': 'uzi',
    '尺帝': 'ruler', '朴载赫': 'ruler',
    '阿水': 'jackeylove', 'jkl': 'jackeylove', '喻文波': 'jackeylove',
    '晒哥': 'theshy', '姜承録': 'theshy',
    '阿宾': 'bin', '陈泽彬': 'bin',
    '左手': 'knight', '卓定': 'knight',
    '厂长': 'clearlove', '明凯': 'clearlove', '777': 'clearlove',
    '小花生': 'peanut', '韩旺乎': 'peanut',
    '小天': 'tian', '高天亮': 'tian',
    '宁王': 'ning', '高振宁': 'ning',
    '硬币哥': 'doinb', '金泰相': 'doinb',
    '原神哥': 'beryl', '赵乾熙': 'beryl',
    '小k': 'keria', '柳岷析': 'keria',
    '三叔': 'canyon', '金建敷': 'canyon',
    '小吕布': 'gumayusi', '李珉炯': 'gumayusi',
    '宙斯': 'zeus', '崔祐齐': 'zeus',
    '大o': 'oner', '文炫竣': 'oner',
    '香锅': 'mlxg', '刘世宇': 'mlxg',
    '严君泽': 'letme', '姿态': 'zz1tai',
    '肉鸡': 'rookie', '宋义进': 'rookie',
    '小学弟': 'scout', '李汭璨': 'scout',
    '许秀': 'showmaker', '许秀儿': 'showmaker',
    '羊驼': 'deft', '金赫奎': 'deft',
    '妹扣': 'meiko', '田野': 'meiko',
    '小明': 'ming', '史森明': 'ming',
    '刘青松': 'crisp', '撕少': 'crisp',
    '嘎啦': 'gala', '陈伟': 'gala',
    'elk': 'elk', '旧梦': 'elk',
    '大黄': 'wayward', '369': '369', '白家浩': '369',
    '圣枪哥': 'flandre', '李炫君': 'flandre',
    '雷达哥': 'karsa', '洪浩轩': 'karsa',
    '鸡哥': 'bengi', '裴性雄': 'bengi',
    '多兰': 'doran', '崔玄准': 'doran',
    '大超': 'chovy', '小奶油': 'creme',
    '飞科': 'faker', '帽皇': 'caps', '阿p': 'perkz', '欧成': 'rekkles',
  };
  return ALIAS_TO_STAR[low] || ALIAS_TO_STAR[raw.toLowerCase()] || low;
}

/**
 * 55+ 位顶流明星与历史传奇定制特性定义
 * 每条特性返回 { id, icon, name, shortTag, tiltImmune, varianceMult, voiceStyle, evaluate(ctx) }
 */
export const STAR_PLAYER_TRAITS = {
  '369': {
    id: 'STAR_369_DICE',
    icon: '🎲',
    name: '摇骰子（3/6/9）',
    shortTag: '🎲骰子',
    voiceStyle: 'top_tank',
    initForMatch(player, tCtx, rng) {
      // S12 经 Homme 调教后 6/9 概率显著提升，S9-S11 波动更大
      const r = rng();
      const p3 = tCtx.seasonNum >= 12 ? 0.16 : 0.30;
      const p6 = tCtx.seasonNum >= 12 ? 0.46 : 0.38;
      const face = r < p3 ? 3 : r < p3 + p6 ? 6 : 9;
      return { diceFace: face };
    },
    evaluate({ player, stageGroup, rng, tCtx }) {
      // 进入中后期（第 3 阶段首波）有 35% 概率重摇一次骰子制造反转
      if (stageGroup === 2 && !player.traitState.rerolledMid && rng() < 0.35) {
        player.traitState.rerolledMid = true;
        const r = rng();
        const p3 = tCtx.seasonNum >= 12 ? 0.14 : 0.28;
        const p6 = tCtx.seasonNum >= 12 ? 0.44 : 0.38;
        player.traitState.diceFace = r < p3 ? 3 : r < p3 + p6 ? 6 : 9;
      }
      const face = player.traitState.diceFace || 6;
      if (face === 9) {
        return {
          badge: '🎲 摇出「999」天神形态',
          shortBadge: '🎲999',
          laneBonus: 4.8,
          fightBonus: 4.5,
          moraleHint: 1,
          callout: `${player.ign} 今天骰子摇出「999」！上路对线与团战进场化身无解战神！`,
          danmaku: `369今天摇出999了！对面还怎么玩？`,
          triggerChance: 0.65,
        };
      }
      if (face === 6) {
        return {
          badge: '🎲 摇出「666」抗压城墙',
          shortBadge: '🎲666',
          laneBonus: 1.8,
          fightBonus: 2.4,
          callout: `${player.ign} 骰子稳落「666」，前排抗压滴水不漏，团战宛如铜墙铁壁！`,
          danmaku: `666稳健城墙，这波369抗住了！`,
          triggerChance: 0.35,
        };
      }
      return {
        badge: '🎲 摇出「333」失误波动',
        shortBadge: '🎲333',
        laneBonus: -1.6,
        fightBonus: -1.4,
        deathWeightMult: 1.22,
        callout: `${player.ign} 骰子意外摇出「333」！对线走位出现破绽，团战进场略显犹豫！`,
        danmaku: `坏了，今天是333形态的369！`,
        triggerChance: 0.58,
      };
    },
  },

  chovy: {
    id: 'STAR_CHOVY_CS_HEART',
    icon: '⚙️',
    name: '补刀机器 / 大赛小心脏',
    shortTag: '⚙️补刀神',
    voiceStyle: 'mid_farm',
    evaluate({ player, stageGroup, tCtx }) {
      if (tCtx.isWorldsKnockout && stageGroup >= 2) {
        return {
          badge: '💔 世界赛淘汰赛·小心脏波动',
          shortBadge: '💔小心脏',
          laneBonus: 2.2,
          csMult: 1.16,
          fightBonus: -2.1,
          callout: `${player.ign} 补刀经济依旧全场领跑，但世界赛淘汰赛关键团略显保守不敢先手开团！`,
          danmaku: `超威补刀领先40刀，但关键团怎么不敢上啊！`,
          triggerChance: 0.68,
        };
      }
      return {
        badge: '⚙️ 绝对兵线强迫症·补刀机器',
        shortBadge: '⚙️补刀神',
        laneBonus: 4.2,
        csMult: 1.18,
        fightBonus: tCtx.isWorldsKnockout ? -1.0 : 2.2,
        callout: `${player.ign} 展现出恐怖的兵线理解与补刀压制，经济领先对手半个大件！`,
        danmaku: `10分钟115刀？超威真把中路当自定义补兵！`,
        triggerChance: 0.55,
      };
    },
  },

  xiaohu: {
    id: 'STAR_XIAOHU_SEASON',
    icon: '🌸',
    name: '春之虎帝 / 夏之捞比',
    shortTag: '🌸春虎帝',
    voiceStyle: 'mid_captain',
    evaluate({ player, tCtx }) {
      if (tCtx.isSpring) {
        return {
          badge: '🌸 春之虎帝觉醒',
          shortBadge: '🌸虎帝',
          laneBonus: 4.2,
          fightBonus: 3.8,
          teamAura: 1.2,
          callout: `正值春季/季中黄金期！${player.ign} 触发「春之虎帝」血脉觉醒，对线压制与全图支援彻底拉满！`,
          danmaku: `春之虎帝发力了！！谁敢在春天质疑虎大将军？`,
          triggerChance: 0.68,
        };
      }
      if (tCtx.isSummer) {
        return {
          badge: '🍂 夏之虎帝·状态起伏',
          shortBadge: '🍂夏捞',
          laneBonus: -0.8,
          fightBonus: -0.8,
          varianceMult: 1.18,
          callout: `盛夏来临，${player.ign} 状态略显起伏，对线节奏偶有断档！`,
          danmaku: `夏天一到虎帝就犯困，经典夏之捞比模式启动`,
          triggerChance: 0.45,
        };
      }
      return {
        badge: '🐯 老队长体系粘合剂',
        shortBadge: '🐯老队长',
        laneBonus: 1.5,
        fightBonus: 2.0,
        teamAura: 1.0,
        callout: `${player.ign} 稳定梳理中路兵线与队友沟通，成为团队节拍器！`,
        danmaku: `虎大将军这波指挥稳得住！`,
        triggerChance: 0.35,
      };
    },
  },

  faker: {
    id: 'STAR_FAKER_GOAT',
    icon: '👑',
    name: '世界赛大魔王 · 切屏指挥',
    shortTag: '👑大魔王',
    tiltImmune: true,
    voiceStyle: 'mid_captain',
    evaluate({ player, stageGroup, tCtx, teamGoldDiff }) {
      if (tCtx.isWorlds || tCtx.isMsi || tCtx.isBo5Late) {
        const clutch = stageGroup >= 2 || teamGoldDiff < -1500 ? 5.2 : 3.6;
        return {
          badge: '👑 世界赛大魔王·绝境裁决',
          shortBadge: '👑魔王',
          laneBonus: 2.8,
          fightBonus: clutch,
          teamAura: 1.8,
          callout: `大赛舞台属于传奇！${player.ign} 触发「世界赛大魔王」，高频切屏找准敌方破绽一锤定音！`,
          danmaku: `大魔王在世界赛永远不会让你失望！！Faker！！`,
          triggerChance: 0.72,
        };
      }
      return {
        badge: '🧊 切屏指挥官·团队大脑',
        shortBadge: '🧊指挥',
        laneBonus: 1.8,
        fightBonus: 2.4,
        teamAura: 1.4,
        callout: `${player.ign} 边对线边切屏掌控全图信息，提前指挥队友避险抓机会！`,
        danmaku: `李哥这切屏速度看晕我了，全队都在听他指挥`,
        triggerChance: 0.42,
      };
    },
  },

  theshy: {
    id: 'STAR_THESHY_GAMBLE',
    icon: '⚔️',
    name: '剑走偏锋（天神 or 0-8）',
    shortTag: '⚔️修罗',
    varianceMult: 1.25,
    voiceStyle: 'top_carry',
    evaluate({ player, enemyChoiceId, stageGroup, rng }) {
      const ganked = (stageGroup <= 1 && (enemyChoiceId === 'JUNGLE_OBJECTIVE' || enemyChoiceId === 'DIVE_SIDELANE' || enemyChoiceId === 'PICK_OFF'));
      if (ganked && rng() < 0.50) {
        return {
          badge: '💀 极致压线遭军训（0-8 预警）',
          shortBadge: '💀遭抓',
          laneBonus: -1.6,
          fightBonus: -1.2,
          deathWeightMult: 1.38,
          callout: `${player.ign} 依旧无视打野强压塔前，惨遭敌方中野连环军训强杀！`,
          danmaku: `晒哥又被军训了！不交闪不插眼，经典的TheShy！`,
          triggerChance: 0.72,
        };
      }
      return {
        badge: '⚔️ 嗜血修罗·天神下凡',
        shortBadge: '⚔️天神',
        laneBonus: 5.2,
        fightBonus: 4.6,
        killWeightMult: 1.35,
        callout: `${player.ign} 化身无视防御塔的嗜血修罗，极致拉扯压得对手喘不过气！`,
        danmaku: `卧槽！！天神下凡！！这操作真是人打出来的？`,
        triggerChance: 0.60,
      };
    },
  },

  jackeylove: {
    id: 'STAR_JKL_FLASH_IN',
    icon: '⚡',
    name: '赌命闪现向前（大心脏双刃剑）',
    shortTag: '⚡赌命AD',
    tiltImmune: true,
    varianceMult: 1.22,
    voiceStyle: 'adc_aggro',
    evaluate({ player, stageGroup, rng }) {
      if (stageGroup >= 1 && rng() < 0.34) {
        return {
          badge: '💀 激进走位·闪现吃控暴毙',
          shortBadge: '💀暴毙',
          laneBonus: 1.2,
          fightBonus: -1.2,
          deathWeightMult: 1.38,
          callout: `${player.ign} 团战走位过于激进吃满先手控制，惨遭集火瞬秒！`,
          danmaku: `阿水怎么又闪现接技能了？！经典装杯暴毙哈哈哈`,
          triggerChance: 0.68,
        };
      }
      return {
        badge: '⚡ 赌命闪现向前·接管比赛',
        shortBadge: '⚡闪现C',
        laneBonus: 2.8,
        fightBonus: 4.8,
        killWeightMult: 1.35,
        callout: `${player.ign} 展现天生大心脏！果断赌命闪现向前贴脸融化敌方核心，直接接管团战！`,
        danmaku: `赌上职业生涯的闪现向前！！水子哥太敢操作了！`,
        triggerChance: 0.62,
      };
    },
  },

  uzi: {
    id: 'STAR_UZI_LANE_TILT',
    icon: '🔥',
    name: '下路偏执压制 / 逆风红温',
    shortTag: '🔥狂小狗',
    voiceStyle: 'adc_aggro',
    evaluate({ player, stageGroup, teamGoldDiff }) {
      const tilted = player.d >= 3 || teamGoldDiff <= -3800 || (player.morale || 0) <= -2;
      if (tilted && stageGroup >= 1) {
        return {
          badge: '🌡️ 局势焦灼·耳根红温上头',
          shortBadge: '🌡️红温',
          laneBonus: 1.6,
          fightBonus: -1.2,
          deathWeightMult: 1.22,
          callout: `战局落后令 ${player.ign} 明显红温急躁，强行寻机换血反被对手抓住破绽！`,
          danmaku: `坏了坏了，澡子哥脸红了，要红温上头了！`,
          triggerChance: 0.58,
        };
      }
      return {
        badge: '🔥 下路极致压刀·疯狂换血',
        shortBadge: '🔥压线神',
        laneBonus: 5.0,
        csMult: 1.14,
        fightBonus: 3.4,
        killWeightMult: 1.32,
        callout: `${player.ign} 把下路兵线和换血距离算到极致，每一波炮车都压得对面 AD 补不到刀！`,
        danmaku: `对线压30刀！！这就是Uzi的下路统治力！`,
        triggerChance: 0.62,
      };
    },
  },

  ruler: {
    id: 'STAR_RULER_CARRY',
    icon: '🎯',
    name: '绝境大核血 C · 基本功狂魔',
    shortTag: '🎯大核C',
    tiltImmune: true,
    voiceStyle: 'adc_carry',
    evaluate({ player, teamGoldDiff }) {
      const behind = teamGoldDiff <= -2000;
      return {
        badge: behind ? '🎯 绝境大核血 C · 孤勇输出' : '🎯 极致基本功走 A 机器',
        shortBadge: behind ? '🎯绝境C' : '🎯走A神',
        laneBonus: 3.6,
        fightBonus: behind ? 3.2 : 3.6,
        personalCarryBoost: behind ? 4.8 : 2.6,
        killWeightMult: 1.35,
        deathWeightMult: 0.72,
        csMult: 1.10,
        callout: behind
          ? `即便队友多线告急，${player.ign} 依然面无表情极致走 A 倾泻成吨伤害，强行打成绝境血 C 尽力局！`
          : `${player.ign} 团战输出拉满、走位滴水不漏，宛如精准的走 A 机器！`,
        danmaku: behind ? `尺帝一个人在血C啊！这四个队友真的带不动！` : `Ruler这走A拉扯太丝滑了，基本功无敌！`,
        triggerChance: 0.64,
      };
    },
  },

  bin: {
    id: 'STAR_BIN_DUELIST',
    icon: '🗡️',
    name: '武痴单带狂魔',
    shortTag: '🗡️武痴',
    voiceStyle: 'top_carry',
    evaluate({ player, choiceId }) {
      const isSplit = SPLIT_CHOICES.has(choiceId);
      return {
        badge: isSplit ? '🗡️ 边线单带打穿·武痴无双' : '🗡️ 强硬对线狂傲切入',
        shortBadge: '🗡️单带神',
        laneBonus: 4.5,
        fightBonus: isSplit ? 4.2 : 2.6,
        killWeightMult: 1.25,
        callout: `${player.ign} 展现纯粹的武痴单挑压迫力，边线疯狂施压迫使对手多人回防！`,
        danmaku: `Bin哥边线直接把对面敲穿了！！绝对自信！`,
        triggerChance: 0.58,
      };
    },
  },

  beryl: {
    id: 'STAR_BERYL_BRAIN',
    icon: '🧠',
    name: '原神科研最强大脑',
    shortTag: '🧠大脑',
    tiltImmune: true,
    voiceStyle: 'sup_brain',
    evaluate({ player, stageGroup }) {
      return {
        badge: '🧠 最强大脑·全局指挥调度',
        shortBadge: '🧠大脑',
        laneBonus: 0.5,
        fightBonus: stageGroup >= 1 ? 3.4 : 1.5,
        teamAura: 2.2,
        objBonus: 2.0,
        callout: `${player.ign} 疯狂打信号指挥全队站位与拉扯，用顶级大局观把对手算计得死死的！`,
        danmaku: `原神哥虽然0-4，但全队都在按他的剧本打团！`,
        triggerChance: 0.55,
      };
    },
  },

  clearlove: {
    id: 'STAR_CLEARLOVE_777',
    icon: '7️⃣',
    name: '控图反蹲大师 / 大赛求稳',
    shortTag: '7️⃣控图',
    voiceStyle: 'jg_control',
    evaluate({ player, tCtx, stageGroup }) {
      if (tCtx.isWorldsKnockout && stageGroup >= 2) {
        return {
          badge: '7️⃣ 世界赛求稳保 KDA',
          shortBadge: '7️⃣求稳',
          laneBonus: 1.0,
          fightBonus: -2.0,
          deathWeightMult: 0.65,
          callout: `面对世界赛高压淘汰局，${player.ign} 打法趋于保守求稳，错失先手开团良机！`,
          danmaku: `7777777！厂长这波怎么又先撤了？`,
          triggerChance: 0.58,
        };
      }
      return {
        badge: '7️⃣ 顶级反蹲与野区控图',
        shortBadge: '7️⃣反蹲',
        laneBonus: 3.0,
        fightBonus: 2.2,
        objBonus: 3.2,
        callout: `${player.ign} 完美洞悉敌方打野动线，提前反蹲控死地图资源！`,
        danmaku: `7777777！你的野区我养猪！`,
        triggerChance: 0.55,
      };
    },
  },

  peanut: {
    id: 'STAR_PEANUT_DOMESTIC',
    icon: '🐯',
    name: '联赛猛虎 / 世界赛软脚',
    shortTag: '🐯野区王',
    voiceStyle: 'jg_control',
    evaluate({ player, tCtx }) {
      if (tCtx.isWorldsKnockout) {
        return {
          badge: '🐾 世界赛淘汰赛·节奏发软',
          shortBadge: '🐾外战软',
          laneBonus: -0.8,
          fightBonus: -1.4,
          callout: `一到世界赛淘汰赛，${player.ign} 野区进攻性骤减，节奏被对手反客为主！`,
          danmaku: `小花生内战猛如虎，一到世界赛就隐身了`,
          triggerChance: 0.58,
        };
      }
      return {
        badge: '🐯 联赛笑面虎·野区算计',
        shortBadge: '🐯猛虎',
        laneBonus: 3.2,
        fightBonus: 3.0,
        objBonus: 2.8,
        callout: `${player.ign} 用老辣的刷野路线算计死对面打野，轻松带起全场节奏！`,
        danmaku: `旺乎在联赛真是把对面打野当玩具耍！`,
        triggerChance: 0.52,
      };
    },
  },

  ning: {
    id: 'STAR_NING_COINFLIP',
    icon: '🔥',
    name: '神经刀 FMVP 野王',
    shortTag: '🔥神经刀',
    varianceMult: 1.26,
    voiceStyle: 'jg_aggro',
    evaluate({ player, rng }) {
      if (rng() < 0.58) {
        return {
          badge: '🔥 FMVP 附体·绝命开团',
          shortBadge: '🔥FMVP',
          laneBonus: 4.0,
          fightBonus: 4.8,
          callout: `${player.ign} 触发神经刀巅峰态！无视兵线果断绕后强开直接打懵对手！`,
          danmaku: `宁王今天鞋穿对了！！FMVP形态降临！`,
          triggerChance: 0.62,
        };
      }
      return {
        badge: '💥 盲目入侵·强行开团白给',
        shortBadge: '💥上头',
        laneBonus: -1.2,
        fightBonus: -1.6,
        deathWeightMult: 1.30,
        callout: `${player.ign} 孤身深入敌方野区强找机会，脱节反被包围白给！`,
        danmaku: `宁王在干嘛？？竞速送人头呢？`,
        triggerChance: 0.52,
      };
    },
  },

  tian: {
    id: 'STAR_TIAN_EMOTION',
    icon: '🌊',
    name: '敏感神经刀 FMVP',
    shortTag: '🌊神经刀',
    varianceMult: 1.20,
    voiceStyle: 'jg_aggro',
    evaluate({ player, teamGoldDiff }) {
      if ((player.morale || 0) >= 1 || teamGoldDiff >= 1500) {
        return {
          badge: '🌊 顺风野核觉醒·灵性开团',
          shortBadge: '🌊觉醒',
          laneBonus: 3.4,
          fightBonus: 4.2,
          objBonus: 2.2,
          callout: `手感打开的 ${player.ign} 灵性十足，精准找准角度踢开敌方防线！`,
          danmaku: `顺风小天真是神！这波找机会太狠了`,
          triggerChance: 0.56,
        };
      }
      if ((player.morale || 0) <= -2 || teamGoldDiff <= -3000) {
        return {
          badge: '🌧️ 心态承压·节奏隐身',
          shortBadge: '🌧️承压',
          laneBonus: -1.0,
          fightBonus: -1.4,
          callout: `局势不利让 ${player.ign} 显得压力沉重，野区动作变形陷入被动！`,
          danmaku: `坏了，小天又开始自闭隐身了`,
          triggerChance: 0.52,
        };
      }
      return { badge: '🌊 稳控节奏', shortBadge: '🌊节奏', laneBonus: 1.4, fightBonus: 1.5, triggerChance: 0.25 };
    },
  },

  doinb: {
    id: 'STAR_DOINB_TIMER',
    icon: '📣',
    name: '打字计时器 · 体系大脑',
    shortTag: '📣指挥官',
    voiceStyle: 'mid_roam',
    evaluate({ player }) {
      return {
        badge: '📣 全图闪现计时·游走体系',
        shortBadge: '📣游走',
        laneBonus: 1.6,
        fightBonus: 2.8,
        teamAura: 2.0,
        callout: `${player.ign} 疯狂打字记满对手召唤师技能时间，放弃中线带起四包二游走风暴！`,
        danmaku: `硬币哥一秒打二十个字记闪现，全队游走拉满！`,
        triggerChance: 0.54,
      };
    },
  },

  keria: {
    id: 'STAR_KERIA_GENIUS',
    icon: '🎭',
    name: '历天怪辅 · 全图游走鬼才',
    shortTag: '🎭怪辅',
    voiceStyle: 'sup_roam',
    evaluate({ player, stageGroup }) {
      return {
        badge: '🎭 怪辅游走·创造无解先手',
        shortBadge: '🎭怪辅',
        laneBonus: 3.5,
        fightBonus: stageGroup >= 1 ? 3.8 : 2.8,
        teamAura: 1.2,
        callout: `${player.ign} 凭鬼才般的游走路线与极致微操，硬生生帮队伍撕开突破口！`,
        danmaku: `Keria这辅助玩得像中单一样C，真离谱！`,
        triggerChance: 0.56,
      };
    },
  },

  canyon: {
    id: 'STAR_CANYON_SMITE',
    icon: '❄️',
    name: '绝对冷静 · 拼惩机器',
    shortTag: '❄️冰山野',
    tiltImmune: true,
    voiceStyle: 'jg_control',
    evaluate({ player }) {
      return {
        badge: '❄️ 绝对冷静·精准惩戒掌控',
        shortBadge: '❄️惩戒神',
        laneBonus: 3.0,
        fightBonus: 2.8,
        objBonus: 4.8,
        callout: `${player.ign} 面无表情嚼着口香糖，算准血量一发冰冷惩戒稳稳锁死关键史诗野怪！`,
        danmaku: `三叔的惩戒真是机器算出来的，毫无情绪波动！`,
        triggerChance: 0.58,
      };
    },
  },

  gumayusi: {
    id: 'STAR_GUMA_CLUTCH',
    icon: '🔫',
    name: '绝境抢龙 · 天生大心脏',
    shortTag: '🔫大心脏',
    tiltImmune: true,
    voiceStyle: 'adc_carry',
    evaluate({ player, tCtx, teamGoldDiff }) {
      const clutch = tCtx.isBo5Late || tCtx.isWorlds || teamGoldDiff < -1500;
      return {
        badge: clutch ? '🔫 越到绝境越稳·大心脏接管' : '🔫 强势对线·抢龙奇兵',
        shortBadge: '🔫大心脏',
        laneBonus: 2.8,
        fightBonus: clutch ? 4.0 : 2.4,
        objBonus: 3.4,
        callout: `${player.ign} 越到生死时刻手越稳，关键时刻极限输出甚至用远程技能干扰龙坑！`,
        danmaku: `小吕布这大心脏真硬！大赛从来不软脚！`,
        triggerChance: 0.55,
      };
    },
  },

  zeus: {
    id: 'STAR_ZEUS_MECH',
    icon: '⚡',
    name: '顶级操作怪 · 贪兵上单',
    shortTag: '⚡操作怪',
    voiceStyle: 'top_carry',
    evaluate({ player, enemyChoiceId, stageGroup }) {
      const ganked = stageGroup === 0 && enemyChoiceId === 'JUNGLE_OBJECTIVE';
      return {
        badge: ganked ? '⚡ 贪兵被抓·但操作拉满反换' : '⚡ 顶级对线微操压制',
        shortBadge: '⚡操作怪',
        laneBonus: ganked ? 0.5 : 4.4,
        fightBonus: 3.8,
        killWeightMult: 1.25,
        callout: `${player.ign} 展现惊人的上路操作上限，团战切入时机犀利无比！`,
        danmaku: `宙斯这操作真是拉满了，上路一打二都不虚！`,
        triggerChance: 0.54,
      };
    },
  },

  oner: {
    id: 'STAR_ONER_ENGAGE',
    icon: '🥊',
    name: '狠辣开团野核',
    shortTag: '🥊猛男野',
    voiceStyle: 'jg_aggro',
    evaluate({ player, tCtx }) {
      return {
        badge: tCtx.isWorlds ? '🥊 世界赛狠辣找机会' : '🥊 果断冲阵强开',
        shortBadge: '🥊开团野',
        laneBonus: 2.4,
        fightBonus: tCtx.isWorlds ? 4.0 : 2.8,
        objBonus: 2.2,
        callout: `${player.ign} 毫不犹豫肉身开团锁死敌方后排，为双 C 撕开完美输出空间！`,
        danmaku: `大O老师一到世界赛就进化，这波开团太果断了！`,
        triggerChance: 0.52,
      };
    },
  },

  knight: {
    id: 'STAR_KNIGHT_DOMESTIC',
    icon: '💎',
    name: '天赋操作怪 · 中路压制',
    shortTag: '💎左手',
    voiceStyle: 'mid_carry',
    evaluate({ player, tCtx }) {
      const worldsNerve = tCtx.isWorldsKnockout && (player.morale || 0) <= 0;
      return {
        badge: worldsNerve ? '💎 外战淘汰赛略显保守' : '💎 天赋微操·中路打穿',
        shortBadge: worldsNerve ? '💎偏稳' : '💎操作怪',
        laneBonus: worldsNerve ? 1.4 : 4.2,
        fightBonus: worldsNerve ? -1.2 : 3.6,
        killWeightMult: 1.25,
        callout: worldsNerve
          ? `${player.ign} 在高压淘汰局更偏重保命站位，关键团出手稍慢半拍！`
          : `${player.ign} 凭顶级反应与技能命中率在中路打出恐怖压制！`,
        danmaku: worldsNerve ? `左手外战能不能打凶一点啊！` : `左手这操作怪真是把对面中单当人机打！`,
        triggerChance: 0.54,
      };
    },
  },

  viper: {
    id: 'STAR_VIPER_ICE',
    icon: '🧊',
    name: '冰山通天代',
    shortTag: '🧊通天代',
    tiltImmune: true,
    voiceStyle: 'adc_carry',
    evaluate({ player }) {
      return {
        badge: '🧊 冰山冷血·精准收割',
        shortBadge: '🧊通天代',
        laneBonus: 3.2,
        fightBonus: 4.0,
        personalCarryBoost: 3.4,
        killWeightMult: 1.30,
        deathWeightMult: 0.78,
        callout: `${player.ign} 冷静如冰山，极限闪现规避致命开团后完成华丽反杀收割！`,
        danmaku: `Viper真是通天代！残血极限反杀太帅了！`,
        triggerChance: 0.56,
      };
    },
  },

  on: {
    id: 'STAR_ON_EGO',
    icon: '😈',
    name: '顺风装杯神开 / 逆风易上头',
    shortTag: '😈狂辅',
    varianceMult: 1.18,
    voiceStyle: 'sup_roam',
    evaluate({ player, stageGroup, teamGoldDiff }) {
      if (teamGoldDiff >= 1200) {
        return {
          badge: '😈 顺风狂亮标·神级绕后开团',
          shortBadge: '😈神开',
          laneBonus: 2.6,
          fightBonus: 4.4,
          callout: `顺风的 ${player.ign} 彻底打嗨，边亮队标边找到匪夷所思的绕后角度瞬间抬起敌方双 C！`,
          danmaku: `顺风ON真是世界第一开团辅助！太能装了！`,
          triggerChance: 0.58,
        };
      }
      if (stageGroup >= 1 && teamGoldDiff <= -3000) {
        return {
          badge: '💢 逆风强找先手·高危开团',
          shortBadge: '💢搏命',
          laneBonus: 0,
          fightBonus: -0.8,
          deathWeightMult: 1.28,
          callout: `大劣势下 ${player.ign} 强行探草寻觅先手开团机会，风险拉满惨遭集火！`,
          danmaku: `ON逆风太想找机会开团了，这波脸探草丛好险！`,
          triggerChance: 0.45,
        };
      }
      return { badge: '😈 激进寻机', shortBadge: '😈寻机', laneBonus: 1.5, fightBonus: 1.8, triggerChance: 0.25 };
    },
  },

  kanavi: {
    id: 'STAR_KANAVI_CARRY',
    icon: '🐺',
    name: '唯我独尊野核引擎',
    shortTag: '🐺野核',
    voiceStyle: 'jg_aggro',
    evaluate({ player }) {
      return {
        badge: '🐺 野核侵略·疯狂刷野接管',
        shortBadge: '🐺野核',
        laneBonus: 3.6,
        fightBonus: 3.4,
        csMult: 1.12,
        killWeightMult: 1.32,
        callout: `${player.ign} 强势接管整片野区资源，带着超高经济差主导每一波小规模团战！`,
        danmaku: `Kanavi这野核发育比中单还肥，一脚踹死脆皮！`,
        triggerChance: 0.54,
      };
    },
  },

  elk: {
    id: 'STAR_ELK_FIGHTER',
    icon: '⚔️',
    name: '敢打敢拼硬刚 AD',
    shortTag: '⚔️硬刚AD',
    voiceStyle: 'adc_aggro',
    evaluate({ player }) {
      return {
        badge: '⚔️ 敢打敢拼·贴脸极限换血',
        shortBadge: '⚔️硬刚',
        laneBonus: 3.4,
        fightBonus: 3.2,
        killWeightMult: 1.24,
        callout: `${player.ign} 毫无畏惧顶着前排强硬输出，硬生生拼出团战血量优势！`,
        danmaku: `Elk真敢打啊！一步不退疯狂点人！`,
        triggerChance: 0.50,
      };
    },
  },

  deft: {
    id: 'STAR_DEFT_RESILIENCE',
    icon: '🦙',
    name: '十年追梦 · 绝境韧性',
    shortTag: '🦙绝境核',
    tiltImmune: true,
    voiceStyle: 'adc_carry',
    evaluate({ player, stageGroup, tCtx }) {
      const late = stageGroup >= 2 || tCtx.isBo5Late;
      return {
        badge: late ? '🦙 绝境韧性·后期大核接管' : '🦙 稳健发育对线老将',
        shortBadge: '🦙韧性',
        laneBonus: 2.2,
        fightBonus: late ? 4.2 : 2.0,
        callout: `${player.ign} 展现永不言弃的老将韧性，后期团战打出成吨持续输出！`,
        danmaku: `羊驼永远值得相信！打到后期看Deft！`,
        triggerChance: 0.52,
      };
    },
  },

  meiko: {
    id: 'STAR_MEIKO_TIMER',
    icon: '⏱️',
    name: '定海神针 · 全图闪现计时',
    shortTag: '⏱️定海针',
    tiltImmune: true,
    voiceStyle: 'sup_brain',
    evaluate({ player }) {
      return {
        badge: '⏱️ 精准记闪·保核与开团兼备',
        shortBadge: '⏱️定海针',
        laneBonus: 2.0,
        fightBonus: 2.6,
        teamAura: 1.6,
        callout: `${player.ign} 极速报完敌方全部闪现 CD，精准把控视野与开团时机！`,
        danmaku: `Meiko真是定海神针，全队节奏稳如泰山！`,
        triggerChance: 0.48,
      };
    },
  },

  ming: {
    id: 'STAR_MING_GLUE',
    icon: '🛡️',
    name: '队内粘合剂 · 极限保核',
    shortTag: '🛡️保核神',
    tiltImmune: true,
    voiceStyle: 'sup_brain',
    evaluate({ player }) {
      return {
        badge: '🛡️ 高情商稳军心·硬辅铁壁开团',
        shortBadge: '🛡️粘合剂',
        laneBonus: 2.2,
        fightBonus: 2.8,
        teamAura: 1.5,
        callout: `${player.ign} 既稳住队内情绪又果断肉身卖血开团，把后排护得严严实实！`,
        danmaku: `小明这波开团+保排双满分！`,
        triggerChance: 0.48,
      };
    },
  },

  rookie: {
    id: 'STAR_ROOKIE_ANCHOR',
    icon: '🔥',
    name: '中路永动机 · 对线定海神针',
    shortTag: '🔥定海针',
    voiceStyle: 'mid_carry',
    evaluate({ player }) {
      return {
        badge: '🔥 线权压制·全图支援核心',
        shortBadge: '🔥永动机',
        laneBonus: 4.0,
        fightBonus: 3.2,
        personalCarryBoost: 2.8,
        callout: `${player.ign} 稳稳把控中路线权并率先动身支援野区，宛如全队永动机！`,
        danmaku: `你可以永远相信宋义进的对线！`,
        triggerChance: 0.54,
      };
    },
  },

  scout: {
    id: 'STAR_SCOUT_COLD',
    icon: '🗡️',
    name: '冷血操作 · 后期大核',
    shortTag: '🗡️冷血核',
    voiceStyle: 'mid_carry',
    evaluate({ player, stageGroup }) {
      return {
        badge: '🗡️ 冷血精准·中后期法核收割',
        shortBadge: '🗡️冷血',
        laneBonus: 2.8,
        fightBonus: stageGroup >= 2 ? 3.8 : 2.4,
        callout: `${player.ign} 面无表情打满完美连招，冷血收割残局！`,
        danmaku: `小学弟这波操作冷血得吓人！`,
        triggerChance: 0.50,
      };
    },
  },

  showmaker: {
    id: 'STAR_SMK_PASSION',
    icon: '🔥',
    name: '中二燃血 · 重铸荣光',
    shortTag: '🔥燃血中',
    voiceStyle: 'mid_roam',
    evaluate({ player, teamGoldDiff }) {
      const comeback = teamGoldDiff < -1000;
      return {
        badge: comeback ? '🔥 重铸荣光·绝境燃血爆发' : '🔥 灵动游走·节奏主宰',
        shortBadge: '🔥燃血',
        laneBonus: 2.8,
        fightBonus: comeback ? 4.2 : 3.0,
        callout: `${player.ign} 燃起斗志疯狂操作拉满，誓要在团战中重铸荣光！`,
        danmaku: `重铸荣光我辈义不容辞！许秀燃起来了！`,
        triggerChance: 0.52,
      };
    },
  },

  gala: {
    id: 'STAR_GALA_CLEANUP',
    icon: '❄️',
    name: '冷静收割机器',
    shortTag: '❄️收割机',
    tiltImmune: true,
    voiceStyle: 'adc_carry',
    evaluate({ player, stageGroup }) {
      return {
        badge: '❄️ 极致冷静·残局五杀嗅觉',
        shortBadge: '❄️收割',
        laneBonus: 2.2,
        fightBonus: stageGroup >= 1 ? 4.0 : 2.2,
        killWeightMult: 1.38,
        callout: `${player.ign} 冷静等待关键控制交出后入场收割，残局宛如冷酷的收割机器！`,
        danmaku: `GALA一旦收割起来根本停不下来！`,
        triggerChance: 0.52,
      };
    },
  },

  zeka: {
    id: 'STAR_ZEKA_CLUTCH',
    icon: '⚡',
    name: '决胜局近战战神',
    shortTag: '⚡决胜神',
    tiltImmune: true,
    voiceStyle: 'mid_carry',
    evaluate({ player, tCtx }) {
      const clutch = tCtx.isKnockout || tCtx.isWorlds || tCtx.isBo5Late;
      return {
        badge: clutch ? '⚡ 淘汰赛战神·近战极限一打三' : '⚡ 强势换血对拼',
        shortBadge: clutch ? '⚡战神' : '⚡对拼',
        laneBonus: clutch ? 4.2 : 2.2,
        fightBonus: clutch ? 4.8 : 2.4,
        callout: `${player.ign} 一到淘汰赛血脉偾张，极限微操单切敌方后排！`,
        danmaku: `大赛Zeka真是战神附体！！根本按不住！`,
        triggerChance: 0.56,
      };
    },
  },

  bengi: {
    id: 'STAR_BENGI_FIREMAN',
    icon: '🚒',
    name: '大心脏救火员 · 黑手控图',
    shortTag: '🚒救火员',
    tiltImmune: true,
    voiceStyle: 'jg_control',
    evaluate({ player, tCtx }) {
      return {
        badge: tCtx.isBo5Late ? '🚒 决胜局救火之神' : '🚒 上帝之右手·反蹲控图',
        shortBadge: '🚒救火',
        laneBonus: 2.0,
        fightBonus: tCtx.isBo5Late ? 4.8 : 2.6,
        objBonus: 3.0,
        teamAura: 1.5,
        callout: `${player.ign} 在最危急的时刻挺身而出，精准反蹲把团队从悬崖边拉了回来！`,
        danmaku: `鸡哥一上场稳如老狗！上帝之右手！`,
        triggerChance: 0.56,
      };
    },
  },

  mlxg: {
    id: 'STAR_MLXG_SUICIDE',
    icon: '🌶️',
    name: '绝食型绝命开团',
    shortTag: '🌶️绝命野',
    varianceMult: 1.25,
    voiceStyle: 'jg_aggro',
    evaluate({ player, rng }) {
      if (rng() < 0.64) {
        return {
          badge: '🌶️ 绝食刷人·无解绕后强开',
          shortBadge: '🌶️绝命开',
          laneBonus: 3.4,
          fightBonus: 4.5,
          csMult: 0.88,
          callout: `${player.ign} 宁愿放弃半片野区也要强行抓死对面核心，绝食节奏令人窒息！`,
          danmaku: `香锅根本不刷野，只刷对面英雄！太莽太帅了！`,
          triggerChance: 0.60,
        };
      }
      return {
        badge: '🌶️ 绝命冲阵遭反包',
        shortBadge: '🌶️上头',
        laneBonus: -0.9,
        fightBonus: -1.3,
        deathWeightMult: 1.32,
        callout: `${player.ign} 强行入侵找机会被敌方提前落位反蹲！`,
        danmaku: `经典锅老师，不是开死对面就是开死自己`,
        triggerChance: 0.46,
      };
    },
  },

  letme: {
    id: 'STAR_LETME_EQUAL',
    icon: '⚖️',
    name: '众生平等 · 团战开团',
    shortTag: '⚖️平等',
    tiltImmune: true,
    voiceStyle: 'top_tank',
    evaluate({ player, laneOppOvr }) {
      const gap = Math.max(0, (laneOppOvr || player.ovr) - player.ovr);
      return {
        badge: '⚖️ 众生平等·拉平上路对位',
        shortBadge: '⚖️平等',
        laneBonus: Math.min(5.5, 1.8 + gap * 0.65),
        fightBonus: 2.8,
        callout: `无论对面是何方顶级上单，${player.ign} 都能发动「众生平等」稳稳打成五五开并在团战精准开团！`,
        danmaku: `众生平等发动！不管对面多强来了都得五五开！`,
        triggerChance: 0.56,
      };
    },
  },

  karsa: {
    id: 'STAR_KARSA_RADAR',
    icon: '📡',
    name: '人肉雷达 · 精准反蹲',
    shortTag: '📡雷达',
    voiceStyle: 'jg_control',
    evaluate({ player, stageGroup }) {
      return {
        badge: '📡 控图雷达·洞悉敌方动线',
        shortBadge: '📡雷达',
        laneBonus: stageGroup <= 1 ? 3.8 : 2.2,
        fightBonus: 2.4,
        objBonus: 3.0,
        callout: `${player.ign} 仿佛开了全图雷达，精准预判敌方打野路线完成致命反蹲！`,
        danmaku: `雷达哥这波反蹲太变态了，对面打野像在裸奔！`,
        triggerChance: 0.54,
      };
    },
  },

  caps: {
    id: 'STAR_CAPS_CLAPS',
    icon: '🃏',
    name: '双面法王（Claps / Craps）',
    shortTag: '🃏法王',
    varianceMult: 1.25,
    voiceStyle: 'mid_roam',
    evaluate({ player, rng }) {
      if (rng() < 0.64) {
        return {
          badge: '🃏 Claps 降临·欧洲法王接管',
          shortBadge: '🃏Claps',
          laneBonus: 4.0,
          fightBonus: 4.6,
          callout: `今天是「Claps」形态！${player.ign} 游走与团战操作行云流水，戏耍对手！`,
          danmaku: `今天是Claps！！欧洲法王又开始秀了！`,
          triggerChance: 0.60,
        };
      }
      return {
        badge: '🃏 Craps 附体·离谱失误',
        shortBadge: '🃏Craps',
        laneBonus: -1.3,
        fightBonus: -1.6,
        deathWeightMult: 1.28,
        callout: `${player.ign} 突然切换「Craps」形态，激进走位白给关键节奏！`,
        danmaku: `哈哈哈Claps一秒变Craps，经典欧洲节目效果！`,
        triggerChance: 0.52,
      };
    },
  },

  doran: {
    id: 'STAR_DORAN_ROLLER',
    icon: '🎢',
    name: '联赛重拳 / 外战过山车',
    shortTag: '🎢过山车',
    varianceMult: 1.22,
    voiceStyle: 'top_tank',
    evaluate({ player, tCtx, rng }) {
      if (tCtx.isInternational && rng() < 0.50) {
        return {
          badge: '🎢 国际赛过山车·迷之送头',
          shortBadge: '🎢犯病',
          laneBonus: -1.2,
          fightBonus: -1.5,
          deathWeightMult: 1.28,
          callout: `${player.ign} 国际赛老毛病发作，上路离奇被单杀或团战脱节！`,
          danmaku: `多兰又开始给对面送温暖了！经典外战过山车`,
          triggerChance: 0.56,
        };
      }
      return {
        badge: '🎢 联赛重拳出击·强势对位',
        shortBadge: '🎢重拳',
        laneBonus: 3.2,
        fightBonus: 2.6,
        callout: `${player.ign} 在上路重拳出击，团战进场果断无比！`,
        danmaku: `多兰今天状态拉满，上路压得死死的！`,
        triggerChance: 0.48,
      };
    },
  },

  kiin: {
    id: 'STAR_KIIN_ROCK',
    icon: '🧱',
    name: '稳定对线磐石',
    shortTag: '🧱磐石',
    tiltImmune: true,
    voiceStyle: 'top_tank',
    evaluate({ player }) {
      return {
        badge: '🧱 顶级对线磐石·几乎不犯错',
        shortBadge: '🧱磐石',
        laneBonus: 3.4,
        fightBonus: 2.8,
        deathWeightMult: 0.78,
        callout: `${player.ign} 上路稳如泰山，换血与防抓细节滴水不漏！`,
        danmaku: `Kiin这上单稳得让人绝望，根本抓不死！`,
        triggerChance: 0.48,
      };
    },
  },

  tarzan: {
    id: 'STAR_TARZAN_ENGINE',
    icon: '🧭',
    name: '刷野控图引擎',
    shortTag: '🧭控图野',
    voiceStyle: 'jg_control',
    evaluate({ player, tCtx }) {
      const nerve = tCtx.isWorldsKnockout && (player.morale || 0) <= 0;
      return {
        badge: nerve ? '🧭 淘汰赛高压波动' : '🧭 野区刷野节奏引擎',
        shortBadge: nerve ? '🧭波动' : '🧭野区神',
        laneBonus: nerve ? -1.4 : 3.4,
        fightBonus: nerve ? -1.8 : 3.0,
        objBonus: nerve ? 0.5 : 3.2,
        callout: nerve
          ? `${player.ign} 在世界赛高压淘汰局中节奏略微迟疑！`
          : `${player.ign} 刷野效率与抓人时机完美平衡，牢牢掌握地图主动权！`,
        danmaku: nerve ? `塔赞外战关键局千万别手软啊！` : `Tarzan这刷野控图节奏真是教科书！`,
        triggerChance: 0.50,
      };
    },
  },

  bdd: {
    id: 'STAR_BDD_CLUTCH',
    icon: '✨',
    name: '绝境中路孤核',
    shortTag: '✨中路核',
    tiltImmune: true,
    voiceStyle: 'mid_carry',
    evaluate({ player, teamGoldDiff }) {
      const behind = teamGoldDiff <= -1500;
      return {
        badge: behind ? '✨ 绝境中核·强行续命' : '✨ 中路节奏稳健发力',
        shortBadge: '✨孤核',
        laneBonus: 3.0,
        fightBonus: behind ? 3.8 : 2.8,
        personalCarryBoost: behind ? 3.8 : 2.0,
        callout: `${player.ign} 扛起全队输出大旗，团战精准大招强行续命！`,
        danmaku: `Bdd又在一个人扛着队伍走了！`,
        triggerChance: 0.50,
      };
    },
  },

  crisp: {
    id: 'STAR_CRISP_ROAM',
    icon: '👁️',
    name: '冠军游走开团',
    shortTag: '👁️游走辅',
    voiceStyle: 'sup_roam',
    evaluate({ player }) {
      return {
        badge: '👁️ 冠军级视野游走与开团',
        shortBadge: '👁️游走',
        laneBonus: 2.2,
        fightBonus: 3.0,
        teamAura: 1.2,
        callout: `${player.ign} 提前做死河道视野并果断先手留人，节奏拉满！`,
        danmaku: `刘青松这波视野+先手开团太干净了！`,
        triggerChance: 0.46,
      };
    },
  },

  xun: {
    id: 'STAR_XUN_TEMPO',
    icon: '⚡',
    name: '野区提速发动机',
    shortTag: '⚡提速野',
    voiceStyle: 'jg_aggro',
    evaluate({ player, stageGroup }) {
      return {
        badge: '⚡ 前中期野区强行提速',
        shortBadge: '⚡提速',
        laneBonus: stageGroup <= 1 ? 3.6 : 2.0,
        fightBonus: 2.8,
        callout: `${player.ign} 疯狂入侵提速带节奏，逼迫对手在未成形前被迫接团！`,
        danmaku: `Xun这前期节奏快得对面头皮发麻！`,
        triggerChance: 0.48,
      };
    },
  },

  wei: {
    id: 'STAR_WEI_COVER',
    icon: '🧭',
    name: '野区保驾护航',
    shortTag: '🧭保核野',
    voiceStyle: 'jg_control',
    evaluate({ player }) {
      return {
        badge: '🧭 精准控龙与边路兜底',
        shortBadge: '🧭保驾',
        laneBonus: 2.4,
        fightBonus: 2.4,
        objBonus: 2.8,
        callout: `${player.ign} 放弃个人刷野专注帮线上稳住节奏与控龙！`,
        danmaku: `Wei这把保驾护航太称职了！`,
        triggerChance: 0.44,
      };
    },
  },

  perkz: {
    id: 'STAR_PERKZ_CLUTCH',
    icon: '😏',
    name: '关键局偷心大心脏',
    shortTag: '😏大心脏',
    tiltImmune: true,
    voiceStyle: 'mid_captain',
    evaluate({ player, tCtx }) {
      return {
        badge: tCtx.isBo5Late ? '😏 决胜局心态博弈大师' : '😏 灵活指挥调度',
        shortBadge: '😏偷心',
        laneBonus: 2.2,
        fightBonus: tCtx.isBo5Late ? 4.4 : 2.6,
        teamAura: 1.4,
        callout: `${player.ign} 关键局笑容从容不迫，一记灵性指挥把对手打乱阵脚！`,
        danmaku: `阿P越到关键局越敢笑，大心脏拉满！`,
        triggerChance: 0.50,
      };
    },
  },

  rekkles: {
    id: 'STAR_REKKLES_SAFE',
    icon: '🛡️',
    name: '极致 KDA 稳健射手',
    shortTag: '🛡️稳健AD',
    voiceStyle: 'adc_carry',
    evaluate({ player }) {
      return {
        badge: '🛡️ 极致保命走位·零失误输出',
        shortBadge: '🛡️KDA王',
        laneBonus: 2.0,
        fightBonus: 2.2,
        deathWeightMult: 0.55,
        callout: `${player.ign} 团战站位稳健到极致，绝不给对手任何切入机会！`,
        danmaku: `欧成这站位，对面刺客看得绝望`,
        triggerChance: 0.44,
      };
    },
  },

  // 经典传奇补充（S2–S16 高频明星）
  mata: {
    id: 'STAR_MATA_VISION', icon: '👁️', name: '视野革命 · 辅助大脑', shortTag: '👁️大脑', tiltImmune: true, voiceStyle: 'sup_brain',
    evaluate: ({ player }) => ({ badge: '👁️ 窒息视野掌控·指挥全局', shortBadge: '👁️视野神', laneBonus: 2.6, fightBonus: 3.2, teamAura: 2.2, callout: `${player.ign} 用教科书般的视野封锁彻底窒息对手地图信息！`, danmaku: `Mata这视野布控简直开了全图挂！`, triggerChance: 0.54 }),
  },
  dandy: {
    id: 'STAR_DANDY_JUG', icon: '👑', name: '野区统治者', shortTag: '👑野王', tiltImmune: true, voiceStyle: 'jg_aggro',
    evaluate: ({ player }) => ({ badge: '👑 野区绝对压制·盲视野反蹲', shortBadge: '👑野王', laneBonus: 4.0, fightBonus: 3.8, objBonus: 3.5, callout: `${player.ign} 将整片野区化作自家后花园，无解节奏碾碎对手！`, danmaku: `DanDy这就是野区之神的压迫感！`, triggerChance: 0.56 }),
  },
  imp: {
    id: 'STAR_IMP_KILLER', icon: '😈', name: '嗜血对线杀神', shortTag: '😈杀神', voiceStyle: 'adc_aggro',
    evaluate: ({ player }) => ({ badge: '😈 嗜血对拼·疯狂压制下路', shortBadge: '😈杀神', laneBonus: 4.4, fightBonus: 3.6, killWeightMult: 1.35, callout: `${player.ign} 带着桀骜笑容疯狂贴脸压血，誓要在下路杀穿对手！`, danmaku: `imp这打法太狂了，看见人就要杀！`, triggerChance: 0.54 }),
  },
  marin: {
    id: 'STAR_MARIN_CAPTAIN', icon: '👑', name: '剑魔/兰博团战统帅', shortTag: '👑上路王', tiltImmune: true, voiceStyle: 'top_carry',
    evaluate: ({ player }) => ({ badge: '👑 顶级绕后 TP · 团战主宰', shortBadge: '👑上单王', laneBonus: 4.0, fightBonus: 4.2, teamAura: 1.5, callout: `${player.ign} 精准把控绕后传送时机，一己之力改写团战天平！`, danmaku: `MaRin这绕后TP太恐怖了！`, triggerChance: 0.54 }),
  },
  smeb: {
    id: 'STAR_SMEB_GOD', icon: '⚡', name: '全能上单天雷', shortTag: '⚡天雷', voiceStyle: 'top_carry',
    evaluate: ({ player }) => ({ badge: '⚡ 全能上路对拼与绕后团控', shortBadge: '⚡天雷', laneBonus: 3.8, fightBonus: 3.8, callout: `${player.ign} 凭顶级对线压制与绕后进场毁灭敌方阵型！`, danmaku: `Smeb绕后进场直接毁天灭地！`, triggerChance: 0.52 }),
  },
  bang: {
    id: 'STAR_BANG_STEADY', icon: '🛡️', name: '双冠稳健后期大核', shortTag: '🛡️双冠C', tiltImmune: true, voiceStyle: 'adc_carry',
    evaluate: ({ player, stageGroup }) => ({ badge: '🛡️ 极致输出效率·团战不死', shortBadge: '🛡️大核', laneBonus: 2.2, fightBonus: stageGroup >= 2 ? 4.0 : 2.4, deathWeightMult: 0.72, callout: `${player.ign} 团战走位稳如磐石，在最极限的位置打满全部伤害！`, danmaku: `Bang在后期团战简直不会死！`, triggerChance: 0.48 }),
  },
  wolf: {
    id: 'STAR_WOLF_ENGAGE', icon: '🐺', name: '决胜团战完美开团', shortTag: '🐺开团神', tiltImmune: true, voiceStyle: 'sup_roam',
    evaluate: ({ player, stageGroup }) => ({ badge: '🐺 决胜局毁灭级先手开团', shortBadge: '🐺神开', laneBonus: 2.0, fightBonus: stageGroup >= 2 ? 4.0 : 2.2, callout: `${player.ign} 找准瞬间破绽完美先手，直接锁定团战胜局！`, danmaku: `Wolf一到团战就化身战神！`, triggerChance: 0.50 }),
  },
  pray: {
    id: 'STAR_PRAY_ARROW', icon: '🏹', name: '玄冥神箭 · 跨图开团', shortTag: '🏹神箭', voiceStyle: 'adc_carry',
    evaluate: ({ player }) => ({ badge: '🏹 跨图先手开团·稳定输出', shortBadge: '🏹神箭', laneBonus: 2.8, fightBonus: 3.4, callout: `${player.ign} 远距离神级先手精准定住敌方关键人物！`, danmaku: `PraY这先手太准了，直接打断对面回城节奏！`, triggerChance: 0.50 }),
  },
  score: {
    id: 'STAR_SCORE_MACRO', icon: '🎯', name: '老辣节奏控图大师', shortTag: '🎯老队长', voiceStyle: 'jg_control',
    evaluate: ({ player }) => ({ badge: '🎯 老辣抓人路线·野区掌控', shortBadge: '🎯节奏神', laneBonus: 3.0, fightBonus: 2.8, objBonus: 2.8, callout: `${player.ign} 用大师级的野区节奏牢牢牵制对手三路！`, danmaku: `老队长Score这节奏把控太老道了！`, triggerChance: 0.48 }),
  },
  flandre: {
    id: 'STAR_FLANDRE_POOL', icon: '🎭', name: '英雄海科研上单', shortTag: '🎭英雄海', voiceStyle: 'top_tank',
    evaluate: ({ player }) => ({ badge: '🎭 杂技英雄海·奇招破局', shortBadge: '🎭科研', laneBonus: 2.8, fightBonus: 3.0, callout: `${player.ign} 掏出拿手细节打乱对手对线预期，团战游刃有余！`, danmaku: `圣枪哥这细节老油条了！`, triggerChance: 0.46 }),
  },
  peyz: {
    id: 'STAR_PEYZ_PRODIGY', icon: '⚡', name: '少年锐气收割机', shortTag: '⚡锐气AD', voiceStyle: 'adc_aggro',
    evaluate: ({ player }) => ({ badge: '⚡ 少年锋芒·团战疯狂收割', shortBadge: '⚡收割', laneBonus: 2.8, fightBonus: 3.4, killWeightMult: 1.30, callout: `${player.ign} 展现出初生牛犊不怕虎的收割锋芒，团战输出极度丝滑！`, danmaku: `Peyz这团战收割效率太夸张了！`, triggerChance: 0.48 }),
  },
  creme: {
    id: 'STAR_CREME_ASSASSIN', icon: '🗡️', name: '刺客对拼狂徒', shortTag: '🗡️对拼狂', voiceStyle: 'mid_carry',
    evaluate: ({ player }) => ({ badge: '🗡️ 极限近身对拼·杀心拉满', shortBadge: '🗡️刺客', laneBonus: 3.2, fightBonus: 3.0, killWeightMult: 1.24, callout: `${player.ign} 抓住走位失误果断贴脸全套爆发打残对手！`, danmaku: `小奶油这手近战对拼太敢上了！`, triggerChance: 0.48 }),
  },
  shanks: {
    id: 'STAR_SHANKS_GRIT', icon: '🔥', name: '绝境硬汉中单', shortTag: '🔥硬汉', tiltImmune: true, voiceStyle: 'mid_carry',
    evaluate: ({ player }) => ({ badge: '🔥 绝境敢打敢拼·稳健输出', shortBadge: '🔥硬汉', laneBonus: 2.8, fightBonus: 3.2, callout: `${player.ign} 顶住压力打满关键输出，绝不退缩！`, danmaku: `Shanks这把打得太硬气了！`, triggerChance: 0.46 }),
  },
  ambition: {
    id: 'STAR_AMBITION_VET', icon: '🐺', name: '铁血老将运营统帅', shortTag: '🐺安掌门', tiltImmune: true, voiceStyle: 'jg_control',
    evaluate: ({ player }) => ({ badge: '🐺 铁血纪律·窒息运营', shortBadge: '🐺纪律', laneBonus: 2.0, fightBonus: 3.2, teamAura: 2.0, objBonus: 2.6, callout: `${player.ign} 用钢铁般的团队纪律调度全队，步步蚕食对手资源！`, danmaku: `安掌门一控起图来对面根本喘不过气！`, triggerChance: 0.50 }),
  },
  weixiao: {
    id: 'STAR_WEIXIAO_ADC', icon: '👑', name: 'ADC 定义者 · 极致补刀走A', shortTag: '👑大王', tiltImmune: true, voiceStyle: 'adc_carry',
    evaluate: ({ player }) => ({ badge: '👑 大王降临·教科书补刀与走A', shortBadge: '👑大王', laneBonus: 4.2, csMult: 1.15, fightBonus: 3.8, callout: `${player.ign} 展现出定义 ADC 位置的补刀基本功与极限走 A 拉扯！`, danmaku: `微笑这走A补刀放到哪个年代都是教科书！`, triggerChance: 0.54 }),
  },
  madlife: {
    id: 'STAR_MADLIFE_HOOK', icon: '🪝', name: '辅助之神 · 预判神钩', shortTag: '🪝M神', voiceStyle: 'sup_roam',
    evaluate: ({ player }) => ({ badge: '🪝 M神附体·盲视野预判神开', shortBadge: '🪝M神', laneBonus: 3.0, fightBonus: 4.0, callout: `${player.ign} 预判敌方闪现落点精准命中致命先手，全场沸腾！`, danmaku: `MadLife！！这就是辅助之神的预判！`, triggerChance: 0.54 }),
  },
};

/**
 * 通用特质标签池（覆盖全库 1,150+ 未定制明星的 NPC，按 trait 文本与十维画像自动分配）
 */
const GENERIC_TRAITS = {
  CLUTCH_HEART: {
    id: 'GEN_CLUTCH', icon: '💎', name: '大心脏', shortTag: '💎大心脏', tiltImmune: true, voiceStyle: 'captain',
    evaluate: ({ player, stageGroup, tCtx }) => ({
      badge: '💎 大心脏·关键团稳健发挥', shortBadge: '💎大心脏',
      laneBonus: 0.8, fightBonus: (stageGroup >= 2 || tCtx.isBo5Late) ? 3.2 : 1.0,
      callout: `${player.ign} 在高压决胜局展现大心脏，操作毫不手软！`, triggerChance: 0.36,
    }),
  },
  MECH_PRODIGY: {
    id: 'GEN_MECH', icon: '⚡', name: '操作怪', shortTag: '⚡操作怪', voiceStyle: 'carry',
    evaluate: ({ player }) => ({
      badge: '⚡ 顶级微操·对拼占优', shortBadge: '⚡操作怪',
      laneBonus: 2.6, fightBonus: 2.2, killWeightMult: 1.18,
      callout: `${player.ign} 凭借细腻操作完成极限换血与拉扯！`, triggerChance: 0.34,
    }),
  },
  BLUE_COLLAR: {
    id: 'GEN_TANK', icon: '🛡️', name: '蓝领抗压', shortTag: '🛡️抗压', tiltImmune: true, voiceStyle: 'tank',
    evaluate: ({ player }) => ({
      badge: '🛡️ 蓝领抗压·稳健止损', shortBadge: '🛡️抗压',
      laneBonus: 1.8, fightBonus: 1.8, deathWeightMult: 0.82,
      callout: `${player.ign} 抗住边路压力稳稳吃下经济，为团队扛起前排！`, triggerChance: 0.30,
    }),
  },
  COINFLIP: {
    id: 'GEN_COINFLIP', icon: '🎲', name: '神经刀', shortTag: '🎲神经刀', varianceMult: 1.18, voiceStyle: 'aggro',
    evaluate: ({ player, rng }) => rng() < 0.56
      ? { badge: '🎲 神经刀爆发·上限拉满', shortBadge: '🎲爆种', laneBonus: 2.8, fightBonus: 3.0, callout: `${player.ign} 突然触发爆种手感，打出超乎预期的神级操作！`, triggerChance: 0.40 }
      : { badge: '🎲 神经刀波动·走位激进', shortBadge: '🎲波动', laneBonus: -1.0, fightBonus: -1.1, deathWeightMult: 1.22, callout: `${player.ign} 状态突然起伏，走位激进露出破绽！`, triggerChance: 0.34 },
  },
  LATE_SCALER: {
    id: 'GEN_SCALER', icon: '⏳', name: '慢热大核', shortTag: '⏳大核', voiceStyle: 'carry',
    evaluate: ({ player, stageGroup }) => ({
      badge: stageGroup >= 2 ? '⏳ 后期大核成形·接管团战' : '⏳ 稳健发育憋大件',
      shortBadge: '⏳大核',
      laneBonus: stageGroup === 0 ? -0.6 : 1.6,
      fightBonus: stageGroup >= 2 ? 3.2 : 0.6,
      csMult: 1.08,
      callout: `${player.ign} 顺利熬过前期发育曲线，中后期团战伤害开始接管战场！`, triggerChance: 0.34,
    }),
  },
  VET_COMMANDER: {
    id: 'GEN_VET', icon: '🧠', name: '老将指挥', shortTag: '🧠指挥', tiltImmune: true, voiceStyle: 'captain',
    evaluate: ({ player }) => ({
      badge: '🧠 老将经验·团队大局观', shortBadge: '🧠指挥',
      laneBonus: 0.8, fightBonus: 1.8, teamAura: 1.4,
      callout: `${player.ign} 凭丰富的赛场经验及时指挥团队转线与控图！`, triggerChance: 0.34,
    }),
  },
  TEMPO_ENGINE: {
    id: 'GEN_TEMPO', icon: '🔥', name: '节奏发动机', shortTag: '🔥节奏', voiceStyle: 'roam',
    evaluate: ({ player, stageGroup }) => ({
      badge: '🔥 前中期游走提速', shortBadge: '🔥节奏',
      laneBonus: stageGroup <= 1 ? 2.6 : 1.0, fightBonus: 1.8, objBonus: 1.8,
      callout: `${player.ign} 主动寻找支援与小规模遭遇战窗口，把比赛节奏拉快！`, triggerChance: 0.34,
    }),
  },
  LANE_BULLY: {
    id: 'GEN_BULLY', icon: '⚔️', name: '对线莽夫', shortTag: '⚔️压线', voiceStyle: 'aggro',
    evaluate: ({ player, stageGroup }) => ({
      badge: '⚔️ 强硬换血·线权压制', shortBadge: '⚔️莽夫',
      laneBonus: stageGroup <= 1 ? 3.2 : 1.2, fightBonus: 1.2, deathWeightMult: 1.15,
      callout: `${player.ign} 线上打法极其凶悍，不断逼迫对手交血交技能！`, triggerChance: 0.34,
    }),
  },
};

/**
 * 主角开场建档「优势能力 / 弱点风险」到局内效果的映射表
 */
const PROTAG_ADV_MAP = [
  { key: '大心脏', icon: '💎', shortTag: '💎大心脏', tiltImmune: true, apply: (ctx) => ({ fightBonus: (ctx.stageGroup >= 2 || ctx.tCtx.isBo5Late) ? 3.2 : 1.0, badge: '💎 主角特性「大心脏」· 关键团稳健发挥' }) },
  { key: '抗压能力', icon: '🛡️', shortTag: '🛡️抗压', tiltImmune: true, apply: (ctx) => ({ laneBonus: ctx.teamGoldDiff < 0 ? 2.4 : 1.0, fightBonus: 1.4, badge: '🛡️ 主角特性「抗压能力」· 顶住压力操作不变形' }) },
  { key: '补刀稳定性', icon: '🌾', shortTag: '🌾稳补刀', apply: () => ({ csMult: 1.12, laneBonus: 1.6, badge: '🌾 主角特性「补刀稳定性」· 线上发育稳步领先' }) },
  { key: '对线换血判断', icon: '⚔️', shortTag: '⚔️换血', apply: (ctx) => ({ laneBonus: ctx.stageGroup <= 1 ? 2.8 : 1.0, badge: '⚔️ 主角特性「对线换血判断」· 精准卡CD压低血线' }) },
  { key: '塔下抗压', icon: '🏰', shortTag: '🏰塔下稳', apply: (ctx) => ({ laneBonus: ctx.enemyChoiceId === 'DIVE_SIDELANE' ? 3.5 : 1.2, deathWeightMult: 0.85, badge: '🏰 主角特性「塔下抗压」· 极限化解越塔强杀' }) },
  { key: '技能命中稳定性', icon: '🎯', shortTag: '🎯准度', apply: () => ({ fightBonus: 2.2, laneBonus: 1.4, badge: '🎯 主角特性「技能命中稳定性」· 关键控制弹无虚发' }) },
  { key: '走A与拉扯', icon: '💨', shortTag: '💨拉扯', apply: () => ({ fightBonus: 2.4, personalCarryBoost: 2.0, badge: '💨 主角特性「走A与拉扯」· 极限身位拉扯打满输出' }) },
  { key: '视野与排眼', icon: '👁️', shortTag: '👁️视野', apply: () => ({ objBonus: 2.2, teamAura: 0.9, badge: '👁️ 主角特性「视野与排眼」· 提前排净资源区盲区' }) },
  { key: '防Gank意识', icon: '📡', shortTag: '📡防抓', apply: (ctx) => ({ laneBonus: (ctx.enemyChoiceId === 'JUNGLE_OBJECTIVE' || ctx.enemyChoiceId === 'PICK_OFF') ? 3.2 : 1.0, deathWeightMult: 0.85, badge: '📡 主角特性「防Gank意识」· 提前嗅到危险化解绕后' }) },
  { key: '极限反应', icon: '⚡', shortTag: '⚡极反', apply: () => ({ fightBonus: 2.2, deathWeightMult: 0.82, badge: '⚡ 主角特性「极限反应」· 0.2秒闪现躲掉致命先手' }) },
  { key: '场上指挥', icon: '📣', shortTag: '📣指挥', apply: () => ({ teamAura: 2.0, fightBonus: 1.2, badge: '📣 主角特性「场上指挥」· 清晰口令拉齐全队协同' }) },
  { key: '控龙与先锋节奏', icon: '🐉', shortTag: '🐉控图', apply: () => ({ objBonus: 2.8, badge: '🐉 主角特性「控龙与先锋节奏」· 提前落位掌控史诗资源' }) },
  { key: '团战站位', icon: '🎯', shortTag: '🎯站位', apply: (ctx) => ({ fightBonus: ctx.stageGroup >= 1 ? 2.4 : 0.8, deathWeightMult: 0.84, badge: '🎯 主角特性「团战站位」· 完美输出位置无人能触' }) },
  { key: '开团与接团', icon: '💥', shortTag: '💥开团', apply: (ctx) => ({ fightBonus: ctx.stageGroup >= 1 ? 2.6 : 0.8, badge: '💥 主角特性「开团与接团」· 果断抓住敌方脱节瞬间' }) },
  { key: '保护与反打', icon: '🛡️', shortTag: '🛡️反打', apply: (ctx) => ({ fightBonus: ctx.choiceId === 'COUNTER_ENGAGE' ? 3.2 : 1.6, badge: '🛡️ 主角特性「保护与反打」· 拆火反手逆转阵型' }) },
  { key: '经济转化', icon: '💰', shortTag: '💰转化', apply: (ctx) => ({ fightBonus: ctx.teamGoldDiff > 1000 ? 2.8 : 1.0, badge: '💰 主角特性「经济转化」· 优势滚雪球高效推塔' }) },
  { key: '劣势止损', icon: '🧱', shortTag: '🧱止损', apply: (ctx) => ({ fightBonus: ctx.teamGoldDiff < -1500 ? 2.8 : 0.8, badge: '🧱 主角特性「劣势止损」· 逆风稳住经济寻找翻盘窗' }) },
  { key: '边线处理', icon: '🗡️', shortTag: '🗡️边线', apply: (ctx) => ({ laneBonus: SPLIT_CHOICES.has(ctx.choiceId) ? 3.0 : 1.0, badge: '🗡️ 主角特性「边线处理」· 精准兵线牵制敌方支援' }) },
];

const PROTAG_WEAK_MAP = [
  { key: '防Gank差', icon: '⚠️', shortTag: '⚠️易被抓', apply: (ctx) => (ctx.enemyChoiceId === 'JUNGLE_OBJECTIVE' || ctx.enemyChoiceId === 'PICK_OFF' || ctx.enemyChoiceId === 'DIVE_SIDELANE') ? { laneBonus: -1.8, deathWeightMult: 1.22, badge: '⚠️ 主角弱点「防Gank差」暴露 · 压线过深被抓' } : null },
  { key: '视野习惯差', icon: '⚠️', shortTag: '⚠️缺视野', apply: (ctx) => OBJ_CHOICES.has(ctx.choiceId) ? { objBonus: -1.6, fightBonus: -1.0, badge: '⚠️ 主角弱点「视野习惯差」暴露 · 河道漆黑吃亏' } : null },
  { key: '支援慢半拍', icon: '⚠️', shortTag: '⚠️支援慢', apply: (ctx) => (ctx.choiceId === 'JUNGLE_OBJECTIVE' || ctx.choiceId === 'DIVE_SIDELANE') ? { fightBonus: -1.4, badge: '⚠️ 主角弱点「支援慢半拍」· 河道碰撞晚到一步' } : null },
  { key: '团战站位激进', icon: '⚠️', shortTag: '⚠️易暴毙', apply: (ctx) => ctx.stageGroup >= 1 ? { fightBonus: -1.0, deathWeightMult: 1.24, badge: '⚠️ 主角弱点「团战站位激进」· 靠前吃控险些暴毙' } : null },
  { key: '团战站位保守', icon: '⚠️', shortTag: '⚠️偏保守', apply: (ctx) => ctx.stageGroup >= 1 ? { fightBonus: -1.4, killWeightMult: 0.85, badge: '⚠️ 主角弱点「团战站位保守」· 输出略显畏缩' } : null },
  { key: '开团脱节', icon: '⚠️', shortTag: '⚠️易脱节', apply: (ctx) => AGGRO_CHOICES.has(ctx.choiceId) ? { fightBonus: -1.5, badge: '⚠️ 主角弱点「开团脱节」· 先手进场队友没跟上' } : null },
  { key: '技能命中波动', icon: '⚠️', shortTag: '⚠️手感稳差', apply: (ctx) => ctx.rng() < 0.38 ? { fightBonus: -1.5, laneBonus: -1.0, badge: '⚠️ 主角弱点「技能命中波动」· 关键技能空掉' } : null },
  { key: '心态易崩', icon: '💢', shortTag: '💢易红温', apply: (ctx) => (ctx.player.d >= 3 || ctx.teamGoldDiff <= -3000) ? { fightBonus: -1.4, badge: '💢 主角弱点「心态易崩」触发 · 连失节奏操作变形' } : null },
  { key: '沟通障碍', icon: '⚠️', shortTag: '⚠️缺沟通', apply: () => ({ teamAura: -1.0, badge: '⚠️ 主角弱点「沟通障碍」· 队内报点配合略显生涩' }) },
  { key: '兵线理解差', icon: '⚠️', shortTag: '⚠️兵线差', apply: (ctx) => ctx.stageGroup <= 1 ? { csMult: 0.92, laneBonus: -1.2, badge: '⚠️ 主角弱点「兵线理解差」· 回城时机亏掉兵线' } : null },
];

/**
 * 为任意选手（明星 / 普通 NPC / 主角）解析其局内特性档案
 */
export function resolvePlayerTraitProfile(player, tCtx = {}, rng = Math.random) {
  if (player.isProtagonist) {
    const advStr = Array.isArray(player.advantages) ? player.advantages.join('、') : String(player.advantages || '');
    const weakStr = Array.isArray(player.weaknesses) ? player.weaknesses.join('、') : String(player.weaknesses || '');
    const matchedAdv = PROTAG_ADV_MAP.filter((m) => advStr.includes(m.key));
    const matchedWeak = PROTAG_WEAK_MAP.filter((m) => weakStr.includes(m.key));
    if (Number(player.clutchBonus) > 0 && !matchedAdv.some((m) => m.key === '大心脏')) {
      matchedAdv.unshift(PROTAG_ADV_MAP[0]);
    }
    const primary = matchedAdv[0] || null;
    const tiltImmune = matchedAdv.some((m) => m.tiltImmune) && !matchedWeak.some((m) => m.key === '心态易崩');
    return {
      source: 'protagonist',
      id: primary ? `PROTAG_${primary.key}` : 'PROTAG_DEFAULT',
      icon: primary ? primary.icon : '★',
      name: matchedAdv.length ? matchedAdv.slice(0, 2).map((m) => m.key).join(' / ') : '全能职业新星',
      shortTag: primary ? primary.shortTag : '★主角',
      tiltImmune,
      varianceMult: 1.0,
      voiceStyle: 'protagonist',
      matchedAdv,
      matchedWeak,
      state: {},
    };
  }

  // 1. 优先命中 55+ 明星定制特性
  const starKey = normalizeStarKey(player.ign || player.fullName || '');
  const star = STAR_PLAYER_TRAITS[starKey];
  if (star) {
    const initState = typeof star.initForMatch === 'function' ? star.initForMatch(player, tCtx, rng) : {};
    let shortTag = star.shortTag;
    if (starKey === '369' && initState.diceFace) shortTag = `🎲${initState.diceFace}${initState.diceFace}${initState.diceFace}`;
    if (starKey === 'xiaohu') shortTag = tCtx.isSpring ? '🌸春虎帝' : tCtx.isSummer ? '🍂夏捞比' : '🐯老队长';
    return {
      source: 'star',
      id: star.id,
      starKey,
      icon: star.icon,
      name: star.name,
      shortTag,
      tiltImmune: Boolean(star.tiltImmune),
      varianceMult: star.varianceMult || 1.0,
      voiceStyle: star.voiceStyle || 'balanced',
      starDef: star,
      state: initState,
    };
  }

  // 2. 其余 1,150+ NPC 按 trait 文本关键词 + 十维能力画像自动分配通用特性
  const txt = String(player.trait || '');
  const ab = player.ability || {};
  let pickedKey = null;

  if (/大心脏|冷静|救火|冰山|稳健|沉稳|韧性/.test(txt)) pickedKey = 'CLUTCH_HEART';
  else if (/神经刀|波动|嗜血|装杯|上头|莽|赌/.test(txt)) pickedKey = 'COINFLIP';
  else if (/指挥|大脑|老辣|老队长|粘合剂|沟通|计时/.test(txt)) pickedKey = 'VET_COMMANDER';
  else if (/操作怪|天赋|秀|刺客|单杀|武痴/.test(txt)) pickedKey = 'MECH_PRODIGY';
  else if (/抗压|肉盾|城墙|蓝领|防守/.test(txt)) pickedKey = 'BLUE_COLLAR';
  else if (/游走|节奏|入侵|进攻|开团/.test(txt)) pickedKey = 'TEMPO_ENGINE';
  else if (/慢热|后期|补刀|发育|大核/.test(txt)) pickedKey = 'LATE_SCALER';
  else {
    // 按十维数值决定性映射
    const atk = Number(ab.进攻) || 80;
    const def = Number(ab.防守) || 80;
    const dev = Number(ab.发育) || 80;
    const mech = Number(ab.操作) || 80;
    const sup = Number(ab.支援) || 80;
    const com = Number(ab.沟通) || 80;
    if (com >= 86 || (player.role === 'SUP' && (Number(ab.意识) || 80) >= 84)) pickedKey = 'VET_COMMANDER';
    else if (mech >= 88 && atk >= 85) pickedKey = 'MECH_PRODIGY';
    else if (player.role === 'JUG' || sup >= 86) pickedKey = 'TEMPO_ENGINE';
    else if (player.role === 'ADC' || dev >= 87) pickedKey = 'LATE_SCALER';
    else if (def >= atk + 3) pickedKey = 'BLUE_COLLAR';
    else if (atk >= def + 5) pickedKey = 'LANE_BULLY';
    else pickedKey = 'CLUTCH_HEART';
  }

  const defObj = GENERIC_TRAITS[pickedKey] || GENERIC_TRAITS.BLUE_COLLAR;
  return {
    source: 'generic',
    id: defObj.id,
    icon: defObj.icon,
    name: defObj.name,
    shortTag: defObj.shortTag,
    tiltImmune: Boolean(defObj.tiltImmune),
    varianceMult: defObj.varianceMult || 1.0,
    voiceStyle: defObj.voiceStyle || 'balanced',
    genericDef: defObj,
    state: {},
  };
}

/**
 * 评估单个选手在本波交锋中的特性效果
 */
export function evaluatePlayerTraitForWave({
  player,
  stageGroup = 0,
  choiceId = '',
  enemyChoiceId = '',
  teamGoldDiff = 0,
  laneOppOvr = 82,
  tCtx = {},
  rng = Math.random,
}) {
  const prof = player.traitProfile;
  if (!prof) {
    return { laneBonus: 0, fightBonus: 0, objBonus: 0, teamAura: 0, csMult: 1, killWeightMult: 1, deathWeightMult: 1, personalCarryBoost: 0, triggered: null };
  }

  const base = {
    laneBonus: 0,
    fightBonus: 0,
    objBonus: 0,
    teamAura: 0,
    csMult: 1,
    killWeightMult: 1,
    deathWeightMult: 1,
    personalCarryBoost: 0,
    moraleHint: 0,
    triggered: null,
  };

  if (prof.source === 'protagonist') {
    const evalCtx = { player, stageGroup, choiceId, enemyChoiceId, teamGoldDiff, laneOppOvr, tCtx, rng };
    const hits = [];
    for (const adv of prof.matchedAdv || []) {
      const r = adv.apply(evalCtx);
      if (r) {
        base.laneBonus += r.laneBonus || 0;
        base.fightBonus += r.fightBonus || 0;
        base.objBonus += r.objBonus || 0;
        base.teamAura += r.teamAura || 0;
        if (r.csMult) base.csMult *= r.csMult;
        if (r.killWeightMult) base.killWeightMult *= r.killWeightMult;
        if (r.deathWeightMult) base.deathWeightMult *= r.deathWeightMult;
        base.personalCarryBoost += r.personalCarryBoost || 0;
        hits.push({ badge: r.badge, score: Math.abs(r.fightBonus || 0) + Math.abs(r.laneBonus || 0) + Math.abs(r.objBonus || 0) + Math.abs(r.teamAura || 0), isWeak: false });
      }
    }
    for (const wk of prof.matchedWeak || []) {
      const r = wk.apply(evalCtx);
      if (r) {
        base.laneBonus += r.laneBonus || 0;
        base.fightBonus += r.fightBonus || 0;
        base.objBonus += r.objBonus || 0;
        base.teamAura += r.teamAura || 0;
        if (r.csMult) base.csMult *= r.csMult;
        if (r.killWeightMult) base.killWeightMult *= r.killWeightMult;
        if (r.deathWeightMult) base.deathWeightMult *= r.deathWeightMult;
        base.moraleHint += r.moraleHint || 0;
        hits.push({ badge: r.badge, score: Math.abs(r.fightBonus || 0) + Math.abs(r.laneBonus || 0) + 1.2, isWeak: true });
      }
    }
    // 若建档未填优势词条，赋予职业选手均衡基准（避免主角比通用 NPC 凭空少一档特性分）
    if (!prof.matchedAdv?.length && !prof.matchedWeak?.length) {
      base.laneBonus = 1.2;
      base.fightBonus = 1.4;
      return base;
    }
    // 软封顶防主角堆词条数值失控
    base.laneBonus = Math.max(-4.5, Math.min(4.5, base.laneBonus));
    base.fightBonus = Math.max(-4.5, Math.min(4.5, base.fightBonus));
    base.objBonus = Math.max(-3.5, Math.min(3.5, base.objBonus));
    base.teamAura = Math.max(-2.5, Math.min(2.5, base.teamAura));

    if (hits.length && rng() < 0.46) {
      const top = hits.sort((a, b) => b.score - a.score)[0];
      const badgeTxt = `${top.badge}`;
      const requiresDeath = top.isWeak && /被抓|暴毙|送|白给|脱节/.test(badgeTxt);
      const isMacroSafe = !top.isWeak && /补刀|稳健|发育|视野|控图|抗压|止损|兵线|边线|指挥/.test(badgeTxt);
      base.triggered = {
        side: player.side,
        playerIgn: player.ign,
        fullName: player.fullName,
        roleCn: player.roleCn,
        icon: top.isWeak ? '⚠️' : prof.icon,
        badge: top.badge,
        callout: `${player.fullName} 触发 ${top.badge}！`,
        danmaku: top.isWeak ? `${player.ign}老毛病又犯了，这波被抓到弱点了！` : `${player.ign}这波基本功细节拉满！`,
        isNegative: top.isWeak,
        requiresDeath,
        isMacroSafe,
        priority: top.score + 1.2,
      };
    }
    return base;
  }

  const def = prof.source === 'star' ? prof.starDef : prof.genericDef;
  if (!def || typeof def.evaluate !== 'function') return base;
  const res = def.evaluate({ player, stageGroup, choiceId, enemyChoiceId, teamGoldDiff, laneOppOvr, tCtx, rng }) || {};

  if (res.shortBadge) player.traitShortTag = res.shortBadge;
  base.laneBonus = res.laneBonus || 0;
  base.fightBonus = res.fightBonus || 0;
  base.objBonus = res.objBonus || 0;
  base.teamAura = res.teamAura || 0;
  base.csMult = res.csMult || 1;
  base.killWeightMult = res.killWeightMult || 1;
  base.deathWeightMult = res.deathWeightMult || 1;
  base.personalCarryBoost = res.personalCarryBoost || 0;
  base.moraleHint = res.moraleHint || 0;

  const chance = res.triggerChance ?? (prof.source === 'star' ? 0.52 : 0.28);
  if (res.badge && res.callout && rng() < chance) {
    const mag = Math.abs(base.fightBonus) + Math.abs(base.laneBonus) + Math.abs(base.objBonus) + Math.abs(base.teamAura);
    const fullTxt = `${res.badge} ${res.callout}`;
    const isNegative = (base.fightBonus + base.laneBonus) < -0.4 || (base.deathWeightMult || 1) >= 1.2;
    const requiresDeath = isNegative && /被秒|暴毙|送先手|白给|送头|0-8|遭抓|反包|高危开团|被单杀|被抓|军训/.test(fullTxt);
    const hasCombatText = /开团|单杀|反杀|收割|暴毙|被秒|白给|送头|送先手|高危开团|越塔|抢龙|冲阵|绕后|军训|斩杀|追杀|换血|脸探|对拼|决战/.test(fullTxt);
    const isMacroSafe = !isNegative && !hasCombatText && /补刀|发育|控图|反蹲|运营|切屏|指挥|抗压|兵线|视野|稳健|节奏|刷野|粘合/.test(fullTxt);
    base.triggered = {
      side: player.side,
      playerIgn: player.ign,
      fullName: player.fullName,
      roleCn: player.roleCn,
      icon: prof.icon,
      badge: res.badge,
      callout: res.callout,
      danmaku: res.danmaku || '',
      isNegative,
      requiresDeath,
      isMacroSafe,
      priority: mag + (prof.source === 'star' ? 3.5 : 0.5),
    };
  }
  return base;
}

/**
 * 动态士气/心态元数据
 */
export function getMoraleMeta(morale = 0) {
  const m = Math.max(-2, Math.min(2, Math.round(Number(morale) || 0)));
  if (m >= 2) return { level: 2, icon: '🔥', label: '手感爆棚', powerBonus: 2.2, color: '#fb923c' };
  if (m === 1) return { level: 1, icon: '✨', label: '手感火热', powerBonus: 1.1, color: '#ffd875' };
  if (m === -1) return { level: -1, icon: '🧊', label: '状态微凉', powerBonus: -1.1, color: '#93c5fd' };
  if (m <= -2) return { level: -2, icon: '💢', label: '心态红温', powerBonus: -2.4, color: '#f87171' };
  return { level: 0, icon: '', label: '平稳', powerBonus: 0, color: '#9ba7b8' };
}

/**
 * 每波结束后更新 10 位选手的实时心态/手感（大心脏选手抵抗红温下滑）
 */
export function updatePlayerMoraleAfterWave({ player, wonFight, wonLane, killsThisWave, deathsThisWave, moraleHint = 0 }) {
  const cur = Number(player.morale) || 0;
  let delta = moraleHint || 0;
  if (killsThisWave >= 2) delta += 1;
  else if (wonFight && wonLane && killsThisWave >= 1) delta += 1;
  else if (!wonFight && deathsThisWave >= 1 && !wonLane) delta -= 1;
  if (deathsThisWave >= 2) delta -= 1;

  // 自然向 0 温和回归（避免一次红温锁死一整场）
  if (delta === 0 && cur !== 0) {
    delta = cur > 0 ? -0.35 : 0.35;
  }

  let next = cur + delta;
  // 大心脏 / 抗压特性对负面红温具有强抗性（不易跌破 -1，且不会进入 -2 红温）
  if (player.traitProfile?.tiltImmune && next < 0) {
    next = Math.max(-0.5, next * 0.4);
  }
  player.morale = Math.max(-2, Math.min(2, Math.round(next)));
  return player.morale;
}

/**
 * 队内语音 Call 生成器（V2.5.1 职业麦克风 Mic Check 重写版）：
 * - 严格按位置分工（ADC 只喊发育/保排/输出/控龙，绝不带头喊蹲草抓上单开团！）
 * - 严格按真实局势（大劣势绝不吹牛“视野全做好了强接龙”或“借兵线优势推高地”，改报真实止损/偷龙/抓脱节）
 * - 过滤战绩大崩的队友瞎指挥，优先让打野/辅助/指挥型中上发声
 * - 彻底去除“执行【按钮全名】”机器念菜单腔，改为短促接地气的 LPL/LCK 队内语音风格
 */
export function generateTeammateVoiceCall({ sim, node, rng = Math.random }) {
  if (!sim || !node || !Array.isArray(node.choices) || !node.choices.length) return null;
  const userTeam = sim.teams[sim.userSide];
  const enemySide = sim.userSide === 'BLUE' ? 'RED' : 'BLUE';
  const enemyTeam = sim.teams[enemySide];
  const teammates = userTeam.players.filter((p) => !p.isProtagonist);
  if (!teammates.length) return null;

  const goldDiff = sim.userSide === 'BLUE'
    ? sim.teams.BLUE.gold - sim.teams.RED.gold
    : sim.teams.RED.gold - sim.teams.BLUE.gold;
  const minute = Number(node.minute || sim.minute || 4);
  const stageGroup = node.stageGroup ?? Math.min(3, Math.floor((sim.nodeIndex || 0) / 3));
  const choices = node.choices;

  // 各位置允许喊的合理战术白名单（彻底杜绝 ADC 喊蹲草开团等野狗 Call！）
  const ROLE_FORBIDDEN_CHOICES = {
    ADC: new Set(['PICK_OFF', 'DIVE_SIDELANE', 'ALL_IN_ENGAGE', 'BASE_RACE']),
    SUP: new Set(['BASE_RACE']),
    TOP: new Set([]),
    JUG: new Set([]),
    MID: new Set([]),
  };

  // 1. 先按真实局势 + 队内综合条件选出最像职业队主指挥的发声队友（大崩盘战绩者与上一波刚发过言者降权，杜绝同一人霸麦复读）
  const prevCallerIgn = sim.activeVoiceCall?.callerIgn || '';
  const caller = [...teammates].sort((a, b) => {
    const score = (p) => {
      const kdaBad = (p.d >= 3 && p.k === 0 && p.a <= 1) || (p.d - p.k >= 3);
      let s = (p.ovr || 80) * 0.22 + (p.morale || 0) * 3.0 + rng() * 11;
      if (p.role === 'JUG' || p.role === 'SUP') s += 6;
      else if (p.role === 'MID') s += 4.5;
      else if (p.role === 'TOP') s += 2;
      else if (p.role === 'ADC') s -= 1.5;
      if (p.traitProfile?.source === 'star') s += 2;
      if (/指挥|大脑|老队长/.test(p.traitProfile?.name || '')) s += 6;
      if (prevCallerIgn && p.ign === prevCallerIgn) s -= 9;
      if (kdaBad) s -= 16;
      const forbid = ROLE_FORBIDDEN_CHOICES[p.role];
      if (forbid && choices.every((c) => forbid.has(c.id))) s -= 20;
      return s;
    };
    return score(b) - score(a);
  })[0];

  const style = caller.traitProfile?.voiceStyle || '';
  const forbidSet = ROLE_FORBIDDEN_CHOICES[caller.role] || new Set();
  const eligibleChoices = choices.filter((c) => !forbidSet.has(c.id));
  const pool = eligibleChoices.length ? eligibleChoices : choices;

  // 2. 结合真实经济差、时间段、位置与性格选出合乎逻辑的建议战术
  const isBigLead = goldDiff >= 3000;
  const isLead = goldDiff >= 1200;
  const isBigBehind = goldDiff <= -3000;
  const isBehind = goldDiff <= -1200;
  const soulDanger = enemyTeam.dragons >= 3;
  const mySoulPoint = userTeam.dragons >= 3;

  let preferred = pool[0];
  let bestScore = -999;
  for (const ch of pool) {
    let sc = rng() * 2.5;
    if (isBigLead) {
      if (AGGRO_CHOICES.has(ch.id) || ch.id === 'FORCE_BARON' || ch.id === 'CONTEST_HERALD' || ch.id === 'POKE_SIEGE') sc += 8;
      if (ch.id === 'SAFE_FARM' || ch.id === 'DEFEND_SCALE') sc -= 8;
    } else if (isLead) {
      if (AGGRO_CHOICES.has(ch.id) || OBJ_CHOICES.has(ch.id)) sc += 5;
      if (ch.id === 'SAFE_FARM') sc -= 3;
    } else if (isBigBehind) {
      // 大劣势绝对理性：优先发育/换资源/防反/仅在被迫时抓脱节或拼惩戒，重罚硬压与无脑强开！
      if (ch.id === 'SAFE_FARM' || ch.id === 'DEFEND_SCALE' || ch.id === 'CROSS_MAP_TRADE' || ch.id === 'COUNTER_ENGAGE') sc += 10;
      if (ch.id === 'PICK_OFF' && caller.role !== 'ADC') sc += 5;
      if (soulDanger && (ch.id === 'SMITE_OBJECTIVE' || ch.id === 'CONTEST_DRAGON')) sc += 6;
      if (ch.id === 'AGGRESSIVE_LANE' || ch.id === 'DIVE_SIDELANE' || ch.id === 'ALL_IN_ENGAGE' || ch.id === 'POKE_SIEGE' || ch.id === 'FORCE_BARON') sc -= 12;
    } else if (isBehind) {
      if (MACRO_CHOICES.has(ch.id) || ch.id === 'COUNTER_ENGAGE' || (ch.id === 'PICK_OFF' && caller.role !== 'ADC')) sc += 6;
      if (ch.id === 'DIVE_SIDELANE' || ch.id === 'ALL_IN_ENGAGE') sc -= 5;
    } else {
      // 均势局均衡兼顾发育、压线与资源点，避免无脑复读喊拿龙
      if (mySoulPoint && (ch.id === 'CONTEST_DRAGON' || ch.id === 'SMITE_OBJECTIVE')) sc += 5;
      if (OBJ_CHOICES.has(ch.id)) sc += 1.6;
      if (MACRO_CHOICES.has(ch.id) && stageGroup <= 1) sc += 1.2;
    }

    if (caller.role === 'ADC' && (ch.id === 'SAFE_FARM' || ch.id === 'DEFEND_SCALE' || ch.id === 'COUNTER_ENGAGE' || ch.id === 'POKE_SIEGE')) sc += 4.5;
    if (caller.role === 'TOP' && (ch.id === 'CROSS_MAP_TRADE' || ch.id === 'BASE_RACE' || ch.id === 'DIVE_SIDELANE' || ch.id === 'AGGRESSIVE_LANE')) sc += 3.5;
    if ((caller.role === 'JUG' || caller.role === 'SUP') && (OBJ_CHOICES.has(ch.id) || ch.id === 'PICK_OFF' || ch.id === 'COUNTER_ENGAGE' || ch.id === 'DIVE_SIDELANE')) sc += 2.0;
    if ((style.includes('aggro') || style.includes('carry')) && !isBigBehind && AGGRO_CHOICES.has(ch.id)) sc += 3.0;
    if ((style.includes('brain') || style.includes('control') || style.includes('captain')) && (OBJ_CHOICES.has(ch.id) || ch.id === 'COUNTER_ENGAGE' || MACRO_CHOICES.has(ch.id))) sc += 2.5;

    if (sc > bestScore) {
      bestScore = sc;
      preferred = ch;
    }
  }

  // 3. 按【真实局势 × 位置 × 战术】生成短促自然、绝不念按钮全名的职业 Mic Check 语音！
  const laneHint = sim.laneStates?.[caller.role];
  const callerLead = laneHint ? (sim.userSide === 'BLUE' ? laneHint.blueLead : -laneHint.blueLead) : 0;
  const enemyMid = enemyTeam.players.find((p) => p.role === 'MID')?.ign || '对面中单';
  const enemyAdc = enemyTeam.players.find((p) => p.role === 'ADC')?.ign || '对面AD';
  const enemyJug = enemyTeam.players.find((p) => p.role === 'JUG')?.ign || '对面打野';
  const prevLine = sim.activeVoiceCall?.line || '';
  const pickOne = (arr) => {
    const fresh = arr.filter((x) => x !== prevLine);
    const list = fresh.length ? fresh : arr;
    return list[Math.floor(rng() * list.length) % list.length];
  };
  const isJug = caller.role === 'JUG';
  const objWord = stageGroup === 0 ? '河蟹和前期资源' : (sim.mechanics?.hasHerald ? '峡谷先锋' : '小龙区资源');

  let line = '';
  const cid = preferred.id;

  if (cid === 'AGGRESSIVE_LANE') {
    if (callerLead >= 1.0) {
      line = pickOne([
        '我这条线血量压得死死的，对面没闪！可以打，直接给压力！',
        '线权在我手里，对面补刀都费劲，这波直接压上去打！',
      ]);
    } else if (caller.role === 'JUG' || caller.role === 'SUP') {
      line = pickOne([
        `对面 ${enemyJug} 刚露头在另一侧，你们线上大胆换血，我就在后面反蹲！`,
        '前期我们战斗力更强，线推过去直接压他们血线，别给对面喘气机会。',
      ]);
    } else {
      line = pickOne([
        '我状态和技能都在，这波对线可以硬换一波血找单杀机会！',
        '对面走位靠前了，打一波换血逼他交闪！',
      ]);
    }
  } else if (cid === 'DIVE_SIDELANE') {
    line = isLead
      ? pickOne([
          '大波兵线马上进塔，对面边路半血没闪！直接靠过来越塔强杀！',
          '我能扛塔！打野中路一起来，四包二直接把他们边路打穿！',
        ])
      : pickOne([
          `对面 ${enemyJug} 在上半区刷野，下路这波兵线进塔能越，速战速决！`,
          '边路血线压残了，技能全交一套带走，越完直接吃塔皮撤！',
        ]);
  } else if (cid === 'JUNGLE_OBJECTIVE' || cid === 'CONTEST_HERALD') {
    if (isBehind) {
      line = pickOne([
        `这波${objWord}不能白放，先占住三角草，等对面动龙我们找角度打一波。`,
        '先推完中线再一起往河道靠，别一个一个葫芦娃送进去。',
        '对方人数占优，先拿技能探草拉扯，看看有没有机会抢下来就撤。',
      ]);
    } else {
      line = isJug
        ? pickOne([
            `中上先推线，${enemyJug} 的惩戒我盯着，直接抱团把这波${objWord}收了！`,
            `我惩戒留着呢，河道线权都在我们手里，直接动${objWord}逼他们接！`,
            `视野我已经点亮河道了，中辅靠一下直接控掉这波${objWord}！`,
          ])
        : pickOne([
            `河道视野我排干净了，线权都有，直接靠过来控这波${objWord}！`,
            `对面打野刚露头，趁现在人齐直接把${objWord}拿下来滚雪球！`,
            `中线已经推进塔了，快跟打野合流把这波${objWord}稳稳收掉！`,
          ]);
    }
  } else if (cid === 'CONTEST_DRAGON' || cid === 'SMITE_OBJECTIVE') {
    if (isBigBehind) {
      line = soulDanger
        ? pickOne([
            isJug
              ? '对面听牌龙了实在放不了，我找机会进坑拼惩戒，你们打完拉扯别全交待在龙坑里！'
              : '对面听牌龙了实在放不了，保打野找角度进坑拼惩戒，抢完立刻拉开！',
            '经济劣势正面不好硬拼，拉好龙坑口等打野拼惩戒，能换一个是一个！',
            '这波龙魂必须看一眼，站龙坑外围骚扰打断他们节奏，别吃满先手控制！',
          ])
        : pickOne([
            '这波团硬接有点难，先在河道口消耗逼技能，看打野有没有机会拼惩戒。',
            '别急着全冲进去，站在龙坑外拉扯，看看对面会不会急着开龙给机会。',
            '对面站位压得很深，我们在三角草卡视野骚扰，能抢就抢不能抢立刻转线。',
          ]);
    } else {
      line = pickOne([
        '提前 30 秒落位小龙坑！真眼排光他们视野，这波龙团正面我们随便打！',
        mySoulPoint
          ? '听牌龙魂局！全员集结龙坑，这波打赢直接锁死比赛！'
          : `对面 ${enemyMid} 状态被压回家了，直接落位开龙，他们不敢硬接！`,
        '下路双人组先推完线靠河道，我们控好龙坑草丛直接打正面！',
      ]);
    }
  } else if (cid === 'FORCE_BARON') {
    line = isBigBehind
      ? pickOne([
          '正面发育已经拖不住了，趁对面下路露头直接偷一波大龙赌命翻盘！',
          '大龙坑对面没视野！快速 Rush 一波大龙，这是我们唯一的翻盘口！',
          '对面回家补装备的空档，抱团赌一波极速偷男爵，拿到就能续命！',
        ])
      : pickOne([
          '对面少人且没 TP，直接开大龙逼团！他敢来看就转身先秒前排！',
          '视野全压进野区了，直接动纳什男爵，大龙逼出来他们接不起的！',
          '扫干净龙坑视野先打半血逼对面脸探草丛，他们敢靠过来直接开团全留！',
        ]);
  } else if (cid === 'PICK_OFF') {
    line = isBehind
      ? pickOne([
          `正面 5v5 装备差太多打不了，先排视野蹲一波草，抓对面 ${enemyAdc} 或落单做眼的辅助！`,
          '别接正面团了，卡视野阴一波落单的，先秒掉一个才有机会打！',
          '对面推进站位有点散，我们去河道盲区蹲一波落单的脆皮先拿赏金！',
        ])
      : pickOne([
          `对面 ${enemyMid} 转线爱走河道盲区，跟我一起排眼蹲草，阴死他直接转大龙！`,
          '扫描开起来，对面辅助肯定要来做龙坑视野，蹲草先秒一个直接多打少！',
          '边线兵线放出去了，对面 C 位肯定要出来收线，包过去先抓死他再推塔！',
        ]);
  } else if (cid === 'CROSS_MAP_TRADE' || cid === 'BASE_RACE') {
    if (isBehind) {
      line = pickOne([
        '正面这波我们装备差一截接不了，直接放掉龙去换另一侧外塔，尽量止损！',
        '别去龙坑白给！先带边线把二塔推了换经济，中路守好线就行！',
        '这波资源让给他们，我们换另一半区防御塔和野区经济，尽量少亏！',
      ]);
    } else {
      line = pickOne([
        '边线有 TP，先单带牵扯把二塔拔了，他们来抓人另一侧直接开大资源！',
        '正面拉扯住别死，边路顺势把防御塔拆了，这波跨图换资源血赚！',
        '兵线三路齐推，逼他们分兵回防，哪路漏人我们就拆哪路！',
      ]);
    }
  } else if (cid === 'SAFE_FARM' || cid === 'DEFEND_SCALE') {
    if (stageGroup === 0) {
      line = pickOne([
        '前期对面中野太凶了，稳着补刀防 Gank，等 6 级有大招再跟他们打！',
        '别上头换血，把线控在塔前安稳发育，这波不死就是赚！',
        '对面打野肯定在蹲，河道放个眼稳健发育，熬过这波强势期！',
      ]);
    } else if (isBehind) {
      line = caller.role === 'ADC'
        ? pickOne([
            '兄弟们帮我拖两分钟！我马上三件套出山，守好高地别出去乱接！',
            '这波别接团了，高地清完线保我发育，等我关键大件出来正面随便打！',
            '别急别急，再让我吃两波兵线把核心大件摸出来，高地塔下能守住！',
          ])
        : pickOne([
            '经济落后别急着出高地送，守好防御塔清兵等对面越塔犯错！',
            '这波资源先放掉，保双 C 补发育，拖到后面我们阵容更好打！',
            '稳住心态别出去脸探草丛，高地清完兵线等双 C 装备成型！',
          ]);
    } else {
      line = pickOne([
        '对面现在是强势期，没必要硬碰硬，先稳健刷钱等下一波大件齐了再打！',
        '技能还没全转好，先收完这波线回城补装备，不给对面抓破绽的机会。',
        '身上钱够买关键大件了，先稳着处理完兵线回城更新装备再接团！',
      ]);
    }
  } else if (cid === 'COUNTER_ENGAGE') {
    line = caller.role === 'ADC'
      ? pickOne([
          '对面冲阵太猛了，这波别乱冲后排，保着我先融化冲进来的前排就行！',
          '我有闪现和保命装，你们留控制反手保护，等对面交完突进我直接收割！',
          '打前排打前排！只要保住我不被秒，对面冲进来全得交待在这！',
        ])
      : pickOne([
          '对面急着开团肯定会脱节，阵型站紧打反手，保住双 C 一波把他们全留住！',
          '别先交关键控制，等对面开团手冲进来直接集火反打，这波反手最好打！',
          '保护好后排位置，等他们突进交光位移我们反手一套技能直接融化！',
        ]);
  } else if (cid === 'POKE_SIEGE') {
    line = isBehind
      ? pickOne([
          '先靠长手清兵拉扯消耗血线，把兵线推出去再看有没有反打机会。',
          '站好安全距离消耗对面状态，别被强开，一点点把视野往外推。',
        ])
      : pickOne([
          '兵线带进塔了，先别急着越塔，靠手长消耗他们血线慢慢磨掉这座塔！',
          `对面清线费劲，抱团压中线把 ${minute >= 22 ? '高地塔' : '外塔'} 血量磨光，逼他们出来送！`,
        ]);
  } else if (cid === 'ALL_IN_ENGAGE') {
    line = pickOne([
      `对面 ${enemyAdc} 没闪现！我看准位置直接强开，所有人跟伤害一波结束比赛！`,
      '技能全齐、状态拉满，别犹豫了！看我信号直接全员压进一战定乾坤！',
    ]);
  } else {
    line = '这波节奏非常关键，全队听指挥统一行动，别脱节！';
  }

  return {
    callerIgn: caller.ign,
    callerFullName: caller.fullName,
    callerRole: caller.role,
    callerRoleCn: caller.roleCn,
    callerChampIcon: caller.champIcon,
    callerTraitTag: caller.traitShortTag || caller.traitProfile?.shortTag || '',
    choiceId: preferred.id,
    choiceLabel: preferred.label,
    line,
  };
}
