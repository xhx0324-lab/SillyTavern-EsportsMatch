/**
 * 英雄联盟历史大重做英雄「旧赛季真实技能名」映射表（28 位核心重做英雄）
 * 当比赛赛季 < reworkSeason 时，自动覆盖新版 Data Dragon 技能名，杜绝 S4 剑魔放“大灭”、S5 刀妹放“先锋之刃”等时空错乱
 */

export const LEGACY_REWORK_SPELLS = {
  Aatrox:      { reworkSeason: 8,  spells: ['黑暗之跃', '血之渴望', '痛苦利刃', '浴血屠戮'] },
  Irelia:      { reworkSeason: 8,  spells: ['利刃冲击', '飞天姿态', '均衡打击', '至尊锋刃'] },
  Akali:       { reworkSeason: 8,  spells: ['奥义！绯叶', '奥义！霞阵', '奥义！散华', '秘奥义！幻樱杀缭乱'] },
  Galio:       { reworkSeason: 7,  spells: ['坚定重击', '坚强壁垒', '正义罡风', '杜朗石像'] },
  Graves:      { reworkSeason: 6,  spells: ['大号铅弹', '烟幕弹', '快速拔枪', '终极爆弹'] },
  Poppy:       { reworkSeason: 6,  spells: ['毁灭重击', '德玛西亚光辉', '英勇冲锋', '外交豁免'] },
  Sion:        { reworkSeason: 5,  spells: ['秘密凝视', '死亡拥抱', '暴怒', '死神之怒'] },
  Ryze:        { reworkSeason: 6,  spells: ['超负荷', '符文禁锢', '法术涌动', '绝望之力'] },
  Swain:       { reworkSeason: 8,  spells: ['恶鸦来袭', '鸦爪之缚', '苦难折磨', '邪鸦附体'] },
  Urgot:       { reworkSeason: 7,  spells: ['酸蚀猎手', '恐怖电容', '诺克萨斯腐蚀电荷', '超动力定位转换器'] },
  Warwick:     { reworkSeason: 7,  spells: ['嗜血攻击', '猎手怒吼', '血迹追踪', '无尽束缚'] },
  Fiora:       { reworkSeason: 6,  spells: ['破空斩', '劳伦特心眼刀', '前进喷泉', '利刃华尔兹'] },
  Mordekaiser: { reworkSeason: 9,  spells: ['铲击之锤', '悲伤收割', '毁灭虹吸', '死亡之子'] },
  Gangplank:   { reworkSeason: 6,  spells: ['枪火谈判', '坏血病疗法', '鼓舞士气', '加农炮幕'] },
  Skarner:     { reworkSeason: 14, spells: ['水晶横扫', '水晶蝎甲', '晶体破碎', '晶状毒刺'] },
  DrMundo:     { reworkSeason: 11, spells: ['病毒屠刀', '痛苦燃烧', '潜能激发', '背水一战'] },
  Fiddlesticks:{ reworkSeason: 10, spells: ['恐惧', '生命吸取', '黑暗之风', '群鸦风暴'] },
  Udyr:        { reworkSeason: 12, spells: ['猛虎姿态', '灵龟姿态', '巨熊姿态', '火凤姿态'] },
  AurelionSol: { reworkSeason: 13, spells: ['星河急涌', '星穹暴涨', '星流横溢', '星弦高落'] },
  Evelynn:     { reworkSeason: 8,  spells: ['憎恨之刺', '暗黑狂暴', '毁灭打击', '痛苦之拥'] },
  Volibear:    { reworkSeason: 10, spells: ['滚滚雷霆', '狂野怒意', '至尊咆哮', '雷霆怒爪'] },
  Pantheon:    { reworkSeason: 9,  spells: ['长矛飞掷', '圣盾打击', '穿心长矛', '堕天一击'] },
  Kayle:       { reworkSeason: 9,  spells: ['清算', '神圣祝福', '正义之怒', '神圣庇护'] },
  Shen:        { reworkSeason: 6,  spells: ['奥义！却邪', '奥义！佯攻', '奥义！影缚', '秘奥义！慈悲度魂落'] },
  Taric:       { reworkSeason: 6,  spells: ['神圣洗礼', '宝石护盾', '炫光', '辉耀'] },
  Yorick:      { reworkSeason: 7,  spells: ['战争预兆', '瘟疫预兆', '饥荒预兆', '死亡预兆'] },
  Nunu:        { reworkSeason: 8,  spells: ['吞噬', '血之沸腾', '冰雹', '绝对零度'] },
  TahmKench:   { reworkSeason: 11, spells: ['巨舌鞭笞', '大快朵颐', '厚实表皮', '深渊潜航'] },
};

export function applyLegacySpellOverride(champId, spells, seasonNum = 16) {
  if (!Array.isArray(spells) || !spells.length) return spells;
  const entry = LEGACY_REWORK_SPELLS[champId];
  if (!entry || (Number(seasonNum) || 16) >= entry.reworkSeason) return spells;
  const keys = ['Q', 'W', 'E', 'R'];
  return spells.map((sp, i) => ({
    ...sp,
    key: sp.key || keys[i],
    name: entry.spells[i] || sp.name,
    isLegacy: true,
  }));
}
