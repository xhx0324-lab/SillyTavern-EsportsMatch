import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createEraWorld,
  advanceLeagueToNextUserMatch,
  recordUserMatchResult,
  markStorySynced,
  runOffseasonEvolution,
  prepareOffseasonMarketPreview,
  canClubSignPlayerByImportRule,
  countClubStarterImports,
  getClubImportRuleStatus,
  inferPersonNationality,
  backfillWorldNationalities,
  isFranchiseIconForClub,
  getRegionStandings,
  getRetiredLegendsForWorld,
  computeRetiredPlayerRating,
  unretireLegendToFreeAgency,
  acceptCoachJobOffer,
  serializeEraWorld,
  deserializeEraWorld,
  saveEraWorldToStorage,
  loadEraWorldFromStorage,
  deleteEraWorldFromStorage,
  parseSeasonRecordText,
  syncEraWorldFromMvuContext,
  calibrateEraClubStateManually,
} from '../engine/era_sandbox.js';
import {
  COACH_EARLY_PLANS,
  COACH_FIGHT_PLANS,
  swapClubStarterAndBench,
  demoteClubStarterToBench,
  setCoachPreMatchTraining,
  setCoachTacticalBoard,
  stepCoachAutoWave,
  runCoachAutoFullGame,
  applyLockerRoomAdjustment,
  createCoachWatchSim,
  evaluateCoachDuel,
  resolveActiveClubCoach,
  getIdentityPermissions,
  promoteInterimCoachToPermanent,
  transitionPlayerToCoach,
} from '../engine/coach_engine.js';
import { resolveClubTheme, resolveClubEraCode, buildThemeCssVars } from '../engine/club_themes.js';
import { escapeStScriptSendText, parseHeroProficiencyMap } from '../ui/st_bridge.js';
import { getSeasonShopItems, buyShopItem } from '../engine/shop_data.js';
import { createBpState, applyBpAction } from '../engine/bp_engine.js';
import { rollChampionMechanicsForPhase } from '../engine/champion_mechanics.js';
import {
  buildAvatarIndex,
  resolvePersonAvatarUrl,
  renderPersonAvatarHtml,
} from '../engine/avatar_resolver.js';
import { buildLiveDbIndex, buildAiContextInjection, buildEraWorldAiPromptBlock, buildSeasonLoreAiBlock } from '../engine/live_db.js';
import {
  compileCoachMatchDirective,
  compileCoachSingleGameDirective,
  compileCoachOffseasonDirective,
  compileOffseasonNegotiationDirective,
  compileCareerTransitionDirective,
  compileLegendComebackDirective,
  compileOwnerBusinessDirective,
  compileOwnerWeeklyDigestDirective,
  compileBatchSimDigestDirective,
  compileSeriesSummarySection,
} from '../engine/report_compiler.js';
import {
  getPlayableClubsForSeasonRegion,
  getEraEconomyProfile,
  estimateEraPlayerSalary,
  initOwnerWorldState,
  toggleUserHat,
  registerUserAsPlayerOnRoster,
  resolveMatchDayControlMode,
  isUserStartingPlayer,
  hasExProBackground,
  getConcurrentHatLimits,
  createCustomClubInWorld,
  OWNER_CAPITAL_BACKGROUNDS,
  REAL_ESPORTS_SPONSORS,
  buildLeagueSponsorBindings,
  getClubRosterMissingRoles,
  fillCustomClubEmergencyRoster,
  injectPersonalCashToClub,
  withdrawOwnerDividend,
  getClubInvestmentCostPreview,
  getAcademyScoutQuota,
  buildLeagueAcademyBindings,
  calcGrowthDiminishing,
  ensureCoachGrowthState,
  ensureOwnerGrowthState,
  setIdentityGrowthFocus,
  applyWeeklyIdentityGrowth,
  applyCoachMatchGrowth,
  applyOwnerActionGrowth,
  grantIdentityHonorGrowth,
  getIdentityBreakthroughStatus,
  attemptIdentityBreakthrough,
  applySeasonIdentityDecline,
  buildEraMvuPatch,
  hydrateGrowthStateFromMvu,
  simulateMatchesBatch,
  computeClubPayrollAndCap,
  previewSeasonCashflow,
  signSponsorDeal,
  updateClubInvestments,
  getAvailableCoachesForHire,
  hireHeadCoach,
  fireHeadCoach,
  scoutAcademyProspects,
  signAcademyProspect,
  promoteAcademyPlayer,
  sellAcademyPlayer,
  poachOrSignPlayerAsOwner,
  takeBridgeLoan,
  raiseEquityFinancing,
  checkAndSpawnPrCrisis,
  resolvePrCrisis,
  ownerForceStarterOverride,
  simulateOwnerOrdinaryMatches,
  settleOwnerSeasonFinance,
  transitionToOwnerMode,
  estimateClubAcquisitionPrice,
  getMinOwnerThresholdForEra,
} from '../engine/owner_engine.js';
import {
  renderUnifiedTerminalView,
  renderLeagueChronicleView,
  renderClubRosterModal,
  shouldShowExtensionPhoneDock,
  parseSocialPersons,
  TerminalMusicPlayer,
} from '../ui/terminal_phone.js';
import {
  renderCoachMatchdayView,
  renderOffseasonModal,
} from '../ui/coach_match_view.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/esports_db.json'), 'utf8'));
const seasons = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/seasons.json'), 'utf8'));
const milestones = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/era_milestones.json'), 'utf8'));
const rookieClasses = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/rookie_classes.json'), 'utf8'));
const clubThemes = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/club_themes.json'), 'utf8'));
const regionalEraClubs = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/regional_era_clubs.json'), 'utf8'));
const personAvatars = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/person_avatars.json'), 'utf8'));
const seasonLore = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/season_lore.json'), 'utf8'));

test('BP-01(1): S1–S16 赛史大事记与 948 名历史新秀池完整性 + 任意起始年份一键载入多赛区快照', () => {
  assert.equal(Object.keys(milestones.seasons).length, 16, 'Must cover all S1..S16 seasons');
  assert.ok(milestones.seasons.S8.historicalHighlights.length >= 2, 'S8 must have real historical highlights');
  assert.ok(milestones.seasons.S15.environmentEvents[0].includes('全局'), 'S15 must carry Fearless Draft environment rule');
  assert.ok(rookieClasses.totalRookies >= 900, `Expected >=900 real rookies, got ${rookieClasses.totalRookies}`);
  assert.ok(rookieClasses.classes.S8.some((r) => r.id === 'Chovy' || r.id === 'Knight' || r.id === 'Viper'));
  assert.ok(rookieClasses.classes.S10.some((r) => r.id === 'Bin' || r.id === 'Keria'));

  // 从 S8(2018) 开局：验证跨 LPL/LCK/LEC/LCS/PCS 全球战队载入、在任真实管理层、历史分歧点编年史与 V3.1 预留财务字段
  const wS8 = createEraWorld({
    startSeason: 'S8',
    mode: 'coach',
    worldlineMode: 'free',
    userClubTag: 'IG',
    userName: 'Kim教练',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 201801,
  });
  assert.equal(wS8.meta.startYear, 2018);
  assert.equal(wS8.meta.currentSeason, 'S8');
  assert.ok(Object.keys(wS8.clubs).length >= 25, 'S8 must load global multi-region clubs');
  const loadedRegions = new Set(Object.values(wS8.clubs).map((c) => c.region));
  assert.ok(loadedRegions.has('LPL') && loadedRegions.has('LCK') && loadedRegions.has('LEC') && loadedRegions.has('LCS'));
  assert.equal(wS8.clubs.IG.manager.id, '苏小落', '2018 IG in-office manager must resolve to 苏小落, NOT future Guokui');
  assert.ok(wS8.clubs.IG.finance && wS8.clubs.IG.finance.budget > 0, 'Must reserve V3.1 finance schema');
  assert.ok(Array.isArray(wS8.customClubs), 'Must reserve V3.1 customClubs array');
  // 编年史仅含 <2018 史实 + 2018 分歧点起点，绝不剧透 2019–2026 史实
  assert.ok(wS8.chronicle.every((c) => c.year <= 2018), 'S8 start chronicle must NOT spoil >2018 history');
  // 每支战队均有 5 首发 + 至少 2 替补
  assert.equal(Object.values(wS8.clubs.IG.roster).filter(Boolean).length, 5);
  assert.ok(wS8.clubs.IG.bench.length >= 2);
});

test('BP-01(2): 后台自动推演全球积分榜 + 每场强制剧情同步门禁 + 垫底下课再就业恢复路径', () => {
  const w = createEraWorld({
    startSeason: 'S15',
    mode: 'coach',
    worldlineMode: 'free',
    userClubTag: 'AL',
    userName: 'Tabe',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 202501,
  });
  assert.equal(w.clubs.AL.manager.id, '爱笑', '2025 AL active manager must resolve to 爱笑');

  const step1 = advanceLeagueToNextUserMatch(w);
  assert.equal(step1.ok, true);
  assert.ok(step1.nextMatch && step1.nextMatch.isUserMatch, 'Must stop at user match');
  assert.ok(step1.simulatedCount > 0, 'Background AI matches must auto-simulate before user match');

  // 记录玩家胜果 → 立即触发强制剧情同步门禁
  const rec = recordUserMatchResult(w, {
    matchId: step1.nextMatch.id,
    winnerTag: 'AL',
    scoreText: '2:1',
    mvpIgn: 'Shanks',
  });
  assert.equal(rec.ok, true);
  assert.equal(rec.pendingStorySync, true);

  // 未同步正文直接推下一场 → 必须拦截！
  const blocked = advanceLeagueToNextUserMatch(w);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'STORY_SYNC_REQUIRED');

  // 正文同步完成后立刻放行！
  markStorySynced(w, 'AI 已完成赛后群访与更衣室演绎');
  const step2 = advanceLeagueToNextUserMatch(w);
  assert.equal(step2.ok, true);
  assert.ok(step2.nextMatch || step2.splitEnded);

  // 失败路径校验：连续惨败降信任至下课 → 进入自由教练市场 → 成功应聘新队继续执教！
  w.userCoach.boardTrust = 22;
  w.clubs.AL.streak = -3;
  const oppTag = step2.nextMatch.blueTag === 'AL' ? step2.nextMatch.redTag : step2.nextMatch.blueTag;
  const firedRes = recordUserMatchResult(w, { matchId: step2.nextMatch.id, winnerTag: oppTag, scoreText: '0:2' });
  assert.equal(firedRes.fired, true, 'Collapsing boardTrust must trigger coach firing');
  assert.equal(w.userCoach.jobStatus, 'free_agent');
  assert.ok(w.userCoach.pendingOffers.length >= 1, 'Fired coach must receive free-agent club offers');

  markStorySynced(w);
  const blockedUnemployed = advanceLeagueToNextUserMatch(w);
  assert.equal(blockedUnemployed.ok, false);
  assert.equal(blockedUnemployed.reason, 'COACH_UNEMPLOYED');

  const newClub = w.userCoach.pendingOffers[0].tag;
  const hired = acceptCoachJobOffer(w, newClub);
  assert.equal(hired.ok, true);
  assert.equal(w.userCoach.jobStatus, 'employed');
  assert.equal(w.meta.userClubTag, newClub);
});

test('BP-01(3): 双世界线休赛期演进（自由沙盒 vs 历史锚定）+ 新秀入池 + 经理心愿单 + 按聊天独立存档往返一致', () => {
  const wFree = createEraWorld({
    startSeason: 'S9',
    mode: 'coach',
    worldlineMode: 'free',
    userClubTag: 'TES',
    userName: '白色月牙',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 201909,
  });
  const wAnchored = createEraWorld({
    startSeason: 'S9',
    mode: 'coach',
    worldlineMode: 'anchored',
    userClubTag: 'TES',
    userName: '白色月牙',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 201909,
  });

  // 向 TES 经理（郭皓）递交休赛期心愿单并跨入 S10(2020)
  const sampleFa = wFree.freeAgents[0];
  const offFree = runOffseasonEvolution(wFree, {
    db,
    seasons,
    milestones,
    rookieClasses,
    coachWishlist: { signKeys: sampleFa ? [sampleFa] : [], releaseKeys: [] },
  });
  assert.equal(offFree.ok, true);
  assert.equal(offFree.nextSeason, 'S10');
  assert.equal(offFree.nextYear, 2020);
  assert.ok(offFree.debutedRookiesCount >= 40, 'S10 must inject the real 2020 rookie draft class (Bin/Keria/Gumayusi...)');
  assert.ok(wFree.players.bin && wFree.players.keria, '2020 real rookies Bin & Keria must enter dynamic player pool');
  assert.ok(wFree.seasonEnvironment[0].includes('疫情') || wFree.seasonEnvironment[0].includes('龙魂'));
  assert.equal(wFree.meta.pendingStorySync, true, 'Offseason must require story sync for transfer drama');
  assert.ok(wFree.clubs.TES.roster.TOP && wFree.clubs.TES.roster.SUP, 'Every club must maintain valid 5-man roster after offseason');

  const offAnch = runOffseasonEvolution(wAnchored, { db, seasons, milestones, rookieClasses });
  assert.equal(offAnch.ok, true);
  assert.equal(offAnch.nextSeason, 'S10');

  // 按聊天 ID 独立存取与 JSON 序列化往返校验
  const mem = new Map();
  const mockStorage = {
    setItem: (k, v) => mem.set(k, v),
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    removeItem: (k) => mem.delete(k),
  };
  assert.equal(saveEraWorldToStorage('chat_alpha', wFree, mockStorage), true);
  assert.equal(saveEraWorldToStorage('chat_beta', wAnchored, mockStorage), true);
  const loadedA = loadEraWorldFromStorage('chat_alpha', mockStorage);
  const loadedB = loadEraWorldFromStorage('chat_beta', mockStorage);
  assert.equal(loadedA.meta.worldlineMode, 'free');
  assert.equal(loadedB.meta.worldlineMode, 'anchored');
  assert.equal(deserializeEraWorld(serializeEraWorld(loadedA)).meta.currentYear, 2020);
  assert.equal(deleteEraWorldFromStorage('chat_alpha', mockStorage), true);
  assert.equal(loadEraWorldFromStorage('chat_alpha', mockStorage), null);
  assert.ok(loadEraWorldFromStorage('chat_beta', mockStorage), 'Deleting chat_alpha must NOT touch chat_beta');
});

test('BP-02(1): 教练赛前轻量赛训 + 2项战术板 + 单局零微操全自动观战 + BO3局间休息室换人与复盘喊话', () => {
  const w = createEraWorld({
    startSeason: 'S15',
    mode: 'coach',
    worldlineMode: 'free',
    userClubTag: 'BLG',
    userName: 'BigWei',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 202509,
  });

  // 赛前轻量赛训 + 2 项战术板
  const tr = setCoachPreMatchTraining(w, 'hero_pool');
  assert.equal(tr.ok, true);
  assert.equal(w.userCoach.trainingFocus, 'hero_pool');
  const tb = setCoachTacticalBoard(w, { earlyPlan: 'TOP_CAMP', fightPlan: 'HARD_ENGAGE' });
  assert.equal(tb.ok, true);
  assert.equal(tb.earlyPlan.id, 'TOP_CAMP');
  assert.equal(tb.fightPlan.id, 'HARD_ENGAGE');

  const adv = advanceLeagueToNextUserMatch(w);
  assert.equal(adv.ok, true);
  const match = adv.nextMatch;

  // 创建教练观战小局 → 验证单局零手动微操自动完赛（逐波 + 全自动两种模式）
  const simG1 = createCoachWatchSim({ world: w, match, db, seed: 3001 });
  assert.equal(simG1.isCoachWatchMode, true);
  const wave1 = stepCoachAutoWave(simG1);
  assert.equal(wave1.ok, true);
  assert.equal(wave1.manualControlLocked, true, 'Coach mode must strictly lock out manual in-game micro decisions');
  assert.ok(wave1.autoExecutedChoice && wave1.autoExecutedChoice.id);

  const fullG1 = runCoachAutoFullGame(simG1);
  assert.equal(fullG1.ok, true);
  assert.equal(fullG1.finished, true);
  assert.ok(fullG1.winner === 'BLUE' || fullG1.winner === 'RED');

  // BO3 局间休息室：临场换上替补 + 拍桌骂醒 / 录像拆解 + 切换下局战术板
  const subKey = w.clubs.BLG.bench[0];
  assert.ok(subKey, 'BLG must have bench sub ready for locker room swap');
  const subRole = w.players[subKey].role;
  const oldStarterKey = w.clubs.BLG.roster[subRole];
  const lr = applyLockerRoomAdjustment({
    world: w,
    subBenchKey: subKey,
    speechId: 'VOD_BREAKDOWN',
    nextPlan: { earlyPlan: 'BOT_PRIORITY', fightPlan: 'PROTECT_CARRY' },
    lastGameLost: true,
  });
  assert.equal(lr.ok, true);
  assert.equal(w.clubs.BLG.roster[subRole], subKey, 'Locker room sub must take starter slot for Game 2');
  assert.ok(w.clubs.BLG.bench.includes(oldStarterKey), 'Replaced starter must move to bench');
  assert.equal(lr.bpInsightBonus, 2);
  assert.ok(lr.logText.includes('局间临场换人') && lr.logText.includes('拆解录像'));

  // 第 2 局自动带上换上的替补与新战术板跑完
  const simG2 = createCoachWatchSim({ world: w, match, db, seed: 3002 });
  assert.ok(simG2.teams[simG2.userSide].players.some((p) => p.ign === w.players[subKey].id), 'Game 2 roster must reflect locker room sub');
  const fullG2 = runCoachAutoFullGame(simG2);
  assert.equal(fullG2.finished, true);
});

test('BP-02(2): 教练模式静默身份注入 + 赛后/休赛期强制剧情战报编译', () => {
  const w = createEraWorld({
    startSeason: 'S15',
    mode: 'coach',
    worldlineMode: 'free',
    userClubTag: 'AL',
    userName: 'Tabe',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 202512,
  });
  const adv = advanceLeagueToNextUserMatch(w);
  const idx = buildLiveDbIndex(db);
  const inj = buildAiContextInjection({
    db,
    index: idx,
    overlay: { startYear: 2025 },
    recentText: '赛后休息室里，我作为主教练和爱笑聊今天这把的BP问题',
    blueTag: adv.nextMatch.blueTag,
    redTag: adv.nextMatch.redTag,
    seasonId: 'S15',
    currentYear: 2025,
    eraWorld: w,
  });
  assert.ok(inj.text.includes('[V3.0 年代动态世界线'), 'EraWorld prompt block must inject into AI context');
  assert.ok(inj.text.includes('战队主教练'), 'Must inject coach identity perspective');
  assert.ok(inj.text.includes('爱笑'), 'Must include active club manager');

  const matchDir = compileCoachMatchDirective({
    world: w,
    match: adv.nextMatch,
    winnerTag: 'AL',
    scoreText: '2:1',
    gameSummaries: ['第1局劣势翻盘', '第2局BP吃亏失利', '第3局决胜局完美运营拿下'],
    lockerRoomLogs: ['局间换上替补并拆解录像针对对面下路'],
    tacticalNote: '前期保下抢线控龙 + 正面强开逼团',
  });
  assert.ok(matchDir.includes('[前端教练模式赛后战报') && matchDir.includes('主角是**主教练**而非场上选手') && matchDir.includes('Tabe'));

  const offRes = runOffseasonEvolution(w, { db, seasons, milestones, rookieClasses, coachWishlist: { signKeys: [], releaseKeys: [] } });
  const offDir = compileCoachOffseasonDirective({ world: w, offseasonResult: offRes });
  assert.ok(offDir.includes('[前端休赛期转会与新纪元战报') && offDir.includes('2026（S16）'));
});

test('BP-03(1): 悬浮球小手机统一主页 + 共通子页合并 + 自动身份权限灰锁 + V2.5 防双球避让', () => {
  const wCoach = createEraWorld({
    startSeason: 'S15',
    mode: 'coach',
    coachRoleOrigin: 'analyst',
    familyBackground: 'tycoon',
    worldlineMode: 'free',
    userClubTag: 'BLG',
    userName: 'BigWei',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 202599,
  });
  const adv = advanceLeagueToNextUserMatch(wCoach);
  recordUserMatchResult(wCoach, { matchId: adv.nextMatch.id, winnerTag: 'BLG', scoreText: '2:1', mvpIgn: 'Bin' });

  const mockApp = {
    seasons,
    esportsDb: db,
    eraMilestones: milestones,
    rookieClasses,
    clubThemes,
    eraWorld: wCoach,
    phoneSubTab: 'profile',
    leagueRegionTab: 'LPL',
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (rel) => `./assets/em/${rel}`,
    ctx: {
      ign: 'Starlight',
      teamTag: 'BLG',
      role: 'MID',
      seasonId: 'S15',
      region: 'LPL',
      date: '2025-03-15',
      ability: { 进攻: 90, 防守: 82, 发育: 88, 团战: 87, 支援: 85, 操作: 92, 反应: 90, 意识: 86, 沟通: 82, 适应: 85 },
      signatureProfMap: { 阿兹尔: 96, 阿狸: 92 },
      mentalState: { 体能: 92, 心态: 90, 手感: 94 },
      worldNews: 'LPL 焦点大战打响',
      social: { 队友: { Bin: { 好感: 75, 关系: '并肩作战的上单' } } },
    },
    lastCoachDirective: '[前端教练模式赛后战报]',
  };

  // 1) 教练（代理主教练）统一小手机 5 大子页渲染
  const profHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(profHtml.includes('教练六维执教能力') && profHtml.includes('眼光识才') && profHtml.includes('公关抗压'));
  assert.ok(profHtml.includes('代理主教练转正考核'), 'Analyst origin must show interim promotion tracker');
  assert.ok(profHtml.includes('强制剧情同步锁'), 'Pending story sync must show golden lock banner');
  assert.ok(profHtml.includes('BLG · 哔哩哔哩电竞'), 'Club theme skin must auto-match BLG');

  mockApp.phoneSubTab = 'club';
  const clubCoachHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(clubCoachHtml.includes('首发五虎与替补席') && clubCoachHtml.includes('赛前赛训与战术板') && clubCoachHtml.includes('已解锁'));

  mockApp.phoneSubTab = 'league';
  mockApp.leagueSubTab = 'standings';
  const leagueHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(leagueHtml.includes('全球积分榜') && leagueHtml.includes('自由市场') && leagueHtml.includes('退役名宿'));
  mockApp.leagueSubTab = 'chronicle';
  const chronHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(chronHtml.includes('全球总决赛战歌音乐盒') && chronHtml.includes('Silver Scrapes'));

  mockApp.phoneSubTab = 'social';
  const socialHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(socialHtml.includes('Bin') && socialHtml.includes('♥ 75') && socialHtml.includes('在任俱乐部管理层'));

  mockApp.phoneSubTab = 'career';
  const careerHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(careerHtml.includes('收购 / 自建俱乐部转老板') && careerHtml.includes('owner-open-custom-club') && careerHtml.includes('严禁个人无门槛贷款买队'));

  // 2) 选手身份下：共通「战队页」仍可看首发替补，但教练操作按钮自动灰锁！
  const wPlayer = createEraWorld({
    startSeason: 'S15',
    mode: 'player',
    worldlineMode: 'free',
    userClubTag: 'BLG',
    userName: 'Starlight',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 202588,
  });
  mockApp.eraWorld = wPlayer;
  mockApp.phoneSubTab = 'profile';
  const playerProfHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(playerProfHtml.includes('选手竞技状态 & 十维评估') && playerProfHtml.includes('阿兹尔'));
  mockApp.phoneSubTab = 'club';
  const playerClubHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(playerClubHtml.includes('em-v3-locked-panel') && playerClubHtml.includes('仅主教练 / 代理主教练有权调整首发替补与战术板'));

  // 3) V2.5 防双悬浮球智能避让
  const prevDoc = globalThis.document;
  try {
    globalThis.document = { querySelector: (sel) => (sel === '#fate-phone-container' ? {} : null) };
    assert.equal(shouldShowExtensionPhoneDock(), false, 'Must hide extension phone dock when V2.5 #fate-phone-container exists');
    globalThis.document = { querySelector: () => null };
    assert.equal(shouldShowExtensionPhoneDock(), true, 'Must show extension phone dock on V3.0 card when V2.5 phone is absent');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('BP-03(3): 全库 115 教练六维补齐 + 全俱乐部年份前身队标皮肤 + 代理主帅转正 + 选手退役转型教练', () => {
  // 1) 全库 115 位教练均具备完整 6 维属性
  const coaches = Object.values(db.people || {}).filter((p) => p.coachStats || (p.types || []).includes('教练'));
  assert.ok(coaches.length >= 115, `Expected >= 115 coaches, got ${coaches.length}`);
  for (const c of coaches) {
    const cs = c.coachStats;
    assert.ok(cs, `Coach ${c.id} must have coachStats`);
    for (const k of ['draft', 'macro', 'adapt', 'morale', 'scouting', 'composure']) {
      assert.ok(Number.isFinite(cs[k]) && cs[k] >= 50 && cs[k] <= 99, `Coach ${c.id}.${k} out of range: ${cs[k]}`);
    }
  }

  // 2) 年份感知俱乐部前身/换标队标与主题皮肤校验
  assert.equal(resolveClubEraCode('T1', 2015, clubThemes), 'SKT');
  assert.equal(resolveClubTheme('T1', 2015, clubThemes).icon, 'SKT.png');
  assert.equal(resolveClubEraCode('T1', 2025, clubThemes), 'T1');
  assert.equal(resolveClubTheme('T1', 2025, clubThemes).icon, 'T1.png');

  assert.equal(resolveClubEraCode('HLE', 2016, clubThemes), 'ROX');
  assert.equal(resolveClubTheme('HLE', 2016, clubThemes).icon, 'ROX.svg');
  assert.equal(resolveClubTheme('HLE', 2025, clubThemes).icon, 'HLE.png');

  assert.equal(resolveClubEraCode('GEN', 2016, clubThemes), 'SSG');
  assert.equal(resolveClubTheme('GEN', 2025, clubThemes).icon, 'GEN.png');
  assert.equal(resolveClubEraCode('LNG', 2017, clubThemes), 'SNAKE');
  assert.equal(resolveClubEraCode('WBG', 2020, clubThemes), 'SN');
  assert.equal(resolveClubEraCode('AL', 2020, clubThemes), 'RW');
  assert.equal(resolveClubEraCode('NIP', 2021, clubThemes), 'V5');

  // 所有赛季出现过的战队都能解析到真实存在的本地图标文件（PNG 或 SVG）
  const teamsDir = path.join(__dirname, '../assets/em/teams');
  for (const s of Object.values(seasons)) {
    for (const t of (s.teams || [])) {
      const th = resolveClubTheme(t.tag, s.year || 2025, clubThemes);
      assert.ok(th && th.primary && th.icon, `Team ${t.tag} (${s.year}) must resolve theme & icon`);
      assert.ok(fs.existsSync(path.join(teamsDir, th.icon)), `Logo file missing on disk: ${th.icon} for ${t.tag}`);
    }
  }

  // 3) 代理主教练（数据分析师出身）开局即有 BP 权 → 赢 3 场考核转正解锁心愿单 + 奖金入账
  const w = createEraWorld({
    startSeason: 'S15',
    mode: 'coach',
    coachRoleOrigin: 'analyst',
    familyBackground: 'well_off',
    worldlineMode: 'free',
    userClubTag: 'TES',
    userName: '林深',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 202566,
  });
  const pBefore = getIdentityPermissions(w);
  assert.equal(pBefore.canControlCoachBp, true, 'Interim coach from analyst origin must be able to control BP from Match 1');
  assert.equal(pBefore.canSubmitWishlist, false, 'Interim coach wishlist locked until promoted');
  assert.equal(w.userCareer.personalWealth, 120);

  w.userCoach.interimWins = 3;
  const promo = promoteInterimCoachToPermanent(w);
  assert.equal(promo.ok, true);
  assert.equal(w.userCoach.isInterim, false);
  assert.equal(w.userCareer.personalWealth, 160);
  assert.equal(getIdentityPermissions(w).canSubmitWishlist, true);

  // 4) 现役选手一键退役转型教练 + 剧情指令生成
  const wp = createEraWorld({
    startSeason: 'S15',
    mode: 'player',
    userClubTag: 'BLG',
    userName: 'Starlight',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 202567,
  });
  const tr = transitionPlayerToCoach(wp, {
    targetOrigin: 'assistant_coach',
    clubTag: 'BLG',
    playerAbility: { 意识: 92, 沟通: 88, 适应: 90, 团战: 89 },
  });
  assert.equal(tr.ok, true);
  assert.equal(wp.meta.mode, 'coach');
  assert.ok(tr.attributes.draft >= 75 && tr.attributes.scouting >= 70);
  const trDir = compileCareerTransitionDirective({ world: wp, transitionType: 'RETIRE_TO_COACH' });
  assert.ok(trDir.includes('[前端职业转型与晋升战报') && trDir.includes('Starlight'));
});

test('BP-03(2): 教练比赛日 UI（严禁局内手操微操按钮）+ 局间休息室 + 休赛期心愿单弹窗', () => {
  const w = createEraWorld({
    startSeason: 'S15',
    mode: 'coach',
    worldlineMode: 'free',
    userClubTag: 'TES',
    userName: 'Homme',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 202577,
  });
  const adv = advanceLeagueToNextUserMatch(w);
  const sim = createCoachWatchSim({ world: w, match: adv.nextMatch, db, seed: 5511 });
  stepCoachAutoWave(sim);

  const mockApp = {
    eraWorld: w,
    coachWatchTimer: null,
    showOffseasonModal: true,
    offseasonDraft: { signKeys: [], releaseKeys: [], search: '', result: null, directive: '' },
    coachMatchSession: {
      match: adv.nextMatch,
      phase: 'WATCH',
      gameNum: 1,
      scoreBlue: 0,
      scoreRed: 0,
      sim,
      lastGameBrief: '',
      lockerDraft: { subBenchKey: '', speechId: 'CALM', earlyPlan: 'OBJ_CONTROL', fightPlan: 'HARD_ENGAGE' },
      directive: '[前端教练模式赛后战报]',
      userWon: true,
    },
  };

  const watchHtml = renderCoachMatchdayView(mockApp);
  assert.ok(watchHtml.includes('逐波观战') && watchHtml.includes('3× 倍速自动观战') && watchHtml.includes('跳过本局直达结算'));
  assert.equal(watchHtml.includes('data-act="sim-choice"'), false, 'Coach Watch UI MUST NOT render any manual in-game micro buttons!');

  mockApp.coachMatchSession.phase = 'LOCKER_ROOM';
  const lockerHtml = renderCoachMatchdayView(mockApp);
  assert.ok(lockerHtml.includes('温和安抚') && lockerHtml.includes('拍桌骂醒') && lockerHtml.includes('拆解录像') && lockerHtml.includes('临场换替补'));

  mockApp.coachMatchSession.phase = 'SERIES_END';
  const endHtml = renderCoachMatchdayView(mockApp);
  assert.ok(endHtml.includes('一键发送战报到酒馆') && endHtml.includes('强制同步酒馆正文剧情'));

  const offHtml = renderOffseasonModal(mockApp);
  assert.ok(offHtml.includes('冬季转会期') && offHtml.includes('建议引援心愿单') && offHtml.includes('建议清洗'));
});

test('BP-03(4): V3.0.1 玩家真机 11 项反馈专项回归（战术板说明/社交按人聚合弹窗/独立赛程/编年史去噪/双帅博弈/结构化战报流/单局战报）', () => {
  // 1) 两层 MVU 关系结构按人聚合（不把 三少 的 ID/姓名/秘密 拆成多张卡！）
  const persons = parseSocialPersons({
    三少: { ID: '三少', 姓名: '李淳', 身份: '管理层', 好感度: 15, 关系: '同事', 秘密: '背着赞助商曝光KPI', 资源: '预算调配权', 最近互动: '2017-01-10 参观基地' },
    Firefox: { ID: 'Firefox', 姓名: '黄鼎翔', 身份: '前主教练', 好感度: 20, 关系: '前辈' },
  });
  assert.equal(persons.length, 2, 'Two-layer MVU 关系 must aggregate into 2 person cards, not 10 field cards');
  assert.equal(persons[0].displayTitle, '李淳（三少）');
  assert.equal(persons[0].secret, '背着赞助商曝光KPI');

  // 2) 清洗后的 era_milestones 不再包含内部 置信度: confirmed 字段
  const msText = JSON.stringify(milestones);
  assert.equal(/置信度\s*[:：]\s*confirmed/i.test(msText), false, 'era_milestones must not leak internal confidence tags');

  // 3) 双帅博弈真实数值化（教练六维 + 优势特质 + 战术板猜拳克制 + 头铁弱点）
  const w = createEraWorld({
    startSeason: 'S7',
    mode: 'coach',
    coachRoleOrigin: 'analyst',
    coachAttributes: { draft: 92, macro: 90, adapt: 88, morale: 85, scouting: 86, composure: 85 },
    coachAdvantages: ['版本先知', 'BP心理战大师', '点石成金'],
    coachWeaknesses: ['头铁倔强'],
    worldlineMode: 'free',
    userClubTag: 'RNG',
    userName: '向天',
    db,
    seasons,
    milestones,
    rookieClasses,
    seed: 201701,
  });
  const adv = advanceLeagueToNextUserMatch(w);
  const duel = evaluateCoachDuel({
    world: w,
    match: adv.nextMatch,
    db,
    gameNum: 1,
    userPlan: { earlyPlan: 'BOT_PRIORITY', fightPlan: 'PROTECT_CARRY' },
    enemyPlan: { earlyPlan: 'SCALE_SAFE', fightPlan: 'HARD_ENGAGE' },
    userOpHits: 2,
    enemyOpHits: 0,
    seed: 201702,
  });
  assert.ok(duel.bpPowerDelta > 0, 'High draft + BP心理战大师 + 版本先知 must yield positive BP advantage');
  assert.equal(duel.earlyCounterDelta, 1.8, 'BOT_PRIORITY must counter SCALE_SAFE');
  assert.equal(duel.lateCounterDelta, 1.8, 'PROTECT_CARRY must counter HARD_ENGAGE');
  assert.ok(duel.triggers.some((t) => t.includes('BP心理战大师')) && duel.triggers.some((t) => t.includes('版本先知')));

  // 4) 观战界面 4 段清爽战报流无空 "vs" + 双帅博弈横幅 + 局间单局战报发送按钮
  const sim = createCoachWatchSim({
    world: w,
    match: adv.nextMatch,
    db,
    coachPlan: { earlyPlan: 'BOT_PRIORITY', fightPlan: 'PROTECT_CARRY' },
    gameNum: 1,
    userOpHits: 2,
    seed: 201705,
  });
  stepCoachAutoWave(sim);
  const mockApp = {
    seasons,
    esportsDb: db,
    eraMilestones: milestones,
    rookieClasses,
    clubThemes,
    eraWorld: w,
    phoneSubTab: 'schedule',
    selectedSocialPersonIdx: 0,
    coachWatchTimer: null,
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (rel) => `./assets/em/${rel}`,
    ctx: {
      social: { 三少: { ID: '三少', 姓名: '李淳', 身份: '管理层', 好感度: 15, 关系: '同事', 秘密: 'KPI压力' } },
    },
    coachMatchSession: {
      match: adv.nextMatch,
      phase: 'WATCH',
      gameNum: 1,
      scoreBlue: 0,
      scoreRed: 0,
      sim,
      lastGameBrief: '第 1 局：RNG 胜（28分钟，人头 18:6，MVP：RNG Xiaohu(卡尔玛 6/1/12)）',
      lockerDraft: { subBenchKey: '', speechId: 'VOD_BREAKDOWN', earlyPlan: 'BOT_PRIORITY', fightPlan: 'PROTECT_CARRY' },
    },
  };

  // 独立赛程页渲染
  const schedHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(schedHtml.includes('全年赛历路线') && schedHtml.includes('历史赛历') && schedHtml.includes('本赛段待打赛程'));
  // 战队页战术板完整显示效果说明
  mockApp.phoneSubTab = 'club';
  const clubHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(clubHtml.includes('下野前14分战力 +1.8') && clubHtml.includes('双C团战输出保护 +1.7'));
  // 社交页点击悬浮弹窗
  mockApp.phoneSubTab = 'social';
  const socHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(socHtml.includes('李淳（三少）') && socHtml.includes('em-v3-social-popup') && socHtml.includes('KPI压力'));

  // 观战战报流结构化无空 vs + 局间单局发送按钮
  const watchHtml = renderCoachMatchdayView(mockApp);
  assert.ok(watchHtml.includes('em-v3-duel-verdict-box') && watchHtml.includes('em-v3-wave-card') && !watchHtml.includes('队内临场执行： vs'));
  mockApp.coachMatchSession.phase = 'LOCKER_ROOM';
  const lockerHtml = renderCoachMatchdayView(mockApp);
  assert.ok(lockerHtml.includes('coach-send-single-game-report') && !lockerHtml.includes('undefined/undefined/undefined'));
});

test('BP-03(5): V3.0.2 玩家反馈 7 项回归（教练自动买装零空包/主客红蓝交替/德杯赛历/五大赛区全补齐/842官方真实头像/V3.0教练私生活与性转）', () => {
  // 1) 五大赛区全补齐 + 德杯赛历 + 赛程主客红蓝交替
  const w7 = createEraWorld({
    startSeason: 'S7',
    mode: 'coach',
    coachRoleOrigin: 'analyst',
    worldlineMode: 'free',
    userClubTag: 'RNG',
    userName: '向天',
    db,
    seasons,
    milestones,
    rookieClasses,
    regionalEraClubs,
    seed: 201788,
  });
  const s7Clubs = Object.values(w7.clubs);
  const byRegion = (reg) => s7Clubs.filter((c) => c.region === reg);
  assert.ok(byRegion('LPL').length >= 12, `S7 LPL should have >=12 clubs, got ${byRegion('LPL').length}`);
  assert.ok(byRegion('LCK').length >= 8, `S7 LCK should have >=8 clubs, got ${byRegion('LCK').length}`);
  assert.ok(byRegion('LEC').length >= 6, `S7 LEC should have >=6 clubs, got ${byRegion('LEC').length}`);
  assert.ok(byRegion('LCS').length >= 8, `S7 LCS should have >=8 clubs, got ${byRegion('LCS').length}`);
  assert.ok(byRegion('PCS').length >= 4, `S7 PCS should have >=4 clubs (not just 2!), got ${byRegion('PCS').length}`);

  const calNames = (w7.seasonCalendar?.stages || []).map((st) => st.label);
  assert.ok(calNames.some((n) => n.includes('德玛西亚杯')), 'S7 LPL calendar must include 德玛西亚杯');

  const rngMatches = (w7.schedule || []).filter((m) => m.blueTag === 'RNG' || m.redTag === 'RNG');
  const rngBlueCount = rngMatches.filter((m) => m.blueTag === 'RNG').length;
  const rngRedCount = rngMatches.filter((m) => m.redTag === 'RNG').length;
  assert.ok(rngBlueCount > 0 && rngRedCount > 0, `RNG schedule must alternate Blue/Red (got Blue=${rngBlueCount}, Red=${rngRedCount})`);

  // 2) 教练观战模式自动出装 + 绝不出现「却空着装备栏 / 请打开商店买装备」
  const adv = advanceLeagueToNextUserMatch(w7);
  const sim = createCoachWatchSim({ world: w7, match: adv.nextMatch, db, seed: 201799 });
  for (let i = 0; i < 6 && !sim.finished; i++) {
    stepCoachAutoWave(sim);
  }
  const allNotes = (sim.events || []).map((e) => `${e.processNote || ''} ${e.desc || ''}`).join('\n');
  assert.equal(allNotes.includes('却空着装备栏'), false, 'Coach Watch Mode must never trigger empty-bag warning');
  assert.equal(allNotes.includes('请打开商店买装备'), false, 'Coach Watch Mode must never prompt manual shop');
  assert.ok((sim.shop?.inventoryIds || []).length > 0, 'Coach Watch Mode must auto-buy items into sim.shop.inventoryIds');

  // 3) 1130+ 经人工视觉全检清洗的真实官方/百科/媒体人物头像库 + 点击放大属性 + 渲染器含 onerror 安全回退
  assert.ok(Object.keys(personAvatars.avatars || {}).length >= 1100, 'person_avatars.json should have >=1100 visually-verified portraits');
  const avIdx = buildAvatarIndex(personAvatars, db);
  for (const nm of ['Faker', 'Uzi', 'Xiaohu', '希然', '骆歆', '鼓鼓', '夏安', '记得', '长毛', '昊凯', 'kkOma', 'Daeny', 'Bang', 'Wolf', 'Smeb', '爱笑', '林允儿']) {
    const u = resolvePersonAvatarUrl([nm], avIdx);
    assert.ok(u && u.startsWith('https://'), `${nm} must resolve to verified HTTPS portrait, got ${u}`);
  }
  // 确认此前误配的 郭皓(JackeyLove) 与 WinteR/丁骏(女照) 均已清零
  assert.equal(String(personAvatars.avatars['郭皓'] || '').includes('NlnB5uEB'), false, '郭皓 wrong JackeyLove thumbnail must be removed');
  assert.equal(String(personAvatars.avatars['winter'] || '').includes('eac4b74543a98'), false, 'WinteR wrong female thumbnail must be removed');
  const avHtml = renderPersonAvatarHtml({ name: '希然', avatarIndex: avIdx, size: 36 });
  assert.ok(avHtml.includes('<img') && avHtml.includes('onerror=') && avHtml.includes('referrerpolicy="no-referrer"') && avHtml.includes('data-avatar-zoom-url=') && avHtml.includes('em-person-avatar-zoomable'));

  // 验证全局可滚动容器记忆（资料库/自由市场/退役名宿/主页/弹窗点击头像绝不弹回顶部）与头像放大灯箱
  const appShellSrc = fs.readFileSync(path.join(__dirname, '../ui/app_shell.js'), 'utf8');
  const phoneSrc = fs.readFileSync(path.join(__dirname, '../ui/terminal_phone.js'), 'utf8');
  assert.ok(appShellSrc.includes('this._scrollPositions') && appShellSrc.includes('data-scroll-id="main-body"') && appShellSrc.includes('renderAvatarLightbox') && appShellSrc.includes('close-avatar-zoom'));
  assert.ok(phoneSrc.includes('data-scroll-id="fa-list"') && phoneSrc.includes('data-scroll-id="ret-list"') && phoneSrc.includes('data-scroll-id="club-modal"'));

  const mockApp = {
    seasons,
    esportsDb: db,
    eraMilestones: milestones,
    rookieClasses,
    clubThemes,
    avatarIndex: avIdx,
    eraWorld: w7,
    phoneSubTab: 'schedule',
    leagueRegionTab: 'PCS',
    selectedSocialPersonIdx: 0,
    coachWatchTimer: null,
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (rel) => `./assets/em/${rel}`,
    ctx: { social: { Uzi: { ID: 'Uzi', 姓名: '简自豪', 身份: '下路核心', 好感度: 75 } } },
  };
  const schedHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(schedHtml.includes('em-v3-side-badge') && schedHtml.includes('RNG') && schedHtml.includes('德玛西亚杯'));
  mockApp.phoneSubTab = 'league';
  const leagueHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(leagueHtml.includes('战力(均)') && leagueHtml.includes('FW') && leagueHtml.includes('AHQ'));
  mockApp.phoneSubTab = 'social';
  const socHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(socHtml.includes('<img') && socHtml.includes('upload-person-avatar'));

  // 4) V3.0 新卡教练开局表单包含私生活/NTL (c_ntl) 与性转模式 (c_gb)
  const v3CardPath = path.join(__dirname, '../../英雄联盟电竞之路V3.0.json');
  if (fs.existsSync(v3CardPath)) {
    const v3Card = JSON.parse(fs.readFileSync(v3CardPath, 'utf8'));
    const openRx = (v3Card.data?.extensions?.regex_scripts || []).find((r) => r.scriptName === '开场白');
    assert.ok(openRx && openRx.replaceString.includes('id="c_ntl"') && openRx.replaceString.includes('id="c_gb"'), 'V3.0 Coach Opening form must include c_ntl and c_gb');
  }
});

test('BP-03(6): 原卡 130 条 [赛季] 世界书完整迁入扩展 season_lore.json + 按日期防剧透静默注入正文 AI + V3.0 世界书精简至 32 条', () => {
  assert.equal(Object.keys(seasonLore.seasons || {}).length, 16, 'season_lore.json must cover all S1..S16');
  assert.equal(seasonLore.sourceEntriesMigrated, 130, 'All 130 [赛季] entries must be migrated');

  // 1) 2017-01-20（S7 春季开赛）：应注入 7.1 版本、斗鱼/熊猫平台、4396 热梗，且严禁提前剧透 4 月 WE 夺冠或 7 月香炉版本！
  const janBlock = buildSeasonLoreAiBlock({
    seasonLore,
    seasonId: 'S7',
    dateStr: '2017-01-20',
    recentText: '今天春季赛开打，解说台会是谁？',
  });
  assert.ok(janBlock.includes('[当前赛季年代包 · S7') && janBlock.includes('[7.1]') && janBlock.includes('斗鱼') && janBlock.includes('4396'));
  assert.ok(janBlock.includes('当季官方解说与主持阵容'), 'Should include casters when recentText mentions 解说');
  assert.equal(janBlock.includes('[7.14'), false, 'Jan 2017 must NOT spoil July 7.14 Ardent Censer patch');
  assert.equal(janBlock.includes('恭喜 WE'), false, 'Jan 2017 must NOT spoil April WE Spring Championship');

  // 2) 2017-08-01（S7 夏季香炉期）：自动解锁 7.14~7.15 香炉版本与洲际赛抗韩热梗！
  const augBlock = buildSeasonLoreAiBlock({
    seasonLore,
    seasonId: 'S7',
    dateStr: '2017-08-01',
  });
  assert.ok(augBlock.includes('7.14') && augBlock.includes('香炉'), 'Aug 2017 should activate Ardent Censer patch');
  assert.ok(augBlock.includes('洲际赛'), 'Aug 2017 should unlock July Rift Rivals meme');

  // 3) 通过 buildAiContextInjection 即使未提及具体选手也自动注入当季年代包
  const idx = buildLiveDbIndex(db);
  const inj = buildAiContextInjection({
    db,
    index: idx,
    overlay: { startYear: 2017 },
    recentText: '新赛季开始了',
    seasonId: 'S7',
    dateStr: '2017-01-20',
    currentYear: 2017,
    seasonLore,
  });
  assert.ok(inj.text.includes('[当前赛季年代包 · S7') && inj.text.includes('</esports_live_db>'));

  // 4) 验证 V3.0 新卡世界书已清空全部 [赛季] 灰灯条目与 9KB 废 EJS 控制器，仅保留 32 条核心规则且含 教练信息 变量列表
  const v3CardPath = path.join(__dirname, '../../英雄联盟电竞之路V3.0.json');
  if (fs.existsSync(v3CardPath)) {
    const v3Card = JSON.parse(fs.readFileSync(v3CardPath, 'utf8'));
    const wb = v3Card.data?.character_book?.entries || [];
    const leftoverSeason = wb.filter((e) => String(e.comment || '').startsWith('[赛季]'));
    assert.equal(leftoverSeason.length, 0, 'V3.0 card must have 0 leftover [赛季] worldbook entries');
    assert.equal(wb.length, 32, `V3.0 card should keep exactly 32 core worldbook entries, got ${wb.length}`);
    const lckSwitch = wb.find((e) => e.id === 91);
    assert.ok(lckSwitch && lckSwitch.comment === '[核心]LCK文化条件开关' && lckSwitch.content.length <= 260 && lckSwitch.content.includes('[生态]LCK与韩国电竞文化'));
    const varList = wb.find((e) => e.id === 8);
    assert.ok(varList && varList.content.includes('stat_data.教练信息'), '变量列表 must include stat_data.教练信息');
    for (const e of wb) {
      assert.equal(/\[赛季\]|EJS控制器/.test(e.content || ''), false, `Stale [赛季]/EJS控制器 reference left in wb id=${e.id} (${e.comment})`);
    }
  }
});

test('BP-03(7): V3.0.4 点击战队查看阵容弹窗 + 自由市场 + 退役名宿四档衰减与劝说复出联动', () => {
  // 1) 四档衰减模型数学边界校验
  const r1 = computeRetiredPlayerRating({ peakOvr: 93, lastOvr: 92, yearsOut: 1, age: 25, summary: '直播韩服' });
  const r2 = computeRetiredPlayerRating({ peakOvr: 94, lastOvr: 91, yearsOut: 3, age: 27, summary: '' });
  const r4 = computeRetiredPlayerRating({ peakOvr: 95, lastOvr: 92, yearsOut: 9, age: 33, summary: '隐退' });
  assert.ok(r1.currentOvr >= 82 && r1.currentOvr <= 89, `1y out should be 82-89, got ${r1.currentOvr}`);
  assert.ok(r2.currentOvr >= 74 && r2.currentOvr <= 84, `3y out should be 74-84, got ${r2.currentOvr}`);
  assert.ok(r4.currentOvr >= 55 && r4.currentOvr <= 68, `9y/33yo out must cap <=68, got ${r4.currentOvr}`);

  // 2) S7 世界防时空穿越退役名宿（含早年已退老将如若风/微笑，绝不含 2024 才退选手）+ 复出进自由市场 + 劝说复出战报
  const w7 = createEraWorld({
    startSeason: 'S7',
    mode: 'coach',
    worldlineMode: 'free',
    userClubTag: 'RNG',
    userName: '向天',
    db,
    seasons,
    milestones,
    rookieClasses,
    regionalEraClubs,
    seed: 201711,
  });
  assert.ok((w7.freeAgents || []).length >= 20, `S7 free agency pool should be rich on day 1, got ${(w7.freeAgents || []).length}`);
  const legends7 = getRetiredLegendsForWorld(w7, db);
  assert.ok(legends7.length >= 10, `S7 should have historical pre-S7 retired legends, got ${legends7.length}`);
  assert.equal(legends7.some((l) => l.retiredYear >= 2017), false, 'S7 retired legends must never leak future retirees >= 2017');

  const pickedLegend = legends7[0];
  const cbDir = compileLegendComebackDirective({ world: w7, legend: pickedLegend });
  assert.ok(cbDir.includes('[前端退役名宿复出邀请') && cbDir.includes(pickedLegend.id) && cbDir.includes(`当前复出估算 OVR **${pickedLegend.currentOvr}**`));

  const unret = unretireLegendToFreeAgency(w7, pickedLegend);
  assert.equal(unret.ok, true);
  assert.ok(w7.freeAgents.includes(pickedLegend.key) && w7.players[pickedLegend.key].retired === false);

  // 3) 联盟 4 子标签 + 积分榜可点击看阵容 + 俱乐部阵容侦察弹窗渲染校验
  const mockApp = {
    seasons,
    esportsDb: db,
    eraMilestones: milestones,
    rookieClasses,
    clubThemes,
    avatarIndex: buildAvatarIndex(personAvatars, db),
    eraWorld: w7,
    leagueRegionTab: 'LPL',
    leagueSubTab: 'standings',
    inspectedClubTag: 'WE',
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (rel) => `./assets/em/${rel}`,
    ctx: {},
  };
  const standHtml = renderLeagueChronicleView(mockApp);
  assert.ok(standHtml.includes('data-act="inspect-club"') && standHtml.includes('🏪 自由市场') && standHtml.includes('🏛️ 退役名宿'));
  mockApp.leagueSubTab = 'free_agents';
  const faHtml = renderLeagueChronicleView(mockApp);
  assert.ok(faHtml.includes('全球自由市场') && faHtml.includes('🔥 传奇复出'));
  mockApp.leagueSubTab = 'retired';
  const retHtml = renderLeagueChronicleView(mockApp);
  assert.ok(retHtml.includes('退役名宿殿堂') && retHtml.includes('legend-invite-comeback') && retHtml.includes('legend-confirm-comeback'));

  const modalHtml = renderClubRosterModal(mockApp);
  assert.ok(modalHtml.includes('em-v3-club-modal') && modalHtml.includes('WE') && modalHtml.includes('首发五虎') && modalHtml.includes('主教练'));
});

test('BP-03(8): V3.0.5 Story-First 冬季转会拉扯 + 主教练权限边界 + AI 转会引擎 2.0（外援≤2/LCK纯韩/队魂忠诚/正文优先落锤）', () => {
  const w = createEraWorld({
    startSeason: 'S15',
    mode: 'coach',
    coachRoleOrigin: 'head_coach',
    worldlineMode: 'free',
    userClubTag: 'BLG',
    userName: 'BigWei',
    db,
    seasons,
    milestones,
    rookieClasses,
    regionalEraClubs,
    seed: 202599,
  });

  // 1) 外援红线 & LCK 纯韩校验 + 队魂忠诚识别
  const t1 = w.clubs.T1;
  assert.ok(t1, 'T1 must exist in S15');
  assert.equal(canClubSignPlayerByImportRule(w, t1, { nationality: 'CN', role: 'MID' }, 'MID'), false, 'LCK must reject non-KR import');
  assert.equal(canClubSignPlayerByImportRule(w, t1, { nationality: 'KR', role: 'MID' }, 'MID'), true, 'LCK accepts KR native');
  assert.equal(isFranchiseIconForClub({ id: 'Faker', ovr: 92 }, 'T1'), true);
  assert.equal(isFranchiseIconForClub({ id: 'Uzi', ovr: 93 }, 'RNG'), true);

  // 2) 开窗局势预览 + 主教练权限边界指令（无权直接花钱，须向当季经理汇报拉扯！）
  const targetFa = (w.freeAgents || []).map((k) => w.players[k]).find((p) => p && !p.retired && p.nationality === 'CN');
  assert.ok(targetFa, 'Should have a CN free agent for transfer preview test');
  const preview = prepareOffseasonMarketPreview(w, { db, rookieClasses, signKeys: [targetFa.key], releaseKeys: [] });
  assert.ok(preview && preview.biddingWars.length === 1 && preview.manager?.name);
  const negDir = compileOffseasonNegotiationDirective({ world: w, preview, signKeys: [targetFa.key], releaseKeys: [] });
  assert.ok(negDir.includes('[前端冬季转会期开窗与竞价局势') && negDir.includes('严守主教练权限铁律') && negDir.includes('无权直接拍板签字花钱'));

  // 3) 休赛期模态窗展示两步式拉扯按钮与权限提醒
  const offHtml = renderOffseasonModal({
    eraWorld: w,
    esportsDb: db,
    rookieClasses,
    showOffseasonModal: true,
    offseasonDraft: { signKeys: [targetFa.key], releaseKeys: [], storyOutcomes: { [targetFa.key]: 'SIGNED' }, search: '', result: null, directive: '' },
  });
  assert.ok(offHtml.includes('coach-send-offseason-negotiation') && offHtml.includes('offseason-cycle-outcome') && offHtml.includes('正文已促成'));

  // 4) 正文谈成结果 100% 最高优先落盘 + 演进后所有 AI 俱乐部严守外援 ≤ 2（LCK 0 外援）！
  const res = runOffseasonEvolution(w, {
    db,
    seasons,
    milestones,
    rookieClasses,
    coachWishlist: {
      signKeys: [targetFa.key],
      releaseKeys: [],
      storyOutcomes: { [targetFa.key]: 'SIGNED' },
    },
  });
  assert.equal(res.ok, true);
  assert.equal(w.players[targetFa.key].clubTag, 'BLG', 'Story-confirmed SIGNED target MUST join user club 100% deterministically');
  for (const club of Object.values(w.clubs)) {
    const impCnt = countClubStarterImports(w, club);
    if (club.region === 'LCK') {
      assert.equal(impCnt, 0, `LCK club ${club.tag} must have 0 non-KR imports, got ${impCnt}`);
    } else {
      assert.ok(impCnt <= 2, `Club ${club.tag} (${club.region}) must have <= 2 imports, got ${impCnt}`);
    }
  }
});

test('BP-05(1): 多帽自选兼任（含教练兼任选手 & 老板兼任主帅/选手）+ S1–S16 时代物价与工资帽 + 30秒自建俱乐部（顶替/扩军）', () => {
  // 1) 教练模式开启「兼任注册选手」：坐替补=coach_watch，排入首发=player_micro，退队=coach_watch
  const cw = createEraWorld({
    startSeason: 'S7',
    mode: 'coach',
    coachRoleOrigin: 'head_coach',
    worldlineMode: 'free',
    userClubTag: 'RNG',
    userName: 'FireFox',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 201705,
  });
  assert.equal(resolveMatchDayControlMode(cw), 'coach_watch');
  const regBench = toggleUserHat(cw, 'player', true, { ign: 'FireFox', role: 'MID', ovr: 84, putInStarter: false });
  assert.equal(regBench.ok, true);
  assert.equal(isUserStartingPlayer(cw), false);
  assert.equal(resolveMatchDayControlMode(cw), 'coach_watch', '教练兼任选手坐替补席时仍走台下观战');

  const regStart = registerUserAsPlayerOnRoster(cw, { ign: 'FireFox', role: 'MID', ovr: 84, putInStarter: true });
  assert.equal(regStart.isStarter, true);
  assert.equal(resolveMatchDayControlMode(cw), 'player_micro', '教练兼任选手排进首发5人时自动切入选手局内手操！');
  const cPerms = getIdentityPermissions(cw);
  assert.equal(cPerms.canPlayPlayerMatch, true);
  assert.equal(cPerms.canControlCoachBp, true);
  assert.ok(cPerms.jobTitle.includes('兼注册选手'));

  const aiCoachHat = buildEraWorldAiPromptBlock(cw);
  assert.ok(aiCoachHat.includes('兼任注册选手'));

  toggleUserHat(cw, 'player', false);
  assert.equal(resolveMatchDayControlMode(cw), 'coach_watch');

  // 2) S1–S16 时代物价缩放 + S13+ 工资帽/奢侈税/队魂 60% 减免
  const salS2 = estimateEraPlayerSalary(92, 2);
  const salS11 = estimateEraPlayerSalary(92, 11);
  assert.ok(salS2 < 100 && salS11 > 1200, `S2 (${salS2}) 应远低于 S11 (${salS11})，绝不时空通胀`);
  assert.equal(getEraEconomyProfile(7, 'auto').capEnabled, false);
  assert.equal(getEraEconomyProfile(15, 'auto').capEnabled, true);
  assert.equal(getEraEconomyProfile(7, 'always_on').capEnabled, true);
  assert.equal(getEraEconomyProfile(15, 'always_off').capEnabled, false);

  // 3) 自建俱乐部（买断顶替 + 扩军 +1 队 + 实时自定义皮肤）
  const ow = createEraWorld({
    startSeason: 'S15',
    mode: 'owner',
    worldlineMode: 'free',
    userClubTag: 'BLG',
    userName: '顾凛',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 202501,
  });
  initOwnerWorldState(ow, { identityType: 'owner', capitalBackground: 'tycoon', capPolicy: 'auto', concurrentCoach: false, db });
  assert.equal(resolveMatchDayControlMode(ow), 'vip_box', '纯老板雇专职主帅默认在 VIP 包厢观战');
  assert.equal(getIdentityPermissions(ow).canControlCoachBp, false, '未兼任主教练时不可手动BP');

  toggleUserHat(ow, 'coach', true);
  assert.equal(resolveMatchDayControlMode(ow), 'coach_watch', '老板开启兼任主教练后解锁 BP 与观战');
  assert.equal(getIdentityPermissions(ow).canControlCoachBp, true);
  assert.equal(computeClubPayrollAndCap(ow).coachPayroll, 0, '老板兼任主教练省下主教练年薪');

  // 买断顶替模式
  const lplCountBefore = Object.values(ow.clubs).filter((c) => c.region === 'LPL').length;
  const repRes = createCustomClubInWorld(ow, {
    name: '星耀电竞', tag: 'STAR', region: 'LPL', city: '深圳',
    primaryColor: '#f59e0b', secondaryColor: '#38bdf8', crestId: 'dragon', entryMode: 'replace', db,
  });
  assert.equal(repRes.ok, true);
  assert.equal(Object.values(ow.clubs).filter((c) => c.region === 'LPL').length, lplCountBefore, '顶替模式赛区总队数不变');
  const starTheme = resolveClubTheme('STAR', 2025, clubThemes, '', ow);
  assert.equal(starTheme.primary, '#f59e0b', '自建俱乐部自动接管终端专属配色皮肤');

  // 扩军 +1 队模式
  const expRes = createCustomClubInWorld(ow, {
    name: '天启电竞', tag: 'APEX', region: 'LPL', city: '成都',
    primaryColor: '#ec4899', secondaryColor: '#22d3ee', crestId: 'phoenix', entryMode: 'expand', db,
  });
  assert.equal(expRes.ok, true);
  assert.equal(Object.values(ow.clubs).filter((c) => c.region === 'LPL').length, lplCountBefore + 1, '扩军模式赛区总队数 +1 且保留原老队');
});

test('BP-05(2): 老板模式五收五支/赞助对赌/5人青训二队/115名帅雇解/跨队挖人/VIP快进周报/公关危机/老档转老板 + V3.0卡校验', () => {
  const ow = createEraWorld({
    startSeason: 'S15',
    mode: 'owner',
    worldlineMode: 'free',
    userClubTag: 'BLG',
    userName: '顾凛',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 202588,
  });
  initOwnerWorldState(ow, { identityType: 'owner', capitalBackground: 'industrial', capPolicy: 'auto', concurrentCoach: false, db });

  // 1) 现金流温度计 + 投资滑块 + 赞助签约（含正文+15%溢价）
  const cf0 = previewSeasonCashflow(ow);
  assert.ok(cf0 && cf0.expense.payroll > 0 && cf0.eco.capEnabled === true);
  const spOffer = ow.ownerState.sponsorOffers[0];
  assert.ok(spOffer, '应自动生成时代赞助邀约');
  const spRes = signSponsorDeal(ow, spOffer.id, { storyNegotiatedBonusPct: 0.15 });
  assert.equal(spRes.ok, true);
  assert.ok(spRes.upfront > 0 && spRes.sponsor.storyNegotiated === true);

  const invRes = updateClubInvestments(ow, { facilityTier: 'luxury', academyTier: 'elite', arenaTier: 'shared' });
  assert.equal(invRes.ok, true);
  assert.equal(ow.ownerState.academyTier, 'elite');

  // 2) 轻量 5 人二队青训：球探试训 -> 签入二队 -> 提拔一队（享自家青训工资帽减免） / 卖人造血
  const scRes = scoutAcademyProspects(ow, rookieClasses);
  assert.equal(scRes.ok, true);
  assert.ok(scRes.prospects.length >= 2);
  const s1 = signAcademyProspect(ow, scRes.prospects[0].id);
  const s2 = signAcademyProspect(ow, scRes.prospects[1].id);
  assert.equal(s1.ok, true);
  assert.equal(s2.ok, true);
  const promo = promoteAcademyPlayer(ow, s1.prospect.id);
  assert.equal(promo.ok, true);
  assert.equal(ow.players[promo.playerKey].isHomegrown, true, '自家青训提拔自动享受功勋减免');
  const cashBeforeSell = ow.ownerState.cash;
  const sold = sellAcademyPlayer(ow, s2.prospect.id);
  assert.equal(sold.ok, true);
  assert.ok(ow.ownerState.cash > cashBeforeSell, '青训卖人应回笼真实转会现金');

  // 3) 115 位真实名帅市场 + 雇解主帅 + 老板兼任转雇专职主帅后自动移交 BP 与双帅指挥权 + VIP 越权钦点首发
  toggleUserHat(ow, 'coach', true);
  assert.equal(getIdentityPermissions(ow).canControlCoachBp, true, '开启老板兼任主教练后应解锁 BP 权');
  assert.equal(resolveActiveClubCoach(ow).isUserCoach, true, '兼任期间我方主帅应是主角本人');
  const coaches = getAvailableCoachesForHire(ow, db);
  assert.ok(coaches.length >= 20, '应从全库检索出大批真实主教练');
  const hireRes = hireHeadCoach(ow, coaches[0]);
  assert.equal(hireRes.ok, true);
  assert.equal(hireRes.wasConcurrentCoach, true, '从老板兼任转雇专职主帅应标记 wasConcurrentCoach');
  assert.equal(ow.ownerState.hiredCoach.name, coaches[0].name);
  assert.equal(ow.meta.activeHats.coach, false, '聘请专职主教练后必须自动卸下老板兼任主教练帽子');
  assert.equal(getIdentityPermissions(ow).canControlCoachBp, false, '聘请专职主教练后老板不可亲自上台 BP');
  assert.equal(resolveMatchDayControlMode(ow), 'vip_box', '聘请专职主教练后必须切回 VIP 包厢观战');
  const activeCoachAfterHire = resolveActiveClubCoach(ow);
  assert.equal(activeCoachAfterHire.isVipBox, true, '赛场主教练解析应切换为 VIP 专职主帅');
  assert.equal(activeCoachAfterHire.name, coaches[0].name, '赛场主教练姓名必须为新聘主帅而非老板');
  // 模拟旧存档残留 activeHats.coach=true + coachMode='hired'：反序列化与权限器必须自动自愈
  ow.meta.activeHats.coach = true;
  assert.equal(getIdentityPermissions(ow).canControlCoachBp, false, '即使旧档残留 activeHats.coach=true，有专职主帅时权限器也应自动禁 BP');
  const healedLegacy = deserializeEraWorld(serializeEraWorld(ow));
  assert.equal(healedLegacy.meta.activeHats.coach, false, 'deserializeEraWorld 应自动自愈旧档残留的兼任主帅帽子');
  assert.equal(resolveActiveClubCoach(healedLegacy).isVipBox, true, '旧档重载后赛场主帅应仍为专职主帅');
  ow.meta.activeHats.coach = false;

  // 老板在已雇专职主帅的情况下：把自己排入首发 → 切 player_micro；再点退回替补 → 必须成功撤下并自动顶回原首发、切回 vip_box！
  const origAdc = ow.clubs.BLG.roster.ADC;
  const toStartRes = registerUserAsPlayerOnRoster(ow, { ign: '向天', role: 'ADC', ovr: 86, putInStarter: true });
  assert.equal(toStartRes.ok, true);
  assert.equal(toStartRes.isStarter, true, '排入首发后应为首发 ADC');
  assert.equal(ow.clubs.BLG.roster.ADC, '__user_player__');
  assert.equal(resolveMatchDayControlMode(ow), 'player_micro', '老板排入首发后应切换为亲自手操');
  const toBenchRes = registerUserAsPlayerOnRoster(ow, { ign: '向天', role: 'ADC', ovr: 86, putInStarter: false });
  assert.equal(toBenchRes.ok, true);
  assert.equal(toBenchRes.isStarter, false, '有专职主教练时老板也必须能一键退回替补');
  assert.notEqual(ow.clubs.BLG.roster.ADC, '__user_player__', '退回替补后不可继续滞留首发位');
  assert.equal(ow.clubs.BLG.roster.ADC, origAdc, '退回替补后应自动把原 ADC 顶回首发');
  assert.equal(ow.clubs.BLG.bench.includes('__user_player__'), true, '退回替补后本人应在替补席');
  assert.equal(resolveMatchDayControlMode(ow), 'vip_box', '退回替补后应立刻切回 VIP 包厢观战');
  toggleUserHat(ow, 'player', false);
  const sampleMatch = ow.schedule.find((m) => !m.played && m.isUserMatch);
  if (sampleMatch) {
    const duelAfterHire = evaluateCoachDuel({ world: ow, match: sampleMatch, db, gameNum: 1 });
    assert.equal(duelAfterHire.userCoachName, coaches[0].name, '双帅博弈必须用新聘主帅而非老板本人');
    assert.equal(duelAfterHire.userCoachIsHired, true, '双帅博弈应标记我方为专职雇佣主帅');
    const vipDir = compileCoachMatchDirective({
      world: ow,
      match: sampleMatch,
      winnerTag: 'BLG',
      scoreText: '2:0',
    });
    assert.match(vipDir, /前端老板 VIP 包厢观战赛后战报/, 'VIP 包厢赛后战报应使用老板观战视角');
    assert.ok(vipDir.includes(coaches[0].name), 'VIP 包厢赛后战报应注明在任专职主教练姓名');
  }
  const benchKey = ow.clubs.BLG.bench[0];
  assert.ok(benchKey);
  const ovrRes = ownerForceStarterOverride(ow, benchKey);
  assert.equal(ovrRes.ok, true);
  assert.ok(ovrRes.trustDrop > 0, '老板越权钦点首发应扣减主教练信任度');

  // 4) 跨队挖角买断 + 借贷/股权融资 + 突发公关危机
  const rivalClub = Object.values(ow.clubs).find((c) => c.region === 'LPL' && c.tag !== 'BLG');
  const rivalKey = rivalClub.roster.MID;
  const poachRes = poachOrSignPlayerAsOwner(ow, rivalKey);
  assert.equal(poachRes.ok, true);
  assert.equal(ow.players[rivalKey].clubTag, 'BLG');

  const loanRes = takeBridgeLoan(ow, 500);
  assert.equal(loanRes.ok, true);
  const eqRes = raiseEquityFinancing(ow);
  assert.equal(eqRes.ok, true);
  assert.equal(ow.ownerState.equityPct, 85);

  ow.clubs.BLG.streak = -3;
  const crisis = checkAndSpawnPrCrisis(ow);
  assert.ok(crisis && crisis.type === 'TRUCK_PROTEST');
  const prRes = resolvePrCrisis(ow, crisis.id, 'story');
  assert.equal(prRes.ok, true);

  // 5) 剧情指令编译 + 纯老板快进普通场周报 + 年度财务大结算
  const bizDir = compileOwnerBusinessDirective({ world: ow, actionType: 'OFFDAY_SOCIAL', payload: { sceneLabel: 'VIP包厢招待' } });
  assert.ok(bizDir.includes('VIP包厢招待') && bizDir.includes('私生活'));
  const skipRes = simulateOwnerOrdinaryMatches(ow, { maxSkip: 2 });
  assert.equal(skipRes.ok, true);
  const digestDir = compileOwnerWeeklyDigestDirective({ world: ow, skipResult: skipRes });
  assert.ok(digestDir.includes('阶段赛况与经营周报'));

  const settled = settleOwnerSeasonFinance(ow);
  assert.ok(settled && typeof settled.endingCash === 'number');

  // 6) 老板终端 UI 渲染 + 老档选手转老板 + V3.0 角色卡老板/教练兼任表单校验
  const mockApp = {
    eraWorld: ow,
    ctx: { identityMode: 'owner', ign: '顾凛' },
    config: { seasonId: 'S15', blueTeamTag: 'BLG' },
    seasons,
    esportsDb: db,
    eraMilestones: milestones,
    rookieClasses,
    clubThemes,
    phoneSubTab: 'profile',
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (p) => `assets/em/${p}`,
  };
  const ownerHomeHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(ownerHomeHtml.includes('现金流温度计') && ownerHomeHtml.includes('多身份自选兼任') && ownerHomeHtml.includes('商务酒局'));
  mockApp.phoneSubTab = 'club';
  const ownerClubHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(ownerClubHtml.includes('教练组人事大权') && ownerClubHtml.includes('轻量二队 / 青训营'));

  const oldPlayerWorld = createEraWorld({
    startSeason: 'S14', mode: 'player', userClubTag: 'BLG', userName: '星辰',
    familyBackground: 'tycoon', db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 1234,
  });
  const blockedLoanRes = transitionToOwnerMode(oldPlayerWorld, { action: 'acquire', targetClubTag: 'BLG', allowFinanceGap: true, db });
  assert.equal(blockedLoanRes.ok, false, '选手严禁靠个人贷款 0 首付买俱乐部');
  assert.equal(blockedLoanRes.reason, 'INSUFFICIENT_WEALTH');
  oldPlayerWorld.userCareer.personalWealth = estimateClubAcquisitionPrice(oldPlayerWorld, 'BLG', { action: 'acquire' }).totalPrice + 500;
  const transRes = transitionToOwnerMode(oldPlayerWorld, { action: 'acquire', targetClubTag: 'BLG', db });
  assert.equal(transRes.ok, true);
  assert.equal(oldPlayerWorld.meta.mode, 'owner');

  const v3CardPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../英雄联盟电竞之路V3.0.json');
  if (fs.existsSync(v3CardPath)) {
    const v3Card = JSON.parse(fs.readFileSync(v3CardPath, 'utf8'));
    const d = v3Card.data || v3Card;
    const openRx = (d.extensions?.regex_scripts || []).find((r) => /开场白/.test(r.scriptName || ''));
    assert.ok(openRx?.replaceString.includes('c_hat_player'), 'V3.0 教练开局页必须包含「兼任选手」开关');
    assert.ok(openRx?.replaceString.includes('v3-owner-submit-btn') && openRx?.replaceString.includes('o_hat_coach') && openRx?.replaceString.includes('o_ntl'), 'V3.0 角色卡必须包含完整老板/经理三段式开局表单');
    const zodScript = (d.extensions?.tavern_helper?.scripts || []).find((s) => /mvu_zod/.test(s.name || ''));
    assert.ok(zodScript?.content.includes('老板信息:') && zodScript?.content.includes('兼任选手:'), 'V3.0 mvu_zod 必须包含老板信息与兼任选手字段');
  }
});

test('BP-05(3): 仅开放 LPL/LCK 赛季联动下拉 + 老板6维11词条全实效 + 前职业背景100%股权与兼任高属性门禁', () => {
  // 1) S1–S16 仅开放 LPL/LCK，按赛季+赛区精准过滤且去重
  const s7Lpl = getPlayableClubsForSeasonRegion('S7', 'LPL', seasons, regionalEraClubs, db).map((c) => c.tag);
  const s7Lck = getPlayableClubsForSeasonRegion('S7', 'LCK', seasons, regionalEraClubs, db).map((c) => c.tag);
  assert.ok(s7Lpl.includes('RNG') && s7Lpl.includes('DAN') && !s7Lpl.includes('SKT') && !s7Lpl.includes('BLG'), '2017 LPL 仅含当年 LPL 队');
  assert.ok(s7Lck.includes('SKT') && s7Lck.includes('SSG') && !s7Lck.includes('RNG'), '2017 LCK 仅含当年 LCK 队');
  assert.equal(getPlayableClubsForSeasonRegion('S1', 'LCK', seasons, regionalEraClubs, db).length, 0, 'S1 尚未成立 LCK');

  // 2) 全 4 资本背景初始股权一律 100%，grassroots 已替换为 ex_pro
  assert.ok(OWNER_CAPITAL_BACKGROUNDS.ex_pro && !OWNER_CAPITAL_BACKGROUNDS.grassroots);
  for (const bg of Object.values(OWNER_CAPITAL_BACKGROUNDS)) {
    assert.equal(bg.equityPct, 100, `背景 ${bg.id} 初始股权必须为 100%`);
  }

  // 3) 前职业背景才可给兼任高属性（教练模式 & 老板模式双校验）
  const cNonPro = createEraWorld({
    startSeason: 'S15', mode: 'coach', coachRoleOrigin: 'analyst', userClubTag: 'BLG', userName: '分析师',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 3001,
  });
  assert.equal(hasExProBackground(cNonPro), false);
  const rNonPro = registerUserAsPlayerOnRoster(cNonPro, { ign: '分析师', role: 'MID', ovr: 95 });
  assert.ok(rNonPro.ovr <= 74, `非前职业教练兼任选手应被上限卡在 ≤74，实际 ${rNonPro.ovr}`);

  const cExPro = createEraWorld({
    startSeason: 'S15', mode: 'coach', coachRoleOrigin: 'ex_pro_coach', userClubTag: 'BLG', userName: '前职业名宿',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 3002,
  });
  assert.equal(hasExProBackground(cExPro), true);
  const rExPro = registerUserAsPlayerOnRoster(cExPro, { ign: '前职业名宿', role: 'MID', ovr: 90 });
  assert.equal(rExPro.ovr, 90, '前职业转型教练兼任选手解锁高属性上限 92');

  // 老板模式：非前职业背景兼任主教练受限 75、兼任选手受限 72；前职业创业背景双双解锁 92！
  const oTycoon = createEraWorld({
    startSeason: 'S15', mode: 'owner', userClubTag: 'BLG', userName: '富二代',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 3003,
  });
  initOwnerWorldState(oTycoon, {
    identityType: 'owner', capitalBackground: 'tycoon',
    concurrentCoach: true, concurrentCoachAttributes: { draft: 95, macro: 95, adapt: 95, morale: 95, scouting: 95, composure: 95 },
    concurrentPlayer: true, concurrentPlayerOvr: 94, db,
  });
  assert.equal(oTycoon.ownerState.equityPct, 100);
  assert.ok(oTycoon.userCoach.attributes.draft <= 75, '非前职业老板兼任主教练六维必须 ≤75');
  assert.ok(oTycoon.players.__user_player__.ovr <= 72, '非前职业老板兼任选手 OVR 必须 ≤72');

  const oExPro = createEraWorld({
    startSeason: 'S15', mode: 'owner', userClubTag: 'BLG', userName: '名宿老板',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 3004,
  });
  initOwnerWorldState(oExPro, {
    identityType: 'owner', capitalBackground: 'ex_pro',
    ownerAttributes: { commerce: 90, negotiation: 92, scouting: 90, prestige: 90, pr: 90, capital: 90 },
    ownerAdvantages: ['tycoon_aura'],
    ownerWeaknesses: ['micromanager'],
    concurrentCoach: true, concurrentCoachAttributes: { draft: 90, macro: 89, adapt: 91, morale: 92, scouting: 88, composure: 89 },
    concurrentPlayer: true, concurrentPlayerOvr: 90, db,
  });
  assert.equal(oExPro.ownerState.equityPct, 100);
  assert.equal(oExPro.userCoach.attributes.draft, 90, '前职业背景老板兼任主教练解锁高属性');
  assert.equal(oExPro.players.__user_player__.ovr, 90, '前职业背景老板兼任选手解锁高属性');

  // 4) 老板 6 维（谈判/资本/公关/威望）+ tycoon_aura / micromanager 真实数值生效校验
  const loanHighCap = takeBridgeLoan(oExPro, 500);
  assert.ok(loanHighCap.rate < 0.16, `高资本手腕(90)应显著降低过桥贷利率，实际 ${loanHighCap.rate}`);
  const v3CardPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../英雄联盟电竞之路V3.0.json');
  if (fs.existsSync(v3CardPath)) {
    const v3Card = JSON.parse(fs.readFileSync(v3CardPath, 'utf8'));
    const openRx = ((v3Card.data || v3Card).extensions?.regex_scripts || []).find((r) => /开场白/.test(r.scriptName || ''));
    const h = openRx?.replaceString || '';
    assert.ok(h.includes('<select id="p_team">') && h.includes('<select id="c_team">') && h.includes('<select id="o_team">'), '三模式俱乐部均须为联动下拉菜单');
    assert.ok(h.includes('value="ex_pro_coach"') && h.includes('value="ex_pro"') && h.includes('o_hat_coach_box') && h.includes('c_hat_player_cap_tip'), 'V3.0 开局页须含前职业出身与兼任定位卡');
    assert.ok(h.includes('o_hat_c_preset') && h.includes('o_hat_c_budget_lbl') && h.includes('c_hat_p_budget_lbl') && h.includes('o_hat_p_budget_lbl'), '所有兼任岗位均须含模板预算与实时点数');
    assert.ok(h.includes('syncPresetOptionsDisabled') && h.includes('BP 博弈额外加成') && h.includes('局间休息室安抚心态恢复翻倍'), '兼任高档位须支持 disabled 灰锁且词条须显示具体效果');
    assert.ok(h.includes('value="NONE" selected>无（联盟特批扩军新增席位') && h.includes('v3-owner-pts-label') && h.includes('blockedTraits'), '扩军须锁定接手目标为无，且老板六维与词条须受资本背景约束');
    assert.ok(!h.includes('<option value="gm">') && h.includes('updateConcurrentWeightsUI') && h.includes('djzl_coach_presets_v1') && h.includes('djzl_owner_presets_v1') && h.includes('v3-family-wrap'), '已删经理模式、兼任十维展示分路权重、教练老板支持存档且老板页隐藏家境');
  }

  // 5) 确认：收购现役俱乐部完整保留原队首发与替补，不需要重新买人
  const acqW = createEraWorld({
    startSeason: 'S7', mode: 'owner', userClubTag: 'RNG', userName: '收购老板',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 3009,
  });
  const origRngStarters = { ...acqW.clubs.RNG.roster };
  initOwnerWorldState(acqW, { identityType: 'owner', capitalBackground: 'tycoon', db });
  assert.deepEqual(acqW.clubs.RNG.roster, origRngStarters, '收购现役俱乐部必须完整保留原有首发名单');
});

test('BP-05(4): 全模式模拟1场/一键模拟X场 + 期间收支与成长结算 + 弹发正文AI弹窗 + 开局页自动同步扩展动态世界', () => {
  // 1) 老板模式批量模拟 3 场：结算阶段收入/支出/舆情/战绩 + 编译阶段战报 + 弹窗渲染
  const ow = createEraWorld({
    startSeason: 'S15', mode: 'owner', userClubTag: 'BLG', userName: '顾凛',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 4001,
  });
  initOwnerWorldState(ow, { identityType: 'owner', capitalBackground: 'tycoon', db });
  const cashBefore = ow.ownerState.cash;
  const bRes = simulateMatchesBatch(ow, { count: 3, stopOnKeyMatch: false });
  assert.equal(bRes.ok, true);
  assert.equal(bRes.playedMatches.length, 3, '应准确模拟 3 场主队比赛');
  assert.ok(bRes.settlement.periodIncome > 0 && bRes.settlement.periodExpense > 0, '老板模式必须结算期间收入与支出');
  assert.equal(ow.ownerState.cash, cashBefore + bRes.settlement.netCashDelta, '现金余额变动必须与净现金流完全一致');
  const dir = compileBatchSimDigestDirective({ world: ow, batchResult: bRes });
  assert.ok(dir.includes('[前端阶段快速模拟战报') && dir.includes('期间俱乐部财务结算') && dir.includes('模拟赛果清单'));

  const mockApp = {
    eraWorld: ow,
    ctx: { identityMode: 'owner', ign: '顾凛' },
    config: { seasonId: 'S15', blueTeamTag: 'BLG' },
    seasons, esportsDb: db, eraMilestones: milestones, rookieClasses, clubThemes,
    phoneSubTab: 'profile',
    batchSimCount: 3,
    batchSimStopOnKey: true,
    simBatchModal: { result: bRes, directive: dir },
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (p) => `assets/em/${p}`,
  };
  const homeHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(homeHtml.includes('一键模拟 X 场') && homeHtml.includes('模拟下 1 场') && homeHtml.includes('阶段模拟结算') && homeHtml.includes('发送给酒馆正文 AI 演绎'));

  // 2) 教练模式模拟 2 场：结算个人薪资奖金 + 执教战绩/声望/信任
  const cw = createEraWorld({
    startSeason: 'S15', mode: 'coach', coachRoleOrigin: 'ex_pro_coach', userClubTag: 'TES', userName: '名帅',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 4002,
  });
  const wealthBefore = cw.userCareer.personalWealth;
  const cRes = simulateMatchesBatch(cw, { count: 2, stopOnKeyMatch: false });
  assert.equal(cRes.ok, true);
  assert.equal(cRes.playedMatches.length, 2);
  assert.ok(cRes.settlement.personalIncome > 0 && cw.userCareer.personalWealth > wealthBefore, '教练模式模拟必须结算期间薪资与赢球奖金');
  assert.equal(cw.userCoach.careerWins + cw.userCoach.careerLosses, 2);

  // 3) 校验 V3.0 开局页三模式全部接入 pushOpeningToExtension 自动同步扩展
  const v3CardPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../英雄联盟电竞之路V3.0.json');
  if (fs.existsSync(v3CardPath)) {
    const v3Card = JSON.parse(fs.readFileSync(v3CardPath, 'utf8'));
    const openRx = ((v3Card.data || v3Card).extensions?.regex_scripts || []).find((r) => /开场白/.test(r.scriptName || ''));
    const h = openRx?.replaceString || '';
    assert.ok(
      h.includes('function pushOpeningToExtension(') &&
      h.includes("mode:'player',season:getFormSeason()") &&
      h.includes("mode:'coach',season:season") &&
      h.includes("mode:'owner',season:season") &&
      h.includes('自建俱乐部:isCustom'),
      'V3.0 开局页选手/教练/老板三模式提交均须自动同步扩展动态世界（含自建扩军 MVU 字段）'
    );
  }

  // 4) 回归校验：自建 + 扩军 +1 队必须独立建队且默认空阵、绝不自动塞路人或串用 RNG 赛程！
  const expW = createEraWorld({
    startSeason: 'S7', mode: 'owner', userClubTag: 'RNG', userName: '星耀老板',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 4009,
  });
  const origRngRoster = Object.values(expW.clubs.RNG.roster);
  createCustomClubInWorld(expW, {
    name: '星耀电竞俱乐部', tag: 'STAR', region: 'LPL', city: '上海', entryMode: 'expand', db,
  });
  initOwnerWorldState(expW, { identityType: 'owner', capitalBackground: 'tycoon', db });
  assert.equal(expW.meta.userClubTag, 'STAR');
  assert.ok(expW.clubs.STAR && expW.clubs.RNG, '扩军后新队 STAR 与原队 RNG 必须并存');
  assert.equal(getClubRosterMissingRoles(expW, 'STAR').length, 5, '自建扩军新队默认 5 个首发位全部留空，交由老板亲自组队！');
  const blockedSim = simulateMatchesBatch(expW, { count: 1 });
  assert.equal(blockedSim.ok, false);
  assert.equal(blockedSim.reason, 'INCOMPLETE_ROSTER', '首发未凑齐 5 人时禁止开赛或模拟');
  const emFill = fillCustomClubEmergencyRoster(expW);
  assert.equal(emFill.ok, true);
  assert.equal(getClubRosterMissingRoles(expW, 'STAR').length, 0, '手动点击应急凑队后方才补齐 5 人');
  const starRoster = Object.values(expW.clubs.STAR.roster);
  assert.ok(starRoster.every((pk) => !origRngRoster.includes(pk)), '扩军新队选手绝不能串用 RNG 原首发选手！');
  const userMatches = expW.schedule.filter((m) => m.isUserMatch);
  assert.ok(userMatches.length > 0 && userMatches.every((m) => m.blueTag === 'STAR' || m.redTag === 'STAR'), '扩军后全部 isUserMatch 必须属于 STAR，不得残留 RNG 赛程！');
});

test('BP-05(5): 真机7项反馈回归（自建空阵签约自动补首发/多帽只读禁改分/公私账分离与互转/基建标价与剧情指令/真实品牌赞助防冲突+多年长约/转型与赛程排版）', () => {
  // 1) 自建空阵 + 自由市场签人直接补入空缺首发位 + 老板真实私账远高于 18 万
  const w = createEraWorld({
    startSeason: 'S8', mode: 'owner', userClubTag: 'RNG', userName: '向天',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 5001,
  });
  createCustomClubInWorld(w, {
    name: '星耀电竞俱乐部', tag: 'STAR', region: 'LPL', city: '上海', entryMode: 'expand', db,
  });
  initOwnerWorldState(w, {
    identityType: 'owner', capitalBackground: 'ex_pro', concurrentCoach: true, concurrentPlayer: true,
    concurrentPlayerRole: 'ADC', concurrentPlayerOvr: 81, db,
  });
  assert.ok(w.userCareer.personalWealth >= 400, `S8 前职业老板私账应合理缩放（绝非 18 万），实际 ${w.userCareer.personalWealth}`);
  assert.equal(w.players.__user_player__.ovr, 81, '兼任选手评分必须精确按传入值锁定，不误跳 86');
  assert.equal(getClubRosterMissingRoles(w, 'STAR').length, 5, '未排首发前，自建新队首发 5 位仍为空');

  // 签约一名自由人应自动补入对应分路首发而非丢替补席
  const faKey = w.freeAgents.find((k) => w.players[k]?.role === 'MID');
  assert.ok(faKey);
  const signFa = poachOrSignPlayerAsOwner(w, faKey);
  assert.equal(signFa.ok, true);
  assert.equal(w.clubs.STAR.roster.MID, faKey, '空缺首发位签入同位置球员应直接进入首发！');

  // 2) 老板私账免息注资进公账 & 股东分红提现至私账
  const clubCash0 = w.ownerState.cash;
  const personal0 = w.userCareer.personalWealth;
  const inj = injectPersonalCashToClub(w, 200);
  assert.equal(inj.ok, true);
  assert.equal(w.ownerState.cash, clubCash0 + 200);
  assert.equal(w.userCareer.personalWealth, personal0 - 200);
  const div = withdrawOwnerDividend(w, 100);
  assert.equal(div.ok, true);
  assert.equal(w.ownerState.cash, clubCash0 + 100);
  assert.equal(w.userCareer.personalWealth, personal0 - 100);

  // 3) 基建投资标价预览 + 升级返回完整变更 + INFRA_UPGRADE 剧情指令
  const invPrev = getClubInvestmentCostPreview(w);
  assert.ok(invPrev.facility.every((x) => typeof x.seasonalUpkeep === 'number' && x.seasonalUpkeep > 0));
  const luxPrev = invPrev.facility.find((x) => x.id === 'luxury');
  assert.ok(luxPrev.upfrontCost > 0, '升级江景豪宅必须显示前期首付支出');
  const invChange = updateClubInvestments(w, { facilityTier: 'luxury' });
  assert.equal(invChange.ok, true);
  assert.equal(invChange.changed, true);
  assert.equal(invChange.upfrontCost, luxPrev.upfrontCost);
  const infraDir = compileOwnerBusinessDirective({ world: w, actionType: 'INFRA_UPGRADE', payload: invChange });
  assert.ok(infraDir.includes('[前端俱乐部基建投资变动') && infraDir.includes(invChange.nextLabel) && infraDir.includes(`${invChange.upfrontCost} 万`));

  // 4) 真实品牌赞助池（>=40 家真实品牌）+ 历史独家签约避让（S8 RNG 签了奔驰/虎牙/罗技，STAR 报价里绝不重复出现！）+ 3 年长约跨赛季延续！
  assert.ok(REAL_ESPORTS_SPONSORS.length >= 40, `真实品牌池应 >=40 家，实际 ${REAL_ESPORTS_SPONSORS.length}`);
  const bindings = w.leagueSponsorBindings || buildLeagueSponsorBindings(w);
  assert.equal(bindings.mercedes, 'RNG', 'S8 奔驰已被 RNG 独家签走');
  assert.equal(bindings.huya, 'RNG', 'S8 虎牙已被 RNG 独家签走');
  const offerIds = (w.ownerState.sponsorOffers || []).map((o) => o.brandId);
  assert.ok(offerIds.length >= 3, '应随机刷出至少 3 个真实空闲品牌');
  for (const oid of offerIds) {
    assert.ok(!bindings[oid], `已被其他战队签约的品牌 ${oid} 绝不能出现在我方报价池！`);
  }
  const pickedOffer = w.ownerState.sponsorOffers[0];
  const signed3y = signSponsorDeal(w, pickedOffer.id, { years: 3, storyNegotiatedBonusPct: 0.1 });
  assert.equal(signed3y.ok, true);
  assert.equal(signed3y.sponsor.totalYears, 3);
  assert.equal(signed3y.sponsor.yearsLeft, 3);

  // 跨赛季财务大结算后，3 年期合约应剩余 2 年继续生效，且绝不再出现在下赛季新报价池中！
  settleOwnerSeasonFinance(w);
  const kept = w.ownerState.sponsors.find((s) => s.brandId === pickedOffer.brandId);
  assert.ok(kept && kept.yearsLeft === 2, '多年期赞助合约跨赛季后应减 1 年并继续生效！');
  assert.ok(!(w.ownerState.sponsorOffers || []).some((o) => o.brandId === pickedOffer.brandId), '已签在手的品牌不得重复出现在下季新报价中');

  // 5) 终端 UI 校验：无兼任作弊改分输入框、赛程单行类、转型页不再显示资产进度与自建按钮、赞助合约区与基建支出可见
  const mockApp = {
    eraWorld: w,
    ctx: { identityMode: 'owner', ign: '向天' },
    config: { seasonId: 'S8', blueTeamTag: 'STAR' },
    seasons, esportsDb: db, eraMilestones: milestones, rookieClasses, clubThemes,
    phoneSubTab: 'profile',
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (p) => `assets/em/${p}`,
  };
  const profHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(!profHtml.includes('id="em-hat-p-ovr"') && !profHtml.includes('id="em-hat-p-role"'), '多帽兼任卡严禁出现可手动篡改评分与位置的输入框');
  assert.ok(profHtml.includes('俱乐部公账') && profHtml.includes('老板私账') && profHtml.includes('生效中的品牌赞助合约') && profHtml.includes('余 2/3 年'));
  assert.ok(profHtml.includes('首发阵容尚未凑齐') && profHtml.includes('em-v3-invest-cost'));

  mockApp.phoneSubTab = 'schedule';
  const schedHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(schedHtml.includes('em-v3-sched-matchup'), '赛程对阵应使用单行不换行样式类');

  mockApp.phoneSubTab = 'career';
  const careerHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(careerHtml.includes('俱乐部控股与私账 / 公账调度') && !careerHtml.includes('个人资产进度') && !careerHtml.includes('30 秒自建全新俱乐部') && !careerHtml.includes('**'), '老板进入转型页不得再显示资产进度、自建按钮或原始 ** 符号');
});

test('BP-05(6): 真机3项深度优化（120名帅真实差异六维+筛选排序/教练与老板属性成长与潜力上限突破/青训零重复+首季5次分位置试训3人+排除别队二队已签新秀）', () => {
  // 1) 名帅招聘市场：读取真实 coachStats（绝不再全员 76/76/75/75/74/75 一模一样），且排除当年现役选手！
  const w7 = createEraWorld({
    startSeason: 'S7', mode: 'owner', userClubTag: 'RNG', userName: '向天',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 6001,
  });
  createCustomClubInWorld(w7, {
    name: '星耀电竞俱乐部', tag: 'STAR', region: 'LPL', city: '上海', entryMode: 'expand', db,
  });
  initOwnerWorldState(w7, { identityType: 'owner', capitalBackground: 'ex_pro', concurrentCoach: false, db });

  const coaches = getAvailableCoachesForHire(w7, db);
  assert.ok(coaches.length >= 40, `2017 年应有至少 40 名非现役真实教练可选，实际 ${coaches.length}`);
  const uniqueAvg = new Set(coaches.map((c) => c.avgRating));
  const uniqueDraft = new Set(coaches.map((c) => c.attributes.draft));
  assert.ok(uniqueAvg.size >= 8 && uniqueDraft.size >= 8, `教练属性必须有真实差异，不可全员 75（当前 avg 种类 ${uniqueAvg.size}，draft 种类 ${uniqueDraft.size}）`);
  const regions = new Set(coaches.map((c) => c.region));
  assert.ok(regions.has('LPL') && regions.has('LCK'), '名帅市场应包含 LPL 与 LCK 赛区分类标签');
  // S7 仍在 KT 打辅助的 Mata 不可被雇佣为主教练
  assert.equal(coaches.some((c) => c.name.toLowerCase() === 'mata'), false, 'S7 现役选手 Mata 不得出现在教练招聘市场！');

  // 2) 教练与老板属性成长 + 能力上限 + 冠军荣誉加帽 + 8周瓶颈突破（100% 对齐原卡 [选手]成长与衰退 规则！）
  assert.equal(calcGrowthDiminishing(60), 1.0);
  assert.ok(Math.abs(calcGrowthDiminishing(85) - 0.5) < 0.001);
  assert.equal(calcGrowthDiminishing(105), 0.15);

  const osG = ensureOwnerGrowthState(w7);
  assert.ok(osG.attrCaps && osG.attrCaps.commerce >= 90 && osG.breakthroughsUsed === 0);
  // 周专注成长遵循边际递减公式
  setIdentityGrowthFocus(w7, { target: 'owner', focusAttr: 'commerce' });
  const oldComm = w7.ownerState.attributes.commerce;
  applyWeeklyIdentityGrowth(w7, { target: 'owner', weeks: 2 });
  assert.ok(w7.ownerState.attributes.commerce > oldComm && w7.ownerState.attributes.commerce - oldComm < 1.0, '周专注成长应为小步边际递减累积，绝不一键暴涨');

  // 瓶颈突破严格门禁：未满 8 周不可触发；满 8 周且累计 Δ<0.4 且 ≥72 才可判定（概率 20%–40%），失败无惩罚，成功该维 +2~3 且上限 +2、生涯计数 +1！
  assert.equal(getIdentityBreakthroughStatus(w7, { target: 'owner' }).eligible, false, '未专注满 8 周不可触发瓶颈突破');
  w7.ownerState.focusStreakWeeks = 8;
  w7.ownerState.focusWindowDelta = 0.25;
  const btStatus = getIdentityBreakthroughStatus(w7, { target: 'owner' });
  assert.equal(btStatus.eligible, true);
  assert.ok(btStatus.probability >= 0.2 && btStatus.probability <= 0.4, '突破概率必须严格控制在 20%–40%');
  const capBeforeBt = w7.ownerState.attrCaps.commerce;
  const failBt = attemptIdentityBreakthrough(w7, { target: 'owner', rngOverride: () => 0.99 });
  assert.equal(failBt.ok, true);
  assert.equal(failBt.succeeded, false, '掷骰未过应失败无惩罚');
  assert.equal(w7.ownerState.attrCaps.commerce, capBeforeBt, '突破失败不得扣属性也不涨上限');
  // 再次满足 8 周瓶颈并成功破境
  w7.ownerState.focusStreakWeeks = 8;
  w7.ownerState.focusWindowDelta = 0.2;
  const winBt = attemptIdentityBreakthrough(w7, { target: 'owner', rngOverride: () => 0.05 });
  assert.equal(winBt.ok, true);
  assert.equal(winBt.succeeded, true);
  assert.equal(w7.ownerState.attrCaps.commerce, capBeforeBt + 2, '瓶颈突破成功仅该维上限 +2');
  assert.equal(w7.ownerState.breakthroughsUsed, 1);

  // 荣誉通道（主渠道）：S 赛夺冠全六维上限 +2，亚军只加小额当前值不加上限！
  const cw = createEraWorld({
    startSeason: 'S15', mode: 'coach', coachRoleOrigin: 'analyst', userClubTag: 'TES', userName: '林深',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 6002,
  });
  const ucG = ensureCoachGrowthState(cw);
  const oldDraftCap = ucG.attrCaps.draft;
  const runUp = grantIdentityHonorGrowth(cw, { target: 'coach', honorType: 'runner_up' });
  assert.equal(runUp.ok, true);
  assert.equal(cw.userCoach.attrCaps.draft, oldDraftCap, '亚军不得提升能力上限');
  const worldsWin = grantIdentityHonorGrowth(cw, { target: 'coach', honorType: 'worlds_title' });
  assert.equal(worldsWin.ok, true);
  assert.equal(cw.userCoach.attrCaps.draft, oldDraftCap + 2, 'S赛夺冠应令全六维能力上限 +2');
  const matchG = applyCoachMatchGrowth(cw, { won: true, isPlayoffs: true, wonCoachDuel: true });
  assert.ok(matchG.dayTotal > 0 && matchG.dayTotal <= 2.0, '赛后当场结算单日总增长不得超过 2.0 硬约束');
  // 舒适区固化：连续 ≥3 季留守单一环境触发应变 -0.3
  cw.userCoach.sameClubSeasons = 3;
  const adaptBeforeDecline = cw.userCoach.attributes.adapt;
  applySeasonIdentityDecline(cw);
  assert.ok(cw.userCoach.attributes.adapt < adaptBeforeDecline, '舒适区固化应触发 -0.3/季轻微下滑');

  // 3) 青训球探试训：首季 5 次、可选位置、每次 3 人、零重复、屏蔽别队青训/二队已签新秀！
  const quota0 = getAcademyScoutQuota(w7);
  assert.equal(quota0.max, 5, '首季青训球探试训次数必须为 5 次以覆盖五路空缺');
  assert.equal(quota0.remaining, 5);

  const bindings = buildLeagueAcademyBindings(w7, rookieClasses, db);
  assert.ok(Object.keys(bindings).length >= 5, `应自动锁定已在别队青训/二队效力的历史新秀（当前 ${Object.keys(bindings).length} 人）`);
  // 2017 年 IG 仍在役，JackeyLove 属 IG 梯队；WE 仍在役，MISSING 属 WE 青训，不应作为无主青训白捡
  assert.ok(bindings.jackeylove, 'S7 JackeyLove 已被 IG 锁定，不得作为无主青训白捡');

  const seenAllIgns = new Set();
  const targetRoles = ['TOP', 'JUG', 'MID', 'ADC', 'SUP'];
  for (let i = 0; i < 5; i++) {
    const lane = targetRoles[i];
    const r = scoutAcademyProspects(w7, rookieClasses, { role: lane, db });
    assert.equal(r.ok, true, `第 ${i + 1} 次试训 (${lane}) 应成功`);
    assert.equal(r.prospects.length, 3, `每次试训必须返回 3 名候选人（当前 ${r.prospects.length}）`);
    for (const p of r.prospects) {
      assert.equal(p.role, lane, `指定试训 ${lane} 时，3 名候选人必须全部是 ${lane} 位`);
      const low = p.ign.toLowerCase();
      assert.equal(seenAllIgns.has(low), false, `绝对禁止重复刷出相同青训候选人：${p.ign}`);
      assert.equal(Boolean(bindings[String(p.key || '').toLowerCase()]), false, `被别队青训锁定的新秀 ${p.ign} 不得出现`);
      seenAllIgns.add(low);
    }
    // 签约第 1 名进二队，确认后续试训绝不再刷出已签选手！
    const signR = signAcademyProspect(w7, r.prospects[0].id);
    assert.equal(signR.ok, true);
  }
  // 第 6 次试训必须被次数上限拦截！
  const sixth = scoutAcademyProspects(w7, rookieClasses, { role: 'MID', db });
  assert.equal(sixth.ok, false);
  assert.equal(sixth.reason, 'QUOTA_EXHAUSTED', '首季用完 5 次试训后必须提示次数用完');

  // 4) UI 校验：教练市场含筛选与排序按钮；个人页含潜力上限与进修突破按钮；战队青训区含位置选择器与剩余次数
  const mockApp = {
    eraWorld: w7,
    ctx: { identityMode: 'owner', ign: '向天' },
    config: { seasonId: 'S7', blueTeamTag: 'STAR' },
    seasons, esportsDb: db, eraMilestones: milestones, rookieClasses, clubThemes,
    phoneSubTab: 'profile',
    showCoachHireModal: true,
    coachMarketRegion: 'ALL',
    coachMarketTier: 'ALL',
    coachMarketSort: 'avg',
    academyScoutRole: 'TOP',
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (p) => `assets/em/${p}`,
  };
  const profHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(profHtml.includes('老板六维经营能力与能力上限') && profHtml.includes('对齐原卡选手规则') && profHtml.includes('identity-try-breakthrough') && profHtml.includes('coach-market-region') && profHtml.includes('coach-market-sort'));
  mockApp.phoneSubTab = 'club';
  mockApp.showCoachHireModal = false;
  const clubHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(clubHtml.includes('em-academy-scout-role') && clubHtml.includes('首季5次') && clubHtml.includes('试训剩 0/5 次'));

  // 5) 双向 MVU 变量同步校验：buildEraMvuPatch 生成完整 老板信息/教练信息/能力上限/突破次数/公私账 + hydrateGrowthStateFromMvu 往返无损还原！
  const ownerPatchRes = buildEraMvuPatch(w7);
  assert.ok(ownerPatchRes?.ownerPatch && ownerPatchRes.ownerPatch.能力上限?.商业运作 === w7.ownerState.attrCaps.commerce);
  assert.equal(ownerPatchRes.ownerPatch.生涯突破次数, 1);
  assert.equal(ownerPatchRes.ownerPatch.可用现金, Math.round(w7.ownerState.cash));
  assert.equal(ownerPatchRes.personalWealth, Math.round(w7.userCareer.personalWealth));

  const coachPatchRes = buildEraMvuPatch(cw);
  assert.ok(coachPatchRes?.coachPatch && coachPatchRes.coachPatch.能力上限?.BP博弈 === cw.userCoach.attrCaps.draft);
  assert.equal(coachPatchRes.coachPatch.周专注方向, 'BP博弈');

  // 往返还原测试
  const freshOwner = createEraWorld({
    startSeason: 'S7', mode: 'owner', userClubTag: 'RNG', userName: '向天',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 6099,
  });
  initOwnerWorldState(freshOwner, { identityType: 'owner', capitalBackground: 'ex_pro', db });
  hydrateGrowthStateFromMvu(freshOwner, { ownerInfo: ownerPatchRes.ownerPatch });
  assert.equal(freshOwner.ownerState.attrCaps.commerce, w7.ownerState.attrCaps.commerce, '从 MVU 还原能力上限必须精确一致');
  assert.equal(freshOwner.ownerState.breakthroughsUsed, 1, '从 MVU 还原生涯突破次数必须精确一致');

  // 校验 V3.0 角色卡 mvu_zod 完整声明了教练与老板的新增同步字段
  const v3CardPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../英雄联盟电竞之路V3.0.json');
  if (fs.existsSync(v3CardPath)) {
    const v3Card = JSON.parse(fs.readFileSync(v3CardPath, 'utf8'));
    const zs = ((v3Card.data || v3Card).extensions?.tavern_helper?.scripts || []).find((s) => /mvu_zod/.test(s.name || ''));
    assert.ok(
      zs &&
      zs.content.includes("周专注方向: z.string().prefault('BP博弈')") &&
      zs.content.includes("周专注方向: z.string().prefault('商业运作')") &&
      zs.content.includes("生效赞助: flexText.prefault('暂无')") &&
      zs.content.includes('兼任选手评分: flexNumber.transform(clamp100).prefault(0)'),
      'V3.0 mvu_zod 必须完整声明教练与老板的能力上限、周专注方向、生涯突破次数、兼任选手评分与生效赞助字段'
    );
  }
});

test('BP-05(7): 外援名额全链路强校验（青训提拔/自由市场/替补换人/模拟开赛）+ 国籍精准校准与全界面标注', () => {
  // 1) 新秀库权威国籍校验（Knight/JackeyLove/MISSING/Yagao/Uzi 为 CN，Viper/Kiin/Wadid/Rookie 为 KR，AnDa 为 NA）
  const s8 = rookieClasses.classes.S8 || [];
  const byId = (id) => s8.find((r) => String(r.id).toLowerCase() === id.toLowerCase());
  assert.equal(byId('Knight')?.nationality, 'CN');
  assert.equal(byId('JackeyLove')?.nationality, 'CN');
  assert.equal(byId('MISSING')?.nationality, 'CN');
  assert.equal(byId('Yagao')?.nationality, 'CN');
  assert.equal(byId('Viper')?.nationality, 'KR');
  assert.equal(byId('Kiin')?.nationality, 'KR');
  assert.equal(inferPersonNationality(db.people.rookie, 'CN', 'rookie'), 'KR');

  // 2) LPL 自建空阵提拔 3 名外援青训：前 2 名直接进首发，第 3 名因外援满 2/2 被拦入替补席并给警告！
  const w = createEraWorld({
    startSeason: 'S7', mode: 'owner', userClubTag: 'RNG', userName: '向天',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 7001,
  });
  createCustomClubInWorld(w, { name: '星耀电竞', tag: 'STAR', region: 'LPL', city: '上海', entryMode: 'expand', db });
  initOwnerWorldState(w, { identityType: 'owner', capitalBackground: 'ex_pro', db });

  w.ownerState.academyRoster = [
    { id: 'imp1', key: 'kiin', ign: 'Kiin', role: 'TOP', nationality: 'KR', age: 18, ovr: 82, potential: 95, salary: 90, isHistoricalRookie: true },
    { id: 'imp2', key: 'viper', ign: 'Viper', role: 'ADC', nationality: 'KR', age: 17, ovr: 82, potential: 96, salary: 90, isHistoricalRookie: true },
    { id: 'imp3', key: 'wadid', ign: 'Wadid', role: 'SUP', nationality: 'KR', age: 19, ovr: 79, potential: 92, salary: 80, isHistoricalRookie: true },
    { id: 'nat1', key: 'yagao', ign: 'Yagao', role: 'MID', nationality: 'CN', age: 19, ovr: 82, potential: 92, salary: 80, isHistoricalRookie: true },
  ];

  const p1 = promoteAcademyPlayer(w, 'imp1');
  const p2 = promoteAcademyPlayer(w, 'imp2');
  const p3 = promoteAcademyPlayer(w, 'imp3');
  const p4 = promoteAcademyPlayer(w, 'nat1');
  assert.equal(p1.ok, true);
  assert.equal(p1.placedInStarter, true, '第 1 名外援可进首发');
  assert.equal(p2.placedInStarter, true, '第 2 名外援可进首发');
  assert.equal(p3.placedInStarter, false, '第 3 名外援必须被外援名额 2/2 拦截至替补席！');
  assert.ok(p3.importWarning.includes('首发外援已达上限'), '必须给玩家明确外援上限提示');
  assert.equal(p4.placedInStarter, true, '本土选手不受外援上限影响直接进首发');

  // 尝试把第 3 名外援替补强行换入首发或老板越权钦点，均必须拦截！
  const badSwap = swapClubStarterAndBench(w, 'STAR', 'wadid');
  assert.equal(badSwap.ok, false);
  assert.equal(badSwap.reason, 'IMPORT_LIMIT_EXCEEDED');
  const badVip = ownerForceStarterOverride(w, 'wadid');
  assert.equal(badVip.ok, false);
  assert.equal(badVip.reason, 'IMPORT_LIMIT_EXCEEDED');

  // 3) 模拟旧存档已存在 3+ 外援违规阵容：开赛/模拟必须拦截，下放替补后恢复合规！
  w.clubs.STAR.roster.SUP = 'wadid';
  w.players.local_jug = { key: 'local_jug', id: 'LocalJUG', role: 'JUG', nationality: 'CN', age: 19, ovr: 76, potential: 84, clubTag: 'STAR', salary: 50 };
  w.clubs.STAR.roster.JUG = 'local_jug';
  const stBad = getClubImportRuleStatus(w, 'STAR');
  assert.equal(stBad.ok, false);
  assert.equal(stBad.count, 3);
  const simBlocked = simulateMatchesBatch(w, { count: 1 });
  assert.equal(simBlocked.ok, false);
  assert.equal(simBlocked.reason, 'IMPORT_LIMIT_EXCEEDED', '外援超限阵容禁止开赛模拟');

  // UI 渲染校验：战队页外援计数 + 违规横幅 + 国籍徽章；自由市场国籍筛选；名帅市场国籍标注
  const mockApp = {
    eraWorld: w,
    ctx: { identityMode: 'owner', ign: '向天' },
    config: { seasonId: 'S7', blueTeamTag: 'STAR' },
    seasons, esportsDb: db, eraMilestones: milestones, rookieClasses, clubThemes,
    phoneSubTab: 'club',
    showCoachHireModal: true,
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (p) => `assets/em/${p}`,
  };
  const clubHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(clubHtml.includes('外援名额超限') && clubHtml.includes('外援 3/2') && clubHtml.includes('韩·外援') && clubHtml.includes('教练不占外援名额'));
  mockApp.phoneSubTab = 'league';
  mockApp.leagueSubTab = 'free_agents';
  mockApp.showCoachHireModal = false;
  const faHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(faHtml.includes('data-act="fa-nat"') && faHtml.includes('LPL 本土'));

  // 一键下放第 3 名外援后恢复合规
  const dem = demoteClubStarterToBench(w, 'STAR', 'SUP');
  assert.equal(dem.ok, true);
  assert.equal(getClubImportRuleStatus(w, 'STAR').ok, true);

  // 4) 全面体检回归：2017 S7 教练市场真实在任俱乐部防穿越 + 自由市场欧美选手国籍/位置纠偏 + 违约挖角费
  const coaches7 = getAvailableCoachesForHire(w, db);
  const kkoma = coaches7.find((c) => c.key === 'kkoma');
  const homme = coaches7.find((c) => c.key === 'homme');
  const firefox = coaches7.find((c) => c.key === 'firefox');
  assert.ok(kkoma && kkoma.currentClub === 'SKT' && kkoma.buyoutFee > 0, `2017 kkOma 必须在任 SKT 而非自由身，实际: ${kkoma?.currentClub}`);
  assert.ok(homme && homme.currentClub === 'WE' && homme.buyoutFee > 0, `2017 Homme 必须在任 WE 而非自由身，实际: ${homme?.currentClub}`);
  assert.ok(firefox && firefox.nationality === 'TW' && firefox.currentClub === 'RNG', `2017 风哥必须为中国台湾且在任 RNG，实际: ${firefox?.nationality}/${firefox?.currentClub}`);
  assert.equal(coaches7.some((c) => ['daeny', '1874', 'bigwei', 'spawn', 'nukeduck', 'mac'].includes(c.key)), false, '2017 名帅市场严禁出现未来穿越教练！');
  assert.ok(clubHtml.includes('coach-market-status') && clubHtml.includes('在任:SKT'), '名帅市场 UI 须显示在任战队与状态筛选');

  // 自由市场欧美选手国籍与位置校验（Aphromoo 必为 NA 辅助、Stixxay 必为 NA 射手）
  assert.equal(w.players.aphromoo?.nationality, 'NA', 'Aphromoo 必为北美 NA 而非 CN');
  assert.equal(w.players.aphromoo?.role, 'SUP', '2017 Aphromoo 必为辅助 SUP 而非中单');
  assert.equal(w.players.stixxay?.nationality, 'NA', 'Stixxay 必为北美 NA 而非 CN');
  assert.equal(w.players.stixxay?.role, 'ADC', 'Stixxay 必为射手 ADC');
});

test('BP-05(8): 全量架构审查 4 批联修回归（P0 NaN 0%胜率/老板防解雇/STScript管道符转义 + S17不断崖 + V3.0卡21指令全折叠/无EJS + CSS防XSS + 熟练度正则）', () => {
  // 1) P0-1: S15 T1 + kkOma（coachStats 含中文 style 字符串）老板非兼任模拟绝不出现 NaN 0% 胜率，且年薪高于 300 万
  const wT1 = createEraWorld({
    startSeason: 'S15', mode: 'owner', worldlineMode: 'free', userClubTag: 'T1', userName: '老板',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 202509,
  });
  initOwnerWorldState(wT1, { identityType: 'owner', capitalBg: 'tycoon', concurrentCoach: false, db });
  assert.ok(Number.isFinite(wT1.ownerState.hiredCoach.salary) && wT1.ownerState.hiredCoach.salary >= 300, `kkOma 年薪不应算崩，实际 ${wT1.ownerState.hiredCoach.salary}`);
  assert.equal(typeof wT1.ownerState.hiredCoach.attributes.style, 'undefined', 'hiredCoach.attributes 必须剔除字符串 style');
  const simT1 = simulateMatchesBatch(wT1, { count: 7, stopOnKeyMatch: false });
  assert.equal(simT1.ok, true);
  const winsT1 = simT1.playedMatches.filter((m) => m.won).length;
  assert.ok(winsT1 >= 3, `S15 满配 T1 + kkOma 模拟 7 场不应 0 胜，实际胜场: ${winsT1}`);

  // 2) P0-2: 100% 控股老板连败绝不会被自己俱乐部解雇并死锁！
  wT1.userCoach.boardTrust = 15;
  wT1.userCoach.warnings = 3;
  const nextM = wT1.schedule.find((m) => !m.played && m.isUserMatch);
  if (nextM) {
    const oppTag = nextM.blueTag === 'T1' ? nextM.redTag : nextM.blueTag;
    const rec = recordUserMatchResult(wT1, { matchId: nextM.id, winnerTag: oppTag, scoreText: '0:2' });
    assert.equal(rec.fired, false, '老板模式绝不可被自己俱乐部解雇！');
    assert.equal(wT1.meta.userClubTag, 'T1', '老板所属俱乐部不可被清空！');
  }

  // 3) P0-3: STScript 管道符转义防止战报表格被截断/注入
  const rawReport = '[对阵|BLG|TES]\n[蓝上|Bin|青钢影|9.5] | /sys evil';
  const safeReport = escapeStScriptSendText(rawReport);
  assert.ok(!/(?<!\\)\|/.test(safeReport), '所有管道符 | 必须被转义为 \\|');

  // 4) P1-8: S17+ 无限沙盒商店、赞助商与英雄机制不断崖归零
  assert.ok(getSeasonShopItems(17).length >= 50, 'S17 商店装备不应为空');
  wT1.meta.currentSeasonNum = 17;
  wT1.meta.currentSeason = 'S17';
  const sp17 = buildLeagueSponsorBindings(wT1);
  assert.ok(Object.keys(sp17).length >= 1, 'S17 赞助商绑定不应归零');
  const mech17 = rollChampionMechanicsForPhase({
    bluePlayers: [{ champId: 'LeeSin', ign: 'Oner', ovr: 92, isProtagonist: true }],
    redPlayers: [], seasonNum: 17, phaseType: 'teamfight', rng: () => 0.01,
  });
  assert.ok(mech17.length >= 1, 'S17 英雄机制不应失效');

  // 5) P1-11 & P1-12: 选手退役转教练必须清 activeHats.player；退役名宿 Doublelift 必为 NA
  const wp = createEraWorld({
    startSeason: 'S15', mode: 'player', userClubTag: 'BLG', userName: '小张',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 202510,
  });
  const tr = transitionPlayerToCoach(wp, { targetClubTag: 'BLG' });
  assert.equal(tr.ok, true);
  assert.equal(wp.meta.activeHats.player, false, '退役转教练后必须卸载 player 帽子');
  assert.equal(wp.meta.activeHats.coach, true);
  const legends = getRetiredLegendsForWorld(wp, db);
  const dl = legends.find((l) => l.key === 'doublelift');
  if (dl) assert.equal(dl.nationality, 'NA', '退役名宿 Doublelift 必须为 NA 而非 CN');

  // 6) P1-14 & P2-2: CSS 配色注入校验 & 英雄熟练度全词典对齐
  const badCss = buildThemeCssVars({ primary: '#fff" onmouseover="alert(1)', secondary: '#0ac8f9' });
  assert.ok(!badCss.includes('onmouseover') && badCss.includes('--em-theme-primary:#c8aa6e;'), '恶意配色必须回退默认十六进制色');
  const avSafe = renderPersonAvatarHtml({ name: 'Faker', accentColor: 'red;background:url(x)" onclick="1' });
  assert.ok(!avSafe.includes('onclick'), 'avatar accentColor 必须防注入');
  const pool = parseHeroProficiencyMap('沙皇 入门\n发条 会玩\n盲僧 生疏\n阿狸 陌生');
  assert.equal(pool['沙皇'], 70);
  assert.equal(pool['发条'], 75);
  assert.equal(pool['盲僧'], 57);
  assert.equal(pool['阿狸'], 57);

  // 7) Batch 3 V3.0 角色卡校验：RX[9] 匹配全部 21 种前端指令 + 零 EJS 残留 + WB[22] 含 V3.0 块
  const v3CardPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '英雄联盟电竞之路V3.0.json');
  if (fs.existsSync(v3CardPath)) {
    const v3 = JSON.parse(fs.readFileSync(v3CardPath, 'utf8'));
    const v3d = v3.data || v3;
    const rx = (v3d.extensions?.regex_scripts || []).find((r) => /折叠前端战报/.test(r.scriptName || ''));
    const m = rx.findRegex.match(/^\/([\s\S]+)\/([a-z]*)$/);
    const reg = new RegExp(m[1], m[2]);
    for (const sample of [
      '[前端比赛战报 · 唯一事实源]\n正文',
      '[前端商业赞助酒桌谈判 · 唯一事实源 · 正文拉扯优先]\n正文',
      '[前端阶段快速模拟战报 · 唯一事实源 · 跳过普通场直达关键剧情]\n正文',
      '[前端休赛日场外剧情钩子 · 故事优先]\n正文',
    ]) {
      reg.lastIndex = 0;
      assert.equal(reg.test(sample), true, `RX[9] 必须折叠 ${sample.slice(0, 20)}`);
    }
    const enabledEjs = (v3d.character_book?.entries || []).filter((e) => e.enabled !== false && /<%|%>/.test(e.content || ''));
    assert.equal(enabledEjs.length, 0, '启用中的世界书不得再残留未解析 EJS 标签');
    const wb22 = (v3d.character_book?.entries || []).find((e) => (e.comment || '').includes('[initvar]'));
    assert.ok(wb22.content.includes('教练信息:') && wb22.content.includes('老板信息:'), 'initvar 必须补齐 V3.0 教练与老板块');
  }

  // 8) 玩家 5 项新反馈回归：BO 系列赛总数据汇总 + FMVP + 50 滴血物理塔数守恒 + 战术统一免分歧
  const seriesSum = compileSeriesSummarySection({
    boLabel: 'BO3',
    blueTag: 'BLG',
    redTag: 'JDG',
    seriesHistory: [
      {
        gameNum: 1, blueTag: 'BLG', redTag: 'JDG', winnerTag: 'BLG', minute: 33,
        mvp: { ign: 'Bin' },
        bluePlayers: [{ ign: 'Bin', roleCn: '上单', champName: '青钢影', k: 6, d: 1, a: 7, damage: 24500, cs: 290, rating: 9.2 }],
        redPlayers: [{ ign: 'Ruler', roleCn: '射手', champName: '韦鲁斯', k: 4, d: 3, a: 4, damage: 22100, cs: 300, rating: 7.8 }],
      },
      {
        gameNum: 2, blueTag: 'JDG', redTag: 'BLG', winnerTag: 'BLG', minute: 35,
        mvp: { ign: 'Bin' },
        bluePlayers: [{ ign: 'Ruler', roleCn: '射手', champName: '卡莎', k: 5, d: 2, a: 3, damage: 25900, cs: 310, rating: 8.1 }],
        redPlayers: [{ ign: 'Bin', roleCn: '上单', champName: '武器大师', k: 8, d: 2, a: 6, damage: 28000, cs: 315, rating: 9.5 }],
      },
    ],
  });
  assert.ok(seriesSum.includes('BO3 整场系列赛总数据汇总') && seriesSum.includes('系列赛 FMVP') && seriesSum.includes('BLG 2 : 0 JDG') && seriesSum.includes('14/3/13'));
});

test('BP-05(9): 二轮全量架构审查 4 批全修防回归门禁（防0元购/防外援绕过/S1跨年不破产/S15+女主播防剧透/V3.0卡26抬头+单模板虎扑/幂等与防重入）', () => {
  const rookies = rookieClasses;
  const idx = buildLiveDbIndex(db);

  // 1) P0-1: hireHeadCoach & poachOrSignPlayerAsOwner 默认调用绝不可 0 元免费白嫖，显式传 0 仍支持免签
  const ow = createEraWorld({
    startSeason: 'S15', mode: 'owner', worldlineMode: 'free',
    userClubTag: 'BLG', userName: '向天',
    seasons, db, milestones, rookieClasses: rookies, regionalEraClubs, seed: 20260901,
  });
  initOwnerWorldState(ow, { identityType: 'owner', capitalBackground: 'conglomerate', concurrentCoach: false, db });
  const coaches = getAvailableCoachesForHire(ow, db);
  assert.ok(coaches.length > 5);
  const hireDefault = hireHeadCoach(ow, coaches[0]);
  assert.equal(hireDefault.ok, true);
  assert.ok(hireDefault.coach.salary >= 50, `默认聘请名帅年薪必须 > 0，实得 ${hireDefault.coach.salary}`);
  const hireFree = hireHeadCoach(ow, coaches[1], { storyNegotiatedSalary: 0 });
  assert.equal(hireFree.ok, true);
  assert.equal(hireFree.coach.salary, 0, '显式传入正文谈成 0 年薪应仍生效');

  const rivalClub = Object.values(ow.clubs).find((c) => c.region === 'LPL' && c.tag !== 'BLG' && c.roster.TOP);
  const cashBeforePoach = ow.ownerState.cash;
  const poachDef = poachOrSignPlayerAsOwner(ow, rivalClub.roster.TOP);
  assert.equal(poachDef.ok, true);
  assert.ok(poachDef.buyoutFee > 0, `默认挖角违约金必须 > 0，实得 ${poachDef.buyoutFee}`);
  assert.ok(poachDef.annualSalary > 0, `默认挖角年薪必须 > 0，实得 ${poachDef.annualSalary}`);
  assert.ok(ow.ownerState.cash < cashBeforePoach, '默认挖角必须真实扣减公账现金');

  // 2) P0-5 & P1-9: 老板退回替补与取消兼任选手均严守 LPL <= 2 外援硬红线
  ow.players.__kr_imp1 = { key: '__kr_imp1', id: 'ImpTop', role: 'TOP', nationality: 'KR', ovr: 84, potential: 86, age: 21, clubTag: 'BLG', salary: 200 };
  ow.players.__kr_imp2 = { key: '__kr_imp2', id: 'ImpJug', role: 'JUG', nationality: 'KR', ovr: 84, potential: 86, age: 21, clubTag: 'BLG', salary: 200 };
  ow.players.__kr_mid_bench = { key: '__kr_mid_bench', id: 'ImpMidBench', role: 'MID', nationality: 'KR', ovr: 85, potential: 88, age: 20, clubTag: 'BLG', salary: 200 };
  ow.clubs.BLG.roster.TOP = '__kr_imp1';
  ow.clubs.BLG.roster.JUG = '__kr_imp2';
  ow.clubs.BLG.bench = ['__kr_mid_bench'];
  registerUserAsPlayerOnRoster(ow, { ign: '向天', role: 'MID', ovr: 80, putInStarter: true });
  assert.equal(getClubImportRuleStatus(ow).ok, true);
  const benchBack = registerUserAsPlayerOnRoster(ow, { ign: '向天', role: 'MID', ovr: 80, putInStarter: false });
  assert.equal(benchBack.ok, true);
  assert.equal(getClubImportRuleStatus(ow).ok, true, '老板退回替补绝不可把第 3 名外援强塞进首发');
  assert.notEqual(ow.clubs.BLG.roster.MID, '__kr_mid_bench', '超限外援替补不得被自动顶上首发');

  // 3) P0-6 & P1-6 & P1-10: S1 老板档跨年保持年代物价薪资 + 兼任选手永不自动退役 + 老板不白拿 220 万年薪
  const s1Ow = createEraWorld({
    startSeason: 'S1', mode: 'owner', worldlineMode: 'free',
    userClubTag: 'WE', userName: '老老板',
    seasons, db, milestones, rookieClasses: rookies, regionalEraClubs, seed: 20110501,
  });
  initOwnerWorldState(s1Ow, { identityType: 'owner', capitalBackground: 'industrial', concurrentPlayer: true, concurrentPlayerRole: 'MID', concurrentPlayerOvr: 70, db });
  s1Ow.players.__user_player__.age = 31;
  const wealthBeforeOff = s1Ow.userCareer.personalWealth;
  settleOwnerSeasonFinance(s1Ow);
  runOffseasonEvolution(s1Ow, { seasons, db, milestones, rookieClasses: rookies, regionalEraClubs });
  const weRosterSals = Object.values(s1Ow.clubs.WE.roster).map((k) => s1Ow.players[k]?.salary || 0).filter((s) => s > 0);
  assert.ok(weRosterSals.every((s) => s <= 55), `S1->S2 跨年后薪资必须保持早期年代缩放（<=55万，超巨1200×0.04=48万），实得 ${JSON.stringify(weRosterSals)}`);
  assert.equal(s1Ow.players.__user_player__.retired, false, '兼任选手跨年绝不可被后台强行退役');
  assert.equal(s1Ow.players.__user_player__.salary, 0, '兼任选手跨年薪资应保持 0');
  assert.equal(s1Ow.userCareer.personalWealth, wealthBeforeOff, '老板模式跨年不可白发 220 万固定年薪');

  // 4) P0-7 & P0-8: S15 首日防剧透 T1 三连冠 + 女主播防泄 2026 分手
  const s15LoreDay1 = buildSeasonLoreAiBlock({ seasonLore, seasonId: 'S15', dateStr: '2025-01-10', startYear: 2025 });
  assert.ok(!/三连冠|卡内正史|3-2\s*KT/.test(s15LoreDay1), `S15 首日绝不可剧透年底三连冠，实得：${s15LoreDay1}`);
  const s15LoreLate = buildSeasonLoreAiBlock({ seasonLore, seasonId: 'S15', dateStr: '2025-11-15', startYear: 2024 });
  assert.ok(!/三连冠|3-2\s*KT/.test(s15LoreLate), 'S14 跨年档到 2025-11 绝不可把现实三连冠覆盖本档历史');
  const inj2018 = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2018, customPeople: {}, playerChanges: {} },
    recentText: '今晚去小钰直播间查房连麦', seasonId: 'S8', region: 'LPL', location: '上海',
    dateStr: '2018-06-10', currentYear: 2018,
  });
  assert.ok(!inj2018.text.includes('2026-03-10') && !inj2018.text.includes('分手'), 'S8 女主播档案绝不可泄露 2026 分手事件');

  // 5) P1-7 & P1-12 & P2-5 & P2-8: 退役名宿默认评分 / 赛训幂等 / 老板劝复出头衔 / 比赛防重入
  const retEval = computeRetiredPlayerRating({ peakOvr: 92, yearsOut: 1, age: 25 });
  assert.ok(retEval.currentOvr >= 84, `缺省 lastOvr 时名宿评分应按 peakOvr 计算而非 55，实得 ${retEval.currentOvr}`);
  const cw = createEraWorld({
    startSeason: 'S15', mode: 'coach', worldlineMode: 'free',
    userClubTag: 'BLG', userName: '朱开',
    seasons, db, milestones, rookieClasses: rookies, regionalEraClubs, seed: 20260902,
  });
  const p0 = cw.players[cw.clubs.BLG.roster.TOP];
  p0.condition = 80;
  setCoachPreMatchTraining(cw, 'mental_rest');
  const cAfter1 = p0.condition;
  setCoachPreMatchTraining(cw, 'mental_rest');
  setCoachPreMatchTraining(cw, 'mental_rest');
  assert.equal(p0.condition, cAfter1, '重复点击同一赛训选项必须幂等，不可无限刷满体能');
  const comebackDir = compileLegendComebackDirective({ world: ow, legend: { id: 'Uzi', name: '简自豪', role: 'ADC', age: 28, peakOvr: 96, currentOvr: 82 } });
  assert.ok(comebackDir.includes('老板') && !comebackDir.includes('核心选手'), '老板劝说名宿复出不可错写成核心选手');
  const m0 = cw.schedule.find((m) => !m.played && m.isUserMatch);
  const r1 = recordUserMatchResult(cw, { matchId: m0.id, winnerTag: 'BLG', scoreText: '2:0' });
  const r2 = recordUserMatchResult(cw, { matchId: m0.id, winnerTag: 'BLG', scoreText: '2:0' });
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'ALREADY_PLAYED', '已结算比赛严禁重复写入');

  // 6) P0-9 & P1-1: V3.0 卡 CB[8] 无旧 5 列虎扑模板 + RX[9] 覆盖含内部训练赛在内的全部 26 抬头
  const v3CardPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '英雄联盟电竞之路V3.0.json');
  if (fs.existsSync(v3CardPath)) {
    const v3 = JSON.parse(fs.readFileSync(v3CardPath, 'utf8'));
    const v3d = v3.data || v3;
    const cb8 = v3d.character_book.entries[8];
    assert.ok(!cb8.content.includes('[选手|战队|位置|评分|短评]'), 'CB[8] 过期 5 列虎扑评分模板必须已清除');
    const rx9 = v3d.extensions.regex_scripts[9];
    const m = rx9.findRegex.match(/^\/([\s\S]+)\/([a-z]*)$/);
    const reg = new RegExp(m[1], m[2]);
    for (const h of [
      '[内部训练赛 BP 战报 · 严格保密 · 唯一事实源]\n正文',
      '[内部训练赛战报 · 严格保密 · 唯一事实源]\n正文',
      '[内部训练赛分阶段战报 · 第 1 阶段 · 严格保密 · 唯一事实源]\n正文',
      '[前端老板 VIP 包厢观战赛后战报 · 唯一事实源 · 强制剧情同步]\n正文',
    ]) {
      reg.lastIndex = 0;
      assert.equal(reg.test(h), true, `RX[9] 必须命中 ${h.slice(0, 22)}`);
    }
  }
});

test('BP-05(10): 三轮全量架构复查 3 批收口门禁（45国籍/S16+S8+2017防剧透/S1薪资+合同保护/Buff清零/休赛期防重刷/转型/BP主位/唯一装备/V3卡零EJS）', () => {
  const rookies = rookieClasses;
  const idx = buildLiveDbIndex(db);

  // 1) P0-1: 45 名历史新秀国籍校准（Peanut/Doran=KR, Celebrity=VN, Bebe=TW, YSKM=HK, LaMiaZeaLoT=EU）
  const rkByKey = {};
  for (const list of Object.values(rookies.classes || {})) {
    for (const r of list) rkByKey[r.key] = r.nationality;
  }
  for (const k of ['piglet', 'expession', 'heart', 'peanut', 'reignover', 'doran', 'life', 'aiming', 'deokdam', 'kael', 'vicla', 'peter']) {
    assert.equal(rkByKey[k], 'KR', `历史韩援 ${k} 必须为 KR`);
  }
  for (const k of ['celebrity', 'hani', 'kratos', 'naul']) {
    assert.equal(rkByKey[k], 'VN', `越南选手 ${k} 必须为 VN`);
  }
  assert.equal(rkByKey.bebe, 'TW');
  assert.equal(rkByKey.yskm, 'HK');
  assert.equal(rkByKey.lamiazealot, 'EU');
  assert.equal(rkByKey.curse_br, 'BR');

  // 2) P0-2: S16 首日竖线分段防剧透 + S8 首日时代生态防剧透 + 2017 TheShy/Ruler 防剧透 + 2016 伴侣年份锁
  const s16Day1 = buildSeasonLoreAiBlock({ seasonLore, seasonId: 'S16', dateStr: '2026-01-15', startYear: 2026 });
  assert.ok(!/S16\s*亚军|S16\s*四强|S16\s*八强|MSI\s*2026\s*冠军|瑞士轮\s*2-3/.test(s16Day1), `S16首日绝不可泄露冠亚军/出局：${s16Day1}`);
  const s8Day1 = buildSeasonLoreAiBlock({ seasonLore, seasonId: 'S8', dateStr: '2018-01-15', startYear: 2018 });
  assert.ok(!/3-1\s*击败韩国|夺金|被\s*IG\s*淘汰|虎牙上市|封禁卢本伟/.test(s8Day1), `S8首日绝不可泄露亚运夺金或KT八强淘汰：${s8Day1}`);
  const inj2017 = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2017, customPeople: {}, playerChanges: {} },
    recentText: '明天对阵 TheShy、Rookie 和 Ruler，聊到 Uzi 和 Doinb',
    seasonId: 'S7', region: 'LPL', location: '上海', dateStr: '2017-01-20', currentYear: 2017,
  });
  assert.ok(!/S8韩国仁川|S8半决赛|2023杭州亚运|S8败走八强/.test(inj2017.text), `2017首日明星档案绝不可泄密S8/2023：${inj2017.text.slice(0, 400)}`);
  const inj2016 = buildAiContextInjection({
    db, index: idx, overlay: { startYear: 2016, customPeople: {}, playerChanges: {} },
    recentText: 'Rookie 和 JackeyLove 一起吃饭',
    seasonId: 'S6', region: 'LPL', location: '上海', dateStr: '2016-03-10', currentYear: 2016,
  });
  assert.ok(!inj2016.matchedPartners.includes('小钰') && !inj2016.matchedPartners.includes('五五'), '2016年不应提前触发2018/2021才交往的伴侣');

  // 3) P0-3: S1 敌队与自由人薪资按时代缩放 + 休赛期保留玩家正文谈成的 2 年锁价合同
  const s1W = createEraWorld({
    startSeason: 'S1', mode: 'owner', worldlineMode: 'free',
    userClubTag: 'WE', userName: '老老板',
    seasons, db, milestones, rookieClasses: rookies, regionalEraClubs, seed: 20261001,
  });
  initOwnerWorldState(s1W, { identityType: 'owner', capitalBackground: 'industrial', db });
  const maxS1Sal = Math.max(...Object.values(s1W.players).filter((p) => p && !p.retired).map((p) => Number(p.salary) || 0));
  assert.ok(maxS1Sal <= 75, `S1 全库选手最高年薪应遵循早期物价缩放（<=75万），实得 ${maxS1Sal}`);
  const s15Ow = createEraWorld({
    startSeason: 'S15', mode: 'owner', worldlineMode: 'free',
    userClubTag: 'BLG', userName: '谈判老板',
    seasons, db, milestones, rookieClasses: rookies, regionalEraClubs, seed: 20261002,
  });
  initOwnerWorldState(s15Ow, { identityType: 'owner', capitalBackground: 'tycoon', db });
  const faKey = s15Ow.freeAgents.find((k) => s15Ow.players[k] && !s15Ow.players[k].retired && s15Ow.players[k].nationality === 'CN');
  const signRes = poachOrSignPlayerAsOwner(s15Ow, faKey, { storyNegotiatedFee: 0, storyNegotiatedSalary: 88 });
  assert.equal(signRes.ok, true);
  assert.equal(s15Ow.players[faKey].salary, 88);
  runOffseasonEvolution(s15Ow, { db, seasons, milestones, rookieClasses: rookies });
  assert.equal(s15Ow.players[faKey].salary, 88, '休赛期严禁覆盖玩家正文谈成的 2 年未到期合同薪资');

  // 4) P1-1 & P1-15: 纯教练赛后清空 activeLockerBuff/prevMatchPlan + 休赛期禁刷重复冠军奖杯
  const coachW = createEraWorld({
    startSeason: 'S15', mode: 'coach', worldlineMode: 'free',
    userClubTag: 'BLG', userName: '铁帅',
    seasons, db, milestones, rookieClasses: rookies, regionalEraClubs, seed: 20261003,
  });
  coachW.userCoach.activeLockerBuff = { bpInsightBonus: 3 };
  coachW.userCoach.prevMatchPlan = { earlyPlan: 'OBJ_CONTROL', fightPlan: 'TEAMFIGHT_5V5' };
  const cm0 = coachW.schedule.find((m) => !m.played && m.isUserMatch);
  recordUserMatchResult(coachW, { matchId: cm0.id, winnerTag: 'BLG', scoreText: '2:0' });
  assert.equal(coachW.userCoach.activeLockerBuff, null, '纯教练赛后必须清零 activeLockerBuff');
  assert.equal(coachW.userCoach.prevMatchPlan, null, '纯教练赛后必须清零 prevMatchPlan');
  coachW.meta.pendingStorySync = false;
  coachW.meta.splitIndex = 2;
  const advOff = advanceLeagueToNextUserMatch(coachW);
  assert.equal(advOff.ok, false);
  assert.equal(advOff.reason, 'ALREADY_IN_OFFSEASON');

  // 5) P1-12 & P1-13 & P1-14: 转型老板更新赛程与保余额 + 自建队 replace 禁重名覆写 + 过桥贷上限 + 切帽收费
  const plW = createEraWorld({
    startSeason: 'S15', mode: 'player', worldlineMode: 'free',
    userClubTag: 'BLG', userName: '转老板选手',
    seasons, db, milestones, rookieClasses: rookies, regionalEraClubs, seed: 20261004,
  });
  const tesPrice = estimateClubAcquisitionPrice(plW, 'TES', { action: 'acquire' }).totalPrice;
  plW.userCareer.personalWealth = tesPrice + 4000;
  const trRes = transitionToOwnerMode(plW, { action: 'acquire', targetClubTag: 'TES', capitalBackground: 'industrial', db });
  assert.equal(trRes.ok, true);
  assert.ok(plW.schedule.some((m) => !m.played && m.isUserMatch && (m.blueTag === 'TES' || m.redTag === 'TES')), '转型收购 TES 后赛程归属必须切换至 TES');
  assert.ok(plW.userCareer.personalWealth > 3500, `转型收购后剩余个人资产不可被默认估算抹平，实得 ${plW.userCareer.personalWealth}`);
  const dupClub = createCustomClubInWorld(s15Ow, { tag: 'TES', name: '撞名队', region: 'LPL', entryMode: 'replace', replaceTag: 'TT', db });
  assert.equal(dupClub.ok, false);
  assert.equal(dupClub.reason, 'TAG_EXISTS', 'replace 模式下也不允许撞名覆写其他现役俱乐部');
  const l1 = takeBridgeLoan(s15Ow);
  const l2 = takeBridgeLoan(s15Ow);
  const l3 = takeBridgeLoan(s15Ow);
  assert.equal(l1.ok, true);
  assert.equal(l2.ok, true);
  assert.equal(l3.ok, false);
  assert.equal(l3.reason, 'LOAN_LIMIT_REACHED', '过桥贷必须有笔数/额度上限');

  // 6) P1-11 & P2-9: 摇摆英雄落槽优先主位置 roles[0] + 商店禁买双鞋/重复大件
  const champsRaw = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'champions.json'), 'utf8'));
  const champsById = Object.fromEntries(champsRaw.map((c) => [c.id, c]));
  const bp = createBpState({ seasonNum: 15, userSide: 'BLUE', blueTeamTag: 'BLG', redTeamTag: 'TES' });
  bp.stepIndex = 6; // 第 1 个 PICK 位（BLUE）
  applyBpAction(bp, 'Akali', champsById);
  assert.equal(bp.picks.BLUE.find((s) => s.role === 'MID')?.champId, 'Akali', '主位置为 MID 的摇摆英雄阿卡丽首抢必须落入 MID 而非 TOP');
  const b1 = buyShopItem([], 5000, '3020', { seasonNum: 15 });
  assert.equal(b1.ok, true);
  const b2 = buyShopItem(b1.inventoryIds, b1.gold, '3006', { seasonNum: 15 });
  assert.equal(b2.ok, false, '不可同时装备两双鞋');

  // 7) P0-4: 批量模拟中教练下课必须生成 pendingOffers 防死档
  const fireW = createEraWorld({
    startSeason: 'S15', mode: 'coach', worldlineMode: 'free',
    userClubTag: 'TT', userName: '背锅教练',
    seasons, db, milestones, rookieClasses: rookies, regionalEraClubs, seed: 20261005,
  });
  fireW.userCoach.boardTrust = 18;
  fireW.userCoach.warnings = 3;
  // 压低 TT 战力确保首场模拟落败触发下课
  for (const pk of Object.values(fireW.clubs.TT.roster)) {
    if (fireW.players[pk]) fireW.players[pk].ovr = 55;
  }
  const bRes = simulateMatchesBatch(fireW, { count: 3 });
  assert.equal(bRes.ok, true);
  if (bRes.stopReason === 'COACH_FIRED') {
    assert.ok((fireW.userCoach.pendingOffers || []).length > 0, '批量模拟下课必须自动生成自由教练新东家 Offer，杜绝死档');
  }

  // 8) V3.0 角色卡零 EJS、零亚运/S16剧透、持股比例100、CB[28] 含 CB[31]/CB[6]、RX[6] 保留换行且点 #send_but
  const v3CardPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '英雄联盟电竞之路V3.0.json');
  if (fs.existsSync(v3CardPath)) {
    const v3 = JSON.parse(fs.readFileSync(v3CardPath, 'utf8'));
    const v3d = v3.data || v3;
    const cbs = v3d.character_book.entries;
    assert.ok(!JSON.stringify(cbs).includes('<%'), 'V3.0 世界书所有条目（含已禁用条目）均不可残留 EJS');
    assert.ok(!cbs[19].content.includes('2018 雅加达中国金牌'), 'CB[19] 常驻条目不可硬写亚运金牌结果');
    assert.ok(!cbs[20].content.includes('S16 决赛 Chovy'), 'CB[20] 常驻条目不可硬写 S16 决赛梗');
    assert.ok(cbs[28].content.includes('教练与老板模式及多帽兼任叙事规则'), 'CB[28] 白名单必须包含 CB[31]');
    assert.ok(v3d.extensions.tavern_helper.scripts[1].content.includes('持股比例: flexNumber.transform(clamp100).prefault(100)'), 'mvu_zod 持股比例默认必须为 100');
    const rx6 = v3d.extensions.regex_scripts[6].replaceString;
    assert.ok(rx6.includes("getElementById('send_but')"), 'RX[6] 降级发送必须点击 #send_but');
    assert.ok(!rx6.includes(".replace(/\\n/g,' ')"), 'RX[6] sendToChatOrCopy 不得抹掉换行');
  }
});

test('BP-05(11): EsportsMatchApp 真实启动链冒烟护栏（constructor → mount → initLiveDbAutoInjection → open → render → dispose 绝不崩溃）', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const makeEl = (tag = 'div') => {
    const el = {
      tagName: String(tag).toUpperCase(),
      style: {},
      className: '',
      innerHTML: '',
      textContent: '',
      attributes: {},
      children: [],
      listeners: {},
      classList: {
        set: new Set(),
        add(...a) { a.forEach((x) => this.set.add(x)); },
        remove(...a) { a.forEach((x) => this.set.delete(x)); },
        toggle(x, v) { if (v) this.set.add(x); else this.set.delete(x); },
        contains(x) { return this.set.has(x); },
      },
      addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
      removeEventListener() {},
      appendChild(c) { this.children.push(c); return c; },
      remove() {},
      setAttribute(k, v) { this.attributes[k] = v; },
      getAttribute(k) { return this.attributes[k] ?? null; },
      querySelector() { return makeEl('div'); },
      querySelectorAll() { return []; },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
      closest() { return null; },
    };
    return el;
  };
  try {
    globalThis.window = {
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {},
    };
    globalThis.document = {
      readyState: 'complete',
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      createElement: (t) => makeEl(t),
      body: makeEl('body'),
      addEventListener() {},
      removeEventListener() {},
    };
    globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

    const { EsportsMatchApp } = await import('../ui/app_shell.js');
    const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
    const loadJ = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
    const app = new EsportsMatchApp({
      champions: loadJ('champions.json'),
      seasons,
      seasonMeta: loadJ('season_meta.json'),
      highlightIndex: loadJ('highlight_videos.json'),
      esportsDb: db,
      eraMilestones: milestones,
      rookieClasses,
      clubThemes: loadJ('club_themes.json'),
      regionalEraClubs,
      personAvatars: loadJ('person_avatars.json'),
      seasonLore,
      mountRoot: globalThis.document.body,
    });
    app.mount();
    app.initLiveDbAutoInjection();
    assert.ok(app.launcherEl?.listeners?.pointerdown?.length > 0 && app.launcherEl?.listeners?.pointerup?.length > 0, '悬浮球必须成功绑定 pointerdown/pointerup 点击打开事件');
    // 真实模拟一次点击悬浮球手势（pointerdown -> pointerup）
    app.launcherEl.listeners.pointerdown[0]({ button: 0, pointerId: 1, clientX: 50, clientY: 50 });
    app.launcherEl.listeners.pointerup[0]({ pointerId: 1, clientX: 50, clientY: 50 });
    assert.equal(app.isOpen, true, '点击悬浮球必须成功打开终端');
    assert.ok(app.shellEl.innerHTML.length > 200, '打开后 shellEl 必须渲染出有效界面 HTML');
    app.dispose();
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
  }
});

test('BP-05(12): 玩家反馈专项（S12 JDG 选手档截胡 Hope 落位首发 + MVU 4连胜同步 + 幂等防重刷 + 手动校准老档）', () => {
  // 1) 战绩文本解析覆盖常见正文/MVU 格式
  assert.deepEqual(parseSeasonRecordText('4胜0负（4连胜）'), { wins: 4, losses: 0, streak: 4 });
  assert.deepEqual(parseSeasonRecordText('4-0'), { wins: 4, losses: 0, streak: null });
  assert.deepEqual(parseSeasonRecordText('4连胜'), { wins: 4, losses: 0, streak: 4 });
  assert.deepEqual(parseSeasonRecordText({ 胜: 5, 负: 1, 连胜: 3 }), { wins: 5, losses: 1, streak: 3 });

  // 2) 模拟玩家 S12 JDG 射手档：MVU 已把 Hope 截胡换成主角，且赛季战绩 4胜0负
  const w = createEraWorld({
    startSeason: 'S12', mode: 'player', worldlineMode: 'free',
    userClubTag: 'JDG', userName: '夜雨声烦',
    seasons, db, milestones, rookieClasses, regionalEraClubs, seed: 20261230,
  });
  const origAdcKey = w.clubs.JDG.roster.ADC;
  assert.ok(origAdcKey, 'S12 JDG 原首发射手必须存在（Hope）');

  const mvuCtx = {
    fromLiveCard: true,
    ign: '夜雨声烦',
    realName: '黄少天',
    role: 'ADC',
    age: 19,
    nationality: '中国本土',
    playerEvalOvr: 93,
    signatures: ['卡莎', '霞', '厄斐琉斯'],
    clubInfo: { 战队名称: 'JDG', 赛季战绩: '4胜0负（4连胜）', 队内地位: '核心首发' },
    ownLineup: { TOP: '369', JUG: 'Kanavi', MID: 'Yagao', ADC: '夜雨声烦', SUP: 'MISSING' },
    transfersByTeam: { TES: { ADC: 'Uzi' } },
  };
  const s1 = syncEraWorldFromMvuContext(w, mvuCtx, { db });
  assert.equal(s1.ok, true);
  assert.equal(s1.changed, true);
  assert.equal(w.clubs.JDG.roster.ADC, '__user_player__', '主角必须自动落位 JDG 首发射手');
  assert.equal(w.players.__user_player__.id, '夜雨声烦');
  assert.equal(w.players.__user_player__.ovr, 93);
  assert.ok(w.clubs.JDG.bench.includes(origAdcKey), '被截胡的原首发 Hope 必须安全移入替补席');
  assert.equal(w.clubs.JDG.wins, 4, 'JDG 胜场必须同步为 4');
  assert.equal(w.clubs.JDG.losses, 0, 'JDG 负场必须同步为 0');
  assert.equal(w.clubs.JDG.streak, 4, 'JDG 连胜必须同步为 4');
  assert.equal(w.players[w.clubs.TES.roster.ADC]?.id, 'Uzi', '蝴蝶效应转会 TES.Uzi 必须同步生效');
  const playedJdg = w.schedule.filter((m) => m.played && m.isUserMatch).length;
  assert.ok(playedJdg >= 4, `JDG 赛程必须同步推进至少 4 场，实得 ${playedJdg}`);

  // 3) 再次同步必须幂等（绝不重复加到 8 胜！）
  const s2 = syncEraWorldFromMvuContext(w, mvuCtx, { db });
  assert.equal(s2.changed, false, '相同 MVU 状态重复同步必须幂等');
  assert.equal(w.clubs.JDG.wins, 4);

  // 4) 手动校准模式（针对正文未写进 MVU 的老档）：10 秒一键校准主角首发 + 战绩
  const w2 = createEraWorld({
    startSeason: 'S12', mode: 'player', worldlineMode: 'free',
    userClubTag: 'JDG', userName: '老档主角',
    seasons, db, milestones, rookieClasses, regionalEraClubs, seed: 20261231,
  });
  const cal = calibrateEraClubStateManually(w2, {
    wins: 5, losses: 0, streak: 5,
    defeatedOpponents: 'EDG, LNG',
    putUserInStarter: true, userRole: 'ADC', userIgn: '老档主角', userOvr: 91,
    db,
  });
  assert.equal(cal.ok, true);
  assert.equal(w2.clubs.JDG.roster.ADC, '__user_player__');
  assert.equal(w2.clubs.JDG.wins, 5);
  assert.equal(w2.clubs.JDG.streak, 5);
  assert.ok(w2.clubs.EDG.losses >= 1, '校准已击败 EDG 后，EDG 绝不可保持 0 负伪全胜');
  assert.ok(w2.clubs.LNG.losses >= 1, '校准已击败 LNG 后，LNG 绝不可保持 0 负伪全胜');
  const edgLossBefore = w2.clubs.EDG.losses;
  calibrateEraClubStateManually(w2, { wins: 5, losses: 0, streak: 5, defeatedOpponents: 'EDG, LNG', db });
  assert.equal(w2.clubs.EDG.losses, edgLossBefore, '重复校准同一击败对手必须幂等，不重复扣负场');
});

test('BP-05(13): 玩家反馈专项 — 内部训练赛（Scrims）全模式自由约战、保密红线与正式赛程/积分榜零污染', async () => {
  const wPlayer = createEraWorld({
    startSeason: 'S12', mode: 'player', worldlineMode: 'free',
    userClubTag: 'JDG', userName: '妮娅',
    seasons, db, milestones, rookieClasses, regionalEraClubs, seed: 20261240,
  });
  const wCoach = createEraWorld({
    startSeason: 'S12', mode: 'coach', worldlineMode: 'free',
    userClubTag: 'JDG', userName: '红米教练',
    seasons, db, milestones, rookieClasses, regionalEraClubs, seed: 20261241,
  });

  // 1) 手机主页 & 赛程页必须提供「🧪 约场内部训练赛」入口与弹窗
  const mockApp = {
    eraWorld: wPlayer,
    ctx: { identityMode: 'player', ign: '妮娅', role: 'MID' },
    config: { seasonId: 'S12', blueTeamTag: 'JDG', redTeamTag: 'T1', bo: 'BO3', userSide: 'BLUE' },
    seasons, esportsDb: db, eraMilestones: milestones, rookieClasses, clubThemes,
    phoneSubTab: 'profile',
    showScrimModal: true,
    scrimDraft: { opponentTag: 'T1', bo: 'BO3', userSide: 'BLUE' },
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (p) => `assets/em/${p}`,
  };
  const homeHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(homeHtml.includes('open-scrim-modal'), '小手机主页必须有约场内部训练赛入口');
  assert.ok(homeHtml.includes('em-scrim-opp') && homeHtml.includes('confirm-start-scrim'), '训练赛约战弹窗必须渲染对手选择与确认按钮');
  assert.ok(homeHtml.includes('绝不改动正式赛程'), '弹窗必须清晰告知训练赛不影响正式赛程与积分榜');

  mockApp.phoneSubTab = 'schedule';
  mockApp.showScrimModal = false;
  const schedHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(schedHtml.includes('open-scrim-modal'), '赛季赛程页必须有约训练赛快捷按钮');

  // 2) 教练/老板模式内部训练赛战报严格遵守保密红线，严禁输出公开评分与解说
  const scrimMatch = {
    id: 'scrim_test_1',
    isScrim: true,
    eventName: '内部训练赛（Scrims · 保密）',
    roundName: '基地约战试阵',
    dateStr: '2022-03-15',
    blueTag: 'JDG',
    redTag: 'T1',
    bo: 'BO1',
    played: false,
    isUserMatch: true,
  };
  const scrimDir = compileCoachMatchDirective({
    world: wCoach,
    match: scrimMatch,
    winnerTag: 'JDG',
    scoreText: '1:0',
    gameSummaries: ['JDG 胜（29分钟，人头 16:9，MVP：JDG Kanavi）'],
    isScrim: true,
  });
  assert.ok(scrimDir.includes('[内部训练赛') && scrimDir.includes('严格保密'), '教练训练赛战报必须带保密抬头');
  assert.ok(scrimDir.includes('严禁输出 `<hupu_rating>`') && scrimDir.includes('不计入正式积分榜'), '教练训练赛战报必须强约束禁出虎扑/抗吧评分');

  const scrimSingle = compileCoachSingleGameDirective({
    world: wCoach,
    match: scrimMatch,
    gameNum: 1,
    scoreBlue: 1,
    scoreRed: 0,
    gameBrief: 'JDG 胜',
    isScrim: true,
  });
  assert.ok(scrimSingle.includes('[内部训练赛单局复盘战报') && scrimSingle.includes('严禁输出 `<hupu_rating>`'), '单局训练赛复盘战报同样必须带保密红线');

  // 3) 真实 EsportsMatchApp 端到端校验：选手/教练开启训练赛 + 教练完赛绝不污染正式积分榜与赛程！
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const origLS = globalThis.localStorage;
  const lsStore = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => lsStore.set(k, String(v)),
    removeItem: (k) => lsStore.delete(k),
  };
  const mkFakeEl = () => ({
    id: '', className: '', innerHTML: '', textContent: '', value: '',
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null,
    appendChild() {}, remove() {},
    addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 100, height: 40 }),
  });
  globalThis.document = {
    body: { appendChild() {}, querySelector: () => null },
    createElement: () => mkFakeEl(),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
  };
  globalThis.window = { innerWidth: 1280, innerHeight: 800, addEventListener() {}, removeEventListener() {} };

  try {
    const { EsportsMatchApp } = await import('../ui/app_shell.js');
    const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
    const loadJ = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
    const app = new EsportsMatchApp({
      champions: loadJ('champions.json'),
      seasons,
      seasonMeta: loadJ('season_meta.json'),
      highlightIndex: loadJ('highlight_videos.json'),
      esportsDb: db,
      eraMilestones: milestones,
      rookieClasses,
      clubThemes,
      regionalEraClubs,
      personAvatars: loadJ('person_avatars.json'),
      seasonLore,
      mountRoot: globalThis.document.body,
    });
    app.render = () => {};
    app.toast = () => {};
    app.persistEraWorld = () => {};
    app.refreshLiveDbInjection = () => {};

    // 3a) 选手模式发起训练赛
    app.eraWorld = wPlayer;
    const okP = app.startScrimMatch({ opponentTag: 'T1', bo: 'BO3', userSide: 'BLUE' });
    assert.equal(okP, true, '选手模式应可随时发起内部训练赛');
    assert.equal(app.isScrim, true);
    assert.equal(app.activeEraPlayerMatch, null, '选手训练赛必须解绑正式赛程');
    assert.equal(app.config.blueTeamTag, 'JDG');
    assert.equal(app.config.redTeamTag, 'T1');
    assert.equal(app.config.bo, 'BO3');
    // 顶部栏与备战页始终可见训练赛切换按钮
    const navHtml = app.renderV3TopNav();
    assert.ok(navHtml.includes('toggle-scrim-override'), '赛场顶部栏必须常驻训练赛切换按钮');
    app.isScrim = false;
    const navOffHtml = app.renderV3TopNav();
    assert.ok(navOffHtml.includes('toggle-scrim-override') && navOffHtml.includes('切训练赛'), '处于正式赛时顶部栏也必须提供一键切训练赛按钮');
    // 同步动态世界时若 preserveScrim=true，绝不可冲掉训练赛状态
    app.isScrim = true;
    app.syncPlayerMatchFromEraWorld(null, { preserveScrim: true });
    assert.equal(app.isScrim, true, 'syncPlayerMatchFromEraWorld 不得误清训练赛标记');
    assert.equal(app.activeEraPlayerMatch, null);

    // 3b) 教练模式发起 BO1 训练赛并打完结算：正式积分榜、赛程、pendingStorySync 必须零变动！
    app.eraWorld = wCoach;
    const nextLeagueMatch = wCoach.schedule.find((m) => !m.played && m.isUserMatch);
    app.activeCoachMatch = nextLeagueMatch;
    const winsBefore = wCoach.clubs.JDG.wins;
    const lossesBefore = wCoach.clubs.JDG.losses;
    const playedCountBefore = wCoach.schedule.filter((m) => m.played).length;

    const okC = app.startScrimMatch({ opponentTag: 'T1', bo: 'BO1', userSide: 'BLUE' });
    assert.equal(okC, true, '教练模式应可随时发起内部训练赛');
    assert.equal(app.coachMatchSession?.isScrim, true);
    app.launchCoachQuickBpAndWatch();
    app.skipCoachWatchToEnd();
    app.finishCurrentCoachGame();

    assert.equal(app.coachMatchSession.phase, 'SERIES_END', 'BO1 训练赛应顺利结算');
    assert.equal(wCoach.clubs.JDG.wins, winsBefore, '训练赛打完绝不可改动正式胜场');
    assert.equal(wCoach.clubs.JDG.losses, lossesBefore, '训练赛打完绝不可改动正式负场');
    assert.equal(wCoach.schedule.filter((m) => m.played).length, playedCountBefore, '训练赛打完绝不可推进正式赛程');
    assert.equal(Boolean(wCoach.meta.pendingStorySync), false, '训练赛打完绝不可触发正式赛剧情同步锁');
    assert.equal(app.activeCoachMatch, nextLeagueMatch, '训练赛打完绝不可清空原本排好的下一场正式联赛');
    assert.ok(app.coachMatchSession.directive.includes('严格保密') && app.coachMatchSession.directive.includes('严禁输出 `<hupu_rating>`'), '教练训练赛完赛战报必须严格保密');
  } finally {
    globalThis.document = origDoc;
    globalThis.window = origWin;
    globalThis.localStorage = origLS;
  }
});

test('BP-05(14): 玩家反馈专项 — 郭皓真实头像入库 + S5-S16 著名历史轮换替补(S12 BLG Uzi等) + 比赛途中收起再开绝不重做BP', async () => {
  const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const avatarFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'em', 'avatars', 'guohao.png');
  const loadJ = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));

  // 1) 郭皓本地真实头像文件与映射校验
  assert.equal(fs.existsSync(avatarFile), true, '郭皓本地头像 guohao.png 必须存在');
  const avJson = loadJ('person_avatars.json');
  assert.equal(avJson.avatars['郭皓'], 'local:avatars/guohao.png', 'person_avatars.json 必须包含郭皓映射');
  assert.equal(avJson.avatars['皓哥'], 'local:avatars/guohao.png', 'person_avatars.json 必须包含皓哥别名映射');

  // 2) S5-S16 历史著名轮换替补校验（重点含 S12 BLG Uzi、S8 RNG Karsa/Zz1tai/Able、S5 SKT Easyhoon、S15 T1 Smash）
  const freshSeasons = loadJ('seasons.json');
  const checkSub = (sid, tag, expectedIds) => {
    const w = createEraWorld({
      startSeason: sid, mode: 'coach', worldlineMode: 'free',
      userClubTag: tag, userName: '测试教练',
      seasons: freshSeasons, db, milestones, rookieClasses, regionalEraClubs, seed: 20261250,
    });
    const club = w.clubs[tag];
    assert.ok(club, `${sid} ${tag} 俱乐部必须存在`);
    const allIds = [...Object.values(club.roster || {}), ...(club.bench || [])]
      .map((pk) => String(w.players[pk]?.id || '').toLowerCase());
    for (const eid of expectedIds) {
      assert.ok(allIds.includes(eid.toLowerCase()), `${sid} ${tag} 必须包含真实历史轮换选手 ${eid}（当前名单：${allIds.join(', ')}）`);
    }
  };
  checkSub('S12', 'BLG', ['Doggo', 'Uzi', 'Icon']);
  checkSub('S8', 'RNG', ['Mlxg', 'Karsa', 'Zz1tai', 'Able']);
  checkSub('S8', 'IG', ['TheShy', 'Duke']);
  checkSub('S8', 'EDG', ['Haro', 'Clearlove']);
  checkSub('S5', 'SKT', ['Faker', 'Easyhoon']);
  checkSub('S15', 'T1', ['Gumayusi', 'Smash']);

  // 3) 比赛途中关掉小手机看正文，再打开悬浮球或重回赛场，绝不丢进度、绝不逼玩家重新 BP！
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const origLS = globalThis.localStorage;
  const lsStore = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => lsStore.set(k, String(v)),
    removeItem: (k) => lsStore.delete(k),
  };
  const mkFakeEl = () => ({
    id: '', className: '', innerHTML: '', textContent: '', value: '',
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null,
    appendChild() {}, remove() {},
    addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 100, height: 40 }),
  });
  globalThis.document = {
    body: { appendChild() {}, querySelector: () => null },
    createElement: () => mkFakeEl(),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
  };
  globalThis.window = { innerWidth: 1280, innerHeight: 800, addEventListener() {}, removeEventListener() {} };

  try {
    const { EsportsMatchApp } = await import('../ui/app_shell.js');
    const app = new EsportsMatchApp({
      champions: loadJ('champions.json'),
      seasons: freshSeasons,
      seasonMeta: loadJ('season_meta.json'),
      highlightIndex: loadJ('highlight_videos.json'),
      esportsDb: db,
      eraMilestones: milestones,
      rookieClasses,
      clubThemes,
      regionalEraClubs,
      personAvatars: avJson,
      seasonLore,
      mountRoot: globalThis.document.body,
    });
    app.render = () => {};
    app.toast = () => {};
    app.persistEraWorld = () => {};
    app.refreshLiveDbInjection = () => {};

    const wP = createEraWorld({
      startSeason: 'S12', mode: 'player', worldlineMode: 'free',
      userClubTag: 'JDG', userName: '牢王',
      seasons: freshSeasons, db, milestones, rookieClasses, regionalEraClubs, seed: 20261255,
    });
    app.eraWorld = wP;
    app.syncPlayerMatchFromEraWorld();
    app.startBpStage();
    // 模拟 BP 已完成并停在 BP_REPORT 等待看正文后开打
    app.bp.finished = true;
    app.stage = 'BP_REPORT';
    const bpRef = app.bp;

    assert.equal(app.hasActiveInProgressMatch(), true, 'BP_REPORT 必须识别为进行中的比赛');
    // 玩家关掉小手机看正文，再点悬浮球重开
    app.close();
    app.open(app.hasActiveInProgressMatch() ? 'MATCH' : 'TERMINAL');
    assert.equal(app.activeNavTab, 'MATCH', '重开悬浮球必须直接回到 MATCH 赛场页');
    assert.equal(app.shellMode, 'WIDE', '重开悬浮球必须保持宽屏赛场视图');
    assert.equal(app.stage, 'BP_REPORT', '收起再开绝不可把 BP_REPORT 重置回 SETUP');
    assert.equal(app.bp, bpRef, '收起再开必须原样保留已完成的 BP 数据对象');

    // 即便玩家手动退回小手机主页，再调用 syncPlayerMatchFromEraWorld 也绝不可冲掉 BP！
    app.activeNavTab = 'TERMINAL';
    app.shellMode = 'PHONE';
    const homeWithBanner = renderUnifiedTerminalView(app);
    assert.ok(homeWithBanner.includes('resume-active-match') && homeWithBanner.includes('回到赛场继续') && homeWithBanner.includes('abandon-active-match'), '小手机主页必须显示进行中比赛的直达续接横幅与放弃出口');
    app.syncPlayerMatchFromEraWorld();
    assert.equal(app.stage, 'BP_REPORT', '重入比赛日同步逻辑绝不可冲掉进行中的 BP_REPORT');
    assert.equal(app.bp, bpRef);
  } finally {
    globalThis.document = origDoc;
    globalThis.window = origWin;
    globalThis.localStorage = origLS;
  }
});

test('BP-05(15): 玩家反馈与举一反三全套回归（S1-S16零断链商店/D-F双槽无闪现/手机端商店双Tab吸底条/刷新自动恢复赛场/去词条污染写实战报与S1-S8防1557剧透）', async () => {
  const { SHOP_ITEMS_BY_ID, getSeasonShopItems, getSeasonItemFrom, buyShopItem } = await import('../engine/shop_data.js');
  const { createSimState } = await import('../engine/sim_engine.js');
  const { ROLES, resolveSeasonMechanics } = await import('../engine/match_rules.js');
  const { compileMatchDirective, compileStageDirective } = await import('../engine/report_compiler.js');

  // 1) 全 S1–S16 商店配方断链清零校验（含 S13 兰德里不冒出 S14 命定灰烬/小灰烬，S15 正常保留命定灰烬可买！）
  for (let sn = 1; sn <= 16; sn++) {
    const avail = new Set(getSeasonShopItems(sn).map((x) => String(x.id)));
    for (const it of getSeasonShopItems(sn)) {
      for (const subId of getSeasonItemFrom(it, sn)) {
        assert.ok(avail.has(String(subId)), `S${sn} 装备 ${it.id}(${it.name}) 的合成子件 ${subId} 必须在当季可买！`);
      }
    }
  }
  const s13LiandrySubs = getSeasonItemFrom(SHOP_ITEMS_BY_ID['6653'], 13);
  assert.equal(s13LiandrySubs.includes('2508'), false, 'S13 兰德里合成树不得画出 S14 才上线的命定灰烬(2508)');
  assert.ok(s13LiandrySubs.includes('1052'), 'S13 兰德里应自动展开为当季可买的增幅典籍(1052)');
  const s15LiandrySubs = getSeasonItemFrom(SHOP_ITEMS_BY_ID['6653'], 15);
  assert.ok(s15LiandrySubs.includes('2508'), 'S15 兰德里合成树应保留命定灰烬(2508)');
  const buyS15Ashes = buyShopItem([], 1500, '2508', { seasonNum: 15 });
  assert.equal(buyS15Ashes.ok, true, 'S15 应可直接购买命定灰烬(900G)');

  // 2) 无闪现召唤师技能组合（如 TP+点燃）与 sim_engine 联动校验
  const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const loadJ = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
  const champs = loadJ('champions.json');
  const mkP = (role, ign, champId, ovr, isProtag = false) => ({
    role, ign, fullName: `TES ${ign}`, champId, champName: champs.find((c) => c.id === champId)?.name || champId,
    ovr, proficiency: 90, condition: 95, isProtagonist: isProtag,
    ability: { 进攻: ovr, 防守: ovr, 发育: ovr, 团战: ovr, 支援: ovr, 操作: ovr, 反应: ovr, 意识: ovr, 沟通: ovr, 适应: ovr },
  });
  const simNoFlash = createSimState({
    matchMeta: { tournament: '2017 LPL 夏季赛', round: '常规赛', bo: 'BO3', blueTag: 'TES', redTag: 'RNG' },
    mechanics: resolveSeasonMechanics('S7', '2017-07-15'),
    userSide: 'BLUE', userRole: 'TOP', realismMode: 'REALISTIC',
    loadouts: { BLUE: { TOP: { spellD: 'Teleport', spellF: 'Ignite' } }, RED: {} },
    bluePlayers: [
      mkP('TOP', '369', 'Gnar', 90, true), mkP('JUG', 'Tian', 'LeeSin', 88), mkP('MID', 'Knight', 'Orianna', 90),
      mkP('ADC', 'JackeyLove', 'Kaisa', 90), mkP('SUP', 'Meiko', 'Nautilus', 88),
    ],
    redPlayers: [
      mkP('TOP', 'Letme', 'Ornn', 86), mkP('JUG', 'Mlxg', 'JarvanIV', 88), mkP('MID', 'Xiaohu', 'Taliyah', 88),
      mkP('ADC', 'Uzi', 'Vayne', 94), mkP('SUP', 'Ming', 'Alistar', 89),
    ],
    seed: 20261260,
  });
  assert.equal(simNoFlash.shop.hasFlash, false, '主角携带 TP+点燃（无闪现）时 hasFlash 必须为 false');
  assert.equal(simNoFlash.shop.flashReady, false, '无闪现时不得显示闪现就绪');

  // 3) 写实赛场风（默认）战报去游戏词条污染 + S7 防 1557 未来梗剧透 + 可选高燃玩梗风
  simNoFlash.winner = 'BLUE';
  simNoFlash.minute = 16;
  simNoFlash.specialEnding = 'SPEEDRUN_1557';
  simNoFlash.teams.BLUE.players[0].traitShortTag = '🎲骰子999';
  simNoFlash.events.push({
    minute: 14, title: '先锋团战', userChoice: '正面强开', enemyChoice: '拉扯反打', summary: '蓝方打出1换3',
    playerTraits: [{ fullName: 'TES 369', badge: '🎲 摇到 999 · 战神附体', callout: '369 今日摇出 999，团战宛如战神！' }],
    championMechanics: [{ playerIgn: '369', champName: '纳尔', title: '如来神掌墙边拍晕三人', desc: '一记如来神掌拍晕三人！' }],
  });
  const realisticDir = compileMatchDirective({ sim: simNoFlash, bp: { bans: { BLUE: [], RED: [] } }, championsById: {}, promptStyle: 'realistic' });
  assert.equal(realisticDir.includes('摇到 999'), false, '写实赛场风战报绝不可泄露「摇到 999」词条污染正文');
  assert.equal(realisticDir.includes('如来神掌墙边拍晕三人'), false, '写实赛场风战报绝不可直出「如来神掌墙边拍晕三人」招式名');
  assert.equal(realisticDir.includes('｜特性:'), false, '写实赛场风数据表绝不可输出「｜特性:」标签');
  assert.equal(realisticDir.includes('1557 级'), false, 'S7(2017年)速通终局绝不可出现 2019 年才诞生的「1557 级」未来梗');
  assert.ok(realisticDir.includes('写实赛场文风红线'), '写实赛场风战报必须附带去游戏化文风红线');

  const realisticStageDir = compileStageDirective({ sim: simNoFlash, fromEventIndex: 0, toEventIndex: 0, promptStyle: 'realistic' });
  assert.equal(realisticStageDir.includes('摇到 999'), false, '写实分阶段战报绝不可泄露特性词条');
  assert.equal(realisticStageDir.includes('如来神掌墙边拍晕三人'), false, '写实分阶段战报绝不可泄露固定招式名');

  const memeDir = compileMatchDirective({ sim: simNoFlash, bp: { bans: { BLUE: [], RED: [] } }, championsById: {}, promptStyle: 'meme' });
  assert.ok(memeDir.includes('摇到 999') && memeDir.includes('如来神掌墙边拍晕三人'), '手动切换高燃玩梗风时应正常保留词条');

  // 4) 刷新页面自动恢复活跃比赛快照 + 手机端商店 UI + 放弃本场清空快照
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const origLS = globalThis.localStorage;
  const lsStore = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => lsStore.set(k, String(v)),
    removeItem: (k) => lsStore.delete(k),
  };
  const mkFakeEl = () => ({
    id: '', className: '', innerHTML: '', textContent: '', value: '',
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null,
    appendChild() {}, remove() {},
    addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 100, height: 40 }),
  });
  globalThis.document = {
    body: { appendChild() {}, querySelector: () => null },
    createElement: () => mkFakeEl(),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
  };
  globalThis.window = { innerWidth: 390, innerHeight: 844, addEventListener() {}, removeEventListener() {} };

  try {
    const { EsportsMatchApp } = await import('../ui/app_shell.js');
    const makeApp = () => new EsportsMatchApp({
      champions: champs,
      seasons,
      seasonMeta: loadJ('season_meta.json'),
      highlightIndex: loadJ('highlight_videos.json'),
      esportsDb: db,
      eraMilestones: milestones,
      rookieClasses,
      clubThemes,
      regionalEraClubs,
      personAvatars: loadJ('person_avatars.json'),
      seasonLore,
      mountRoot: globalThis.document.body,
    });

    const app1 = makeApp();
    app1.toast = () => {};
    app1.persistEraWorld = () => {};
    app1.refreshLiveDbInjection = () => {};
    app1.stage = 'SIM';
    app1.bp = { finished: true, bans: { BLUE: [], RED: [] }, picks: { BLUE: [], RED: [] }, userSide: 'BLUE' };
    app1.sim = simNoFlash;
    app1.series = { bo: 'BO3', gameNum: 2, scoreBlue: 1, scoreRed: 0, fearlessUsedIds: [], prevGameSummary: null, gameHistory: [] };
    // 校验手机端商店 UI 含双 Tab、吸底购买条、一键补装、无闪现自定义标签
    const shopHtml = app1.renderShopModal();
    assert.ok(shopHtml.includes('em-shop-mobile-tabs') && shopHtml.includes('shop-autobuy') && shopHtml.includes('em-shop-mobile-sticky-bar'), '手机端商店必须渲染双Tab、一键补装与吸底购买条');
    assert.ok(shopHtml.includes('自定义无闪现组合'), '无闪现对局商店底部不得虚假显示「闪现就绪」');

    // 触发持久化并模拟酒馆整页刷新（重新 new 一个全新的 EsportsMatchApp 实例）
    app1.persistActiveMatchSnapshot();
    const appAfterReload = makeApp();
    assert.equal(appAfterReload.hasActiveInProgressMatch(), true, '整页刷新后新实例必须自动恢复活跃比赛状态');
    assert.equal(appAfterReload.stage, 'SIM', '刷新后必须精准恢复到 SIM 阶段');
    assert.equal(appAfterReload.series.gameNum, 2, '刷新后必须精准恢复 BO3 第 2 局与比分');
    assert.equal(appAfterReload.series.scoreBlue, 1);

    // 放弃当前对局必须彻底清除快照，再次刷新不再弹出旧局
    appAfterReload.toast = () => {};
    appAfterReload.render = () => {};
    appAfterReload.abandonActiveMatch();
    const appAfterAbandon = makeApp();
    assert.equal(appAfterAbandon.hasActiveInProgressMatch(), false, '放弃当前对局后刷新绝不可死灰复燃');
  } finally {
    globalThis.document = origDoc;
    globalThis.window = origWin;
    globalThis.localStorage = origLS;
  }
});

test('BP-06: V3.1 Wave 1 体验与剧情双精修回归（独立模块 shop_panel/bp_panel + 手机BP顶部5v5头像条 + 一键打完剩余波次 + MVU只读差异确认卡 + 全战报写实去数值词条）', async () => {
  const { previewMvuSyncDiff } = await import('../engine/era_sandbox.js');
  const { renderShopModalView } = await import('../ui/shop_panel.js');
  const { renderBpThreeColView } = await import('../ui/bp_panel.js');
  const { compileBpDirective, compileMatchDirective } = await import('../engine/report_compiler.js');
  const { ROLES, resolveSeasonMechanics } = await import('../engine/match_rules.js');
  const { createSimState } = await import('../engine/sim_engine.js');

  assert.equal(typeof renderShopModalView, 'function', 'ui/shop_panel.js 必须导出独立渲染函数');
  assert.equal(typeof renderBpThreeColView, 'function', 'ui/bp_panel.js 必须导出独立渲染函数');

  // A4: MVU 只读差异检测（绝不偷改 world）+ 确认卡渲染 + 忽略去噪
  const w = createEraWorld({
    startSeason: 'S12', mode: 'player', worldlineMode: 'free',
    userClubTag: 'JDG', userName: '夜雨声烦',
    seasons, db, milestones, rookieClasses, regionalEraClubs, seed: 20261270,
  });
  const winsBefore = w.clubs.JDG.wins;
  const starterBefore = w.clubs.JDG.roster.ADC;
  const mvuCtx = {
    fromLiveCard: true,
    ign: '夜雨声烦',
    role: 'ADC',
    playerEvalOvr: 92,
    clubInfo: { 战队名称: 'JDG', 赛季战绩: '3胜0负（3连胜）' },
    ownLineup: { TOP: '369', JUG: 'Kanavi', MID: 'Yagao', ADC: '夜雨声烦', SUP: 'MISSING' },
  };
  const diff = previewMvuSyncDiff(w, mvuCtx, { db });
  assert.equal(diff.hasDiff, true, '存在新首发与3连胜时 previewMvuSyncDiff 必须探测到差异');
  assert.ok(diff.changes.length >= 2 && diff.sig.length > 0);
  assert.equal(w.clubs.JDG.wins, winsBefore, 'previewMvuSyncDiff 必须严格只读，绝不可提前修改胜场');
  assert.equal(w.clubs.JDG.roster.ADC, starterBefore, 'previewMvuSyncDiff 必须严格只读，绝不可提前修改首发');

  const phoneApp = {
    eraWorld: w,
    ctx: mvuCtx,
    config: { seasonId: 'S12', blueTeamTag: 'JDG', redTeamTag: 'TES', bo: 'BO3', userSide: 'BLUE' },
    seasons, esportsDb: db, eraMilestones: milestones, rookieClasses, clubThemes,
    phoneSubTab: 'profile',
    mvuSyncPreview: diff,
    dismissedMvuDiffSig: '',
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (p) => `assets/em/${p}`,
  };
  const homeWithDiff = renderUnifiedTerminalView(phoneApp);
  assert.ok(homeWithDiff.includes('mvu-banner-apply') && homeWithDiff.includes('mvu-banner-dismiss'), '主页必须渲染蓝金色 MVU 同步确认卡');
  phoneApp.dismissedMvuDiffSig = diff.sig;
  const homeDismissed = renderUnifiedTerminalView(phoneApp);
  assert.equal(homeDismissed.includes('mvu-banner-apply'), false, '点暂不同步后，相同差异签名本轮不得再弹窗打扰');

  // A5: BP 战报与赛后语音/装备事件在写实赛场风下自动去游戏化数值词条
  const bpDir = compileBpDirective({
    bp: {
      bans: { BLUE: ['Azir'], RED: ['Ahri'] },
      picks: {
        BLUE: ROLES.map((r) => ({ role: r, champId: 'Gnar', player: { ign: `B_${r}`, isProtagonist: r === 'TOP' } })),
        RED: ROLES.map((r) => ({ role: r, champId: 'Ornn', player: { ign: `R_${r}`, isProtagonist: false } })),
      },
      fearless: false,
    },
    loadouts: { BLUE: {}, RED: {} },
    matchMeta: { tournament: 'LPL 常规赛', round: '第 1 局', bo: 'BO3', blueTag: 'JDG', redTag: 'TES' },
    mechanics: resolveSeasonMechanics('S12', '2022-03-15'),
    championsById: {},
    coaches: { BLUE: { name: 'Homme', coachStats: { draft: 97, macro: 96, style: '体系大师' } }, RED: { name: 'BSYY', coachStats: { draft: 82, macro: 84, style: '进攻' } } },
    promptStyle: 'realistic',
  });
  assert.equal(bpDir.includes('BP 97'), false, '写实风 BP 战报绝不可泄露「BP 97」系统面板数字');
  assert.ok(bpDir.includes('执教风格：体系大师'), '写实风 BP 战报应保留自然执教风格描述');

  const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const loadJ = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
  const champs = loadJ('champions.json');
  const mkP = (role, ign, champId, ovr, isProtag = false) => ({
    role, ign, fullName: `JDG ${ign}`, champId, champName: champs.find((c) => c.id === champId)?.name || champId,
    ovr, proficiency: 90, condition: 95, isProtagonist: isProtag,
    ability: { 进攻: ovr, 防守: ovr, 发育: ovr, 团战: ovr, 支援: ovr, 操作: ovr, 反应: ovr, 意识: ovr, 沟通: ovr, 适应: ovr },
  });
  const sim = createSimState({
    matchMeta: { tournament: '2022 LPL 春季赛', round: '常规赛', bo: 'BO3', blueTag: 'JDG', redTag: 'TES' },
    mechanics: resolveSeasonMechanics('S12', '2022-03-15'),
    userSide: 'BLUE', userRole: 'ADC', realismMode: 'REALISTIC',
    bluePlayers: ROLES.map((r) => mkP(r, `B_${r}`, 'Kaisa', 88, r === 'ADC')),
    redPlayers: ROLES.map((r) => mkP(r, `R_${r}`, 'Ezreal', 87, false)),
    seed: 20261275,
  });
  sim.winner = 'BLUE';
  sim.minute = 28;
  sim.events.push({
    minute: 12, title: '小龙团', userChoice: '争夺小龙', enemyChoice: '侧翼包夹', summary: '蓝方打出0换2',
    voiceCallOutcome: { text: '响应 Kanavi 指挥集体进场（+1.1 协同）' },
    itemEvents: ['👁️ 控制守卫立功：提前照出敌方打野绕后动向（+1.4 战力）'],
  });
  const mDir = compileMatchDirective({ sim, bp: { bans: { BLUE: [], RED: [] } }, championsById: {}, promptStyle: 'realistic' });
  assert.equal(mDir.includes('+1.1 协同'), false, '写实风战报语音描述不得残留「+1.1 协同」系统数值');
  assert.equal(mDir.includes('+1.4 战力'), false, '写实风战报装备事件不得残留「+1.4 战力」系统数值');

  // A2 + A3: 手机端 BP 紧凑头像条 & 局内一键打完剩余波次按钮渲染校验
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const origLS = globalThis.localStorage;
  const lsStore = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => lsStore.set(k, String(v)),
    removeItem: (k) => lsStore.delete(k),
  };
  const mkFakeEl = () => ({
    id: '', className: '', innerHTML: '', textContent: '', value: '',
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null,
    appendChild() {}, remove() {},
    addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 100, height: 40 }),
  });
  globalThis.document = {
    body: { appendChild() {}, querySelector: () => null },
    createElement: () => mkFakeEl(),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
  };
  globalThis.window = { innerWidth: 390, innerHeight: 844, addEventListener() {}, removeEventListener() {} };

  try {
    const { EsportsMatchApp } = await import('../ui/app_shell.js');
    const app = new EsportsMatchApp({
      champions: champs,
      seasons,
      seasonMeta: loadJ('season_meta.json'),
      highlightIndex: loadJ('highlight_videos.json'),
      esportsDb: db,
      eraMilestones: milestones,
      rookieClasses,
      clubThemes,
      regionalEraClubs,
      personAvatars: loadJ('person_avatars.json'),
      seasonLore,
      mountRoot: globalThis.document.body,
    });
    app.eraWorld = w;
    app.syncPlayerMatchFromEraWorld();
    app.startBpStage();
    const bpHtml = app.renderBpThreeCol();
    assert.ok(bpHtml.includes('em-bp-mobile-strip') && bpHtml.includes('toggle-mobile-bp-rosters'), '手机端 BP 必须渲染顶部紧凑 5v5 头像条与展开切换按钮');

    app.sim = createSimState({
      matchMeta: { tournament: '2022 LPL 春季赛', round: '常规赛', bo: 'BO3', blueTag: 'JDG', redTag: 'TES' },
      mechanics: resolveSeasonMechanics('S12', '2022-03-15'),
      userSide: 'BLUE', userRole: 'ADC', realismMode: 'REALISTIC',
      bluePlayers: ROLES.map((r) => mkP(r, `B_${r}`, 'Kaisa', 88, r === 'ADC')),
      redPlayers: ROLES.map((r) => mkP(r, `R_${r}`, 'Ezreal', 87, false)),
      seed: 20261276,
    });
    app.stage = 'SIM';
    const simHtml = app.renderSimStage();
    assert.ok(simHtml.includes('sim-fast-finish'), '局内赛场必须提供「⏩ 打完剩余波次」一键演完按钮');
  } finally {
    globalThis.document = origDoc;
    globalThis.window = origWin;
    globalThis.localStorage = origLS;
  }
});

test('BP-07: 社区深度源码拆解与老板收购经济全套回归（选手死锁/35m非法远古龙/巨星光环/身份证崩盘/4换1假加时/禁贷买队动态估值/BP流程轴与克制/免费饰品/AI自动出装/自定义波次打法）', async () => {
  const { createSimState, stepSimNode, canElderDragonSpawn, setProtagonistTrinket, TRINKET_OPTIONS } = await import('../engine/sim_engine.js');
  const { detectTeamCombos, evaluateDraftMatchupCounters } = await import('../engine/tactics_engine.js');
  const { createBpState, applyBpAction, swapPickRoles } = await import('../engine/bp_engine.js');
  const { ROLES, resolveSeasonMechanics } = await import('../engine/match_rules.js');
  const { compileBpDirective, compileStageDirective, compileMatchDirective } = await import('../engine/report_compiler.js');
  const champsRaw = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/champions.json'), 'utf8'));
  const champsById = Object.fromEntries(champsRaw.map((c) => [c.id, c]));

  // 1) 纯选手模式打完本赛段个人场次（nextMatch === null）主页与赛程页必须提供结算推进按钮，彻底根治卡死！
  const pWorld = createEraWorld({
    startSeason: 'S15', mode: 'player', userClubTag: 'BLG', userName: '小飞',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 20270101,
  });
  for (const m of pWorld.schedule) {
    if (m.isUserMatch) m.played = true;
  }
  const fakeApp = {
    eraWorld: pWorld,
    phoneSubTab: 'profile',
    config: { seasonId: 'S15' },
    ctx: { teamTag: 'BLG', playerName: '小飞' },
    esportsDb: db,
    seasons,
    clubThemes,
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (p) => `assets/em/${p}`,
  };
  const homeDeadlockHtml = renderUnifiedTerminalView(fakeApp);
  assert.ok(homeDeadlockHtml.includes('data-act="coach-advance-day"'), '纯选手打完个人场次后主页必须显示结算推进按钮，绝不卡死！');
  fakeApp.phoneSubTab = 'schedule';
  const schedDeadlockHtml = renderUnifiedTerminalView(fakeApp);
  assert.ok(schedDeadlockHtml.includes('data-act="coach-advance-day"'), '赛程页在待打赛程为 0 时也必须提供一键结算推进按钮');
  fakeApp.phoneSubTab = 'club';
  const clubSymmetryHtml = renderUnifiedTerminalView(fakeApp);
  assert.ok(clubSymmetryHtml.includes('选手模式双方均无额外赛训差') && clubSymmetryHtml.includes('对方 AI 战队同样吃不到任何额外赛训加成'), '选手模式战队页必须明确澄清赛训对称公平');

  // 2) 禁止选手/教练个人贷款买队 + S1–S16 年代 × 赛区 × 俱乐部体量动态估值
  const wS2 = createEraWorld({ startSeason: 'S2', mode: 'player', userClubTag: 'WE', userName: '老兵', db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 11 });
  const wS5 = createEraWorld({ startSeason: 'S5', mode: 'player', userClubTag: 'EDG', userName: '老兵', db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 12 });
  const wS12 = createEraWorld({ startSeason: 'S12', mode: 'player', userClubTag: 'JDG', userName: '老兵', db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 13 });
  const wS15 = createEraWorld({ startSeason: 'S15', mode: 'player', userClubTag: 'BLG', userName: '老兵', db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 14 });
  const pS2 = estimateClubAcquisitionPrice(wS2, 'WE', { action: 'acquire' });
  const pS5 = estimateClubAcquisitionPrice(wS5, 'EDG', { action: 'acquire' });
  const pS12 = estimateClubAcquisitionPrice(wS12, 'JDG', { action: 'acquire' });
  const pS15Top = estimateClubAcquisitionPrice(wS15, 'BLG', { action: 'acquire' });
  const pS15Low = estimateClubAcquisitionPrice(wS15, 'UP', { action: 'acquire' });
  assert.ok(pS2.totalPrice < 1200, `S2 网吧豪门收购价应远低于千万级，实得 ${pS2.totalPrice}万`);
  assert.ok(pS5.totalPrice > pS2.totalPrice * 4, 'S5 直播烧钱期价格必须远高于 S2');
  assert.ok(pS12.totalPrice > 15000, `S12 联盟化巅峰期顶级豪门收购价应达 1.5 亿以上，实得 ${pS12.totalPrice}万`);
  assert.ok(pS15Top.totalPrice > pS15Low.totalPrice * 1.4, `S15 顶级豪门(${pS15Top.totalPrice}万)必须显著贵于下游队(${pS15Low.totalPrice}万)`);
  assert.ok(getMinOwnerThresholdForEra(wS2) < 500 && getMinOwnerThresholdForEra(wS12) >= 7500, '时代门槛必须随年份动态变化，绝不写死 5000 万');
  wS12.userCareer.personalWealth = 500;
  const noLoanAcq = transitionToOwnerMode(wS12, { action: 'acquire', targetClubTag: 'JDG', allowFinanceGap: true, db });
  assert.equal(noLoanAcq.ok, false, '选手/教练个人存款不足时严禁贷款收购俱乐部');
  const noLoanFound = transitionToOwnerMode(wS12, { action: 'found', customClubPayload: { tag: 'STAR', name: '星耀' }, allowFinanceGap: true, db });
  assert.equal(noLoanFound.ok, false, '选手/教练个人存款不足时严禁贷款自建俱乐部');

  // 3) 35 分钟远古龙严格受龙魂前提约束（S10+ 2v2 小龙绝不刷非法远古龙；4 龙龙魂后才刷；S8 无龙魂时代允许 35m 刷）
  const mkPl = (role, ign, champId, ovr, isProtag = false) => ({
    role, ign, fullName: ign, champId, champName: champsById[champId]?.name || champId,
    champArchetype: champsById[champId]?.archetype || 'balanced', ovr, condition: 95, morale: 0, proficiency: 90, isProtagonist: isProtag,
    ability: { 操作: ovr, 意识: ovr, 团战: ovr, 对线: ovr, 发育: ovr, 反应: ovr, 进攻: ovr, 防守: ovr, 沟通: ovr, 适应: ovr },
  });
  const s14Sim = createSimState({
    matchMeta: { tournament: '2024 S14 全球总决赛', round: '决赛', bo: 'BO5', blueTag: 'BLG', redTag: 'T1' },
    mechanics: resolveSeasonMechanics('S14', '2024-11-02'),
    userSide: 'BLUE', userRole: 'TOP', realismMode: 'REALISTIC',
    bluePlayers: [mkPl('TOP', 'Bin', 'Gnar', 94, true), mkPl('JUG', 'Xun', 'Skarner', 91), mkPl('MID', 'knight', 'Sylas', 95), mkPl('ADC', 'Elk', 'Varus', 93), mkPl('SUP', 'ON', 'Rell', 91)],
    redPlayers: [mkPl('TOP', 'Zeus', 'Gragas', 94), mkPl('JUG', 'Oner', 'Vi', 93), mkPl('MID', 'Faker', 'Orianna', 95), mkPl('ADC', 'Gumayusi', 'Ashe', 95), mkPl('SUP', 'Keria', 'Renata', 96)],
    seed: 20270102,
  });
  s14Sim.teams.BLUE.dragons = 2;
  s14Sim.teams.RED.dragons = 2;
  assert.equal(canElderDragonSpawn(s14Sim), false, 'S14 双方各 2 条小龙未出龙魂时绝不允许刷新远古巨龙！');
  s14Sim.nodeIndex = 10; // 直接定位 FINAL_2 (35m)
  stepSimNode(s14Sim, 'ALL_IN_ENGAGE', {}, '这波我绕后TP切敌方双C并卡住河道地形');
  assert.equal((s14Sim.teams.BLUE.elders || 0) + (s14Sim.teams.RED.elders || 0), 0, 'S14 2v2 小龙打完 35m FINAL_2 绝对不可凭空多出远古巨龙！');
  assert.equal(s14Sim.events[0].customWaveNote, '这波我绕后TP切敌方双C并卡住河道地形', '自定义波次打法必须写入 eventRecord');
  const stageReport = compileStageDirective({ sim: s14Sim, stageIndex: 0, promptStyle: 'realistic' });
  assert.ok(stageReport.includes('这波我绕后TP切敌方双C并卡住河道地形'), '阶段战报必须原样带出玩家自定义波次打法');
  s14Sim.teams.BLUE.dragons = 4;
  assert.equal(canElderDragonSpawn(s14Sim), true, 'S14 集齐 4 条小龙锁龙魂后允许刷新远古巨龙');
  const s8Sim = createSimState({
    matchMeta: { tournament: '2018 S8', round: '决赛', bo: 'BO5', blueTag: 'IG', redTag: 'FNC' },
    mechanics: resolveSeasonMechanics('S8', '2018-11-03'),
    userSide: 'BLUE', userRole: 'TOP', realismMode: 'REALISTIC',
    bluePlayers: ROLES.map((r) => mkPl(r, `IG_${r}`, 'Orianna', 90, r === 'TOP')),
    redPlayers: ROLES.map((r) => mkPl(r, `FNC_${r}`, 'Ashe', 88)),
    seed: 20270103,
  });
  assert.equal(canElderDragonSpawn(s8Sim), true, 'S8 龙魂机制前 35 分钟允许直接刷远古巨龙');

  // 4) 严防「看身份证判崩盘」：Keria(96) vs ON(91) 和平 0/0/0 补刀 80G 差，绝不判 RED_CRUSH / BLUE_CRUSH！
  const peaceSim = createSimState({
    matchMeta: { tournament: '2024 S14', round: '决赛', bo: 'BO5', blueTag: 'T1', redTag: 'BLG' },
    mechanics: resolveSeasonMechanics('S14', '2024-11-02'),
    userSide: 'RED', userRole: 'SUP', realismMode: 'REALISTIC',
    bluePlayers: [mkPl('TOP', 'Zeus', 'Gnar', 94), mkPl('JUG', 'Oner', 'Vi', 93), mkPl('MID', 'Faker', 'Orianna', 95), mkPl('ADC', 'Gumayusi', 'Ashe', 95), mkPl('SUP', 'Keria', 'Renata', 96)],
    redPlayers: [mkPl('TOP', 'Bin', 'Gnar', 94), mkPl('JUG', 'Xun', 'Skarner', 91), mkPl('MID', 'knight', 'Sylas', 95), mkPl('ADC', 'Elk', 'Varus', 93), mkPl('SUP', 'ON', 'Rell', 91, true)],
    seed: 20270104,
  });
  for (let w = 0; w < 2; w++) {
    stepSimNode(peaceSim, 'SAFE_FARM');
  }
  const supBlue = peaceSim.teams.BLUE.players[4];
  const supRed = peaceSim.teams.RED.players[4];
  if (supBlue.k === 0 && supRed.d === 0 && Math.abs(supBlue.gold - supRed.gold) < 350) {
    assert.notEqual(peaceSim.laneStates.SUP.status, 'BLUE_CRUSH', '双方辅助 0/0/0 经济差<350G 绝不能被系统凭身份证判成崩盘！');
  }

  // 5) 94+ 巨星光环防膨胀回归：S15 Gen.G(均分94.4) vs BLG(均分92.2) 实测 80 局，绝不再出现 96.5% 屠杀！
  let gengWins = 0;
  for (let i = 0; i < 80; i++) {
    const gSim = createSimState({
      matchMeta: { tournament: '2025 S15', round: 'MSI', bo: 'BO5', blueTag: 'GEN', redTag: 'BLG' },
      mechanics: resolveSeasonMechanics('S15', '2025-07-10'),
      userSide: 'RED', userRole: 'MID', realismMode: 'REALISTIC',
      bluePlayers: [mkPl('TOP', 'Kiin', 'KSante', 94), mkPl('JUG', 'Canyon', 'Nidalee', 95), mkPl('MID', 'Chovy', 'Azir', 96), mkPl('ADC', 'Ruler', 'Varus', 95), mkPl('SUP', 'Duro', 'Rell', 92)],
      redPlayers: [mkPl('TOP', 'Bin', 'Gnar', 94), mkPl('JUG', 'Wei', 'Skarner', 91), mkPl('MID', 'knight', 'Orianna', 94, true), mkPl('ADC', 'Elk', 'Ashe', 93), mkPl('SUP', 'ON', 'Rakan', 89)],
      seed: 9000 + i * 37,
    });
    gSim.isCoachWatchMode = true;
    while (!gSim.finished && gSim.nodeIndex < gSim.nodes.length) {
      stepSimNode(gSim, gSim.nodes[gSim.nodeIndex].choices[0].id);
    }
    if (gSim.winner === 'BLUE') gengWins += 1;
  }
  assert.ok(gengWins < 70, `S15 Gen.G vs BLG 80局胜率应回归真实强强对话区间（<87.5%，而非旧版 96.5% 屠杀），实得 ${gengWins}/80 (${((gengWins / 80) * 100).toFixed(1)}%)`);

  // 6) BP 羁绊升级（韦鲁斯+寒冰双射手、发条+芮尔带球进场）+ 对位克制（塞拉斯偷大、蔚锁发条）+ BP 逐手流程轴战报
  const combos1 = detectTeamCombos([{ champId: 'Varus' }, { champId: 'Ashe' }, { champId: 'Gnar' }, { champId: 'Orianna' }, { champId: 'Rell' }]);
  assert.ok(combos1.some((c) => c.id === 'double_marksman'), '韦鲁斯 + 寒冰必须被识别为双射手体系！');
  assert.ok(combos1.some((c) => c.id === 'ball_delivery'), '发条 + 芮尔必须被识别为经典带球进场！');
  const cntEval = evaluateDraftMatchupCounters(
    [{ champId: 'Sylas' }, { champId: 'Vi' }],
    [{ champId: 'Orianna' }, { champId: 'Rell' }],
    champsById
  );
  assert.ok(cntEval.counters.some((c) => c.id === 'sylas_ult_feast'), '必须识别塞拉斯偷发条/芮尔大招');
  assert.ok(cntEval.counters.some((c) => c.id === 'lock_immobile_carry'), '必须识别蔚强锁无位移法师发条');

  const bp = createBpState({
    banCountPerTeam: 5, seasonNum: 15, userSide: 'BLUE',
    blueTeam: { tag: 'BLG', players: ROLES.map((r) => ({ role: r, ign: `BLG_${r}` })) },
    redTeam: { tag: 'T1', players: ROLES.map((r) => ({ role: r, ign: `T1_${r}` })) },
  });
  const seqChamps = ['Aatrox', 'KSante', 'Azir', 'Maokai', 'Sejuani', 'Kalista', 'Jayce', 'Orianna', 'Rell', 'Varus', 'Ashe', 'Vi', 'Renata', 'Rakan', 'Nautilus', 'Gnar', 'Gragas', 'Sylas', 'Skarner', 'Jinx'];
  for (const cid of seqChamps) applyBpAction(bp, cid, champsById);
  swapPickRoles(bp, 'BLUE', 'TOP', 'MID'); // 制造摇摆换位
  const bpText = compileBpDirective({
    bp, loadouts: { BLUE: {}, RED: {} },
    matchMeta: { tournament: '2025 MSI', round: '第 1 局', bo: 'BO5', blueTag: 'BLG', redTag: 'T1' },
    mechanics: resolveSeasonMechanics('S15', '2025-07-10'),
    championsById: champsById,
    promptStyle: 'realistic',
  });
  assert.ok(bpText.includes('BP 逐手博弈流程') && bpText.includes('蓝色方一抢') && bpText.includes('摇摆落位'), 'BP 战报必须自动包含逐手流程轴、一抢与摇摆换位标注');
  assert.ok(bpText.includes('经典带球进场') && bpText.includes('塞拉斯偷大天堂'), 'BP 战报必须自动输出阵容联动与对位克制看点');

  // 7) 免费独立饰品格（黄眼/红扫/蓝眼）
  assert.equal(s14Sim.shop.trinket, 'YELLOW_WARD', '开局默认免费携带黄饰品假眼');
  const tkRes = setProtagonistTrinket(s14Sim, 'ORACLE_LENS');
  assert.equal(tkRes.ok, true);
  assert.equal(s14Sim.shop.trinket, 'ORACLE_LENS');
  assert.ok(TRINKET_OPTIONS.FARSIGHT && TRINKET_OPTIONS.YELLOW_WARD);
  const fullMatchText = compileMatchDirective({ sim: s14Sim, promptStyle: 'realistic' });
  assert.ok(fullMatchText.includes('这波我绕后TP切敌方双C并卡住河道地形'), '终局完整战报也必须保留玩家波次自定义打法');
});

test('BP-08: V3.1 Wave 2 完整国际赛/季后赛全赛制闭环 + 赛外观战二路推演 + 冠军皮肤与荣誉名人堂回归', async () => {
  const {
    ensureTournamentAndHofState,
    setTournamentFormatMode,
    startTournament,
    simulateTournamentMatchQuick,
    simulateTournamentMatchDetailed,
    advanceTournamentOneRound,
    completeCurrentTournamentAndTransition,
    saveWorldsChampionSkins,
  } = await import('../engine/tournament_engine.js');
  const {
    compileTournamentDrawDirective,
    compileSpectatorBroadcastDirective,
    compileWorldsChampionSkinsDirective,
  } = await import('../engine/report_compiler.js');

  // 1) 老档零破坏自愈：不含 tournament / hallOfFame 的旧存档反序列化自动补齐
  const w15 = createEraWorld({
    startSeason: 'S15', mode: 'player', userClubTag: 'BLG', userName: '星辰',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 20270201,
  });
  const legacyRaw = JSON.parse(serializeEraWorld(w15));
  delete legacyRaw.tournament;
  delete legacyRaw.hallOfFame;
  delete legacyRaw.meta.tournamentFormat;
  const restored = deserializeEraWorld(legacyRaw);
  assert.equal(restored.meta.tournamentFormat, 'compact', '旧档反序列化应默认紧凑高燃赛制');
  assert.ok(Array.isArray(restored.hallOfFame.champions), '旧档应自动补齐 hallOfFame.champions');

  // 2) 完整全赛制：S15 夏季 6 队双败季后赛 + 全球总决赛资格冒泡赛（GAUNTLET）全流程跑通
  setTournamentFormatMode(w15, 'full');
  const spFull = startTournament(w15, 'SUMMER_PLAYOFFS', { formatMode: 'full' });
  assert.equal(spFull.ok, true);
  assert.equal(w15.tournament.phase, 'DOUBLE_ELIM', '完整全赛制季后赛必须启用 6 队双败淘汰制');
  let seenGauntlet = false;
  let guard = 0;
  while (!w15.tournament.finished && guard < 30) {
    const pending = w15.tournament.matches.filter((m) => !m.played);
    for (const pm of pending) simulateTournamentMatchQuick(w15, pm.id);
    if (w15.tournament.phase === 'GAUNTLET') seenGauntlet = true;
    guard++;
  }
  assert.equal(w15.tournament.finished, true, '6 队双败夏季季后赛 + 冒泡赛必须完整决出冠军');
  assert.equal(seenGauntlet, true, '完整全赛制夏季季后赛结束后必须接续全球总决赛资格冒泡赛');
  assert.ok(Array.isArray(w15.regionalSeeds?.LPL) && w15.regionalSeeds.LPL.length >= 4, '冒泡赛必须产出赛区 1~4 号世界赛种子');

  // 3) 完整全赛制 S15 MSI（8队双败 BO5）与 先锋赛（First Stand）
  const fsRes = startTournament(w15, 'FIRST_STAND', { formatMode: 'full' });
  assert.equal(fsRes.ok, true);
  assert.equal(w15.tournament.phase, 'GROUPS', '完整版先锋赛应先打 5 赛区循环赛');
  guard = 0;
  while (!w15.tournament.finished && guard < 25) {
    advanceTournamentOneRound(w15, { stopOnUserMatch: false });
    guard++;
  }
  assert.equal(w15.tournament.finished, true, '完整版先锋赛必须顺利决出冠军');

  const msi15 = startTournament(w15, 'MSI', { formatMode: 'full' });
  assert.equal(msi15.ok, true);
  assert.equal(w15.tournament.phase, 'DOUBLE_ELIM', 'S15 完整版 MSI 必须为 8 队双败淘汰赛');
  guard = 0;
  while (!w15.tournament.finished && guard < 25) {
    advanceTournamentOneRound(w15, { stopOnUserMatch: false });
    guard++;
  }
  assert.equal(w15.tournament.finished, true, 'S15 完整版 8 队双败 MSI 必须决出冠军');

  // 4) 完整全赛制 S15 全球总决赛（16队瑞士轮 → 抽签八强 BO5 → 决赛）+ 抽签指令 + 赛外观战二路解说详报推演！
  const worlds15 = startTournament(w15, 'WORLDS', { formatMode: 'full' });
  assert.equal(worlds15.ok, true);
  assert.equal(w15.tournament.phase, 'SWISS', 'S15 完整版全球总决赛必须启用 16 队瑞士轮');
  const drawDir = compileTournamentDrawDirective({ world: w15, tournament: w15.tournament });
  assert.ok(drawDir.includes('前端大赛抽签仪式') && drawDir.includes('瑞士轮'), '抽签仪式指令必须完整输出瑞士轮对阵');

  // 对一场瑞士轮/淘汰赛 AI 对决跑「📺 观战详报」（真实逐局模拟 + 10人KDA + Story First 边界声明）
  const firstAiMatch = w15.tournament.matches.find((m) => !m.played && !m.isUserMatch) || w15.tournament.matches[0];
  const detRes = simulateTournamentMatchDetailed(w15, firstAiMatch.id, { db });
  assert.equal(detRes.ok, true);
  assert.ok(detRes.report.games.length >= 1 && detRes.report.games[0].blueLine.includes('上单'), '观战详报必须真实跑出逐局 10 人 KDA 与数据');
  const specDir = compileSpectatorBroadcastDirective({ world: w15, report: detRes.report });
  assert.ok(specDir.includes('赛外观战 / 二路解说赛况实录') && specDir.includes('严禁强行替主角决定场外行为或心境'), '二路解说详报必须严守 Story First，只喂客观赛况不越权代写情绪');

  let reachedKo = false;
  guard = 0;
  while (!w15.tournament.finished && guard < 30) {
    if (w15.tournament.phase === 'KNOCKOUT') reachedKo = true;
    advanceTournamentOneRound(w15, { stopOnUserMatch: false });
    guard++;
  }
  assert.equal(reachedKo, true, '16 队瑞士轮打完必须晋级抽签八强淘汰赛');
  assert.equal(w15.tournament.finished, true, 'S15 完整版全球总决赛必须完整决出世界冠军与 FMVP');
  assert.ok(w15.tournament.championTag && w15.tournament.fmvp?.ign, '必须产出冠军与 FMVP');
  assert.ok(w15.lastWorldsPerformance && w15.lastWorldsPerformance[w15.tournament.championTag] === 'CHAMPION', '必须写入世界赛成绩供休赛期转会连锁反应');

  // 5) 完整全赛制 S12 全球总决赛（16队 4 组双循环小组赛 → 八强 BO5）
  const w12 = createEraWorld({
    startSeason: 'S12', mode: 'player', userClubTag: 'UP', userName: '围观选手',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 20270202,
  });
  const worlds12 = startTournament(w12, 'WORLDS', { formatMode: 'full' });
  assert.equal(worlds12.ok, true);
  assert.equal(w12.tournament.phase, 'GROUPS', 'S12 完整版全球总决赛必须启用 4 组双循环小组赛');
  assert.equal(w12.tournament.userQualified, false, '排名垫底未入选的 UP 绝不假保送，应进入赛外观战模式');
  guard = 0;
  while (!w12.tournament.finished && guard < 40) {
    advanceTournamentOneRound(w12, { stopOnUserMatch: false });
    guard++;
  }
  assert.equal(w12.tournament.finished, true, 'S12 完整版小组赛+淘汰赛必须跑通');

  // 6) 冠军皮肤保存 + 名人堂渲染 + 休赛期可选德玛西亚杯
  const skinSave = saveWorldsChampionSkins(w15, [
    { role: 'TOP', ign: 'Bin', champName: '青钢影' },
    { role: 'MID', ign: 'knight', champName: '阿狸' },
  ]);
  assert.equal(skinSave.ok, true);
  const skinDir = compileWorldsChampionSkinsDirective({ world: w15, skinEntry: skinSave.entry, fmvpIgn: 'knight' });
  assert.ok(skinDir.includes('全球总决赛夺冠盛典') && skinDir.includes('青钢影') && skinDir.includes('阿狸'), '冠军皮肤指令必须包含选定皮肤英雄');

  const transToOff = completeCurrentTournamentAndTransition(w15);
  assert.equal(transToOff.enteredOffseason, true, '世界赛结案后应平滑切入冬季转会休赛期');
  const demRes = startTournament(w15, 'DEMACIA_CUP', { formatMode: 'compact' });
  assert.equal(demRes.ok, true);
  const mockApp = {
    eraWorld: w15,
    phoneSubTab: 'schedule',
    leagueSubTab: 'hof',
    config: { seasonId: 'S15' },
    ctx: { teamTag: 'BLG', playerName: '星辰' },
    esportsDb: db,
    seasons,
    clubThemes,
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (p) => `assets/em/${p}`,
  };
  const schedTourHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(schedTourHtml.includes('德玛西亚杯') && schedTourHtml.includes('tour-send-draw') && schedTourHtml.includes('tour-sim-detailed'), '赛程页必须渲染激活杯赛签表、抽签按钮与观战详报按钮');
  mockApp.phoneSubTab = 'league';
  const hofHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(hofHtml.includes('全年大满贯（Golden Road）进度') && hofHtml.includes('历届大赛冠军与 FMVP 殿堂') && hofHtml.includes('青钢影'), '联盟→名人堂子页必须展示大满贯进度、冠军榜与冠军皮肤展柜');
});

test('BP-09: V3.1 Wave 3 职业转播级黑曜石鎏金视觉、四档赛事舞台换装、横向签表树与金色雨无障碍回归', async () => {
  const { startTournament, advanceTournamentOneRound } = await import('../engine/tournament_engine.js');
  const { EsportsMatchApp } = await import('../ui/app_shell.js');

  // 1) style.css 令牌、四档舞台主题、等宽数字、横向签表树、金色雨与无障碍守卫
  const cssText = fs.readFileSync(path.join(__dirname, '../style.css'), 'utf8');
  assert.ok(cssText.includes('--em-obs-card') && cssText.includes('--em-gold-1'), '必须定义黑曜石与香槟金统一设计令牌');
  assert.ok(cssText.includes('font-variant-numeric: tabular-nums'), '核心比分与数据必须启用等宽数字对齐');
  assert.ok(
    cssText.includes('data-stage-tier="playoffs"') &&
      cssText.includes('data-stage-tier="msi"') &&
      cssText.includes('data-stage-tier="worlds"'),
    '必须完整提供季后赛 / MSI / 全球总决赛三档大赛视觉换装'
  );
  assert.ok(cssText.includes('.em-bracket-tree') && cssText.includes('.em-golden-rain-banner'), '必须提供横向签表树与夺冠金色雨样式');
  assert.ok(cssText.includes(':focus-visible') && cssText.includes('prefers-reduced-motion: reduce'), '必须完整支持键盘焦点描边与减少动画无障碍降级');

  // 2) 横向淘汰赛签表树 + 夺冠金色雨庆典渲染校验
  const w15 = createEraWorld({
    startSeason: 'S15', mode: 'player', userClubTag: 'BLG', userName: '星辰',
    db, seasons, milestones, rookieClasses, regionalEraClubs, seed: 20270301,
  });
  startTournament(w15, 'WORLDS', { formatMode: 'compact' });
  const mockApp = {
    eraWorld: w15,
    phoneSubTab: 'schedule',
    config: { seasonId: 'S15' },
    ctx: { teamTag: 'BLG', playerName: '星辰' },
    esportsDb: db,
    seasons,
    clubThemes,
    musicPlayer: new TerminalMusicPlayer(),
    emAsset: (p) => `assets/em/${p}`,
  };
  const bracketHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(
    bracketHtml.includes('em-bracket-tree') &&
      bracketHtml.includes('em-bracket-node') &&
      bracketHtml.includes('em-bracket-podium'),
    '淘汰赛必须渲染职业转播级横向签表树与右侧奖杯殿堂列'
  );
  let g = 0;
  while (!w15.tournament.finished && g < 15) {
    advanceTournamentOneRound(w15, { stopOnUserMatch: false });
    g++;
  }
  const champHtml = renderUnifiedTerminalView(mockApp);
  assert.ok(
    champHtml.includes('em-golden-rain-banner') &&
      champHtml.includes('em-rain-confetti') &&
      champHtml.includes('金色雨降落'),
    '大赛决出冠军后必须渲染纯 CSS 金色雨庆典横幅与 FMVP 聚光灯'
  );

  // 3) 四档赛事氛围自动感知（getStagePrestigeTier: regular / playoffs / msi / worlds）
  const fakeInst = Object.create(EsportsMatchApp.prototype);
  fakeInst.config = { tournament: '2025 LPL 常规赛' };
  fakeInst.eraWorld = { tournament: null };
  assert.equal(fakeInst.getStagePrestigeTier(), 'regular');
  fakeInst.eraWorld = { tournament: { type: 'SPRING_PLAYOFFS' } };
  assert.equal(fakeInst.getStagePrestigeTier(), 'playoffs');
  fakeInst.eraWorld = { tournament: { type: 'MSI' } };
  assert.equal(fakeInst.getStagePrestigeTier(), 'msi');
  fakeInst.eraWorld = { tournament: { type: 'WORLDS' } };
  assert.equal(fakeInst.getStagePrestigeTier(), 'worlds');
  assert.ok(fakeInst.getStagePrestigeBadgeHtml().includes('全球总决赛殿堂'));
});
