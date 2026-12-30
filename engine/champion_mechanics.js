/**
 * 42 位热门职业英雄「时代专属特色机制 / 绝活名场面」系统 (V2.4)
 * - 严格按赛季版本解锁（如洛 S7-S9 专属 R闪W、阿卡丽 S8-S9 真隐身霞阵、库奇 S6-S13 炸药包）
 * - 严格区分「资源控龙加成 (objectiveBonus)」与「团战/对线加成 (fightBonus)」，支持“拿龙≠团赢”双轨结算
 */

export const CHAMPION_SIGNATURE_MECHANICS = {
  // === 时代限定神技 ===
  Rakan: [
    {
      fromS: 7, toS: 9, phase: 'teamfight', objectiveBonus: 0, fightBonus: 7.5,
      name: 'R闪W超远距离无解瞬开',
      callout: '惊鸿过隙接闪现盛大登场！9.2削弱前的无解瞬开抬飞敌方双C，对手根本按不出闪现！',
    },
    {
      fromS: 10, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 4.5,
      name: '绕后惊鸿过隙开团',
      callout: '侧翼轻舞成双切入开启惊鸿过隙，精准魅惑敌方后排打乱阵型！',
    },
  ],
  Akali: [
    {
      fromS: 8, toS: 9, phase: 'lane', objectiveBonus: 0, fightBonus: 7.0,
      name: '真隐身霞阵防御塔下强杀',
      callout: '霞阵真隐身无视防御塔视野！顶着防御塔两进两出极限越塔单杀，完全无解！',
    },
    {
      fromS: 10, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 5.5,
      name: '表里杀缭乱万军取首',
      callout: '二段R表里杀缭乱精准穿过前排斩杀敌方残血核心，丝血拉走！',
    },
  ],
  Corki: [
    {
      fromS: 6, toS: 13, phase: 'teamfight', objectiveBonus: 3.5, fightBonus: 6.5,
      name: '特别快递炸药包分割战场',
      callout: '携带炸药包直接俯冲龙坑分割战场！高额灼烧把敌方双C逼到死角！',
    },
    {
      fromS: 14, toS: 16, phase: 'lane', objectiveBonus: 1.5, fightBonus: 4.5,
      name: '真实伤害格林机枪融化前排',
      callout: '重做后真实伤害被动配格林机枪疯狂减抗，瞬间融化敌方前排！',
    },
  ],

  // === 资源拼惩/抢龙绝活（主要加 Track A 资源归属，不自动等于团赢！） ===
  Kalista: [
    {
      fromS: 4, toS: 16, phase: 'objective', objectiveBonus: 9.5, fightBonus: 2.0,
      name: '拔矛+惩戒双斩杀控龙',
      callout: '撕裂叠满三十根长矛配合打野惩戒双斩杀！超 2200 血斩杀线让对面打野绝望！',
    },
  ],
  Bard: [
    {
      fromS: 5, toS: 16, phase: 'objective', objectiveBonus: 7.0, fightBonus: 4.5,
      name: '调和命运金身定龙坑',
      callout: '超远距离调和命运精准定住敌方打野与大龙，趁机接管龙坑节奏！',
    },
  ],
  Ezreal: [
    {
      fromS: 1, toS: 16, phase: 'objective', objectiveBonus: 5.5, fightBonus: 4.0,
      name: '精准弹幕超远盲视野抢龙',
      callout: '一发精准弹幕划破半张地图，在视野盲区极限刮中残血史诗野怪！',
    },
  ],
  Kindred: [
    {
      fromS: 5, toS: 16, phase: 'objective', objectiveBonus: 6.5, fightBonus: 5.5,
      name: '羊灵生息极限保核+控龙',
      callout: '残血瞬间开启羊灵生息强行续命全队，顺势打乱对面惩戒节奏！',
    },
  ],

  // === 顶级开团/逆转团战绝活（主要加 Track B 团战胜负） ===
  Azir: [
    {
      fromS: 4, toS: 16, phase: 'teamfight', objectiveBonus: 1.0, fightBonus: 7.5,
      name: '禁军之墙漂移回推（Shurima Shuffle）',
      callout: 'EQ 闪现超远漂移接禁军之墙！将敌方双C直接推回我方人堆完成毁灭开团！',
    },
  ],
  LeeSin: [
    {
      fromS: 1, toS: 16, phase: 'teamfight', objectiveBonus: 4.0, fightBonus: 6.8,
      name: 'R闪回旋踢 / 几何一脚',
      callout: '摸眼 R 闪极限回旋踢把敌方大核一脚踹回己方阵中，顺带撞飞两名后排！',
    },
  ],
  Orianna: [
    {
      fromS: 1, toS: 16, phase: 'teamfight', objectiveBonus: 1.5, fightBonus: 7.0,
      name: '藏球拉大（指令：冲击波）',
      callout: '魔偶完美藏在队友/地形盲区，一记毁天灭地的冲击波同时拉中敌方三人！',
    },
  ],
  Yasuo: [
    {
      fromS: 3, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.5,
      name: '狂风绝息斩接大 / 风墙挡关键大招',
      callout: '风墙瞬间吞掉敌方关键大招，紧接着无缝狂风绝息斩接住三人击飞瞬间清场！',
    },
  ],
  Renata: [
    {
      fromS: 12, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 7.0,
      name: '恶意收购反手毁灭团战',
      callout: '反手一记恶意收购罩住敌方突进与 AD，让对面满神装大核疯狂暴击自己队友！',
    },
  ],
  Neeko: [
    {
      fromS: 8, toS: 12, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.4,
      name: '伪装队友闪现怒放开四人',
      callout: '伪装成残血队友迷惑视野，突然闪现怒放禁锢敌方四人打开团战缺口！',
    },
    {
      fromS: 13, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.8,
      name: '伪装小兵闪现绽放开五人',
      callout: '伪装成跑车小兵悄无声息摸进阵中，突然闪现怒放禁锢敌方四人！',
    },
  ],
  Gnar: [
    {
      fromS: 4, toS: 16, phase: 'teamfight', objectiveBonus: 1.0, fightBonus: 6.5,
      name: '如来神掌墙边拍晕三人',
      callout: '卡着怒气变大瞬间 E 闪进场，一记如来神掌把敌方三人死死拍在龙坑墙上！',
    },
  ],
  Kennen: [
    {
      fromS: 1, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 7.0,
      name: '天雷降世闪现进场电五人',
      callout: '绕后视野盲区雷铠加速接闪现秘奥义！万雷天牢引覆盖敌方全队打出毁灭伤害！',
    },
  ],
  Rumble: [
    {
      fromS: 1, toS: 16, phase: 'teamfight', objectiveBonus: 3.0, fightBonus: 6.5,
      name: '恒温灼烧龙坑封路烤全队',
      callout: '一记斜角恒温灼烧完美铺满狭小河道地形，敌方阵型瞬间被火海烤成残血！',
    },
  ],
  JarvanIV: [
    {
      fromS: 1, toS: 16, phase: 'teamfight', objectiveBonus: 2.5, fightBonus: 5.8,
      name: 'EQ闪大招天崩地裂框死双C',
      callout: '极限 EQ 闪挑飞两人接天崩地裂，直接把敌方无位移双C框死在地形中央！',
    },
  ],
  Nocturne: [
    {
      fromS: 1, toS: 16, phase: 'teamfight', objectiveBonus: 2.0, fightBonus: 5.8,
      name: '鬼影重重全图关灯强开',
      callout: '全图视野瞬间熄灭！鬼影重重直扑敌方落单后排，打乱对手全部支援沟通！',
    },
  ],
  Sylas: [
    {
      fromS: 9, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.5,
      name: '其人之道偷取神级大招反开',
      callout: '精准偷取敌方核心团控大招，比原主更果断地闪现进场打出爆炸反开！',
    },
  ],
  Aatrox: [
    {
      fromS: 8, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.8,
      name: '天神下凡三段Q闪一砍三',
      callout: '开启大灭天神下凡！三段赐死剑气接闪现精准命中三人外圈，残血吸满逆转团战！',
    },
  ],
  Gwen: [
    {
      fromS: 11, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.0,
      name: '圣霭免疫远程爆发剪碎前排',
      callout: '丝缕缠流边缘开启圣霭免疫所有远程控制，三段大招加剪刀瞬间融化前排！',
    },
  ],
  Fiora: [
    {
      fromS: 6, toS: 16, phase: 'lane', objectiveBonus: 0, fightBonus: 6.2,
      name: '一秒四破无双挑战单带打穿',
      callout: '劳伦特心眼刀完美格挡关键控制反晕对手，行云流水一秒四破完成单杀！',
    },
  ],
  Camille: [
    {
      fromS: 6, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.2,
      name: '超远E闪海克斯最后通牒锁核',
      callout: '超远距离钩索接闪现直指敌方大核，海克斯最后通牒强行留人配合队友瞬秒！',
    },
  ],
  Jax: [
    {
      fromS: 1, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.0,
      name: '反击风暴跳眼进场一打三',
      callout: '开启宗师之威接反击风暴跳入人堆晕住三人，凭借恐怖双抗硬生生敲穿后排！',
    },
  ],
  Zed: [
    {
      fromS: 2, toS: 16, phase: 'lane', objectiveBonus: 0, fightBonus: 6.4,
      name: '双影换位丝血极限反杀',
      callout: '劫的影分身来回穿梭躲掉全部致命技能，三发手里剑精准命中完成残血反杀！',
    },
  ],
  Leblanc: [
    {
      fromS: 1, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.0,
      name: '侧翼魔影迷踪双踩瞬秒后排',
      callout: '卡住视野墙体一套 WRQE 瞬间融化敌方脆皮C位，触发魔影回到安全位置！',
    },
  ],
  TwistedFate: [
    {
      fromS: 1, toS: 16, phase: 'lane', objectiveBonus: 1.5, fightBonus: 5.5,
      name: '命运全图飞边落地金牌',
      callout: '命运洞悉全图视野，精准落地一张金牌定住边路，带起全场多打少节奏！',
    },
  ],
  Galio: [
    {
      fromS: 7, toS: 16, phase: 'teamfight', objectiveBonus: 1.0, fightBonus: 6.2,
      name: '英雄登场全图支援嘲讽三人',
      callout: '危机时刻英雄登场从天而降击飞前排，无缝衔接杜朗护盾嘲讽敌方核心！',
    },
  ],
  Shen: [
    {
      fromS: 1, toS: 16, phase: 'teamfight', objectiveBonus: 1.0, fightBonus: 5.8,
      name: '慈悲度魂落跨图救核接E闪',
      callout: '关键时刻慈悲度魂落给上巨额护盾保下残血队友，落地奥义！影缚闪现嘲讽两人！',
    },
  ],
  Thresh: [
    {
      fromS: 3, toS: 16, phase: 'teamfight', objectiveBonus: 1.0, fightBonus: 6.0,
      name: '死亡判决预判神钩+灯笼极限救援',
      callout: '盲视野预判闪现神钩命中敌方C位，同时反手一盏魂引之灯拉走残血队友！',
    },
  ],
  TahmKench: [
    {
      fromS: 5, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 5.8,
      name: '大快朵颐极限吞C规避集火',
      callout: '在敌方所有爆发落地的 0.1 秒前一口吞下自家大核，带着AD从容拉出死局！',
    },
  ],
  Aphelios: [
    {
      fromS: 9, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 7.0,
      name: '莹焰清辉夜凝毁天灭地',
      callout: '切出莹焰大招清辉夜凝命中敌方四人！瞬间炸出漫天暴击数字清空对面血条！',
    },
  ],
  Kaisa: [
    {
      fromS: 8, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.5,
      name: '猎手本能飞进后排极限拉扯',
      callout: '进化E隐身躲掉致命控制，猎手本能果断飞脸贴身艾卡西亚暴雨瞬秒敌方AD！',
    },
  ],
  Jinx: [
    {
      fromS: 3, toS: 16, phase: 'teamfight', objectiveBonus: 2.0, fightBonus: 6.8,
      name: '罪恶快感触发暴走收割全场',
      callout: '拿到首个助攻瞬间触发罪恶快感！移速攻速拉满炮形态超远轰炸完成收割！',
    },
  ],
  Draven: [
    {
      fromS: 2, toS: 16, phase: 'lane', objectiveBonus: 0, fightBonus: 6.8,
      name: '德莱文联盟被动提款滚起天价雪球',
      callout: '双斧疯狂压制完成击杀直接提现 600 层被动赏金！装备瞬间领先对手一整件！',
    },
  ],
  Lucian: [
    {
      fromS: 3, toS: 16, phase: 'lane', objectiveBonus: 0, fightBonus: 5.8,
      name: '圣枪洗礼满额扫射打残前排',
      callout: '滑步躲开关键控制后开启圣枪洗礼满额扫射，直接把敌方双人组压出经验区！',
    },
  ],
  Xayah: [
    {
      fromS: 7, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.5,
      name: '暴风羽刃躲大接倒钩拉三人',
      callout: '极限大招暴风羽刃腾空躲掉所有开团技，落地一记倒钩瞬间禁锢敌方三人完成反打！',
    },
  ],
  Zeri: [
    {
      fromS: 12, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.8,
      name: '超限爆闪穿墙滑步无限拉扯',
      callout: 'E技能超远翻越龙坑厚墙瞬间开启超限爆闪，极限拉扯戏耍敌方重装前排！',
    },
  ],
  Caitlyn: [
    {
      fromS: 1, toS: 16, phase: 'lane', objectiveBonus: 1.0, fightBonus: 5.8,
      name: '约德尔诱捕器夹子阵速推拿塔',
      callout: '塔前精准铺满五连夹子阵封死走位，接连爆头点残守塔双人组速拔外塔！',
    },
  ],
  Vayne: [
    {
      fromS: 1, toS: 16, phase: 'teamfight', objectiveBonus: 0, fightBonus: 6.8,
      name: '终极时刻隐身翻滚极限走A',
      callout: '开启终极时刻隐身闪避所有非指向技能，三环真伤把敌方万血坦克当纸点碎！',
    },
  ],
  Smolder: [
    {
      fromS: 14, toS: 16, phase: 'teamfight', objectiveBonus: 1.5, fightBonus: 7.2,
      name: '225层龙火斩杀后期清场',
      callout: '叠满 225 层龙火被动！一口炽烈吐息真伤灼烧配斩杀线直接融化敌方残血阵型！',
    },
  ],
  Viego: [
    {
      fromS: 11, toS: 16, phase: 'teamfight', objectiveBonus: 1.5, fightBonus: 6.8,
      name: '痛贯天灵连续捡魂化身游龙',
      callout: '拿下首个击杀连续触发痛贯天灵捡魂变身不可选取，残局一打三完成华丽收割！',
    },
  ],
};

/**
 * 在指定赛季与阶段检查场上 10 位英雄是否有触发「时代专属特色机制」
 */
export function rollChampionMechanicsForPhase({ bluePlayers = [], redPlayers = [], seasonNum = 15, phaseType = 'teamfight', rng = Math.random }) {
  const effS = Math.min(16, Math.max(1, Number(seasonNum) || 15));
  const triggered = [];
  const checkTeam = (players, side) => {
    for (const p of players) {
      const list = CHAMPION_SIGNATURE_MECHANICS[p.champId];
      if (!list) continue;
      const active = list.find((m) => effS >= m.fromS && effS <= m.toS);
      if (!active) continue;
      const phaseMatch = active.phase === phaseType || (phaseType === 'teamfight' && active.phase === 'objective');
      // 主角与高 OVR 明星选手有更高概率触发绝活名场面
      const baseChance = phaseMatch ? 0.34 : 0.12;
      const bonus = (p.isProtagonist ? 0.18 : 0) + ((p.ovr || 80) >= 90 ? 0.1 : 0);
      if (rng() < baseChance + bonus) {
        triggered.push({
          side,
          playerIgn: p.ign,
          fullName: p.fullName || p.ign,
          champId: p.champId,
          champName: p.champName || p.champId,
          mechanicName: active.name,
          callout: active.callout,
          objectiveBonus: active.objectiveBonus || 0,
          fightBonus: active.fightBonus || 0,
        });
      }
    }
  };
  checkTeam(bluePlayers, 'BLUE');
  checkTeam(redPlayers, 'RED');
  // 每阶段最多保留双方各 1 个最亮眼的英雄机制（防刷屏）
  const bestBlue = triggered.filter((t) => t.side === 'BLUE').sort((a, b) => (b.fightBonus + b.objectiveBonus) - (a.fightBonus + a.objectiveBonus))[0];
  const bestRed = triggered.filter((t) => t.side === 'RED').sort((a, b) => (b.fightBonus + b.objectiveBonus) - (a.fightBonus + a.objectiveBonus))[0];
  return [bestBlue, bestRed].filter(Boolean);
}
