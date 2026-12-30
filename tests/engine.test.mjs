import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveSeasonMechanics, resolveSeasonOpChamps, getChampionMetaTier, resolveMatchFormat, resolveRosterOverrideKey, swapSideRosterOverrides, buildRosterStats, ROLES } from '../engine/match_rules.js';
import { createBpState, applyBpAction, undoBpAction, swapPickRoles, pickAiBpMove, canSelectChampion, resolveTeamCoach } from '../engine/bp_engine.js';
import { createSimState, stepSimNode, resolveSpecialChoice, setSimRealismMode, protagonistBuyItem, protagonistSellItem, protagonistAutoBuy, buildMatchNodes, getProficiencyFactor } from '../engine/sim_engine.js';
import { STAR_PLAYER_TRAITS, detectTournamentContext, resolvePlayerTraitProfile, evaluatePlayerTraitForWave, updatePlayerMoraleAfterWave } from '../engine/player_traits.js';
import { compileBpDirective, compileStageDirective, compileMatchDirective, buildMvuSyncPatch } from '../engine/report_compiler.js';
import { CHAMPION_SIGNATURE_MECHANICS, rollChampionMechanicsForPhase } from '../engine/champion_mechanics.js';
import { getSeasonShopItems, calcEffectiveItemCost, buyShopItem, sellShopItem, SHOP_ITEMS_BY_ID, SHOP_CATEGORIES, isItemMythicInSeason, getEffectiveItemTier } from '../engine/shop_data.js';
import { getDefaultLoadout } from '../engine/loadout_data.js';
import { computePlayerItems, detectTeamCombos, evaluateTeamTacticalBonus, evaluateTeamPowerCurve, getChampionCombatRoleProfile, resolveBuildProfile, ITEM_BUILDS } from '../engine/tactics_engine.js';
import { parseLiveRosterOverrides, parseHeroProficiencyMap, detectSideFromChatText } from '../ui/st_bridge.js';
import {
  buildChampionAliasIndex,
  resolveChampion,
  resolveChampionId,
  normalizeSignatureEntry,
  resolveProtagonistProficiency,
  resolveNpcProficiency,
  isChampionInSignatureList,
} from '../engine/champion_alias.js';
import { applyLegacySpellOverride } from '../engine/legacy_spells.js';
import { buildLiveDbIndex, resolvePlayerSeasonProfile, filterProfileByDivergence, buildAiContextInjection, pickDailyBroadcastTeam, evaluateCareerEventTimer, togglePersonGenderBend, findPartnerKeysForPerson, pickActiveFemaleStreamers, pickActiveCelebrities, resolveLocationCountry, buildGenderBendProfile, saveCustomPerson, deleteCustomPerson, buildCustomPersonAiPrompt, resolveClubKey, resolveCoachStatus, resolvePostCareerStatus, resolveManagementStatus, isFutureManagementPerson, pickActiveClubManagement } from '../engine/live_db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const champions = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/champions.json'), 'utf8'));
const seasons = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/seasons.json'), 'utf8'));
const championsById = Object.fromEntries(champions.map((c) => [c.id, c]));

test('S1-S16 赛季机制开关精确到日期（含 S15/S16 厄塔汗边界）', () => {
  const s6 = resolveSeasonMechanics('S6', '2016-08-01');
  assert.equal(s6.banCountPerTeam, 3);
  assert.equal(s6.hasPlates, false);
  assert.equal(s6.hasGrubs, false);
  assert.equal(s6.hasAtakhan, false);

  const s15 = resolveSeasonMechanics('S15', '2025-05-10');
  assert.equal(s15.banCountPerTeam, 5);
  assert.equal(s15.fearlessDefault, true);
  assert.equal(s15.hasGrubs, true);
  assert.equal(s15.hasAtakhan, true);

  const s16 = resolveSeasonMechanics('S16', '2026-01-08');
  assert.equal(s16.banCountPerTeam, 5);
  assert.equal(s16.hasAtakhan, false);
  assert.equal(s16.hasRoleQuests, true);
});

test('5-Ban BP 完整流程、撤销、换位与全局无畏征召锁定', () => {
  const lockedFromGame1 = ['Aatrox', 'Ahri', 'LeeSin'];
  const bp = createBpState({
    banCountPerTeam: 5,
    fearless: true,
    fearlessUsedIds: lockedFromGame1,
    userSide: 'BLUE',
  });

  assert.equal(canSelectChampion(bp, 'Aatrox'), false);
  const blocked = applyBpAction(bp, 'Aatrox', championsById);
  assert.equal(blocked.ok, false);

  // Run 20 steps via AI move picker
  let steps = 0;
  while (!bp.finished) {
    const move = pickAiBpMove(bp, champions);
    assert.ok(move, 'AI must pick a valid champion');
    const res = applyBpAction(bp, move, championsById);
    assert.equal(res.ok, true);
    steps++;
  }
  assert.equal(steps, 20);
  assert.equal(bp.bans.BLUE.filter(Boolean).length, 5);
  assert.equal(bp.bans.RED.filter(Boolean).length, 5);
  assert.equal(bp.picks.BLUE.filter((s) => s.champId).length, 5);
  assert.equal(bp.picks.RED.filter((s) => s.champId).length, 5);

  // Undo & redo
  assert.equal(undoBpAction(bp), true);
  assert.equal(bp.finished, false);
  const lastMove = pickAiBpMove(bp, champions);
  assert.equal(applyBpAction(bp, lastMove, championsById).ok, true);
  assert.equal(bp.finished, true);

  // Swap roles
  const beforeTop = bp.picks.BLUE[0].champId;
  const beforeMid = bp.picks.BLUE[2].champId;
  assert.equal(swapPickRoles(bp, 'BLUE', 'TOP', 'MID'), true);
  assert.equal(bp.picks.BLUE[0].champId, beforeMid);
  assert.equal(bp.picks.BLUE[2].champId, beforeTop);
});

test('局内半自动 6 节点模拟：KDA/经济/资源/版本机制 100% 数学自洽', () => {
  const mech = resolveSeasonMechanics('S16', '2026-03-15');
  const bp = createBpState({ banCountPerTeam: 5, fearless: true, userSide: 'BLUE' });
  while (!bp.finished) {
    applyBpAction(bp, pickAiBpMove(bp, champions), championsById);
  }

  const mkPlayers = (slots, tier, isBlue) =>
    slots.map((s, idx) => ({
      role: s.role,
      ign: isBlue ? ['Bin', 'Wei', 'Knight', 'Elk', 'ON'][idx] : ['369', 'Kanavi', 'Creme', 'JackeyLove', 'Crisp'][idx],
      isProtagonist: isBlue && s.role === 'MID',
      champId: s.champId,
      champName: championsById[s.champId]?.name || s.champId,
      champArchetype: championsById[s.champId]?.archetype || 'balanced',
      ability: buildRosterStats(tier, s.role),
      proficiency: 92,
      condition: 95,
    }));

  const sim = createSimState({
    matchMeta: { tournament: 'LPL 第一赛段', round: '第 1 局', bo: 'BO3', blueTag: 'BLG', redTag: 'TES' },
    mechanics: mech,
    bluePlayers: mkPlayers(bp.picks.BLUE, '顶级豪门', true),
    redPlayers: mkPlayers(bp.picks.RED, '顶级豪门', false),
    userSide: 'BLUE',
    userRole: 'MID',
    seed: 20260315,
  });

  while (!sim.finished) {
    const curNode = sim.nodes[sim.nodeIndex];
    const res = stepSimNode(sim, curNode.choices[0].id);
    assert.equal(res.ok, true);
  }

  // Zero-contradiction invariants
  const b = sim.teams.BLUE;
  const r = sim.teams.RED;
  assert.equal(b.kills, b.players.reduce((s, p) => s + p.k, 0), 'Blue kills === sum of player K');
  assert.equal(b.kills, r.players.reduce((s, p) => s + p.d, 0), 'Blue kills === sum of Red D');
  assert.equal(r.kills, r.players.reduce((s, p) => s + p.k, 0), 'Red kills === sum of player K');
  assert.equal(r.kills, b.players.reduce((s, p) => s + p.d, 0), 'Red kills === sum of Blue D');
  assert.equal(b.gold, b.players.reduce((s, p) => s + p.gold, 0), 'Blue gold === sum of player gold');
  assert.equal(r.gold, r.players.reduce((s, p) => s + p.gold, 0), 'Red gold === sum of player gold');
  assert.equal(b.atakhan, 0, 'S16 must have 0 Atakhan');
  assert.equal(r.atakhan, 0, 'S16 must have 0 Atakhan');
  assert.ok(sim.mvp && sim.mvp.side === sim.winner, 'MVP must belong to winning team');

  // Verify team-prefixed full names & animation banner
  assert.equal(b.players[0].fullName, 'BLG Bin');
  assert.equal(r.players[3].fullName, 'TES JackeyLove');
  assert.ok(sim.lastBanner && sim.lastBanner.headline.length > 0, 'Must emit decision feedback banner');

  // Two-turn directive compilation (Turn 1: BP + hard-stop; Turn 2: Match result)
  const loadouts = { BLUE: {}, RED: {} };
  for (const role of ROLES) {
    loadouts.BLUE[role] = getDefaultLoadout(role, 'balanced', 16);
    loadouts.RED[role] = getDefaultLoadout(role, 'balanced', 16);
  }
  const bpDir = compileBpDirective({
    bp,
    loadouts,
    matchMeta: { tournament: 'LPL 第一赛段', round: '第 1 局', bo: 'BO3', blueTag: 'BLG', redTag: 'TES' },
    mechanics: mech,
    championsById,
    seasonInfo: seasons.S16,
  });
  assert.ok(bpDir.includes('[前端 BP 战报 · 唯一事实源]'));
  assert.ok(bpDir.includes('强制停笔门禁'));
  assert.ok(bpDir.includes('主系'));
  assert.equal(sim.mapAsset.file, 'rift_map_2.jpg', 'S16 must use modern v923 Rift map');

  const directive = compileMatchDirective({ sim, bp, championsById, seasonInfo: seasons.S16, extraNote: '赛后安排握手环节' });
  assert.ok(directive.includes('[前端比赛战报 · 唯一事实源]'));
  assert.ok(directive.includes('BLG Bin'));
  assert.ok(directive.includes('无厄塔汗'));
  assert.ok(directive.includes('赛后安排握手环节'));

  const patch = buildMvuSyncPatch(sim);
  assert.ok(typeof patch.deltas.体能 === 'number');
  assert.ok(patch.matchSnapshot.MVP.length > 0);
});

test('V6.0 全要素数值联动：版本 OP、经典羁绊、符文/召唤师技能与实时出装', () => {
  const team = {
    players: [
      { role: 'TOP', champId: 'Aatrox', champArchetype: 'bruiser', gold: 9200 },
      { role: 'JUG', champId: 'Vi', champArchetype: 'engage', gold: 8400 },
      { role: 'MID', champId: 'Orianna', champArchetype: 'balanced', gold: 9600 },
      { role: 'ADC', champId: 'Xayah', champArchetype: 'hypercarry', gold: 10500 },
      { role: 'SUP', champId: 'Rakan', champArchetype: 'engage', gold: 5200 },
    ],
  };

  // 检测霞洛双飞 + 经典带球进场双羁绊
  const combos = detectTeamCombos(team.players);
  assert.ok(combos.some((c) => c.id === 'xayah_rakan'), 'Must detect 霞洛双飞');
  assert.ok(combos.some((c) => c.id === 'ball_delivery'), 'Must detect 经典带球进场');

  // 实时经济自动出装
  const adcItems = computePlayerItems(team.players[3]);
  assert.ok(adcItems.length >= 3, '10.5k gold ADC should have boots + 2+ completed items');

  // 综合战术加分（带惩戒 + 双 TP + 持续团战符文）
  const loadouts = {
    TOP: { spellD: 'Flash', spellF: 'Teleport', keystoneId: 'Conqueror' },
    JUG: { spellD: 'Flash', spellF: 'Smite', keystoneId: 'Conqueror' },
    MID: { spellD: 'Flash', spellF: 'Teleport', keystoneId: 'PhaseRush' },
    ADC: { spellD: 'Flash', spellF: 'Barrier', keystoneId: 'LethalTempo' },
    SUP: { spellD: 'Flash', spellF: 'Ignite', keystoneId: 'Aftershock' },
  };
  const evalRes = evaluateTeamTacticalBonus({
    team,
    nodeIndex: 3,
    choiceId: 'FORCE_BARON',
    opChampIds: ['Orianna', 'Vi'],
    loadouts,
  });
  assert.ok(evalRes.bonus > 10, 'Full combo + OP + engage + items should give strong tactical bonus');
  assert.ok(evalRes.tags.some((t) => t.includes('霞洛双飞')));
});

test('全 172 英雄出装流派校验：法刺/物理刺客/法师/软硬辅绝不串装', () => {
  // 1. 妖姬、阿卡丽、小鱼人必须走纯 AP 法刺出装，不能出幽梦/星蚀/无尽等 AD 装
  for (const apAssassinId of ['Leblanc', 'Akali', 'Fizz', 'Ahri', 'Katarina', 'Ekko']) {
    const profile = resolveBuildProfile({ champId: apAssassinId, role: 'MID', champArchetype: 'assassin' });
    assert.equal(profile, 'ap_assassin', `${apAssassinId} must be ap_assassin`);
    const items = computePlayerItems({ champId: apAssassinId, role: 'MID', champArchetype: 'assassin', gold: 14500 });
    assert.ok(items.some((x) => x.name === '卢登的伙伴' || x.name === '影焰'), `${apAssassinId} must build AP items`);
    assert.ok(!items.some((x) => ['幽梦之灵', '星蚀', '无尽之刃', '三相之力'].includes(x.name)), `${apAssassinId} must NOT build AD items`);
  }

  // 2. 劫、泰隆、奇亚娜、杰斯必须走 AD 穿甲刺客，不能出法穿鞋/中娅
  for (const adAssassinId of ['Zed', 'Talon', 'Qiyana', 'Jayce']) {
    const profile = resolveBuildProfile({ champId: adAssassinId, role: 'MID', champArchetype: 'assassin' });
    assert.equal(profile, 'ad_assassin', `${adAssassinId} must be ad_assassin`);
    const items = computePlayerItems({ champId: adAssassinId, role: 'MID', champArchetype: 'assassin', gold: 14500 });
    assert.ok(items.some((x) => x.name === '幽梦之灵'), `${adAssassinId} must build Youmuu`);
    assert.ok(!items.some((x) => ['法师之靴', '中娅沙漏', '卢登的伙伴'].includes(x.name)), `${adAssassinId} must NOT build AP items`);
  }

  // 3. 沙皇、维克托、兰博、格温不能出暴击/AD战士装
  assert.equal(resolveBuildProfile({ champId: 'Azir', role: 'MID', champArchetype: 'hypercarry' }), 'ap_mage');
  assert.equal(resolveBuildProfile({ champId: 'Rumble', role: 'TOP', champArchetype: 'balanced' }), 'ap_bruiser');

  // 4. 硬辅与软辅走辅助低价出装（且包含出门装/散件/真眼/药水，严格不超过 6 格）
  const leonaItems = computePlayerItems({ champId: 'Leona', role: 'SUP', champArchetype: 'engage', gold: 7600 });
  assert.equal(leonaItems.filter((x) => x.isCompleted).length, 3, '7.6k gold Leona should have 3 completed items');
  assert.ok(leonaItems.length <= 6 && leonaItems.length >= 4, 'Leona should fill leftover slots with starter/components/wards up to 6');
  const startItems = computePlayerItems({ champId: 'Leblanc', role: 'MID', champArchetype: 'assassin', gold: 500 });
  assert.ok(startItems.some((x) => x.name === '多兰之戒') && startItems.some((x) => x.name === '生命药水'), '500g MID should start with Doran Ring + Health Potion');
  const earlyItems = computePlayerItems({ champId: 'Leblanc', role: 'MID', champArchetype: 'assassin', gold: 2400 });
  assert.ok(earlyItems.some((x) => x.kind === 'component'), '2.4k gold MID should show components (e.g. Lost Chapter / Boots)');
  assert.equal(resolveBuildProfile({ champId: 'Lulu', role: 'SUP', champArchetype: 'balanced' }), 'support_enchanter');

  // 5. 全 172 名英雄均显式覆盖且落入合法装备池，且第一件必须为核心大件而非鞋子
  const tacticsSrc = fs.readFileSync(path.join(__dirname, '../engine/tactics_engine.js'), 'utf8');
  const unmapped = champions.filter((c) => !tacticsSrc.includes(`'${c.id}'`));
  assert.deepEqual(unmapped.map((c) => c.id), [], 'All 172 champions must be explicitly mapped in tactics_engine.js');
  for (const [profileName, list] of Object.entries(ITEM_BUILDS)) {
    assert.ok(!list[0].name.includes('靴') && !list[0].name.includes('胫甲'), `${profileName} first item must be a core item, not boots`);
  }
  for (const c of champions) {
    const profile = resolveBuildProfile({ champId: c.id, role: c.roles[0] || 'MID', champArchetype: c.archetype });
    assert.ok(ITEM_BUILDS[profile], `${c.id} resolved to valid build profile ${profile}`);
  }

  // 6. 中单选择「强压换血寻单杀」1v1 必须匹配对位中单且镜头在中路，绝不会变成跟打野单挑
  const mech = resolveSeasonMechanics('S15', '2025-03-15');
  const mkTeam = (tag) =>
    ROLES.map((r, i) => ({
      role: r,
      ign: `${tag}_${r}`,
      fullName: `${tag} ${r}`,
      ovr: 88,
      condition: 88,
      proficiency: 90,
      isProtagonist: tag === 'BLG' && r === 'MID',
      champId: ['Gnar', 'Vi', 'Leblanc', 'Ashe', 'Leona'][i],
      champName: ['纳尔', '蔚', '乐芙兰', '艾希', '蕾欧娜'][i],
      champIcon: '',
      champArchetype: ['bruiser', 'engage', 'assassin', 'hypercarry', 'engage'][i],
    }));
  const sim1v1 = createSimState({
    matchMeta: { blueTag: 'BLG', redTag: 'TES' },
    mechanics: mech,
    bluePlayers: mkTeam('BLG'),
    redPlayers: mkTeam('TES'),
    userSide: 'BLUE',
    userRole: 'MID',
    seed: 12345,
  });
  const stepRes = stepSimNode(sim1v1, 'AGGRESSIVE_LANE');
  assert.equal(stepRes.ok, true);
  assert.equal(stepRes.skirmish.fighters.length, 2, '1v1 must have exactly 2 fighters');
  assert.ok(stepRes.skirmish.fighters.every((f) => f.role === 'MID'), '1v1 MID lane trade must be MID vs MID');
  assert.ok(stepRes.skirmish.areaLabel.includes('中路'), '1v1 MID lane trade must focus on mid lane');

  // 7. 跨时代装备防穿越校验（S5经典 / S9老商城 / S12神话 / S15现代）
  const s5MidEarly = computePlayerItems({ champId: 'Orianna', role: 'MID', gold: 2400 }, 5);
  assert.ok(s5MidEarly.every((x) => x.icon.includes('/6.24.1/')), 'S5 must use classic 6.24.1 item icons');
  assert.ok(s5MidEarly.some((x) => x.name === '和谐圣杯'), 'S5 2.4k Orianna should hold Chalice of Harmony component');
  const s5MidCore = computePlayerItems({ champId: 'Orianna', role: 'MID', gold: 2600 }, 5);
  assert.ok(s5MidCore.some((x) => x.name === '雅典娜的邪恶圣杯'), 'S5 2.6k Orianna should complete Athene Unholy Grail');
  const s5Jug = computePlayerItems({ champId: 'LeeSin', role: 'JUG', gold: 500 }, 5);
  assert.ok(s5Jug.some((x) => x.name === '猎人的宽刃刀' && x.cost <= 450), 'S5 AD jungler must start with 350g Hunter Machete');
  const s5Sup = computePlayerItems({ champId: 'Thresh', role: 'SUP', gold: 500 }, 5);
  assert.ok(s5Sup.some((x) => x.name === '圣物之盾' && x.cost <= 450), 'S5 tank support must start with Relic Shield');
  assert.ok(!s5MidCore.some((x) => ['焚天', '影焰', '卢登的伙伴', '云游图鉴', '焰爪猫幼崽'].includes(x.name)), 'S5 must never contain modern items');

  // S8 打野出门必须带 350g 宽刃刀/护身符，绝不会出门就带 2625g 战士附魔打野刀！
  const s8AdJug = computePlayerItems({ champId: 'LeeSin', role: 'JUG', gold: 500 }, 8);
  assert.ok(s8AdJug.some((x) => x.name === '猎人的宽刃刀' && x.cost <= 450), 'S8 AD jungler must start with 350g Machete');
  assert.ok(!s8AdJug.some((x) => x.name.includes('附魔')), 'S8 500g jungler must NEVER start with completed jungle enchant');
  const s8ApJug = computePlayerItems({ champId: 'Elise', role: 'JUG', gold: 500 }, 8);
  assert.ok(s8ApJug.some((x) => x.name === '猎人的护身符' && x.cost <= 450), 'S8 AP jungler must start with 350g Talisman');

  const s9Mid = computePlayerItems({ champId: 'Leblanc', role: 'MID', gold: 5000 }, 9);
  assert.ok(s9Mid.some((x) => x.name === '卢登的回声') && s9Mid[0].icon.includes('/9.24.2/'), 'S9 must use Luden Echo + 9.24.2 icons');

  const s12Top = computePlayerItems({ champId: 'Aatrox', role: 'TOP', gold: 5000 }, 12);
  assert.ok(s12Top.some((x) => x.name.includes('渴血战斧')) && s12Top[0].icon.includes('/13.24.1/'), 'S12 must use Goredrinker Mythic + 13.24.1 icons');

  // 8. 英雄分路防离谱选人校验（杜绝盖伦打ADC、泰隆打辅助、莎弥拉打辅助等）
  assert.ok(!championsById.Garen.roles.includes('ADC'), 'Garen must not be ADC');
  assert.ok(!championsById.Talon.roles.includes('SUP'), 'Talon must not be SUP');
  assert.ok(championsById.Samira.roles.includes('ADC') && !championsById.Samira.roles.includes('SUP'), 'Samira must be ADC');
  assert.ok(!championsById.Kayle.roles.includes('JUG'), 'Kayle must not be JUG');
});

test('S1-S16 全面防时空错乱校验：英雄上线年份 + 节点机制文案 + 野区资源', () => {
  // 1. S8 BP 不能出现 S9+ 新英雄（如萨勒芬妮/厄斐琉斯/奎桑提/梅尔），且 AI 自动 BP 绝不选未来英雄
  const bpS8 = createBpState({ banCountPerTeam: 5, seasonNum: 8, userSide: 'BLUE' });
  assert.equal(canSelectChampion(bpS8, 'Kaisa', championsById), true, 'KaiSa (S8) must be selectable in S8');
  assert.equal(canSelectChampion(bpS8, 'Seraphine', championsById), false, 'Seraphine (S10) must be blocked in S8');
  assert.equal(canSelectChampion(bpS8, 'Aphelios', championsById), false, 'Aphelios (S9) must be blocked in S8');
  assert.equal(canSelectChampion(bpS8, 'Mel', championsById), false, 'Mel (S15) must be blocked in S8');
  while (!bpS8.finished) {
    const mv = pickAiBpMove(bpS8, champions, { rng: () => 0.37 });
    assert.ok(mv, 'AI must always find a valid S8 champion');
    assert.ok(championsById[mv].releaseSeason <= 8, `AI picked future champ ${mv} (S${championsById[mv].releaseSeason}) in S8`);
    const r = applyBpAction(bpS8, mv, championsById);
    assert.equal(r.ok, true);
  }

  // 2. S5 节点文案绝不出现 先锋/一血塔/镀层/听牌龙/龙魂/巢虫/厄塔汗/远古巨龙
  const s5Mech = resolveSeasonMechanics('S5', '2015-08-15');
  const s5Sim = createSimState({
    matchMeta: { blueTag: 'EDG', redTag: 'SKT' },
    mechanics: s5Mech,
    bluePlayers: ROLES.map((r) => ({ role: r, ign: `B_${r}`, champId: 'Ahri' })),
    redPlayers: ROLES.map((r) => ({ role: r, ign: `R_${r}`, champId: 'Zed' })),
  });
  const s5NodeText = JSON.stringify(s5Sim.nodes);
  for (const forbidden of ['镀层', '先锋', '一血塔', '听牌龙', '龙魂', '巢虫', '厄塔汗', '远古巨龙']) {
    assert.ok(!s5NodeText.includes(forbidden), `S5 nodes must not mention "${forbidden}"`);
  }

  // 3. S8 节点文案有先锋，但绝不出现 镀层/听牌龙/龙魂/巢虫/厄塔汗
  const s8Mech = resolveSeasonMechanics('S8', '2018-03-15');
  const s8Sim = createSimState({
    matchMeta: { blueTag: 'IG', redTag: 'RNG' },
    mechanics: s8Mech,
    bluePlayers: ROLES.map((r) => ({ role: r, ign: `B_${r}`, champId: 'Ahri' })),
    redPlayers: ROLES.map((r) => ({ role: r, ign: `R_${r}`, champId: 'Zed' })),
  });
  const s8NodeText = JSON.stringify(s8Sim.nodes);
  assert.ok(s8NodeText.includes('先锋'), 'S8 nodes should include Rift Herald');
  for (const forbidden of ['镀层', '听牌龙', '龙魂', '巢虫', '厄塔汗']) {
    assert.ok(!s8NodeText.includes(forbidden), `S8 nodes must not mention "${forbidden}"`);
  }

  // 4. 蝴蝶效应选手转会实时解析校验（所属战队.首发 + 世界.选手状态）
  const liveParsed = parseLiveRosterOverrides({
    所属战队: { 战队名称: 'RNG', 首发: { 上单: 'TheShy', 射手: 'Uzi' } },
    世界: {
      选手状态: {
        Faker: 'EDG/中单/首发/跨赛区重磅转会',
        Clearlove7: 'EDG/打野/退役',
      },
    },
  });
  assert.equal(liveParsed.ownLineup.TOP, 'TheShy', 'Live own lineup must read transferred TOP');
  assert.equal(liveParsed.transfersByTeam.EDG?.MID, 'Faker', 'Butterfly transfer must place Faker into EDG MID');
  assert.equal(liveParsed.transfersByTeam.EDG?.JUG, undefined, 'Retired player must not overwrite starter');
});

test('V2.0 全联盟活数据库：逐赛季真实十维、双轨历史分歧点隔离与正文 AI 静默注入', () => {
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
  const idx = buildLiveDbIndex(db);
  assert.equal(db.peopleCount, Object.keys(db.people).length);
  assert.equal(db.peopleCount, 1290);
  assert.equal(db.clubCount, 108);
  assert.ok(db.people['炫神'] && db.people['炫神'].name === '许昊龙', 'XuanShen must exist in DB');
  assert.ok(!db.people['戚蓝伊'] && !db.people['徐蜜乐'] && !db.people['lena'], 'Duplicate non-player entries must be merged');
  assert.ok(db.people['戚蓝尹'].aliases.includes('戚蓝伊') && db.people['徐乐鑫'].aliases.includes('徐蜜乐'));
  assert.equal(resolveTeamCoach(db, 'DRX', 'S16').id, 'Joker(赵在邑)');
  assert.equal(resolveTeamCoach(db, 'GEN', 'S16').id, 'Ryu');
  assert.equal(resolveTeamCoach(db, 'JDG', 'S16').id, 'Tabe');
  assert.ok(db.people.tabe.coachStats && db.people.ryu.coachStats && db.people.joker_kr.coachStats, 'Tabe/Ryu/Joker_KR must have coachStats');
  assert.ok(db.clubs.NS && db.clubs.BRO && db.clubs.BFX, 'New LCK clubs NS/BRO/BFX must exist');
  assert.equal(resolveClubKey(db, 'SKT'), 'T1');
  assert.equal(resolveClubKey(db, 'DWG'), 'DK');
  assert.equal(resolveClubKey(db, 'GEN'), 'GEN.G / GEN');
  assert.equal(resolveClubKey(db, 'DNF'), 'AFS');
  assert.equal(resolveClubKey(db, 'SB'), 'BFX');
  assert.equal(resolveClubKey(db, 'MKOI'), 'MAD / MDK');

  // S1-S16 全赛季阵容洁净度与关键纠错断言
  for (const [sid, s] of Object.entries(seasons)) {
    for (const t of s.teams) {
      for (const pos of ROLES) {
        const val = t.roster?.[pos];
        assert.ok(val && val !== 'undefined' && !/；|教练|中野|团战|上中野/.test(val), `${sid} ${t.tag} ${pos} must be clean, got ${val}`);
      }
      if (t.summerRoster) {
        for (const pos of ROLES) {
          const val = t.summerRoster[pos];
          assert.ok(val && val !== 'undefined', `${sid} ${t.tag} summerRoster.${pos} must be clean`);
        }
      }
    }
  }
  const s4Omg = seasons.S4.teams.find((t) => t.tag === 'OMG');
  assert.equal(s4Omg.summerRoster.MID, 'Cool');
  const s6Rng = seasons.S6.teams.find((t) => t.tag === 'RNG');
  assert.equal(s6Rng.roster.ADC, 'wuxx');
  assert.equal(s6Rng.summerRoster.ADC, 'Uzi');
  const s11T1 = seasons.S11.teams.find((t) => t.tag === 'T1');
  assert.equal(s11T1.summerRoster.ADC, 'Gumayusi');
  const s11Dk = seasons.S11.teams.find((t) => t.tag === 'DK');
  assert.equal(s11Dk.roster.TOP, 'Khan');
  assert.equal(resolveTeamCoach(db, 'BLG', 'S16').id, 'Daeny');
  assert.equal(resolveTeamCoach(db, 'HLE', 'S16').id, 'Homme');
  assert.equal(resolveTeamCoach(db, 'AL', 'S16').id, 'BigWei');
  assert.equal(resolveTeamCoach(db, 'TES', 'S16').id, 'Poppy');
  assert.deepEqual(db.people.homme.types, ['选手', '教练'], 'Homme must merge player+coach profiles');
  assert.equal(championsById.Fiddlesticks.releaseSeason, 1, 'Fiddlesticks must be S1');

  // Uzi S7 = 94 OVR, S8 = 96 OVR, 绝活含薇恩(99)
  const uziS7 = resolvePlayerSeasonProfile({ db, index: idx, ign: 'Uzi', seasonId: 'S7', role: 'ADC' });
  const uziS8 = resolvePlayerSeasonProfile({ db, index: idx, ign: 'Uzi', seasonId: 'S8', role: 'ADC' });
  assert.equal(uziS7.foundInDb, true);
  assert.equal(uziS7.ovr, 94, 'Uzi S7 OVR must match original card 94');
  assert.equal(uziS8.ovr, 96, 'Uzi S8 OVR must match original card 96');
  assert.ok(uziS7.signatures.some((s) => s.id === 'Vayne' && s.prof === 99), 'Uzi must have Vayne 99 signature');

  // 重大变故才改 OVR
  const uziInj = resolvePlayerSeasonProfile({
    db, index: idx, ign: 'Uzi', seasonId: 'S7', role: 'ADC',
    overlay: { startYear: 2017, playerChanges: { uzi: { ovrDelta: -6, majorEvents: ['手伤复发'] } } },
  });
  assert.equal(uziInj.ovr, 88, 'Major injury -6 must reduce OVR from 94 to 88');

  // 双轨历史分歧点：2017 开局即使推进到 2018，也不得出现 2017/2023/2026 原历史事件，且不留空标题，曾用ID保留
  const yushuang = db.people['余霜'];
  const filtered2018 = filterProfileByDivergence(yushuang.summary, { startYear: 2017, currentYear: 2018 });
  assert.ok(!filtered2018.includes('2026年') && !filtered2018.includes('2023年'), 'Must strip >= startYear future timeline lines');
  const scout2017 = filterProfileByDivergence(db.people.scout.summary, { startYear: 2017, currentYear: 2017 });
  assert.ok(scout2017.includes('曾用与现用ID:') && scout2017.includes('Scout'), 'Scout 曾用与现用ID must be preserved in S7');
  assert.ok(!/黑料争议:\s*$/.test(scout2017) && !/口头禅与语录:\s*$/.test(scout2017), 'Empty filtered section headers must be pruned');

  // 静默注入：正文提到“小狗”自动命中 Uzi + RNG 俱乐部
  const inj = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2017, playerChanges: {}, customPeople: {}, archiveEvents: [] },
    recentText: '赛后采访里大家都在聊小狗这把的薇恩操作太离谱了',
    blueTag: 'RNG', redTag: 'EDG', seasonId: 'S7', currentYear: 2017,
  });
  assert.ok(inj.matchedPeople.includes('Uzi'), 'Nickname 小狗 must match Uzi for AI prompt injection');
  assert.ok(inj.matchedClubs.includes('RNG') && inj.matchedClubs.includes('EDG'));
  assert.ok(inj.text.includes('<esports_live_db'));

  // S1-S16 当日值班排班器：S7 必须只抽到 S7 当年真实在岗解说与主持，且同一天结果稳定
  const d1 = pickDailyBroadcastTeam(seasons.S7, '2017-10-15');
  const d2 = pickDailyBroadcastTeam(seasons.S7, '2017-10-15');
  assert.deepEqual(d1, d2, 'Same date must produce deterministic broadcast schedule');
  assert.ok(seasons.S7.hosts.includes(d1.host), `S7 host ${d1.host} must be from S7 real host roster`);
  assert.ok(d1.casters.length >= 2 && d1.casters.every((c) => seasons.S7.cast.includes(c)));

  // 4天精准生涯事件计时器：隔 2 天不触发，隔 5 天精准触发
  const ov = { startYear: 2017, lastEventDate: '2017-10-10', playerChanges: {}, customPeople: {}, archiveEvents: [] };
  assert.equal(evaluateCareerEventTimer(ov, '2017-10-12', 4).shouldTrigger, false);
  const fired = evaluateCareerEventTimer(ov, '2017-10-15', 4);
  assert.equal(fired.shouldTrigger, true);
  assert.equal(fired.daysSince, 5);
  assert.ok(fired.promptLine.includes('导演计时提醒'));
});

test('英雄熟练度6档系数、英雄池数值解析与大心脏机制接入', () => {
  // 1. 解析角色卡英雄池深度（数字+括号标签 / 纯文本档位 / 越界截断）
  const parsed = parseHeroProficiencyMap({
    阿兹尔: '96（绝活）',
    发条: '91（招牌）',
    阿狸: 86,
    妖姬: '入门',
    亚索: '108',
    提莫: '12',
  });
  assert.deepEqual(parsed, {
    阿兹尔: 96,
    发条: 91,
    阿狸: 86,
    妖姬: 70,
    亚索: 100,
    提莫: 50,
  });

  // 2. 严格对齐 [选手]能力体系 6 档熟练度系数
  assert.equal(getProficiencyFactor(97), 1.10);
  assert.equal(getProficiencyFactor(95), 1.10);
  assert.equal(getProficiencyFactor(92), 1.06);
  assert.equal(getProficiencyFactor(86), 1.03);
  assert.equal(getProficiencyFactor(78), 1.00);
  assert.equal(getProficiencyFactor(68), 0.92);
  assert.equal(getProficiencyFactor(57), 0.85);

  // 3. createSimState 保留主角熟练度与大心脏 clutchBonus
  const mech = resolveSeasonMechanics('S15', '2025-03-15');
  const mkTeam = (tag, clutchVal) =>
    ROLES.map((r) => ({
      role: r,
      ign: `${tag}_${r}`,
      ovr: 85,
      condition: 90,
      proficiency: r === 'MID' ? 96 : 80,
      clutchBonus: r === 'MID' ? clutchVal : 0,
      champId: 'Ahri',
      champName: '阿狸',
    }));
  const sim = createSimState({
    matchMeta: { blueTag: 'BLG', redTag: 'TES' },
    mechanics: mech,
    bluePlayers: mkTeam('BLG', 0.15),
    redPlayers: mkTeam('TES', 0),
    seed: 2026,
  });
  const blueMid = sim.teams.BLUE.players.find((p) => p.role === 'MID');
  assert.equal(blueMid.proficiency, 96);
  assert.equal(blueMid.clutchBonus, 0.15);

  // 4. 伴侣自动关联注入与三档 NTL 开关隔离校验
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
  const idx = buildLiveDbIndex(db);
  const injNtl = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2018, playerChanges: {}, customPeople: {}, archiveEvents: [] },
    recentText: '赛后 Uzi 和 Rookie 在休息室聊天',
    blueTag: 'RNG', redTag: 'IG', seasonId: 'S8', currentYear: 2018, ntlMode: 'NTL驱动',
  });
  assert.ok(injNtl.matchedPartners.includes('奥咪咪'), 'Uzi must auto-link 奥咪咪 in NTL驱动 mode');
  assert.ok(injNtl.text.includes('[关联伴侣·奥咪咪') && injNtl.text.includes('高能模式'));

  const injPure = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2018, playerChanges: {}, customPeople: {}, archiveEvents: [] },
    recentText: '赛后 Uzi 和 Rookie 在休息室聊天',
    blueTag: 'RNG', redTag: 'IG', seasonId: 'S8', currentYear: 2018, ntlMode: '纯电竞',
  });
  assert.deepEqual(injPure.matchedPartners, [], '纯电竞 mode must NOT auto-link partners');
  assert.ok(!injPure.text.includes('NTL'));

  // 5. 四档性转模式联动校验（选手全员性转自动暂停嫂子团 + 战败性转惩罚赛后触发）
  const injGbAll = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2018, playerChanges: {}, customPeople: {}, archiveEvents: [] },
    recentText: 'Faker 和 Uzi 在后台碰面了',
    blueTag: 'RNG', redTag: 'T1', seasonId: 'S8', currentYear: 2018, ntlMode: 'NTL驱动', genderBendMode: '选手全员性转',
  });
  assert.ok(injGbAll.matchedPartners.includes('奥咪咪'), '选手全员性转 must KEEP partners as yuri couples');
  assert.ok(injGbAll.text.includes('百合伴侣') && injGbAll.text.includes('性转平行宇宙：选手全员性转') && injGbAll.text.includes('大魔王学姐'));

  const injGbDefeat = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2018, playerChanges: {}, customPeople: {}, archiveEvents: [] },
    recentText: 'Faker 和 Uzi 在后台碰面了',
    blueTag: 'RNG', redTag: 'T1', seasonId: 'S8', currentYear: 2018, ntlMode: '自然暗流', genderBendMode: '战败性转惩罚',
  });
  assert.ok(injGbDefeat.matchedPartners.includes('奥咪咪'), '战败性转惩罚 keeps original world + partners before defeat');
  assert.ok(injGbDefeat.text.includes('战败性转惩罚模式'));

  sim.finished = true;
  sim.winner = 'BLUE';
  const dirDefeat = compileMatchDirective({ sim, bp: null, championsById, genderBendMode: '战败性转惩罚' });
  assert.ok(dirDefeat.includes('战败性转惩罚已触发'), 'Match report must trigger defeat gender-bend punishment when mode is enabled');

  // 6. 单人指定性转开关 + 赛后自选勾选与限时契约
  const ovCustom = { startYear: 2018, playerChanges: {}, customPeople: {}, archiveEvents: [], genderBentPeople: {} };
  assert.equal(togglePersonGenderBend(ovCustom, 'faker'), true);
  const injSingle = buildAiContextInjection({
    db, index: idx, overlay: ovCustom,
    recentText: 'Faker 和 Uzi 在后台碰面了',
    blueTag: 'RNG', redTag: 'T1', seasonId: 'S8', currentYear: 2018, ntlMode: '自然暗流', genderBendMode: '关闭',
  });
  assert.ok(injSingle.text.includes('[单独指定性转名单（仅限以下人物）]') && injSingle.text.includes('Faker') && !injSingle.text.includes('- Uzi：'), 'Only Faker should be gender-bent');
  assert.ok(injSingle.matchedPartners.includes('奥咪咪'), 'Uzi is NOT gender-bent so 奥咪咪 partner link must remain intact');

  const dirSelectiveOff = compileMatchDirective({ sim, bp: null, championsById, genderBendMode: '战败性转惩罚', defeatGbConfig: { enabled: false } });
  assert.ok(!dirSelectiveOff.includes('战败性转惩罚已触发'), 'Unchecking defeatGbConfig must suppress defeat gender-bend');
  const dirSelectiveTemp = compileMatchDirective({ sim, bp: null, championsById, defeatGbConfig: { enabled: true, targetIgn: 'Faker', duration: 'temp' } });
  assert.ok(dirSelectiveTemp.includes('指定目标：Faker') && dirSelectiveTemp.includes('限时惩罚契约'));
});

test('LCK/OGN 排班 + 扩容亲属伴侣关联 + 按赛季过滤女主播触发', () => {
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
  const idx = buildLiveDbIndex(db);
  assert.ok(db.peopleCount >= 900, 'Expanded DB should have >= 900 people');

  // 1. LCK & OGN 赛区专属解说与主持排班
  const lckCast = pickDailyBroadcastTeam({ id: 'S15', name: 'S15' }, '2025-04-12', 'LCK');
  assert.equal(lckCast.region, 'LCK');
  assert.ok(lckCast.casters.some((c) => /全镛埈|CloudTemplar|Pony/.test(c)), 'S15 LCK must pick Korean casters');
  const ognCast = pickDailyBroadcastTeam({ id: 'S4', name: 'S4' }, '2014-07-20', 'OGN');
  assert.equal(ognCast.region, 'OGN');
  assert.ok(['赵恩娜', '权怡瑟', '赵恩静'].includes(ognCast.host), 'S4 OGN must pick era-accurate OGN host');

  // 2. 新增亲属/伴侣与 5 对已有伴侣关联校验
  assert.ok(findPartnerKeysForPerson(db, 'oner').includes('文慧真'));
  assert.ok(findPartnerKeysForPerson(db, 'gumayusi').includes('mongi'));
  assert.ok(findPartnerKeysForPerson(db, 'bang').includes('朴志宣'));
  assert.ok(findPartnerKeysForPerson(db, 'letme').includes('墨子'));

  // 3. 女主播关键词触发：正常比赛日 0 触发；聊到直播/查房/二台时按赛季精准过滤（不时空错乱）
  assert.deepEqual(pickActiveFemaleStreamers(db, 'S15', '这波大龙团战打得太漂亮了', '2025-05-01'), []);
  const s4Streamers = pickActiveFemaleStreamers(db, 'S4', '休赛期下播后去查房看女主播', '2014-08-01');
  assert.ok(s4Streamers.length >= 1, 'S4 streaming chat must pick active S4 female streamers');
  assert.ok(s4Streamers.every(({ person }) => person.activeSeasons[0] <= 4 && person.activeSeasons[1] >= 4), 'S4 must NOT include future streamers like 林七七');

  const s15Streamers = pickActiveFemaleStreamers(db, 'S15', '赛后去二台看直播连麦', '2025-05-01');
  assert.ok(s15Streamers.length >= 1, 'S15 streaming chat must pick active S15 female streamers');
  assert.ok(s15Streamers.every(({ person }) => person.activeSeasons[0] <= 15 && person.activeSeasons[1] >= 15), 'S15 must NOT include S4-S8 banned/retired streamers');

  const injLck = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2025, playerChanges: {}, customPeople: {}, archiveEvents: [] },
    recentText: 'Oner 打完比赛后晚上开播查房',
    blueTag: 'T1', redTag: 'GEN', seasonId: 'S15', region: 'LCK',
    seasonObj: { id: 'S15', name: 'S15' }, dateStr: '2025-05-01', currentYear: 2025,
  });
  assert.ok(injLck.text.includes('LCK 场馆值班排班'), 'LCK injection must label LCK broadcast');
  assert.ok(injLck.matchedPartners.includes('文慧真'), 'Oner must auto-link sister 文慧真');
  assert.ok(injLck.matchedStreamers.length >= 1 && injLck.text.includes('[当季活跃女主播参考'), 'Streaming keyword must inject active female streamers');

  // 4. 跨国地点优先分流 + 韩国女团/女明星触发（平时 0 消耗，开幕式/酒会按年代触发）
  assert.equal(resolveLocationCountry('首尔', 'LPL'), 'KR', 'LPL team in Seoul must use KR pool');
  assert.equal(resolveLocationCountry('上海', 'LCK'), 'CN', 'LCK team in Shanghai must use CN pool');
  assert.equal(resolveLocationCountry('伦敦', 'LPL'), 'INTL', 'London Worlds must use INTL mixed pool');

  const lplInSeoul = pickActiveFemaleStreamers(db, 'S15', '在首尔打完世界赛晚上开播查房', '2025-10-15', { location: '首尔', region: 'LPL' });
  assert.ok(lplInSeoul.length >= 1 && lplInSeoul.every((x) => x.country === 'KR'), 'LPL player in Seoul must get Korean streamers');
  const lckInShanghai = pickActiveFemaleStreamers(db, 'S15', '来上海打比赛晚上开播连麦', '2025-10-15', { location: '上海', region: 'LCK' });
  assert.ok(lckInShanghai.length >= 1 && lckInShanghai.every((x) => x.country === 'CN'), 'LCK player in Shanghai must get Chinese streamers');

  assert.deepEqual(pickActiveCelebrities(db, 'S15', '训练赛打得不错', '2025-10-15'), []);
  const s3Celebs = pickActiveCelebrities(db, 'S3', '世界赛开幕式与庆功宴酒会', '2013-10-05', { location: '首尔', region: 'OGN' });
  assert.ok(s3Celebs.length >= 1 && s3Celebs.every(({ person }) => person.activeSeasons[0] <= 3), 'S3 must only pick S2-S3 active idols like IU/林允儿/裴秀智');
  const injCeleb = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2025, playerChanges: {}, customPeople: {}, archiveEvents: [] },
    recentText: '世界赛开幕式后参加财阀品牌酒会遇到女团嘉宾',
    blueTag: 'BLG', redTag: 'T1', seasonId: 'S15', region: 'LPL', location: '首尔',
    seasonObj: { id: 'S15', name: 'S15' }, dateStr: '2025-10-20', currentYear: 2025,
  });
  assert.ok(injCeleb.matchedCelebrities.length >= 1 && injCeleb.text.includes('[当季活跃女团/女明星参考'), 'Opening ceremony/gala keyword must inject active idols');

  // 5. 70+ 明星定制性转档案 + 普通选手数据驱动自动生成校验
  const fakerGb = buildGenderBendProfile('faker', db.people.faker);
  assert.equal(fakerGb.isHandcrafted, true);
  assert.ok(fakerGb.appearance.includes('黑框') && fakerGb.contrast.includes('可乐'));

  const berylGb = buildGenderBendProfile('beryl', db.people.beryl);
  assert.equal(berylGb.isHandcrafted, true);
  assert.ok(berylGb.title.includes('二次元'));

  const autoGb1 = buildGenderBendProfile('test_rookie_jug', { id: 'TestRookie', role: 'JUG', signatures: [{ name: '盲僧' }] }, { ability: { 进攻: 92, 防守: 75, 操作: 90 } });
  const autoGb2 = buildGenderBendProfile('test_rookie_jug', { id: 'TestRookie', role: 'JUG', signatures: [{ name: '盲僧' }] }, { ability: { 进攻: 92, 防守: 75, 操作: 90 } });
  assert.equal(autoGb1.isHandcrafted, false);
  assert.deepEqual(autoGb1, autoGb2, 'Auto-generated gender-bend profile must be 100% deterministic');
  assert.ok(autoGb1.contrast.includes('盲僧') && autoGb1.contrast.includes('进攻'));
});

test('V2.2 玩家反馈专项回归：无敌流统治力 + 败方低分曲线 + 过滤偏门BP + S12夏转Bin + 二路B站指令', () => {
  // 1. S12 夏季赛 BLG 上单必须为 Bin，RNG 上单为 Breathe
  const s12Blg = seasons.S12.teams.find((t) => t.tag === 'BLG');
  const s12Rng = seasons.S12.teams.find((t) => t.tag === 'RNG');
  assert.equal(s12Blg.summerRoster.TOP, 'Bin');
  assert.equal(s12Rng.summerRoster.TOP, 'Breathe');

  // 2. 无敌流 100 OVR 主角统治力 & 败方真实低评分曲线
  const mech = resolveSeasonMechanics('S14', '2024-08-10');
  const mkP = (tag, role, ovr, isProtag = false) => ({
    role, ign: `${tag}_${role}`, fullName: `${tag} ${role}`, ovr, condition: 95, proficiency: 95,
    isProtagonist: isProtag, ability: { 进攻: ovr, 防守: ovr, 发育: ovr, 团战: ovr, 支援: ovr, 操作: ovr, 反应: ovr, 意识: ovr, 沟通: ovr, 适应: ovr },
    champId: role === 'TOP' ? 'Aatrox' : role === 'JUG' ? 'Vi' : role === 'MID' ? 'Ahri' : role === 'ADC' ? 'Kaisa' : 'Nautilus',
    champName: role === 'TOP' ? '亚托克斯' : role === 'JUG' ? '蔚' : role === 'MID' ? '阿狸' : role === 'ADC' ? '卡莎' : '诺提勒斯',
    champArchetype: 'balanced',
  });
  const bluePlayers = ROLES.map((r) => mkP('LNG', r, r === 'MID' ? 100 : 82, r === 'MID'));
  const redPlayers = ROLES.map((r) => mkP('BLG', r, 88, false));
  const sim = createSimState({
    matchMeta: { tournament: 'LPL 夏季赛', round: '第 1 局', bo: 'BO3', blueTag: 'LNG', redTag: 'BLG' },
    mechanics: mech, userSide: 'BLUE', userRole: 'MID',
    bluePlayers,
    redPlayers,
    championsById,
    realismMode: 'LEGEND',
    seed: 20240810,
  });
  while (!sim.finished) {
    stepSimNode(sim, sim.nodes[sim.nodeIndex].choices[0].id);
  }
  assert.equal(sim.winner, 'BLUE', '100 OVR 无敌流 protagonist must lead team to victory');
  const protag = sim.teams.BLUE.players.find((p) => p.isProtagonist);
  assert.ok(protag.k >= 8 && protag.d <= 2, `无敌流 protagonist must have dominant KDA, got ${protag.k}/${protag.d}/${protag.a}`);
  const loserRatings = sim.teams.RED.players.map((p) => p.rating);
  assert.ok(Math.min(...loserRatings) <= 3.5, `Worst loser rating must reflect real Hupu low score (<= 3.5), got ${loserRatings.join(',')}`);

  // 3. AI BP 过滤非主流死歌打野（除非版本 OP）
  const bp = createBpState({ seasonId: 'S14', date: '2024-08-10', userSide: 'BLUE' });
  for (let i = 0; i < 20; i++) {
    const move = pickAiBpMove(bp, champions, { opChampIds: ['Vi', 'Sejuani', 'Ahri', 'Kaisa', 'Aatrox'], rng: () => (i * 0.17) % 1 });
    assert.notEqual(move, 'Karthus', 'AI BP should not randomly pick off-meta Karthus jungle when not OP');
    if (move) applyBpAction(bp, move, championsById);
  }

  // 4. 赛后战报指令必须包含真实败方评分红线 + 人气二路与B站复盘要求
  const dir = compileMatchDirective({ sim, bp: null, championsById });
  assert.ok(dir.includes('真实评分尺度红线') && dir.includes('人气二路直播间实时反应') && dir.includes('B站赛后爆款复盘'));

  // 5. 新增 10 位选手高颜值母亲/姐姐 + 性转后百合伴侣与亲属双保留校验
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
  const idx = buildLiveDbIndex(db);
  assert.ok(findPartnerKeysForPerson(db, 'peyz').includes('peyz妈妈') && findPartnerKeysForPerson(db, 'peyz').includes('peyz姐姐'));
  assert.ok(findPartnerKeysForPerson(db, 'lwx').includes('lwx姐姐') && findPartnerKeysForPerson(db, 'lwx').includes('lwx二姐'));
  const ovGbPeyz = { startYear: 2025, playerChanges: {}, customPeople: {}, archiveEvents: [], genderBentPeople: { peyz: true, uzi: true } };
  const injYuriRel = buildAiContextInjection({
    db, index: idx, overlay: ovGbPeyz,
    recentText: 'Peyz 和 Uzi 赛后在休息室聊天',
    blueTag: 'GEN', redTag: 'RNG', seasonId: 'S15', region: 'LCK', location: '首尔',
    seasonObj: { id: 'S15', name: 'S15' }, dateStr: '2025-05-01', currentYear: 2025, ntlMode: '自然暗流', genderBendMode: '关闭',
  });
  assert.ok(injYuriRel.matchedPartners.includes('Peyz妈妈') && injYuriRel.text.includes('关联亲属（性转亦完全保留）'), 'Relatives must be preserved when player is gender-bent');
  assert.ok(injYuriRel.matchedPartners.includes('奥咪咪') && injYuriRel.text.includes('百合伴侣'), 'Partner must be preserved as yuri partner when player is gender-bent');
});

test('V2.3 专项回归：旧版重做技能 + 正文红蓝方识别 + 战术博弈/视野/SVP + 自定义人物增删与4套模板', () => {
  // 1. 重做英雄旧赛季真实技能覆盖
  const modernAatrox = [{ key: 'Q', name: '暗裔利刃' }, { key: 'W', name: '恶火束链' }, { key: 'E', name: '暗影冲决' }, { key: 'R', name: '大灭' }];
  const s5Aatrox = applyLegacySpellOverride('Aatrox', modernAatrox, 5);
  assert.equal(s5Aatrox[0].name, '黑暗之跃');
  assert.equal(s5Aatrox[3].name, '浴血屠戮');
  const s15Aatrox = applyLegacySpellOverride('Aatrox', modernAatrox, 15);
  assert.equal(s15Aatrox[3].name, '大灭');

  // 2. 正文自动识别红蓝方
  assert.equal(detectSideFromChatText('本局 BLG 位于红色方，T1 位于蓝色方', 'BLG', 'T1'), 'RED');
  assert.equal(detectSideFromChatText('裁判宣布蓝色方 BLG 拥有优先选边权', 'BLG', 'T1'), 'BLUE');
  assert.equal(detectSideFromChatText('今天训练赛氛围不错', 'BLG', 'T1'), null);

  // 3. 局内战术博弈 + 视野/伤占/SVP 真实结算
  const mech = resolveSeasonMechanics('S15', '2025-05-10');
  const mkP = (tag, role, ovr, isProtag = false) => ({
    role, ign: `${tag}_${role}`, fullName: `${tag} ${role}`, ovr, condition: 92, proficiency: 92,
    isProtagonist: isProtag, ability: { 进攻: ovr, 防守: ovr, 发育: ovr, 团战: ovr, 支援: ovr, 操作: ovr, 反应: ovr, 意识: ovr, 沟通: ovr, 适应: ovr },
    champId: role === 'TOP' ? 'Aatrox' : role === 'JUG' ? 'Vi' : role === 'MID' ? 'Ahri' : role === 'ADC' ? 'Kaisa' : 'Nautilus',
    champName: role === 'TOP' ? '亚托克斯' : role === 'JUG' ? '蔚' : role === 'MID' ? '阿狸' : role === 'ADC' ? '卡莎' : '诺提勒斯',
    champArchetype: 'balanced',
  });
  const sim = createSimState({
    matchMeta: { tournament: 'LPL', round: '第 2 局', bo: 'BO3', blueTag: 'BLG', redTag: 'TES' },
    mechanics: mech, userSide: 'BLUE', userRole: 'SUP',
    bluePlayers: ROLES.map((r) => mkP('BLG', r, r === 'SUP' ? 96 : 87, r === 'SUP')),
    redPlayers: ROLES.map((r) => mkP('TES', r, 87, false)),
    championsById, seed: 20250510,
  });
  const step0 = stepSimNode(sim, sim.nodes[0].choices[1].id);
  assert.ok(step0.ok && sim.lastTacticDuel && sim.lastTacticDuel.summary.length > 5, 'Must expose live tacticDuel summary');
  while (!sim.finished) stepSimNode(sim, sim.nodes[sim.nodeIndex].choices[0].id);
  assert.ok(sim.mvp && sim.svp, 'Finalized sim must produce both MVP and SVP');
  const blueSup = sim.teams.BLUE.players.find((p) => p.role === 'SUP');
  assert.ok(blueSup.vision > 40 && blueSup.lolRating >= 6.5, `SUP must earn real vision & LOL rating, got vis=${blueSup.vision}, lol=${blueSup.lolRating}`);

  // 4. 玩家自定义人物增删 + 4 套自适应模板 + 关键词触发注入
  const ov = { startYear: 2025, playerChanges: {}, customPeople: {}, archiveEvents: [] };
  const pPromptFemale = buildCustomPersonAiPrompt({ id: '苏婉', gender: '女', category: '华语女歌手', summary: '高冷歌后' });
  assert.ok(pPromptFemale.includes('女性丰满结构化模板') && pPromptFemale.includes('身高与三围'));
  const pPromptCross = buildCustomPersonAiPrompt({ id: '陈医生', gender: '男', category: '队医', summary: '战队随队康复师' });
  assert.ok(pPromptCross.includes('跨行业自由通用档案模板'));

  const k = saveCustomPerson(ov, {
    id: '苏婉', name: '苏婉', gender: '女', category: '华语女歌手', types: ['女', '艺人'],
    triggerKeywords: ['演唱会', '录音棚'], summary: '高冷华语顶流女歌手，私下常来上海看主角比赛。',
  });
  assert.ok(ov.customPeople[k], 'Custom person must be saved');
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
  const injCustom = buildAiContextInjection({
    db, index: buildLiveDbIndex(db), overlay: ov,
    recentText: '休赛期去上海看了一场演唱会',
    blueTag: 'BLG', redTag: 'TES', seasonId: 'S15', currentYear: 2025,
  });
  assert.ok(injCustom.matchedPeople.includes('苏婉'), 'Custom person must trigger on custom keyword');
  assert.equal(deleteCustomPerson(ov, k), true, 'Custom person must be cleanly deletable');
  assert.equal(ov.customPeople[k], undefined);
});

test('V2.4 全面回归：79教练4维+6维BP + 42英雄时代机制 + 全时代商店合成 + 五路决策 + 1557/50m/50滴血 + 分段战报', () => {
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));

  // 1. 79 位教练（57 位原生教练 + 22 位后期转教练 T0 选手）全部具备 4 维评分，且 resolveTeamCoach 可精确匹配
  const coachesWithStats = Object.values(db.people).filter((p) => p.coachStats);
  assert.ok(coachesWithStats.length >= 79, `Expected >=79 coaches with coachStats, got ${coachesWithStats.length}`);
  assert.ok(coachesWithStats.every((c) => c.coachStats.draft >= 65 && c.coachStats.macro >= 65), 'All coaches must have valid coachStats');
  const kkoma = resolveTeamCoach(db, 'SKT', 'S6');
  assert.ok(kkoma && kkoma.coachStats?.draft >= 85, 'SKT S6 coach should resolve with high draft rating');

  // 2. 42+ 英雄时代限定机制校验（洛 S8 有 R闪W，S15 无 R闪W）
  assert.ok(Object.keys(CHAMPION_SIGNATURE_MECHANICS).length >= 40, 'Must cover >=40 champions');
  const rakanS8 = rollChampionMechanicsForPhase({
    bluePlayers: [{ ign: 'Baolan', champId: 'Rakan', champName: '洛', ovr: 95, isProtagonist: true }],
    redPlayers: [], seasonNum: 8, phaseType: 'teamfight', rng: () => 0.01,
  });
  assert.ok(rakanS8.some((m) => m.mechanicName.includes('R闪W')), 'S8 Rakan must trigger R闪W');
  const rakanS15 = rollChampionMechanicsForPhase({
    bluePlayers: [{ ign: 'ON', champId: 'Rakan', champName: '洛', ovr: 95, isProtagonist: true }],
    redPlayers: [], seasonNum: 15, phaseType: 'teamfight', rng: () => 0.01,
  });
  assert.ok(!rakanS15.some((m) => m.mechanicName.includes('R闪W')), 'S15 Rakan must NOT trigger legacy R闪W');

  // 3. 1:1 全时代商店：S3 有冥火/400先知，S15 无冥火，且合成件自动抵扣金币
  const s3Items = getSeasonShopItems(3);
  const s15Items = getSeasonShopItems(15);
  assert.ok(s3Items.some((it) => it.id === '3128') && s3Items.some((it) => it.id === '2047'), 'S3 shop must include DFG & Oracle');
  assert.ok(!s15Items.some((it) => it.id === '3128'), 'S15 shop must NOT include DFG');
  const buyComp = buyShopItem([], 3500, '1038'); // 暴风之剑 1300G
  assert.equal(buyComp.ok, true);
  const ieItem = SHOP_ITEMS_BY_ID['3031'];
  const ieCost = calcEffectiveItemCost(ieItem, buyComp.inventoryIds); // 抵扣暴风之剑 1300G
  assert.equal(ieCost.cost, ieItem.cost - 1300, 'IE synthesis must deduct owned BF Sword 1300G');
  const buyIE = buyShopItem(buyComp.inventoryIds, buyComp.gold, '3031');
  assert.equal(buyIE.ok, true);
  assert.equal(buyIE.inventoryIds.length, 1, 'Consumed BF Sword should merge into IE slot');
  const sellIE = sellShopItem(buyIE.inventoryIds, buyIE.gold, 0);
  assert.equal(sellIE.ok, true);
  assert.equal(sellIE.refund, Math.round(ieItem.cost * 0.7), 'Selling IE must refund 70%');

  // 4. 五位置专属决策 + 时代防穿越
  const s3TopNodes = buildMatchNodes(resolveSeasonMechanics('S3', '2013-08-15'), 'TOP');
  const s15JugNodes = buildMatchNodes(resolveSeasonMechanics('S15', '2025-05-10'), 'JUG');
  assert.notEqual(s3TopNodes[0].choices[0].label, s15JugNodes[0].choices[0].label, 'Different roles/eras must get distinct choices');
  assert.ok(!JSON.stringify(s3TopNodes).includes('巢虫') && !JSON.stringify(s3TopNodes).includes('镀层'), 'S3 must never mention Grubs or Plates');

  // 5. 分段战报（无字数限制 + 严格停笔门禁）+ 主角局内商店购买 + 1557 速通抉择
  const mech15 = resolveSeasonMechanics('S15', '2025-05-10');
  const mkP = (tag, role, ovr, isP) => ({
    role, ign: `${tag}_${role}`, fullName: `${tag} ${role}`, ovr, condition: 95, proficiency: 95, isProtagonist: isP,
    ability: { 进攻: ovr, 防守: ovr, 发育: ovr, 团战: ovr, 支援: ovr, 操作: ovr, 反应: ovr, 意识: ovr, 沟通: ovr, 适应: ovr },
    champId: role === 'MID' ? 'Ahri' : role === 'JUG' ? 'LeeSin' : role === 'ADC' ? 'Kalista' : role === 'SUP' ? 'Thresh' : 'Aatrox',
    champName: role === 'MID' ? '阿狸' : role === 'JUG' ? '李青' : role === 'ADC' ? '卡莉丝塔' : role === 'SUP' ? '锤石' : '亚托克斯',
    champArchetype: 'balanced',
  });
  const sim = createSimState({
    matchMeta: { tournament: 'LPL', round: '第 1 局', bo: 'BO3', blueTag: 'IG', redTag: 'SKT' },
    mechanics: mech15, userSide: 'BLUE', userRole: 'MID',
    bluePlayers: ROLES.map((r) => mkP('IG', r, 98, r === 'MID')),
    redPlayers: ROLES.map((r) => mkP('SKT', r, 74, false)),
    seed: 1557,
  });
  assert.equal(sim.nodes.length, 12, '4 macro stages x 3 decisions = 12 core nodes');
  const s0 = stepSimNode(sim, sim.nodes[0].choices[0].id);
  assert.equal(s0.ok, true);
  assert.equal(s0.stageCompleted, false, 'Wave 1/3 must not complete stage yet');
  assert.ok(s0.event.dualTrack && s0.event.dualTrack.code, 'Must compute dual-track objective vs fight result');
  assert.ok(s0.event.tacticDuel.userEffect && s0.event.tacticDuel.enemyEffect, 'Tactic duel must expose both sides effects');
  // 主角不买装备绝不白嫖自动出装
  const protagMid = sim.teams.BLUE.players.find((p) => p.isProtagonist);
  assert.equal(protagMid.items.length, 0, 'Protagonist must NOT get free auto-items before shopping');
  const buyWard = protagonistBuyItem(sim, '2055');
  assert.equal(buyWard.ok, true, 'Protagonist must be able to buy Control Ward in-game');
  assert.equal(protagMid.items.length, 1, 'Protagonist items must strictly mirror shop inventory');

  // 打完一阶段第 2 波后：真眼（2055）必须自动消耗掉！
  const s1 = stepSimNode(sim, sim.nodes[1].choices[0].id);
  assert.equal(s1.ok, true);
  assert.equal(sim.shop.inventoryIds.includes('2055'), false, 'Control Ward must be consumed after decision');

  // 打完一阶段第 3 波：触发 stageCompleted=true，并支持 3 波打包发送分段战报
  const s2 = stepSimNode(sim, sim.nodes[2].choices[0].id);
  assert.equal(s2.ok, true);
  assert.equal(s2.stageCompleted, true, 'Wave 3/3 must mark stageCompleted=true');
  const stageDir = compileStageDirective({ sim, fromEventIndex: 0, toEventIndex: 2, seasonInfo: seasons.S15, isScrim: false });
  assert.ok(stageDir.includes('[前端分阶段战报 · 第 1–1 阶段（共 3 波交锋'));
  assert.ok(stageDir.includes('强制停笔门禁'));
  assert.ok(!stageDir.includes('字以内') && !stageDir.includes('字左右'), 'Stage directive must NOT impose word-count limits');

  // 推进到第 3 阶段第 1 波（index 6）执行抓单（PICK_OFF）：大胜形成 3v1 且击杀数严格 <= 1（绝不出现 3v1 四杀！）
  stepSimNode(sim, sim.nodes[3].choices[0].id);
  stepSimNode(sim, sim.nodes[4].choices[0].id);
  stepSimNode(sim, sim.nodes[5].choices[0].id);
  const s6PickOff = stepSimNode(sim, 'PICK_OFF');
  assert.equal(s6PickOff.ok, true);
  assert.equal(s6PickOff.skirmish.fighters.filter((f) => f.side === 'BLUE').length, 3, 'Winning PICK_OFF must put 3 user fighters');
  assert.equal(s6PickOff.skirmish.fighters.filter((f) => f.side === 'RED').length, 1, 'Winning PICK_OFF must isolate 1 enemy fighter');
  assert.ok(s6PickOff.skirmish.areaLabel.includes('3v1'), 'Winning PICK_OFF skirmish label must show 3v1');
  assert.ok(s6PickOff.event.kills.length <= 1, `3v1 pick-off kills must be <=1, got ${s6PickOff.event.kills.length}`);
  assert.notEqual(s6PickOff.event.calloutType, 'QUADRA_KILL', '3v1 must NEVER emit QUADRA_KILL');

  // 触发 1557 速通抉择并执行一波平推
  sim.pendingSpecialChoice = { type: 'SPEEDRUN_1557', leadSide: 'BLUE' };
  const spRes = resolveSpecialChoice(sim, 'SPEEDRUN_PUSH');
  assert.equal(spRes.ok, true);
  assert.equal(sim.finished, true);
  assert.equal(sim.specialEnding, 'SPEEDRUN_1557');
  const finalDir = compileMatchDirective({ sim, bp: { picks: { BLUE: [], RED: [] }, bans: { BLUE: [], RED: [] } }, championsById, seasonInfo: seasons.S15 });
  assert.ok(finalDir.includes('1557'), 'Final directive must include 1557 speedrun tag');
});

test('T1 选手入库校验 + 退役转教练/主播解说跨时代自动身份切换', () => {
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
  const idx = buildLiveDbIndex(db);

  // 1. T1 核对纠错抽检（含带空格 key 与最新 2025-2026 履历）
  assert.ok(db.people['hans sama'].summary.includes('Steven Liv'));
  assert.ok(db.people['cody sun'].summary.includes('孙立宇'));
  assert.ok(db.people.anda.summary.includes('加拿大越裔'), 'Anda nationality must be fixed');
  assert.ok(db.people.parukia.summary.includes('最佳新秀'), 'Parukia 2025 award must be recorded');

  // 2. 跨时代转教练自动切换：UmTi 在 2024 为选手、2026 为 T1 教练组成员
  assert.equal(resolveCoachStatus(db.people.umti, 2024), null);
  const umti2026 = resolveCoachStatus(db.people.umti, 2026);
  assert.ok(umti2026 && umti2026.isCoach && umti2026.note.includes('T1'));

  // 3. 跨时代退役转主播/解说自动切换：Zz1tai 在 2016 为选手、2025 为顶流二路解说
  assert.equal(resolvePostCareerStatus(db.people.zz1tai, 2016), null);
  const zz2025 = resolvePostCareerStatus(db.people.zz1tai, 2025);
  assert.ok(zz2025 && zz2025.isRetired && zz2025.role.includes('二路解说'));

  // 4. AI 注入在 2025 自动标注退役主播身份，而在 2016 不泄露退役转型标签
  const inj2025 = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2025, playerChanges: {}, customPeople: {}, archiveEvents: [] },
    recentText: '赛后看 Zz1tai 直播复盘这把比赛',
    blueTag: 'BLG', redTag: 'TES', seasonId: 'S15', region: 'LPL',
    seasonObj: { id: 'S15', name: 'S15' }, dateStr: '2025-05-01', currentYear: 2025,
  });
  assert.ok(inj2025.text.includes('已退役转型为二路解说/顶流主播'));

  const inj2016 = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2016, playerChanges: {}, customPeople: {}, archiveEvents: [] },
    recentText: '明天打 IG 要重点盯防 Zz1tai 上路',
    blueTag: 'RNG', redTag: 'IG', seasonId: 'S6', region: 'LPL',
    seasonObj: { id: 'S6', name: 'S6' }, dateStr: '2016-06-01', currentYear: 2016,
  });
  assert.ok(!inj2016.text.includes('已退役转型为'));

  // 5. T2 285 人入库抽检（串台修复、真名补全、教练期保留、退役转型按年份切换）
  assert.ok(db.people.mitsuki.summary.includes('卢嘉伦') && db.people.mitsuki.summary.includes('辅助'));
  assert.ok(db.people.about.summary.includes('文炯皙') && db.people.about.summary.includes('射手'));
  assert.ok(db.people.nl.summary.includes('熊汶铵') && !db.people.nl.summary.includes('卡莎'));
  assert.ok(db.people.homme.summary.includes('[教练期档案]') && db.people.heart.summary.includes('[教练期档案]'));
  assert.equal(resolveCoachStatus(db.people.cain, 2013), null);
  assert.ok(resolveCoachStatus(db.people.cain, 2019)?.isCoach);
  assert.equal(resolvePostCareerStatus(db.people.kid, 2015), null);
  assert.ok(resolvePostCareerStatus(db.people.kid, 2025)?.role.includes('二路解说'));

  // 6. T3 124 人入库抽检（位置/国籍/姓名/战绩纠错、教练期保留与跨时代标签）
  assert.ok(db.people.unf0rgiven.summary.includes('瑞典'));
  assert.ok(db.people.voidle.name === 'Erih Sommermann' && db.people.voidle.summary.includes('八强'));
  assert.ok(db.people.baeme.summary.includes('I May') && !db.people.baeme.summary.includes('OMG'));
  assert.equal(db.people.firerain.role, 'MID');
  assert.equal(db.people.march.role, 'JUG');
  assert.ok(db.people.fury.summary.includes('[教练期档案]'));
  assert.equal(resolveCoachStatus(db.people.teacherma, 2020), null);
  assert.ok(resolveCoachStatus(db.people.teacherma, 2025)?.isCoach);
  assert.equal(resolvePostCareerStatus(db.people.sicca, 2013), null);
  assert.ok(resolvePostCareerStatus(db.people.sicca, 2025)?.role.includes('德云色'));

  // 7. 阵容串台修复 + 欧美/亚太主流战队精确主教练映射校验
  const s4TsmJug = resolvePlayerSeasonProfile({ db, index: idx, ign: 'Amazing', seasonId: 'S4', role: 'JUG' });
  assert.equal(s4TsmJug.foundInDb, true);
  assert.equal(s4TsmJug.id, 'Amazing', 'Amazing must resolve to German jungler Amazing, NOT OMG COLD');
  assert.equal(resolveTeamCoach(db, 'G2', 'S15').id, 'Dylan Falco');
  assert.equal(resolveTeamCoach(db, 'G2', 'S16').id, 'Perkz');
  assert.equal(resolveTeamCoach(db, 'FNC', 'S15').id, 'GrabbZ');
  assert.equal(resolveTeamCoach(db, 'TL', 'S15').id, 'Spawn');
  assert.equal(resolveTeamCoach(db, 'CFO', 'S16').id, 'Chawy');
  assert.equal(resolveTeamCoach(db, 'GAM', 'S15').id, 'Archie');

  // 8. S1-S16 全 2670 个阵容席位 100% 命中人物库（0 缺档大满贯校验！）+ 补档选手完整十维属性校验
  let totalSlots = 0;
  let missingSlots = [];
  for (const [sid, s] of Object.entries(seasons)) {
    for (const t of s.teams || []) {
      for (const roster of [t.roster, t.summerRoster].filter(Boolean)) {
        for (const r of ROLES) {
          const ign = String(roster[r] || '').trim();
          if (!ign) continue;
          totalSlots++;
          const res = resolvePlayerSeasonProfile({ db, index: idx, ign, seasonId: sid, role: r });
          if (!res?.foundInDb) missingSlots.push(`${sid} ${t.tag} ${r}:${ign}`);
        }
      }
    }
  }
  assert.equal(missingSlots.length, 0, `Expected 100% roster DB coverage across ${totalSlots} slots, missing: ${missingSlots.join(', ')}`);
  const kellinS16 = resolvePlayerSeasonProfile({ db, index: idx, ign: 'Kellin', seasonId: 'S16', role: 'SUP' });
  assert.ok(kellinS16.foundInDb && kellinS16.ovr >= 80 && kellinS16.signatures.length >= 3, 'Newly added Kellin must have real 10-dim seasonStats and signatures');
  assert.ok(resolveCoachStatus(db.people.ssong, 2022)?.isCoach && resolveCoachStatus(db.people.zefa, 2020)?.isCoach, 'SSONG & Zefa must have coachPeriods');
});

test('V2.5 局内引擎深度打磨回归：55+明星特性 + 主角词条 + 真实5v5木桶生态(Ruler血C难救主) + 语音Call + 心态 + BO5跨局延续', () => {
  // 1. 明星定制特性覆盖量 + 369 摇骰子 / Xiaohu 春虎夏捞 / Chovy 世界赛小心脏 / Faker 大魔王 / 通用 NPC 自动映射
  assert.ok(Object.keys(STAR_PLAYER_TRAITS).length >= 45, 'Must include 45+ curated star player traits');

  const springCtx = detectTournamentContext({ tournament: '2025 LPL 春季赛', round: '第 1 局', bo: 'BO3' }, { seasonNum: 15, date: '2025-03-15' });
  const summerCtx = detectTournamentContext({ tournament: '2025 LPL 夏季赛', round: '第 1 局', bo: 'BO3' }, { seasonNum: 15, date: '2025-07-20' });
  const worldsKoCtx = detectTournamentContext({ tournament: '2025 S15 全球总决赛', round: '八强淘汰赛 第 5 局', bo: 'BO5' }, { seasonNum: 15, date: '2025-10-25' });

  const xhSpring = { ign: 'Xiaohu', fullName: 'WBG Xiaohu', role: 'MID', roleCn: '中单', ovr: 86, side: 'BLUE', traitState: {} };
  xhSpring.traitProfile = resolvePlayerTraitProfile(xhSpring, springCtx, () => 0.5);
  const xhSpringEv = evaluatePlayerTraitForWave({ player: xhSpring, stageGroup: 1, tCtx: springCtx, rng: () => 0.1 });
  assert.ok(xhSpringEv.laneBonus > 3 && xhSpringEv.triggered?.badge.includes('春之虎帝'), 'Xiaohu in Spring must trigger 春之虎帝');

  const xhSummer = { ign: 'Xiaohu', fullName: 'WBG Xiaohu', role: 'MID', roleCn: '中单', ovr: 86, side: 'BLUE', traitState: {} };
  xhSummer.traitProfile = resolvePlayerTraitProfile(xhSummer, summerCtx, () => 0.5);
  const xhSummerEv = evaluatePlayerTraitForWave({ player: xhSummer, stageGroup: 1, tCtx: summerCtx, rng: () => 0.1 });
  assert.ok(xhSummerEv.laneBonus < 0 && xhSummerEv.triggered?.badge.includes('夏'), 'Xiaohu in Summer must reflect 夏之状态起伏');

  const chovyKo = { ign: 'Chovy', fullName: 'GEN Chovy', role: 'MID', roleCn: '中单', ovr: 95, side: 'BLUE', traitState: {} };
  chovyKo.traitProfile = resolvePlayerTraitProfile(chovyKo, worldsKoCtx, () => 0.5);
  const chovyKoEv = evaluatePlayerTraitForWave({ player: chovyKo, stageGroup: 2, tCtx: worldsKoCtx, rng: () => 0.1 });
  assert.ok(chovyKoEv.csMult > 1.1 && chovyKoEv.fightBonus < -2 && chovyKoEv.triggered?.badge.includes('小心脏'), 'Chovy in Worlds knockout must keep high CS but trigger 小心脏');

  const p369 = { ign: '369', fullName: 'TES 369', role: 'TOP', roleCn: '上单', ovr: 88, side: 'BLUE' };
  p369.traitProfile = resolvePlayerTraitProfile(p369, springCtx, () => 0.95);
  p369.traitState = p369.traitProfile.state;
  assert.equal(p369.traitState.diceFace, 9, '369 high roll must hit 999 dice face');
  const ev369 = evaluatePlayerTraitForWave({ player: p369, stageGroup: 1, tCtx: springCtx, rng: () => 0.1 });
  assert.ok(ev369.laneBonus >= 4 && ev369.triggered?.badge.includes('999'));

  // 普通无名 NPC 也能按 trait / 十维自动映射通用特性，且主角建档优势/弱点词条真实生效
  const genericNpc = { ign: 'UnknownTop', fullName: 'UP UnknownTop', role: 'TOP', roleCn: '上单', ovr: 79, trait: '顶级抗压肉盾', ability: { 进攻: 75, 防守: 86 } };
  const genProf = resolvePlayerTraitProfile(genericNpc, springCtx, () => 0.5);
  assert.equal(genProf.source, 'generic');
  assert.equal(genProf.name, '蓝领抗压');

  const protagWithTraits = {
    ign: 'Starlight', fullName: 'BLG Starlight', role: 'MID', roleCn: '中单', ovr: 88, side: 'BLUE',
    isProtagonist: true, advantages: ['补刀稳定性', '大心脏'], weaknesses: ['防Gank差'],
  };
  protagWithTraits.traitProfile = resolvePlayerTraitProfile(protagWithTraits, worldsKoCtx, () => 0.5);
  const ptEv = evaluatePlayerTraitForWave({ player: protagWithTraits, stageGroup: 2, enemyChoiceId: 'JUNGLE_OBJECTIVE', tCtx: worldsKoCtx, rng: () => 0.1 });
  assert.ok(ptEv.csMult > 1.05 && ptEv.fightBonus > 1.5 && ptEv.laneBonus < 0, 'Protagonist advantages & weaknesses must both take effect in-match');

  // 2. 真实 5v5 木桶短板生态：Ruler(95 OVR) 血 C 搭配四个 79 OVR 队友 vs 89 OVR 五人 BLG → 极难赢下比赛，但高频斩获高分败方 SVP！
  const mech = resolveSeasonMechanics('S15', '2025-08-15');
  const mkP = (tag, role, ovr, isProtag = false, ignOverride = null, extra = {}) => ({
    role, ign: ignOverride || `${tag}_${role}`, fullName: `${tag} ${ignOverride || role}`,
    ovr, condition: 92, proficiency: 90, isProtagonist: isProtag,
    ability: { 进攻: ovr, 防守: ovr, 发育: ovr, 团战: ovr, 支援: ovr, 操作: ovr, 反应: ovr, 意识: ovr, 沟通: ovr, 适应: ovr },
    champId: role === 'TOP' ? 'Aatrox' : role === 'JUG' ? 'Vi' : role === 'MID' ? 'Ahri' : role === 'ADC' ? 'Kaisa' : 'Nautilus',
    champName: role === 'TOP' ? '亚托克斯' : role === 'JUG' ? '蔚' : role === 'MID' ? '阿狸' : role === 'ADC' ? '卡莎' : '诺提勒斯',
    champArchetype: 'balanced',
    ...extra,
  });

  let rulerTeamWins = 0;
  let rulerSvpHits = 0;
  let totalRuns = 20;
  let lastSim = null;
  for (let i = 0; i < totalRuns; i++) {
    const sim = createSimState({
      matchMeta: { tournament: '2025 S15 全球总决赛', round: '八强赛 第 5 局', bo: 'BO5', blueTag: 'GEN', redTag: 'BLG' },
      mechanics: mech, userSide: 'BLUE', userRole: 'ADC', realismMode: 'REALISTIC',
      bluePlayers: ROLES.map((r) => mkP('GEN', r, r === 'ADC' ? 95 : 79, r === 'ADC', r === 'ADC' ? 'Ruler' : null, { birth: r === 'TOP' ? '1997-01-01' : '2003-01-01' })),
      redPlayers: ROLES.map((r) => mkP('BLG', r, 89, false, r === 'TOP' ? 'Bin' : r === 'MID' ? 'Knight' : null)),
      seriesContext: { gameNum: 5, bo: 'BO5', prevGameSummary: { mvpIgn: 'Bin', loserTag: 'GEN', goldDiffAbs: 9500 } },
      seed: 55000 + i * 131,
    });
    assert.ok(sim.activeVoiceCall && sim.activeVoiceCall.callerIgn, 'Must generate teammate voice call before decision');
    assert.ok(sim.seriesEffects.length >= 1, 'BO5 Game 5 carryover & stamina/clutch must populate seriesEffects');
    while (!sim.finished) {
      protagonistAutoBuy(sim);
      const cid = sim.activeVoiceCall ? sim.activeVoiceCall.choiceId : sim.nodes[sim.nodeIndex].choices[0].id;
      stepSimNode(sim, cid);
    }
    if (sim.winner === 'BLUE') rulerTeamWins++;
    else if (sim.svp && sim.svp.ign === 'Ruler' && sim.svp.rating >= 7.2) rulerSvpHits++;
    lastSim = sim;
  }
  assert.ok(rulerTeamWins <= 3, `Single 95-OVR carry with 4x79 teammates must rarely beat 5x89 BLG in REALISTIC mode, got ${rulerTeamWins}/${totalRuns}`);
  assert.ok(rulerSvpHits >= 12, `Fed carry on losing team must frequently earn high-rating SVP, got ${rulerSvpHits}/${totalRuns}`);

  // 3. 大心脏抗红温校验 + 模式切换接口 + 战报包含五路对位/特性/跨局状态
  const fakerPl = { ign: 'Faker', morale: 0, traitProfile: { tiltImmune: true } };
  updatePlayerMoraleAfterWave({ player: fakerPl, wonFight: false, wonLane: false, killsThisWave: 0, deathsThisWave: 2 });
  assert.ok(fakerPl.morale >= 0, 'Tilt-immune 大心脏 player must resist tilting into red morale');

  assert.equal(setSimRealismMode(lastSim, 'LEGEND'), 'LEGEND');
  assert.equal(setSimRealismMode(lastSim, 'REALISTIC'), 'REALISTIC');

  const fullDir = compileMatchDirective({ sim: lastSim, bp: null, championsById });
  assert.ok(fullDir.includes('五路对位经济与局势'), 'Match directive must include 5-lane matchup summary');
  assert.ok(fullDir.includes('BO 跨局状态延续'), 'Match directive must include BO series carryover summary');
  const stageDir = compileStageDirective({ sim: lastSim, fromEventIndex: 0, toEventIndex: 2 });
  assert.ok(stageDir.includes('当前五路对位'), 'Stage directive must include live 5-lane matchup strip');

  // 4. 商店修复回归：全部 7 双先机任务三阶鞋（含吸血鞋升级版「不朽之路」3168）均受先机锁定，且已移除推荐页
  const featBootsIds = ['3168', '3170', '3171', '3172', '3173', '3174', '3175'];
  for (const bid of featBootsIds) {
    const it = SHOP_ITEMS_BY_ID[bid];
    assert.ok(it && it.requiresFeatsQuest === true && it.fromS >= 15 && it.tier === 'BOOTS', `Tier-3 boot ${bid} must be feats-locked BOOTS from S15+`);
    const blocked = buyShopItem([], 5000, bid, { featsUnlocked: false });
    assert.equal(blocked.ok, false, `Tier-3 boot ${bid} must be blocked before Feats quest unlock`);
    const allowed = buyShopItem([], 5000, bid, { featsUnlocked: true });
    assert.equal(allowed.ok, true, `Tier-3 boot ${bid} must be buyable after Feats quest unlock`);
  }
  assert.equal(SHOP_CATEGORIES.some((c) => c.id === 'RECOMMENDED'), false, 'Shop must not include RECOMMENDED tab');
  assert.equal(SHOP_CATEGORIES[0].id, 'ALL', 'First shop category must be ALL');
});

test('V2.5.1 玩家反馈专项回归：S1-S16全时代商店隔离+永霜神话体系、经济差绝不飙破2万、职业Mic Check队友Call', () => {
  // 1. S11-S13 神话商店必须包含永霜/神圣分离者/暗行者之爪/暮刃/渴血/狂风，且严禁 S14-S16 装备与乱码/非峡谷装穿越！
  const s12Shop = getSeasonShopItems(12);
  const s12Ids = new Set(s12Shop.map((x) => String(x.id)));
  for (const mustHave of ['6656', '6632', '6693', '6691', '6630', '6671', '4636', '4644', '3001', '3193']) {
    assert.ok(s12Ids.has(mustHave), `S12 shop must include historical mythic/item ${mustHave}`);
  }
  assert.equal(SHOP_ITEMS_BY_ID['6656'].name, '永霜（神话）');
  assert.equal(getEffectiveItemTier(SHOP_ITEMS_BY_ID['6656'], 12), 'MYTHIC');
  assert.equal(getEffectiveItemTier(SHOP_ITEMS_BY_ID['3078'], 12), 'MYTHIC', 'Trinity Force must be MYTHIC in S12');
  assert.equal(getEffectiveItemTier(SHOP_ITEMS_BY_ID['3078'], 15), 'LEGENDARY', 'Trinity Force must revert to LEGENDARY in S15');

  const s12Mythics = s12Shop.filter((x) => isItemMythicInSeason(x, 12));
  assert.ok(s12Mythics.length >= 22, `S12 should have 22+ Mythic items, got ${s12Mythics.length}`);

  for (const forbiddenS14Plus of ['6610', '3118', '2503', '4646', '3302', '2523', '2520', '3865', '2141', '1086']) {
    assert.equal(s12Ids.has(forbiddenS14Plus), false, `S12 shop must NOT leak S14-S16/non-SR item ${forbiddenS14Plus}`);
  }
  const s7Ids = new Set(getSeasonShopItems(7).map((x) => String(x.id)));
  assert.equal(s7Ids.has('6656'), false, 'S7 must not have S11 Everfrost');
  assert.ok(s7Ids.has('31740') && s7Ids.has('2049') && s7Ids.has('1401'), 'S7 must include classic Chalice, Sightstone & Cinderhulk');

  // S12 神话装备严格限购 1 件
  const b1 = buyShopItem([], 8000, '6656', { seasonNum: 12 });
  assert.equal(b1.ok, true);
  const b2 = buyShopItem(b1.inventoryIds, b1.gold, '6632', { seasonNum: 12 });
  assert.equal(b2.ok, false, 'S12 must block buying a second Mythic item');

  // 2. 经济曲线与语音 Call 20 局回归：同级强队均势经济差合理，0 局飙破 20,000G，且无野狗 Call！
  const mech12 = resolveSeasonMechanics('S12', '2022-07-15');
  const diffs = [];
  let peakOver20k = 0;
  let badCalls = 0;
  for (let i = 0; i < 20; i++) {
    const bp = createBpState({ banCountPerTeam: 5, fearless: false, userSide: 'BLUE' });
    while (!bp.finished) applyBpAction(bp, pickAiBpMove(bp, champions), championsById);
    const mk = (slots, isB) => slots.map((s, idx) => ({
      role: s.role,
      ign: isB ? ['Bin', 'Wei', 'Knight', 'Elk', 'ON'][idx] : ['369', 'Kanavi', 'Chovy', 'Ruler', 'Keria'][idx],
      isProtagonist: isB && s.role === 'MID',
      champId: s.champId,
      champName: championsById[s.champId]?.name || s.champId,
      champArchetype: championsById[s.champId]?.archetype || 'balanced',
      ability: buildRosterStats('顶级豪门', s.role),
      proficiency: 90,
      condition: 90,
    }));
    const sim = createSimState({
      matchMeta: { tournament: 'LPL 夏季赛', round: '第 1 局', bo: 'BO3', blueTag: 'BLG', redTag: 'JDG' },
      mechanics: mech12,
      bluePlayers: mk(bp.picks.BLUE, true),
      redPlayers: mk(bp.picks.RED, false),
      userSide: 'BLUE',
      userRole: 'MID',
      seed: 9100 + i * 53,
    });
    let prevCallLine = '';
    let maxD = 0;
    while (!sim.finished) {
      protagonistAutoBuy(sim);
      const vc = sim.activeVoiceCall;
      if (vc) {
        const curDiff = sim.teams.BLUE.gold - sim.teams.RED.gold;
        if (vc.callerRole === 'ADC' && vc.choiceId === 'PICK_OFF') badCalls++;
        if (vc.callerRole !== 'JUG' && vc.line.includes('惩戒我盯着')) badCalls++;
        if (vc.line.includes('执行【')) badCalls++;
        if (vc.line === prevCallLine) badCalls++;
        if (curDiff <= -3000 && /视野.*做好|借兵线优势|把对面打穿/.test(vc.line)) badCalls++;
        prevCallLine = vc.line;
      }
      const node = sim.nodes[sim.nodeIndex];
      const cid = vc && i % 2 === 0 ? vc.choiceId : node.choices[i % node.choices.length].id;
      stepSimNode(sim, cid);
      const d = Math.abs(sim.teams.BLUE.gold - sim.teams.RED.gold);
      if (d > maxD) maxD = d;
    }
    diffs.push(Math.abs(sim.teams.BLUE.gold - sim.teams.RED.gold));
    if (maxD >= 20000) peakOver20k++;
  }
  const avgDiff = Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length);
  assert.equal(peakOver20k, 0, `Equal-tier matches must NOT hit 20k+ gold diff, got ${peakOver20k}/20`);
  assert.ok(avgDiff <= 9500, `Average equal-tier final gold diff should stay realistic (<=9500G), got ${avgDiff}G`);
  assert.equal(badCalls, 0, `Voice calls must have zero role/deficit/robotic/duplicate errors, got ${badCalls}`);
});

test('英雄俗称/别名熟练度匹配回归：沙皇/狐狸/缩写/括号/文本格式与全库 3118 条 NPC 绝活 100% 命中', () => {
  const aliasIndex = buildChampionAliasIndex(champions);

  // 1. 玩家实测原例：沙皇 100 / 阿兹尔 100 / 狐狸 100 全部精准读出 100，不再掉回 72
  const poolAlias = parseHeroProficiencyMap({ 沙皇: 100, 狐狸: 100 });
  assert.equal(resolveProtagonistProficiency(championsById.Azir, poolAlias, aliasIndex), 100);
  assert.equal(resolveProtagonistProficiency(championsById.Ahri, poolAlias, aliasIndex), 100);
  assert.equal(resolveProtagonistProficiency(championsById.Yasuo, poolAlias, aliasIndex), 72, 'Unpracticed champ with non-empty pool keeps 72 fallback');
  assert.equal(resolveProtagonistProficiency(championsById.Yasuo, {}, aliasIndex), 80, 'Empty pool keeps 80 fallback');

  const poolOfficial = parseHeroProficiencyMap({ 阿兹尔: 100 });
  assert.equal(resolveProtagonistProficiency(championsById.Azir, poolOfficial, aliasIndex), 100);

  // 2. 大小写英文 ID、缩写、空格、异体字、带括号标注、冲突取最高值
  const poolRich = parseHeroProficiencyMap({
    '沙皇（绝活）': '100（绝活）',
    '阿兹尔': 92,
    '发条(招牌)': 96,
    '中单(妖姬)': 94,
    'azir': 91,
    'EZ': 98,
    'vn': 95,
    'lee sin': 97,
    'Wukong': 91,
    '滑板鞋': { 熟练度: 93 },
    '维鲁斯': '招牌',
  });
  assert.equal(resolveProtagonistProficiency('Azir', poolRich, aliasIndex), 100, 'Duplicate alias/official keys must take max score');
  assert.equal(resolveProtagonistProficiency('Orianna', poolRich, aliasIndex), 96);
  assert.equal(resolveProtagonistProficiency('Leblanc', poolRich, aliasIndex), 94);
  assert.equal(resolveProtagonistProficiency('Ezreal', poolRich, aliasIndex), 98);
  assert.equal(resolveProtagonistProficiency('Vayne', poolRich, aliasIndex), 95);
  assert.equal(resolveProtagonistProficiency('LeeSin', poolRich, aliasIndex), 97);
  assert.equal(resolveProtagonistProficiency('MonkeyKing', poolRich, aliasIndex), 91);
  assert.equal(resolveProtagonistProficiency('Kalista', poolRich, aliasIndex), 93);
  assert.equal(resolveProtagonistProficiency('Varus', poolRich, aliasIndex), 92);

  // 3. 字符串与数组格式的英雄池深度
  const poolFromStr = parseHeroProficiencyMap('沙皇 100、狐狸 100，发条: 95；EZ(98)');
  assert.equal(resolveProtagonistProficiency('Azir', poolFromStr, aliasIndex), 100);
  assert.equal(resolveProtagonistProficiency('Ahri', poolFromStr, aliasIndex), 100);
  assert.equal(resolveProtagonistProficiency('Orianna', poolFromStr, aliasIndex), 95);
  assert.equal(resolveProtagonistProficiency('Ezreal', poolFromStr, aliasIndex), 98);

  const poolFromArr = parseHeroProficiencyMap(['沙皇 100', ['狐狸', 97], { name: '盲僧', prof: 94 }]);
  assert.equal(resolveProtagonistProficiency('Azir', poolFromArr, aliasIndex), 100);
  assert.equal(resolveProtagonistProficiency('Ahri', poolFromArr, aliasIndex), 97);
  assert.equal(resolveProtagonistProficiency('LeeSin', poolFromArr, aliasIndex), 94);

  // 4. BP 绝活判定与 AI 教练 BP 识别俗称
  assert.equal(isChampionInSignatureList(championsById.Azir, ['沙皇', '狐狸（绝活）'], aliasIndex), true);
  assert.equal(isChampionInSignatureList(championsById.Ahri, ['沙皇', '狐狸（绝活）'], aliasIndex), true);
  assert.equal(isChampionInSignatureList(championsById.Yasuo, ['沙皇', '狐狸（绝活）'], aliasIndex), false);

  // 5. 全 172 英雄别名零冲突 + esports_db.json 全部 NPC 绝活（含 1675 条元组）100% 命中
  const esportsDb = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
  const liveIdx = buildLiveDbIndex(esportsDb);
  const pyosikProf = resolvePlayerSeasonProfile({ db: esportsDb, index: liveIdx, ign: 'Pyosik', seasonId: 'S12', role: 'JUG', tier: '季后赛强队' });
  assert.ok(pyosikProf.signatures.length > 0 && typeof pyosikProf.signatures[0].name === 'string', 'Tuple NPC signatures must normalize into objects');
  assert.equal(resolveNpcProficiency('Kindred', pyosikProf.signatures, aliasIndex, 84), 98, 'Pyosik Kindred tuple signature must resolve to 98');

  let totalNpcSigs = 0;
  let unresolvedNpcSigs = [];
  for (const [pkey, person] of Object.entries(esportsDb.people || {})) {
    for (const rawSg of (person.signatures || [])) {
      totalNpcSigs++;
      const normSg = normalizeSignatureEntry(rawSg, aliasIndex);
      const cid = normSg ? resolveChampionId(normSg.id, aliasIndex) || resolveChampionId(normSg.name, aliasIndex) : null;
      if (!cid) unresolvedNpcSigs.push(`${pkey}:${JSON.stringify(rawSg)}`);
    }
  }
  assert.ok(totalNpcSigs >= 3000, `Expected 3000+ NPC signatures, got ${totalNpcSigs}`);
  assert.deepEqual(unresolvedNpcSigs, [], 'All NPC signatures in esports_db.json must resolve to canonical champions');
});

test('V2.5.2 玩家综合反馈回归：教练防撞车 + 按赛段分版本 OP + 172 英雄曲线 + 避战换资源不打 5v5 + 0 助攻单杀', () => {
  const esportsDb = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
  const seasonMeta = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/season_meta.json'), 'utf8'));

  // 1. 教练防撞车：2024-2025 BLG vs AL 不再双面王柏勤；同场蓝红互排硬锁保证任何两队都不重名
  const blg25 = resolveTeamCoach(esportsDb, 'BLG', 'S15');
  const al25 = resolveTeamCoach(esportsDb, 'AL', 'S15', '', [blg25.id, blg25.name]);
  assert.equal(blg25.id, 'BigWei', 'S15 BLG head coach must be BigWei');
  assert.equal(al25.id, 'Tabe', 'S15 AL head coach must be Tabe');
  assert.notEqual(blg25.id, al25.id, 'BLG vs AL must NEVER share the same coach');

  const blg26 = resolveTeamCoach(esportsDb, 'BLG', 'S16');
  const ig26 = resolveTeamCoach(esportsDb, 'IG', 'S16', '', [blg26.id, blg26.name]);
  assert.notEqual(blg26.id, ig26.id, 'S16 BLG vs IG must not duplicate Daeny');

  // 哪怕强行内战（同队打同队），excludeCoachIds 硬锁也绝不返回同一人
  const sameA = resolveTeamCoach(esportsDb, 'BLG', 'S15');
  const sameB = resolveTeamCoach(esportsDb, 'BLG', 'S15', '', [sameA.id, sameA.name]);
  assert.notEqual(sameA.id, sameB.id, 'Mutual exclusion lock must prevent duplicate coach even in mirror match');

  // 2. OP 英雄按赛段/日期细分（含玩家实测 S13 春/MSI 杰斯 OP，世界赛杰斯被砍且发条/霞/兰博登顶，且无未上线新英雄穿越）
  const s13Spring = resolveSeasonOpChamps(seasonMeta, 'S13', { date: '2023-03-10', tournament: 'LPL 春季赛', champions });
  const s13Msi = resolveSeasonOpChamps(seasonMeta, 'S13', { date: '2023-05-15', tournament: 'MSI 季中冠军赛', champions });
  const s13Worlds = resolveSeasonOpChamps(seasonMeta, 'S13', { date: '2023-10-20', tournament: 'S13 全球总决赛', champions });
  assert.equal(s13Spring.split, 'SPRING');
  assert.equal(s13Msi.split, 'MSI');
  assert.equal(s13Worlds.split, 'WORLDS');
  assert.ok(s13Spring.opChampIds.includes('Jayce'), 'S13 Spring OP must include Jayce');
  assert.ok(s13Msi.opChampIds.includes('Jayce'), 'S13 MSI OP must include Jayce');
  assert.equal(s13Worlds.opChampIds.includes('Jayce'), false, 'S13 Worlds OP must NOT include nerfed Jayce');
  assert.ok(s13Worlds.opChampIds.includes('Orianna') && s13Worlds.opChampIds.includes('Rumble'), 'S13 Worlds OP must include Orianna & Rumble');
  assert.equal(s13Spring.opChampIds.includes('Briar'), false, 'S13 Spring must not leak Sep-release Briar');
  assert.equal(s13Msi.opChampIds.includes('Naafiri'), false, 'S13 MSI must not leak Jul-release Naafiri');

  // S15 春季赛不得提前出现下半年上线的 Yunara
  const s15Spring = resolveSeasonOpChamps(seasonMeta, 'S15', { date: '2025-02-20', tournament: 'LPL 第一赛段', champions });
  assert.equal(s15Spring.opChampIds.includes('Yunara'), false, 'S15 Spring must not leak late-2025 Yunara');

  // 3. 全 172 位英雄补齐 [前期, 中期, 后期] 曲线：前期阵容速龙暴打三核后期阵，拖到 30 分钟后反转
  for (const c of champions) {
    assert.ok(Array.isArray(c.powerCurve) && c.powerCurve.length === 3, `${c.id} must have 3-stage powerCurve`);
  }
  const earlyComp = [
    { role: 'TOP', champId: 'Renekton', champArchetype: 'bruiser', gold: 3000 },
    { role: 'JUG', champId: 'LeeSin', champArchetype: 'engage', gold: 3000 },
    { role: 'MID', champId: 'Jayce', champArchetype: 'poke', gold: 3000 },
    { role: 'ADC', champId: 'Lucian', champArchetype: 'balanced', gold: 3000 },
    { role: 'SUP', champId: 'Nautilus', champArchetype: 'engage', gold: 2200 },
  ];
  const lateComp = [
    { role: 'TOP', champId: 'Kayle', champArchetype: 'hypercarry', gold: 3000 },
    { role: 'JUG', champId: 'Karthus', champArchetype: 'balanced', gold: 3000 },
    { role: 'MID', champId: 'Kassadin', champArchetype: 'assassin', gold: 3000 },
    { role: 'ADC', champId: 'Jinx', champArchetype: 'hypercarry', gold: 3000 },
    { role: 'SUP', champId: 'Sona', champArchetype: 'balanced', gold: 2200 },
  ];
  const earlyAt0 = evaluateTeamPowerCurve(earlyComp, 0);
  const lateAt0 = evaluateTeamPowerCurve(lateComp, 0);
  const earlyAt3 = evaluateTeamPowerCurve(earlyComp, 3);
  const lateAt3 = evaluateTeamPowerCurve(lateComp, 3);
  assert.ok(earlyAt0.phaseBonus - lateAt0.phaseBonus >= 10, `Early comp must crush scaling comp at stage 0, got ${earlyAt0.phaseBonus} vs ${lateAt0.phaseBonus}`);
  assert.ok(lateAt3.phaseBonus - earlyAt3.phaseBonus >= 10, `Scaling comp must overtake early comp at stage 3, got ${lateAt3.phaseBonus} vs ${earlyAt3.phaseBonus}`);

  // 4. 避战止损 vs 控资源：走 0 换 0 资源换发育，大前期严禁打成 5v5 一换五！
  const mech13 = resolveSeasonMechanics('S13', '2023-05-15');
  const buildCompPlayers = (comp, tag, isUserSide) =>
    comp.map((c, idx) => ({
      role: c.role,
      ign: `${tag}_${c.role}`,
      fullName: `${tag} ${c.role}`,
      isProtagonist: isUserSide && c.role === 'MID',
      champId: c.champId,
      champName: championsById[c.champId]?.name || c.champId,
      champArchetype: c.champArchetype,
      champPowerCurve: championsById[c.champId]?.powerCurve,
      ability: buildRosterStats('顶级豪门', c.role),
      ovr: 88,
      proficiency: 92,
      condition: 90,
    }));

  // 连续 15 局验证：我方三核后期阵大前期选 SAFE_FARM，敌方前期阵控资源 -> 100% 不爆发 5v5，且大前期全程 0 次 5v5 团灭！
  let avoidTradeCount = 0;
  let early5v5Violations = 0;
  for (let s = 0; s < 15; s++) {
    const sim = createSimState({
      matchMeta: { tournament: 'MSI 季中冠军赛', round: '第 1 局', bo: 'BO5', blueTag: 'BLG', redTag: 'JDG' },
      mechanics: mech13,
      bluePlayers: buildCompPlayers(lateComp, 'BLG', true),
      redPlayers: buildCompPlayers(earlyComp, 'JDG', false),
      userSide: 'BLUE',
      userRole: 'MID',
      opChampIds: s13Msi.opChampIds,
      seed: 3300 + s * 37,
    });
    for (let w = 0; w < 3; w++) {
      const res = stepSimNode(sim, 'SAFE_FARM');
      assert.equal(res.ok, true);
      assert.ok(res.event.processNote && res.event.processNote.length >= 10, 'Every wave must explain processNote causality');
      if (res.event.battleScaleLabel.includes('5v5')) early5v5Violations++;
      if (res.event.isMacroExchange) {
        avoidTradeCount++;
        assert.equal(res.event.kills.length, 0, 'Avoid-trade / peaceful farm wave must have 0 kills');
      }
      assert.ok(res.event.kills.length <= 3, `Early wave with SAFE_FARM must never produce 1-for-5 wipe, got ${res.event.kills.length} kills`);
    }
  }
  assert.equal(early5v5Violations, 0, 'Early stageGroup=0 must NEVER trigger 5v5 teamfight');
  assert.ok(avoidTradeCount >= 15, `Expected scaling SAFE_FARM vs early objective to trigger clean resource-for-farm trades, got ${avoidTradeCount}`);

  // 5. 真正的 0 助攻 1v1 对位单杀校验
  const simSolo = createSimState({
    matchMeta: { tournament: 'MSI 季中冠军赛', round: '第 1 局', bo: 'BO5', blueTag: 'BLG', redTag: 'JDG' },
    mechanics: mech13,
    bluePlayers: buildCompPlayers(earlyComp, 'BLG', true),
    redPlayers: buildCompPlayers(lateComp, 'JDG', false),
    userSide: 'BLUE',
    userRole: 'MID',
    opChampIds: s13Msi.opChampIds,
    seed: 12345,
  });
  const soloRes = stepSimNode(simSolo, 'AGGRESSIVE_LANE');
  assert.equal(soloRes.ok, true);
  if (soloRes.skirmish.fighters.length === 2) {
    const totalAssists = [...simSolo.teams.BLUE.players, ...simSolo.teams.RED.players].reduce((sum, p) => sum + p.a, 0);
    assert.equal(totalAssists, 0, '1v1 Solo Kill must have strictly 0 assists');
    assert.ok(soloRes.event.soloKills.length >= 1, '1v1 duel must record soloKills entry');
    assert.ok(soloRes.event.kills[0].includes('单杀'), `1v1 kill line must explicitly mark 单杀, got ${soloRes.event.kills[0]}`);
  }

  // 6. 换边时手动改名选手必须随战队换边，绝不顶掉对手同位置角色（常规对阵 + 同队内战双场景）
  const overrides = {};
  const g1BlueKey = resolveRosterOverrideKey('BLUE', 'BLG', 'BLG', 'TES');
  overrides[g1BlueKey] = { TOP: 'TheShy' };
  // 第 2 局换边：蓝方变为 TES，红方变为 BLG
  const g2BlueKey = resolveRosterOverrideKey('BLUE', 'TES', 'TES', 'BLG');
  const g2RedKey = resolveRosterOverrideKey('RED', 'BLG', 'TES', 'BLG');
  assert.equal(overrides[g2BlueKey]?.TOP, undefined, 'Swapped-in TES must NOT inherit BLG manual TOP override');
  assert.equal(overrides[g2RedKey]?.TOP, 'TheShy', 'BLG manual TOP override must follow BLG to RED side');

  // 同队内战（BLG vs BLG）换边互换 SIDE:BLUE <-> SIDE:RED
  const mirrorOv = {};
  mirrorOv[resolveRosterOverrideKey('BLUE', 'BLG', 'BLG', 'BLG')] = { TOP: 'TheShy' };
  swapSideRosterOverrides(mirrorOv);
  assert.equal(mirrorOv[resolveRosterOverrideKey('BLUE', 'BLG', 'BLG', 'BLG')]?.TOP, undefined);
  assert.equal(mirrorOv[resolveRosterOverrideKey('RED', 'BLG', 'BLG', 'BLG')]?.TOP, 'TheShy');
});

test('S1-S16 全赛区赛制与 BO 自动推导回归（含 S15 第一赛段 BO5、S16 第一赛段 BO3、BO2、先锋赛、S14 夏全局BP、国际赛各轮）', () => {
  // 1. 玩家实测原例：2025-01-12 S15 LPL 第一赛段（哪怕 MVU 还是默认 BO=3！）必须自动识别为 BO5 + 全局BP！
  const s15Split1DefaultMvu = resolveMatchFormat({ seasonId: 'S15', date: '2025-01-12', region: 'LPL', mvuBo: 3 });
  assert.equal(s15Split1DefaultMvu.bo, 'BO5', '2025-01-12 S15 LPL Split 1 must be BO5 even when MVU has prefault 3');
  assert.equal(s15Split1DefaultMvu.fearless, true);
  assert.ok(s15Split1DefaultMvu.tournament.includes('第一赛段'));

  const s15Split1Named = resolveMatchFormat({ seasonId: 'S15', date: '2025-01-12', region: 'LPL', eventName: '2025 LPL 第一赛段', roundName: '组内赛', mvuBo: 5 });
  assert.equal(s15Split1Named.bo, 'BO5');
  assert.equal(s15Split1Named.tournament, '2025 LPL 第一赛段 · 组内赛');

  // 2. S15 LPL 第二赛段（小组赛 BO1 / 登峰组 BO3 / 淘汰赛 BO5）
  assert.equal(resolveMatchFormat({ seasonId: 'S15', date: '2025-03-25', region: 'LPL', eventName: '第二赛段', roundName: '小组赛' }).bo, 'BO1');
  assert.equal(resolveMatchFormat({ seasonId: 'S15', date: '2025-04-20', region: 'LPL', eventName: '第二赛段', roundName: '登峰组组内赛' }).bo, 'BO3');
  assert.equal(resolveMatchFormat({ seasonId: 'S15', date: '2025-06-05', region: 'LPL', eventName: '第二赛段', roundName: '淘汰赛' }).bo, 'BO5');

  // 3. S16 LPL 第一赛段（组内赛 BO3 / 骑士之路 & 淘汰赛 BO5）
  assert.equal(resolveMatchFormat({ seasonId: 'S16', date: '2026-01-14', region: 'LPL', eventName: '第一赛段', roundName: '组内赛' }).bo, 'BO3');
  assert.equal(resolveMatchFormat({ seasonId: 'S16', date: '2026-02-09', region: 'LPL', eventName: '第一赛段', roundName: '骑士之路' }).bo, 'BO5');
  assert.equal(resolveMatchFormat({ seasonId: 'S16', date: '2026-02-20', region: 'LPL', eventName: '第一赛段', roundName: '淘汰赛' }).bo, 'BO5');

  // 4. 全球先锋赛：2025 循环赛 BO3 / 淘汰赛 BO5；2026 扩军 8 队全程 BO5
  assert.equal(resolveMatchFormat({ seasonId: 'S15', date: '2025-03-11', eventName: '全球先锋赛', roundName: '循环赛' }).bo, 'BO3');
  assert.equal(resolveMatchFormat({ seasonId: 'S15', date: '2025-03-15', eventName: '全球先锋赛', roundName: '半决赛' }).bo, 'BO5');
  assert.equal(resolveMatchFormat({ seasonId: 'S16', date: '2026-03-12', eventName: '全球先锋赛', roundName: '小组赛' }).bo, 'BO5');

  // 5. S3-S5 LPL 常规赛 & S4 OGN 小组赛：经典 BO2
  assert.equal(resolveMatchFormat({ seasonId: 'S5', date: '2015-03-15', region: 'LPL' }).bo, 'BO2');
  assert.equal(resolveMatchFormat({ seasonId: 'S4', date: '2014-04-10', region: 'LCK' }).bo, 'BO2');
  assert.equal(resolveMatchFormat({ seasonId: 'S5', date: '2015-04-20', region: 'LPL', roundName: '季后赛' }).bo, 'BO5');

  // 6. S14 夏季赛定组赛首次全局 BP
  const s14Sum = resolveMatchFormat({ seasonId: 'S14', date: '2024-06-15', region: 'LPL', eventName: '2024 LPL 夏季赛', roundName: '定组赛' });
  assert.equal(s14Sum.bo, 'BO3');
  assert.equal(s14Sum.fearless, true, '2024 LPL Summer placement stage must enable Fearless Draft');

  // 7. 国际赛各轮（世界赛瑞士轮 / 八强 / MSI / EWC）与 MVU 显式非默认 BO 覆盖
  assert.equal(resolveMatchFormat({ seasonId: 'S13', date: '2023-10-19', eventName: 'S13 全球总决赛', roundName: '瑞士轮首轮' }).bo, 'BO1');
  assert.equal(resolveMatchFormat({ seasonId: 'S13', date: '2023-10-28', eventName: 'S13 全球总决赛', roundName: '瑞士轮 2-2 生死战' }).bo, 'BO3');
  assert.equal(resolveMatchFormat({ seasonId: 'S13', date: '2023-11-04', eventName: 'S13 全球总决赛', roundName: '八强' }).bo, 'BO5');
  assert.equal(resolveMatchFormat({ seasonId: 'S3', date: '2013-09-24', eventName: 'S3 全球总决赛', roundName: '八强' }).bo, 'BO3');
  assert.equal(resolveMatchFormat({ seasonId: 'S13', date: '2023-05-15', eventName: 'MSI 季中冠军赛', roundName: '胜败分组赛' }).bo, 'BO5');
  assert.equal(resolveMatchFormat({ seasonId: 'S15', date: '2025-07-18', eventName: 'EWC 石油杯', roundName: '半决赛' }).bo, 'BO3');
  assert.equal(resolveMatchFormat({ seasonId: 'S15', date: '2025-07-20', eventName: 'EWC 石油杯', roundName: '决赛' }).bo, 'BO5');
  assert.equal(resolveMatchFormat({ seasonId: 'S13', date: '2023-03-10', region: 'LPL', mvuBo: 5 }).bo, 'BO5', 'Explicit MVU BO=5 must override default BO3');
});

test('V2.5.3 深度体检回归：T0/T1/T2/T3梯度 + 坦克控伤与防加里奥单杀奎桑提 + 大小龙/大龙1波/远古龙1波Buff + 视野差异化 + 真实人头助攻', () => {
  const seasonMeta = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/season_meta.json'), 'utf8'));

  // 1. T0/T1/T2/T3 四级梯度校验
  const s13W = resolveSeasonOpChamps(seasonMeta, 'S13', { date: '2023-10-20', tournament: 'S13 全球总决赛', champions });
  assert.equal(getChampionMetaTier('Orianna', s13W.opChampIds, s13W.t1ChampIds, s13W.t3ChampIds), 'T0');
  assert.equal(getChampionMetaTier('Ahri', s13W.opChampIds, s13W.t1ChampIds, s13W.t3ChampIds), 'T1');
  assert.equal(getChampionMetaTier('Jayce', s13W.opChampIds, s13W.t1ChampIds, s13W.t3ChampIds), 'T2', 'Post-MSI nerfed Jayce must drop to T2 at S13 Worlds');
  assert.equal(getChampionMetaTier('Teemo', s13W.opChampIds, s13W.t1ChampIds, s13W.t3ChampIds), 'T3');

  const mkOne = (cid, role) => ({ role, champId: cid, champArchetype: championsById[cid].archetype, gold: 5000, proficiency: 85 });
  const t0Score = evaluateTeamTacticalBonus({ team: { players: [mkOne('Orianna', 'MID')] }, stageGroup: 1, choiceId: 'CONTEST_DRAGON', opChampIds: s13W.opChampIds, t1ChampIds: s13W.t1ChampIds, t3ChampIds: s13W.t3ChampIds });
  const t1Score = evaluateTeamTacticalBonus({ team: { players: [mkOne('Ahri', 'MID')] }, stageGroup: 1, choiceId: 'CONTEST_DRAGON', opChampIds: s13W.opChampIds, t1ChampIds: s13W.t1ChampIds, t3ChampIds: s13W.t3ChampIds });
  const t3Score = evaluateTeamTacticalBonus({ team: { players: [mkOne('Teemo', 'TOP')] }, stageGroup: 1, choiceId: 'CONTEST_DRAGON', opChampIds: s13W.opChampIds, t1ChampIds: s13W.t1ChampIds, t3ChampIds: s13W.t3ChampIds });
  assert.ok(t0Score.tags.some((t) => t.includes('T0')) && t1Score.tags.some((t) => t.includes('T1')) && t3Score.tags.some((t) => t.includes('T3')));

  // 2. 防加里奥单杀奎桑提：双坦克 1v1 对线强压只换血逼回城吃镀层，0 击杀！
  assert.ok(getChampionCombatRoleProfile('Galio', 'MID').soloKillThreat <= 0.30);
  assert.ok(getChampionCombatRoleProfile('KSante', 'MID').soloKillThreat <= 0.30);
  const mech15 = resolveSeasonMechanics('S15', '2025-05-15');
  const mkTankMatchTeam = (tag, midId, isU) =>
    ['Ornn', 'Sejuani', midId, 'Jinx', 'Nautilus'].map((cid, idx) => ({
      role: ROLES[idx],
      ign: `${tag}_${ROLES[idx]}`,
      fullName: `${tag} ${ROLES[idx]}`,
      isProtagonist: isU && idx === 2,
      champId: cid,
      champName: championsById[cid].name,
      champArchetype: championsById[cid].archetype,
      champPowerCurve: championsById[cid].powerCurve,
      ability: buildRosterStats('顶级豪门', ROLES[idx]),
      ovr: 92,
      proficiency: 92,
      condition: 90,
    }));
  const simTankDuel = createSimState({
    matchMeta: { tournament: 'MSI', round: '第1局', bo: 'BO5', blueTag: 'BLG', redTag: 'GEN' },
    mechanics: mech15,
    bluePlayers: mkTankMatchTeam('BLG', 'Galio', true),
    redPlayers: mkTankMatchTeam('GEN', 'KSante', false),
    userSide: 'BLUE',
    userRole: 'MID',
    seed: 12345,
  });
  const tankW1 = stepSimNode(simTankDuel, 'AGGRESSIVE_LANE');
  assert.equal(tankW1.ok, true);
  if (tankW1.skirmish.fighters.length === 2) {
    assert.equal(tankW1.event.kills.length, 0, 'Galio vs KSante 1v1 must NOT produce a fake solo kill');
    assert.ok(tankW1.event.processNote.includes('坦克') || tankW1.event.processNote.includes('逼退'));
  }

  // 3. 纳什男爵与远古巨龙 Buff 严格只持续 1 波，且四龙龙魂真实生效
  const simObj = createSimState({
    matchMeta: { tournament: 'MSI', round: '第1局', bo: 'BO5', blueTag: 'BLG', redTag: 'GEN' },
    mechanics: mech15,
    bluePlayers: mkTankMatchTeam('BLG', 'Ahri', true),
    redPlayers: mkTankMatchTeam('GEN', 'Orianna', false),
    userSide: 'BLUE',
    userRole: 'MID',
    seed: 8888,
  });
  // 手动推进到 BARON_2 (nodeIndex=7)，验证大龙拿下后 baronBuffWaves=1，打完 BARON_3 后立即清零为 0！
  simObj.teams.BLUE.dragons = 4; // 验证四龙龙魂生效
  simObj.teams.BLUE.baronBuffWaves = 1;
  const rBaronActive = stepSimNode(simObj, 'AGGRESSIVE_LANE');
  assert.ok(rBaronActive.event.processNote.includes('龙魂激活'), '4 Dragons must trigger Dragon Soul buff in combat');
  assert.ok(rBaronActive.event.processNote.includes('大龙Buff推进'), 'Active Baron Buff must appear in processNote');
  assert.equal(simObj.teams.BLUE.baronBuffWaves, 0, 'Baron Buff must strictly last ONLY 1 wave and expire right after!');
  const rBaronExpired = stepSimNode(simObj, 'CONTEST_DRAGON');
  assert.equal(rBaronExpired.event.processNote.includes('大龙Buff推进'), false, 'Baron Buff must NOT leak into a 2nd wave!');

  // 远古巨龙 Buff 同样严格只持续 1 波
  simObj.teams.BLUE.elderBuffWaves = 1;
  const rElderActive = stepSimNode(simObj, 'DIVE_SIDELANE');
  assert.ok(rElderActive.event.processNote.includes('远古巨龙斩杀Buff'), 'Elder Buff must trigger in active wave');
  assert.equal(simObj.teams.BLUE.elderBuffWaves, 0, 'Elder Buff must strictly expire after 1 wave!');

  // 4. 坦克控伤、视野五路差异化、真实总助攻与打弱队不再几乎全 0 死
  let ornnDmg = 0, jinxDmg = 0, totalAssists = 0, nonZeroLoserGames = 0;
  for (let i = 0; i < 8; i++) {
    const sim = createSimState({
      matchMeta: { tournament: 'LPL', round: '第1局', bo: 'BO3', blueTag: 'BLG', redTag: 'UP' },
      mechanics: mech15,
      bluePlayers: mkTankMatchTeam('BLG', 'Galio', true),
      redPlayers: mkTankMatchTeam('UP', 'Orianna', false).map((p) => ({ ...p, ovr: 74, ability: buildRosterStats('垫底', p.role) })),
      userSide: 'BLUE',
      userRole: 'MID',
      seed: 9500 + i * 29,
    });
    while (!sim.finished) {
      const nd = sim.nodes[sim.nodeIndex];
      stepSimNode(sim, nd.choices[0].id);
    }
    ornnDmg += sim.teams.BLUE.players[0].damage;
    jinxDmg += sim.teams.BLUE.players[3].damage;
    totalAssists += [...sim.teams.BLUE.players, ...sim.teams.RED.players].reduce((s, p) => s + p.a, 0);
    if (sim.teams.RED.kills > 0) nonZeroLoserGames++;
    // 蓝方上/中/下视野分绝不再三路一模一样！
    const [topV, jugV, midV, adcV, supV] = sim.teams.BLUE.players.map((p) => p.vision);
    assert.ok(supV > jugV && jugV > adcV, `Vision must follow SUP > JUG > ADC, got ${supV}/${jugV}/${adcV}`);
    assert.ok(!(topV === midV && midV === adcV), `Laner vision must be differentiated, got ${topV}/${midV}/${adcV}`);
  }
  assert.ok(jinxDmg > ornnDmg * 1.9, `ADC Jinx damage (${jinxDmg}) must strongly exceed tank Ornn (${ornnDmg})`);
  assert.ok(nonZeroLoserGames >= 5, `Strong vs weak should not produce 90% 0-death games, got ${nonZeroLoserGames}/8 with loser kills`);
});

test('V2.5.4–V2.5.5 全联盟100位真管理层入库 + 8位女性专属模板 + 四道防时空穿越闸门 + 108家俱乐部管理层时间线', () => {
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
  const idx = buildLiveDbIndex(db);

  // 1. 总量与女性管理层专属模板校验（当前精简去重后实有 1290 人，含 100 位真管理层 + 8 位真女性管理层）
  assert.equal(db.peopleCount, Object.keys(db.people).length, 'peopleCount header must equal actual people length');
  assert.equal(db.peopleCount, 1290, 'Expected 1290 total people in esports_db.json');
  const mgmtEntries = Object.entries(db.people).filter(([, p]) => (p.types || []).includes('管理层'));
  assert.equal(mgmtEntries.length, 100, 'Must have exact 100 genuine management profiles (89 new + 11 upgrades)');

  const newFemaleMgmtKeys = ['菲菲', '潘婕', '李宥英', 'tricia_sugita', 'nicole_eg', '小毕姐'];
  const femaleMgmtKeys = [...newFemaleMgmtKeys, '沈灵敏', 'leena_xu'];
  for (const fk of femaleMgmtKeys) {
    const fp = db.people[fk];
    assert.ok(fp, `Female management profile ${fk} must exist`);
    assert.ok(fp.types.includes('女') && fp.types.includes('管理层'), `${fk} must carry both 女 and 管理层 tags`);
    assert.ok(fp.measurements && fp.summary.includes('外貌与穿搭特征') && fp.summary.includes('性格调色盘'), `${fk} must use full female template`);
    if (newFemaleMgmtKeys.includes(fk)) {
      assert.ok(fp.summary.includes('情感互动调色盘'), `New female management profile ${fk} must include 情感互动调色盘`);
    }
  }

  // 2. 双身份合并无重复建卡校验
  assert.ok(db.people.wxz.types.includes('管理层') && db.people.wxz.types.includes('选手'));
  assert.ok(db.people['阿布'].types.includes('管理层') && db.people['阿布'].types.includes('教练'));
  assert.ok(db.people.reginald.types.includes('管理层') && db.people.reginald.types.includes('选手'));
  assert.ok(db.people.pdd.types.includes('管理层') && db.people.pdd.types.includes('选手'));

  // 3. 闸门一 & 二：按年份判定在任 / 前任 / 未入行，绝不穿越
  assert.equal(isFutureManagementPerson(db.people['爱笑'], 2013), true, 'Aixiao must be blocked in 2013');
  assert.equal(isFutureManagementPerson(db.people.joe_marsh, 2015), true, 'Joe Marsh must be blocked in 2015');
  assert.equal(resolveManagementStatus(db.people['爱笑'], 2021).primary.club, 'JDG');
  assert.equal(resolveManagementStatus(db.people['爱笑'], 2022).primary.club, 'JDG');
  const ax2023 = resolveManagementStatus(db.people['爱笑'], 2023);
  assert.ok(ax2023.tenures.some((t) => t.club === 'OMG') && ax2023.tenures.some((t) => t.club === 'AL'), '2023 Aixiao must cover both brief OMG stay and AL transition');
  assert.equal(resolveManagementStatus(db.people['爱笑'], 2024).primary.club, 'AL');
  assert.equal(resolveManagementStatus(db.people['爱笑'], 2025).primary.club, 'AL');
  assert.equal(resolveManagementStatus(db.people['苏小落'], 2018).inOffice, true);
  assert.equal(resolveManagementStatus(db.people['苏小落'], 2024).status, 'former');
  assert.equal(resolveManagementStatus(db.people['万磊'], 2019).primary.club, 'WE');
  assert.equal(resolveManagementStatus(db.people['万磊'], 2023).primary.club, 'JDG');
  assert.equal(resolveManagementStatus(db.people['万磊'], 2025).primary.club, 'LNG');

  // 4. 闸门三：分歧点时间裁剪（人物任职履历/黑料/梗 + 俱乐部历任管理层）
  const inj2013 = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2013 },
    recentText: '听说明年爱笑和Joe Marsh会来谈转会合同',
    blueTag: 'IG', redTag: 'WE', seasonId: 'S3', currentYear: 2013,
  });
  assert.equal(inj2013.matchedPeople.includes('爱笑'), false, 'Future manager Aixiao must NOT inject in 2013');
  assert.equal(inj2013.matchedPeople.includes('Joe Marsh'), false, 'Future CEO Joe Marsh must NOT inject in 2013');
  assert.ok(!inj2013.text.includes('锅盔'), '2013 IG club summary must NOT leak 2018-2024 manager Guokui');

  const inj2021Jdg = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2021 },
    recentText: '休赛期和爱笑经理聊 JDG 的转会预算和续约',
    blueTag: 'JDG', redTag: 'TES', seasonId: 'S11', currentYear: 2021,
  });
  assert.ok(inj2021Jdg.matchedPeople.includes('爱笑'));
  assert.ok(inj2021Jdg.text.includes('现任JDG'), 'In 2021 Aixiao must appear as JDG manager');
  assert.equal(inj2021Jdg.text.includes('爱笑瘟 AL'), false, '2025-2026 AL meme must be pruned in 2021');
  assert.equal(inj2021Jdg.text.includes('600万平民四强'), false, '2023 OMG meme must be pruned in 2021');

  const inj2022Guokui = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2022 },
    recentText: '今天和锅盔在 IG 办公室谈下赛季合同',
    blueTag: 'IG', redTag: 'EDG', seasonId: 'S12', currentYear: 2022,
  });
  assert.ok(inj2022Guokui.matchedPeople.includes('锅盔'));
  assert.equal(inj2022Guokui.text.includes('禁业一年'), false, '2024.11 tampering ban must NOT spoil 2022 save');

  const inj2018Grf = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2018 },
    recentText: '曹圭南代表叫我们去会议室谈续约',
    blueTag: 'GRF', redTag: 'T1', seasonId: 'S8', currentYear: 2018,
  });
  assert.ok(inj2018Grf.matchedPeople.includes('曹圭南'));
  assert.equal(inj2018Grf.text.includes('全球永久禁赛'), false, '2019.11 permanent ban must NOT spoil 2018 save');

  // 5. 闸门四：仅在管理层/转会场景按俱乐部+年份自动静默注入在任管理层（平时打比赛 0 额外注入）
  const injMatchOnly = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2025 },
    recentText: '第二波小龙团战即将打响，下路兵线推过去了',
    blueTag: 'AL', redTag: 'JDG', seasonId: 'S15', currentYear: 2025,
  });
  assert.equal(injMatchOnly.matchedManagement.length, 0, 'Normal match narration must inject 0 management tokens');

  const inj2025AlTransfer = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2025 },
    recentText: '转会期开始，去 AL 办公室和俱乐部管理层谈续约合同',
    blueTag: 'AL', redTag: 'LNG', seasonId: 'S15', currentYear: 2025,
  });
  assert.ok(inj2025AlTransfer.matchedManagement.includes('爱笑'), '2025 AL transfer scene must auto-inject Aixiao');
  assert.ok(!inj2025AlTransfer.matchedManagement.includes('左雾'), '2025 LNG must NOT auto-inject retired ZuoWu');

  const lng2025Auto = pickActiveClubManagement(db, ['LNG'], 2025, '转会期和LNG经理谈合同', []);
  assert.ok(lng2025Auto.some((x) => x.key === '万磊'), '2025 LNG transfer must auto-pick WanLei');
  assert.ok(!lng2025Auto.some((x) => x.key === '左雾'), '2025 LNG must NOT auto-pick retired ZuoWu');

  const dk2020Auto = pickActiveClubManagement(db, ['DK'], 2020, '转会期和DK老板谈续约', []);
  assert.ok(dk2020Auto.some((x) => x.key === '李宥英'), '2020 DK transfer must auto-pick Light CEO Lee Yu-young');

  // 6. 俱乐部纠错核验（JDG 拆分蓝柏清与万磊、ROYAL 归正天赐、AL 补齐菲菲/乐可登/爱笑）
  assert.ok(db.clubs.JDG.summary.includes('蓝莲花（蓝柏清）') && db.clubs.JDG.summary.includes('万磊'));
  assert.ok(db.clubs.ROYAL.summary.includes('天赐（黄天赐）') && !db.clubs.ROYAL.summary.includes('邬鑫鲁'));
  assert.ok(db.clubs.AL.summary.includes('AG菲菲（姜亚斐）') && db.clubs.AL.summary.includes('爱笑（邵晓航）'));
});

test('V2.5.5 全库彻查修复：爱笑履历+爱炮梗 / 井田烧肉坏女人 / 墨家机关道+年份防剧透 / 5处伴侣纠错 / 全库25位克隆模板彻底清零', () => {
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
  const idx = buildLiveDbIndex(db);

  // 1. 全库 1299 人彻底清零克隆女性模板
  for (const [id, p] of Object.entries(db.people)) {
    const s = p.summary || '';
    assert.equal(s.includes('维持圈内良好口碑与自在生活'), false, `${id} still contains clone boilerplate`);
    assert.equal(s.includes('也就你还会注意到我今天换了发型'), false, `${id} still contains clone dialogue`);
    assert.equal(s.includes('别胡说八道啦，这儿随时有人经过呢'), false, `${id} still contains clone flirt line`);
  }

  // 2. 爱笑（爱炮）准确时间线与大梗
  const ax = db.people['爱笑'];
  assert.ok(ax.aliases.includes('爱炮'), 'Aixiao must have alias 爱炮');
  assert.ok(ax.summary.includes('约 5 个月') && ax.summary.includes('2023.05-2026') && ax.summary.includes('4600 万') && ax.summary.includes('爱炮'));
  assert.ok(db.clubs.AL.summary.includes('2023-2026') && db.clubs.OMG.summary.includes('2022.12-2023.05'));
  assert.ok(db.clubs.JDG.summary.includes('2020-2022 英雄联盟分部经理 爱笑'));

  // 3. 小兽（删错名苏祺）、万磊（补WE+雇佣兵）、郭皓/苏小落/左雾补梗
  assert.equal(db.people['小兽'].name.includes('苏祺'), false, 'Xiaoshou must NOT have unverified name 苏祺');
  assert.equal(db.people['小兽'].summary.includes('苏祺'), false);
  assert.equal(db.clubs.WE.summary.includes('苏祺'), false);
  assert.ok(db.people['万磊'].aliases.includes('雇佣兵总监') && db.people['万磊'].summary.includes('上中雇佣兵'));
  assert.ok(db.people['郭皓'].summary.includes('2020 年获评 LPL 年度最佳经理') && db.people['郭皓'].aliases.includes('虚空经理'));
  assert.ok(db.people['苏小落'].summary.includes('复旦大学法学院') && db.people['苏小落'].summary.includes('苏小落永远滴神'));
  assert.ok(db.people['左雾'].aliases.includes('江左雾郎'));

  // 4. 井田烧肉：坏女人重塑 + 早年存档不剧透 2021 离婚
  const sr = db.people['井田烧肉'];
  assert.ok(sr.summary.includes('坏女人') && sr.summary.includes('扣留护照'));
  const inj2017Imp = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2017 },
    recentText: '赛后在休息室遇见 imp 和井田烧肉',
    blueTag: 'LGD', redTag: 'WE', seasonId: 'S7', currentYear: 2017,
  });
  assert.ok(inj2017Imp.matchedPeople.includes('井田烧肉'));
  assert.equal(inj2017Imp.text.includes('扣留护照'), false, '2021 divorce scandal must NOT spoil 2017 save');

  // 5. 墨子与“墨家机关道”：纠正 Letme 妻子错误 + 关联 Letme/Tian/Lwx + 2018 存档不剧透 2023 大瓜
  const mz = db.people['墨子'];
  assert.equal(mz.aliases.includes('Letme妻子'), false, 'Mozi must NOT be labeled Letme妻子');
  assert.ok(mz.aliases.includes('墨家机关道') && mz.summary.includes('墨家机关道'));
  assert.ok(db.people.tian.summary.includes('墨家机关道') && db.people.lwx.summary.includes('墨家机关道') && db.people.letme.summary.includes('墨家机关道'));
  assert.ok(findPartnerKeysForPerson(db, 'letme', 2018).includes('墨子'));
  assert.equal(findPartnerKeysForPerson(db, 'letme', 2024).includes('墨子'), false, 'Letme 2024 must NOT auto-pull ex Mozi');
  assert.equal(findPartnerKeysForPerson(db, 'tian', 2019).includes('墨子'), false, 'Tian 2019 must NOT spoil 2022-2023 Mozi');
  assert.ok(findPartnerKeysForPerson(db, 'tian', 2023).includes('墨子'), 'Tian 2023 must link Mozi');
  assert.ok(findPartnerKeysForPerson(db, 'lwx', 2023).includes('墨子'), 'Lwx 2023 must link Mozi');
  const inj2018Letme = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2018 },
    recentText: '今天 RNG 训练完陪 Letme 和墨子吃饭',
    blueTag: 'RNG', redTag: 'IG', seasonId: 'S8', currentYear: 2018,
  });
  assert.equal(inj2018Letme.text.includes('墨家机关道'), false, '2023 墨家机关道 must NOT spoil 2018 RNG save');

  // 6. 5 处重大伴侣错配纠错核验（紫琪->姿态、蜜蜂仔->韦神、天气姐->Kid、潘慧->笑笑前妻非管理层、邓子怡->Meiko传闻）
  assert.ok(findPartnerKeysForPerson(db, 'zz1tai').includes('紫琪'));
  assert.equal(findPartnerKeysForPerson(db, 'mlxg').includes('紫琪'), false);
  assert.ok(findPartnerKeysForPerson(db, 'godv').includes('蜜蜂仔'));
  assert.equal(findPartnerKeysForPerson(db, 'zz1tai').includes('蜜蜂仔'), false);
  assert.ok(db.people.zz1tai.summary.includes('伴侣紫琪长年相伴'));
  assert.ok(findPartnerKeysForPerson(db, 'kid').includes('天气姐'));
  assert.equal(findPartnerKeysForPerson(db, 'langx').includes('天气姐'), false);
  assert.ok(findPartnerKeysForPerson(db, 'xiaoxiao').includes('潘慧'));
  assert.equal(db.people['潘慧'].types.includes('管理层'), false, 'Pan Hui (Xiaoxiao ex-wife) must NOT be tagged as 管理层');
  assert.ok(db.people['潘慧'].summary.includes('300 万'));
  assert.equal(db.people['邓子怡'].aliases.includes('Rookie前绯闻'), false);
});

test('V2.5.6 玩家深度复现专项回归：根治避战印钞2000G / 大龙反亏800G / 吞小龙 / ON三重雪崩与0阵亡骂送穿帮 / 全库63特性校准', () => {
  // 1. 校准全部 63 位明星特性：禁止任何特性自带每波强制 moraleHint < 0 锁死红温，且单人 deathWeightMult <= 1.40
  const rngZero = () => 0.99;
  const rngLow = () => 0.01;
  for (const [k, def] of Object.entries(STAR_PLAYER_TRAITS)) {
    for (const rFn of [rngLow, rngZero]) {
      for (const gd of [-4000, -2000, 0, 2000]) {
        const res = def.evaluate({
          player: { ign: k.toUpperCase(), ovr: 85, d: 3, morale: -2, traitState: { diceFace: 3, rerolledMid: true } },
          stageGroup: 2,
          choiceId: 'FORCE_BARON',
          enemyChoiceId: 'DIVE_SIDELANE',
          teamGoldDiff: gd,
          laneOppOvr: 90,
          tCtx: { isWorldsKnockout: true, isInternational: true, isSummer: true, isSpring: false, isBo5Late: true },
          rng: rFn,
        }) || {};
        assert.ok((res.moraleHint || 0) >= 0, `Star trait ${k} must NOT force negative moraleHint every wave`);
        assert.ok((res.deathWeightMult || 1) <= 1.40, `Star trait ${k} deathWeightMult (${res.deathWeightMult}) must stay <= 1.40`);
      }
    }
  }

  // 2. ON（狂辅）特性精准校验：-2000G 绝不提前红温变菜，仅 stageGroup>=1 且 <= -3000G 进入温和搏命态（不扣对线、轻扣团战、无负面心态）
  const onMidBehind = STAR_PLAYER_TRAITS.on.evaluate({
    player: { ign: 'ON', ovr: 85, morale: 0 },
    stageGroup: 0,
    teamGoldDiff: -2000,
  });
  assert.equal(onMidBehind.shortBadge, '😈寻机', 'ON at -2000G in early game must stay normal 😈寻机, NOT tilt');
  const onEarlyHugeBehind = STAR_PLAYER_TRAITS.on.evaluate({
    player: { ign: 'ON', ovr: 85, morale: 0 },
    stageGroup: 0,
    teamGoldDiff: -3500,
  });
  assert.equal(onEarlyHugeBehind.shortBadge, '😈寻机', 'ON in stageGroup 0 (first 11m) must NOT enter tilted mode');
  const onDeepBehind = STAR_PLAYER_TRAITS.on.evaluate({
    player: { ign: 'ON', ovr: 85, morale: 0 },
    stageGroup: 1,
    teamGoldDiff: -3200,
  });
  assert.ok(onDeepBehind.laneBonus >= 0 && onDeepBehind.fightBonus >= -1.0, 'ON behind must NOT gut lane/fight stats');
  assert.ok((onDeepBehind.deathWeightMult || 1) <= 1.30 && !(onDeepBehind.moraleHint < 0));

  // 3. 100% 还原玩家实测场景：双方全 85 OVR、我方前期阵（ON辅助） vs 敌方后期阵（运营教练），控资源 + 拿小龙 + 稳健发育 + 龙塔置换 + 大龙
  const mkPlayer = (role, ign, champId, champName, isProtag = false) => ({
    role,
    ign,
    fullName: ign,
    champId,
    champName,
    ovr: 85,
    condition: 95,
    proficiency: 85,
    isProtagonist: isProtag,
    ability: { 进攻: 85, 防守: 85, 操作: 85, 意识: 85, 发育: 85, 支援: 85, 团战: 85, 沟通: 85, 反应: 85, 适应: 85 },
  });

  let peacefulZeroKillChecked = 0;
  let baronVsDefendChecked = 0;
  let dragonVsCrossChecked = 0;

  const mech15 = resolveSeasonMechanics('S15', '2025-07-01');
  for (let s = 0; s < 24; s++) {
    const sim = createSimState({
      matchMeta: { tournament: '2025 LPL 夏季赛', round: '常规赛', bo: 'BO3', blueTag: 'BLG', redTag: 'JDG', seasonId: 'S15', region: 'LPL' },
      mechanics: mech15,
      userSide: 'BLUE',
      userRole: 'MID',
      realismMode: 'REALISTIC',
      seed: 25600 + s * 73,
      coaches: {
        RED: { ign: 'Homme', coachStats: { macro: 92, adapt: 90, style: '韩式运营稳健' } },
      },
      bluePlayers: [
        mkPlayer('TOP', 'Bin', 'Renekton', '荒漠屠夫'),
        mkPlayer('JUG', 'Wei', 'LeeSin', '盲僧'),
        mkPlayer('MID', 'Player', 'Leblanc', '诡术妖姬', true),
        mkPlayer('ADC', 'Elk', 'Lucian', '圣枪游侠'),
        mkPlayer('SUP', 'ON', 'Nautilus', '深海泰坦'),
      ],
      redPlayers: [
        mkPlayer('TOP', 'Ale', 'Ornn', '山隐之焰'),
        mkPlayer('JUG', 'Xun', 'Sejuani', '北地之怒'),
        mkPlayer('MID', 'Scout', 'Azir', '沙漠皇帝'),
        mkPlayer('ADC', 'Peyz', 'Jinx', '暴走萝莉'),
        mkPlayer('SUP', 'Missing', 'Lulu', '仙灵女巫'),
      ],
    });

    // Wave 0 (4m 控资源) & Wave 1 (8m 拿小龙)
    const r0 = stepSimNode(sim, 'JUNGLE_OBJECTIVE');
    const r1 = stepSimNode(sim, 'CONTEST_DRAGON');
    // 如果是 0:0 零击杀，控资源+拿首龙后我方绝不可能像旧版一样莫名落后 2000G！
    if (sim.teams.BLUE.kills === 0 && sim.teams.RED.kills === 0) {
      const diff8m = sim.teams.BLUE.gold - sim.teams.RED.gold;
      assert.ok(diff8m > -900, `Seed ${s}: 0-0 after taking river + early objective must NOT be down 2000G, got ${diff8m}G`);
    }

    // Wave 2 (11m 稳健发育)
    const r2 = stepSimNode(sim, 'SAFE_FARM');
    for (const r of [r0, r1, r2]) {
      const ev = r.event;
      if (ev.kills.length === 0) {
        peacefulZeroKillChecked += 1;
        // 零阵亡和平波绝不能出现“送先手 / 暴毙 / 被秒 / 白给 / 肉身开团 / 极限反杀”穿帮战报！
        assert.equal(/送先手|脱节|暴毙|被秒|白给|遭军训|高危开团|肉身开团|极限反杀/.test(ev.summary), false, `Zero-kill wave must NOT print combat/int trait text: ${ev.summary}`);
        for (const pt of ev.playerTraits || []) {
          assert.equal(Boolean(pt.isMacroSafe), true, `Zero-kill wave only allows macro-safe traits, got ${pt.badge}`);
        }
      }
    }

    // 推进到 MID_1 (nodeIndex 3, 14m) 校验 CONTEST_DRAGON vs CROSS_MAP_TRADE 不吞小龙
    const dragBefore14 = sim.teams.BLUE.dragons;
    const r3 = stepSimNode(sim, 'CONTEST_DRAGON');
    if (r3.event.isMacroExchange && r3.event.enemyChoice.includes('换')) {
      dragonVsCrossChecked += 1;
      assert.equal(sim.teams.BLUE.dragons, dragBefore14 + 1, 'CONTEST_DRAGON vs CROSS_MAP_TRADE must grant +1 dragon, NOT swallow it!');
    }

    // 继续推进到 BARON_2 (nodeIndex 7, 26m) 校验 FORCE_BARON vs DEFEND_SCALE 拿大龙绝不被守线方倒挂反赚 +800G
    stepSimNode(sim, 'CONTEST_HERALD');
    stepSimNode(sim, 'POKE_SIEGE');
    stepSimNode(sim, 'CONTEST_DRAGON');
    const preBaronDiff = sim.teams.BLUE.gold - sim.teams.RED.gold;
    const preBarons = sim.teams.BLUE.barons;
    const r7 = stepSimNode(sim, 'FORCE_BARON');
    if (r7.event.isMacroExchange && sim.teams.BLUE.barons > preBarons) {
      baronVsDefendChecked += 1;
      const postBaronDiff = sim.teams.BLUE.gold - sim.teams.RED.gold;
      const baronSwing = postBaronDiff - preBaronDiff;
      assert.ok(baronSwing >= 400, `Taking Baron vs DEFEND_SCALE must gain net gold (>= +400G), NOT lose -800G! got ${baronSwing}G`);
    }
  }

  assert.ok(peacefulZeroKillChecked >= 6, `Expected >=6 zero-kill waves audited, got ${peacefulZeroKillChecked}`);
  assert.ok(dragonVsCrossChecked >= 1, `Expected >=1 CONTEST_DRAGON vs CROSS_MAP_TRADE audited, got ${dragonVsCrossChecked}`);
  assert.ok(baronVsDefendChecked >= 1, `Expected >=1 FORCE_BARON vs DEFEND_SCALE audited, got ${baronVsDefendChecked}`);
});

test('V3.0.3 真实 5v5 击杀与阵亡权重校准回归：92分主角带70/71分弱队友绝不垄断80%+人头，弱势队友绝不包揽80%阵亡', () => {
  const champs = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/champions.json'), 'utf8'));
  const byId = Object.fromEntries(champs.map((c) => [c.id, c]));
  const makeP = (role, ign, champId, ovr, isProtag = false) => {
    const c = byId[champId] || champs[0];
    return {
      role,
      ign,
      fullName: `RNG ${ign}`,
      champId: c.id,
      champName: c.name,
      champArchetype: c.archetype || 'balanced',
      ovr,
      ability: { 进攻: ovr, 防守: ovr, 发育: ovr, 团战: ovr, 支援: ovr, 操作: ovr, 反应: ovr, 意识: ovr, 沟通: ovr, 适应: ovr },
      proficiency: 88,
      condition: 94,
      isProtagonist: isProtag,
    };
  };

  let totalBlueKills = 0;
  let protagKills = 0;
  let weakKills = 0;
  let totalBlueDeaths = 0;
  let weakDeaths = 0;
  let protagDeaths = 0;

  const mech = resolveSeasonMechanics('S8', '2018-03-10');
  for (let s = 0; s < 20; s++) {
    const sim = createSimState({
      matchMeta: { tournament: '2018 LPL 春季赛', round: '常规赛', bo: 'BO3', blueTag: 'RNG', redTag: 'IG' },
      mechanics: mech,
      bluePlayers: [
        makeP('TOP', 'Letme', 'Gnar', 84, false),
        makeP('JUG', 'Xiaopeng', 'LeeSin', 70, false),
        makeP('MID', 'Axiom', 'Azir', 92, true),
        makeP('ADC', 'y4', 'Ezreal', 71, false),
        makeP('SUP', 'Ming', 'Alistar', 86, false),
      ],
      redPlayers: [
        makeP('TOP', 'TheShy', 'Fiora', 88, false),
        makeP('JUG', 'Ning', 'Camille', 85, false),
        makeP('MID', 'Rookie', 'Orianna', 88, false),
        makeP('ADC', 'JackeyLove', 'Xayah', 86, false),
        makeP('SUP', 'Baolan', 'Rakan', 83, false),
      ],
      userSide: 'BLUE',
      userRole: 'MID',
      realismMode: 'REALISTIC',
      seed: 20263001 + s * 997,
    });
    let guard = 0;
    while (!sim.finished && guard++ < 20) {
      protagonistAutoBuy(sim);
      const node = sim.nodes[sim.nodeIndex];
      const choiceId = node?.choices?.[0]?.id || 'ALL_IN_ENGAGE';
      const res = stepSimNode(sim, choiceId);
      if (res.pendingSpecialChoice) {
        resolveSpecialChoice(sim, res.pendingSpecialChoice.options[0].id);
      }
    }
    const bp = sim.teams.BLUE.players;
    const ax = bp.find((p) => p.ign === 'Axiom');
    const xp = bp.find((p) => p.ign === 'Xiaopeng');
    const y4 = bp.find((p) => p.ign === 'y4');
    totalBlueKills += bp.reduce((a, p) => a + p.k, 0);
    protagKills += ax.k;
    weakKills += xp.k + y4.k;
    totalBlueDeaths += bp.reduce((a, p) => a + p.d, 0);
    weakDeaths += xp.d + y4.d;
    protagDeaths += ax.d;
  }

  const protagKillShare = protagKills / Math.max(1, totalBlueKills);
  const weakKillShare = weakKills / Math.max(1, totalBlueKills);
  const weakDeathShare = weakDeaths / Math.max(1, totalBlueDeaths);
  const protagDeathShare = protagDeaths / Math.max(1, totalBlueDeaths);

  assert.ok(protagKillShare >= 0.25 && protagKillShare <= 0.62, `92分核心击杀占比应在 25%~62%（核心突出但不垄断全队），实得 ${(protagKillShare * 100).toFixed(1)}%`);
  assert.ok(weakKillShare >= 0.16, `70/71分打野+射手合计击杀占比应 >= 16%（不再沦为0杀工具人），实得 ${(weakKillShare * 100).toFixed(1)}%`);
  assert.ok(weakDeathShare <= 0.68, `70/71分双弱势位合计阵亡占比应 <= 68%（不再包揽 82%+ 阵亡），实得 ${(weakDeathShare * 100).toFixed(1)}%`);
  assert.ok(protagDeathShare >= 0.06, `真实5v5模式下92分核心仍会正常阵亡（占比 >= 6%，告别场场0死），实得 ${(protagDeathShare * 100).toFixed(1)}%`);
});
