/**
 * 《电竞之路》V3.0 · 1:1 英雄联盟暗金海克斯客户端 + 完整符文重铸树/老符文页 + 抗吧流动弹幕 + 战斗特写动画
 */

import {
  ROLES,
  ROLE_CN,
  resolveSeasonMechanics,
  resolveSeasonOpChamps,
  resolveMatchFormat,
  resolveRosterOverrideKey,
  swapSideRosterOverrides,
  buildRosterStats,
  calcOvr,
} from '../engine/match_rules.js';
import {
  createBpState,
  getCurrentBpStep,
  getUnavailableChampIds,
  applyBpAction,
  undoBpAction,
  swapPickRoles,
  pickAiBpMove,
  resolveTeamCoach,
} from '../engine/bp_engine.js';
import {
  createSimState,
  stepSimNode,
  resolveSpecialChoice,
  setSimRealismMode,
  protagonistBuyItem,
  protagonistSellItem,
  protagonistAutoBuy,
  isFeatsQuestUnlocked,
  formatPlayerFullName,
  RIFT_TOWERS,
} from '../engine/sim_engine.js';
import { getMoraleMeta } from '../engine/player_traits.js';
import {
  SHOP_CATEGORIES,
  SHOP_STAT_FILTERS,
  SHOP_TIERS,
  SHOP_ITEMS_BY_ID,
  getItemIconUrl,
  getSeasonShopItems,
  getSeasonItemFrom,
  getEffectiveItemTier,
  isItemMythicInSeason,
  calcEffectiveItemCost,
  evaluateInventoryCombatState,
} from '../engine/shop_data.js';
import {
  SUMMONER_SPELLS,
  RUNE_TREES,
  STAT_SHARDS,
  CLASSIC_RUNE_SLOTS,
  CLASSIC_KEYSTONES,
  getDefaultLoadout,
  formatLoadoutSummary,
} from '../engine/loadout_data.js';
import {
  compileBpDirective,
  compileStageDirective,
  compileMatchDirective,
  buildMvuSyncPatch,
  compileCoachMatchDirective,
  compileCoachSingleGameDirective,
  compileCoachOffseasonDirective,
  compileOffseasonNegotiationDirective,
  compileCareerTransitionDirective,
  compileLegendComebackDirective,
  compileOwnerBusinessDirective,
  compileOwnerWeeklyDigestDirective,
  compileBatchSimDigestDirective,
} from '../engine/report_compiler.js';
import {
  initOwnerWorldState,
  toggleUserHat,
  registerUserAsPlayerOnRoster,
  createCustomClubInWorld,
  signSponsorDeal,
  updateClubInvestments,
  getAvailableCoachesForHire,
  hireHeadCoach,
  fireHeadCoach,
  scoutAcademyProspects,
  signAcademyProspect,
  promoteAcademyPlayer,
  sellAcademyPlayer,
  estimateBuyoutFee,
  poachOrSignPlayerAsOwner,
  takeBridgeLoan,
  raiseEquityFinancing,
  resolvePrCrisis,
  ownerForceStarterOverride,
  simulateOwnerOrdinaryMatches,
  simulateMatchesBatch,
  settleOwnerSeasonFinance,
  transitionToOwnerMode,
  resolveMatchDayControlMode,
  getPlayableClubsForSeasonRegion,
  getClubRosterMissingRoles,
  fillCustomClubEmergencyRoster,
  injectPersonalCashToClub,
  withdrawOwnerDividend,
  setIdentityGrowthFocus,
  attemptIdentityBreakthrough,
  grantIdentityHonorGrowth,
  applyCoachMatchGrowth,
  buildEraMvuPatch,
  hydrateGrowthStateFromMvu,
} from '../engine/owner_engine.js';
import {
  createEraWorld,
  advanceLeagueToNextUserMatch,
  recordUserMatchResult,
  syncEraWorldFromMvuContext,
  calibrateEraClubStateManually,
  markStorySynced,
  acceptCoachJobOffer,
  prepareOffseasonMarketPreview,
  runOffseasonEvolution,
  getRetiredLegendsForWorld,
  unretireLegendToFreeAgency,
  getClubImportRuleStatus,
  backfillWorldNationalities,
  serializeEraWorld,
  deserializeEraWorld,
  saveEraWorldToStorage,
  loadEraWorldFromStorage,
} from '../engine/era_sandbox.js';
import {
  swapClubStarterAndBench,
  demoteClubStarterToBench,
  setCoachPreMatchTraining,
  setCoachTacticalBoard,
  stepCoachAutoWave,
  runCoachAutoFullGame,
  applyLockerRoomAdjustment,
  createCoachWatchSim,
  resolveActiveClubCoach,
  getIdentityPermissions,
  promoteInterimCoachToPermanent,
  transitionPlayerToCoach,
  COACH_ROLE_ORIGINS,
  COACH_EARLY_PLANS,
  COACH_FIGHT_PLANS,
  COACH_TRAINING_OPTIONS,
  LOCKER_ROOM_SPEECHES,
} from '../engine/coach_engine.js';
import {
  resolveClubTheme,
  buildThemeCssVars,
} from '../engine/club_themes.js';
import {
  buildAvatarIndex,
  renderPersonAvatarHtml,
  saveCustomAvatar,
} from '../engine/avatar_resolver.js';
import {
  TerminalMusicPlayer,
  shouldShowExtensionPhoneDock,
  resolveActiveTerminalTheme,
  getActiveClubAndYear,
  renderUnifiedTerminalView,
  renderLeagueChronicleView,
  renderClubRosterModal,
} from './terminal_phone.js';
import {
  renderCoachMatchdayView,
  renderOffseasonModal,
} from './coach_match_view.js';
import {
  pickSeasonCasters,
  reactToBpMove,
  reactToSimEvent,
} from '../engine/live_commentary.js';
import { soundEngine } from '../engine/sound_engine.js';
import { preloadMatchSpells, getCachedChampionSpells } from '../engine/spell_loader.js';
import { detectTeamCombos, evaluateTeamTacticalBonus } from '../engine/tactics_engine.js';
import {
  buildLiveDbIndex,
  resolvePlayerSeasonProfile,
  filterProfileByDivergence,
  buildAiContextInjection,
  togglePersonGenderBend,
  findPersonInDb,
  buildGenderBendProfile,
  saveCustomPerson,
  deleteCustomPerson,
  buildCustomPersonAiPrompt,
  resolveCoachStatus,
  resolvePostCareerStatus,
  resolveManagementStatus,
} from '../engine/live_db.js';
import {
  buildChampionAliasIndex,
  resolveChampionId,
  normalizeSignatureEntry,
  resolveProtagonistProficiency,
  resolveNpcProficiency,
  isChampionInSignatureList,
} from '../engine/champion_alias.js';
import {
  readProtagonistContext,
  copyText,
  sendDirectiveToSillyTavern,
  syncEraWorldToMvu,
  loadArchiveOverlay,
  saveArchiveOverlay,
  getRecentChatText,
  applyLiveDbExtensionPrompt,
  subscribeStLiveDbHook,
  subscribeAiReplyRendered,
  getCurrentChatId,
  hasLegacyV25PhoneDom,
  detectSideFromChatText,
  detectMatchTypeFromChatText,
  generateWithMainApi,
} from './st_bridge.js';

const SPLASH_CDN = 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class EsportsMatchApp {
  constructor({
    seasons,
    champions,
    seasonMeta = {},
    highlightIndex = {},
    esportsDb = { people: {}, clubs: {} },
    eraMilestones = { seasons: {} },
    rookieClasses = { classes: {} },
    clubThemes = { themes: {}, eraLineages: {}, aliases: {} },
    regionalEraClubs = { seasons: {} },
    personAvatars = { avatars: {} },
    seasonLore = { seasons: {} },
    mountRoot = document.body,
  }) {
    this.seasons = seasons;
    this.champions = champions;
    this.seasonMeta = seasonMeta;
    this.highlightIndex = highlightIndex;
    this.esportsDb = esportsDb || { people: {}, clubs: {} };
    this.eraMilestones = eraMilestones || { seasons: {} };
    this.rookieClasses = rookieClasses || { classes: {} };
    this.clubThemes = clubThemes || { themes: {}, eraLineages: {}, aliases: {} };
    this.regionalEraClubs = regionalEraClubs || { seasons: {} };
    this.personAvatars = personAvatars || { avatars: {} };
    this.seasonLore = seasonLore || { seasons: {} };
    this.avatarIndex = buildAvatarIndex(this.personAvatars, this.esportsDb);
    this.pendingAvatarUploadPerson = null;
    this.liveDbIndex = buildLiveDbIndex(this.esportsDb);
    this.championsById = Object.fromEntries(champions.map((c) => [c.id, c]));
    this.championAliasIndex = buildChampionAliasIndex(champions);
    this.mountRoot = mountRoot;
    this._cleanups = [];
    this._asyncActionLocks = new Set();

    // 5 幕：SETUP -> BP (BP中显示英雄池，BP完成自动切为1:1符文整备台) -> BP_REPORT -> SIM (全景地图/特写战斗) -> MATCH_REPORT
    this.stage = 'SETUP';
    this.simViewMode = 'MAP'; // MAP | SKIRMISH
    this.isOpen = false;
    this.showManualOverride = false;
    this.showShopModal = false;
    this.shopCategory = 'ALL';
    this.shopStatFilter = 'ALL';
    this.shopSearchQuery = '';
    this.shopSelectedItemId = null;
    this.shopSelectedBagSlot = null;
    this.activeClashPopup = null;
    this.pendingStageSendModal = null;
    this.reportSendMode = 'STAGE'; // 'STAGE' 分段实时发AI | 'FULL' 整场统一发AI
    this.realismMode = 'REALISTIC'; // 'REALISTIC' 真实5v5电竞（默认） | 'LEGEND' 传奇主角爽文模式
    this.bpCoaches = { BLUE: null, RED: null };
    this.danmakuEnabled = true;
    this.roleFilter = 'ALL';
    this.searchQuery = '';
    this.swapSelection = null;
    this.activeLoadoutRole = null;
    this.loadouts = { BLUE: {}, RED: {} };

    this.bpExtraNote = '';
    this.bpDirective = '';
    this.matchExtraNote = '';
    this.matchDirective = '';

    this.liveComments = [];
    this.flyingDanmaku = []; // { id, text, top, dur, color }
    this.danmakuSeq = 0;

    this.series = {
      bo: 'BO3',
      gameNum: 1,
      scoreBlue: 0,
      scoreRed: 0,
      fearlessUsedIds: [],
      prevGameSummary: null,
      gameHistory: [],
    };
    this.viewingHistoryGameNum = null;
    this.showSeriesSubModal = false;
    this.seriesSubNote = '';
    this.unifiedShotcallDefault = false;
    this.spellsByChampId = {};
    this.skirmishTimers = [];
    this.skirmishFrameIdx = 0;
    this.activeCinematic = null; // 仅用于纯净无真人脸的开战/水晶胜负过场
    this.showStatsDrawer = false;
    this.customRosterOverrides = {};
    this.showDbPanel = false;
    this.dbTab = 'PEOPLE'; // PEOPLE | CLUBS
    this.dbTypeFilter = 'ALL'; // ALL | 选手 | 教练 | 解说 | 女
    this.dbSearch = '';
    this.dbSelectedKey = null;
    this.dbListScrollTop = 0;
    this._scrollPositions = {};
    this.zoomedAvatar = null;
    this.lastInjectionInfo = { matchedPeople: [], matchedClubs: [], text: '' };

    this.ctx = readProtagonistContext();
    this.config = this.buildDefaultConfig(this.ctx);
    this.series.bo = this.config.bo;
    const initYear = Number(String(this.config.date || '').slice(0, 4)) || (2010 + resolveSeasonMechanics(this.config.seasonId, this.config.date).seasonNum);
    this.overlay = loadArchiveOverlay(initYear);
    this.bp = null;
    this.sim = null;

    // V3.0 悬浮球小手机 + 自动宽屏赛场 + 俱乐部年份换肤状态
    this.shellMode = 'PHONE'; // PHONE (默认侧边小手机) | WIDE (比赛日/资料库自动宽屏)
    this.activeNavTab = 'TERMINAL'; // TERMINAL | MATCH | LEAGUE
    this.phoneSubTab = 'profile'; // profile | club | schedule | league | social | career
    this.chronicleFilter = 'ALL'; // ALL | DYNAMIC | HISTORICAL
    this.selectedSocialPersonIdx = null;
    this.terminalIdentity = this.ctx.identityMode || 'player';
    this.leagueRegionTab = this.ctx.region || 'LPL';
    this.leagueSubTab = 'standings'; // standings | free_agents | retired | chronicle
    this.faRoleFilter = 'ALL';
    this.faSearch = '';
    this.faSort = 'ovr';
    this.retiredSearch = '';
    this.inspectedClubTag = null;
    this.lockedThemeCode = '';
    try { this.lockedThemeCode = localStorage.getItem('em_v3_locked_theme_v1') || ''; } catch (_) {}
    this.reportPromptStyle = 'realistic'; // 'realistic' (默认去词条污染) | 'meme' (保留特性/玩梗词条)
    try {
      const savedStyle = localStorage.getItem('em_report_prompt_style_v1');
      if (savedStyle === 'realistic' || savedStyle === 'meme') this.reportPromptStyle = savedStyle;
    } catch (_) {}
    this.activeSpellSlot = 'F'; // 'D' | 'F'
    this.shopMobileTab = 'CATALOG'; // 'CATALOG' | 'DETAIL'
    this.showSettingsMenu = false;
    this.showEraWizard = false;
    this.showOffseasonModal = false;
    this.showScrimModal = false;
    this.scrimDraft = null;
    this.eraSetupDraft = null;
    this.offseasonDraft = null;
    this.activeCoachMatch = null;
    this.activeEraPlayerMatch = null;
    this.coachMatchSession = null;
    this.coachBpMode = false;
    this.coachWatchTimer = null;
    this.lastAdvanceHighlights = [];
    this.lastCoachDirective = '';
    this.awaitingCoachStoryReply = false;
    this.musicPlayer = new TerminalMusicPlayer();

    this.currentChatId = getCurrentChatId();
    this.eraWorld = loadEraWorldFromStorage(this.currentChatId);
    if (this.eraWorld) backfillWorldNationalities(this.eraWorld, this.esportsDb);
    this.batchSimCount = 3;
    this.batchSimStopOnKey = true;
    this.simBatchModal = null;
    this.ownerStoryModal = null;
    this.coachMarketRegion = 'ALL';
    this.coachMarketTier = 'ALL';
    this.coachMarketSort = 'avg';
    this.academyScoutRole = 'TOP';
    this.autoHydrateEraWorldFromOpeningOrMvu();
    if (this.eraWorld?.meta?.mode === 'coach') {
      this.terminalIdentity = 'coach';
    } else if (this.eraWorld?.meta?.mode === 'owner') {
      this.terminalIdentity = 'owner';
    }
    this.restoreActiveMatchSnapshot(this.currentChatId);
  }

  /**
   * 接收角色卡开局页推送的完整建档配置，立刻创建并同步动态沙盒世界（零重复填写！）
   */
  syncWorldFromOpeningSetup(payload = {}) {
    if (!payload || typeof payload !== 'object') return { ok: false, reason: 'EMPTY_PAYLOAD' };
    const rawMode = String(payload.mode || 'player').toLowerCase();
    const mode = rawMode === 'manager' || rawMode === 'gm' || rawMode === 'owner'
      ? 'owner'
      : rawMode === 'coach'
        ? 'coach'
        : 'player';
    const startSeason = String(payload.season || this.ctx?.seasonId || 'S15').toUpperCase();
    const region = String(payload.region || this.ctx?.region || 'LPL').toUpperCase() === 'LCK' ? 'LCK' : 'LPL';
    const worldlineMode = String(payload.worldline || '').includes('锚定') || payload.worldlineMode === 'anchored' ? 'anchored' : 'free';
    const userName = String(payload.userName || this.ctx?.ign || '主角').trim() || '主角';
    const teamsInReg = getPlayableClubsForSeasonRegion(startSeason, region, this.seasons, this.regionalEraClubs, this.esportsDb);
    const reqClub = String(payload.clubTag || '').trim().toUpperCase();
    const clubTag = (reqClub && reqClub !== 'NONE' && reqClub !== '待定' && teamsInReg.some((t) => t.tag === reqClub))
      ? reqClub
      : (teamsInReg[0]?.tag || 'BLG');

    this.eraWorld = createEraWorld({
      startSeason,
      mode,
      worldlineMode,
      userClubTag: clubTag,
      userName,
      coachRoleOrigin: payload.coachRoleOrigin || 'head_coach',
      coachAttributes: payload.coachAttributes || null,
      coachAdvantages: payload.coachAdvantages || [],
      coachWeaknesses: payload.coachWeaknesses || [],
      familyBackground: payload.familyBackground || 'ordinary',
      seasons: this.seasons,
      db: this.esportsDb,
      milestones: this.eraMilestones,
      rookieClasses: this.rookieClasses,
      regionalEraClubs: this.regionalEraClubs,
      seed: Date.now() & 0xfffffff,
    });

    if (mode === 'owner') {
      if (payload.customClub && payload.customClub.tag) {
        createCustomClubInWorld(this.eraWorld, {
          name: payload.customClub.name || '星耀电竞俱乐部',
          tag: payload.customClub.tag,
          region,
          city: payload.customClub.city || '上海',
          primaryColor: payload.customClub.primaryColor || '#f59e0b',
          secondaryColor: payload.customClub.secondaryColor || '#38bdf8',
          crestId: payload.customClub.crestId || 'dragon',
          entryMode: payload.customClub.entryMode === 'expand' ? 'expand' : 'replace',
          replaceTag: payload.customClub.replaceTag || (reqClub !== 'NONE' ? reqClub : ''),
          inheritRoster: Boolean(payload.customClub.inheritRoster),
          db: this.esportsDb,
        });
      }
      initOwnerWorldState(this.eraWorld, {
        identityType: 'owner',
        capitalBackground: payload.capitalBackground || 'industrial',
        capPolicy: payload.capPolicy || 'auto',
        ownerAttributes: payload.ownerAttributes || null,
        ownerAdvantages: payload.ownerAdvantages || [],
        ownerWeaknesses: payload.ownerWeaknesses || [],
        concurrentCoach: Boolean(payload.concurrentCoach),
        concurrentCoachAttributes: payload.concurrentCoachAttributes || null,
        concurrentCoachAdvantages: payload.concurrentCoachAdvantages || [],
        concurrentCoachWeaknesses: payload.concurrentCoachWeaknesses || [],
        concurrentPlayer: Boolean(payload.concurrentPlayer),
        concurrentPlayerRole: payload.concurrentPlayerRole || 'ADC',
        concurrentPlayerOvr: payload.concurrentPlayerOvr ?? null,
        concurrentPlayerTraits: payload.concurrentPlayerTraits || [],
        concurrentPlayerChamps: payload.concurrentPlayerChamps || [],
        db: this.esportsDb,
      });
    } else if (mode === 'coach' && payload.concurrentPlayer) {
      registerUserAsPlayerOnRoster(this.eraWorld, {
        ign: userName,
        role: payload.concurrentPlayerRole || 'MID',
        ovr: payload.concurrentPlayerOvr ?? null,
        putInStarter: Boolean(payload.concurrentPlayerStarter),
        signatures: payload.concurrentPlayerChamps || [],
        playerTraits: payload.concurrentPlayerTraits || [],
      });
    } else if (mode === 'player') {
      const pCtx = this.ctx?.fromLiveCard
        ? { ...this.ctx, ign: userName || this.ctx.ign }
        : {
            ign: userName,
            realName: userName,
            role: payload.role || this.ctx?.role || 'MID',
            playerEvalOvr: payload.ovr || this.ctx?.playerEvalOvr || 82,
            signatures: payload.champs || this.ctx?.signatures || [],
          };
      syncEraWorldFromMvuContext(this.eraWorld, pCtx, {
        db: this.esportsDb,
        syncRoster: true,
        syncRecord: true,
        syncStandings: true,
      });
    }

    this.terminalIdentity = mode;
    this.leagueRegionTab = region;
    this.phoneSubTab = 'profile';
    this.showEraWizard = false;
    this.activeCoachMatch = null;
    this.activeEraPlayerMatch = null;
    this.coachMatchSession = null;
    this.simBatchModal = null;
    this.persistEraWorld();
    this.syncLegacyPhoneAvoidance();
    this.refreshLiveDbInjection();
    if (this.isOpen) this.render();
    try {
      const t = resolveActiveTerminalTheme(this);
      this.toast(`✅ 已自动同步开局设定：${this.eraWorld.meta.currentYear}（${startSeason}）${this.eraWorld.meta.userClubTag} · 主题「${t.name}」`);
    } catch (_) {}
    return { ok: true, clubTag: this.eraWorld.meta.userClubTag, season: startSeason, mode };
  }

  /**
   * 双保险自动同步：优先消费开局页写入的 pending payload，其次自动从角色卡 MVU 恢复动态世界！
   */
  autoHydrateEraWorldFromOpeningOrMvu(force = false) {
    // 1) 检查开局页通过 localStorage 传递的最新建档载荷（15 分钟内有效）
    try {
      const key = 'em_v3_pending_opening_sync_v1';
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (!parsed.ts || (Date.now() - Number(parsed.ts)) < 15 * 60 * 1000)) {
          localStorage.removeItem(key);
          return this.syncWorldFromOpeningSetup(parsed);
        }
        localStorage.removeItem(key);
      }
    } catch (_) {}

    // 2) 若当前聊天尚未建立动态世界，或检测到旧世界误回退到原队而 MVU 已是自建新俱乐部，则全自动建档同步！
    const ctx = this.ctx || readProtagonistContext();
    if (!ctx?.fromLiveCard) return null;
    const teamTag = String(ctx.teamTag || '').trim().toUpperCase();
    const ign = String(ctx.ign || ctx.realName || '').trim();
    if (!teamTag || teamTag === '待定' || !ign || ign === '待定') return null;

    const oi = ctx.ownerInfo || {};
    const ci = ctx.coachInfo || {};
    const idMode = (ctx.identityMode === 'owner' || ctx.identityMode === 'gm')
      ? 'owner'
      : ctx.identityMode === 'coach'
        ? 'coach'
        : 'player';
    const regionVal = ctx.region === 'LCK' ? 'LCK' : 'LPL';
    const seasonVal = String(ctx.seasonId || 'S15').toUpperCase();
    const teamsInReg = getPlayableClubsForSeasonRegion(seasonVal, regionVal, this.seasons, this.regionalEraClubs, this.esportsDb);
    const isCustomFromMvu = Boolean(
      idMode === 'owner' && (
        oi.自建俱乐部 === true ||
        oi.入驻方式 === 'expand' ||
        oi.入驻方式 === 'replace' ||
        String(ctx.clubInfo?.战队层级 || '').includes('自建') ||
        (teamTag && teamTag !== 'NONE' && !teamsInReg.some((t) => t.tag === teamTag))
      )
    );
    const needRepairCustomMismatch = Boolean(
      this.eraWorld &&
      isCustomFromMvu &&
      this.eraWorld.meta?.userClubTag !== teamTag &&
      !this.eraWorld.clubs?.[teamTag]
    );
    if (this.eraWorld && !force && !needRepairCustomMismatch) {
      // 已有旧档/进行中存档：持续静默同步正文 MVU 里的主角首发、截胡转会与更新后的赛季战绩！
      const liveSync = syncEraWorldFromMvuContext(this.eraWorld, ctx, {
        db: this.esportsDb,
        syncRoster: true,
        syncRecord: true,
        syncStandings: true,
      });
      if (liveSync?.changed) {
        this.persistEraWorld();
      }
      return null;
    }

    const parseList = (v) => String(v || '').split(/[、,，/]+/).map((s) => s.trim()).filter((s) => s && s !== '暂无');
    const bgStr = String(oi.资本背景 || '');
    const capBg = bgStr.includes('前职业') ? 'ex_pro' : bgStr.includes('大鳄') || bgStr.includes('财团') ? 'conglomerate' : bgStr.includes('富二代') || bgStr.includes('豪门') ? 'tycoon' : 'industrial';
    const coachOrigStr = String(ci.原始出身 || '');
    const coachOrigin = coachOrigStr.includes('前职业')
      ? 'ex_pro_coach'
      : coachOrigStr.includes('分析')
        ? 'analyst'
        : coachOrigStr.includes('青训')
          ? 'youth_coach'
          : coachOrigStr.includes('助教')
            ? 'assistant_coach'
            : coachOrigStr.includes('总监')
              ? 'director'
              : 'head_coach';

    const customClub = isCustomFromMvu
      ? {
          name: String(oi.自建全称 || `${teamTag} 电竞俱乐部`).trim(),
          tag: String(oi.自建简称 || teamTag).trim().toUpperCase(),
          city: String(oi.自建主场 || ctx.location || '上海').trim(),
          entryMode: (oi.入驻方式 === 'replace' || (oi.顶替目标 && oi.顶替目标 !== 'NONE')) ? 'replace' : 'expand',
          replaceTag: (oi.顶替目标 && oi.顶替目标 !== 'NONE') ? String(oi.顶替目标).trim().toUpperCase() : '',
        }
      : null;

    const rawConcRole = String(oi.兼任选手位置 || ci.兼任选手位置 || '').trim();
    const roleMapCn = { 上单: 'TOP', 打野: 'JUG', 中单: 'MID', 射手: 'ADC', 下路: 'ADC', 辅助: 'SUP', TOP: 'TOP', JUG: 'JUG', MID: 'MID', ADC: 'ADC', SUP: 'SUP' };
    const concRole = roleMapCn[rawConcRole] || ctx.role || 'MID';
    const concOvrRaw = Number(oi.兼任选手评分 || ci.兼任选手评分 || ctx.playerEvalOvr) || (Object.keys(ctx.ability || {}).length ? calcOvr(ctx.ability, concRole) : null);

    const syncRes = this.syncWorldFromOpeningSetup({
      mode: idMode,
      season: seasonVal,
      region: regionVal,
      clubTag: teamTag,
      customClub,
      capPolicy: oi.工资帽策略 || 'auto',
      userName: ign,
      worldlineMode: String(ctx.worldlineMode || '').includes('锚定') ? 'anchored' : 'free',
      coachRoleOrigin: coachOrigin,
      coachAttributes: ci.BP博弈 ? {
        draft: Number(ci.BP博弈) || 76,
        macro: Number(ci.战术运营) || 76,
        adapt: Number(ci.临场应变) || 75,
        morale: Number(ci.更衣室掌控) || 75,
        scouting: Number(ci.眼光识才) || 74,
        composure: Number(ci.公关抗压) || 75,
      } : null,
      coachAdvantages: parseList(ci.优势特质),
      coachWeaknesses: parseList(ci.弱点词条),
      capitalBackground: capBg,
      ownerAttributes: oi.商业运作 ? {
        commerce: Number(oi.商业运作) || 76,
        negotiation: Number(oi.转会谈判) || 76,
        scouting: Number(oi.球探眼光) || 75,
        prestige: Number(oi.更衣室威望) || 76,
        pr: Number(oi.公关操盘) || 75,
        capital: Number(oi.资本手腕) || 76,
      } : null,
      ownerAdvantages: parseList(oi.优势特质),
      ownerWeaknesses: parseList(oi.弱点词条),
      concurrentCoach: Boolean(oi.兼任主教练),
      concurrentCoachAttributes: oi.兼任主教练 && ci.BP博弈 ? {
        draft: Number(ci.BP博弈) || 75,
        macro: Number(ci.战术运营) || 75,
        adapt: Number(ci.临场应变) || 75,
        morale: Number(ci.更衣室掌控) || 75,
        scouting: Number(ci.眼光识才) || 74,
        composure: Number(ci.公关抗压) || 75,
      } : null,
      concurrentCoachAdvantages: oi.兼任主教练 ? parseList(ci.优势特质) : [],
      concurrentCoachWeaknesses: oi.兼任主教练 ? parseList(ci.弱点词条) : [],
      concurrentPlayer: Boolean(oi.兼任选手 || ci.兼任选手),
      concurrentPlayerRole: concRole,
      concurrentPlayerOvr: concOvrRaw,
      concurrentPlayerChamps: Array.isArray(ctx.signatures) ? [...ctx.signatures] : [],
    });
    if (syncRes?.ok && this.eraWorld) {
      hydrateGrowthStateFromMvu(this.eraWorld, { coachInfo: ci, ownerInfo: oi });
      this.persistEraWorld();
    }
    return syncRes;
  }

  async runExclusiveAsync(lockKey, fn) {
    if (!this._asyncActionLocks) this._asyncActionLocks = new Set();
    if (this._asyncActionLocks.has(lockKey)) {
      this.toast('⏳ 正在处理中，请勿重复连点…');
      return null;
    }
    this._asyncActionLocks.add(lockKey);
    try {
      return await fn();
    } finally {
      this._asyncActionLocks.delete(lockKey);
    }
  }

  persistEraWorld({ includeWorldDate = false } = {}) {
    if (!this.eraWorld) return false;
    this.currentChatId = getCurrentChatId();
    const saved = saveEraWorldToStorage(this.currentChatId, this.eraWorld);
    try {
      const mvuPatch = buildEraMvuPatch(this.eraWorld, { includeWorldDate });
      if (mvuPatch) syncEraWorldToMvu(mvuPatch);
    } catch (_) {}
    return saved;
  }

  resetEraSessionUiState() {
    this.activeCoachMatch = null;
    this.activeEraPlayerMatch = null;
    this.coachMatchSession = null;
    this.coachBpMode = false;
    this.simBatchModal = null;
    this.ownerStoryModal = null;
    this.offseasonDraft = null;
    this.inspectedClubTag = null;
    this.showOffseasonModal = false;
    this.showCoachHireModal = false;
    this.showCustomClubModal = false;
    this.showEraCalibrateModal = false;
    this.showScrimModal = false;
    this.awaitingCoachStoryReply = false;
    this.lastCoachDirective = '';
    this.stopCoachAutoWatch();
  }

  guardCanStartMatch({ checkStorySync = true } = {}) {
    if (!this.eraWorld) return true;
    if (checkStorySync && this.eraWorld.meta?.pendingStorySync) {
      this.toast('📖 上一场赛后剧情尚未同步解锁，请先发战报给酒馆 AI 或点顶部黄色横幅「✅ 已读剧情 · 手动解锁」！');
      return false;
    }
    const missing = getClubRosterMissingRoles(this.eraWorld);
    if (missing.length > 0) {
      this.toast(`⚠️ 首发 5 人尚未凑齐（缺 ${missing.map((r) => ROLE_CN[r] || r).join('、')}），请先签满 5 人再开赛！`);
      return false;
    }
    const impCheck = getClubImportRuleStatus(this.eraWorld);
    if (!impCheck.ok) {
      this.toast(impCheck.message);
      return false;
    }
    return true;
  }

  rebuildCurrentMatchDirective() {
    if (!this.sim || !this.bp) return;
    this.matchDirective = compileMatchDirective({
      sim: this.sim,
      bp: this.bp,
      championsById: this.championsById,
      seasonInfo: this.seasons[this.config.seasonId],
      extraNote: this.matchExtraNote,
      genderBendMode: this.ctx.genderBendMode || '关闭',
      defeatGbConfig: this.defeatGbConfig,
      isScrim: Boolean(this.isScrim),
      seriesHistory: this.series.gameHistory,
      seriesOver: this.isCurrentSeriesOver(),
      promptStyle: this.reportPromptStyle || 'realistic',
    });
    const curH = (this.series.gameHistory || []).find((x) => x.gameNum === this.series.gameNum);
    if (curH) curH.directive = this.matchDirective;
  }

  hasActiveInProgressMatch() {
    const playerInProgress = Boolean(
      (this.stage === 'BP' && this.bp) ||
      (this.stage === 'BP_REPORT' && this.bp) ||
      (this.stage === 'SIM' && this.sim) ||
      (this.stage === 'MATCH_REPORT' && this.sim && !this.isCurrentSeriesOver())
    );
    const coachInProgress = Boolean(
      this.coachMatchSession && this.coachMatchSession.phase !== 'SERIES_END'
    );
    return playerInProgress || coachInProgress;
  }

  getActiveMatchResumeLabel() {
    if (this.coachMatchSession && this.coachMatchSession.phase !== 'SERIES_END') {
      const cm = this.coachMatchSession;
      const phMap = { PRE_BP: '赛前准备', WATCH: '台下观战中', LOCKER_ROOM: 'BO 局间休息室' };
      const ph = this.coachBpMode ? '主教练 BP 中' : (phMap[cm.phase] || '进行中');
      return `${cm.match?.blueTag || ''} vs ${cm.match?.redTag || ''} · 第 ${cm.gameNum} 局（${ph}）`;
    }
    const stageMap = {
      BP: this.bp?.finished ? 'BP 已完成 · 待确认开打' : 'BP 选人进行中',
      BP_REPORT: 'BP 战报已生成 · 待进入峡谷开打',
      SIM: `峡谷对局进行中（${this.sim?.minute || 0}分钟）`,
      MATCH_REPORT: '单局已结算 · 待进入下一局',
    };
    return `${this.config?.blueTeamTag || ''} vs ${this.config?.redTeamTag || ''} · 第 ${this.series?.gameNum || 1} 局（${stageMap[this.stage] || '进行中'}）`;
  }

  getActiveMatchStorageKey(chatId = this.currentChatId) {
    return `em_active_match_v1::${String(chatId || 'preview_default')}`;
  }

  persistActiveMatchSnapshot() {
    if (typeof localStorage === 'undefined') return;
    const key = this.getActiveMatchStorageKey(this.currentChatId);
    try {
      if (!this.hasActiveInProgressMatch()) {
        localStorage.removeItem(key);
        return;
      }
      const payload = {
        v: 1,
        savedAt: Date.now(),
        stage: this.stage,
        config: this.config,
        series: this.series,
        bp: this.bp,
        bpCoaches: this.bpCoaches,
        loadouts: this.loadouts,
        bpDirective: this.bpDirective,
        matchDirective: this.matchDirective,
        bpExtraNote: this.bpExtraNote,
        matchExtraNote: this.matchExtraNote,
        isScrim: Boolean(this.isScrim),
        activeEraPlayerMatchId: this.activeEraPlayerMatch?.id || null,
        sim: this.sim,
        coachMatchSession: this.coachMatchSession,
        coachBpMode: Boolean(this.coachBpMode),
        customRosterOverrides: this.customRosterOverrides,
        sideSelectionNote: this.sideSelectionNote,
      };
      localStorage.setItem(key, JSON.stringify(payload));
    } catch (_) {}
  }

  restoreActiveMatchSnapshot(chatId = this.currentChatId) {
    if (typeof localStorage === 'undefined') return false;
    const key = this.getActiveMatchStorageKey(chatId);
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return false;
      const snap = JSON.parse(raw);
      if (!snap || typeof snap !== 'object' || snap.v !== 1) return false;
      // 超过 72 小时的陈旧残留快照自动清理
      if (snap.savedAt && Date.now() - Number(snap.savedAt) > 72 * 3600 * 1000) {
        localStorage.removeItem(key);
        return false;
      }
      if (snap.config && typeof snap.config === 'object') this.config = { ...this.config, ...snap.config };
      if (snap.series && typeof snap.series === 'object') this.series = { ...this.series, ...snap.series };
      if (snap.stage) this.stage = snap.stage;
      this.bp = snap.bp || null;
      this.bpCoaches = snap.bpCoaches || null;
      if (snap.loadouts) this.loadouts = snap.loadouts;
      this.bpDirective = snap.bpDirective || '';
      this.matchDirective = snap.matchDirective || '';
      this.bpExtraNote = snap.bpExtraNote || '';
      this.matchExtraNote = snap.matchExtraNote || '';
      this.isScrim = Boolean(snap.isScrim);
      this.sim = snap.sim || null;
      this.coachMatchSession = snap.coachMatchSession || null;
      this.coachBpMode = Boolean(snap.coachBpMode);
      if (snap.customRosterOverrides && typeof snap.customRosterOverrides === 'object') {
        this.customRosterOverrides = snap.customRosterOverrides;
      }
      this.sideSelectionNote = snap.sideSelectionNote || '';
      if (snap.activeEraPlayerMatchId && this.eraWorld?.schedule) {
        this.activeEraPlayerMatch = this.eraWorld.schedule.find((m) => m.id === snap.activeEraPlayerMatchId) || null;
      } else {
        this.activeEraPlayerMatch = null;
      }
      if (!this.hasActiveInProgressMatch()) {
        localStorage.removeItem(key);
        return false;
      }
      return true;
    } catch (_) {
      try { localStorage.removeItem(key); } catch (__) {}
      return false;
    }
  }

  abandonActiveMatch() {
    this.stopCoachAutoWatch();
    this.bp = null;
    this.sim = null;
    this.bpCoaches = null;
    this.bpDirective = '';
    this.matchDirective = '';
    this.coachMatchSession = null;
    this.coachBpMode = false;
    this.showShopModal = false;
    this.activeClashPopup = null;
    this.stage = 'SETUP';
    this.series = { bo: this.config?.bo || 'BO3', gameNum: 1, scoreBlue: 0, scoreRed: 0, fearlessUsedIds: [], prevGameSummary: null, gameHistory: [] };
    this.activeNavTab = 'TERMINAL';
    this.shellMode = 'PHONE';
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(this.getActiveMatchStorageKey(this.currentChatId));
    } catch (_) {}
    this.toast('🗑️ 已放弃并清空未完成的对局进度');
    this.render();
  }

  reloadEraWorldForActiveChat() {
    const nextChatId = getCurrentChatId();
    if (nextChatId !== this.currentChatId) {
      // 若正在打 BP/局内时宿主短暂读不到 chatId 退回 preview_default，绝不误清空进行中的比赛！
      if (nextChatId === 'preview_default' && this.currentChatId && this.currentChatId !== 'preview_default' && this.hasActiveInProgressMatch()) {
        return;
      }
      this.currentChatId = nextChatId;
      this.eraWorld = loadEraWorldFromStorage(this.currentChatId);
      if (this.eraWorld) backfillWorldNationalities(this.eraWorld, this.esportsDb);
      this.resetEraSessionUiState();
      this.restoreActiveMatchSnapshot(this.currentChatId);
    }
  }

  stopCoachAutoWatch() {
    if (this.coachWatchTimer) {
      clearInterval(this.coachWatchTimer);
      this.coachWatchTimer = null;
    }
  }

  onSillyTavernAiReplyRendered() {
    if (this.eraWorld?.meta?.pendingStorySync && this.awaitingCoachStoryReply) {
      markStorySynced(this.eraWorld);
      this.awaitingCoachStoryReply = false;
      this.persistEraWorld();
      this.toast('✅ 检测到酒馆 AI 已完成本段赛后剧情演绎，下一比赛日自动解锁！');
      if (this.isOpen) this.render();
    }
  }

  syncLegacyPhoneAvoidance() {
    if (!this.launcherEl) return;
    const isLegacyV25 = !shouldShowExtensionPhoneDock();
    const theme = resolveActiveTerminalTheme(this);
    const { clubTag } = getActiveClubAndYear(this);
    const pendingSync = Boolean(this.eraWorld?.meta?.pendingStorySync);
    const icoEl = this.launcherEl.querySelector('#em-fab-ico');
    const txtEl = this.launcherEl.querySelector('#em-fab-txt');
    const badgeEl = this.launcherEl.querySelector('#em-fab-dot');
    this.launcherEl.style.borderColor = theme.primary || '#c8aa6e';
    if (isLegacyV25) {
      // V2.5 老卡自带旧小手机时，只显示低调的「⚔️ 赛场」避免双手机悬浮球冲突
      if (icoEl) icoEl.innerHTML = '⚔️';
      if (txtEl) txtEl.textContent = '赛场';
    } else {
      if (icoEl) {
        icoEl.innerHTML = theme?.icon
          ? `<img class="em-fab-logo" src="${esc(this.emAsset('teams/' + theme.icon))}" alt="${esc(clubTag)}" />`
          : '📱';
      }
      if (txtEl) txtEl.textContent = clubTag ? `${clubTag} 终端` : '电竞终端';
    }
    if (badgeEl) badgeEl.style.display = pendingSync ? 'block' : 'none';
  }

  initLiveDbAutoInjection() {
    this._cleanups = this._cleanups || [];
    this.refreshLiveDbInjection(false);
    const unsubHook = subscribeStLiveDbHook((isGenStart = false) => {
      this.reloadEraWorldForActiveChat();
      this.syncLegacyPhoneAvoidance();
      this.refreshLiveDbInjection(Boolean(isGenStart));
    });
    if (typeof unsubHook === 'function') this._cleanups.push(unsubHook);
    const unsubReply = subscribeAiReplyRendered(() => this.onSillyTavernAiReplyRendered());
    if (typeof unsubReply === 'function') this._cleanups.push(unsubReply);
  }

  refreshLiveDbInjection(commitTimer = false) {
    const fresh = readProtagonistContext();
    if (fresh.fromLiveCard) {
      this.ctx = fresh;
      const yr = Number(String(fresh.date || '').slice(0, 4)) || 2025;
      this.overlay = loadArchiveOverlay(yr);
      this.autoHydrateEraWorldFromOpeningOrMvu(false);
    }
    const effectiveSeasonId = this.eraWorld?.meta?.currentSeason || this.ctx?.seasonId || this.config.seasonId;
    const effectiveDateStr = this.ctx?.date || this.config.date;
    const curYear = Number(this.eraWorld?.meta?.currentYear) || Number(String(effectiveDateStr || '').slice(0, 4)) || 2025;
    const bluePlayers = this.getTeamPlayers(this.config.blueTeamTag, 'BLUE');
    const redPlayers = this.getTeamPlayers(this.config.redTeamTag, 'RED');
    const recentText = getRecentChatText(2);
    const info = buildAiContextInjection({
      db: this.esportsDb,
      index: this.liveDbIndex,
      overlay: this.overlay,
      recentText,
      blueTag: this.config.blueTeamTag,
      redTag: this.config.redTeamTag,
      bluePlayers,
      redPlayers,
      seasonId: effectiveSeasonId,
      region: this.eraWorld?.meta?.userRegion || this.ctx.region || 'LPL',
      location: this.ctx.location || '',
      seasonObj: this.seasons[effectiveSeasonId] || null,
      dateStr: effectiveDateStr,
      currentYear: curYear,
      ntlMode: this.ctx.ntlMode || '自然暗流',
      genderBendMode: this.ctx.genderBendMode || '关闭',
      eraWorld: this.eraWorld || null,
      seasonLore: this.seasonLore || null,
    });
    // 仅在真正向 AI 发起生成（GENERATION_STARTED）时才推进 4 天生涯事件计时器，防止 UI 点击刷新提前把钩子吞掉！
    if (commitTimer && info.eventTimer?.shouldTrigger && effectiveDateStr) {
      this.overlay.lastEventDate = String(effectiveDateStr).slice(0, 10);
      saveArchiveOverlay(this.overlay);
    }
    this.lastInjectionInfo = info;
    applyLiveDbExtensionPrompt(info.text);
    return info;
  }

  getActiveOpInfo() {
    return resolveSeasonOpChamps(this.seasonMeta, this.config.seasonId, {
      date: this.config.date,
      tournament: this.config.tournament,
      champions: this.champions,
    });
  }

  getCombinedTargetSignatures() {
    const set = new Set();
    for (const rawSig of (this.ctx.signatures || [])) {
      const cid = resolveChampionId(rawSig, this.championAliasIndex);
      set.add(cid || rawSig);
    }
    const userPlayers = this.getTeamPlayers(
      this.config.userSide === 'BLUE' ? this.config.blueTeamTag : this.config.redTeamTag,
      this.config.userSide
    );
    for (const p of userPlayers) {
      for (const rawSg of (p.signatures || [])) {
        const sg = normalizeSignatureEntry(rawSg, this.championAliasIndex);
        if (sg && sg.prof >= 93) set.add(sg.id);
      }
    }
    return [...set].filter(Boolean);
  }

  buildDefaultConfig(ctx, recentChat = '') {
    const sId = this.seasons[ctx.seasonId] ? ctx.seasonId : 'S15';
    const seasonObj = this.seasons[sId];
    const teams = seasonObj?.teams || [];
    const userTeamObj =
      teams.find((t) => t.tag.toUpperCase() === String(ctx.teamTag || '').toUpperCase()) ||
      teams[0] ||
      { tag: 'BLG', tier: '顶级豪门', roster: null };
    const enemyTeamObj =
      teams.find((t) => t.tag.toUpperCase() === String(ctx.opponentTag || '').toUpperCase() && t.tag !== userTeamObj.tag) ||
      teams.find((t) => t.tag !== userTeamObj.tag) ||
      { tag: 'TES', tier: '顶级豪门', roster: null };

    const dateStr = ctx.date || `${seasonObj?.year || 2025}-03-15`;
    const fmt = resolveMatchFormat({
      seasonId: sId,
      date: dateStr,
      region: ctx.region || 'LPL',
      eventName: ctx.currentMatchEvent || '',
      roundName: ctx.currentMatchRound || '',
      mvuBo: ctx.currentMatchBo ?? null,
      chatText: recentChat,
      seasonName: seasonObj?.name || sId,
    });
    return {
      seasonId: sId,
      date: dateStr,
      tournament: fmt.tournament,
      bo: fmt.bo,
      fearless: fmt.fearless,
      userSide: 'BLUE',
      userRole: ctx.role || 'MID',
      userIgn: ctx.ign || 'Starlight',
      blueTeamTag: userTeamObj.tag,
      redTeamTag: enemyTeamObj.tag,
    };
  }

  mount() {
    if (this.launcherEl) return;
    this.launcherEl = document.createElement('button');
    this.launcherEl.type = 'button';
    this.launcherEl.className = 'em-launcher em-phone-fab';
    this.launcherEl.title = '点击打开电竞终端小手机 · 按住可自由拖动位置';
    this.launcherEl.innerHTML = `
      <span class="em-launcher-ico" id="em-fab-ico">📱</span>
      <span class="em-launcher-txt" id="em-fab-txt">电竞终端</span>
      <span class="em-fab-dot" id="em-fab-dot" style="display:none;" title="待同步赛后剧情"></span>
    `;
    this.mountRoot.appendChild(this.launcherEl);
    this.syncLegacyPhoneAvoidance();
    setTimeout(() => this.syncLegacyPhoneAvoidance(), 1200);
    setTimeout(() => this.syncLegacyPhoneAvoidance(), 3500);
    this.bindDraggableLauncher();

    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'em-overlay';
    this.overlayEl.innerHTML = `<div class="em-danmaku-layer" id="em-danmaku-root"></div><div class="em-shell" id="em-shell"></div>`;
    this.overlayEl.addEventListener('click', (e) => {
      if (e.target === this.overlayEl) this.close();
    });
    this.mountRoot.appendChild(this.overlayEl);
    this.shellEl = this.overlayEl.querySelector('#em-shell');
    this.danmakuRoot = this.overlayEl.querySelector('#em-danmaku-root');

    this.bgmInput = document.createElement('input');
    this.bgmInput.type = 'file';
    this.bgmInput.accept = 'audio/*';
    this.bgmInput.multiple = true;
    this.bgmInput.style.display = 'none';
    this.bgmInput.addEventListener('change', (e) => {
      const count = soundEngine.importFiles(e.target.files);
      if (count > 0) {
        this.toast(`已导入 ${count} 首本地战歌并开始播放！`);
        this.render();
      }
      this.bgmInput.value = '';
    });
    this.mountRoot.appendChild(this.bgmInput);

    this.eraJsonInput = document.createElement('input');
    this.eraJsonInput.type = 'file';
    this.eraJsonInput.accept = '.json,application/json';
    this.eraJsonInput.style.display = 'none';
    this.eraJsonInput.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (f) {
        try {
          const text = await f.text();
          this.importEraWorldJson(text);
        } catch (err) {
          this.toast(`导入存档失败：${err.message}`);
        }
      }
      this.eraJsonInput.value = '';
    });
    this.mountRoot.appendChild(this.eraJsonInput);

    this.avatarUploadInput = document.createElement('input');
    this.avatarUploadInput.type = 'file';
    this.avatarUploadInput.accept = 'image/*';
    this.avatarUploadInput.style.display = 'none';
    this.avatarUploadInput.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      const targetKey = this.pendingAvatarUploadPerson;
      if (f && targetKey) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            saveCustomAvatar(targetKey, reader.result);
            if (this.zoomedAvatar && this.zoomedAvatar.name === targetKey) {
              this.zoomedAvatar = { url: reader.result, name: targetKey };
            }
            this.toast(`📷 已更新「${targetKey}」的自定义真实头像！`);
            this.render();
          }
        };
        reader.readAsDataURL(f);
      }
      this.avatarUploadInput.value = '';
    });
    this.mountRoot.appendChild(this.avatarUploadInput);
    this.render();
  }

  /**
   * 悬浮启动按钮支持鼠标/触屏自由拖动并自动记住位置（避开右下角发送消息按钮）
   */
  bindDraggableLauncher() {
    const btn = this.launcherEl;
    if (!btn) return;
    const POS_KEY = 'em_launcher_pos_v1';

    const clampPos = (left, top) => {
      const w = btn.offsetWidth || 96;
      const h = btn.offsetHeight || 36;
      const vw = window.innerWidth || 390;
      const vh = window.innerHeight || 844;
      return {
        left: Math.max(6, Math.min(Math.max(6, vw - w - 6), Math.round(left))),
        top: Math.max(6, Math.min(Math.max(6, vh - h - 6), Math.round(top))),
      };
    };

    const applySaved = () => {
      try {
        const raw = localStorage.getItem(POS_KEY);
        if (!raw) return;
        const p = JSON.parse(raw);
        if (Number.isFinite(p?.left) && Number.isFinite(p?.top)) {
          const c = clampPos(p.left, p.top);
          btn.style.left = `${c.left}px`;
          btn.style.top = `${c.top}px`;
          btn.style.right = 'auto';
          btn.style.bottom = 'auto';
        }
      } catch (_) {}
    };
    const applyTimer = setTimeout(applySaved, 0);
    window.addEventListener('resize', applySaved);
    this._cleanups = this._cleanups || [];
    this._cleanups.push(() => {
      clearTimeout(applyTimer);
      window.removeEventListener('resize', applySaved);
    });

    let drag = null;
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const rect = btn.getBoundingClientRect();
      drag = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        baseLeft: rect.left,
        baseTop: rect.top,
        moved: false,
      };
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
    });

    btn.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
        drag.moved = true;
        btn.classList.add('em-dragging');
      }
      if (e.cancelable) e.preventDefault();
      const c = clampPos(drag.baseLeft + dx, drag.baseTop + dy);
      btn.style.left = `${c.left}px`;
      btn.style.top = `${c.top}px`;
      btn.style.right = 'auto';
      btn.style.bottom = 'auto';
    });

    const finishDrag = (e) => {
      if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      const wasMoved = drag.moved;
      try { btn.releasePointerCapture(drag.id); } catch (_) {}
      drag = null;
      btn.classList.remove('em-dragging');
      if (wasMoved) {
        const rect = btn.getBoundingClientRect();
        try { localStorage.setItem(POS_KEY, JSON.stringify({ left: Math.round(rect.left), top: Math.round(rect.top) })); } catch (_) {}
      } else {
        soundEngine.playClick();
        const isLegacyV25 = !shouldShowExtensionPhoneDock();
        this.open(isLegacyV25 || this.hasActiveInProgressMatch() ? 'MATCH' : 'TERMINAL');
      }
    };
    btn.addEventListener('pointerup', finishDrag);
    btn.addEventListener('pointercancel', finishDrag);
  }

  emAsset(rel) {
    return new URL(`../assets/em/${rel}`, import.meta.url).href;
  }

  getTeamLogoHtml(tag, yearOverride = null) {
    const yr = Number(yearOverride) || this.eraWorld?.meta?.currentYear || Number(String(this.config?.date || '').slice(0, 4)) || 2025;
    const theme = resolveClubTheme(tag, yr, this.clubThemes);
    const fn = theme?.icon || this.highlightIndex?.teamIcons?.[String(tag || '').toUpperCase()];
    if (!fn) return '';
    return `<img class="em-team-logo" src="${esc(this.emAsset('teams/' + fn))}" alt="${esc(tag)}" />`;
  }

  showBpRatingStamp(tier = 'perfect') {
    if (!this.overlayEl) return;
    document.querySelectorAll('.em-bp-rating-stamp').forEach((n) => n.remove());
    const img = document.createElement('img');
    img.className = 'em-bp-rating-stamp';
    img.src = this.emAsset(`icons/bp_${tier}.png`);
    img.addEventListener('animationend', () => img.remove());
    this.overlayEl.appendChild(img);
  }

  playCinematicOverlay({ url, label, onDone = null }) {
    this.activeCinematic = { url, label, onDone };
    this.render();
  }

  closeCinematic() {
    const cb = this.activeCinematic?.onDone;
    this.activeCinematic = null;
    if (typeof cb === 'function') cb();
    this.render();
  }

  clearSkirmishTimers() {
    (this.skirmishTimers || []).forEach((t) => clearTimeout(t));
    this.skirmishTimers = [];
  }

  playSkirmishTimeline() {
    this.clearSkirmishTimers();
    const sk = this.sim?.lastSkirmish;
    if (!sk || !Array.isArray(sk.frames) || !sk.frames.length) return;
    this.skirmishFrameIdx = 0;
    this.render();
    sk.frames.forEach((fr, idx) => {
      if (idx === 0) return;
      const tid = setTimeout(() => {
        if (this.stage !== 'SIM' || this.simViewMode !== 'SKIRMISH') return;
        this.skirmishFrameIdx = idx;
        if (fr.beat) soundEngine.playCombatBeat(fr.beat);
        if (idx === sk.frames.length - 1) {
          setTimeout(() => soundEngine.playAnnouncerCallout(sk.calloutType), 220);
          if (this.pendingStageAfterSkirmish && !this.sim?.finished) {
            const modalTid = setTimeout(() => {
              if (this.stage === 'SIM' && this.pendingStageAfterSkirmish && !this.sim?.finished) {
                this.pendingStageSendModal = this.pendingStageAfterSkirmish;
                this.pendingStageAfterSkirmish = null;
                this.render();
              }
            }, 1100);
            this.skirmishTimers.push(modalTid);
          }
        }
        this.render();
      }, fr.delay);
      this.skirmishTimers.push(tid);
    });
  }

  dispose() {
    this.clearSkirmishTimers();
    if (this.bpAiTimer) { clearTimeout(this.bpAiTimer); this.bpAiTimer = null; }
    for (const t of this._timers || []) clearTimeout(t);
    this._timers = [];
    for (const fn of this._cleanups || []) {
      try { fn(); } catch (_) {}
    }
    this._cleanups = [];
    this._mobileVpBound = false;
    this.stopCoachAutoWatch();
    this.musicPlayer?.dispose();
    soundEngine.dispose();
    this.launcherEl?.remove();
    this.overlayEl?.remove();
    this.bgmInput?.remove();
    this.eraJsonInput?.remove();
    this.avatarUploadInput?.remove();
    this.launcherEl = null;
    this.overlayEl = null;
  }

  syncMobileViewport() {
    if (!this.overlayEl || !this.shellEl) return;
    if (window.innerWidth > 900) {
      this.overlayEl.style.top = '';
      this.overlayEl.style.height = '';
      this.shellEl.style.height = '';
      this.shellEl.style.maxHeight = '';
      return;
    }
    const vv = window.visualViewport;
    const top = vv ? Math.max(0, Math.round(vv.offsetTop || 0)) : 0;
    const h = vv && vv.height > 200 ? Math.round(vv.height) : Math.round(window.innerHeight || 0);
    this.overlayEl.style.top = `${top}px`;
    if (h > 200) {
      this.overlayEl.style.height = `${h}px`;
      this.shellEl.style.height = '100%';
      this.shellEl.style.maxHeight = '100%';
    }
  }

  open(initialTab = null) {
    this.isOpen = true;
    this.reloadEraWorldForActiveChat();
    this.autoHydrateEraWorldFromOpeningOrMvu(false);
    this.syncLegacyPhoneAvoidance();
    if (initialTab && ['TERMINAL', 'MATCH', 'LEAGUE'].includes(initialTab)) {
      this.activeNavTab = initialTab;
      this.shellMode = initialTab === 'MATCH' ? 'WIDE' : 'PHONE';
    }
    if (window.innerWidth <= 900 && document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      try { document.activeElement.blur(); } catch (_) {}
    }
    const fresh = readProtagonistContext();
    if (fresh.fromLiveCard && this.stage === 'SETUP') {
      const recentChat = getRecentChatText(3);
      this.ctx = fresh;
      if (!this.eraWorld && fresh.identityMode) {
        this.terminalIdentity = fresh.identityMode;
      }
      this.config = this.buildDefaultConfig(fresh, recentChat);
      this.series.bo = this.config.bo;
      const uTag = this.config.userSide === 'BLUE' ? this.config.blueTeamTag : this.config.redTeamTag;
      const eTag = this.config.userSide === 'BLUE' ? this.config.redTeamTag : this.config.blueTeamTag;
      const detected = detectSideFromChatText(recentChat, uTag, eTag);
      if (detected && detected !== this.config.userSide) {
        this.config.userSide = detected;
        this.config.blueTeamTag = detected === 'BLUE' ? uTag : eTag;
        this.config.redTeamTag = detected === 'BLUE' ? eTag : uTag;
        swapSideRosterOverrides(this.customRosterOverrides);
        this.sideSelectionNote = `根据正文自动识别：主角方 ${uTag} 位于${detected === 'BLUE' ? '蓝色方' : '红色方'}`;
      }
      this.isScrim = detectMatchTypeFromChatText(recentChat, {
        赛事: fresh.currentMatchEvent,
        轮次: fresh.currentMatchRound,
      }) === 'scrim';
    }
    this.overlayEl?.classList.add('em-open');
    this.syncMobileViewport();
    if (!this._mobileVpBound) {
      this._mobileVpBound = true;
      this._cleanups = this._cleanups || [];
      const onVp = () => { if (this.isOpen) this.syncMobileViewport(); };
      window.addEventListener('resize', onVp);
      window.visualViewport?.addEventListener?.('resize', onVp);
      window.visualViewport?.addEventListener?.('scroll', onVp);
      this._cleanups.push(() => {
        window.removeEventListener('resize', onVp);
        window.visualViewport?.removeEventListener?.('resize', onVp);
        window.visualViewport?.removeEventListener?.('scroll', onVp);
      });
    }
    this.render();
  }

  close() {
    this.isOpen = false;
    this.overlayEl?.classList.remove('em-open');
  }

  toast(msg) {
    document.querySelectorAll('.em-toast').forEach((n) => n.remove());
    const el = document.createElement('div');
    el.className = 'em-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  pushLiveReaction({ comments = [], danmaku = [] }) {
    if (comments.length) {
      this.liveComments = [...comments, ...this.liveComments].slice(0, 6);
    }
    if (danmaku.length && this.danmakuEnabled && this.danmakuRoot) {
      const colors = ['#ffffff', '#ffd875', '#7ce6ff', '#ff9aa7', '#a3ffac'];
      danmaku.forEach((text, i) => {
        const el = document.createElement('div');
        el.className = 'em-danmaku-fly';
        el.textContent = text;
        const lane = (++this.danmakuSeq) % 5;
        el.style.top = `${56 + lane * 28}px`;
        el.style.color = colors[this.danmakuSeq % colors.length];
        el.style.animationDuration = `${(9.5 + (i % 3) * 1.8).toFixed(1)}s`;
        el.style.animationDelay = `${(i * 0.75).toFixed(2)}s`;
        el.addEventListener('animationend', () => el.remove());
        this.danmakuRoot.appendChild(el);
      });
    }
  }

  getTeamPlayers(tag, side) {
    const seasonObj = this.seasons[this.config.seasonId];
    const teamObj = (seasonObj?.teams || []).find((t) => t.tag.toUpperCase() === String(tag || '').toUpperCase()) || { tag, tier: '中游', roster: null };
    const isUserTeam = side === this.config.userSide;
    const tagKey = String(tag || '').toUpperCase();
    const eraClub = this.eraWorld?.clubs?.[tagKey] || null;
    const liveTransferMap = this.ctx?.transfersByTeam?.[tagKey] || {};
    const liveOwnMap = isUserTeam ? (this.ctx?.ownLineup || {}) : {};
    const overrideKey = resolveRosterOverrideKey(side, tag, this.config.blueTeamTag, this.config.redTeamTag);
    const manualMap = this.customRosterOverrides?.[overrideKey] || {};

    return ROLES.map((role, idx) => {
      // 教练模式 BP 严禁把主角塞进选手位置（保持真实战队首发 5 人，如 RNG Xiaohu！）
      const isProtag = !this.coachBpMode && isUserTeam && role === this.config.userRole;
      const eraPlayerKey = eraClub?.roster?.[role] || null;
      const eraPlayer = eraPlayerKey ? this.eraWorld?.players?.[eraPlayerKey] : null;
      let ign = '';
      let source = 'history';
      if (isProtag) {
        ign = this.config.userIgn;
        source = 'protag';
      } else if (manualMap[role]) {
        const entry = manualMap[role];
        ign = typeof entry === 'object' ? (entry.ign || '') : entry;
        source = 'manual';
      } else if (eraPlayer?.id) {
        ign = eraPlayer.id;
        source = 'era';
      } else if (liveOwnMap[role]) {
        ign = liveOwnMap[role];
        source = 'live';
      } else if (liveTransferMap[role]) {
        ign = liveTransferMap[role];
        source = 'butterfly';
      } else {
        const curMonth = Number(String(this.config.date || '').slice(5, 7)) || 1;
        const activeRoster = curMonth >= 6 && teamObj.summerRoster ? teamObj.summerRoster : teamObj.roster;
        ign = activeRoster?.[role] || `${role}选手`;
      }
      let ability;
      let ovr;
      let signatures = [];
      let dbBacked = false;
      let trait = '';
      let birth = '';
      if (isProtag && eraPlayer?.isUserConcurrentPlayer && Number.isFinite(Number(eraPlayer.ovr))) {
        const baseOvr = Math.round(Number(eraPlayer.ovr));
        ability = {
          对线压制: baseOvr, 团战操作: baseOvr, 极限反应: baseOvr, 英雄池深度: baseOvr - 1,
          对线发育: baseOvr, 地图意识: baseOvr - 1, 游走支援: baseOvr - 1, 团战站位: baseOvr,
          沟通指挥: baseOvr, 心态韧性: baseOvr + 1,
        };
        ovr = baseOvr;
        signatures = (eraPlayer.signatures || []).map((s) => ({ id: s, prof: 88 }));
      } else if (isProtag && Object.keys(this.ctx.ability || {}).length) {
        ability = this.ctx.ability;
        ovr = calcOvr(ability, role);
      } else {
        const prof = resolvePlayerSeasonProfile({
          db: this.esportsDb,
          index: this.liveDbIndex,
          ign,
          seasonId: this.config.seasonId,
          role,
          tier: teamObj.tier,
          seedBias: (idx % 3) - 1,
          overlay: this.overlay,
        });
        ability = prof.ability;
        const manualOvrEntry = manualMap[role];
        const manualOvr = (manualOvrEntry && typeof manualOvrEntry === 'object' && Number.isFinite(Number(manualOvrEntry.ovr)))
          ? Math.round(Number(manualOvrEntry.ovr))
          : null;
        ovr = manualOvr !== null
          ? manualOvr
          : (eraPlayer && String(eraPlayer.id || '').toLowerCase() === String(ign || '').toLowerCase() && Number.isFinite(Number(eraPlayer.ovr)))
            ? Math.round(Number(eraPlayer.ovr))
            : prof.ovr;
        signatures = prof.signatures || [];
        dbBacked = prof.foundInDb;
        trait = prof.trait || '';
        birth = prof.birth || '';
      }
      return {
        role,
        teamTag: tag,
        ign,
        source,
        dbBacked,
        signatures,
        trait,
        birth,
        age: isProtag ? (Number(eraPlayer?.age || this.ctx.age) || 19) : (eraPlayer?.age || null),
        advantages: isProtag ? (this.ctx.advantages || []) : [],
        weaknesses: isProtag ? (this.ctx.weaknesses || []) : [],
        fullName: formatPlayerFullName(tag, ign),
        isProtagonist: isProtag,
        ability,
        ovr,
        condition: isProtag ? (eraPlayer?.condition ?? this.ctx.condition) : (eraPlayer?.condition ?? 90),
        proficiency: isProtag ? 85 : (signatures[0]?.prof || 84),
        signatureProfMap: isProtag ? (this.ctx.signatureProfMap || {}) : {},
        mechanicsBonus: isProtag ? (this.ctx.mechanicsBonus || {}) : {},
      };
    });
  }

  ensureDefaultLoadouts() {
    const mech = resolveSeasonMechanics(this.config.seasonId, this.config.date);
    for (const side of ['BLUE', 'RED']) {
      if (!this.loadouts[side]) this.loadouts[side] = {};
      for (const slot of this.bp.picks[side]) {
        const champ = slot.champId ? this.championsById[slot.champId] : null;
        if (!this.loadouts[side][slot.role]) {
          this.loadouts[side][slot.role] = getDefaultLoadout(slot.role, champ?.archetype || 'balanced', mech.seasonNum);
        }
      }
    }
  }

  startBpStage() {
    this.bpSnapshotBeforeAuto = null;
    this.bpAutoPendingConfirm = false;
    const mech = resolveSeasonMechanics(this.config.seasonId, this.config.date);
    const bluePlayers = this.getTeamPlayers(this.config.blueTeamTag, 'BLUE');
    const redPlayers = this.getTeamPlayers(this.config.redTeamTag, 'RED');
    const blueCoach = resolveTeamCoach(this.esportsDb, this.config.blueTeamTag, this.config.seasonId);
    const redCoach = resolveTeamCoach(
      this.esportsDb,
      this.config.redTeamTag,
      this.config.seasonId,
      '',
      [blueCoach.id, blueCoach.name]
    );
    this.bpCoaches = {
      BLUE: blueCoach,
      RED: redCoach,
    };
    if (this.coachBpMode && this.eraWorld) {
      const activeCoach = resolveActiveClubCoach(this.eraWorld);
      this.bpCoaches[this.config.userSide] = {
        id: activeCoach.name || '主教练',
        name: activeCoach.isVipBox ? `${activeCoach.name}（专职主帅）` : `${activeCoach.name || '主教练'}（你）`,
        coachStats: { ...activeCoach.attributes },
      };
    } else if (this.eraWorld?.meta?.userClubTag) {
      const userClubTag = String(this.eraWorld.meta.userClubTag).toUpperCase();
      const userBpSide = String(this.config.blueTeamTag || '').toUpperCase() === userClubTag
        ? 'BLUE'
        : String(this.config.redTeamTag || '').toUpperCase() === userClubTag
          ? 'RED'
          : null;
      if (userBpSide) {
        const activeCoach = resolveActiveClubCoach(this.eraWorld);
        if (activeCoach.isVipBox || activeCoach.isUserCoach) {
          this.bpCoaches[userBpSide] = {
            id: activeCoach.name || '主教练',
            name: activeCoach.name || '主教练',
            coachStats: { ...activeCoach.attributes },
          };
        }
      }
    }

    this.bp = createBpState({
      banCountPerTeam: mech.banCountPerTeam,
      seasonNum: mech.seasonNum,
      fearless: this.config.fearless,
      fearlessUsedIds: this.series.fearlessUsedIds,
      userSide: this.config.userSide,
      blueTeam: { tag: this.config.blueTeamTag, players: bluePlayers },
      redTeam: { tag: this.config.redTeamTag, players: redPlayers },
    });
    this.loadouts = { BLUE: {}, RED: {} };
    this.ensureDefaultLoadouts();
    this.activeLoadoutRole = this.config.userRole;
    this.swapSelection = null;

    const casters = pickSeasonCasters(this.seasons[this.config.seasonId]);
    this.pushLiveReaction({
      comments: [{ speaker: casters[0], text: `欢迎来到 ${this.config.tournament}！蓝方 ${this.config.blueTeamTag} 对阵红方 ${this.config.redTeamTag}，BP 正式开始！` }],
      danmaku: [`前排瓜子板凳就位`, `${this.config.blueTeamTag}输了直接游泳`, `抗吧清算预热开始`, `开BP了！别头铁啊教练`],
    });

    this.stage = 'BP';
    soundEngine.playBpIntro();
    const isAnthem = this.config.bo === 'BO5' && this.series.gameNum === 5 && (parseInt(String(this.config.seasonId || 'S15').replace(/\D/g, ''), 10) || 15) >= 2;
    soundEngine.playOfficialBpMusic(isAnthem ? 'silverScrapes' : 'bpBan');
    this.render();
    this.maybeAutoEnemyBp();
  }

  handleBpStepSideEffects(step, champId) {
    const champ = this.championsById[champId];
    if (step.type === 'BAN') {
      soundEngine.playBan(step.side !== this.bp.userSide, champ?.key);
    } else {
      soundEngine.playPick(champ?.key);
      const isAnthem = this.config.bo === 'BO5' && this.series.gameNum === 5 && (parseInt(String(this.config.seasonId || 'S15').replace(/\D/g, ''), 10) || 15) >= 2;
      soundEngine.playOfficialBpMusic(isAnthem ? 'silverScrapes' : (this.bp.finished ? 'bpFinal' : 'bpPick'));
      const slot = this.bp.picks[step.side].find((s) => s.champId === champId);
      if (slot) {
        const mech = resolveSeasonMechanics(this.config.seasonId, this.config.date);
        this.loadouts[step.side][slot.role] = getDefaultLoadout(slot.role, champ?.archetype || 'balanced', mech.seasonNum);
      }
    }

    const casters = pickSeasonCasters(this.seasons[this.config.seasonId]);
    const teamTag = step.side === 'BLUE' ? this.config.blueTeamTag : this.config.redTeamTag;
    const enemyTag = step.side === 'BLUE' ? this.config.redTeamTag : this.config.blueTeamTag;
    const isProtagSig = isChampionInSignatureList(champ || champId, this.ctx.signatures, this.championAliasIndex);
    const opSet = new Set(this.getActiveOpInfo().opChampIds);
    if (step.side === this.bp.userSide) {
      if (step.type === 'PICK' && detectTeamCombos(this.bp.picks[step.side]).length > 0) {
        this.showBpRatingStamp('perfect');
      } else if (opSet.has(champId)) {
        this.showBpRatingStamp('brilliant');
      } else if (step.type === 'BAN' && isProtagSig) {
        this.showBpRatingStamp('nice');
      }
    }
    this.pushLiveReaction(
      reactToBpMove({ step, champ, teamTag, enemyTag, isProtagSig, fearless: this.bp.fearless, casters })
    );
  }

  maybeAutoEnemyBp() {
    if (this.stage !== 'BP' || !this.bp || this.bp.finished) return;
    const step = getCurrentBpStep(this.bp);
    if (step && step.side !== this.bp.userSide) {
      if (this.bpAiTimer) clearTimeout(this.bpAiTimer);
      this.bpAiTimer = setTimeout(() => {
        this.bpAiTimer = null;
        if (this.stage !== 'BP' || !this.bp || this.bp.finished) return;
        const cur = getCurrentBpStep(this.bp);
        if (cur && cur.side !== this.bp.userSide) {
          const opInfo = this.getActiveOpInfo();
          const move = pickAiBpMove(this.bp, this.champions, {
            protagonistSignatures: this.getCombinedTargetSignatures(),
            opChampIds: opInfo.opChampIds,
            t1ChampIds: opInfo.t1ChampIds,
            t3ChampIds: opInfo.t3ChampIds,
            coachDraftRating: this.bpCoaches?.[cur.side]?.coachStats?.draft || 82,
          });
          if (move) {
            const res = applyBpAction(this.bp, move, this.championsById);
            if (res.ok) this.handleBpStepSideEffects(res.step, move);
            this.render();
            this.maybeAutoEnemyBp();
          }
        }
      }, 360);
    }
  }

  enterBpReportStage() {
    if (!this.bp?.finished) return;
    const mech = resolveSeasonMechanics(this.config.seasonId, this.config.date);
    this.bpDirective = compileBpDirective({
      bp: this.bp,
      loadouts: this.loadouts,
      matchMeta: {
        tournament: this.config.tournament,
        round: `第 ${this.series.gameNum} 局`,
        bo: this.config.bo,
        blueTag: this.config.blueTeamTag,
        redTag: this.config.redTeamTag,
        unifiedShotcall: Boolean(this.unifiedShotcallDefault),
      },
      mechanics: mech,
      championsById: this.championsById,
      seasonInfo: this.seasons[this.config.seasonId],
      coaches: this.bpCoaches,
      extraNote: this.bpExtraNote,
      sideSelectionNote: this.sideSelectionNote || '',
      subNote: this.seriesSubNote || '',
      isScrim: Boolean(this.isScrim),
    });
    this.stage = 'BP_REPORT';
    soundEngine.playClick();
    this.render();
  }

  async startSimStage() {
    if (!this.bp?.finished) return;
    return this.runExclusiveAsync('start-sim', async () => {
    this.seriesSubNote = '';
    const allIds = [...this.bp.picks.BLUE, ...this.bp.picks.RED].map((s) => s.champId).filter(Boolean);
    this.toast('正在拉取本局 10 位英雄官方 Q/W/E/R 真实技能图标与中文技能名…');
    const mech = resolveSeasonMechanics(this.config.seasonId, this.config.date);
    this.spellsByChampId = await preloadMatchSpells(allIds, mech.seasonNum);
    const mapPickPlayers = (slots) =>
      slots.map((s) => {
        const c = this.championsById[s.champId];
        const cName = c?.name || s.champId;
        let pickedProf = Number(s.player.proficiency) || 80;
        if (s.player.isProtagonist) {
          pickedProf = resolveProtagonistProficiency(
            c || s.champId,
            s.player.signatureProfMap,
            this.championAliasIndex,
            { fallbackWithPool: 72, fallbackEmptyPool: 80 }
          );
        } else if (Array.isArray(s.player.signatures) && s.player.signatures.length) {
          pickedProf = resolveNpcProficiency(
            c || s.champId,
            s.player.signatures,
            this.championAliasIndex,
            84
          );
        }
        return {
          ...s.player,
          champId: s.champId,
          champName: cName,
          champIcon: c?.icon || '',
          champArchetype: c?.archetype || 'balanced',
          champPowerCurve: Array.isArray(c?.powerCurve) ? c.powerCurve : null,
          proficiency: pickedProf,
          clutchBonus: Number(s.player.mechanicsBonus?.clutch) || 0,
        };
      });

    this.sim = createSimState({
      matchMeta: {
        tournament: this.config.tournament,
        round: `第 ${this.series.gameNum} 局`,
        bo: this.config.bo,
        blueTag: this.config.blueTeamTag,
        redTag: this.config.redTeamTag,
        unifiedShotcall: Boolean(this.unifiedShotcallDefault),
      },
      mechanics: mech,
      bluePlayers: mapPickPlayers(this.bp.picks.BLUE),
      redPlayers: mapPickPlayers(this.bp.picks.RED),
      userSide: this.config.userSide,
      userRole: this.config.userRole,
      opChampIds: this.getActiveOpInfo().opChampIds,
      t1ChampIds: this.getActiveOpInfo().t1ChampIds,
      t3ChampIds: this.getActiveOpInfo().t3ChampIds,
      loadouts: this.loadouts,
      coaches: this.bpCoaches,
      realismMode: this.realismMode,
      seriesContext: {
        gameNum: this.series.gameNum,
        bo: this.config.bo,
        prevGameSummary: this.series.prevGameSummary || null,
      },
    });
    this.showShopModal = false;
    this.shopCategory = 'ALL';
    this.shopStatFilter = 'ALL';
    this.shopSearchQuery = '';
    this.shopSelectedItemId = null;
    this.shopSelectedBagSlot = null;
    this.activeClashPopup = null;
    this.pendingStageAfterSkirmish = null;
    this.pendingStageSendModal = null;
    this.simViewMode = 'MAP';

    const casters = pickSeasonCasters(this.seasons[this.config.seasonId]);
    this.pushLiveReaction({
      comments: [{ speaker: casters[0], text: `双方十位英雄进入 ${this.sim.mapAsset.eraLabel}，比赛正式打响！` }],
      danmaku: [`欢迎来到英雄联盟！`, `一级团打起来！别怂！`, `串子已就位，坐等下饭操作`],
    });
    this.stage = 'SIM';
    soundEngine.playWelcomeToRift();
    this.playCinematicOverlay({
      url: this.emAsset('core_videos/begin_fight.mp4'),
      label: `⚔️ ${this.config.blueTeamTag} vs ${this.config.redTeamTag} · 进入召唤师峡谷`,
    });
    });
  }

  isCurrentSeriesOver() {
    const isBo2 = this.config.bo === 'BO2';
    const maxWins = this.config.bo === 'BO5' ? 3 : this.config.bo === 'BO3' ? 2 : isBo2 ? 2 : 1;
    return isBo2
      ? (this.series.scoreBlue + this.series.scoreRed >= 2)
      : (this.series.scoreBlue >= maxWins || this.series.scoreRed >= maxWins);
  }

  enterMatchReportStage() {
    if (!this.sim?.finished) return;
    if (!Array.isArray(this.series.gameHistory)) this.series.gameHistory = [];
    const prevFearless = [...(this.series.fearlessUsedIds || [])];
    const prevScoreBlue = this.series.scoreBlue;
    const prevScoreRed = this.series.scoreRed;
    if (this.sim.winner === 'BLUE') this.series.scoreBlue += 1;
    else this.series.scoreRed += 1;
    for (const s of [...this.bp.picks.BLUE, ...this.bp.picks.RED]) {
      if (s.champId && !this.series.fearlessUsedIds.includes(s.champId)) {
        this.series.fearlessUsedIds.push(s.champId);
      }
    }
    const loserSide = this.sim.winner === 'BLUE' ? 'RED' : 'BLUE';
    const winnerTag = this.sim.teams[this.sim.winner]?.tag || '';
    const loserTag = this.sim.teams[loserSide]?.tag || '';
    this.series.prevGameSummary = {
      gameNum: this.series.gameNum,
      winnerTag,
      loserTag,
      mvpIgn: this.sim.mvp?.ign || '',
      specialEnding: this.sim.specialEnding || null,
      goldDiffAbs: Math.abs((this.sim.teams.BLUE?.gold || 0) - (this.sim.teams.RED?.gold || 0)),
    };
    const topLoser = [...(this.sim.teams[loserSide]?.players || [])].sort((a, b) => (b.ovr || 0) - (a.ovr || 0))[0];
    this.defeatGbConfig = {
      simSeed: this.sim.seed,
      enabled: String(this.ctx.genderBendMode || '').includes('战败'),
      targetIgn: topLoser?.ign || '',
      duration: 'temp',
    };
    const snapPlayers = (arr) => (arr || []).map((p) => ({
      ign: p.ign,
      role: p.role,
      roleCn: p.roleCn,
      champName: p.champName,
      k: p.k,
      d: p.d,
      a: p.a,
      damage: p.damage,
      cs: p.cs,
      rating: p.rating,
    }));
    const historyEntry = {
      gameNum: this.series.gameNum,
      blueTag: this.config.blueTeamTag,
      redTag: this.config.redTeamTag,
      userSide: this.config.userSide,
      winner: this.sim.winner,
      winnerTag,
      loserTag,
      minute: this.sim.minute,
      scoreBlueBefore: prevScoreBlue,
      scoreRedBefore: prevScoreRed,
      scoreBlueAfter: this.series.scoreBlue,
      scoreRedAfter: this.series.scoreRed,
      fearlessBefore: prevFearless,
      fearlessAfter: [...this.series.fearlessUsedIds],
      mvp: this.sim.mvp ? { ign: this.sim.mvp.ign, fullName: this.sim.mvp.fullName, roleCn: this.sim.mvp.roleCn, champName: this.sim.mvp.champName, kda: this.sim.mvp.kda, rating: this.sim.mvp.rating } : null,
      svp: this.sim.svp ? { ign: this.sim.svp.ign, fullName: this.sim.svp.fullName, roleCn: this.sim.svp.roleCn, champName: this.sim.svp.champName, kda: this.sim.svp.kda, rating: this.sim.svp.rating } : null,
      bluePlayers: snapPlayers(this.sim.teams.BLUE?.players),
      redPlayers: snapPlayers(this.sim.teams.RED?.players),
      bpDirective: this.bpDirective || '',
      directive: '',
      sent: false,
      simRef: this.sim,
      bpRef: this.bp,
    };
    const existingIdx = this.series.gameHistory.findIndex((g) => g.gameNum === historyEntry.gameNum);
    if (existingIdx >= 0) this.series.gameHistory[existingIdx] = historyEntry;
    else this.series.gameHistory.push(historyEntry);

    const seriesOver = this.isCurrentSeriesOver();
    this.matchDirective = compileMatchDirective({
      sim: this.sim,
      bp: this.bp,
      championsById: this.championsById,
      seasonInfo: this.seasons[this.config.seasonId],
      extraNote: this.matchExtraNote,
      genderBendMode: this.ctx.genderBendMode || '关闭',
      defeatGbConfig: this.defeatGbConfig,
      isScrim: Boolean(this.isScrim),
      seriesHistory: this.series.gameHistory,
      seriesOver,
      promptStyle: this.reportPromptStyle || 'realistic',
    });
    historyEntry.directive = this.matchDirective;
    if (seriesOver && !this.isScrim && this.eraWorld && this.activeEraPlayerMatch && !this.activeEraPlayerMatch.played) {
      const m = this.activeEraPlayerMatch;
      // 必须按赛程表原 m.blueTag 归位局分，彻底杜绝 BO3/BO5 G2+ 换边后赛程比分与净胜分倒置！
      const aligned = String(this.config.blueTeamTag || '').toUpperCase() === String(m.blueTag || '').toUpperCase();
      const mBlueScore = aligned ? this.series.scoreBlue : this.series.scoreRed;
      const mRedScore = aligned ? this.series.scoreRed : this.series.scoreBlue;
      const isBo2Draw = this.config.bo === 'BO2' && mBlueScore === mRedScore;
      const seriesWinnerTag = isBo2Draw
        ? 'DRAW'
        : mBlueScore > mRedScore
          ? m.blueTag
          : m.redTag;
      const scoreText = `${mBlueScore}:${mRedScore}`;
      recordUserMatchResult(this.eraWorld, {
        matchId: m.id,
        winnerTag: seriesWinnerTag,
        scoreText,
        mvpIgn: this.sim.mvp?.ign || '',
        summaryNote: `${m.dateStr || this.config.date} ${m.eventName || this.config.tournament}：${m.blueTag} ${scoreText} ${m.redTag}（${isBo2Draw ? 'BO2 战平' : `${seriesWinnerTag} 胜`}，主角亲自上场手操）`,
      });
      this.lastCoachDirective = this.matchDirective;
      this.activeCoachMatch = null;
      this.activeEraPlayerMatch = null;
      this.persistEraWorld();
      this.refreshLiveDbInjection(false);
    }
    soundEngine.playPhysicalImpact(true);
    this._timers = this._timers || [];
    const calloutTid = setTimeout(() => {
      soundEngine.playAnnouncerCallout(this.sim?.winner === this.sim?.userSide ? 'VICTORY' : 'DEFEAT');
    }, 650);
    this._timers.push(calloutTid);
    this.stage = 'MATCH_REPORT';
    const userWon = this.sim.winner === this.sim.userSide;
    this.activeCinematic = {
      type: 'NEXUS_END',
      userWon,
      winnerSide: this.sim.winner,
      winnerTag: this.sim.teams[this.sim.winner].tag,
      mapUrl: new URL(`../assets/${this.sim.mapAsset.file}`, import.meta.url).href,
    };
    this.render();
  }

  getKeystoneMeta(lo, seasonNum) {
    if (!lo) return { name: '征服者', desc: '', icon: RUNE_TREES.Precision.keystones[3].icon };
    if (seasonNum < 8 || lo.mode === 'CLASSIC') {
      return CLASSIC_KEYSTONES.find((k) => k.id === lo.keystoneId) || CLASSIC_KEYSTONES[0];
    }
    const tree = RUNE_TREES[lo.primaryTree] || RUNE_TREES.Precision;
    return tree.keystones.find((k) => k.id === lo.keystoneId) || tree.keystones[0];
  }

  renderV3TopNav() {
    const dbCount = Object.keys(this.esportsDb?.people || {}).length;
    const pendingSync = Boolean(this.eraWorld?.meta?.pendingStorySync);
    const theme = resolveActiveTerminalTheme(this);
    const { clubTag, year, seasonId } = getActiveClubAndYear(this);
    const isPhone = this.shellMode === 'PHONE' && this.activeNavTab === 'TERMINAL' && !this.showDbPanel;

    if (isPhone) {
      return `
        <div class="em-v3-topbar em-v3-phone-hdr">
          <div class="em-v3-brand">
            ${theme?.icon ? `<img class="em-v3-mini-logo" src="${esc(this.emAsset('teams/' + theme.icon))}" alt="" />` : `<span class="em-v3-logo-badge">V3.0</span>`}
            <span class="em-v3-brand-title">${esc(clubTag ? `${clubTag} 电竞终端` : '电竞之路终端')}</span>
            <span class="em-v3-era-chip">${year} ${esc(seasonId)}</span>
          </div>
          <div class="em-v3-top-actions">
            <button class="em-btn" style="padding:3px 8px;font-size:11.5px;" data-act="toggle-shell-mode" title="展开宽屏赛场视图">⤢</button>
            <button class="em-btn ${this.showSettingsMenu ? 'em-btn-gold' : ''}" style="padding:3px 8px;font-size:11.5px;" data-act="toggle-settings-menu" title="皮肤、音效与存档设置">⚙️</button>
            <button class="em-btn em-btn-close-hl" style="padding:3px 8px;font-size:11.5px;" data-act="close" title="收起为悬浮球">✕</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="em-v3-topbar">
        <div class="em-v3-brand">
          ${theme?.icon ? `<img class="em-v3-mini-logo" src="${esc(this.emAsset('teams/' + theme.icon))}" alt="" />` : `<span class="em-v3-logo-badge">V3.0</span>`}
          <span class="em-v3-brand-title">电竞之路</span>
          <span class="em-v3-era-chip">${year} ${esc(seasonId)}</span>
        </div>
        <div class="em-v3-nav-tabs">
          <button class="em-v3-nav-btn ${this.activeNavTab === 'TERMINAL' && !this.showDbPanel ? 'active' : ''}" data-act="back-to-phone">
            📱 返回小手机${pendingSync ? '<span class="em-v3-dot-warn" title="待同步赛后剧情"></span>' : ''}
          </button>
          <button class="em-v3-nav-btn ${this.activeNavTab === 'MATCH' && !this.showDbPanel ? 'active' : ''}" data-act="nav-tab" data-tab="MATCH">⚔️ 比赛日</button>
          <button class="em-v3-nav-btn ${this.activeNavTab === 'LEAGUE' && !this.showDbPanel ? 'active' : ''}" data-act="nav-tab" data-tab="LEAGUE">🏆 联盟编年史</button>
          <button class="em-v3-nav-btn ${this.showDbPanel ? 'active' : ''}" data-act="toggle-db-panel">📚 资料库 (${dbCount})</button>
        </div>
        <div class="em-v3-top-actions">
          ${this.activeNavTab === 'MATCH' && this.hasActiveInProgressMatch() ? `<button class="em-btn" data-act="abandon-active-match" style="border-color:rgba(239,68,68,0.55);color:#fca5a5;padding:4px 8px;" title="放弃当前进行中的 BP/对局并清空缓存快照">🗑️ 放弃本场</button>` : ''}
          ${this.activeNavTab === 'MATCH' && !this.coachMatchSession ? `<button class="em-btn" data-act="toggle-scrim-override" style="${this.isScrim ? 'border-color:#38bdf8;color:#7dd3fc;' : ''}padding:4px 8px;" title="${this.isScrim ? '当前为内部训练赛（不记积分榜、禁出虎扑/抗吧），点击切回正式赛' : '一键切为内部训练赛（自由选对手、不记正式积分榜、保密复盘）'}">${this.isScrim ? '🧪 训练赛模式' : '🧪 切训练赛'}</button>` : ''}
          <button class="em-btn ${this.showSettingsMenu ? 'em-btn-gold' : ''}" data-act="toggle-settings-menu">⚙️ 设置</button>
          <button class="em-btn em-btn-close-hl" data-act="close">✕ 收起</button>
        </div>
      </div>
    `;
  }

  renderSettingsDrawer() {
    if (!this.showSettingsMenu) return '';
    const allThemes = Object.values(this.clubThemes?.themes || {}).filter((t) => t && t.code && t.code !== 'DEFAULT');
    return `
      <div class="em-v3-settings-popover">
        <div class="em-v3-settings-title">🎨 俱乐部主题皮肤（按所在战队与年份自动切换）</div>
        <select id="em-theme-lock-select" class="em-v3-select" style="margin-bottom:10px;">
          <option value="" ${!this.lockedThemeCode ? 'selected' : ''}>✨ 自动跟随当前战队与年代换肤（如 SKT→T1 / ROX→HLE）</option>
          <option value="DEFAULT" ${this.lockedThemeCode === 'DEFAULT' ? 'selected' : ''}>🛡️ 锁定：经典海克斯暗金</option>
          ${allThemes
            .sort((a, b) => String(a.region).localeCompare(String(b.region)) || String(a.code).localeCompare(String(b.code)))
            .map((t) => `<option value="${esc(t.code)}" ${this.lockedThemeCode === t.code ? 'selected' : ''}>[${esc(t.region)}] ${esc(t.name)}</option>`)
            .join('')}
        </select>
        <div class="em-v3-settings-title">🔊 音效、弹幕与战报提示词风格</div>
        <div class="em-v3-settings-grid">
          <button class="em-btn" data-act="toggle-sfx">${soundEngine.sfxEnabled ? '🔊 音效/语音：开' : '🔇 音效/语音：关'}</button>
          <button class="em-btn" data-act="toggle-bgm">${soundEngine.bgmEnabled ? '🎵 官方 BP 曲：开' : '🎵 官方 BP 曲：关'}</button>
          <button class="em-btn" data-act="import-bgm">📂 导入本地 BGM</button>
          <button class="em-btn" data-act="toggle-danmaku">${this.danmakuEnabled ? '💬 抗吧弹幕：开' : '💬 抗吧弹幕：关'}</button>
          <button class="em-btn ${this.reportPromptStyle === 'realistic' ? 'em-btn-blue' : 'em-btn-gold'}" style="grid-column:span 2;" data-act="toggle-prompt-style" title="写实赛场风会去除给正文AI的「摇到999」「如来神掌一拍三」等游戏化词条名，防止正文复盘出戏">${this.reportPromptStyle === 'meme' ? '🔥 战报风格：高燃玩梗（保留特性/招式词条）' : '🎬 战报风格：写实赛场（默认 · 去词条污染正文）'}</button>
        </div>
        <div class="em-v3-divider"></div>
        <div class="em-v3-settings-title">💾 V3.0 年代沙盒独立存档（聊天 ID：${esc(this.currentChatId)}）</div>
        <div class="em-v3-settings-grid">
          <button class="em-btn em-btn-gold" data-act="era-export-json" ${this.eraWorld ? '' : 'disabled'}>📤 导出 JSON 备份</button>
          <button class="em-btn" data-act="era-import-json-trigger">📥 导入 JSON 备份</button>
          <button class="em-btn" data-act="era-open-wizard">🌍 重开 / 切换年代</button>
          <button class="em-btn" data-act="toggle-settings-menu">✕ 关闭菜单</button>
        </div>
      </div>
    `;
  }

  renderTopBroadcast() {
    const navHtml = this.renderV3TopNav();
    const showMatchBroadcast = this.activeNavTab === 'MATCH' && (!this.coachMatchSession || this.coachBpMode);
    if (!showMatchBroadcast) return navHtml;

    const mech = resolveSeasonMechanics(this.config.seasonId, this.config.date);
    const step = this.bp ? getCurrentBpStep(this.bp) : null;
    const renderBans = (side) => {
      const arr = this.bp ? this.bp.bans[side] : Array(mech.banCountPerTeam).fill(null);
      return arr
        .map((cid, idx) => {
          const c = cid ? this.championsById[cid] : null;
          const active = step && step.type === 'BAN' && step.side === side && step.slot === idx;
          return `<div class="em-top-ban-slot ${active ? 'active-turn' : ''}" title="${c ? esc(c.name) : 'Ban'}">
            ${c ? `<img src="${esc(c.icon)}" /><div class="em-ban-slash"></div>` : `B${idx + 1}`}
          </div>`;
        })
        .join('');
    };

    const titles = {
      SETUP: '赛前备战大厅 · 自动同步角色卡赛季与阵容',
      BP: this.coachBpMode
        ? (this.bp?.finished ? '📋 教练 BP 完成 · 点击下方按钮退居台下自动观战' : `📋 主教练执掌 BP · 当前：${step?.side === 'BLUE' ? '蓝方' : '红方'} ${step?.phase || ''}`)
        : this.bp?.finished
          ? '最后 20 秒整备与分路 · 调整召唤师技能、当季符文与换位'
          : `赛场 BP 对弈 · 当前：${step?.side === 'BLUE' ? '蓝方' : '红方'} ${step?.phase || ''}`,
      BP_REPORT: '第 1 轮导演战报 · 发送 BP 与符文给酒馆 AI',
      SIM: this.simViewMode === 'SKIRMISH'
        ? `⚔️ 赛场高光特写镜头 · ${this.sim?.minute || 0}:00`
        : `🗺️ 召唤师峡谷实时指挥 · ${this.sim?.minute || 0}:00（${this.sim?.mapAsset?.eraLabel || ''}）`,
      MATCH_REPORT: '第 2 轮导演战报 · 发送赛后数据与 MVP 给酒馆 AI',
    };

    return `
      ${navHtml}
      <div class="em-top-broadcast">
        <div class="em-team-hdr">
          <div class="em-team-line">
            ${this.getTeamLogoHtml(this.config.blueTeamTag)}
            <span class="em-team-pill blue">${esc(this.config.blueTeamTag)} · 蓝色方${this.config.userSide === 'BLUE' ? (this.coachBpMode ? '（执教）' : '（玩家）') : '（AI）'}</span>
          </div>
          <div class="em-top-bans">${renderBans('BLUE')}</div>
        </div>

        <div class="em-center-hdr">
          <div class="em-meta-strip">📅 ${esc(mech.date)} · ${esc(this.config.tournament)} · ${esc(mech.seasonId)} · ${mech.banCountPerTeam * 2}-Ban</div>
          <div class="em-phase-title">${titles[this.stage] || ''}</div>
          <div class="em-toolbar-row" style="gap:5px;flex-wrap:wrap;justify-content:center;">
            <span class="em-score-pill">${esc(this.config.bo)} · 第 ${this.series.gameNum} 局｜${esc(this.config.blueTeamTag)} ${this.series.scoreBlue} : ${this.series.scoreRed} ${esc(this.config.redTeamTag)}${this.config.bo === 'BO5' && this.series.gameNum === 5 && (parseInt(String(this.config.seasonId || 'S15').replace(/\D/g, ''), 10) || 15) >= 2 ? ' · 🔥 战歌响起' : ''}</span>
            ${
              !this.coachBpMode && (this.series.gameHistory || []).length
                ? (this.series.gameHistory || [])
                    .map((g) => `<button class="em-btn ${g.sent ? '' : 'em-btn-gold'}" style="padding:2px 7px;font-size:10.5px;" data-act="open-history-report" data-gnum="${g.gameNum}" title="查看、复制或补发第 ${g.gameNum} 局完整战报">📜 G${g.gameNum}${g.sent ? '✅' : '未发!'}</button>`)
                    .join('')
                : ''
            }
            ${
              !this.coachBpMode && (this.stage === 'BP' || this.stage === 'BP_REPORT') && this.series.gameNum > 1 && (this.series.gameHistory || []).length
                ? `<button class="em-btn" style="padding:2px 7px;font-size:10.5px;border-color:#f59e0b;color:#fde68a;" data-act="series-rollback-prev-game" title="误点进入下一局？一键安全回退到上一局结算页面（可补发战报或换人）">↩️ 回退上一局</button>`
                : ''
            }
            ${
              !this.coachBpMode && ['SETUP', 'BP', 'MATCH_REPORT'].includes(this.stage)
                ? `<button class="em-btn" style="padding:2px 7px;font-size:10.5px;" data-act="open-series-sub-modal" title="BO3/BO5 局间换上替补或调整双方出场阵容">🔄 局间换替补</button>`
                : ''
            }
          </div>
        </div>

        <div class="em-team-hdr right">
          <div class="em-team-line">
            <span class="em-team-pill red">${esc(this.config.redTeamTag)} · 红色方${this.config.userSide === 'RED' ? (this.coachBpMode ? '（执教）' : '（玩家）') : '（AI）'}</span>
            ${this.getTeamLogoHtml(this.config.redTeamTag)}
          </div>
          <div class="em-top-bans">${renderBans('RED')}</div>
        </div>
      </div>
    `;
  }

  syncPlayerMatchFromEraWorld(targetMatch = null, { preserveScrim = false, forceOfficial = false } = {}) {
    const world = this.eraWorld;
    if (!world) return false;
    // 铁律保护：只要当前已有进行中的 BP / BP 战报 / 局内模拟 / 未打完的 BO 系列赛，绝不允许重回赛场时重置回 SETUP 逼玩家重新 BP！
    if (!forceOfficial && !targetMatch && !this.coachMatchSession && this.hasActiveInProgressMatch()) {
      return true;
    }
    const userTag = world.meta?.userClubTag;
    const club = userTag ? world.clubs?.[userTag] : null;
    let detectedScrim = false;
    if (!forceOfficial) {
      try {
        const recentChat = getRecentChatText(6);
        detectedScrim = detectMatchTypeFromChatText(recentChat, {
          mvuPhase: this.ctx?.phase,
          mvuTournament: this.ctx?.tournament,
        }) === 'scrim';
      } catch (_) {}
    }
    const wantScrim = !forceOfficial && (Boolean(preserveScrim) || Boolean(this.isScrim) || detectedScrim);
    const m = wantScrim
      ? null
      : (targetMatch
          || (this.activeCoachMatch && !this.activeCoachMatch.played ? this.activeCoachMatch : null)
          || world.schedule?.find((x) => !x.played && x.isUserMatch)
          || null);

    const userKey = world.meta?.userPlayerKey || '__user_player__';
    const userP = world.players?.[userKey] || null;
    const starterLane = club ? ROLES.find((r) => club.roster?.[r] === userKey) : null;
    const userRole = starterLane || userP?.role || this.config.userRole || 'MID';
    const userIgn = userP?.id || world.meta?.userName || this.config.userIgn || '主角';

    const blueTag = m?.blueTag || userTag || this.config.blueTeamTag;
    const fallbackOpp = Object.values(world.clubs || {}).find((c) => c.region === world.meta?.userRegion && c.tag !== userTag)?.tag || this.config.redTeamTag;
    const redTag = m?.redTag || (blueTag === userTag ? fallbackOpp : userTag);
    const userSide = String(blueTag || '').toUpperCase() === String(userTag || '').toUpperCase() ? 'BLUE' : 'RED';
    const bo = m?.bo || this.config.bo || 'BO3';

    const isSameMatch = Boolean(!wantScrim && m && this.activeEraPlayerMatch && this.activeEraPlayerMatch.id === m.id && this.stage !== 'SETUP' && !this.isCurrentSeriesOver());
    this.activeEraPlayerMatch = wantScrim ? null : m;
    if (m && !wantScrim) this.activeCoachMatch = m;

    if (!isSameMatch) {
      this.config.seasonId = world.meta?.currentSeason || this.config.seasonId;
      this.config.date = m?.dateStr || `${world.meta?.currentYear || 2025}-03-15`;
      this.config.tournament = wantScrim ? '内部训练赛（Scrims · 保密）' : (m?.eventName || '常规赛');
      this.config.bo = bo;
      this.config.fearless = (world.meta?.currentSeasonNum || 15) >= 15;
      this.config.userSide = userSide;
      this.config.userRole = userRole;
      this.config.userIgn = userIgn;
      this.config.blueTeamTag = blueTag;
      this.config.redTeamTag = redTag;
      this.isScrim = wantScrim;
      if (wantScrim) this.showManualOverride = true;
      this.series = { bo, gameNum: 1, scoreBlue: 0, scoreRed: 0, fearlessUsedIds: [], prevGameSummary: null, gameHistory: [] };
      this.seriesSubNote = '';
      this.viewingHistoryGameNum = null;
      this.stage = 'SETUP';

      // 将动态沙盒双方最新首发（含自建俱乐部 STAR 与转会名单）完整写入赛场阵容！
      this.customRosterOverrides = {};
      for (const [side, tag] of [['BLUE', blueTag], ['RED', redTag]]) {
        const c = world.clubs?.[tag];
        if (!c) continue;
        const key = resolveRosterOverrideKey(side, tag, blueTag, redTag);
        this.customRosterOverrides[key] = {};
        for (const r of ROLES) {
          const p = world.players?.[c.roster?.[r]];
          if (p?.id) this.customRosterOverrides[key][r] = p.id;
        }
      }
    }
    return true;
  }

  startScrimMatch({ opponentTag = '', bo = 'BO3', userSide = 'BLUE' } = {}) {
    if (this.eraWorld && !this.guardCanStartMatch({ checkStorySync: false })) return false;
    const world = this.eraWorld;
    const userTag = world?.meta?.userClubTag || (this.config.userSide === 'RED' ? this.config.redTeamTag : this.config.blueTeamTag) || 'RNG';
    const fallbackOpp = world
      ? (Object.values(world.clubs || {}).find((c) => c.region === world.meta?.userRegion && c.tag !== userTag)?.tag
          || Object.values(world.clubs || {}).find((c) => c.tag !== userTag)?.tag
          || 'T1')
      : (userTag === 'BLG' ? 'T1' : 'BLG');
    const oppTag = (opponentTag && opponentTag !== userTag) ? opponentTag : fallbackOpp;
    const normSide = userSide === 'RED' ? 'RED' : 'BLUE';
    const normBo = ['BO1', 'BO3', 'BO5'].includes(bo) ? bo : 'BO3';
    const blueTag = normSide === 'BLUE' ? userTag : oppTag;
    const redTag = normSide === 'BLUE' ? oppTag : userTag;

    this.scrimDraft = { opponentTag: oppTag, bo: normBo, userSide: normSide };
    this.showScrimModal = false;

    if (world && resolveMatchDayControlMode(world) !== 'player_micro') {
      const scrimMatch = {
        id: `scrim_${Date.now()}`,
        isScrim: true,
        eventName: '内部训练赛（Scrims · 保密）',
        roundName: '基地约战试阵',
        dateStr: `${world.meta?.currentYear || 2025}-${String(Math.min(12, Math.max(1, Number(world.meta?.currentMonth) || 3))).padStart(2, '0')}-15`,
        blueTag,
        redTag,
        bo: normBo,
        played: false,
        isUserMatch: true,
      };
      this.startCoachMatchSession(scrimMatch, { isScrim: true });
      this.toast(`🧪 已约战 ${oppTag} 开启内部保密训练赛（${normBo}，不记正式积分榜）！`);
      return true;
    }

    this.coachBpMode = false;
    this.coachMatchSession = null;
    this.activeEraPlayerMatch = null;
    this.isScrim = true;

    if (world) {
      const userKey = world.meta?.userPlayerKey || '__user_player__';
      const club = world.clubs?.[userTag];
      const userP = world.players?.[userKey] || null;
      const starterLane = club ? ROLES.find((r) => club.roster?.[r] === userKey) : null;
      this.config.seasonId = world.meta?.currentSeason || this.config.seasonId;
      this.config.date = `${world.meta?.currentYear || 2025}-03-15`;
      this.config.userRole = starterLane || userP?.role || this.config.userRole || 'MID';
      this.config.userIgn = userP?.id || world.meta?.userName || this.config.userIgn || '主角';
      this.config.fearless = (world.meta?.currentSeasonNum || 15) >= 15;
    }

    this.config.tournament = '内部训练赛（Scrims · 保密）';
    this.config.bo = normBo;
    this.config.userSide = normSide;
    this.config.blueTeamTag = blueTag;
    this.config.redTeamTag = redTag;
    this.series = { bo: normBo, gameNum: 1, scoreBlue: 0, scoreRed: 0, fearlessUsedIds: [], prevGameSummary: null, gameHistory: [] };
    this.seriesSubNote = '';
    this.viewingHistoryGameNum = null;
    this.stage = 'SETUP';
    this.showManualOverride = true;

    if (world) {
      this.customRosterOverrides = {};
      for (const [side, tag] of [['BLUE', blueTag], ['RED', redTag]]) {
        const c = world.clubs?.[tag];
        if (!c) continue;
        const key = resolveRosterOverrideKey(side, tag, blueTag, redTag);
        this.customRosterOverrides[key] = {};
        for (const r of ROLES) {
          const p = world.players?.[c.roster?.[r]];
          if (p?.id) this.customRosterOverrides[key][r] = p.id;
        }
      }
    }

    this.activeNavTab = 'MATCH';
    this.shellMode = 'WIDE';
    this.showDbPanel = false;
    this.showSettingsMenu = false;
    this.toast(`🧪 已约战 ${oppTag} 开启内部保密训练赛（${normBo}，不记正式积分榜）！`);
    this.render();
    return true;
  }

  startCoachMatchSession(match, { isScrim = false } = {}) {
    if (!this.eraWorld || !match) return;
    this.stopCoachAutoWatch();
    this.coachBpMode = false;
    const scrim = Boolean(isScrim || match?.isScrim);
    this.isScrim = scrim; // 正式联赛清零残留，内部训练赛完整保留保密标记！
    this.coachMatchSession = {
      match,
      isScrim: scrim,
      phase: 'PRE_BP', // PRE_BP | WATCH | LOCKER_ROOM | SERIES_END
      gameNum: 1,
      scoreBlue: 0,
      scoreRed: 0,
      fearlessUsedIds: [],
      sim: null,
      gameSummaries: [],
      lockerRoomLogs: [],
      coachDuelSummaries: [],
      bpSummaries: [],
      lockerDraft: null,
      directive: '',
      userWon: false,
      warningMsg: '',
      fired: false,
      lastGameBrief: '',
    };
    this.activeNavTab = 'MATCH';
    this.shellMode = 'WIDE';
    this.render();
  }

  launchCoachManualBp() {
    const cm = this.coachMatchSession;
    const world = this.eraWorld;
    if (!cm || !world) return;
    const perms = getIdentityPermissions(world);
    if (!perms.canControlCoachBp) {
      return this.toast(`🔒 ${perms.locks?.coachBp || '当前已聘请专职主教练，老板不可亲自上台 BP！'}`);
    }
    const m = cm.match;
    const userSide = m.blueTag === world.meta.userClubTag ? 'BLUE' : 'RED';
    this.config.seasonId = world.meta.currentSeason;
    this.config.date = m.dateStr || `${world.meta.currentYear}-03-15`;
    this.config.tournament = m.eventName || '常规赛';
    this.config.bo = m.bo || 'BO3';
    this.config.fearless = world.meta.currentSeasonNum >= 15;
    this.config.userSide = userSide;
    this.config.blueTeamTag = m.blueTag;
    this.config.redTeamTag = m.redTag;
    this.series.bo = m.bo || 'BO3';
    this.series.gameNum = cm.gameNum;
    this.series.scoreBlue = cm.scoreBlue;
    this.series.scoreRed = cm.scoreRed;
    this.series.fearlessUsedIds = [...(cm.fearlessUsedIds || [])];

    // 同步动态沙盒最新首发名单（含转会/替补换人）到 BP 面板
    this.customRosterOverrides = {};
    for (const [side, tag] of [['BLUE', m.blueTag], ['RED', m.redTag]]) {
      const club = world.clubs[tag];
      if (!club) continue;
      const key = resolveRosterOverrideKey(side, tag, m.blueTag, m.redTag);
      this.customRosterOverrides[key] = {};
      for (const r of ROLES) {
        const p = world.players[club.roster[r]];
        if (p?.id) this.customRosterOverrides[key][r] = p.id;
      }
    }
    this.coachBpMode = true;
    this.activeNavTab = 'MATCH';
    this.startBpStage();
  }

  finishCoachBpIntoWatch() {
    const cm = this.coachMatchSession;
    const world = this.eraWorld;
    if (!cm || !world || !this.bp?.finished) return;
    const blueChamps = {};
    const redChamps = {};
    for (const s of this.bp.picks.BLUE || []) {
      const c = this.championsById[s.champId];
      blueChamps[s.role] = { champId: s.champId, champName: c?.name || s.champId, archetype: c?.archetype || '' };
    }
    for (const s of this.bp.picks.RED || []) {
      const c = this.championsById[s.champId];
      redChamps[s.role] = { champId: s.champId, champName: c?.name || s.champId, archetype: c?.archetype || '' };
    }
    cm.fearlessUsedIds = cm.fearlessUsedIds || [];
    for (const s of [...(this.bp.picks.BLUE || []), ...(this.bp.picks.RED || [])]) {
      if (s.champId && !cm.fearlessUsedIds.includes(s.champId)) cm.fearlessUsedIds.push(s.champId);
    }
    const fmtSide = (picks) => ROLES.map((r) => `${ROLE_CN[r]}:${picks[r]?.champName || ''}`).join('/');
    cm.bpSummaries.push(`第${cm.gameNum}局 蓝(${cm.match.blueTag})[${fmtSide(blueChamps)}] vs 红(${cm.match.redTag})[${fmtSide(redChamps)}]`);
    const opSet = new Set((this.getActiveOpInfo()?.opChampIds || []).map((x) => String(x).toLowerCase()));
    const countOp = (picks) => Object.values(picks).filter((p) => opSet.has(String(p?.champId || '').toLowerCase())).length;
    const isUserBlue = cm.match.blueTag === world.meta.userClubTag;
    const userOpHits = countOp(isUserBlue ? blueChamps : redChamps);
    const enemyOpHits = countOp(isUserBlue ? redChamps : blueChamps);
    this.coachBpMode = false;
    cm.sim = createCoachWatchSim({
      world,
      match: cm.match,
      db: this.esportsDb,
      blueChamps,
      redChamps,
      coachPlan: world.userCoach?.nextMatchPlan,
      gameNum: cm.gameNum,
      userOpHits,
      enemyOpHits,
      seed: (world.meta.rngState || 2026) + cm.gameNum * 773,
    });
    cm.phase = 'WATCH';
    this.render();
  }

  launchCoachQuickBpAndWatch() {
    const cm = this.coachMatchSession;
    const world = this.eraWorld;
    if (!cm || !world) return;
    // 严格按当前赛季过滤已上线英雄 + 同步版本信息（彻底杜绝 S1–S14 快进/VIP观战冒出未来英雄！）
    const curSn = Number(world.meta.currentSeasonNum) || 15;
    if (world.meta.currentSeason) this.config.seasonId = world.meta.currentSeason;
    if (cm.match?.dateStr) this.config.date = cm.match.dateStr;
    if (cm.match?.eventName) this.config.tournament = cm.match.eventName;
    const eraChamps = this.champions.filter((c) => (Number(c.releaseSeason) || 1) <= curSn);
    const basePool = eraChamps.length >= 10 ? eraChamps : this.champions;
    const poolByRole = {};
    for (const r of ROLES) {
      poolByRole[r] = basePool.filter((c) => Array.isArray(c.roles) ? c.roles.includes(r) : true);
    }
    const isFearless = curSn >= 15;
    cm.fearlessUsedIds = cm.fearlessUsedIds || [];
    const used = new Set(isFearless ? cm.fearlessUsedIds : []);
    const pickFor = (r, seedOff) => {
      const arr = poolByRole[r].length ? poolByRole[r] : basePool;
      const start = Math.abs((world.meta.rngState || 100) + cm.gameNum * 37 + seedOff) % arr.length;
      for (let i = 0; i < arr.length; i++) {
        const c = arr[(start + i) % arr.length];
        if (!used.has(c.id)) {
          used.add(c.id);
          if (isFearless && !cm.fearlessUsedIds.includes(c.id)) cm.fearlessUsedIds.push(c.id);
          return { champId: c.id, champName: c.name, archetype: c.archetype || '' };
        }
      }
      return { champId: arr[0]?.id || 'Orianna', champName: arr[0]?.name || '发条魔灵', archetype: arr[0]?.archetype || '' };
    };
    const blueChamps = {};
    const redChamps = {};
    ROLES.forEach((r, idx) => {
      blueChamps[r] = pickFor(r, idx * 13 + 3);
      redChamps[r] = pickFor(r, idx * 17 + 11);
    });
    const fmtSide = (picks) => ROLES.map((r) => `${ROLE_CN[r]}:${picks[r]?.champName || ''}`).join('/');
    const activeCoach = resolveActiveClubCoach(world);
    const bpTag = activeCoach.isVipBox ? `主帅「${activeCoach.name}」BP` : '快速BP';
    cm.bpSummaries.push(`第${cm.gameNum}局(${bpTag}) 蓝(${cm.match.blueTag})[${fmtSide(blueChamps)}] vs 红(${cm.match.redTag})[${fmtSide(redChamps)}]`);
    const opSet = new Set((this.getActiveOpInfo()?.opChampIds || []).map((x) => String(x).toLowerCase()));
    const countOp = (picks) => Object.values(picks).filter((p) => opSet.has(String(p?.champId || '').toLowerCase())).length;
    const isUserBlue = cm.match.blueTag === world.meta.userClubTag;
    cm.sim = createCoachWatchSim({
      world,
      match: cm.match,
      db: this.esportsDb,
      blueChamps,
      redChamps,
      coachPlan: world.userCoach?.nextMatchPlan,
      gameNum: cm.gameNum,
      userOpHits: countOp(isUserBlue ? blueChamps : redChamps),
      enemyOpHits: countOp(isUserBlue ? redChamps : blueChamps),
      seed: (world.meta.rngState || 2026) + cm.gameNum * 911,
    });
    cm.phase = 'WATCH';
    this.render();
  }

  stepCoachWatchOneWave() {
    const cm = this.coachMatchSession;
    if (!cm?.sim) return;
    if (cm.sim.finished) {
      this.stopCoachAutoWatch();
      return this.render();
    }
    stepCoachAutoWave(cm.sim, { coachPlan: this.eraWorld?.userCoach?.nextMatchPlan, spellsByChampId: this.spellsByChampId });
    if (cm.sim.finished) this.stopCoachAutoWatch();
    this.render();
  }

  toggleCoachAutoWatch() {
    if (this.coachWatchTimer) {
      this.stopCoachAutoWatch();
      return this.render();
    }
    this.coachWatchTimer = setInterval(() => {
      if (!this.coachMatchSession?.sim || this.coachMatchSession.sim.finished) {
        this.stopCoachAutoWatch();
        this.render();
        return;
      }
      this.stepCoachWatchOneWave();
    }, 620);
    this.render();
  }

  skipCoachWatchToEnd() {
    this.stopCoachAutoWatch();
    const cm = this.coachMatchSession;
    if (!cm?.sim) return;
    runCoachAutoFullGame(cm.sim, { coachPlan: this.eraWorld?.userCoach?.nextMatchPlan, spellsByChampId: this.spellsByChampId });
    this.render();
  }

  finishCurrentCoachGame() {
    this.stopCoachAutoWatch();
    const cm = this.coachMatchSession;
    const world = this.eraWorld;
    if (!cm?.sim?.finished || !world) return;
    const winnerSide = cm.sim.winner;
    const winnerTag = winnerSide === 'BLUE' ? cm.match.blueTag : cm.match.redTag;
    if (winnerSide === 'BLUE') cm.scoreBlue += 1;
    else cm.scoreRed += 1;
    const bKills = cm.sim.teams.BLUE?.kills || 0;
    const rKills = cm.sim.teams.RED?.kills || 0;
    const mvpKda = cm.sim.mvp?.kda || (cm.sim.mvp && cm.sim.mvp.k != null ? `${cm.sim.mvp.k}/${cm.sim.mvp.d}/${cm.sim.mvp.a}` : '0/0/0');
    const mvpText = cm.sim.mvp ? `${cm.sim.mvp.fullName}(${cm.sim.mvp.champName} ${mvpKda})` : '无';
    const brief = `${winnerTag} 胜（${cm.sim.minute}分钟，人头 ${bKills}:${rKills}，MVP：${mvpText}）`;
    cm.gameSummaries.push(brief);
    if (cm.sim.coachDuel) {
      const cd = cm.sim.coachDuel;
      cm.coachDuelSummaries = cm.coachDuelSummaries || [];
      cm.coachDuelSummaries.push(
        `我方(${cd.userCoachName}) vs 敌方(${cd.enemyCoach.name})：${cd.bpVerdict}｜${cd.earlyVerdict}｜${cd.lateVerdict}${cd.triggers?.length ? `｜${cd.triggers.join('；')}` : ''}`
      );
    }
    cm.lastGameBrief = `第 ${cm.gameNum} 局：${brief}`;

    const needWins = cm.match.bo === 'BO5' ? 3 : cm.match.bo === 'BO1' ? 1 : 2;
    if (cm.scoreBlue >= needWins || cm.scoreRed >= needWins) {
      const seriesWinner = cm.scoreBlue > cm.scoreRed ? cm.match.blueTag : cm.match.redTag;
      const scoreText = `${cm.scoreBlue}:${cm.scoreRed}`;
      const plan = world.userCoach?.nextMatchPlan || { earlyPlan: 'OBJ_CONTROL', fightPlan: 'HARD_ENGAGE' };
      const tacNote = `${COACH_EARLY_PLANS[plan.earlyPlan]?.label || '野区控图'} + ${COACH_FIGHT_PLANS[plan.fightPlan]?.label || '正面强开'}`;
      const isScrimSeries = Boolean(cm.isScrim || cm.match?.isScrim);
      const userWon = String(seriesWinner || '').toUpperCase() === String(world.meta.userClubTag || '').toUpperCase();
      if (isScrimSeries) {
        // 内部训练赛严格隔离：绝不改动正式积分榜、赛程、资金、信任度、下课判定或强制同步锁！
        cm.userWon = userWon;
        cm.warningMsg = '';
        cm.fired = false;
      } else {
        const rec = recordUserMatchResult(world, {
          matchId: cm.match.id,
          winnerTag: seriesWinner,
          scoreText,
          mvpIgn: cm.sim.mvp?.ign || '',
          summaryNote: `${cm.match.dateStr} ${cm.match.eventName}：${cm.match.blueTag} ${scoreText} ${cm.match.redTag}（${seriesWinner} 胜）`,
        });
        const perms = getIdentityPermissions(world);
        if (world.userCoach && perms.canControlCoachBp) {
          const duelWon = Boolean(cm.sim.coachDuel && (cm.sim.coachDuel.bpPowerDelta || 0) > 0);
          const evTxt = `${cm.match.eventName || ''} ${cm.match.roundName || ''}`;
          const isPlayoffs = /季后赛|淘汰赛|MSI|世界赛|先锋赛/i.test(evTxt);
          const isFinals = /决赛|总决赛/i.test(evTxt);
          const isTitle = rec.userWon && isFinals;
          applyCoachMatchGrowth(world, { won: rec.userWon, isPlayoffs, isFinals, wonCoachDuel: duelWon, isTitle });
        }
        cm.userWon = rec.userWon;
        cm.warningMsg = rec.warningMsg || '';
        cm.fired = Boolean(rec.fired);
        this.activeCoachMatch = null;
      }
      cm.directive = compileCoachMatchDirective({
        world,
        match: cm.match,
        winnerTag: seriesWinner,
        scoreText,
        gameSummaries: cm.gameSummaries,
        lockerRoomLogs: cm.lockerRoomLogs,
        coachDuelSummaries: cm.coachDuelSummaries || [],
        tacticalNote: tacNote,
        bpSummary: cm.bpSummaries.join('；'),
        warningMsg: cm.warningMsg,
        fired: cm.fired,
        isScrim: isScrimSeries,
        promptStyle: this.reportPromptStyle || 'realistic',
      });
      this.lastCoachDirective = cm.directive;
      cm.phase = 'SERIES_END';
      if (!isScrimSeries) {
        this.persistEraWorld();
        this.refreshLiveDbInjection();
      }
      return this.render();
    }

    // 进入 BO3 / BO5 局间休息室
    const curPlan = world.userCoach?.nextMatchPlan || { earlyPlan: 'OBJ_CONTROL', fightPlan: 'HARD_ENGAGE' };
    cm.lockerDraft = {
      subBenchKey: '',
      speechId: winnerTag === world.meta.userClubTag ? 'VOD_BREAKDOWN' : 'CALM',
      earlyPlan: curPlan.earlyPlan,
      fightPlan: curPlan.fightPlan,
    };
    cm.phase = 'LOCKER_ROOM';
    this.render();
  }

  exportEraWorldJson() {
    if (!this.eraWorld) return this.toast('当前暂无年代沙盒存档可导出');
    try {
      const json = serializeEraWorld(this.eraWorld);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `esports_era_${this.eraWorld.meta.currentSeason}_${this.eraWorld.meta.userClubTag || 'save'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this.toast('✅ 年代沙盒 JSON 备份已导出！');
    } catch (err) {
      this.toast(`导出失败：${err.message}`);
    }
  }

  importEraWorldJson(rawText) {
    const world = deserializeEraWorld(rawText);
    backfillWorldNationalities(world, this.esportsDb);
    this.eraWorld = world;
    this.showEraWizard = false;
    this.resetEraSessionUiState();
    this.terminalIdentity = world.meta.mode === 'owner' || world.meta.mode === 'gm'
      ? 'owner'
      : world.meta.mode === 'coach'
        ? 'coach'
        : 'player';
    this.leagueRegionTab = world.meta.userRegion || 'LPL';
    this.persistEraWorld();
    this.refreshLiveDbInjection();
    this.toast(`✅ 已成功导入 ${world.meta.currentYear}（${world.meta.currentSeason}）年代沙盒存档！`);
    this.render();
  }

  renderDanmakuOverlay() {
    if (!this.danmakuEnabled || !this.flyingDanmaku.length || !['BP', 'SIM'].includes(this.stage)) return '';
    return `
      <div class="em-danmaku-layer">
        ${this.flyingDanmaku
          .map(
            (d) => `<div class="em-danmaku-fly" style="top:${d.top}px;color:${d.color};animation-duration:${d.dur}s;animation-delay:${d.delay}s;">${esc(d.text)}</div>`
          )
          .join('')}
      </div>
    `;
  }

  render() {
    this.persistActiveMatchSnapshot();
    if (!this.shellEl) return;
    const theme = resolveActiveTerminalTheme(this);
    const isPhoneLayout = this.shellMode === 'PHONE' && this.activeNavTab === 'TERMINAL' && !this.showDbPanel && !this.showOffseasonModal;
    if (this.overlayEl) {
      this.overlayEl.classList.toggle('em-mode-phone', isPhoneLayout);
      this.overlayEl.classList.toggle('em-mode-wide', !isPhoneLayout);
    }
    this.shellEl.setAttribute('style', buildThemeCssVars(theme));
    this.syncLegacyPhoneAvoidance();

    const isCoachMatchView = this.activeNavTab === 'MATCH' && Boolean(this.coachMatchSession) && !this.coachBpMode;
    let bodyHtml = '';
    if (this.activeNavTab === 'TERMINAL') {
      bodyHtml = renderUnifiedTerminalView(this);
    } else if (this.activeNavTab === 'LEAGUE') {
      bodyHtml = `<div class="em-v3-terminal-wrap">${renderLeagueChronicleView(this)}</div>`;
    } else if (isCoachMatchView) {
      bodyHtml = renderCoachMatchdayView(this);
    } else if (this.stage === 'SETUP') {
      bodyHtml = this.renderSetup();
    } else if (this.stage === 'BP') {
      bodyHtml = this.renderBpThreeCol();
    } else if (this.stage === 'BP_REPORT') {
      bodyHtml = this.renderBpReport();
    } else if (this.stage === 'SIM') {
      bodyHtml = this.renderSimStage();
    } else {
      bodyHtml = this.renderMatchReport();
    }

    const latestCaster = this.liveComments[0];
    const isStandardMatch = this.activeNavTab === 'MATCH' && !isCoachMatchView;
    const footerHtml = isPhoneLayout
      ? ''
      : `
      <div class="em-footer-bar">
        <div class="em-footer-caster" style="min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          ${
            latestCaster && isStandardMatch
              ? `<span style="color:#ff4d5a;font-weight:900;margin-right:6px;">● LIVE</span><strong style="color:#dfc184;">${esc(latestCaster.speaker)}：</strong><span style="color:#dce5f2;">${esc(latestCaster.text)}</span>`
              : `<span style="color:#8d9aab;">《英雄联盟电竞之路 V3.0》· 主题：${esc(theme.name)}</span>`
          }
        </div>
        <div style="display:flex;gap:8px;flex-shrink:0;">
          ${isStandardMatch && this.stage === 'SETUP' ? `<button class="em-btn em-btn-gold" style="padding:7px 20px;" data-act="start-bp">进入赛场 BP 棋盘 →</button>` : ''}
          ${isStandardMatch && this.coachBpMode && this.stage === 'BP' && this.bp?.finished ? `<button class="em-btn em-btn-gold" style="padding:7px 20px;font-weight:900;" data-act="coach-bp-done-to-watch">📋 BP 完成 · 退居台下开始自动观战 →</button>` : ''}
          ${isStandardMatch && !this.coachBpMode && this.stage === 'BP' && this.bp?.finished ? `<button class="em-btn em-btn-gold" style="padding:7px 18px;" data-act="to-bp-report">确认最终分路 · 生成第 1 轮 BP 战报 →</button>` : ''}
          ${isStandardMatch && !this.coachBpMode && this.stage === 'BP' && this.bp?.finished ? `<button class="em-btn em-btn-blue" style="padding:7px 14px;" data-act="start-sim">跳过发BP直接开打 →</button>` : ''}
        </div>
      </div>
    `;

    const bpBgHtml = isStandardMatch && this.stage === 'BP'
      ? `<video class="em-bp-bg-video" src="${esc(this.emAsset('core_videos/bp_bg.mp4'))}" autoplay loop muted playsinline></video>`
      : '';
    const cinematicHtml = this.activeCinematic
      ? this.activeCinematic.type === 'NEXUS_END'
        ? (() => {
            const c = this.activeCinematic;
            // 蓝方赢则红方右上角基地爆炸(86%,14%)；红方赢则蓝方左下角基地爆炸(14%,86%)
            const nx = c.winnerSide === 'BLUE' ? 86 : 14;
            const ny = c.winnerSide === 'BLUE' ? 14 : 86;
            const isWin = c.userWon;
            return `<div class="em-nexus-overlay ${isWin ? 'victory' : 'defeat'}">
              <img class="em-nexus-map" src="${esc(c.mapUrl)}" style="transform-origin:${nx}% ${ny}%;" alt="基地爆炸" />
              <div class="em-nexus-flash"></div>
              <div class="em-nexus-ring r1"></div>
              <div class="em-nexus-ring r2"></div>
              <div class="em-nexus-crystal"></div>
              <div class="em-nexus-crest">
                <div class="em-nexus-emblem">${isWin ? 'VICTORY' : 'DEFEAT'}</div>
                <div class="em-nexus-sub">${isWin ? '胜 利' : '失 败'} · ${esc(c.winnerTag)} 摧毁敌方水晶枢纽</div>
                <button class="em-btn ${isWin ? 'em-btn-gold' : 'em-btn-red'}" style="margin-top:18px;padding:9px 26px;font-size:14px;font-weight:900;" data-act="skip-cinematic">继续查看 MVP 与赛后战报 →</button>
              </div>
            </div>`;
          })()
        : `<div class="em-cinematic-layer">
             <video class="em-cinematic-video" id="em-cinematic-vid" src="${esc(this.activeCinematic.url)}" autoplay playsinline></video>
             <div class="em-cinematic-hud">
               <span class="em-cinematic-tag">${esc(this.activeCinematic.label)}</span>
               <button class="em-btn em-btn-gold" data-act="skip-cinematic">⏭ 跳过过场动画</button>
             </div>
           </div>`
      : '';

    // 全局保存所有可滚动容器（主页/自由市场/退役名宿/资料库/俱乐部弹窗/休赛期/观战战报流等）滚动位置，避免点击头像放大或按钮时弹回顶部！
    this.shellEl.querySelectorAll('[data-scroll-id]').forEach((node) => {
      const sid = node.getAttribute('data-scroll-id');
      if (sid) this._scrollPositions[sid] = node.scrollTop;
    });
    const prevDbList = this.shellEl.querySelector('#em-db-list-pane');
    if (prevDbList && this.showDbPanel) {
      this.dbListScrollTop = prevDbList.scrollTop;
    }

    const settingsHtml = this.renderSettingsDrawer();
    const dbModalHtml = this.showDbPanel ? this.renderDbPanelOverlay() : '';
    const offseasonHtml = this.showOffseasonModal ? renderOffseasonModal(this) : '';
    const shopModalHtml = isStandardMatch && this.stage === 'SIM' && this.showShopModal ? this.renderShopModal() : '';
    const clashModalHtml = isStandardMatch && this.stage === 'SIM' && this.activeClashPopup ? this.renderClashPopupModal() : '';
    const stageSendModalHtml = isStandardMatch && this.stage === 'SIM' && this.pendingStageSendModal ? this.renderStageSendModal() : '';
    const clubModalHtml = this.inspectedClubTag ? renderClubRosterModal(this) : '';
    const historyReportModalHtml = this.renderSeriesHistoryReportModal();
    const seriesSubModalHtml = this.renderSeriesSubModal();
    const avatarLightboxHtml = this.renderAvatarLightbox();
    this.shellEl.innerHTML = `${bpBgHtml}${this.renderTopBroadcast()}${settingsHtml}<div class="em-body" data-scroll-id="main-body">${bodyHtml}</div>${footerHtml}${dbModalHtml}${offseasonHtml}${shopModalHtml}${clashModalHtml}${stageSendModalHtml}${cinematicHtml}${clubModalHtml}${historyReportModalHtml}${seriesSubModalHtml}${avatarLightboxHtml}`;
    this.shellEl.querySelectorAll('[data-scroll-id]').forEach((node) => {
      const sid = node.getAttribute('data-scroll-id');
      if (sid && this._scrollPositions[sid] > 0) {
        node.scrollTop = this._scrollPositions[sid];
      }
    });
    const nextDbList = this.shellEl.querySelector('#em-db-list-pane');
    if (nextDbList && this.dbListScrollTop > 0) {
      nextDbList.scrollTop = this.dbListScrollTop;
    }
    const cVid = this.shellEl.querySelector('#em-cinematic-vid');
    if (cVid) {
      cVid.addEventListener('ended', () => this.closeCinematic());
      cVid.addEventListener('error', () => this.closeCinematic());
    }
    this.bindEvents();
  }

  renderDbPanelOverlay() {
    const customObj = this.overlay?.customPeople || {};
    // 自定义新增人物置顶，确保不会被默认前 80 条截断而找不到
    const peopleObj = { ...customObj, ...(this.esportsDb?.people || {}) };
    const clubsObj = this.esportsDb?.clubs || {};
    const curYear = Number(String(this.config.date || '').slice(0, 4)) || 2025;
    const startYear = Number(this.overlay?.startYear) || curYear;
    const q = this.dbSearch.trim().toLowerCase();

    let listHtml = '';
    let detailHtml = '<div style="color:#8d9aab;padding:24px;text-align:center;">点击左侧任意人物或俱乐部查看完整活档案与逐赛季十维</div>';

    if (this.dbTab === 'PEOPLE') {
      const gbMap = this.overlay?.genderBentPeople || {};
      const items = Object.entries(peopleObj)
        .filter(([k, p]) => {
          if (this.dbTypeFilter === 'GB') {
            if (!gbMap[k.toLowerCase()]) return false;
          } else if (this.dbTypeFilter === 'CUSTOM') {
            if (!p.isCustom) return false;
          } else if (this.dbTypeFilter !== 'ALL' && !(p.types || []).includes(this.dbTypeFilter)) {
            return false;
          }
          if (!q) return true;
          return (
            String(p.id || '').toLowerCase().includes(q) ||
            String(p.name || '').toLowerCase().includes(q) ||
            (p.aliases || []).some((a) => String(a).toLowerCase().includes(q))
          );
        })
        .slice(0, 120);

      if (!this.dbSelectedKey || !peopleObj[this.dbSelectedKey]) {
        this.dbSelectedKey = items[0]?.[0] || null;
      }

      listHtml = items
        .map(([k, p]) => {
          const active = k === this.dbSelectedKey;
          const ch = this.overlay?.playerChanges?.[k];
          const isGb = Boolean(gbMap[k.toLowerCase()]);
          return `<div data-act="db-select" data-key="${esc(k)}" style="padding:7px 10px;cursor:pointer;border-bottom:1px solid rgba(255,255,255,0.06);background:${active ? 'rgba(200,170,110,0.22)' : 'transparent'};display:flex;justify-content:space-between;align-items:center;">
            <div>
              <strong style="color:${active ? '#ffd875' : '#e6d5b2'};">${esc(p.id)}</strong>
              ${isGb ? `<span style="color:#f472b6;font-size:11px;margin-left:4px;" title="已单独设定为性转">⚧</span>` : ''}
              ${(() => {
                const cSt = resolveCoachStatus(p, curYear);
                if (cSt) return `<span style="color:#fbbf24;font-size:10.5px;margin-left:4px;" title="当前时代已转型教练">🎓教练</span>`;
                const mSt = resolveManagementStatus(p, curYear);
                if (mSt?.inOffice) return `<span style="color:#34d399;font-size:10.5px;margin-left:4px;" title="当前年份（${curYear}）在任管理层">🏢${esc(mSt.primary?.club || '在任')}</span>`;
                if (mSt?.isFuture) return `<span style="color:#94a3b8;font-size:10px;margin-left:4px;" title="尚未入行（${mSt.firstActiveYear}年起活跃，当前存档AI自动防穿越屏蔽）">⏳${mSt.firstActiveYear}</span>`;
                const pSt = resolvePostCareerStatus(p, curYear);
                if (pSt) return `<span style="color:#38bdf8;font-size:10.5px;margin-left:4px;" title="当前时代已退役转型">🎙️${esc(pSt.role.slice(0, 4))}</span>`;
                return '';
              })()}
              ${p.name ? `<span style="color:#8d9aab;font-size:11px;margin-left:5px;">${esc(p.name)}</span>` : ''}
            </div>
            <span style="font-size:10.5px;color:#7ce6ff;">${esc((p.types || []).join('/'))}${ch?.ovrDelta ? ` (${ch.ovrDelta > 0 ? '+' : ''}${ch.ovrDelta})` : ''}</span>
          </div>`;
        })
        .join('') || '<div style="padding:16px;color:#8d9aab;">未找到匹配人物</div>';

      const sel = this.dbSelectedKey ? peopleObj[this.dbSelectedKey] : null;
      if (sel) {
        const ch = this.overlay?.playerChanges?.[this.dbSelectedKey] || {};
        const prof = resolvePlayerSeasonProfile({
          db: this.esportsDb,
          index: this.liveDbIndex,
          ign: sel.id,
          seasonId: this.config.seasonId,
          role: sel.role || 'MID',
          overlay: this.overlay,
        });
        const filteredBio = filterProfileByDivergence(sel.summary, {
          startYear,
          currentYear: curYear,
          majorEvents: ch.majorEvents || [],
        });
        const sigText = (prof.signatures || []).map((s) => `${s.name}(${s.prof})`).join(' · ') || '无记录';
        const isSelGb = Boolean(this.overlay?.genderBentPeople?.[this.dbSelectedKey.toLowerCase()]);
        const gbModeStr = String(this.ctx?.genderBendMode || '关闭');
        const isSelFemale = (sel.types || []).includes('女');
        const isGlobalGbForThis =
          (gbModeStr.includes('选手全员性转') && (sel.types || []).includes('选手') && !isSelFemale) ||
          gbModeStr.includes('性别反转');
        const showGbCard = isSelGb || isGlobalGbForThis;
        const gbProf = showGbCard ? buildGenderBendProfile(this.dbSelectedKey, sel, prof) : null;
        const gbCardHtml = showGbCard
          ? isSelFemale && gbModeStr.includes('性别反转')
            ? `<div style="margin-bottom:8px;padding:9px 10px;background:linear-gradient(135deg,rgba(56,189,248,0.14),rgba(99,102,241,0.10));border:1px solid rgba(125,211,252,0.45);border-radius:6px;font-size:11.5px;line-height:1.55;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                  <strong style="color:#7dd3fc;">♂ 全员性别反转 · 帅气男性形态（已同步注入 AI）</strong>
                </div>
                <div style="color:#e2e8f0;">保留原 ID、职业身份、性格与专业功底，外貌、声线与气质自然反转为高颜值帅气男主持/男主播形态。</div>
              </div>`
            : `<div style="margin-bottom:8px;padding:9px 10px;background:linear-gradient(135deg,rgba(236,72,153,0.16),rgba(157,23,77,0.12));border:1px solid rgba(244,114,182,0.5);border-radius:6px;font-size:11.5px;line-height:1.58;">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:5px;">
                  <strong style="color:#fbcfe8;">⚧ 性转女性形态：${esc(gbProf.title)}</strong>
                  <span style="font-size:10.5px;padding:1px 7px;border-radius:999px;background:rgba(244,114,182,0.22);color:#fce7f3;border:1px solid rgba(244,114,182,0.45);">${gbProf.isHandcrafted ? '✨ 明星专属定制' : '⚙️ 十维/位置数据生成'} · 已同步注入 AI</span>
                </div>
                <div style="color:#f8fafc;"><strong style="color:#f9a8d4;">身高与三围：</strong>${esc(gbProf.measurements)}</div>
                <div style="color:#f8fafc;margin-top:3px;"><strong style="color:#f9a8d4;">外貌与穿搭：</strong>${esc(gbProf.appearance)}</div>
                <div style="color:#f8fafc;margin-top:3px;"><strong style="color:#f9a8d4;">声线与气质：</strong>${esc(gbProf.voice)}</div>
                <div style="color:#f8fafc;margin-top:3px;"><strong style="color:#f9a8d4;">赛场反差萌点：</strong>${esc(gbProf.contrast)}</div>
                <div style="color:#fde68a;margin-top:3px;"><strong style="color:#f9a8d4;">社区/虎扑热梗：</strong>${esc(gbProf.meme)}</div>
                <div style="color:#cbd5e1;font-size:10.5px;margin-top:4px;opacity:0.9;">※ 原配伴侣完整保留并自动转为【百合伴侣】关系，亲属关系全部保留；完整保留原 ID、逐赛季十维实力与打法黑话。</div>
              </div>`
          : '';
        const coachEraInfo = !sel.isCustom ? resolveCoachStatus(sel, curYear) : null;
        const postCareerEraInfo = !sel.isCustom && !coachEraInfo ? resolvePostCareerStatus(sel, curYear) : null;
        const mgmtEraInfo = !sel.isCustom ? resolveManagementStatus(sel, curYear) : null;
        const mgmtCardHtml = mgmtEraInfo?.inOffice
          ? `<div style="margin-bottom:8px;padding:7px 10px;background:rgba(52,211,153,0.12);border:1px solid rgba(52,211,153,0.45);border-radius:6px;font-size:11.5px;color:#a7f3d0;">
              <strong>🏢 当前年份（${curYear}）在任管理层：${esc(mgmtEraInfo.tenures.map((t) => `${t.club} · ${t.role}`).join(' ／ '))}</strong>
              <div style="color:#e2e8f0;margin-top:2px;">${esc(mgmtEraInfo.primary?.note || '')}（转会/续约/更衣室剧情将自动按年份注入此人，未来事件已自动防剧透裁剪）</div>
            </div>`
          : mgmtEraInfo?.isFuture
            ? `<div style="margin-bottom:8px;padding:7px 10px;background:rgba(148,163,184,0.14);border:1px solid rgba(148,163,184,0.45);border-radius:6px;font-size:11.5px;color:#cbd5e1;">
                <strong>⏳ 时代隔离提示：此管理层自 ${mgmtEraInfo.firstActiveYear} 年起活跃，当前存档年份（${curYear}）尚未入行</strong>
                <div style="color:#94a3b8;margin-top:2px;">你在资料库仍可查阅其基础设定，但 AI 正文剧情引擎已自动屏蔽此人，绝不会发生时空穿越。</div>
              </div>`
            : mgmtEraInfo?.status === 'former' && mgmtEraInfo.lastTenure
              ? `<div style="margin-bottom:8px;padding:7px 10px;background:rgba(251,191,36,0.10);border:1px solid rgba(251,191,36,0.38);border-radius:6px;font-size:11.5px;color:#fde68a;">
                  <strong>🏢 历史前任管理层（${curYear} 年已卸任）：原 ${esc(mgmtEraInfo.lastTenure.club)} ${esc(mgmtEraInfo.lastTenure.role)}（${mgmtEraInfo.lastTenure.from}–${mgmtEraInfo.lastTenure.to}）</strong>
                  <div style="color:#e2e8f0;margin-top:2px;">剧情中提及此人时，AI 将明确其为前任/已卸任身份，不会错当成现任经理。</div>
                </div>`
              : '';
        const coachCardHtml = (coachEraInfo
          ? `<div style="margin-bottom:8px;padding:7px 10px;background:rgba(251,191,36,0.12);border:1px solid rgba(251,191,36,0.45);border-radius:6px;font-size:11.5px;color:#fde68a;">
              <strong>🎓 跨时代身份已自动切换：当前年份（${curYear}）已转型为【${esc(coachEraInfo.role)}】</strong>
              <div style="color:#e2e8f0;margin-top:2px;">${esc(coachEraInfo.note)}（AI 剧情中将自动以教练/监督身份出场；旧赛季存档仍自动还原为现役选手）</div>
            </div>`
          : postCareerEraInfo
            ? `<div style="margin-bottom:8px;padding:7px 10px;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.45);border-radius:6px;font-size:11.5px;color:#bae6fd;">
                <strong>🎙️ 跨时代身份已自动切换：当前年份（${curYear}）已退役转型为【${esc(postCareerEraInfo.role)}】</strong>
                <div style="color:#e2e8f0;margin-top:2px;">${esc(postCareerEraInfo.note)}（AI 剧情中将自动以退役主播/解说/幕后身份出场；旧赛季存档仍自动还原为现役选手）</div>
              </div>`
            : '') + mgmtCardHtml;
        const coachSixDimHtml = sel.coachStats
          ? `<div style="margin-bottom:8px;padding:8px 10px;background:rgba(200,170,110,0.12);border:1px solid rgba(200,170,110,0.45);border-radius:6px;font-size:11.5px;color:#f0e6d2;">
              <strong style="color:#ffd875;">📋 教练六维执教评估（${esc(sel.coachStats.style || '职业教练')}）</strong>
              <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px 10px;margin-top:5px;">
                <span>BP 博弈：<strong>${sel.coachStats.draft ?? 78}</strong></span>
                <span>战术运营：<strong>${sel.coachStats.macro ?? 78}</strong></span>
                <span>临场应变：<strong>${sel.coachStats.adapt ?? 76}</strong></span>
                <span>更衣室掌控：<strong>${sel.coachStats.morale ?? 76}</strong></span>
                <span>眼光识才：<strong style="color:#7ce6ff;">${sel.coachStats.scouting ?? 76}</strong></span>
                <span>公关抗压：<strong style="color:#6ee7b7;">${sel.coachStats.composure ?? 76}</strong></span>
              </div>
            </div>`
          : '';
        detailHtml = `
          ${coachCardHtml}
          ${coachSixDimHtml}
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
            <div style="display:flex;align-items:center;gap:10px;">
              ${renderPersonAvatarHtml({ name: sel.id, aliases: [sel.name, ...(sel.aliases || [])], avatarIndex: this.avatarIndex, size: 52, accentColor: '#ffd875' })}
              <div>
                <div>
                  <strong style="font-size:18px;color:#ffd875;">${esc(sel.id)}</strong>
                  <button class="em-btn" style="padding:2px 6px;font-size:10.5px;margin-left:6px;" data-act="upload-person-avatar" data-person="${esc(sel.id)}" title="为该人物上传自定义本地头像">📷 换头像</button>
                </div>
                <div style="color:#b2bfd0;font-size:12px;margin-top:2px;">${esc(sel.name || '')} · ${esc((sel.types || []).join('/'))} · ${esc(sel.birth || '')}</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              ${sel.isCustom ? `<button class="em-btn" style="padding:3px 10px;font-size:11.5px;border-color:#ef4444;color:#fca5a5;background:rgba(239,68,68,0.14);" data-act="db-delete-custom" data-key="${esc(this.dbSelectedKey)}">🗑️ 删除自定义人物</button>` : ''}
              <button class="em-btn ${isSelGb ? 'em-btn-gold' : ''}" style="padding:3px 10px;font-size:11.5px;${isSelGb ? 'background:linear-gradient(180deg,#ec4899,#9d174d);color:#fff;border-color:#fbcfe8;' : ''}" data-act="db-toggle-gb" data-key="${esc(this.dbSelectedKey)}">${isSelGb ? '⚧ 已性转（点此恢复）' : '⚧ 单独性转此人'}</button>
              ${prof.foundInDb ? `<span style="padding:3px 10px;border:1px solid #dfc184;border-radius:4px;color:#ffd875;font-weight:900;">${esc(this.config.seasonId)} OVR ${prof.ovr}</span>` : ''}
            </div>
          </div>
          ${
            (sel.types || []).includes('选手')
              ? `<div style="margin-bottom:8px;padding:8px;background:rgba(10,200,249,0.08);border:1px solid rgba(10,200,249,0.28);border-radius:4px;font-size:11.5px;">
                  <div style="color:#7ce6ff;font-weight:800;margin-bottom:4px;">当季十维属性（读取自原卡逐赛季十维表）：</div>
                  <div class="em-db-stats-grid" style="display:grid;grid-template-columns:repeat(5,1fr);gap:4px;color:#e6d5b2;">
                    ${Object.entries(prof.ability).map(([k, v]) => `<span>${esc(k)} <strong>${esc(v)}</strong></span>`).join('')}
                  </div>
                  <div style="margin-top:6px;color:#dfc184;">绝活英雄：${esc(sigText)}</div>
                  <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span style="color:#9ba7b8;">记录重大变故（平时保持稳定）：</span>
                    <button class="em-btn" style="padding:2px 8px;font-size:11px;" data-act="db-major-event" data-key="${esc(this.dbSelectedKey)}" data-delta="3" data-label="大赛夺冠/状态爆棚(+3)">🏆 夺冠爆棚 +3</button>
                    <button class="em-btn" style="padding:2px 8px;font-size:11px;" data-act="db-major-event" data-key="${esc(this.dbSelectedKey)}" data-delta="-6" data-label="严重伤病困扰(-6)">🩹 重伤困扰 -6</button>
                    <button class="em-btn" style="padding:2px 8px;font-size:11px;" data-act="db-major-event" data-key="${esc(this.dbSelectedKey)}" data-delta="-4" data-label="高龄/长期低迷(-4)">📉 状态下滑 -4</button>
                    <button class="em-btn" style="padding:2px 8px;font-size:11px;" data-act="db-major-event" data-key="${esc(this.dbSelectedKey)}" data-delta="0" data-label="恢复原卡基准">↩ 恢复基准</button>
                  </div>
                </div>`
              : ''
          }
          ${gbCardHtml}
          <div style="font-size:12px;color:#dce5f2;white-space:pre-wrap;line-height:1.55;max-height:240px;overflow-y:auto;padding:8px;background:rgba(0,0,0,0.35);border-radius:4px;">${esc(filteredBio)}</div>
        `;
      }
    } else {
      const items = Object.entries(clubsObj).filter(([k, c]) => !q || k.toLowerCase().includes(q) || String(c.fullName || '').toLowerCase().includes(q));
      if (!this.dbSelectedKey || !clubsObj[this.dbSelectedKey]) this.dbSelectedKey = items[0]?.[0] || null;
      listHtml = items
        .map(([k, c]) => `<div data-act="db-select" data-key="${esc(k)}" style="padding:7px 10px;cursor:pointer;border-bottom:1px solid rgba(255,255,255,0.06);background:${k === this.dbSelectedKey ? 'rgba(200,170,110,0.22)' : 'transparent'};">
          <strong style="color:${k === this.dbSelectedKey ? '#ffd875' : '#e6d5b2'};">${esc(c.tag)}</strong>
          <span style="color:#8d9aab;font-size:11px;margin-left:6px;">${esc(c.region || '')}</span>
        </div>`)
        .join('');
      const selC = this.dbSelectedKey ? clubsObj[this.dbSelectedKey] : null;
      if (selC) {
        const filteredClub = filterProfileByDivergence(selC.summary, { startYear, currentYear: curYear });
        detailHtml = `
          <div style="font-size:17px;font-weight:900;color:#ffd875;margin-bottom:8px;">${esc(selC.tag)} · ${esc(selC.fullName)}</div>
          <div style="font-size:12px;color:#dce5f2;white-space:pre-wrap;line-height:1.55;max-height:340px;overflow-y:auto;padding:8px;background:rgba(0,0,0,0.35);border-radius:4px;">${esc(filteredClub)}</div>
        `;
      }
    }

    const injPeople = [
      ...(this.lastInjectionInfo?.matchedPeople || []),
      ...(this.lastInjectionInfo?.matchedManagement || []).map((m) => `🏢${m}`),
    ].join('、') || '暂无';
    const injClubs = (this.lastInjectionInfo?.matchedClubs || []).join('、') || '暂无';

    return `
      <div style="position:absolute;inset:0;z-index:88;background:rgba(3,8,18,0.96);display:flex;flex-direction:column;padding:14px;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(200,170,110,0.4);padding-bottom:8px;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
          <div style="display:flex;align-items:center;gap:8px;">
            <strong style="color:#ffd875;font-size:16px;">📚 全联盟活资料库（${Object.keys(peopleObj).length} 人物 · ${Object.keys(clubsObj).length} 俱乐部）</strong>
            <button class="em-btn ${this.dbTab === 'PEOPLE' ? 'em-btn-gold' : ''}" data-act="db-tab" data-tab="PEOPLE">人物档案</button>
            <button class="em-btn ${this.dbTab === 'CLUBS' ? 'em-btn-gold' : ''}" data-act="db-tab" data-tab="CLUBS">俱乐部档案</button>
            <button class="em-btn em-btn-blue" data-act="db-open-create">➕ 新增人物</button>
            <span style="font-size:11px;color:#8ceaff;">🦋 历史分歧点：${startYear} 年（自动屏蔽 ≥${startYear} 原历史赛果）</span>
          </div>
          <button class="em-btn" data-act="toggle-db-panel">✕ 关闭资料库</button>
        </div>

        <div style="display:flex;gap:8px;margin-bottom:8px;align-items:center;flex-wrap:wrap;">
          <input type="text" id="em-db-search" class="em-textarea" style="width:260px;padding:5px 10px;" value="${esc(this.dbSearch)}" placeholder="搜 ID / 真名 / 外号 / 黑称 / 队名..." />
          ${
            this.dbTab === 'PEOPLE'
              ? (() => {
                  const gbCount = Object.keys(this.overlay?.genderBentPeople || {}).length;
                  const customCount = Object.keys(this.overlay?.customPeople || {}).length;
                  return ['ALL', 'CUSTOM', '选手', '教练', '管理层', '解说', '主播', '艺人', '亲属', '女', 'GB'].map((t) => `<button class="em-btn ${this.dbTypeFilter === t ? 'em-btn-blue' : ''}" data-act="db-type" data-type="${t}">${t === 'ALL' ? '全部' : t === 'CUSTOM' ? `✨自定义(${customCount})` : t === '管理层' ? '🏢管理层' : t === '女' ? '女主持/嘉宾' : t === 'GB' ? `⚧ 已性转(${gbCount})` : t}</button>`).join('');
                })()
              : ''
          }
          <span style="margin-left:auto;font-size:11px;color:#9ba7b8;">👁️ 本轮已静默注入 AI：人物[${esc(injPeople)}] · 俱乐部[${esc(injClubs)}]</span>
        </div>

        <div class="em-db-split" style="display:grid;grid-template-columns:250px 1fr;gap:12px;flex:1;min-height:0;">
          <div id="em-db-list-pane" data-scroll-id="db-list" style="border:1px solid rgba(200,170,110,0.3);border-radius:4px;overflow-y:auto;background:rgba(6,14,28,0.85);">${listHtml}</div>
          <div id="em-db-detail-pane" data-scroll-id="db-detail" style="border:1px solid rgba(200,170,110,0.3);border-radius:4px;padding:12px;overflow-y:auto;background:rgba(6,14,28,0.85);">${this.dbCreateOpen ? this.renderCreatePersonForm() : detailHtml}</div>
        </div>
      </div>
    `;
  }

  renderAvatarLightbox() {
    if (!this.zoomedAvatar?.url) return '';
    const { url, name } = this.zoomedAvatar;
    return `
      <div class="em-avatar-lightbox" data-act="close-avatar-zoom">
        <div class="em-avatar-lightbox-card" onclick="event.stopPropagation()">
          <img class="em-avatar-lightbox-img" src="${esc(url)}" alt="${esc(name || '人物头像')}" referrerpolicy="no-referrer" />
          <div class="em-avatar-lightbox-bar">
            <span class="em-avatar-lightbox-name">${esc(name || '人物头像')}</span>
            <div style="display:flex;gap:6px;">
              ${name ? `<button class="em-btn" style="padding:4px 9px;font-size:11.5px;" data-act="upload-person-avatar" data-person="${esc(name)}">📷 换头像</button>` : ''}
              <button class="em-btn em-btn-gold" style="padding:4px 12px;font-size:11.5px;" data-act="close-avatar-zoom">关闭</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  captureCustomPersonDraft() {
    const val = (id) => {
      const el = this.shellEl?.querySelector(`#${id}`);
      return el ? el.value : '';
    };
    this.dbCreateDraft = {
      id: val('em-cp-id').trim(),
      name: val('em-cp-name').trim(),
      gender: val('em-cp-gender') || '女',
      category: val('em-cp-cat') || '艺人',
      customCategory: val('em-cp-custom-cat').trim(),
      role: val('em-cp-role').trim(),
      ovr: Number(val('em-cp-ovr')) || 82,
      measurements: val('em-cp-meas').trim(),
      aliases: val('em-cp-aliases').trim(),
      linkedTo: val('em-cp-link').trim(),
      relationType: val('em-cp-rel') || '亲属',
      triggerKeywords: val('em-cp-kw').trim(),
      summary: val('em-cp-summary'),
    };
  }

  renderCreatePersonForm() {
    const d = this.dbCreateDraft || { id: '', name: '', gender: '女', category: '艺人', customCategory: '', role: '', ovr: 82, measurements: '', aliases: '', linkedTo: '', relationType: '亲属', triggerKeywords: '', summary: '' };
    const cats = ['选手', '教练', '管理层', '解说', '主播', '艺人', '亲属', '自定义职业'];
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong style="color:#7ce6ff;font-size:15px;">➕ 新增资料库人物（4 套自适应模板 · 可极简/全手写/主 API 补全）</strong>
        <button class="em-btn" data-act="db-cancel-create">↩ 返回查看档案</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;font-size:12px;">
        <div><label style="color:#9ba7b8;">ID / 称呼（必填）</label><input id="em-cp-id" class="em-textarea" style="padding:5px 8px;" value="${esc(d.id)}" placeholder="如：林允儿 / 某财阀千金 / 新人ID" /></div>
        <div><label style="color:#9ba7b8;">真实姓名（选填）</label><input id="em-cp-name" class="em-textarea" style="padding:5px 8px;" value="${esc(d.name)}" placeholder="可留空默认同 ID" /></div>
        <div><label style="color:#9ba7b8;">性别</label><select id="em-cp-gender" class="em-textarea" style="padding:5px 8px;"><option value="女" ${d.gender === '女' ? 'selected' : ''}>女</option><option value="男" ${d.gender === '男' ? 'selected' : ''}>男</option></select></div>
        <div><label style="color:#9ba7b8;">职业 / 身份分类（自动切换模板）</label><select id="em-cp-cat" class="em-textarea" style="padding:5px 8px;">${cats.map((c) => `<option value="${c}" ${d.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
        <div><label style="color:#9ba7b8;">若选「自定义职业」请手填</label><input id="em-cp-custom-cat" class="em-textarea" style="padding:5px 8px;" value="${esc(d.customCategory)}" placeholder="如：华语女歌手 / 演员 / 队医 / 总裁" /></div>
        <div><label style="color:#9ba7b8;">细分位置 / 头衔（选填）</label><input id="em-cp-role" class="em-textarea" style="padding:5px 8px;" value="${esc(d.role)}" placeholder="选手填 TOP/JUG/MID/ADC/SUP；非选手填头衔" /></div>
        <div><label style="color:#9ba7b8;">别名 / 外号（选填，斜杠分隔）</label><input id="em-cp-aliases" class="em-textarea" style="padding:5px 8px;" value="${esc(d.aliases)}" placeholder="如：女神 / 小公主" /></div>
        <div><label style="color:#9ba7b8;">身高与三围（选填）</label><input id="em-cp-meas" class="em-textarea" style="padding:5px 8px;" value="${esc(d.measurements)}" placeholder="如：168cm ｜ 88-58-90 cm（D杯）" /></div>
        <div><label style="color:#9ba7b8;">关联人物（选填 · 自动触发联动）</label><input id="em-cp-link" class="em-textarea" style="padding:5px 8px;" value="${esc(d.linkedTo)}" placeholder="如：Faker / 主角 / BLG" /></div>
        <div><label style="color:#9ba7b8;">关系类型 / 触发关键词（选填）</label>
          <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:4px;">
            <select id="em-cp-rel" class="em-textarea" style="padding:5px;">${['亲属', '伴侣', '挚友', '宿敌', '商务金主', '其他'].map((r) => `<option value="${r}" ${d.relationType === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
            <input id="em-cp-kw" class="em-textarea" style="padding:5px 6px;" value="${esc(d.triggerKeywords)}" placeholder="关键词：演唱会/酒会" />
          </div>
        </div>
        <div style="display:none;"><input id="em-cp-ovr" value="${esc(d.ovr)}" /></div>
      </div>
      <div style="margin-top:8px;font-size:12px;">
        <label style="color:#9ba7b8;">人物完整档案（可只写一句话草稿后点下方【主 API 一键补全】，也可完全自己手写）：</label>
        <textarea id="em-cp-summary" class="em-textarea" style="height:135px;margin-top:4px;padding:7px 9px;font-size:12px;line-height:1.5;" placeholder="例如：清冷毒舌的华语新生代影后，暗恋主角多年，常戴口罩低调来上海虹桥主场看比赛...">${esc(d.summary)}</textarea>
      </div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center;">
        <button class="em-btn em-btn-blue" data-act="db-ai-fill-custom" ${this.dbCreateBusy ? 'disabled' : ''}>${this.dbCreateBusy ? '⏳ 主 API 生成中...' : '✨ 调用酒馆主 API 懒人补全'}</button>
        <button class="em-btn em-btn-gold" data-act="db-save-custom">💾 保存到当前存档资料库</button>
        <span style="font-size:11px;color:#9ba7b8;">※ 补全后会填回上方输入框，你可继续修改再保存；保存后随时可在详情页删除。</span>
      </div>
    `;
  }

  renderSetup() {
    const seasonObj = this.seasons[this.config.seasonId] || {};
    const teams = seasonObj.teams || [];
    const mech = resolveSeasonMechanics(this.config.seasonId, this.config.date);
    const bluePlayers = this.getTeamPlayers(this.config.blueTeamTag, 'BLUE');
    const redPlayers = this.getTeamPlayers(this.config.redTeamTag, 'RED');

    const seasonOpts = Object.keys(this.seasons)
      .map((s) => `<option value="${s}" ${s === this.config.seasonId ? 'selected' : ''}>${s} (${this.seasons[s].year} · ${esc(this.seasons[s].identity || this.seasons[s].name)})</option>`)
      .join('');
    const eraExtraTeams = Object.values(this.eraWorld?.clubs || {})
      .filter((c) => c?.tag && !teams.some((t) => String(t.tag).toUpperCase() === String(c.tag).toUpperCase()))
      .map((c) => ({ tag: c.tag, tier: c.tier || '动态俱乐部' }));
    const allTeams = [...eraExtraTeams, ...teams];
    const teamOpts = (sel) =>
      allTeams.map((t) => `<option value="${esc(t.tag)}" ${t.tag === sel ? 'selected' : ''}>${esc(t.tag)}（${esc(t.tier)}）</option>`).join('');

    const renderRosterRow = (p, side) => {
      const tagColor = side === 'BLUE' ? '#6fe3ff' : '#ff8c9b';
      const badge =
        p.source === 'butterfly'
          ? `<span style="font-size:10px;color:#ffd875;margin-left:5px;" title="已从活卡【世界.选手状态】自动同步蝴蝶效应转会">🦋转会</span>`
          : p.source === 'live'
            ? `<span style="font-size:10px;color:#7ce6ff;margin-left:5px;" title="已从活卡【所属战队.首发】实时同步">●活卡</span>`
            : '';
      return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,0.06);background:${p.isProtagonist ? 'rgba(200,170,110,0.16)' : 'transparent'};">
        <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;">
          <strong style="color:${tagColor};flex-shrink:0;">[${ROLE_CN[p.role]}]</strong>
          ${
            p.isProtagonist
              ? `<span>${esc(p.fullName)} ★主角</span>`
              : `<span style="color:#8d9aab;font-size:11.5px;">${esc(p.teamTag)}</span><input type="text" data-roster-side="${side}" data-roster-team="${esc(p.teamTag)}" data-roster-role="${p.role}" value="${esc(p.ign)}" title="若剧情发生未录入变量的临时转会/替补，可直接点此改名" style="background:rgba(255,255,255,0.05);border:1px solid rgba(200,170,110,0.28);color:#f3e6c8;border-radius:3px;padding:2px 6px;font-size:12.5px;width:118px;font-weight:700;" />${badge}`
          }
        </div>
        <span style="color:#dfc184;font-weight:800;flex-shrink:0;">OVR ${p.ovr}</span>
      </div>`;
    };

    return `
      <div class="em-setup-rosters" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">
        <div class="em-center-stage">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <span style="font-size:14px;font-weight:900;color:#7ce6ff;">蓝方 ${esc(this.config.blueTeamTag)} 首发名单</span>
            <span style="font-size:10.5px;color:#8d9aab;">自动读活卡转会 · 支持直接改名</span>
          </div>
          ${bluePlayers.map((p) => renderRosterRow(p, 'BLUE')).join('')}
        </div>
        <div class="em-center-stage">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <span style="font-size:14px;font-weight:900;color:#ff8c9b;">红方 ${esc(this.config.redTeamTag)} 首发名单</span>
            <span style="font-size:10.5px;color:#8d9aab;">自动读活卡转会 · 支持直接改名</span>
          </div>
          ${redPlayers.map((p) => renderRosterRow(p, 'RED')).join('')}
        </div>
      </div>

      <div class="em-center-stage">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div style="font-size:12.5px;color:#dfc184;display:flex;flex-wrap:wrap;align-items:center;gap:5px;">
            <strong>当前赛季机制（自动读变量锁定）：</strong>
            ${mech.summaryTags.map((t) => `<span style="display:inline-block;white-space:nowrap;padding:2px 7px;border:1px solid #0ac8f9;color:#8ceaff;font-size:11px;border-radius:3px;">${esc(t)}</span>`).join('')}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="em-btn ${this.isScrim ? 'em-btn-blue' : ''}" data-act="toggle-scrim-override">${this.isScrim ? '🧪 当前：内部训练赛（切回正式赛）' : '🧪 切换为内部训练赛（不记积分榜）'}</button>
            <button class="em-btn" data-act="sync-card">↻ 同步角色卡变量</button>
            <button class="em-btn" data-act="toggle-manual">${this.showManualOverride ? '▲ 收起手动调整' : '⚙️ 手动切换赛季/对阵（预览用）'}</button>
          </div>
        </div>
        ${
          this.isScrim
            ? `<div style="margin-top:8px;padding:7px 10px;border-radius:6px;border:1px solid rgba(56,189,248,0.45);background:rgba(14,165,233,0.12);color:#7dd3fc;font-size:12px;">
                 🧪 <strong>内部训练赛模式（Scrims · 保密）</strong>：可自由切换任意对手战队与赛制，打完<strong>绝不改动正式积分榜与赛程</strong>，生成的战报严禁输出虎扑/抗吧评分与官方解说。
               </div>`
            : ''
        }
        ${
          this.showManualOverride
            ? `<div class="em-setup-cfg-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px;">
                <div><label style="font-size:11px;color:#9ba7b8;">赛季 (S1–S16)</label><select data-cfg="seasonId" class="em-textarea" style="padding:5px;">${seasonOpts}</select></div>
                <div><label style="font-size:11px;color:#9ba7b8;">日期</label><input type="text" data-cfg="date" class="em-textarea" style="padding:5px;" value="${esc(this.config.date)}" /></div>
                <div><label style="font-size:11px;color:#9ba7b8;">赛制 / 阵营</label>
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;">
                    <select data-cfg="bo" class="em-textarea" style="padding:5px;"><option value="BO1" ${this.config.bo === 'BO1' ? 'selected' : ''}>BO1</option><option value="BO2" ${this.config.bo === 'BO2' ? 'selected' : ''}>BO2</option><option value="BO3" ${this.config.bo === 'BO3' ? 'selected' : ''}>BO3</option><option value="BO5" ${this.config.bo === 'BO5' ? 'selected' : ''}>BO5</option></select>
                    <select data-cfg="userSide" class="em-textarea" style="padding:5px;"><option value="BLUE" ${this.config.userSide === 'BLUE' ? 'selected' : ''}>蓝方</option><option value="RED" ${this.config.userSide === 'RED' ? 'selected' : ''}>红方</option></select>
                  </div>
                </div>
                <div><label style="font-size:11px;color:#9ba7b8;">蓝方战队</label><select data-cfg="blueTeamTag" class="em-textarea" style="padding:5px;">${teamOpts(this.config.blueTeamTag)}</select></div>
                <div><label style="font-size:11px;color:#9ba7b8;">红方战队</label><select data-cfg="redTeamTag" class="em-textarea" style="padding:5px;">${teamOpts(this.config.redTeamTag)}</select></div>
                <div><label style="font-size:11px;color:#9ba7b8;">主角 ID / 位置</label>
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;">
                    <input type="text" data-cfg="userIgn" class="em-textarea" style="padding:5px;" value="${esc(this.config.userIgn)}" />
                    <select data-cfg="userRole" class="em-textarea" style="padding:5px;">${ROLES.map((r) => `<option value="${r}" ${r === this.config.userRole ? 'selected' : ''}>${ROLE_CN[r]}</option>`).join('')}</select>
                  </div>
                </div>
              </div>`
            : ''
        }
      </div>
    `;
  }

  renderBpThreeCol() {
    const bp = this.bp;
    const step = getCurrentBpStep(bp);
    const mech = resolveSeasonMechanics(this.config.seasonId, this.config.date);
    const spellIcon = (id) => SUMMONER_SPELLS.find((s) => s.id === id)?.icon || SUMMONER_SPELLS[0].icon;

    const renderRosterCol = (side) => {
      const isRed = side === 'RED';
      const picks = bp.picks[side];
      const coach = this.bpCoaches?.[side];
      const coachHtml = coach
        ? `<div style="padding:4px 8px;margin-bottom:4px;border-radius:4px;border:1px solid ${isRed ? 'rgba(232,64,87,0.45)' : 'rgba(10,200,249,0.45)'};background:rgba(5,12,24,0.82);font-size:11px;display:flex;justify-content:space-between;align-items:center;gap:6px;">
             <span style="display:inline-flex;align-items:center;gap:6px;color:${isRed ? '#ff99a8' : '#7ce6ff'};font-weight:800;min-width:0;">${renderPersonAvatarHtml({ name: coach.id || coach.name, aliases: [coach.name], avatarIndex: this.avatarIndex, size: 24, accentColor: isRed ? '#e84057' : '#0ac8f9' })}<span>${esc(coach.name)}</span></span>
             <span style="color:#dfc184;font-size:10.5px;flex-shrink:0;">BP ${coach.coachStats?.draft ?? 82} · 运营 ${coach.coachStats?.macro ?? 82}</span>
           </div>`
        : '';
      return `
        <div class="em-roster-col">
          ${coachHtml}
          ${picks
            .map((slot, idx) => {
              const c = slot.champId ? this.championsById[slot.champId] : null;
              const lo = this.loadouts[side]?.[slot.role];
              const ks = this.getKeystoneMeta(lo, mech.seasonNum);
              const isTurn = step && step.type === 'PICK' && step.side === side && !slot.champId && picks.findIndex((x) => !x.champId) === idx;
              const isSelected = side === bp.userSide && this.activeLoadoutRole === slot.role && bp.finished;
              const isSwapSrc = this.swapSelection && this.swapSelection.side === side && this.swapSelection.role === slot.role;
              const bgStyle = c ? `background-image:url('${SPLASH_CDN}${encodeURIComponent(c.id)}_0.jpg')` : '';
              const playerAv = renderPersonAvatarHtml({
                name: slot.player.ign,
                aliases: [slot.player.fullName],
                avatarIndex: this.avatarIndex,
                size: 38,
                accentColor: isRed ? '#e84057' : '#0ac8f9',
                extraClass: 'em-bp-player-av',
                title: slot.player.fullName,
              });
              return `
                <div class="em-player-card ${isRed ? 'red' : ''} ${isTurn ? 'active-turn' : ''} ${isSelected ? 'selected' : ''} ${isSwapSrc ? 'swap-src' : ''}" style="${bgStyle}" data-act="select-prep-role" data-side="${side}" data-role="${slot.role}">
                  <div class="em-hero-circle">${c ? `<img src="${esc(c.icon)}" />` : playerAv}</div>
                  <div class="em-card-info">
                    <div class="em-card-champ" style="display:flex;align-items:center;gap:6px;">
                      ${c ? renderPersonAvatarHtml({ name: slot.player.ign, avatarIndex: this.avatarIndex, size: 20, accentColor: isRed ? '#e84057' : '#0ac8f9' }) : ''}
                      <span>${c ? esc(c.name) : '等待选用'}</span>
                    </div>
                    <div class="em-card-ign">[${ROLE_CN[slot.role]}] ${esc(slot.player.fullName)} (${slot.player.ovr})${slot.player.isProtagonist ? ' ★' : ''}</div>
                    ${
                      lo
                        ? `<div class="em-card-loadout">
                            <img src="${esc(spellIcon(lo.spellD))}" /><img src="${esc(spellIcon(lo.spellF))}" />
                            <img class="rune-ico" src="${esc(ks.icon)}" />
                            <span style="font-size:10.5px;color:#e6d5b2;">${esc(ks.name)}</span>
                          </div>`
                        : ''
                    }
                  </div>
                  ${side === bp.userSide && c ? `<button class="em-swap-mini" data-act="swap-btn" data-side="${side}" data-role="${slot.role}">⇄ 换位</button>` : ''}
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    };

    const centerHtml = bp.finished ? this.renderRunePrepCenter(mech) : this.renderChampPoolCenter();
    return `
      <div class="em-three-col">
        ${renderRosterCol('BLUE')}
        <div class="em-center-stage">${centerHtml}</div>
        ${renderRosterCol('RED')}
      </div>
    `;
  }

  renderChampPoolCenter() {
    const bp = this.bp;
    const used = getUnavailableChampIds(bp);
    const fearlessSet = new Set(bp.fearless ? bp.fearlessLocked : []);
    const opInfo = this.getActiveOpInfo();
    const opSet = new Set(opInfo.opChampIds);
    const t1Set = new Set(opInfo.t1ChampIds || []);
    const t3Set = new Set(opInfo.t3ChampIds || []);
    const myCombos = detectTeamCombos(bp.picks[bp.userSide]);
    const q = this.searchQuery.trim().toLowerCase();
    const maxSeason = bp.seasonNum || 16;
    const eraPool = this.champions.filter((c) => (Number(c.releaseSeason) || 1) <= maxSeason);
    const filtered = eraPool.filter((c) => {
      if (this.roleFilter !== 'ALL' && !c.roles.includes(this.roleFilter)) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q) || (c.aliases || []).some((a) => a.toLowerCase().includes(q));
    });

    return `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
          ${['ALL', ...ROLES].map((r) => `<button class="em-btn ${this.roleFilter === r ? 'em-btn-blue' : ''}" data-act="bp-role" data-role="${r}">${r === 'ALL' ? '全部' : ROLE_CN[r]}</button>`).join('')}
          <span style="font-size:11px;color:#8d9aab;margin-left:4px;">S${maxSeason} · ${esc(opInfo.splitLabel)} · 可选池 ${eraPool.length}/${this.champions.length}</span>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="em-btn" data-act="bp-undo" ${bp.history.length ? '' : 'disabled'}>↩ 撤销</button>
          <button class="em-btn" data-act="bp-ai-step">🤖 AI 帮选</button>
          <button class="em-btn em-btn-gold" data-act="bp-auto-finish">⚡ 一键完成 BP 进入符文整备</button>
        </div>
      </div>
      <input type="text" id="em-champ-search" class="em-textarea" style="padding:6px 10px;margin-bottom:8px;" value="${esc(this.searchQuery)}" placeholder="搜索英雄名或绰号（如：青钢影、沙皇、小炮、瞎子）" />
      ${myCombos.length ? `<div style="margin-bottom:7px;font-size:11.5px;color:#ffd875;padding:4px 8px;background:rgba(200,170,110,0.16);border:1px solid #dfc184;">✨ 已激活经典赛场羁绊：${myCombos.map((cb) => `<strong>${esc(cb.name)}</strong>（${esc(cb.desc)} +${cb.bonus}）`).join(' ｜ ')}</div>` : ''}
      <div class="em-champ-grid" data-scroll-id="bp-champ-grid">
        ${filtered
          .map((c) => {
            const isUsed = used.has(c.id);
            const isFearless = fearlessSet.has(c.id);
            const isOp = opSet.has(c.id);
            const isT1 = !isOp && t1Set.has(c.id);
            const isT3 = !isOp && !isT1 && t3Set.has(c.id);
            const tierLabel = isOp ? 'T0 版本OP' : isT1 ? 'T1 版本强势' : isT3 ? 'T3 冷门' : 'T2 常规';
            const protagProf = resolveProtagonistProficiency(
              c,
              this.ctx.signatureProfMap,
              this.championAliasIndex,
              { fallbackWithPool: NaN, fallbackEmptyPool: NaN }
            );
            const hasProtagProf = Number.isFinite(protagProf);
            const profBadge = !isFearless && hasProtagProf
              ? `<span class="em-fearless-tag" style="right:auto;left:2px;background:${protagProf >= 95 ? '#d9a441' : '#1b7a4c'};color:${protagProf >= 95 ? '#060d18' : '#eafff3'};font-weight:900;">${protagProf >= 95 ? '绝' : '熟'}${protagProf}</span>`
              : '';
            const tierBadge = isFearless
              ? `<span class="em-fearless-tag">全局锁</span>`
              : isOp
                ? `<span class="em-fearless-tag" style="background:#c8aa6e;color:#060d18;font-weight:900;">T0</span>`
                : isT1
                  ? `<span class="em-fearless-tag" style="background:#2563eb;color:#e0f2fe;font-weight:800;">T1</span>`
                  : '';
            return `
              <div class="em-champ-tile ${isUsed ? 'disabled' : ''}" data-act="bp-pick" data-champ="${esc(c.id)}" title="${esc(c.name)}（${tierLabel}）${hasProtagProf ? ` · 主角熟练度 ${protagProf}` : ''}">
                ${profBadge}${tierBadge}
                <img src="${esc(c.icon)}" loading="lazy" />
                <div class="em-champ-name">${esc(c.name)}</div>
              </div>`;
          })
          .join('')}
      </div>
    `;
  }

  /**
   * 1:1 复刻参考图中央「赛前整备 · 完整符文重铸树 / 老赛季符文页镶嵌」
   */
  renderRunePrepCenter(mech) {
    const userSide = this.bp.userSide;
    const activeRole = this.activeLoadoutRole || this.config.userRole;
    const picks = this.bp.picks[userSide];
    const activeSlot = picks.find((s) => s.role === activeRole) || picks[0];
    const lo = this.loadouts[userSide][activeRole];
    const spellIcon = (id) => SUMMONER_SPELLS.find((s) => s.id === id)?.icon || SUMMONER_SPELLS[0].icon;

    const autoConfirmBar = this.bpAutoPendingConfirm
      ? `
        <div class="em-auto-bp-bar">
          <div style="font-size:12px;color:#fff3d4;font-weight:800;">⚡ AI 一键 BP 阵容已生成 — 满意这套阵容吗？</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="em-btn em-btn-gold" data-act="bp-auto-confirm">✅ 确认这套阵容</button>
            <button class="em-btn em-btn-blue" data-act="bp-auto-reroll">🎲 换一套</button>
            <button class="em-btn" data-act="bp-auto-revert">↩️ 回退到一键前</button>
          </div>
        </div>
      `
      : '';

    const topPlayerBar = `
      ${autoConfirmBar}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <div>
          <span style="font-size:15px;font-weight:900;color:#dfc184;">✦ 赛前整备</span>
          <span style="font-size:11.5px;color:#8d9aab;margin-left:8px;">${mech.seasonNum >= 8 ? `${mech.seasonId} 符文重铸 · 五系主副符文 + 独立三行属性碎片` : `${mech.seasonId} 经典天赋基石 + 老版符文页镶嵌`}</span>
        </div>
        <div style="display:flex;gap:6px;">
          ${this.bpSnapshotBeforeAuto && !this.bpAutoPendingConfirm ? `<button class="em-btn" data-act="bp-auto-revert">↩️ 回退 BP</button>` : ''}
          <button class="em-btn" data-act="reset-loadout">恢复推荐</button>
        </div>
      </div>
      <div class="em-prep-players">
        ${picks
          .map((s) => {
            const c = this.championsById[s.champId];
            const sLo = this.loadouts[userSide][s.role];
            const ks = this.getKeystoneMeta(sLo, mech.seasonNum);
            return `
              <div class="em-prep-ptab ${s.role === activeRole ? 'active' : ''}" data-act="select-prep-role" data-side="${userSide}" data-role="${s.role}">
                <img src="${esc(c?.icon || '')}" />
                <div style="min-width:0;">
                  <div style="font-size:11px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${ROLE_CN[s.role]}·${esc(s.player.ign)}</div>
                  <div style="font-size:10px;color:#c8aa6e;">${esc(ks.name)}</div>
                </div>
              </div>`;
          })
          .join('')}
      </div>
      <div class="em-spell-bar" style="display:flex;align-items:center;gap:6px;margin-bottom:10px;flex-wrap:wrap;padding:7px 10px;background:#060e1b;border:1px solid rgba(200,170,110,0.28);border-radius:6px;">
        <span style="font-size:12px;font-weight:800;color:#fff;">[${ROLE_CN[activeRole]}] ${esc(activeSlot.player.fullName)}</span>
        <div style="display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;">
          ${(() => {
            const spD = SUMMONER_SPELLS.find((x) => x.id === lo.spellD) || SUMMONER_SPELLS[0];
            const spF = SUMMONER_SPELLS.find((x) => x.id === lo.spellF) || SUMMONER_SPELLS[1];
            const activeSlotKey = this.activeSpellSlot === 'D' ? 'D' : 'F';
            return `
              <button class="em-btn ${activeSlotKey === 'D' ? 'em-btn-gold' : ''}" style="padding:3px 8px;display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:800;" data-act="select-spell-slot" data-slot="D" title="点击选中 D 键槽位，再点右侧任意技能即可自由替换（支持不带闪现）">
                <span style="color:#ffd875;">D</span><img src="${esc(spD.icon)}" style="width:17px;height:17px;border-radius:2px;" />${esc(spD.name)}
              </button>
              <button class="em-btn ${activeSlotKey === 'F' ? 'em-btn-gold' : ''}" style="padding:3px 8px;display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:800;" data-act="select-spell-slot" data-slot="F" title="点击选中 F 键槽位，再点右侧任意技能即可自由替换">
                <span style="color:#7ce6ff;">F</span><img src="${esc(spF.icon)}" style="width:17px;height:17px;border-radius:2px;" />${esc(spF.name)}
              </button>
              <button class="em-btn" style="padding:3px 7px;font-size:11px;" data-act="swap-spell-df" title="一键互换 D/F 键位（满足 D 闪 / F 闪习惯）">⇄ 互换</button>
            `;
          })()}
        </div>
        ${activeRole === 'JUG' && lo.spellD !== 'Smite' && lo.spellF !== 'Smite' ? `<span style="font-size:11px;color:#fbbf24;font-weight:800;">⚠️ 打野位当前未带惩戒</span>` : ''}
        <div class="em-spell-picker-strip" style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;width:100%;margin-top:4px;padding-top:5px;border-top:1px dashed rgba(200,170,110,0.2);">
          <span style="font-size:11px;color:#9ba7b8;flex-shrink:0;">点选填入 <strong>${this.activeSpellSlot === 'D' ? 'D' : 'F'} 键</strong>：</span>
          ${SUMMONER_SPELLS.map((sp) => {
            const isD = lo.spellD === sp.id;
            const isF = lo.spellF === sp.id;
            return `<button class="em-btn ${isD || isF ? 'em-btn-gold' : ''}" style="padding:3px 7px;display:inline-flex;align-items:center;gap:4px;flex-shrink:0;font-size:11px;" data-act="set-spell" data-spell="${esc(sp.id)}"><img src="${esc(sp.icon)}" style="width:16px;height:16px;" />${esc(sp.name)}${isD ? '<small style="color:#ffd875;">(D)</small>' : isF ? '<small style="color:#7ce6ff;">(F)</small>' : ''}</button>`;
          }).join('')}
        </div>
      </div>
    `;

    // S1–S7 老赛季：经典天赋 + 符文页镶嵌
    if (mech.seasonNum < 8 || lo.mode === 'CLASSIC') {
      const ks = this.getKeystoneMeta(lo, mech.seasonNum);
      const cl = lo.classic || {};
      return `
        ${topPlayerBar}
        <div class="em-legacy-rune-grid" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div class="em-rune-col">
            <div style="font-size:12.5px;font-weight:800;color:#dfc184;margin-bottom:8px;">老赛季三系基石天赋（S1–S7）</div>
            <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;">
              ${CLASSIC_KEYSTONES.map((k) => `
                <div class="em-prep-ptab ${lo.keystoneId === k.id ? 'active' : ''}" data-act="set-classic-ks" data-ks="${esc(k.id)}">
                  <img src="${esc(k.icon)}" />
                  <div><div style="font-size:11.5px;font-weight:800;">${esc(k.name)}</div><div style="font-size:10px;color:#9ba7b8;">${esc(k.tree)}</div></div>
                </div>`).join('')}
            </div>
          </div>
          <div class="em-rune-col">
            <div style="font-size:12.5px;font-weight:800;color:#dfc184;margin-bottom:8px;">老版符文页镶嵌（印记×9 / 符印×9 / 雕纹×9 / 精华×3）</div>
            ${[
              ['mark', '🔴 红色印记 ×9', CLASSIC_RUNE_SLOTS.marks],
              ['seal', '🟡 黄色符印 ×9', CLASSIC_RUNE_SLOTS.seals],
              ['glyph', '🔵 蓝色雕纹 ×9', CLASSIC_RUNE_SLOTS.glyphs],
              ['quint', '🟣 紫色大精华 ×3', CLASSIC_RUNE_SLOTS.quints],
            ]
              .map(
                ([field, label, opts]) => `
                <div style="margin-bottom:8px;">
                  <div style="font-size:11px;color:#9ba7b8;margin-bottom:3px;">${label}</div>
                  <select class="em-textarea" style="padding:5px;" data-classic-slot="${field}">
                    ${opts.map((o) => `<option value="${esc(o)}" ${cl[field] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}
                  </select>
                </div>`
              )
              .join('')}
          </div>
        </div>
      `;
    }

    // S8–S16 现代完整五系符文重铸树
    const pTree = RUNE_TREES[lo.primaryTree] || RUNE_TREES.Precision;
    const sTree = RUNE_TREES[lo.secondaryTree] || RUNE_TREES.Resolve;
    const ks = this.getKeystoneMeta(lo, mech.seasonNum);

    return `
      ${topPlayerBar}
      <div class="em-tree-tabs">
        ${Object.values(RUNE_TREES)
          .map(
            (t) => `<button class="em-tree-tab ${t.id === pTree.id ? 'active' : ''}" data-act="set-ptree" data-tree="${t.id}"><img src="${esc(t.icon)}" />${esc(t.name)}</button>`
          )
          .join('')}
      </div>
      <div class="em-rune-builder-grid">
        <div class="em-rune-col">
          <div style="font-size:12px;font-weight:800;color:${pTree.color};margin-bottom:4px;">主系 · ${esc(pTree.name)}（每行选一枚）</div>
          <div class="em-rune-row">
            ${pTree.keystones.map((k) => `<div class="em-rune-node keystone ${lo.keystoneId === k.id ? 'active' : ''}" data-act="set-ks" data-ks="${k.id}"><img src="${esc(k.icon)}" /><span>${esc(k.name)}</span></div>`).join('')}
          </div>
          ${pTree.rows
            .map(
              (row, rIdx) => `<div class="em-rune-row">${row.map((r) => `<div class="em-rune-node ${lo.primaryMinors?.[rIdx] === r.id ? 'active' : ''}" data-act="set-pminor" data-row="${rIdx}" data-rune="${r.id}"><img src="${esc(r.icon)}" /><span>${esc(r.name)}</span></div>`).join('')}</div>`
            )
            .join('')}
        </div>

        <div class="em-rune-col">
          <div style="font-size:12px;font-weight:800;color:${sTree.color};margin-bottom:6px;">副系 · ${esc(sTree.name)}（任选两枚）</div>
          <div style="display:flex;gap:6px;justify-content:space-around;margin-bottom:6px;">
            ${Object.values(RUNE_TREES)
              .filter((t) => t.id !== pTree.id)
              .map((t) => `<button class="em-btn ${t.id === sTree.id ? 'em-btn-gold' : ''}" style="padding:3px 7px;font-size:11px;" data-act="set-stree" data-tree="${t.id}">${esc(t.name)}</button>`)
              .join('')}
          </div>
          ${sTree.rows
            .map(
              (row, rIdx) => `<div class="em-rune-row">${row.map((r) => `<div class="em-rune-node ${(lo.secondaryMinors || []).includes(r.id) ? 'active' : ''}" data-act="set-sminor" data-row="${rIdx}" data-rune="${r.id}"><img src="${esc(r.icon)}" /><span>${esc(r.name)}</span></div>`).join('')}</div>`
            )
            .join('')}
          <div style="margin-top:10px;border-top:1px solid rgba(200,170,110,0.2);padding-top:8px;">
            <div style="font-size:11px;color:#c8aa6e;font-weight:800;">属性碎片（三行独立选择）</div>
            ${STAT_SHARDS.map(
              (sh, sIdx) => `
              <div class="em-shard-row">
                <span style="font-size:10.5px;color:#8d9aab;">${sh.row}</span>
                ${sh.options.map((o) => `<button class="em-shard-btn ${lo.shards?.[sIdx] === o.id ? 'active' : ''}" data-act="set-shard" data-row="${sIdx}" data-shard="${o.id}">${o.short}</button>`).join('')}
              </div>`
            ).join('')}
          </div>
        </div>

        <div class="em-keystone-sanctuary">
          <div style="font-size:11px;color:#c8aa6e;">${esc(pTree.name)} · 基石符文</div>
          <img src="${esc(ks.icon)}" />
          <div style="font-size:16px;font-weight:900;color:#fff5dc;">${esc(ks.name)}</div>
          <div style="font-size:11.5px;color:#b2bfd0;line-height:1.5;margin:8px 0 12px;">${esc(ks.desc || '')}</div>
          <div style="font-size:11px;color:#9ba7b8;text-align:left;border-top:1px solid rgba(200,170,110,0.25);padding-top:8px;line-height:1.55;">
            ${esc(formatLoadoutSummary(lo, mech.seasonNum))}
          </div>
        </div>
      </div>
    `;
  }

  renderBpReport() {
    return `
      <div class="em-center-stage">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
          <span style="font-size:14px;font-weight:900;color:#dfc184;">📋 第 1 轮导演战报：BP 与完整符文页（发给 AI 写赛前 BP 博弈与握手，AI 会自动停笔）</span>
          <div style="display:flex;gap:8px;">
            <button class="em-btn" data-act="back-to-bp">← 返回微调符文/分路</button>
            <button class="em-btn em-btn-gold" data-act="start-sim">⚔️ 进入召唤师峡谷 · 开始比赛 →</button>
          </div>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:8px;">
          <input type="text" id="em-bp-extra" class="em-textarea" style="padding:6px 10px;" value="${esc(this.bpExtraNote)}" placeholder="可选：补充赛前剧情要求（如：赛前放狠话、解说调侃某手科研选人）" />
          <button class="em-btn" data-act="rebuild-bp-report">刷新战报</button>
        </div>
        <textarea class="em-textarea" id="em-bp-directive-box" rows="18" style="font-family:Consolas,monospace;line-height:1.55;">${esc(this.bpDirective)}</textarea>
        <div style="margin-top:10px;display:flex;justify-content:flex-end;gap:10px;">
          <button class="em-btn" data-act="copy-bp-report">📋 一键复制 BP 战报</button>
          <button class="em-btn em-btn-blue" data-act="send-bp-report">🚀 一键发送 BP 战报给酒馆 AI</button>
        </div>
      </div>
    `;
  }

  renderSimStage() {
    const sim = this.sim;
    const b = sim.teams.BLUE;
    const r = sim.teams.RED;
    const myTeam = sim.teams[sim.userSide];
    const curNode = !sim.finished ? sim.nodes[sim.nodeIndex] : null;
    const goldDiff = b.gold - r.gold;
    const mapUrl = new URL(`../assets/${sim.mapAsset.file}`, import.meta.url).href;

    const renderMainCanvas = () => {
      if (this.simViewMode === 'SKIRMISH' && sim.lastSkirmish) {
        const sk = sim.lastSkirmish;
        const frame = sk.frames[Math.min(this.skirmishFrameIdx, sk.frames.length - 1)] || sk.frames[0];
        const isFinalFrame = this.skirmishFrameIdx >= sk.frames.length - 1;
        // 直接放大真实的召唤师峡谷地形（锁定到本次战斗坐标），保证 100% 在真实峡谷地面交锋，绝不跑出地图边缘
        const fx = Math.min(82, Math.max(18, Number(sk.focusX) || 50));
        const fy = Math.min(82, Math.max(18, Number(sk.focusY) || 50));

        // 找出当前拍释放技能的主角，弹出英雄原画 Cut-in 技能横幅（纯英雄原画，绝无真人脸穿帮！）
        let activeCaster = null;
        let activeSpell = null;
        for (const f of sk.fighters) {
          const st = frame.states[f.id];
          if (st?.cast) {
            activeCaster = f;
            activeSpell = st.cast;
            break;
          }
        }
        const cutinHtml =
          activeCaster && activeSpell
            ? `<div class="em-cutin-banner ${activeCaster.side === 'RED' ? 'red' : ''}" style="background-image:url('${SPLASH_CDN}${encodeURIComponent(activeCaster.champId)}_0.jpg');">
                 <img class="em-cutin-spell-ico" src="${esc(activeSpell.icon)}" />
                 <div>
                   <div style="font-size:11px;color:#ffd875;font-weight:800;">${esc(activeCaster.fullName)} · ${esc(activeCaster.champName)}</div>
                   <div style="font-size:18px;font-weight:900;color:#fff;text-shadow:0 2px 8px #000;">[${esc(activeSpell.key)}] ${esc(activeSpell.name)}</div>
                 </div>
               </div>`
            : '';

        const flashGhosts = sk.fighters
          .map((f) => {
            const st = frame.states[f.id];
            if (!st?.flashGhost) return '';
            return `<div style="position:absolute;left:${st.flashGhost.x}%;top:${st.flashGhost.y}%;width:44px;height:44px;border-radius:999px;transform:translate(-50%,-50%);border:2px dashed #ffd875;background:rgba(255,216,117,0.24);z-index:5;"></div>`;
          })
          .join('');

        const isMacro = Boolean(sk.isMacroExchange);
        const heroNodes = sk.fighters
          .map((f) => {
            const st = frame.states[f.id];
            return `
            <div class="em-bt-hero ${isMacro ? 'macro-compact' : ''} ${f.side === 'RED' ? 'red' : ''} ${f.isProtagonist ? 'protag' : ''} ${!st.alive ? 'dead' : ''} ${st.hit ? 'hit-shake' : ''} ${st.lunge ? 'lunging' : ''}" style="left:${st.x}%;top:${st.y}%;">
              <div class="em-bt-nametag">${esc(f.fullName)}</div>
              ${
                isMacro
                  ? ''
                  : `<div class="em-bt-hp">
                       <div class="em-bt-hp-delay" style="width:${st.hp}%;"></div>
                       <div class="em-bt-hp-fill" style="width:${st.hp}%;"></div>
                       <div class="em-bt-hp-ticks"></div>
                     </div>`
              }
              <div class="em-bt-avatar">
                <img src="${esc(f.champIcon)}" alt="${esc(f.champName)}" />
                ${!st.alive ? `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#ff4d5a;font-size:20px;font-weight:900;text-shadow:0 0 6px #000;">✕</div>` : ''}
              </div>
              ${st.cast ? `<div class="em-bt-skill-badge"><img src="${esc(st.cast.icon)}" /><span>[${esc(st.cast.key)}] ${esc(st.cast.name)}</span></div>` : ''}
              ${st.dmg > 0 ? `<div class="em-bt-dmg">-${st.dmg}!</div>` : ''}
            </div>`;
          })
          .join('');

        const unsentCount = Math.max(0, sim.events.length - (sim.sentEventUpTo || 0));
        return `
          ${
            isMacro
              ? `<div class="em-macro-square-stage">
                   <img class="em-bt-map-zoom macro-full" src="${esc(mapUrl)}" alt="召唤师峡谷全景运营沙盘" />
                   ${heroNodes}
                 </div>`
              : `<img class="em-bt-map-zoom" src="${esc(mapUrl)}" style="transform-origin:${fx}% ${fy}%;transform:scale(1.85);" alt="召唤师峡谷实战画面" />
                 <div class="em-bt-vignette"></div>
                 ${cutinHtml}
                 ${flashGhosts}
                 ${heroNodes}`
          }
          <div class="em-bt-hud-top">
            <div style="display:flex;flex-direction:column;gap:5px;">
              <span class="em-bt-pill">${isMacro ? '🗺️ 全景运营沙盘' : '⚔️ 实战特写'} · ${esc(sk.areaLabel)}（第 ${this.skirmishFrameIdx + 1}/${sk.frames.length} 拍）</span>
              <div class="em-bt-step-bar">
                ${sk.frames.map((_, idx) => `<div class="em-bt-step-dot ${idx === this.skirmishFrameIdx ? 'active' : idx < this.skirmishFrameIdx ? 'done' : ''}"></div>`).join('')}
              </div>
            </div>
            ${
              isFinalFrame
                ? `<span class="em-bt-pill" style="border-color:${sk.winnerSide === 'BLUE' ? '#0ac8f9' : '#e84057'};color:#fff5dc;">${esc(sk.headline)} ｜ 我方经济 ${sk.userGoldDelta >= 0 ? '+' : ''}${(sk.userGoldDelta / 1000).toFixed(1)}k</span>`
                : `<span class="em-bt-pill" style="color:#8ceaff;">${isMacro ? '运营转线推演中…' : '交锋进行中…'}</span>`
            }
          </div>
          ${
            (sk.dualTrack?.text || (sk.championMechanics && sk.championMechanics.length) || (sk.playerTraits && sk.playerTraits.length) || sk.barrelDragNote)
              ? `<div style="position:absolute;left:12px;right:12px;bottom:56px;z-index:12;display:flex;flex-wrap:wrap;gap:6px;pointer-events:none;">
                   ${!isMacro && sk.dualTrack?.text ? `<span style="padding:3px 9px;border-radius:4px;background:rgba(5,12,24,0.92);border:1px solid #0ac8f9;color:#bfefff;font-size:11px;font-weight:800;">${esc(sk.dualTrack.text)}</span>` : ''}
                   ${(sk.playerTraits || []).map((pt) => `<span style="padding:3px 9px;border-radius:4px;background:${pt.isNegative ? 'rgba(69,10,10,0.92)' : 'rgba(28,16,52,0.92)'};border:1px solid ${pt.isNegative ? '#f87171' : '#c084fc'};color:${pt.isNegative ? '#fecaca' : '#f3e8ff'};font-size:11px;font-weight:800;">${esc(pt.icon || '✨')} ${esc(pt.fullName)} · ${esc(pt.badge)}</span>`).join('')}
                   ${(sk.championMechanics || []).map((cm) => `<span style="padding:3px 9px;border-radius:4px;background:rgba(38,24,4,0.92);border:1px solid #ffd875;color:#ffd875;font-size:11px;font-weight:800;">✨ ${esc(cm.playerIgn)}(${esc(cm.champName)}) · ${esc(cm.title)}</span>`).join('')}
                   ${sk.barrelDragNote ? `<span style="padding:3px 9px;border-radius:4px;background:rgba(55,15,15,0.92);border:1px solid #fb923c;color:#fed7aa;font-size:11px;font-weight:800;">${esc(sk.barrelDragNote)}</span>` : ''}
                 </div>`
              : ''
          }
          <div class="em-bt-footer">
            <div class="em-bt-caption" style="padding:6px 12px;background:rgba(4,10,20,0.92);border-left:3px solid #dfc184;font-size:13px;color:#fff5dc;max-width:58%;font-weight:700;">
              ${esc(frame.caption)}
            </div>
            <div style="display:flex;gap:8px;flex-shrink:0;flex-wrap:wrap;">
              <button class="em-btn" data-act="replay-skirmish">🔄 重播</button>
              ${
                !sim.finished && unsentCount > 0
                  ? `<button class="em-btn ${this.reportSendMode === 'STAGE' ? 'em-btn-gold' : 'em-btn-blue'}" data-act="send-stage-report">📤 发给 AI（${unsentCount} 波未发）</button>`
                  : ''
              }
              <button class="em-btn ${this.pendingStageAfterSkirmish ? 'em-btn-gold' : ''}" data-act="back-to-map">${sim.finished ? '🏆 返回终局全景 →' : this.pendingStageAfterSkirmish ? '🏁 本阶段 3 波打完 · 结算 →' : '🗺️ 返回全景买装/下一波 →'}</button>
            </div>
          </div>
        `;
      }

      // 全景地图态势
      return `
        <div class="em-map-overview-flex" style="display:flex;align-items:center;justify-content:center;gap:22px;width:100%;height:100%;padding:10px;box-sizing:border-box;">
          <div class="em-minimap-large" style="width:min(385px, 94%);">
            <img class="bg" src="${esc(mapUrl)}" alt="召唤师峡谷" />
            <img class="em-obj-icon" src="${esc(this.emAsset('icons/baron.png'))}" style="left:38.5%;top:34%;" title="纳什男爵坑" />
            <img class="em-obj-icon" src="${esc(this.emAsset('icons/dragon_fiery.png'))}" style="left:66.5%;top:64%;" title="元素小龙坑" />
            ${RIFT_TOWERS.BLUE.map((t, i) => `<img class="em-tower-img ${i < r.towers ? 'destroyed' : ''}" src="${esc(this.emAsset('icons/tower_blue.png'))}" style="left:${t.x}%;top:${t.y}%;" />`).join('')}
            ${RIFT_TOWERS.RED.map((t, i) => `<img class="em-tower-img ${i < b.towers ? 'destroyed' : ''}" src="${esc(this.emAsset('icons/tower_red.png'))}" style="left:${t.x}%;top:${t.y}%;" />`).join('')}
            ${[...b.players, ...r.players]
              .map(
                (p) => `<div class="em-map-hero ${p.side === 'RED' ? 'red' : ''} ${p.isProtagonist ? 'protag' : ''} ${!p.alive ? 'dead' : ''}" style="left:${p.x}%;top:${p.y}%;" title="${esc(p.fullName)} (${esc(p.champName)}) ${p.k}/${p.d}/${p.a}"><img src="${esc(p.champIcon)}" /></div>`
              )
              .join('')}
          </div>
          <div style="max-width:340px;display:flex;flex-direction:column;gap:8px;">
            <div style="font-size:13px;font-weight:900;color:#dfc184;">🗺️ ${esc(sim.mapAsset.eraLabel)}</div>
            <div style="font-size:12px;color:#b2bfd0;line-height:1.5;">
              ${curNode ? `即将进入 <strong style="color:#fff5dc;">${curNode.minute} 分钟 · ${esc(curNode.title)}</strong>，核心争夺：<strong style="color:#7ce6ff;">${esc(curNode.objective)}</strong>。请在下方选择战术决策卡开战！` : `本局比赛已结束！点击下方按钮查看 MVP 并生成第 2 轮赛后导演战报。`}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              ${sim.lastSkirmish ? `<button class="em-btn" data-act="show-skirmish">🎬 回看上波画面</button>` : ''}
              ${
                !sim.finished && (sim.events.length - (sim.sentEventUpTo || 0)) > 0
                  ? `<button class="em-btn ${this.reportSendMode === 'STAGE' ? 'em-btn-gold' : 'em-btn-blue'}" data-act="send-stage-report">📤 发送未发战报给 AI（${sim.events.length - (sim.sentEventUpTo || 0)} 波）</button>`
                  : ''
              }
            </div>
            <div style="max-height:175px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;margin-top:4px;">
              ${sim.events.slice(-3).reverse().map((ev) => `<div style="font-size:11.5px;padding:6px 8px;background:rgba(255,255,255,0.05);border-left:2.5px solid #c8aa6e;line-height:1.45;">${esc(ev.summary)}</div>`).join('')}
            </div>
          </div>
        </div>
      `;
    };

    const drawerHtml = this.showStatsDrawer
      ? `<div class="em-stats-drawer">
           <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
             <strong style="color:#dfc184;">📊 10 人实时 KDA 与出装面板</strong>
             <button class="em-btn" style="padding:2px 8px;" data-act="toggle-stats">✕ 关闭</button>
           </div>
           <table class="em-stats-table">
             <thead><tr><th>选手</th><th>特性/状态</th><th>KDA</th><th>装备</th><th>经济</th></tr></thead>
             <tbody>
               ${[...b.players, ...r.players]
                 .map((p) => {
                   const mMeta = getMoraleMeta(p.morale);
                   return `<tr style="background:${p.isProtagonist ? 'rgba(200,170,110,0.18)' : 'transparent'};">
                     <td style="color:${p.side === 'BLUE' ? '#7ce6ff' : '#ff8c9b'};font-weight:700;white-space:nowrap;">${esc(p.fullName)}${p.isProtagonist ? '★' : ''}</td>
                     <td style="white-space:nowrap;font-size:10.5px;">
                       <span class="em-trait-pill" title="${esc(p.traitProfile?.name || '')}">${esc(p.traitShortTag || '平稳')}</span>
                       ${mMeta.icon ? `<span style="color:${mMeta.color};margin-left:3px;" title="${esc(mMeta.label)}">${mMeta.icon}</span>` : ''}
                     </td>
                     <td><strong>${p.k}/${p.d}/${p.a}</strong></td>
                     <td><div style="display:flex;gap:3px;flex-wrap:wrap;align-items:center;">${(p.items || []).map((it) => `<img src="${esc(it.icon)}" title="${esc(it.name)}${it.kind === 'completed' ? '（成装）' : it.kind === 'starter' ? '（出门装）' : it.kind === 'consumable' ? '（消耗品/真眼）' : '（散件）'}" style="width:19px;height:19px;border-radius:2px;border:1px solid ${it.isCompleted ? '#dfc184' : 'rgba(130,150,175,0.45)'};opacity:${it.isCompleted ? '1' : '0.88'};" />`).join('') || '<span style="color:#5b6778;">散件</span>'}</div></td>
                     <td>${(p.gold / 1000).toFixed(1)}k</td>
                   </tr>`;
                 })
                 .join('')}
             </tbody>
           </table>
         </div>`
      : '';

    return `
      <div class="em-battle-screen">
        <div class="em-battle-topbar">
          <div style="display:flex;align-items:center;gap:10px;font-size:12px;">
            ${this.getTeamLogoHtml(b.tag)}
            <strong style="color:#7ce6ff;font-size:15px;">${esc(b.tag)}</strong>
            <span style="color:#b2bfd0;">塔 ${b.towers} · 龙 ${b.dragons}${sim.mechanics.hasGrubs ? ` · 虫 ${b.grubs}` : ''} · 大龙 ${b.barons} · ${(b.gold / 1000).toFixed(1)}k</span>
          </div>
          <div style="text-align:center;">
            <span style="font-size:20px;font-weight:900;color:#7ce6ff;">${b.kills}</span>
            <span style="color:#dfc184;margin:0 8px;font-weight:900;">${sim.minute}:00</span>
            <span style="font-size:20px;font-weight:900;color:#ff8c9b;">${r.kills}</span>
            <span style="font-size:11px;color:#ffd875;margin-left:10px;">${esc(goldDiff >= 0 ? b.tag : r.tag)} +${(Math.abs(goldDiff) / 1000).toFixed(1)}k</span>
          </div>
          <div style="display:flex;align-items:center;justify-content:flex-end;gap:10px;font-size:12px;">
            <span style="color:#b2bfd0;">${(r.gold / 1000).toFixed(1)}k · 大龙 ${r.barons}${sim.mechanics.hasGrubs ? ` · 虫 ${r.grubs}` : ''} · 龙 ${r.dragons} · 塔 ${r.towers}</span>
            <strong style="color:#ff8c9b;font-size:15px;">${esc(r.tag)}</strong>
            ${this.getTeamLogoHtml(r.tag)}
          </div>
        </div>

        <div class="em-stage-bar">
          <div class="em-stage-steps">
            ${(() => {
              const groups = [];
              const seen = new Set();
              for (const nd of sim.nodes) {
                const g = nd.stageGroup ?? 0;
                if (!seen.has(g)) {
                  seen.add(g);
                  const gNodes = sim.nodes.filter((x) => (x.stageGroup ?? 0) === g);
                  const doneCnt = gNodes.filter((x) => sim.nodes.indexOf(x) < sim.nodeIndex).length;
                  const isCur = !sim.finished && sim.nodes[sim.nodeIndex]?.stageGroup === g;
                  const isDone = doneCnt >= gNodes.length;
                  const shortTitle = (nd.stageName || nd.title).replace(/^第.+?阶段\s*·\s*/, '');
                  groups.push(`<span class="em-stage-pill ${isDone ? 'done' : isCur ? 'active' : ''} ${nd.isOvertime ? 'overtime' : ''}">${isDone ? '✓ ' : isCur ? '▶ ' : ''}${g + 1}. ${esc(shortTitle)} (${doneCnt}/${gNodes.length})</span>`);
                }
              }
              return groups.join('<span style="color:#4a5568;font-size:10px;">→</span>');
            })()}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <button class="em-btn ${sim.realismMode === 'LEGEND' ? 'em-btn-gold' : ''}" style="padding:3px 9px;font-size:11px;border-color:${sim.realismMode === 'LEGEND' ? '#ffd875' : '#38bdf8'};color:${sim.realismMode === 'LEGEND' ? '#10141c' : '#7dd3fc'};" data-act="toggle-realism-mode" title="真实5v5：玩家与NPC平等，单点血C难救三路崩；传奇主角：保留爽文主角光环与无敌流统治力">
              ${sim.realismMode === 'LEGEND' ? '⚡ 传奇主角模式' : '🏆 真实5v5电竞'}
            </button>
            <span style="font-size:11px;color:#93c5fd;">未发波次：${Math.max(0, sim.events.length - (sim.sentEventUpTo || 0))} 波</span>
            <button class="em-btn ${this.reportSendMode === 'STAGE' ? 'em-btn-gold' : ''}" style="padding:3px 9px;font-size:11px;" data-act="toggle-report-mode">
              ${this.reportSendMode === 'STAGE' ? '📤 阶段结束弹窗提醒发AI' : '📦 静默攒到终局一起发'}
            </button>
          </div>
        </div>

        <div class="em-lane-strip">
          <span style="font-size:10.5px;color:#c8aa6e;font-weight:800;flex-shrink:0;">📊 五路态势：</span>
          ${ROLES.map((r) => {
            const ls = sim.laneStates?.[r] || { roleCn: ROLE_CN[r], goldGap: 0, blueLead: 0 };
            const myGap = sim.userSide === 'BLUE' ? (ls.goldGap || 0) : -(ls.goldGap || 0);
            const myLead = sim.userSide === 'BLUE' ? (ls.blueLead || 0) : -(ls.blueLead || 0);
            const cls = myGap >= 900 || myLead >= 1.8 ? 'carry' : myGap >= 350 || myLead >= 0.8 ? 'lead' : myGap <= -900 || myLead <= -1.8 ? 'danger' : myGap <= -350 || myLead <= -0.8 ? 'behind' : 'even';
            const tag = cls === 'carry' ? '🔥血C' : cls === 'danger' ? '⚠️突破口' : '';
            const gText = Math.abs(myGap) < 150 ? '均势' : `${myGap > 0 ? '+' : '-'}${(Math.abs(myGap) / 1000).toFixed(1)}k`;
            return `<span class="em-lane-chip ${cls}" title="我方${ls.roleCn}对位经济差 ${gText}">${esc(ls.roleCn)} <strong>${gText}</strong>${tag ? ` ${tag}` : ''}</span>`;
          }).join('')}
          ${(sim.seriesEffects || []).length ? `<span class="em-series-pill" title="${esc(sim.seriesEffects.join('；'))}">🔥 ${esc(sim.seriesEffects[0])}</span>` : ''}
        </div>

        ${
          sim.lastTacticDuel
            ? `<div class="em-clash-banner" style="border:1px solid ${sim.lastTacticDuel.verdict === 'COUNTER' ? 'rgba(52,211,153,0.55)' : sim.lastTacticDuel.verdict === 'COUNTERED' ? 'rgba(248,113,113,0.55)' : 'rgba(223,193,132,0.4)'};background:${sim.lastTacticDuel.verdict === 'COUNTER' ? 'rgba(16,185,129,0.14)' : sim.lastTacticDuel.verdict === 'COUNTERED' ? 'rgba(239,68,68,0.14)' : 'rgba(200,170,110,0.11)'};">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span style="color:#7ce6ff;font-weight:800;">🟦 我方：${esc(sim.lastTacticDuel.userChoiceLabel || '')} <span style="font-weight:500;opacity:0.85;">(${esc(sim.lastTacticDuel.userEffect || '')})</span></span>
                  <span style="color:#ffd875;font-weight:900;">⚡ VS ⚡</span>
                  <span style="color:#ff8c9b;font-weight:800;">🟥 敌方：${esc(sim.lastTacticDuel.enemyChoiceLabel || '')} <span style="font-weight:500;opacity:0.85;">(${esc(sim.lastTacticDuel.enemyEffect || '')})</span></span>
                </div>
                <div style="font-weight:800;color:${sim.lastTacticDuel.verdict === 'COUNTER' ? '#6ee7b7' : sim.lastTacticDuel.verdict === 'COUNTERED' ? '#fca5a5' : '#ffd875'};">
                  ${esc(sim.lastTacticDuel.summary)}${sim.lastSkirmish?.areaLabel ? ` · 【${esc(sim.lastSkirmish.areaLabel)}】` : ''}
                </div>
              </div>`
            : ''
        }

        <div class="em-battle-stage-wide">
          ${renderMainCanvas()}
          ${drawerHtml}
        </div>

        ${
          sim.pendingSpecialChoice
            ? `<div style="margin:6px 0;padding:10px 14px;border-radius:6px;border:1.5px solid #ffd875;background:linear-gradient(135deg,rgba(46,24,6,0.95),rgba(16,12,24,0.95));display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;box-shadow:0 0 18px rgba(255,216,117,0.22);">
                 <div style="flex:1;min-width:220px;">
                   <div style="font-size:13.5px;font-weight:900;color:#ffd875;">${esc(sim.pendingSpecialChoice.title)}</div>
                   <div style="font-size:11.5px;color:#e6d5b2;margin-top:3px;line-height:1.45;">${esc(sim.pendingSpecialChoice.desc)}</div>
                 </div>
                 <div style="display:flex;gap:8px;flex-wrap:wrap;">
                   ${(sim.pendingSpecialChoice.options || []).map((opt, idx) => `<button class="em-btn ${idx === 0 ? 'em-btn-gold' : 'em-btn-blue'}" data-act="sim-special-choice" data-special-opt="${esc(opt.id)}">${esc(opt.label)}</button>`).join('')}
                 </div>
               </div>`
            : ''
        }

        ${
          curNode && sim.activeVoiceCall
            ? `<div class="em-voice-call-bar">
                 <img class="em-voice-avatar" src="${esc(sim.activeVoiceCall.callerChampIcon || '')}" alt="${esc(sim.activeVoiceCall.callerIgn)}" />
                 <div style="min-width:0;flex:1;">
                   <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                     <span style="font-size:11px;font-weight:900;color:#7ce6ff;">🎙️ 队内语音 · ${esc(sim.activeVoiceCall.callerRoleCn)} ${esc(sim.activeVoiceCall.callerIgn)}</span>
                     ${sim.activeVoiceCall.callerTraitTag ? `<span class="em-trait-pill">${esc(sim.activeVoiceCall.callerTraitTag)}</span>` : ''}
                     <span style="font-size:10.5px;color:#6ee7b7;">建议【${esc(sim.activeVoiceCall.choiceLabel)}】（响应 +1.1 协同）</span>
                   </div>
                   <div style="font-size:11.5px;color:#f1f5f9;margin-top:2px;">“${esc(sim.activeVoiceCall.line)}”</div>
                 </div>
               </div>`
            : ''
        }

        <div class="em-battle-deck">
          <div class="em-my5-strip">
            ${myTeam.players
              .map((p) => {
                const mMeta = getMoraleMeta(p.morale);
                return `<div class="em-my5-cell ${p.isProtagonist ? 'protag' : ''}" title="${esc(p.fullName)} · ${esc(p.champName)} · 特性:${esc(p.traitProfile?.name || '均衡')} · 心态:${esc(mMeta.label)} · ${esc((p.items || []).map((x) => x.name).join('+') || '散件')}">
                  <div style="position:relative;display:inline-block;">
                    <img src="${esc(p.champIcon)}" />
                    ${mMeta.icon ? `<span class="em-morale-dot" title="${esc(mMeta.label)}">${mMeta.icon}</span>` : ''}
                  </div>
                  <div style="color:${p.isProtagonist ? '#ffd875' : '#e6d5b2'};font-weight:700;">${p.k}/${p.d}/${p.a}</div>
                  <div style="color:#c4b5fd;font-size:9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:58px;">${esc(p.traitShortTag || `${(p.items || []).filter((x) => x.isCompleted).length}成装`)}</div>
                </div>`;
              })
              .join('')}
          </div>

          ${
            curNode
              ? `<div class="em-tactic-cards-row">
                   ${curNode.choices
                     .map((ch) => {
                       const prev = evaluateTeamTacticalBonus({
                         team: myTeam,
                         nodeIndex: sim.nodeIndex,
                         stageGroup: curNode.stageGroup,
                         choiceId: ch.id,
                         opChampIds: sim.opChampIds,
                         t1ChampIds: sim.t1ChampIds,
                         t3ChampIds: sim.t3ChampIds,
                         loadouts: sim.loadouts?.[sim.userSide] || {},
                         seasonNum: sim.mechanics?.seasonNum,
                       });
                       const isVoiceRec = sim.activeVoiceCall?.choiceId === ch.id;
                       const hintHtml = prev.tags.length
                         ? `<div style="font-size:10.5px;color:${prev.bonus >= 0 ? '#ffd875' : '#ff8c9b'};margin-top:4px;">⚡ ${esc(prev.tags.slice(0, 2).join(' · '))}</div>`
                         : '';
                       return `<button class="em-tactic-card ${isVoiceRec ? 'voice-rec' : ''}" data-act="sim-choice" data-choice="${esc(ch.id)}" ${this.pendingStageAfterSkirmish ? 'disabled style="opacity:0.45;cursor:not-allowed;" title="本阶段 3 波已打完，请先完成阶段结算弹窗"' : ''}>
                         <div>
                           <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                             <span style="font-size:13px;font-weight:900;color:#fff5dc;">${esc(ch.label)}</span>
                             ${isVoiceRec ? `<span style="font-size:9.5px;padding:1px 5px;border-radius:999px;background:rgba(16,185,129,0.22);border:1px solid #34d399;color:#6ee7b7;white-space:nowrap;">🎙️队友Call</span>` : ''}
                           </div>
                           <div style="font-size:11px;color:#9ba7b8;margin-top:2px;line-height:1.35;">${esc(ch.desc)}</div>
                         </div>
                         ${hintHtml}
                       </button>`;
                     })
                     .join('')}
                 </div>`
              : `<button class="em-btn em-btn-gold" style="font-size:15px;font-weight:900;" data-act="to-match-report">🏆 ${esc(sim.teams[sim.winner].tag)} 获胜！查看 MVP 并生成第 2 轮赛后战报 →</button>`
          }

          <div style="display:flex;flex-direction:column;gap:5px;flex-shrink:0;">
            <button class="em-btn em-btn-gold" style="padding:6px 10px;font-size:11.5px;font-weight:800;" data-act="toggle-shop">
              🛒 装备商店 (💰${sim.shop?.unspentGold ?? 0}G)
            </button>
            <button class="em-btn" style="padding:5px 10px;font-size:11.5px;" data-act="toggle-stats">
              📊 ${this.showStatsDrawer ? '收起数据' : '详细KDA/装备'}
            </button>
            <button class="em-btn ${sim.unifiedShotcall ? 'em-btn-blue' : ''}" style="padding:4px 8px;font-size:10.5px;" data-act="toggle-unified-shotcall" title="已在正文与队友统一战术？开启后全队默认服从指挥，不强行触发随机指挥分歧">
              🎯 ${sim.unifiedShotcall ? '战术已统一：开' : '战术统一：关'}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  renderSeriesHistoryReportModal() {
    if (!this.viewingHistoryGameNum) return '';
    const g = (this.series.gameHistory || []).find((x) => x.gameNum === this.viewingHistoryGameNum);
    if (!g) return '';
    return `
      <div class="em-v3-social-popup-backdrop" data-act="close-history-report">
        <div class="em-v3-club-modal" style="max-width:680px;" onclick="event.stopPropagation()">
          <div class="em-v3-card-hdr" style="margin-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:8px;">
            <strong style="font-size:14.5px;color:#ffd875;">📜 第 ${g.gameNum} 局战报存档（${esc(g.winnerTag)} 胜 · ${g.minute}m · ${g.sent ? '✅ 已发' : '⚠️ 尚未发送'}）</strong>
            <button class="em-btn em-btn-red" style="padding:3px 10px;" data-act="close-history-report">✕</button>
          </div>
          <textarea id="em-history-report-box" rows="12" style="width:100%;box-sizing:border-box;font-size:11.5px;line-height:1.5;padding:8px;border-radius:6px;background:#071122;color:#e2e8f0;border:1px solid rgba(148,163,184,0.3);margin-bottom:8px;">${esc(g.directive || '')}</textarea>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="em-btn em-btn-gold" style="flex:2;padding:8px;font-weight:900;" data-act="send-history-report" data-gnum="${g.gameNum}">📤 补发第 ${g.gameNum} 局战报给正文 AI</button>
            <button class="em-btn em-btn-blue" style="flex:1;padding:8px;" data-act="copy-history-report" data-gnum="${g.gameNum}">📋 一键复制</button>
            <button class="em-btn" style="padding:8px;" data-act="close-history-report">关闭</button>
          </div>
        </div>
      </div>
    `;
  }

  renderSeriesSubModal() {
    if (!this.showSeriesSubModal) return '';
    const renderSideEditor = (side, tag) => {
      const players = this.getTeamPlayers(tag, side);
      const eraClub = this.eraWorld?.clubs?.[String(tag || '').toUpperCase()] || null;
      const benchList = eraClub
        ? (eraClub.bench || []).map((k) => this.eraWorld.players?.[k]).filter(Boolean)
        : [];
      return `
        <div class="em-v3-subbox" style="margin-bottom:8px;">
          <div style="font-size:12.5px;font-weight:900;color:${side === 'BLUE' ? '#7ce6ff' : '#fca5a5'};margin-bottom:6px;">
            ${side === 'BLUE' ? '🟦 蓝方' : '🟥 红方'} ${esc(tag)} 出场名单${benchList.length ? `（替补席 ${benchList.length} 人可选）` : ''}
          </div>
          ${players.map((p) => {
            if (p.isProtagonist) {
              return `<div style="display:flex;align-items:center;gap:6px;margin-bottom:5px;font-size:12px;">
                <span class="em-v3-role-tag">${esc(ROLE_CN[p.role])}</span>
                <strong style="color:#ffd875;">${esc(p.ign)}（主角本人 · OVR ${p.ovr}）</strong>
              </div>`;
            }
            const roleBench = benchList.filter((b) => b.role === p.role || true);
            return `<div style="display:flex;align-items:center;gap:5px;margin-bottom:5px;flex-wrap:wrap;">
              <span class="em-v3-role-tag">${esc(ROLE_CN[p.role])}</span>
              <input type="text" data-sub-side="${side}" data-sub-role="${p.role}" data-sub-field="ign" value="${esc(p.ign)}" style="flex:1;min-width:90px;padding:4px 7px;border-radius:5px;background:#071122;color:#f0e6d2;border:1px solid rgba(148,163,184,0.35);font-size:12px;" placeholder="替补选手 ID" />
              <input type="number" min="55" max="99" data-sub-side="${side}" data-sub-role="${p.role}" data-sub-field="ovr" value="${Math.round(p.ovr || 78)}" style="width:54px;padding:4px 6px;border-radius:5px;background:#071122;color:#ffd875;border:1px solid rgba(148,163,184,0.35);font-size:12px;" title="战力 OVR" />
              ${
                roleBench.length
                  ? `<select data-sub-quick-side="${side}" data-sub-quick-role="${p.role}" style="padding:4px 6px;border-radius:5px;background:#071122;color:#7ce6ff;border:1px solid rgba(56,189,248,0.35);font-size:11px;">
                       <option value="">选替补...</option>
                       ${roleBench.map((b) => `<option value="${esc(b.id || b.ign)}|${Math.round(b.ovr || 78)}">[${ROLE_CN[b.role] || b.role}] ${esc(b.id || b.ign)} (${Math.round(b.ovr || 78)})</option>`).join('')}
                     </select>`
                  : ''
              }
            </div>`;
          }).join('')}
        </div>
      `;
    };
    return `
      <div class="em-v3-social-popup-backdrop" data-act="close-series-sub-modal">
        <div class="em-v3-club-modal" style="max-width:600px;" onclick="event.stopPropagation()">
          <div class="em-v3-card-hdr" style="margin-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:8px;">
            <strong style="font-size:14.5px;color:#ffd875;">🔄 局间换替补 / 调整出场阵容</strong>
            <button class="em-btn em-btn-red" style="padding:3px 10px;" data-act="close-series-sub-modal">✕</button>
          </div>
          <div class="em-v3-muted" style="font-size:11.5px;margin-bottom:8px;">可在 BO3/BO5 局间把任一位置换成替补选手（支持从替补席下拉快选，或直接填任意替补 ID 与战力），下一局 BP 战报会自动官宣本次轮换！</div>
          ${renderSideEditor('BLUE', this.config.blueTeamTag)}
          ${renderSideEditor('RED', this.config.redTeamTag)}
          <div style="display:flex;gap:8px;margin-top:8px;">
            <button class="em-btn em-btn-gold" style="flex:1;padding:8px;font-weight:900;" data-act="apply-series-sub">✅ 确认局间换人并生效</button>
            <button class="em-btn" style="padding:8px;" data-act="close-series-sub-modal">取消</button>
          </div>
        </div>
      </div>
    `;
  }

  renderShopModal() {
    const sim = this.sim;
    if (!sim) return '';
    const seasonNum = sim.mechanics?.seasonNum || 15;
    const protag = sim.teams[sim.userSide].players.find((p) => p.isProtagonist) || sim.teams[sim.userSide].players[0];
    const allSeasonItems = getSeasonShopItems(seasonNum);
    const invIds = sim.shop?.inventoryIds || [];
    const gold = sim.shop?.unspentGold ?? 0;
    const invEval = evaluateInventoryCombatState(invIds);
    const hasFlashSpell = sim.shop?.hasFlash !== false;
    const invState = { ...invEval.flags, hasFlash: hasFlashSpell, flashReady: hasFlashSpell && sim.shop?.flashReady !== false };
    const q = (this.shopSearchQuery || '').trim().toLowerCase();

    const seasonItemIdSet = new Set(allSeasonItems.map((x) => String(x.id)));
    const eraLabel = seasonNum <= 4
      ? 'S1-S4 远古商店（冥火/400先知/灯笼）'
      : seasonNum <= 10
        ? 'S5-S10 经典商店（打野刀/圣杯/香炉）'
        : seasonNum <= 13
          ? 'S11-S13 神话商店（永霜/分离者/渴血/狂风 · 限1件神话）'
          : seasonNum === 14
            ? 'S14 现代商店（移除神话 · 焚天/残疫/界弓）'
            : `S${seasonNum} 现代全量商店`;

    const filtered = allSeasonItems.filter((it) => {
      if (q && !String(it.name || '').toLowerCase().includes(q) && !String(it.desc || '').toLowerCase().includes(q)) {
        return false;
      }
      if (this.shopCategory !== 'ALL') {
        if (!(it.cats || []).includes(this.shopCategory)) return false;
      }
      if (this.shopStatFilter !== 'ALL') {
        if (!(it.stats || []).includes(this.shopStatFilter)) return false;
      }
      return true;
    });

    const featsUnlocked = isFeatsQuestUnlocked(sim);
    const ownedMythicId = invIds.find((id) => isItemMythicInSeason(SHOP_ITEMS_BY_ID[String(id)], seasonNum));
    const selectedItem =
      (this.shopSelectedItemId && seasonItemIdSet.has(String(this.shopSelectedItemId)) ? SHOP_ITEMS_BY_ID[String(this.shopSelectedItemId)] : null) ||
      filtered[0] ||
      allSeasonItems[0];
    const selCostInfo = selectedItem ? calcEffectiveItemCost(selectedItem, invIds, seasonNum) : { cost: 0, consumedIndices: [] };
    const selFeatsLocked = Boolean(selectedItem?.requiresFeatsQuest && !featsUnlocked);
    const selMythicLocked = Boolean(selectedItem && isItemMythicInSeason(selectedItem, seasonNum) && ownedMythicId);
    const canBuySel = selectedItem && !selFeatsLocked && !selMythicLocked && gold >= selCostInfo.cost && (invIds.length < 6 || selCostInfo.consumedIndices.length > 0);

    // 递归渲染 1:1 LOL 树状合成图（严格按当前赛季展开，绝不出现老赛季买不了的幽灵小件如 S13 命定灰烬！）
    const renderTreeNode = (itemId, depth = 0) => {
      const node = SHOP_ITEMS_BY_ID[String(itemId)];
      if (!node || !seasonItemIdSet.has(String(node.id))) return '';
      const owned = invIds.some((x) => String(x) === String(node.id));
      const isRoot = depth === 0;
      const children = depth < 2 ? getSeasonItemFrom(node, seasonNum).filter((cid) => seasonItemIdSet.has(String(cid))) : [];
      return `
        <div class="em-tree-branch">
          <div class="em-tree-node ${isRoot ? 'root' : ''} ${owned ? 'owned' : ''}" data-act="shop-select" data-item-id="${esc(node.id)}" title="${esc(node.name)} (${node.cost}G)">
            <img src="${esc(getItemIconUrl(node))}" alt="${esc(node.name)}" />
            <div class="em-tree-cost">${node.cost}G${owned ? ' ✓' : ''}</div>
          </div>
          ${
            children.length
              ? `<div class="em-tree-vlink"></div>
                 <div class="em-tree-children">
                   ${children.map((cid) => renderTreeNode(cid, depth + 1)).join('')}
                 </div>`
              : ''
          }
        </div>
      `;
    };

    const buildsIntoHtml = selectedItem && (selectedItem.into || []).length
      ? (() => {
          const validIntos = selectedItem.into
            .filter((tid) => seasonItemIdSet.has(String(tid)))
            .map((tid) => SHOP_ITEMS_BY_ID[String(tid)])
            .filter(Boolean)
            .slice(0, 8);
          if (!validIntos.length) return '';
          return `<div style="margin-bottom:8px;">
           <div style="font-size:10.5px;color:#8d9aab;margin-bottom:4px;">可合成（Builds Into）：</div>
           <div style="display:flex;gap:5px;flex-wrap:wrap;">
             ${validIntos
               .map((ti) => `<div data-act="shop-select" data-item-id="${esc(ti.id)}" title="${esc(ti.name)} (${ti.cost}G)" style="cursor:pointer;display:flex;align-items:center;gap:4px;padding:2px 5px;border-radius:4px;border:1px solid rgba(200,170,110,0.38);background:rgba(10,18,34,0.9);">
                 <img src="${esc(getItemIconUrl(ti))}" style="width:22px;height:22px;border-radius:2px;" />
                 <span style="font-size:10px;color:#e6d5b2;">${esc(ti.name)}</span>
               </div>`)
               .join('')}
           </div>
         </div>`;
        })()
      : '';

    // 按真实 LOL 装备阶梯分组（出门/消耗、鞋子、基础、史诗、S11-13神话、传说）
    const groupedHtml = SHOP_TIERS.map((tierObj) => {
      const list = filtered.filter((it) => getEffectiveItemTier(it, seasonNum) === tierObj.id);
      if (!list.length) return '';
      return `
        <div class="em-shop-tier-group">
          <div class="em-shop-tier-title">${esc(tierObj.label)} <span style="opacity:0.65;font-weight:500;">(${list.length})</span></div>
          <div class="em-shop-grid">
            ${list
              .map((it) => {
                const cInfo = calcEffectiveItemCost(it, invIds, seasonNum);
                const isSel = selectedItem && String(selectedItem.id) === String(it.id);
                const affordable = gold >= cInfo.cost;
                const isOwned = invIds.some((x) => String(x) === String(it.id));
                const isFeatsLocked = Boolean(it.requiresFeatsQuest && !featsUnlocked);
                const isMythicLock = Boolean(isItemMythicInSeason(it, seasonNum) && ownedMythicId && String(ownedMythicId) !== String(it.id));
                return `
                  <div class="em-shop-item ${isSel ? 'selected' : ''} ${affordable && !isFeatsLocked && !isMythicLock ? '' : 'too-expensive'}" data-act="shop-select" data-item-id="${esc(it.id)}" title="${esc(it.name)} · ${it.cost}G${isFeatsLocked ? '（需第3阶段20m+先机任务解锁）' : isMythicLock ? '（S11-S13 仅限 1 件神话装）' : ''}">
                    <img src="${esc(getItemIconUrl(it))}" alt="${esc(it.name)}" />
                    <div class="em-shop-item-name">${esc(it.name)}</div>
                    <div class="em-shop-item-cost" style="color:${isFeatsLocked || isMythicLock ? '#f87171' : affordable ? '#ffd875' : '#8d9aab'};">
                      ${isFeatsLocked ? '🔒先机' : isMythicLock ? '🔒神话限1' : cInfo.cost < it.cost ? `<span style="color:#6ee7b7;">${cInfo.cost}G</span>` : `${it.cost}G`}
                      ${isOwned ? ' ✓' : ''}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }).join('') || '<div style="color:#8d9aab;font-size:12px;padding:24px;text-align:center;">当前筛选条件下暂无匹配装备，可点左侧「全部属性」重置筛选</div>';

    const invSlotsHtml = Array.from({ length: 6 }, (_, idx) => {
      const id = invIds[idx];
      const it = id ? SHOP_ITEMS_BY_ID[String(id)] : null;
      if (!it) {
        return `<div class="em-bag-slot empty">空</div>`;
      }
      const isBagSel = this.shopSelectedBagSlot === idx;
      return `<button class="em-bag-slot filled ${isBagSel ? 'bag-selected' : ''}" data-act="shop-bag-select" data-slot="${idx}" data-item-id="${esc(it.id)}" title="点击选中 ${esc(it.name)}（可查看升级路线或在右侧出售）">
        <img src="${esc(getItemIconUrl(it))}" />
        ${isBagSel ? '<span class="em-bag-sell-tag" style="background:#0ac8f9;color:#02101d;">已选</span>' : ''}
      </button>`;
    }).join('');
    const selectedBagItem = this.shopSelectedBagSlot !== null && invIds[this.shopSelectedBagSlot]
      ? SHOP_ITEMS_BY_ID[String(invIds[this.shopSelectedBagSlot])]
      : null;

    return `
      <div class="em-shop-overlay">
        <div class="em-shop-header">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#ffd875;font-size:14px;">🛒 ${esc(eraLabel)} (${allSeasonItems.length}件)</strong>
            <span style="font-size:11.5px;color:#7ce6ff;">${esc(protag?.fullName || '')} · ${esc(protag?.champName || '')}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <input type="text" id="em-shop-search" class="em-textarea" style="width:140px;padding:4px 8px;font-size:11.5px;" value="${esc(this.shopSearchQuery)}" placeholder="🔍 搜索装备名..." />
            <button class="em-btn em-btn-blue" style="padding:4px 8px;font-size:11px;font-weight:800;" data-act="shop-autobuy" title="按当前英雄与版本自动补齐最优推荐装备">⚡ 一键补装</button>
            <span style="font-size:13px;font-weight:900;color:#ffd875;padding:3px 10px;border-radius:4px;background:rgba(200,170,110,0.18);border:1px solid #dfc184;">💰 ${gold} G</span>
            <button class="em-btn em-btn-close-hl" style="padding:4px 10px;font-size:11px;" data-act="toggle-shop">✕ 关闭</button>
          </div>
        </div>

        <div class="em-shop-mobile-tabs">
          <button class="em-btn ${this.shopMobileTab !== 'DETAIL' ? 'em-btn-gold' : ''}" data-act="shop-mobile-tab" data-tab="CATALOG">🛒 装备目录 (${filtered.length})</button>
          <button class="em-btn ${this.shopMobileTab === 'DETAIL' ? 'em-btn-gold' : ''}" data-act="shop-mobile-tab" data-tab="DETAIL">🌳 合成树与背包 (${invIds.length}/6)</button>
        </div>

        <div class="em-shop-cat-row">
          ${SHOP_CATEGORIES.map((c) => `<button class="em-btn ${this.shopCategory === c.id ? 'em-btn-gold' : ''}" style="padding:3px 9px;font-size:11px;flex-shrink:0;" data-act="shop-cat" data-cat="${esc(c.id)}">${esc(c.label)}</button>`).join('')}
        </div>

        <div class="em-shop-body-3col" data-mobile-tab="${this.shopMobileTab === 'DETAIL' ? 'DETAIL' : 'CATALOG'}">
          <div class="em-shop-stat-col">
            ${SHOP_STAT_FILTERS.map((f) => `<button class="em-stat-pill ${this.shopStatFilter === f.id ? 'active' : ''}" data-act="shop-stat" data-stat="${esc(f.id)}">${esc(f.label)}</button>`).join('')}
          </div>

          <div class="em-shop-catalog-scroll" data-scroll-id="shop-catalog">
            ${groupedHtml}
          </div>

          <div class="em-shop-detail">
            ${
              selectedItem
                ? `
                  ${buildsIntoHtml}
                  <div class="em-tree-box">
                    <div style="font-size:10.5px;color:#dfc184;font-weight:800;margin-bottom:6px;text-align:center;">合成路线树（点击任意散件可直达购买）</div>
                    ${renderTreeNode(selectedItem.id, 0)}
                  </div>
                  <div style="display:flex;gap:10px;align-items:center;margin:8px 0 6px;">
                    <img src="${esc(getItemIconUrl(selectedItem))}" style="width:42px;height:42px;border-radius:5px;border:1.5px solid #dfc184;flex-shrink:0;" />
                    <div style="min-width:0;">
                      <div style="font-size:13.5px;font-weight:900;color:#fff5dc;">${esc(selectedItem.name)}</div>
                      <div style="font-size:12px;color:#ffd875;font-weight:700;">
                        原价 ${selectedItem.cost}G ${selCostInfo.cost < selectedItem.cost ? `→ 抵扣后 <span style="color:#6ee7b7;">${selCostInfo.cost}G</span>` : ''}
                      </div>
                    </div>
                  </div>
                  <div style="font-size:11px;color:#cbd5e1;background:rgba(255,255,255,0.04);padding:6px 8px;border-radius:4px;margin-bottom:8px;line-height:1.45;max-height:78px;overflow-y:auto;">
                    ${esc(selectedItem.desc || '实用装备')}
                  </div>
                  <button class="em-btn em-btn-gold" style="width:100%;padding:8px;font-weight:900;" data-act="shop-buy" data-item-id="${esc(selectedItem.id)}" ${canBuySel ? '' : 'disabled'}>
                    ${selFeatsLocked ? '🔒 需先机任务解锁（第3阶段 20m+ 且持有≥2件传说装）' : selMythicLocked ? '🔒 S11–S13 已持有神话装（每位英雄限购 1 件）' : canBuySel ? `💰 购买 ${esc(selectedItem.name)}（花费 ${selCostInfo.cost}G）` : gold < selCostInfo.cost ? `金币不足（还差 ${selCostInfo.cost - gold}G）` : '装备栏已满（请先选中下方装备出售）'}
                  </button>
                  ${
                    selectedBagItem
                      ? `<button class="em-btn" style="width:100%;margin-top:6px;padding:6px;border-color:#ef4444;color:#fca5a5;font-weight:800;" data-act="shop-sell" data-slot="${this.shopSelectedBagSlot}">
                           💸 出售已选背包装备【${esc(selectedBagItem.name)}】（返还 ${Math.round(selectedBagItem.cost * 0.7)}G）
                         </button>`
                      : ''
                  }
                `
                : ''
            }

            <div style="margin-top:auto;padding-top:9px;border-top:1px solid rgba(200,170,110,0.28);">
              <div style="font-size:11px;color:#dfc184;font-weight:800;margin-bottom:5px;">🎒 装备栏（点击查看升级路线 · 不会误卖）：</div>
              <div class="em-bag-grid">${invSlotsHtml}</div>
              <div style="font-size:10.5px;color:#b2bfd0;display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
                <span style="color:${invState.hasControlWard ? '#6ee7b7' : '#fca5a5'};">${invState.hasControlWard ? '👁️ 已带真眼（本波生效后消耗）' : '⚠️ 未带真眼'}</span>
                <span style="color:${invState.hasZhonya || invState.hasGA || invState.hasQss || invState.hasMaw ? '#6ee7b7' : '#9ba7b8'};">${invState.hasZhonya || invState.hasGA || invState.hasQss || invState.hasMaw ? '🛡️ 已有保命装' : '⚔️ 纯输出'}</span>
                <span style="color:${invState.hasFlash ? (invState.flashReady ? '#ffd875' : '#9ba7b8') : '#7ce6ff'};">${invState.hasFlash ? (invState.flashReady ? '⚡ 闪现就绪' : '⏳ 闪现冷却') : '✨ 自定义无闪现组合'}</span>
              </div>
            </div>
          </div>
        </div>
        ${
          selectedItem
            ? `<div class="em-shop-mobile-sticky-bar">
                 <div style="display:flex;align-items:center;gap:7px;min-width:0;flex:1;">
                   <img src="${esc(getItemIconUrl(selectedItem))}" style="width:32px;height:32px;border-radius:4px;border:1px solid #dfc184;flex-shrink:0;" />
                   <div style="min-width:0;">
                     <div style="font-size:12px;font-weight:900;color:#fff5dc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(selectedItem.name)}</div>
                     <div style="font-size:11px;color:${canBuySel ? '#6ee7b7' : '#fca5a5'};font-weight:700;">${selCostInfo.cost < selectedItem.cost ? `抵扣价 ${selCostInfo.cost}G` : `${selectedItem.cost}G`}</div>
                   </div>
                 </div>
                 <button class="em-btn" style="padding:6px 8px;font-size:11px;flex-shrink:0;" data-act="shop-mobile-tab" data-tab="DETAIL">🌳 路线</button>
                 <button class="em-btn em-btn-gold" style="padding:6px 12px;font-size:12px;font-weight:900;flex-shrink:0;" data-act="shop-buy" data-item-id="${esc(selectedItem.id)}" ${canBuySel ? '' : 'disabled'}>${canBuySel ? '💰 购买' : '不可买'}</button>
               </div>`
            : ''
        }
      </div>
    `;
  }

  renderClashPopupModal() {
    const cp = this.activeClashPopup;
    if (!cp) return '';
    const duel = cp.tacticDuel || {};
    const isWin = duel.verdict === 'COUNTER';
    const isLose = duel.verdict === 'COUNTERED';
    return `
      <div class="em-center-popup-mask" data-act="dismiss-clash-popup">
        <div class="em-clash-modal">
          <div style="font-size:12px;color:#dfc184;font-weight:800;letter-spacing:1px;text-align:center;margin-bottom:10px;">⚔️ 双方临场决策亮牌对拼</div>
          <div class="em-clash-cards">
            <div class="em-clash-side blue">
              <div style="font-size:11px;color:#7ce6ff;font-weight:800;">🟦 我方决策</div>
              <div style="font-size:16px;font-weight:900;color:#fff;margin:5px 0;">${esc(duel.userChoiceLabel || '')}</div>
              <div style="font-size:11.5px;color:#bae6fd;">${esc(duel.userEffect || '')}</div>
            </div>
            <div class="em-clash-vs">VS</div>
            <div class="em-clash-side red">
              <div style="font-size:11px;color:#ff8c9b;font-weight:800;">🟥 敌方 AI 决策</div>
              <div style="font-size:16px;font-weight:900;color:#fff;margin:5px 0;">${esc(duel.enemyChoiceLabel || '')}</div>
              <div style="font-size:11.5px;color:#fecdd3;">${esc(duel.enemyEffect || '')}</div>
            </div>
          </div>
          <div style="margin-top:12px;padding:9px 12px;border-radius:6px;text-align:center;font-weight:900;font-size:14px;border:1.5px solid ${isWin ? '#34d399' : isLose ? '#f87171' : '#ffd875'};background:${isWin ? 'rgba(16,185,129,0.2)' : isLose ? 'rgba(239,68,68,0.2)' : 'rgba(200,170,110,0.18)'};color:${isWin ? '#6ee7b7' : isLose ? '#fca5a5' : '#ffd875'};">
            ${esc(duel.summary || '')}
            ${cp.processNote ? `<div style="font-size:12px;font-weight:600;color:#e6eef8;margin-top:5px;line-height:1.5;">📖 ${esc(cp.processNote)}</div>` : ''}
            ${cp.areaLabel ? `<div style="font-size:12px;color:#fff5dc;margin-top:4px;">🎬 即将切入实战画面：【${esc(cp.areaLabel)}】</div>` : ''}
          </div>
          ${
            (cp.soloKills?.length || cp.playerTraits?.length || cp.voiceCallOutcome?.text)
              ? `<div style="margin-top:8px;display:flex;flex-direction:column;gap:5px;font-size:11.5px;">
                   ${(cp.soloKills || []).map((sk) => `<div style="padding:5px 9px;border-radius:5px;background:rgba(217,119,6,0.22);border:1px solid #f59e0b;color:#fde68a;font-weight:700;">${esc(sk.line)}</div>`).join('')}
                   ${cp.voiceCallOutcome?.text ? `<div style="padding:5px 9px;border-radius:5px;background:rgba(14,165,233,0.12);border:1px solid rgba(56,189,248,0.45);color:#bae6fd;">${esc(cp.voiceCallOutcome.text)}</div>` : ''}
                   ${(cp.playerTraits || []).map((pt) => `<div style="padding:5px 9px;border-radius:5px;background:${pt.isNegative ? 'rgba(127,29,29,0.25)' : 'rgba(88,28,135,0.25)'};border:1px solid ${pt.isNegative ? 'rgba(248,113,113,0.5)' : 'rgba(192,132,252,0.5)'};color:${pt.isNegative ? '#fecaca' : '#f3e8ff'};"><strong>${esc(pt.icon || '✨')} ${esc(pt.fullName)} · ${esc(pt.badge)}</strong> — ${esc(pt.callout)}</div>`).join('')}
                 </div>`
              : ''
          }
          <div style="text-align:center;margin-top:12px;">
            <button class="em-btn em-btn-gold" style="padding:8px 24px;font-size:13.5px;font-weight:900;" data-act="dismiss-clash-popup">⚔️ 确认结果 · 进入实战画面 →</button>
          </div>
        </div>
      </div>
    `;
  }

  renderStageSendModal() {
    const m = this.pendingStageSendModal;
    if (!m || !this.sim) return '';
    const unsentCount = Math.max(1, this.sim.events.length - (this.sim.sentEventUpTo || 0));
    const startStage = Math.floor((this.sim.sentEventUpTo || 0) / 3) + 1;
    const endStage = Math.floor((this.sim.events.length - 1) / 3) + 1;
    const rangeLabel = startStage === endStage ? `第 ${endStage} 阶段（${unsentCount} 波决策）` : `第 ${startStage}–${endStage} 阶段（合并 ${unsentCount} 波决策）`;
    return `
      <div class="em-center-popup-mask">
        <div class="em-clash-modal" style="max-width:520px;">
          <div style="font-size:16px;font-weight:900;color:#ffd875;text-align:center;">🏁 ${esc(m.stageName)} 已打完！</div>
          <div style="font-size:12.5px;color:#e6d5b2;margin:10px 0 14px;line-height:1.6;text-align:center;">
            当前已累计未发送战报：<strong style="color:#7ce6ff;">${esc(rangeLabel)}</strong>（截至第 ${this.sim.minute} 分钟）。<br/>
            你可以现在发给正文 AI 细写完本阶段并停笔，也可以先攒着不发、等下一阶段或终局一起发！
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button class="em-btn em-btn-gold" style="padding:9px 14px;font-size:13px;font-weight:900;" data-act="stage-modal-send">📤 立刻发送给正文 AI（${esc(rangeLabel)}）</button>
            <button class="em-btn em-btn-blue" style="padding:8px 14px;font-size:12.5px;" data-act="stage-modal-save">📦 先攒着不发，继续打下一阶段（后续一起发）</button>
            <button class="em-btn" style="padding:7px 14px;font-size:12px;" data-act="stage-modal-shop">🛒 先打开装备商店买装备</button>
          </div>
        </div>
      </div>
    `;
  }

  renderMatchReport() {
    const sim = this.sim;
    const winTag = sim.teams[sim.winner].tag;
    const mvp = sim.mvp;
    const isBo2 = this.config.bo === 'BO2';
    const maxWins = this.config.bo === 'BO5' ? 3 : this.config.bo === 'BO3' ? 2 : isBo2 ? 2 : 1;
    const seriesOver = isBo2
      ? (this.series.scoreBlue + this.series.scoreRed >= 2)
      : (this.series.scoreBlue >= maxWins || this.series.scoreRed >= maxWins);
    const isBo2Draw = isBo2 && seriesOver && this.series.scoreBlue === 1 && this.series.scoreRed === 1;
    const mvpSplash = mvp?.champId ? `background-image:url('${SPLASH_CDN}${encodeURIComponent(mvp.champId)}_0.jpg')` : '';

    const loserSide = sim.winner === 'BLUE' ? 'RED' : 'BLUE';
    const loserPlayers = sim.teams[loserSide]?.players || [];
    if (!this.defeatGbConfig || this.defeatGbConfig.simSeed !== sim.seed) {
      const topLoser = [...loserPlayers].sort((a, b) => (b.ovr || 0) - (a.ovr || 0))[0];
      this.defeatGbConfig = {
        simSeed: sim.seed,
        enabled: String(this.ctx.genderBendMode || '').includes('战败'),
        targetIgn: topLoser?.ign || '',
        duration: 'temp',
      };
    }

    return `
      <div style="position:relative;padding:18px 20px;border:1.5px solid #dfc184;background-size:cover;background-position:center 20%;margin-bottom:10px;${mvpSplash}">
        <div style="position:relative;z-index:1;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:rgba(5,11,22,0.78);padding:12px 16px;">
          <div>
            <div style="font-size:20px;font-weight:900;color:#fff5dc;">🏆 ${esc(winTag)} 赢得第 ${this.series.gameNum} 局胜利！（${this.series.scoreBlue} : ${this.series.scoreRed}）${isBo2Draw ? ' · 🤝 BO2 战平（各积1分）' : ''}</div>
            ${mvp ? `<div style="font-size:13px;color:#ffd875;margin-top:4px;font-weight:700;">👑 本局 MVP：${esc(mvp.fullName)}（${esc(mvp.roleCn)} · ${esc(mvp.champName)}）｜KDA ${esc(mvp.kda)}｜伤占 ${mvp.dmgShare ?? 0}%｜视野 ${mvp.vision ?? 0}｜官方分 ${mvp.rating}</div>` : ''}
            ${sim.svp ? `<div style="font-size:12px;color:#93c5fd;margin-top:2px;font-weight:600;">🛡️ 败方 SVP：${esc(sim.svp.fullName)}（${esc(sim.svp.roleCn)} · ${esc(sim.svp.champName)}）｜KDA ${esc(sim.svp.kda)}｜视野 ${sim.svp.vision ?? 0}｜官方分 ${sim.svp.rating}</div>` : ''}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            ${!seriesOver ? `<button class="em-btn" style="border-color:#38bdf8;color:#7ce6ff;" data-act="open-series-sub-modal">🔄 局间换替补</button>` : ''}
            ${!seriesOver
              ? (sim.winner !== this.config.userSide
                ? `<span style="font-size:11.5px;color:#7ce6ff;font-weight:700;">败方选边权：</span>
                   <button class="em-btn em-btn-blue" data-act="next-game-side" data-side="BLUE">🟦 第 ${this.series.gameNum + 1} 局选蓝方</button>
                   <button class="em-btn" style="border-color:#ef4444;color:#fca5a5;" data-act="next-game-side" data-side="RED">🟥 第 ${this.series.gameNum + 1} 局选红方</button>`
                : `<button class="em-btn em-btn-blue" data-act="next-game">进入第 ${this.series.gameNum + 1} 局（败方AI选边 · 全局锁池）</button>`)
              : ''}
            <button class="em-btn" data-act="new-series">开启新系列赛</button>
          </div>
        </div>
      </div>
      <div class="em-center-stage">
        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;padding:7px 10px;border-radius:5px;border:1px solid rgba(236,72,153,0.35);background:rgba(236,72,153,0.08);font-size:12px;">
          <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;color:#fbcfe8;font-weight:800;">
            <input type="checkbox" id="em-defeat-gb-chk" ${this.defeatGbConfig.enabled ? 'checked' : ''} />
            ⚡ 本局触发战败性转惩罚
          </label>
          ${
            this.defeatGbConfig.enabled
              ? `<span style="color:#9ba7b8;">惩罚目标：</span>
                 <select id="em-defeat-gb-target" class="em-textarea" style="width:auto;padding:3px 8px;font-size:11.5px;">
                   ${loserPlayers.map((p) => `<option value="${esc(p.ign)}" ${p.ign === this.defeatGbConfig.targetIgn ? 'selected' : ''}>[${p.roleCn}] ${esc(p.ign)} (${esc(p.champName)})</option>`).join('')}
                 </select>
                 <span style="color:#9ba7b8;">期限：</span>
                 <select id="em-defeat-gb-duration" class="em-textarea" style="width:auto;padding:3px 8px;font-size:11.5px;">
                   <option value="temp" ${this.defeatGbConfig.duration === 'temp' ? 'selected' : ''}>限时契约（7天/复仇解除，防泛滥）</option>
                   <option value="permanent" ${this.defeatGbConfig.duration === 'permanent' ? 'selected' : ''}>长期性转（自动记入活资料库）</option>
                 </select>`
              : `<span style="color:#8d9aab;font-size:11px;">（不勾选则本局按原版性别正常结算，防止打久了变全员性转）</span>`
          }
        </div>
        <div style="display:flex;gap:8px;margin-bottom:8px;">
          <input type="text" id="em-match-extra" class="em-textarea" style="padding:6px 10px;" value="${esc(this.matchExtraNote)}" placeholder="可选：补充赛后采访、更衣室剧情或热搜词条" />
          <button class="em-btn" data-act="rebuild-match-report">刷新战报</button>
        </div>
        <textarea class="em-textarea" id="em-match-directive-box" rows="15" style="font-family:Consolas,monospace;line-height:1.55;">${esc(this.matchDirective)}</textarea>
        <div style="margin-top:10px;display:flex;justify-content:flex-end;gap:10px;">
          <button class="em-btn" data-act="copy-match-report">📋 一键复制赛后战报</button>
          <button class="em-btn em-btn-gold" data-act="send-match-report">🚀 一键发送赛后战报并同步变量</button>
        </div>
      </div>
    `;
  }

  bindEvents() {
    const shopSearch = this.shellEl.querySelector('#em-shop-search');
    if (shopSearch) {
      const applyShopSearch = (e) => {
        if (e.isComposing) return;
        this.shopSearchQuery = e.target.value;
        const pos = e.target.selectionStart;
        this.render();
        const el = this.shellEl.querySelector('#em-shop-search');
        if (el) { el.focus(); el.setSelectionRange(pos, pos); }
      };
      shopSearch.addEventListener('input', applyShopSearch);
      shopSearch.addEventListener('compositionend', applyShopSearch);
    }

    const gbChk = this.shellEl.querySelector('#em-defeat-gb-chk');
    if (gbChk) {
      gbChk.addEventListener('change', (e) => {
        if (!this.defeatGbConfig) return;
        this.defeatGbConfig.enabled = Boolean(e.target.checked);
        this.matchExtraNote = this.shellEl.querySelector('#em-match-extra')?.value || this.matchExtraNote;
        this.rebuildCurrentMatchDirective();
        this.render();
      });
    }
    const gbTarget = this.shellEl.querySelector('#em-defeat-gb-target');
    if (gbTarget) {
      gbTarget.addEventListener('change', (e) => {
        if (!this.defeatGbConfig) return;
        this.defeatGbConfig.targetIgn = e.target.value;
        this.rebuildCurrentMatchDirective();
        this.render();
      });
    }
    const gbDur = this.shellEl.querySelector('#em-defeat-gb-duration');
    if (gbDur) {
      gbDur.addEventListener('change', (e) => {
        if (!this.defeatGbConfig) return;
        this.defeatGbConfig.duration = e.target.value;
        this.rebuildCurrentMatchDirective();
        this.render();
      });
    }

    this.shellEl.querySelectorAll('[data-cfg]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const key = el.getAttribute('data-cfg');
        let val = e.target.value;
        if (key === 'fearless') val = val === 'true';
        if (key === 'userSide' && val !== this.config.userSide) {
          // 切换主角阵营（蓝/红方）时同步互换两队选边，手动改名的角色随战队自动换边，绝不顶掉对手同位置！
          const prevBlue = this.config.blueTeamTag;
          this.config.blueTeamTag = this.config.redTeamTag;
          this.config.redTeamTag = prevBlue;
          swapSideRosterOverrides(this.customRosterOverrides);
        }
        this.config[key] = val;
        if (key === 'blueTeamTag' || key === 'redTeamTag' || key === 'seasonId') {
          this.activeEraPlayerMatch = null;
        }
        if (key === 'bo') this.series.bo = val;
        if (key === 'blueTeamTag' || key === 'redTeamTag') {
          const side = key === 'blueTeamTag' ? 'BLUE' : 'RED';
          delete this.customRosterOverrides[`SIDE:${side}`];
          const eraClub = this.eraWorld?.clubs?.[val];
          if (eraClub) {
            const ovKey = resolveRosterOverrideKey(side, val, this.config.blueTeamTag, this.config.redTeamTag);
            this.customRosterOverrides[ovKey] = {};
            for (const r of ROLES) {
              const p = this.eraWorld.players?.[eraClub.roster?.[r]];
              if (p?.id) this.customRosterOverrides[ovKey][r] = p.id;
            }
          }
        }
        if (key === 'date') {
          const s = this.seasons[this.config.seasonId];
          const fmt = resolveMatchFormat({
            seasonId: this.config.seasonId,
            date: val,
            region: this.ctx?.region || 'LPL',
            seasonName: s?.name || this.config.seasonId,
          });
          this.config.tournament = fmt.tournament;
          this.config.bo = fmt.bo;
          this.config.fearless = fmt.fearless;
          this.series.bo = fmt.bo;
        }
        if (key === 'seasonId') {
          this.customRosterOverrides = {};
          const s = this.seasons[val];
          if (s) {
            this.config.date = s.year === 2025 ? '2025-01-12' : `${s.year}-03-15`;
            const fmt = resolveMatchFormat({
              seasonId: val,
              date: this.config.date,
              region: this.ctx?.region || 'LPL',
              seasonName: s.name,
            });
            this.config.tournament = fmt.tournament;
            this.config.bo = fmt.bo;
            this.config.fearless = fmt.fearless;
            this.series.bo = fmt.bo;
            if (s.teams?.length >= 2) {
              this.config.blueTeamTag = s.teams[0].tag;
              this.config.redTeamTag = s.teams[1].tag;
            }
          }
        }
        this.render();
      });
    });

    this.shellEl.querySelectorAll('[data-roster-side]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const side = el.getAttribute('data-roster-side');
        const teamTag = el.getAttribute('data-roster-team');
        const role = el.getAttribute('data-roster-role');
        const v = String(e.target.value || '').trim();
        if (side && role) {
          const overrideKey = resolveRosterOverrideKey(side, teamTag, this.config.blueTeamTag, this.config.redTeamTag);
          if (!this.customRosterOverrides[overrideKey]) this.customRosterOverrides[overrideKey] = {};
          if (v) this.customRosterOverrides[overrideKey][role] = v;
          else delete this.customRosterOverrides[overrideKey][role];
          this.render();
        }
      });
    });

    this.shellEl.querySelectorAll('[data-classic-slot]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const field = el.getAttribute('data-classic-slot');
        const role = this.activeLoadoutRole || this.config.userRole;
        const lo = this.loadouts[this.bp.userSide][role];
        if (lo?.classic) lo.classic[field] = e.target.value;
        soundEngine.playClick();
      });
    });

    const searchInput = this.shellEl.querySelector('#em-champ-search');
    if (searchInput) {
      const applyChampSearch = (e) => {
        if (e.isComposing) return;
        this.searchQuery = e.target.value;
        const pos = e.target.selectionStart;
        this.render();
        const nextInput = this.shellEl.querySelector('#em-champ-search');
        if (nextInput) { nextInput.focus(); nextInput.setSelectionRange(pos, pos); }
      };
      searchInput.addEventListener('input', applyChampSearch);
      searchInput.addEventListener('compositionend', applyChampSearch);
    }

    const dbSearchInput = this.shellEl.querySelector('#em-db-search');
    if (dbSearchInput) {
      const applyDbSearch = (e) => {
        if (e.isComposing) return;
        this.dbSearch = e.target.value;
        this.dbListScrollTop = 0;
        this._scrollPositions['db-list'] = 0;
        const pos = e.target.selectionStart;
        this.render();
        const nextDb = this.shellEl.querySelector('#em-db-search');
        if (nextDb) { nextDb.focus(); nextDb.setSelectionRange(pos, pos); }
      };
      dbSearchInput.addEventListener('input', applyDbSearch);
      dbSearchInput.addEventListener('compositionend', applyDbSearch);
    }

    // 点击任意带真实照片的人物头像 -> 打开高清放大灯箱
    this.shellEl.querySelectorAll('[data-avatar-zoom-url]').forEach((avEl) => {
      avEl.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const url = avEl.getAttribute('data-avatar-zoom-url');
        const name = avEl.getAttribute('data-avatar-zoom-name') || '';
        if (url) {
          this.zoomedAvatar = { url, name };
          soundEngine.playClick();
          this.render();
        }
      });
    });

    // V3.0 年代沙盒开档表单 + 休赛期搜索 + 局间休息室表单绑定
    this.shellEl.querySelectorAll('[data-era-draft]').forEach((el) => {
      const evName = el.tagName === 'INPUT' ? 'input' : 'change';
      el.addEventListener(evName, (e) => {
        const field = el.getAttribute('data-era-draft');
        if (!this.eraSetupDraft) {
          this.eraSetupDraft = {
            mode: this.terminalIdentity === 'coach' ? 'coach' : 'player',
            startSeason: this.config?.seasonId || 'S15',
            worldlineMode: 'free',
            clubTag: this.config?.blueTeamTag || 'BLG',
            userName: this.ctx?.ign || '主教练',
          };
        }
        this.eraSetupDraft[field] = e.target.value;
        if (field === 'startSeason' || field === 'region') {
          const sVal = this.eraSetupDraft.startSeason || 'S15';
          const rVal = this.eraSetupDraft.region === 'LCK' ? 'LCK' : 'LPL';
          const teams = getPlayableClubsForSeasonRegion(sVal, rVal, this.seasons, this.regionalEraClubs, this.esportsDb);
          this.eraSetupDraft.clubTag = teams[0]?.tag || '';
          this.render();
        } else if (field === 'mode' || field === 'coachRoleOrigin' || field === 'capitalBackground') {
          this.render();
        }
      });
    });

    this.shellEl.querySelectorAll('[data-era-draft-bool]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const field = el.getAttribute('data-era-draft-bool');
        if (!this.eraSetupDraft) this.eraSetupDraft = {};
        this.eraSetupDraft[field] = Boolean(e.target.checked);
      });
    });

    this.shellEl.querySelectorAll('[data-cc-draft]').forEach((el) => {
      const handler = (e) => {
        const field = el.getAttribute('data-cc-draft');
        if (!this.customClubDraft) {
          this.customClubDraft = {
            name: '星耀电竞俱乐部', tag: 'STAR', region: this.eraWorld?.meta?.userRegion || 'LPL',
            city: '上海', primaryColor: '#f59e0b', secondaryColor: '#38bdf8', crestId: 'dragon',
            entryMode: 'replace', replaceTag: '', inheritRoster: false,
          };
        }
        this.customClubDraft[field] = field === 'inheritRoster' ? e.target.value === '1' : e.target.value;
        if (field === 'entryMode' || field === 'region') this.render();
      };
      el.addEventListener(el.tagName === 'INPUT' && el.type === 'text' ? 'input' : 'change', handler);
    });

    const batchCountSel = this.shellEl.querySelector('#em-batch-sim-count');
    if (batchCountSel) {
      batchCountSel.addEventListener('change', (e) => {
        this.batchSimCount = Number(e.target.value) || 3;
      });
    }
    const batchStopChk = this.shellEl.querySelector('#em-batch-sim-stop-key');
    if (batchStopChk) {
      batchStopChk.addEventListener('change', (e) => {
        this.batchSimStopOnKey = Boolean(e.target.checked);
      });
    }

    this.shellEl.querySelectorAll('[data-growth-focus]').forEach((el) => {
      el.addEventListener('change', (e) => {
        if (!this.eraWorld) return;
        const target = el.getAttribute('data-growth-focus');
        const res = setIdentityGrowthFocus(this.eraWorld, { target, focusAttr: e.target.value });
        if (res.ok) {
          this.persistEraWorld();
          this.toast(`🎯 已切换周专注打磨方向为「${res.label}」（连续递减已重置）`);
          this.render();
        }
      });
    });

    const academyRoleSel = this.shellEl.querySelector('#em-academy-scout-role');
    if (academyRoleSel) {
      academyRoleSel.addEventListener('change', (e) => {
        this.academyScoutRole = e.target.value || 'TOP';
      });
    }

    const coachMarketSearch = this.shellEl.querySelector('#em-coach-market-search');
    if (coachMarketSearch) {
      const applyCoachSearch = (e) => {
        if (e.isComposing) return;
        this.coachMarketQuery = e.target.value;
        const pos = e.target.selectionStart;
        this.render();
        const nextEl = this.shellEl.querySelector('#em-coach-market-search');
        if (nextEl) { nextEl.focus(); nextEl.setSelectionRange(pos, pos); }
      };
      coachMarketSearch.addEventListener('input', applyCoachSearch);
      coachMarketSearch.addEventListener('compositionend', applyCoachSearch);
    }

    this.shellEl.querySelectorAll('[data-locker-field]').forEach((el) => {
      el.addEventListener('change', (e) => {
        if (!this.coachMatchSession?.lockerDraft) return;
        this.coachMatchSession.lockerDraft[el.getAttribute('data-locker-field')] = e.target.value;
      });
    });

    const themeSel = this.shellEl.querySelector('#em-theme-lock-select');
    if (themeSel) {
      themeSel.addEventListener('change', (e) => {
        this.lockedThemeCode = e.target.value || '';
        try { localStorage.setItem('em_v3_locked_theme_v1', this.lockedThemeCode); } catch (_) {}
        const t = resolveActiveTerminalTheme(this);
        this.toast(`🎨 终端皮肤已切换为：${t.name}`);
        this.render();
      });
    }

    const offSearch = this.shellEl.querySelector('#em-offseason-search');
    if (offSearch) {
      const applyOffSearch = (e) => {
        if (e.isComposing) return;
        if (!this.offseasonDraft) this.offseasonDraft = { signKeys: [], releaseKeys: [], search: '', result: null, directive: '' };
        this.offseasonDraft.search = e.target.value;
        const pos = e.target.selectionStart;
        this.render();
        const nextEl = this.shellEl.querySelector('#em-offseason-search');
        if (nextEl) { nextEl.focus(); nextEl.setSelectionRange(pos, pos); }
      };
      offSearch.addEventListener('input', applyOffSearch);
      offSearch.addEventListener('compositionend', applyOffSearch);
    }

    const faSearch = this.shellEl.querySelector('#em-fa-search');
    if (faSearch) {
      const applyFaSearch = (e) => {
        if (e.isComposing) return;
        this.faSearch = e.target.value;
        this._scrollPositions['fa-list'] = 0;
        const pos = e.target.selectionStart;
        this.render();
        const nextEl = this.shellEl.querySelector('#em-fa-search');
        if (nextEl) { nextEl.focus(); nextEl.setSelectionRange(pos, pos); }
      };
      faSearch.addEventListener('input', applyFaSearch);
      faSearch.addEventListener('compositionend', applyFaSearch);
    }

    const retSearch = this.shellEl.querySelector('#em-ret-search');
    if (retSearch) {
      const applyRetSearch = (e) => {
        if (e.isComposing) return;
        this.retiredSearch = e.target.value;
        this._scrollPositions['ret-list'] = 0;
        const pos = e.target.selectionStart;
        this.render();
        const nextEl = this.shellEl.querySelector('#em-ret-search');
        if (nextEl) { nextEl.focus(); nextEl.setSelectionRange(pos, pos); }
      };
      retSearch.addEventListener('input', applyRetSearch);
      retSearch.addEventListener('compositionend', applyRetSearch);
    }

    this.shellEl.querySelectorAll('[data-sub-quick-side]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const val = String(e.target.value || '');
        if (!val) return;
        const [subIgn, subOvr] = val.split('|');
        const side = sel.getAttribute('data-sub-quick-side');
        const role = sel.getAttribute('data-sub-quick-role');
        const ignEl = this.shellEl.querySelector(`[data-sub-side="${side}"][data-sub-role="${role}"][data-sub-field="ign"]`);
        const ovrEl = this.shellEl.querySelector(`[data-sub-side="${side}"][data-sub-role="${role}"][data-sub-field="ovr"]`);
        if (ignEl && subIgn) ignEl.value = subIgn;
        if (ovrEl && subOvr) ovrEl.value = subOvr;
      });
    });

    this.shellEl.querySelectorAll('[data-act]').forEach((el) => {
      el.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const act = el.getAttribute('data-act');
        try {
        if (act === 'close') return this.close();
        if (act === 'phone-tab') {
          this.phoneSubTab = el.getAttribute('data-sub') || 'profile';
          this.selectedSocialPersonIdx = null;
          this.activeNavTab = 'TERMINAL';
          this._scrollPositions['main-body'] = 0;
          this._scrollPositions['phone-scroll'] = 0;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'close-avatar-zoom') {
          this.zoomedAvatar = null;
          return this.render();
        }
        if (act === 'upload-person-avatar') {
          this.pendingAvatarUploadPerson = el.getAttribute('data-person') || '';
          if (this.pendingAvatarUploadPerson) this.avatarUploadInput?.click();
          return;
        }
        if (act === 'social-open-detail') {
          this.selectedSocialPersonIdx = Number(el.getAttribute('data-idx'));
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'social-close-detail') {
          this.selectedSocialPersonIdx = null;
          return this.render();
        }
        if (act === 'chron-filter') {
          this.chronicleFilter = el.getAttribute('data-f') || 'ALL';
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'coach-send-single-game-report' && this.coachMatchSession && this.eraWorld) {
          const cm = this.coachMatchSession;
          const activeCoach = resolveActiveClubCoach(this.eraWorld);
          const d = cm.lockerDraft || {};
          const spObj = LOCKER_ROOM_SPEECHES?.[d.speechId];
          const lockerPreview = activeCoach.isVipBox
            ? `在任主教练「${activeCoach.name}」正在休息室复盘并布置第 ${cm.gameNum + 1} 局 BP 与战术调整`
            : [
                d.subBenchKey ? `局间换人：派上替补 ${this.eraWorld.players?.[d.subBenchKey]?.id || ''}` : '维持原首发五虎',
                spObj ? `复盘喊话：${spObj.label}（${spObj.quote}）` : '',
                `下局战术：${COACH_EARLY_PLANS[d.earlyPlan]?.label || ''} + ${COACH_FIGHT_PLANS[d.fightPlan]?.label || ''}`,
              ].filter(Boolean).join('；');
          const singleDir = compileCoachSingleGameDirective({
            world: this.eraWorld,
            match: cm.match,
            gameNum: cm.gameNum,
            scoreBlue: cm.scoreBlue,
            scoreRed: cm.scoreRed,
            gameBrief: cm.lastGameBrief || '',
            bpSummary: cm.bpSummaries[cm.bpSummaries.length - 1] || '',
            coachDuelSummary: (cm.coachDuelSummaries || [])[cm.coachDuelSummaries.length - 1] || '',
            lockerActionText: lockerPreview,
            isScrim: Boolean(cm.isScrim || cm.match?.isScrim),
            promptStyle: this.reportPromptStyle || 'realistic',
          });
          const res = await sendDirectiveToSillyTavern(singleDir, null);
          this.toast(res.ok ? `📤 已发送第 ${cm.gameNum} 局与局间休息室战报给酒馆 AI！` : res.message);
          if (res.ok) this.close();
          return;
        }
        if (act === 'toggle-shell-mode') {
          this.shellMode = this.shellMode === 'PHONE' ? 'WIDE' : 'PHONE';
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'back-to-phone') {
          this.coachBpMode = false;
          this.activeNavTab = 'TERMINAL';
          this.shellMode = 'PHONE';
          this.showDbPanel = false;
          this.showSettingsMenu = false;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'open-scrim-modal') {
          this.showScrimModal = true;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'close-scrim-modal') {
          this.showScrimModal = false;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'confirm-start-scrim') {
          const opp = this.shellEl.querySelector('#em-scrim-opp')?.value || '';
          const bo = this.shellEl.querySelector('#em-scrim-bo')?.value || 'BO3';
          const side = this.shellEl.querySelector('#em-scrim-side')?.value || 'BLUE';
          soundEngine.playClick();
          this.startScrimMatch({ opponentTag: opp, bo, userSide: side });
          return;
        }
        if (act === 'resume-active-match') {
          this.activeNavTab = 'MATCH';
          this.shellMode = 'WIDE';
          this.showDbPanel = false;
          this.showSettingsMenu = false;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'abandon-active-match') {
          soundEngine.playClick();
          return this.abandonActiveMatch();
        }
        if (act === 'toggle-prompt-style') {
          this.reportPromptStyle = this.reportPromptStyle === 'meme' ? 'realistic' : 'meme';
          try { localStorage.setItem('em_report_prompt_style_v1', this.reportPromptStyle); } catch (_) {}
          this.toast(this.reportPromptStyle === 'realistic' ? '🎬 已切为【写实赛场风】：战报自动去游戏化/去梗词条污染' : '🔥 已切为【高燃玩梗风】：战报保留选手特性与招式词条');
          return this.render();
        }
        if (act === 'open-match-wide') {
          if (this.hasActiveInProgressMatch() && !this.coachMatchSession) {
            this.activeNavTab = 'MATCH';
            this.shellMode = 'WIDE';
            this.showDbPanel = false;
            this.showSettingsMenu = false;
            soundEngine.playClick();
            return this.render();
          }
          this.coachBpMode = false;
          this.coachMatchSession = null;
          if (this.eraWorld) {
            if (!this.guardCanStartMatch({ checkStorySync: true })) return;
            this.syncPlayerMatchFromEraWorld();
          }
          this.activeNavTab = 'MATCH';
          this.shellMode = 'WIDE';
          this.showDbPanel = false;
          this.showSettingsMenu = false;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'open-db-wide') {
          this.shellMode = 'WIDE';
          this.showDbPanel = true;
          this.showSettingsMenu = false;
          this.refreshLiveDbInjection();
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'nav-tab') {
          const nextTab = el.getAttribute('data-tab') || 'TERMINAL';
          if (nextTab !== 'MATCH') this.coachBpMode = false;
          if (nextTab === 'MATCH' && this.eraWorld && !this.coachMatchSession && !this.hasActiveInProgressMatch()) {
            if (!this.guardCanStartMatch({ checkStorySync: true })) return;
            if (resolveMatchDayControlMode(this.eraWorld) !== 'player_micro') {
              const nextM = this.activeCoachMatch || this.eraWorld.schedule?.find((m) => !m.played && m.isUserMatch);
              if (nextM) {
                this.activeCoachMatch = nextM;
                this.showSettingsMenu = false;
                this.showDbPanel = false;
                soundEngine.playClick();
                return this.startCoachMatchSession(nextM);
              }
            } else {
              this.syncPlayerMatchFromEraWorld();
            }
          }
          this.activeNavTab = nextTab;
          if (nextTab === 'MATCH' || nextTab === 'LEAGUE') this.shellMode = 'WIDE';
          this.showSettingsMenu = false;
          this.showDbPanel = false;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'coach-promote-interim' && this.eraWorld) {
          const pr = promoteInterimCoachToPermanent(this.eraWorld);
          if (!pr.ok) {
            this.toast(`🔒 ${pr.message || '尚未达到转正条件'}`);
            return this.render();
          }
          grantIdentityHonorGrowth(this.eraWorld, { target: 'coach', honorType: 'interim_promoted' });
          this.persistEraWorld();
          this.refreshLiveDbInjection();
          const dir = compileCareerTransitionDirective({
            world: this.eraWorld,
            transitionType: 'INTERIM_PROMOTED',
            detail: `${this.eraWorld.meta.userName} 通过代理考核，正式转正出任 ${pr.clubTag} 主教练！`,
          });
          const sendRes = await sendDirectiveToSillyTavern(dir, {
            identityLabel: '战队主教练',
            personalWealth: this.eraWorld.userCareer?.personalWealth,
            coachPatch: {
              岗位职级: '正式主教练',
              是否代理: false,
              执教声望: this.eraWorld.userCoach.reputation,
              管理层信任: this.eraWorld.userCoach.boardTrust,
            },
          });
          this.toast(sendRes.ok ? '🎉 正式转正！已同步 MVU 并发送转正官宣剧情给酒馆 AI！' : '🎉 已正式转正为正式主教练（获得 40 万奖金并解锁休赛期引援心愿单）！');
          return this.render();
        }
        if (act === 'career-retire-to-coach') {
          const targetOrigin = this.shellEl.querySelector('#em-retire-origin')?.value || 'assistant_coach';
          const clubTag = this.shellEl.querySelector('#em-retire-club')?.value || this.eraWorld?.meta?.userClubTag || this.ctx?.teamTag || 'BLG';
          if (!this.eraWorld) {
            this.eraWorld = createEraWorld({
              startSeason: this.ctx?.seasonId || this.config?.seasonId || 'S15',
              mode: 'player',
              worldlineMode: 'free',
              userClubTag: this.ctx?.teamTag || clubTag,
              userName: this.ctx?.ign || 'Starlight',
              seasons: this.seasons,
              db: this.esportsDb,
              milestones: this.eraMilestones,
              rookieClasses: this.rookieClasses,
              regionalEraClubs: this.regionalEraClubs,
              seed: Date.now() & 0xfffffff,
            });
          }
          const tr = transitionPlayerToCoach(this.eraWorld, {
            targetOrigin,
            clubTag,
            playerAbility: this.ctx?.ability || null,
          });
          if (tr.ok) {
            this.terminalIdentity = 'coach';
            this.phoneSubTab = 'profile';
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            const dir = compileCareerTransitionDirective({
              world: this.eraWorld,
              transitionType: 'RETIRE_TO_COACH',
              detail: `正式退役转型加盟 ${tr.clubTag} 出任 ${tr.jobTitle}！`,
            });
            const ca = tr.attributes || {};
            const sendRes = await sendDirectiveToSillyTavern(dir, {
              identityLabel: '战队主教练',
              personalWealth: this.eraWorld.userCareer?.personalWealth,
              coachPatch: {
                岗位职级: tr.jobTitle,
                是否代理: Boolean(this.eraWorld.userCoach?.isInterim),
                BP博弈: ca.draft,
                战术运营: ca.macro,
                临场应变: ca.adapt,
                更衣室掌控: ca.morale,
                眼光识才: ca.scouting,
                公关抗压: ca.composure,
                执教声望: this.eraWorld.userCoach.reputation,
                管理层信任: this.eraWorld.userCoach.boardTrust,
              },
            });
            this.toast(sendRes.ok ? `🔄 退役转型成功！已就任 ${tr.clubTag} ${tr.jobTitle} 并同步剧情给 AI！` : `🔄 已完成退役转型：就任 ${tr.clubTag} ${tr.jobTitle}！`);
          }
          return this.render();
        }
        if (act === 'toggle-settings-menu') {
          this.showSettingsMenu = !this.showSettingsMenu;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'league-region') {
          this.leagueRegionTab = el.getAttribute('data-region') || 'LPL';
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'league-sub') {
          this.leagueSubTab = el.getAttribute('data-sub') || 'standings';
          this._scrollPositions['main-body'] = 0;
          this._scrollPositions['phone-scroll'] = 0;
          this._scrollPositions['fa-list'] = 0;
          this._scrollPositions['ret-list'] = 0;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'fa-role') {
          this.faRoleFilter = el.getAttribute('data-role') || 'ALL';
          this._scrollPositions['fa-list'] = 0;
          this._scrollPositions['ret-list'] = 0;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'fa-nat') {
          this.faNatFilter = el.getAttribute('data-nat') || 'ALL';
          this._scrollPositions['fa-list'] = 0;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'club-demote-starter' && this.eraWorld) {
          const lane = el.getAttribute('data-lane');
          const perms = getIdentityPermissions(this.eraWorld);
          const club = this.eraWorld.clubs?.[this.eraWorld.meta.userClubTag];
          const targetP = club ? this.eraWorld.players?.[club.roster?.[lane]] : null;
          if (!perms.canManageRosterAndTactics && !targetP?.isUserConcurrentPlayer) {
            return this.toast(`🔒 ${perms.locks?.rosterEdit || '无权调整首发阵容'}`);
          }
          const res = demoteClubStarterToBench(this.eraWorld, this.eraWorld.meta.userClubTag, lane);
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            soundEngine.playClick();
            this.toast(`🪑 已将 ${res.demoted} 下放替补席，空出 ${ROLE_CN[lane] || lane} 首发位！`);
          }
          return this.render();
        }
        if (act === 'fa-sort') {
          this.faSort = el.getAttribute('data-sort') || 'ovr';
          this._scrollPositions['fa-list'] = 0;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'inspect-club') {
          const tag = el.getAttribute('data-club') || '';
          if (tag && this.eraWorld?.clubs?.[tag]) {
            this.inspectedClubTag = tag;
            this._scrollPositions['club-modal'] = 0;
            soundEngine.playClick();
            return this.render();
          }
          return;
        }
        if (act === 'close-club-modal') {
          this.inspectedClubTag = null;
          return this.render();
        }
        if (act === 'wishlist-quick-add') {
          if (this.eraWorld && !getIdentityPermissions(this.eraWorld).canSubmitWishlist) {
            return this.toast(`🔒 ${getIdentityPermissions(this.eraWorld).locks?.wishlist || '仅正式主教练可递交休赛期引援心愿单'}`);
          }
          const k = el.getAttribute('data-key');
          if (!k) return;
          if (!this.offseasonDraft) this.offseasonDraft = { signKeys: [], releaseKeys: [], search: '', result: null, directive: '' };
          const arr = this.offseasonDraft.signKeys;
          const idx = arr.indexOf(k);
          if (idx >= 0) {
            arr.splice(idx, 1);
            this.toast('已从休赛期引援心愿单移出');
          } else if (arr.length < 3) {
            arr.push(k);
            this.toast(`⭐ 已加入休赛期引援心愿单（${arr.length}/3）`);
          } else {
            this.toast('休赛期引援心愿单最多同时放 3 人，可先取消 1 人再加');
          }
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'legend-invite-comeback' && this.eraWorld) {
          const k = el.getAttribute('data-key');
          const legends = getRetiredLegendsForWorld(this.eraWorld, this.esportsDb);
          const lg = legends.find((x) => x.key === k);
          if (!lg) return;
          const dir = compileLegendComebackDirective({ world: this.eraWorld, legend: lg });
          const res = await sendDirectiveToSillyTavern(dir, null);
          this.toast(res.ok ? `💬 已发送「劝说 ${lg.id} 复出试训」剧情给酒馆 AI！谈成后可点「🔄 确认复出进自由市场」` : res.message);
          if (res.ok) this.close();
          return;
        }
        if (act === 'legend-confirm-comeback' && this.eraWorld) {
          const k = el.getAttribute('data-key');
          const legends = getRetiredLegendsForWorld(this.eraWorld, this.esportsDb);
          const lg = legends.find((x) => x.key === k);
          if (!lg) return;
          const res = unretireLegendToFreeAgency(this.eraWorld, lg);
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            this.leagueSubTab = 'free_agents';
            this.faSearch = lg.id;
            soundEngine.playClick();
            this.toast(`🔥 ${lg.id} 已正式宣布复出（初始 OVR ${res.player.ovr}），已进入自由市场！`);
            return this.render();
          }
          return;
        }
        if (act === 'refresh-live-ctx') {
          this.ctx = readProtagonistContext();
          const needForce = !this.eraWorld || (
            this.ctx?.fromLiveCard &&
            String(this.ctx.clubInfo?.战队层级 || '').includes('自建') &&
            this.eraWorld.meta?.userClubTag !== String(this.ctx.teamTag || '').toUpperCase()
          );
          const synced = this.autoHydrateEraWorldFromOpeningOrMvu(needForce);
          this.refreshLiveDbInjection();
          this.toast(synced?.ok ? `✅ 已从角色卡同步动态世界：${synced.season} ${synced.clubTag}！` : '✅ 已同步角色卡最新 MVU 变量！');
          return this.render();
        }
        if (act === 'music-toggle') { this.musicPlayer.toggle(() => this.render()); return this.render(); }
        if (act === 'music-prev') { this.musicPlayer.prev(() => this.render()); return this.render(); }
        if (act === 'music-next') { this.musicPlayer.next(() => this.render()); return this.render(); }
        if (act === 'music-loop') { this.musicPlayer.cycleLoopMode(); return this.render(); }
        if (act === 'music-pick') { this.musicPlayer.playIndex(Number(el.getAttribute('data-idx')) || 0, () => this.render()); return this.render(); }

        // V3.0 年代沙盒与存档
        if (act === 'era-open-wizard') {
          this.showSettingsMenu = false;
          this.activeNavTab = 'TERMINAL';
          if (this.terminalIdentity === 'manager') this.terminalIdentity = 'coach';
          this.showEraWizard = true;
          this.eraSetupDraft = this.eraSetupDraft || {
            mode: this.terminalIdentity === 'coach' ? 'coach' : 'player',
            startSeason: this.eraWorld?.meta?.currentSeason || this.config?.seasonId || 'S15',
            worldlineMode: this.eraWorld?.meta?.worldlineMode || 'free',
            clubTag: this.eraWorld?.meta?.userClubTag || this.config?.blueTeamTag || 'BLG',
            userName: this.ctx?.ign || '主教练',
          };
          return this.render();
        }
        if (act === 'era-close-wizard') { this.showEraWizard = false; return this.render(); }
        if (act === 'era-create-world') {
          const modeVal = this.shellEl.querySelector('#em-era-mode')?.value || this.eraSetupDraft?.mode || 'coach';
          const coachRoleOrigin = this.shellEl.querySelector('#em-era-coach-origin')?.value || this.eraSetupDraft?.coachRoleOrigin || 'analyst';
          const familyBackground = this.shellEl.querySelector('#em-era-family')?.value || this.eraSetupDraft?.familyBackground || 'ordinary';
          const capitalBackground = this.shellEl.querySelector('#em-era-capital')?.value || this.eraSetupDraft?.capitalBackground || 'industrial';
          const capPolicy = this.shellEl.querySelector('#em-era-cappolicy')?.value || this.eraSetupDraft?.capPolicy || 'auto';
          const concurrentCoach = Boolean(this.eraSetupDraft?.concurrentCoach);
          const concurrentPlayer = Boolean(this.eraSetupDraft?.concurrentPlayer);
          const startSeason = this.shellEl.querySelector('#em-era-season')?.value || this.eraSetupDraft?.startSeason || 'S15';
          const clubTag = this.shellEl.querySelector('#em-era-club')?.value || this.eraSetupDraft?.clubTag || 'BLG';
          const worldlineMode = this.shellEl.querySelector('#em-era-worldline')?.value || this.eraSetupDraft?.worldlineMode || 'free';
          const userName = (this.shellEl.querySelector('#em-era-name')?.value || this.eraSetupDraft?.userName || '主教练').trim();
          const originDef = COACH_ROLE_ORIGINS[coachRoleOrigin] || COACH_ROLE_ORIGINS.head_coach;
          const liveCi = this.ctx?.coachInfo || {};
          const parseList = (v) => String(v || '').split(/[、,，/]+/).map((s) => s.trim()).filter((s) => s && s !== '暂无');
          const coachAttributes = {
            draft: Number(liveCi.BP博弈) || (74 + (originDef.bonuses.draft || 0)),
            macro: Number(liveCi.战术运营) || (74 + (originDef.bonuses.macro || 0)),
            adapt: Number(liveCi.临场应变) || (73 + (originDef.bonuses.adapt || 0)),
            morale: Number(liveCi.更衣室掌控) || (73 + (originDef.bonuses.morale || 0)),
            scouting: Number(liveCi.眼光识才) || (72 + (originDef.bonuses.scouting || 0)),
            composure: Number(liveCi.公关抗压) || (73 + (originDef.bonuses.composure || 0)),
          };
          const coachAdvantages = parseList(liveCi.优势特质);
          const coachWeaknesses = parseList(liveCi.弱点词条);
          this.eraWorld = createEraWorld({
            startSeason,
            mode: modeVal,
            worldlineMode,
            userClubTag: clubTag,
            userName,
            coachRoleOrigin,
            coachAttributes,
            coachAdvantages,
            coachWeaknesses,
            familyBackground,
            seasons: this.seasons,
            db: this.esportsDb,
            milestones: this.eraMilestones,
            rookieClasses: this.rookieClasses,
            regionalEraClubs: this.regionalEraClubs,
            seed: Date.now() & 0xfffffff,
          });
          if (modeVal === 'owner' || modeVal === 'gm') {
            initOwnerWorldState(this.eraWorld, {
              identityType: modeVal,
              capitalBackground,
              capPolicy,
              concurrentCoach,
              concurrentPlayer,
              db: this.esportsDb,
            });
          } else if (modeVal === 'coach' && concurrentPlayer) {
            toggleUserHat(this.eraWorld, 'player', true, { ign: userName, role: 'MID', ovr: 83, putInStarter: false });
          }
          this.terminalIdentity = modeVal === 'coach' ? 'coach' : (modeVal === 'owner' || modeVal === 'gm') ? modeVal : 'player';
          this.phoneSubTab = 'profile';
          this.showEraWizard = false;
          this.resetEraSessionUiState();
          this.lastAdvanceHighlights = [];
          this.persistEraWorld();
          this.refreshLiveDbInjection();
          const t = resolveActiveTerminalTheme(this);
          this.toast(`🚀 已载入 ${this.eraWorld.meta.currentYear}（${startSeason}）· ${clubTag}，皮肤切换为「${t.name}」！`);
          return this.render();
        }
        if (act === 'era-export-json') return this.exportEraWorldJson();
        if (act === 'era-import-json-trigger') { this.eraJsonInput?.click(); return; }

        // ====== V3.0 完全体：老板 / 经理模式 + 多帽兼任 + 30 秒建队全部交互 ======
        if (act === 'owner-toggle-hat' && this.eraWorld) {
          const hat = el.getAttribute('data-hat');
          const val = el.getAttribute('data-val') === '1';
          const res = toggleUserHat(this.eraWorld, hat, val, {
            ign: this.eraWorld.meta.userName,
            role: this.eraWorld.meta.userProfile?.concurrentPlayerRole || this.ctx?.role || 'MID',
            ovr: this.eraWorld.meta.userProfile?.concurrentPlayerOvr || this.ctx?.playerEvalOvr || 83,
          });
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            soundEngine.playClick();
            this.toast(
              hat === 'coach'
                ? (val ? '📋 已开启兼任主教练！BP、战术板与局间休息室已解锁' : '👔 已卸任兼任主教练，切回 VIP 包厢观战')
                : (val ? '🎮 已注册兼任职业选手！排入首发 5 人后可亲自登台手操' : '已退出兼任选手名单')
            );
          } else {
            this.toast(`⚠️ ${res.message || '操作失败'}`);
          }
          return this.render();
        }
        if (act === 'owner-update-concurrent-player' && this.eraWorld) {
          const userP = this.eraWorld.players?.[this.eraWorld.meta.userPlayerKey || '__user_player__'];
          const club = this.eraWorld.clubs?.[this.eraWorld.meta.userClubTag];
          const curStarterLane = club ? ROLES.find((r) => club.roster?.[r] === (this.eraWorld.meta.userPlayerKey || '__user_player__')) : null;
          const role = curStarterLane || userP?.role || this.ctx?.role || 'MID';
          const ovr = userP?.ovr ?? this.ctx?.playerEvalOvr ?? null;
          const putInStarter = el.getAttribute('data-starter') === '1';
          const res = registerUserAsPlayerOnRoster(this.eraWorld, {
            ign: userP?.id || this.eraWorld.meta.userName,
            role,
            ovr,
            putInStarter,
          });
          if (res.ok) {
            if (!putInStarter) this.activeEraPlayerMatch = null;
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            soundEngine.playClick();
            const emptyTip = res.vacatedLaneEmpty ? `（注意：${ROLE_CN[role]}暂无替补顶替，请到战队页补人）` : '';
            this.toast(putInStarter ? `⚔️ 已将自己排入 [${ROLE_CN[role]}] 首发！下场将亲自上台打操作` : `🪑 已退回替补席，下场切回台下观战${emptyTip}`);
          }
          return this.render();
        }
        if (act === 'owner-go-free-market') {
          this.phoneSubTab = 'league';
          this.leagueSubTab = 'free_agents';
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'owner-go-standings') {
          this.phoneSubTab = 'league';
          this.leagueSubTab = 'standings';
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'era-sync-from-mvu' && this.eraWorld) {
          const fresh = readProtagonistContext();
          if (fresh?.fromLiveCard) this.ctx = fresh;
          const res = syncEraWorldFromMvuContext(this.eraWorld, fresh?.fromLiveCard ? fresh : this.ctx, {
            db: this.esportsDb,
            syncRoster: true,
            syncRecord: true,
            syncStandings: true,
          });
          if (res?.changed) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            soundEngine.playClick();
            this.toast(`✅ 已从正文 MVU 同步：${res.changes.slice(0, 2).join('；')}`);
          } else {
            this.toast('ℹ️ 当前正文 MVU 与终端已一致（若正文未把战绩/截胡写进变量，可点「✏️ 校准阵容/战绩」手动对齐！）');
          }
          return this.render();
        }
        if (act === 'era-open-calibrate' && this.eraWorld) {
          this.showEraCalibrateModal = true;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'era-close-calibrate') {
          this.showEraCalibrateModal = false;
          return this.render();
        }
        if (act === 'era-confirm-calibrate' && this.eraWorld) {
          const winsVal = this.shellEl.querySelector('#em-cal-wins')?.value;
          const lossesVal = this.shellEl.querySelector('#em-cal-losses')?.value;
          const streakVal = this.shellEl.querySelector('#em-cal-streak')?.value;
          const beatOppsVal = this.shellEl.querySelector('#em-cal-beat-opps')?.value || '';
          const putUser = Boolean(this.shellEl.querySelector('#em-cal-put-user')?.checked);
          const uIgn = this.shellEl.querySelector('#em-cal-user-ign')?.value?.trim() || '';
          const uRole = this.shellEl.querySelector('#em-cal-user-role')?.value || null;
          const uOvr = this.shellEl.querySelector('#em-cal-user-ovr')?.value;
          const replaceSlots = {};
          for (const r of ROLES) {
            const v = this.shellEl.querySelector(`#em-cal-slot-${r}`)?.value?.trim();
            if (v) replaceSlots[r] = v;
          }
          const res = calibrateEraClubStateManually(this.eraWorld, {
            wins: winsVal,
            losses: lossesVal,
            streak: streakVal,
            defeatedOpponents: beatOppsVal,
            putUserInStarter: putUser,
            userIgn: uIgn,
            userRole: uRole,
            userOvr: uOvr,
            replaceSlots,
            db: this.esportsDb,
          });
          this.showEraCalibrateModal = false;
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            soundEngine.playClick();
            this.toast(res.notes?.length ? `✅ 校准完成：${res.notes.slice(0, 2).join('；')}` : '✅ 阵容与战绩已保存对齐');
          }
          return this.render();
        }
        if (act === 'owner-emergency-fill-roster' && this.eraWorld) {
          const perms = getIdentityPermissions(this.eraWorld);
          if (!perms.isBossOrGm) return this.toast('🔒 仅俱乐部老板/决策层可执行一键应急签约补阵');
          const res = fillCustomClubEmergencyRoster(this.eraWorld);
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            soundEngine.playClick();
            this.toast(res.filled.length ? `⚡ 已应急签下 ${res.filled.length} 名球员凑齐 5 人首发！` : res.message);
          }
          return this.render();
        }
        if (act === 'owner-inject-cash' && this.eraWorld) {
          const res = injectPersonalCashToClub(this.eraWorld);
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            soundEngine.playClick();
            this.toast(`💸 已从老板私账免息注资 +${res.amount} 万进俱乐部公账（私账余 ${res.personalWealth} 万）！`);
          } else {
            this.toast(`⚠️ ${res.message || '注资失败'}`);
          }
          return this.render();
        }
        if (act === 'owner-withdraw-dividend' && this.eraWorld) {
          const res = withdrawOwnerDividend(this.eraWorld);
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            soundEngine.playClick();
            this.toast(`💰 已提取股东分红 +${res.amount} 万至老板私账（私账现为 ${res.personalWealth} 万）！`);
          } else {
            this.toast(`⚠️ ${res.message || '暂不满足分红条件'}`);
          }
          return this.render();
        }
        if (act === 'owner-story-send') {
          return this.runExclusiveAsync('owner-story-send', async () => {
            const text = this.shellEl.querySelector('#em-owner-story-directive')?.value || this.ownerStoryModal?.directive || '';
            const r = await sendDirectiveToSillyTavern(text, {
              worldSeasonId: this.eraWorld?.meta?.currentSeason || '',
            });
            this.toast(r.ok ? '📤 已发送俱乐部基建变动剧情给酒馆正文 AI！' : r.message);
            if (r.ok) {
              this.ownerStoryModal = null;
              this.close();
            }
          });
        }
        if (act === 'owner-story-copy') {
          const text = this.shellEl.querySelector('#em-owner-story-directive')?.value || this.ownerStoryModal?.directive || '';
          const r = await copyText(text);
          return this.toast(r.ok ? '✅ 剧情指令已复制！' : '复制失败');
        }
        if (act === 'owner-story-close') {
          this.ownerStoryModal = null;
          return this.render();
        }
        if (act === 'owner-send-hat-story' && this.eraWorld) {
          const hat = el.getAttribute('data-hat') || 'player';
          const up = this.eraWorld.players?.[this.eraWorld.meta.userPlayerKey || '__user_player__'];
          const dir = compileOwnerBusinessDirective({
            world: this.eraWorld,
            actionType: 'CONCURRENT_HAT_EVENT',
            payload: {
              hat,
              ign: up?.id || this.eraWorld.meta.userName,
              role: up?.role || 'MID',
              ovr: up?.ovr || 83,
              isStarter: resolveMatchDayControlMode(this.eraWorld) === 'player_micro',
            },
          });
          const r = await sendDirectiveToSillyTavern(dir, null);
          this.toast(r.ok ? '💬 已发送多身份兼任震动官宣给酒馆 AI！' : r.message);
          if (r.ok) this.close();
          return;
        }
        if (act === 'owner-set-invest' && this.eraWorld) {
          const kind = el.getAttribute('data-kind');
          const tier = el.getAttribute('data-tier');
          const payload = kind === 'facility' ? { facilityTier: tier } : kind === 'academy' ? { academyTier: tier } : { arenaTier: tier };
          const res = updateClubInvestments(this.eraWorld, payload);
          if (res.ok && res.changed) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            soundEngine.playClick();
            const dir = compileOwnerBusinessDirective({
              world: this.eraWorld,
              actionType: 'INFRA_UPGRADE',
              payload: res,
            });
            this.ownerStoryModal = {
              title: '🏗️ 基建投资已调整 · 同步酒馆剧情',
              summary: `已由「${res.prevLabel}」切换为「${res.nextLabel}」${res.upfrontCost > 0 ? `，立即支出首付/建馆费 -${res.upfrontCost} 万` : ''}，每季运维变为 ${res.nextSeasonalUpkeep} 万/季（俱乐部公账余 ${res.cash} 万）。`,
              directive: dir,
            };
          } else if (res.ok) {
            this.toast('当前已处于该档次');
          }
          return this.render();
        }
        if (act === 'owner-sponsor-story' && this.eraWorld) {
          const id = el.getAttribute('data-id');
          const offer = (this.eraWorld.ownerState?.sponsorOffers || []).find((o) => o.id === id);
          if (!offer) return;
          const years = Number(this.shellEl.querySelector(`#em-sp-years-${CSS.escape(id)}`)?.value) || 1;
          const dir = compileOwnerBusinessDirective({ world: this.eraWorld, actionType: 'SPONSOR_NEGOTIATION', payload: { offer, years } });
          const r = await sendDirectiveToSillyTavern(dir, null);
          this.toast(r.ok ? `💬 已将「${offer.brand}（${years}年期）」酒桌谈判发给酒馆 AI！谈妥后可回来点「谈成+15%」签约` : r.message);
          if (r.ok) this.close();
          return;
        }
        if (act === 'owner-sponsor-sign' && this.eraWorld) {
          const id = el.getAttribute('data-id');
          const bonus = Number(el.getAttribute('data-bonus')) || 0;
          const years = Number(this.shellEl.querySelector(`#em-sp-years-${CSS.escape(id)}`)?.value) || 1;
          const res = signSponsorDeal(this.eraWorld, id, { years, storyNegotiatedBonusPct: bonus });
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            soundEngine.playClick();
            this.toast(`✅ 成功与「${res.sponsor.brand}」签下 ${res.totalYears} 年长约！首年预付 +${res.upfront} 万已到账！`);
          } else {
            this.toast(`⚠️ ${res.message || '签约失败'}`);
          }
          return this.render();
        }
        if (act === 'owner-bridge-loan' && this.eraWorld) {
          const res = takeBridgeLoan(this.eraWorld);
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            this.toast(`🏦 应急过桥贷到账 +${res.loanAmt} 万（年息 ${Math.round(res.rate * 100)}%，2 季还清）`);
          } else this.toast(`⚠️ ${res.message || '不可借贷'}`);
          return this.render();
        }
        if (act === 'owner-equity-raise' && this.eraWorld) {
          const res = raiseEquityFinancing(this.eraWorld);
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            this.toast(`🤝 完成战略股权融资 +${res.raised} 万（当前持股 ${res.equityPct}%）`);
          } else this.toast(`⚠️ ${res.message || '无法继续融资'}`);
          return this.render();
        }
        if (act === 'owner-crisis-resolve' && this.eraWorld) {
          const id = el.getAttribute('data-id');
          const how = el.getAttribute('data-how') || 'suppress';
          const res = resolvePrCrisis(this.eraWorld, id, how);
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            if (how === 'story') {
              const dir = compileOwnerBusinessDirective({ world: this.eraWorld, actionType: 'PR_CRISIS', payload: { crisis: res.crisis } });
              const sr = await sendDirectiveToSillyTavern(dir, null);
              this.toast(sr.ok ? '💬 已将突发公关危机发给酒馆 AI，请亲自上演公关逆转！' : sr.message);
              if (sr.ok) this.close();
              return;
            }
            this.toast(how === 'suppress' ? `💸 已花 ${res.cost} 万公关撤热搜，舆情回暖` : '📝 已发官博致歉，省下公关费但口碑略降');
          }
          return this.render();
        }
        if (act === 'owner-offday-hook' && this.eraWorld) {
          const scene = el.getAttribute('data-scene') || '休赛日商务酒局';
          const dir = compileOwnerBusinessDirective({ world: this.eraWorld, actionType: 'OFFDAY_SOCIAL', payload: { sceneLabel: scene } });
          const r = await sendDirectiveToSillyTavern(dir, null);
          this.toast(r.ok ? `🥂 已发送「${scene}」场外剧情钩子给酒馆 AI！` : r.message);
          if (r.ok) this.close();
          return;
        }
        if (act === 'era-open-next-match' && this.eraWorld) {
          if (!this.guardCanStartMatch({ checkStorySync: true })) return;
          const nextM = this.activeCoachMatch || this.eraWorld.schedule?.find((m) => !m.played && m.isUserMatch);
          if (nextM) {
            this.activeCoachMatch = nextM;
            return this.startCoachMatchSession(nextM);
          }
          return this.toast('本赛段已无待打比赛，请进入休赛期或推进赛程');
        }
        if (act === 'era-sim-matches' || act === 'era-sim-matches-batch') {
          if (!this.eraWorld) return this.toast('请先开启年代动态世界');
          if (!this.guardCanStartMatch({ checkStorySync: true })) return;
          const count = act === 'era-sim-matches'
            ? (Number(el.getAttribute('data-count')) || 1)
            : (Number(this.shellEl.querySelector('#em-batch-sim-count')?.value) || this.batchSimCount || 3);
          const stopOnKey = act === 'era-sim-matches-batch'
            ? Boolean(this.shellEl.querySelector('#em-batch-sim-stop-key')?.checked ?? this.batchSimStopOnKey)
            : false;
          const res = simulateMatchesBatch(this.eraWorld, { count, stopOnKeyMatch: stopOnKey });
          if (!res.ok) return this.toast(`⚠️ ${res.message || '无法模拟比赛'}`);
          if (!res.playedMatches.length) {
            return this.toast(res.stopReason === 'KEY_MATCH_AHEAD' ? '🔥 下一场就是重磅关键战（已为你自动暂停，取消勾选或点「模拟下 1 场」可强行模拟）！' : '本赛段暂无待模拟比赛');
          }
          this.activeCoachMatch = null;
          this.persistEraWorld();
          this.refreshLiveDbInjection();
          const directive = compileBatchSimDigestDirective({ world: this.eraWorld, batchResult: res });
          this.simBatchModal = { result: res, directive };
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'batch-sim-copy') {
          const text = this.shellEl.querySelector('#em-batch-sim-directive')?.value || this.simBatchModal?.directive || '';
          const r = await copyText(text);
          return this.toast(r.ok ? '✅ 阶段模拟战报已复制！' : '复制失败');
        }
        if (act === 'batch-sim-send') {
          return this.runExclusiveAsync('batch-sim-send', async () => {
            const text = this.shellEl.querySelector('#em-batch-sim-directive')?.value || this.simBatchModal?.directive || '';
            const r = await sendDirectiveToSillyTavern(text, {
              worldSeasonId: this.eraWorld?.meta?.currentSeason || '',
            });
            this.toast(r.ok ? '📤 已将阶段模拟战报与收支/成长结算发送给酒馆正文 AI！' : r.message);
            if (r.ok) {
              this.simBatchModal = null;
              this.close();
            }
          });
        }
        if (act === 'batch-sim-close') {
          this.simBatchModal = null;
          return this.render();
        }
        if (act === 'owner-skip-ordinary' && this.eraWorld) {
          if (!this.guardCanStartMatch({ checkStorySync: true })) return;
          const res = simulateMatchesBatch(this.eraWorld, { count: 3, stopOnKeyMatch: true });
          if (!res.ok) return this.toast(`⚠️ ${res.message || '无法快进'}`);
          if (!res.playedMatches.length) {
            return this.toast('🔥 下一场就是关键战，请进 VIP 包厢观战或点「模拟下 1 场」！');
          }
          this.activeCoachMatch = null;
          this.persistEraWorld();
          this.refreshLiveDbInjection();
          const directive = compileBatchSimDigestDirective({ world: this.eraWorld, batchResult: res });
          this.simBatchModal = { result: res, directive };
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'owner-open-coach-market') {
          this.showCoachHireModal = true;
          this.coachMarketQuery = '';
          this.coachMarketRegion = this.coachMarketRegion || 'ALL';
          this.coachMarketTier = this.coachMarketTier || 'ALL';
          this.coachMarketSort = this.coachMarketSort || 'avg';
          return this.render();
        }
        if (act === 'owner-close-coach-market') { this.showCoachHireModal = false; return this.render(); }
        if (act === 'coach-market-region') {
          this.coachMarketRegion = el.getAttribute('data-val') || 'ALL';
          this._scrollPositions['coach-market-list'] = 0;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'coach-market-tier') {
          this.coachMarketTier = el.getAttribute('data-val') || 'ALL';
          this._scrollPositions['coach-market-list'] = 0;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'coach-market-status') {
          this.coachMarketStatus = el.getAttribute('data-val') || 'ALL';
          this._scrollPositions['coach-market-list'] = 0;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'coach-market-sort') {
          this.coachMarketSort = el.getAttribute('data-val') || 'avg';
          this._scrollPositions['coach-market-list'] = 0;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'identity-try-breakthrough' && this.eraWorld) {
          const target = el.getAttribute('data-target') || (this.eraWorld.ownerState ? 'owner' : 'coach');
          const res = attemptIdentityBreakthrough(this.eraWorld, { target });
          if (!res.ok) {
            this.toast(`🔒 ${res.message || '暂未满足瓶颈突破条件'}`);
            return this.render();
          }
          this.persistEraWorld();
          this.refreshLiveDbInjection();
          soundEngine.playClick();
          if (res.succeeded) {
            const dir = compileOwnerBusinessDirective({
              world: this.eraWorld,
              actionType: 'IDENTITY_GROWTH',
              payload: res,
            });
            this.ownerStoryModal = {
              title: '🌟 瓶颈顿悟突破 · 同步酒馆剧情',
              summary: res.logText,
              directive: dir,
            };
          } else {
            this.toast(res.logText);
          }
          return this.render();
        }
        if (act === 'owner-coach-story' && this.eraWorld) {
          const k = el.getAttribute('data-key');
          const c = getAvailableCoachesForHire(this.eraWorld, this.esportsDb).find((x) => x.key === k);
          if (!c) return;
          const dir = compileOwnerBusinessDirective({ world: this.eraWorld, actionType: 'COACH_HIRE_FIRE', payload: { subAction: 'hire', coachName: c.name, salary: c.salary, avgRating: c.avgRating } });
          const r = await sendDirectiveToSillyTavern(dir, null);
          this.toast(r.ok ? `💬 已发送「约见名帅 ${c.name} 谈判」剧情到酒馆！` : r.message);
          if (r.ok) { this.showCoachHireModal = false; this.close(); }
          return;
        }
        if (act === 'owner-coach-hire' && this.eraWorld) {
          const k = el.getAttribute('data-key');
          const c = getAvailableCoachesForHire(this.eraWorld, this.esportsDb).find((x) => x.key === k);
          if (!c) return;
          const res = hireHeadCoach(this.eraWorld, c);
          if (res.ok) {
            this.showCoachHireModal = false;
            this.coachBpMode = false;
            this.coachMatchSession = null;
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            const handoffNote = res.wasConcurrentCoach ? '，已自动卸下您的兼任主教练职务并移交 BP 权限' : '';
            this.toast(`✍️ 成功签下名帅 ${c.name}（年薪 ${res.coach.salary}万${res.severance ? `，解约前任赔 ${res.severance}万` : ''}）${handoffNote}！`);
          }
          return this.render();
        }
        if (act === 'owner-fire-coach' && this.eraWorld) {
          const takeOver = el.getAttribute('data-takeover') === '1';
          const res = fireHeadCoach(this.eraWorld, { takeOverConcurrent: takeOver });
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            const dir = compileOwnerBusinessDirective({ world: this.eraWorld, actionType: 'COACH_HIRE_FIRE', payload: { subAction: 'fire', coachName: res.firedName, severance: res.severance, takeOverConcurrent: takeOver } });
            await sendDirectiveToSillyTavern(dir, null);
            this.toast(`🔥 已解雇 ${res.firedName}（赔偿 ${res.severance}万）并同步更衣室震动剧情！`);
          }
          return this.render();
        }
        if (act === 'owner-force-starter' && this.eraWorld) {
          const k = el.getAttribute('data-key');
          const res = ownerForceStarterOverride(this.eraWorld, k);
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            const dir = compileOwnerBusinessDirective({ world: this.eraWorld, actionType: 'VIP_OVERRIDE', payload: res });
            const sr = await sendDirectiveToSillyTavern(dir, null);
            this.toast(sr.ok ? `👑 已强行钦点 ${res.starterIgn} 首发（主帅信任 -${res.trustDrop}），冲突已发酒馆！` : `👑 已钦点 ${res.starterIgn} 首发`);
            if (sr.ok) { this.close(); return; }
          } else {
            this.toast(res.message || '⚠️ 无法钦点该选手首发');
          }
          return this.render();
        }
        if (act === 'owner-scout-academy' && this.eraWorld) {
          const selRole = this.shellEl.querySelector('#em-academy-scout-role')?.value || this.academyScoutRole || 'TOP';
          this.academyScoutRole = selRole;
          const res = scoutAcademyProspects(this.eraWorld, this.rookieClasses, { role: selRole, db: this.esportsDb });
          if (res.ok) {
            this.persistEraWorld();
            soundEngine.playClick();
            this.toast(`🔍 试训结束！为「${selRole === 'ANY' ? '全位置' : (ROLE_CN[selRole] || selRole)}」考察到 ${res.prospects.length} 名无主候选人（本季剩余 ${res.quota.remaining}/${res.quota.max} 次）！`);
          } else this.toast(`⚠️ ${res.message || '请先开启青训预算'}`);
          return this.render();
        }
        if (act === 'owner-sign-academy' && this.eraWorld) {
          const res = signAcademyProspect(this.eraWorld, el.getAttribute('data-id'));
          if (res.ok) {
            this.persistEraWorld();
            this.toast(`✍️ 已将 ${res.prospect.ign}（潜力 ${res.prospect.potential}）签入二队青训营！`);
          } else this.toast(`⚠️ ${res.message || '签约失败'}`);
          return this.render();
        }
        if (act === 'owner-promote-academy' && this.eraWorld) {
          const res = promoteAcademyPlayer(this.eraWorld, el.getAttribute('data-id'));
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            this.toast(res.importWarning || `⬆️ 已将自家青训 ${res.player.id}（${res.player.nationality}）提拔至一队大名单（享青训工资帽减免）！`);
          } else {
            this.toast(res.message || '⚠️ 无法提拔该青训生');
          }
          return this.render();
        }
        if (act === 'owner-sell-academy' && this.eraWorld) {
          const res = sellAcademyPlayer(this.eraWorld, el.getAttribute('data-id'));
          if (res.ok) {
            this.persistEraWorld();
            this.toast(`💰 青训变现！成功售出 ${res.soldName}，回笼资金 +${res.salePrice} 万！`);
          }
          return this.render();
        }
        if (act === 'owner-poach-story' && this.eraWorld) {
          const k = el.getAttribute('data-key');
          const p = this.eraWorld.players?.[k];
          if (!p) return;
          const dir = compileOwnerBusinessDirective({
            world: this.eraWorld,
            actionType: 'POACH_PLAYER',
            payload: { player: p, buyoutFee: estimateBuyoutFee(this.eraWorld, k), estSalary: p.salary || 200 },
          });
          const r = await sendDirectiveToSillyTavern(dir, null);
          this.toast(r.ok ? `💬 已发送「挖角 ${p.id || p.ign} 谈判」给酒馆 AI！谈成后可点买断落锤` : r.message);
          if (r.ok) { this.inspectedClubTag = null; this.close(); }
          return;
        }
        if (act === 'owner-poach-sign' && this.eraWorld) {
          const k = el.getAttribute('data-key');
          const res = poachOrSignPlayerAsOwner(this.eraWorld, k);
          if (res.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            this.toast(res.importWarning || `💰 签约完成！${res.player.id || res.player.ign} 正式加盟（买断 ${res.buyoutFee}万 / 年薪 ${res.annualSalary}万）！`);
          } else this.toast(`⚠️ ${res.message || res.reason || '签约失败'}`);
          return this.render();
        }
        if (act === 'owner-open-custom-club') {
          this.customClubDraft = this.customClubDraft || {
            name: '星耀电竞俱乐部', tag: 'STAR', region: this.eraWorld?.meta?.userRegion || 'LPL',
            city: '上海', primaryColor: '#f59e0b', secondaryColor: '#38bdf8', crestId: 'dragon',
            entryMode: 'replace', replaceTag: '', inheritRoster: false,
          };
          this.showCustomClubModal = true;
          return this.render();
        }
        if (act === 'owner-close-custom-club') { this.showCustomClubModal = false; return this.render(); }
        if (act === 'owner-confirm-custom-club' && this.eraWorld) {
          const d = this.customClubDraft || {};
          const payload = {
            name: this.shellEl.querySelector('#em-cc-name')?.value || d.name || '星耀电竞',
            tag: this.shellEl.querySelector('#em-cc-tag')?.value || d.tag || 'STAR',
            region: this.shellEl.querySelector('#em-cc-region')?.value || d.region || 'LPL',
            city: this.shellEl.querySelector('#em-cc-city')?.value || d.city || '上海',
            primaryColor: this.shellEl.querySelector('#em-cc-primary')?.value || d.primaryColor || '#f59e0b',
            secondaryColor: this.shellEl.querySelector('#em-cc-secondary')?.value || d.secondaryColor || '#38bdf8',
            crestId: this.shellEl.querySelector('#em-cc-crest')?.value || d.crestId || 'dragon',
            entryMode: this.shellEl.querySelector('#em-cc-entry')?.value || d.entryMode || 'replace',
            replaceTag: this.shellEl.querySelector('#em-cc-replace')?.value || d.replaceTag || '',
            inheritRoster: (this.shellEl.querySelector('#em-cc-inherit')?.value || '0') === '1',
          };
          const res = this.eraWorld.ownerState
            ? createCustomClubInWorld(this.eraWorld, { ...payload, db: this.esportsDb })
            : transitionToOwnerMode(this.eraWorld, { action: 'found', customClubPayload: payload, db: this.esportsDb });
          if (res.ok) {
            this.terminalIdentity = 'owner';
            this.showCustomClubModal = false;
            this.phoneSubTab = 'profile';
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            const dir = compileOwnerBusinessDirective({ world: this.eraWorld, actionType: 'CUSTOM_CLUB_LAUNCH' });
            await sendDirectiveToSillyTavern(dir, null);
            this.toast(`✨ 全新俱乐部「${payload.name}（${payload.tag.toUpperCase()}）」正式创立，专属皮肤已生效！`);
          } else {
            this.toast(`⚠️ ${res.message || res.reason || '建队失败'}`);
          }
          return this.render();
        }
        if (act === 'career-acquire-club' && this.eraWorld) {
          const res = transitionToOwnerMode(this.eraWorld, {
            action: 'acquire',
            targetClubTag: this.eraWorld.meta.userClubTag,
            allowFinanceGap: true,
            db: this.esportsDb,
          });
          if (res.ok) {
            this.terminalIdentity = 'owner';
            this.phoneSubTab = 'profile';
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            this.toast(`🏢 恭喜！你已正式收购 ${res.clubTag} 转型俱乐部老板${res.financedGap > 0 ? `（差额 ${res.financedGap} 万已办理分期席位贷）` : ''}！`);
          } else this.toast(`⚠️ ${res.message || '收购失败'}`);
          return this.render();
        }

        // V3.0 教练模式：阵容 / 赛训 / 战术板 / 赛程推进 / 比赛日 / 休赛期
        if (act === 'coach-swap-bench' && this.eraWorld) {
          const perms = getIdentityPermissions(this.eraWorld);
          if (!perms.canControlCoachBp) return this.toast(`🔒 ${perms.locks?.coachBp || '当前由专职主教练负责首发轮换'}`);
          const res = swapClubStarterAndBench(this.eraWorld, this.eraWorld.meta.userClubTag, el.getAttribute('data-key'));
          if (res.ok) {
            this.persistEraWorld();
            this.toast(`🔄 已提拔 ${res.inPlayer} 出任 ${ROLE_CN[res.role] || res.role} 首发！`);
          } else {
            this.toast(res.message || '⚠️ 换人失败');
          }
          return this.render();
        }
        if (act === 'coach-set-training' && this.eraWorld) {
          const perms = getIdentityPermissions(this.eraWorld);
          if (!perms.canControlCoachBp) return this.toast(`🔒 ${perms.locks?.coachBp || '当前由专职主教练负责赛训与战术板'}`);
          const r = setCoachPreMatchTraining(this.eraWorld, el.getAttribute('data-id'));
          if (r.ok) {
            this.persistEraWorld();
            this.toast(`✅ 已布置本场赛前赛训：${r.training.label}`);
          }
          return this.render();
        }
        if (act === 'coach-set-early' && this.eraWorld) {
          const perms = getIdentityPermissions(this.eraWorld);
          if (!perms.canControlCoachBp) return this.toast(`🔒 ${perms.locks?.coachBp || '当前由专职主教练负责战术板'}`);
          const cur = this.eraWorld.userCoach?.nextMatchPlan || { earlyPlan: 'OBJ_CONTROL', fightPlan: 'HARD_ENGAGE' };
          setCoachTacticalBoard(this.eraWorld, { earlyPlan: el.getAttribute('data-id'), fightPlan: cur.fightPlan });
          this.persistEraWorld();
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'coach-set-fight' && this.eraWorld) {
          const perms = getIdentityPermissions(this.eraWorld);
          if (!perms.canControlCoachBp) return this.toast(`🔒 ${perms.locks?.coachBp || '当前由专职主教练负责战术板'}`);
          const cur = this.eraWorld.userCoach?.nextMatchPlan || { earlyPlan: 'OBJ_CONTROL', fightPlan: 'HARD_ENGAGE' };
          setCoachTacticalBoard(this.eraWorld, { earlyPlan: cur.earlyPlan, fightPlan: el.getAttribute('data-id') });
          this.persistEraWorld();
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'coach-accept-offer' && this.eraWorld) {
          const r = acceptCoachJobOffer(this.eraWorld, el.getAttribute('data-club'));
          if (r.ok) {
            this.persistEraWorld();
            this.refreshLiveDbInjection();
            this.toast(`✍️ 重新出山！你已正式签约出任 ${r.clubTag} 主教练！`);
          }
          return this.render();
        }
        if (act === 'coach-advance-day' && this.eraWorld) {
          const res = advanceLeagueToNextUserMatch(this.eraWorld);
          if (!res.ok) {
            this.toast(`🔒 ${res.message || '无法推进'}`);
            return this.render();
          }
          this.lastAdvanceHighlights = res.simulatedHighlights || [];
          this.persistEraWorld();
          if (res.enteredOffseason) {
            this.toast(`❄️ ${res.splitSummary}`);
            this.offseasonDraft = { signKeys: [], releaseKeys: [], search: '', result: null, directive: '' };
            this.showOffseasonModal = true;
          } else if (res.splitEnded) {
            this.toast(`🏆 ${res.splitSummary}`);
          } else if (res.nextMatch) {
            this.activeCoachMatch = res.nextMatch;
            this.toast(`⏩ 已后台结算 ${res.simulatedCount} 场 AI 比赛，下一战：${res.nextMatch.blueTag} vs ${res.nextMatch.redTag}！`);
          }
          return this.render();
        }
        if (act === 'coach-enter-matchday') {
          if (this.coachMatchSession && this.coachMatchSession.phase !== 'SERIES_END') {
            this.activeNavTab = 'MATCH';
            this.shellMode = 'WIDE';
            this.showDbPanel = false;
            this.showSettingsMenu = false;
            soundEngine.playClick();
            return this.render();
          }
          if (this.eraWorld && !this.guardCanStartMatch({ checkStorySync: true })) return;
          const targetMatch = (this.activeCoachMatch && !this.activeCoachMatch.played)
            ? this.activeCoachMatch
            : this.eraWorld?.schedule?.find((m) => !m.played && m.isUserMatch);
          if (!targetMatch) {
            return this.toast('本赛段已无待打比赛，请进入休赛期或推进赛程');
          }
          this.activeCoachMatch = targetMatch;
          return this.startCoachMatchSession(targetMatch);
        }
        if (act === 'coach-start-manual-bp') return this.launchCoachManualBp();
        if (act === 'coach-bp-done-to-watch') return this.finishCoachBpIntoWatch();
        if (act === 'coach-quick-bp-and-watch') return this.launchCoachQuickBpAndWatch();
        if (act === 'coach-watch-step') return this.stepCoachWatchOneWave();
        if (act === 'coach-watch-autoplay') return this.toggleCoachAutoWatch();
        if (act === 'coach-watch-skip') return this.skipCoachWatchToEnd();
        if (act === 'coach-finish-game') return this.finishCurrentCoachGame();
        if (act === 'coach-locker-speech' && this.coachMatchSession?.lockerDraft) {
          this.coachMatchSession.lockerDraft.speechId = el.getAttribute('data-id');
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'coach-confirm-locker' && this.coachMatchSession && this.eraWorld) {
          const activeCoach = resolveActiveClubCoach(this.eraWorld);
          const d = this.coachMatchSession.lockerDraft || {};
          const lastLost = !String(this.coachMatchSession.lastGameBrief || '').startsWith(this.eraWorld.meta.userClubTag);
          const adj = applyLockerRoomAdjustment({
            world: this.eraWorld,
            subBenchKey: activeCoach.isVipBox ? null : (d.subBenchKey || null),
            speechId: activeCoach.isVipBox ? (lastLost ? 'CALM' : 'VOD_BREAKDOWN') : (d.speechId || 'CALM'),
            nextPlan: activeCoach.isVipBox ? null : { earlyPlan: d.earlyPlan, fightPlan: d.fightPlan },
            lastGameLost: lastLost,
          });
          if (adj.ok) {
            this.coachMatchSession.lockerRoomLogs.push(adj.logText);
          }
          this.coachMatchSession.gameNum += 1;
          this.coachMatchSession.sim = null;
          this.coachMatchSession.phase = 'PRE_BP';
          this.persistEraWorld();
          this.toast(
            activeCoach.isVipBox
              ? `👑 主帅「${activeCoach.name}」完成局间调整，准备进入第 ${this.coachMatchSession.gameNum} 局观战！`
              : `🚪 休息室布置完成，准备进入第 ${this.coachMatchSession.gameNum} 局 BP！`
          );
          return this.render();
        }
        if (act === 'coach-copy-match-directive') {
          const text = this.shellEl.querySelector('#em-coach-directive-box')?.value || this.coachMatchSession?.directive || this.lastCoachDirective;
          const r = await copyText(text);
          return this.toast(r.ok ? '✅ 教练赛后战报已复制到剪贴板！' : '复制失败');
        }
        if (act === 'coach-send-match-directive' || act === 'coach-resend-directive') {
          return this.runExclusiveAsync('coach-send-match-directive', async () => {
            const text = this.shellEl.querySelector('#em-coach-directive-box')?.value || this.coachMatchSession?.directive || this.lastCoachDirective;
            const coachPatch = this.eraWorld?.userCoach
              ? {
                  执教声望: this.eraWorld.userCoach.reputation,
                  管理层信任: this.eraWorld.userCoach.boardTrust,
                  执教战绩: `${this.eraWorld.userCoach.careerWins}胜${this.eraWorld.userCoach.careerLosses}负`,
                  本季目标: this.eraWorld.userCoach.seasonTarget,
                }
              : null;
            const r = await sendDirectiveToSillyTavern(text, {
              coachPatch,
              worldDate: this.coachMatchSession?.match?.dateStr || '',
              worldSeasonId: this.eraWorld?.meta?.currentSeason || '',
            });
            this.toast(r.message);
            if (r.ok) {
              if (!this.coachMatchSession?.isScrim) this.awaitingCoachStoryReply = true;
              this.close();
            }
          });
        }
        if (act === 'coach-manual-unlock-story' && this.eraWorld) {
          markStorySynced(this.eraWorld);
          this.awaitingCoachStoryReply = false;
          this.coachMatchSession = null;
          this.showOffseasonModal = false;
          this.activeNavTab = 'TERMINAL';
          this.persistEraWorld();
          this.toast('🔓 剧情同步已确认，下一比赛日已解锁！');
          return this.render();
        }
        if (act === 'coach-open-offseason') {
          this.shellMode = 'WIDE';
          // 若已有未结算的转会期草稿（例如刚发去正文演完拉扯回来落锤！），完整保留已选心愿单与正文状态！
          if (!this.offseasonDraft || this.offseasonDraft.result) {
            this.offseasonDraft = { signKeys: [], releaseKeys: [], storyOutcomes: {}, search: '', result: null, directive: '' };
          }
          this.showOffseasonModal = true;
          return this.render();
        }
        if (act === 'coach-close-offseason') { this.showOffseasonModal = false; return this.render(); }
        if (act === 'offseason-toggle-release' && this.offseasonDraft) {
          const perms = this.eraWorld ? getIdentityPermissions(this.eraWorld) : null;
          if (perms && !perms.canManageOffseasonTransfers) return this.toast('🔒 当前身份无权勾选休赛期清洗名单');
          const k = el.getAttribute('data-key');
          const arr = this.offseasonDraft.releaseKeys;
          const idx = arr.indexOf(k);
          if (idx >= 0) arr.splice(idx, 1);
          else if (arr.length < 3) arr.push(k);
          else this.toast('最多同时建议清洗 3 名选手');
          return this.render();
        }
        if (act === 'offseason-toggle-sign' && this.offseasonDraft) {
          const perms = this.eraWorld ? getIdentityPermissions(this.eraWorld) : null;
          if (perms && !perms.canManageOffseasonTransfers) return this.toast('🔒 当前身份无权勾选休赛期引援目标');
          const k = el.getAttribute('data-key');
          const arr = this.offseasonDraft.signKeys;
          const idx = arr.indexOf(k);
          if (idx >= 0) {
            arr.splice(idx, 1);
            if (this.offseasonDraft.storyOutcomes) delete this.offseasonDraft.storyOutcomes[k];
          } else if (arr.length < 3) arr.push(k);
          else this.toast('最多同时点名 3 名引援目标');
          return this.render();
        }
        if (act === 'offseason-cycle-outcome' && this.offseasonDraft) {
          const perms = this.eraWorld ? getIdentityPermissions(this.eraWorld) : null;
          if (perms && !perms.canManageOffseasonTransfers) return this.toast('🔒 当前身份无权修改转会落锤结果');
          const k = el.getAttribute('data-key');
          if (!this.offseasonDraft.storyOutcomes) this.offseasonDraft.storyOutcomes = {};
          const cur = this.offseasonDraft.storyOutcomes[k] || 'AUTO';
          const next = cur === 'AUTO' ? 'SIGNED' : cur === 'SIGNED' ? 'FAILED' : 'AUTO';
          this.offseasonDraft.storyOutcomes[k] = next;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'coach-send-offseason-negotiation' && this.eraWorld && this.offseasonDraft) {
          return this.runExclusiveAsync('coach-send-offseason-negotiation', async () => {
            const preview = prepareOffseasonMarketPreview(this.eraWorld, {
              db: this.esportsDb,
              rookieClasses: this.rookieClasses,
              signKeys: this.offseasonDraft.signKeys || [],
              releaseKeys: this.offseasonDraft.releaseKeys || [],
            });
            const dir = compileOffseasonNegotiationDirective({
              world: this.eraWorld,
              preview,
              signKeys: this.offseasonDraft.signKeys || [],
              releaseKeys: this.offseasonDraft.releaseKeys || [],
            });
            const r = await sendDirectiveToSillyTavern(dir, {
              worldDate: `${this.eraWorld?.meta?.currentYear || 2025}-11-18`,
              worldSeasonId: this.eraWorld?.meta?.currentSeason || '',
            });
            this.toast(r.ok ? '💬 已向经理递交方案并发送转会期竞价局势到酒馆！演完谈判回来勾选结果落锤官宣！' : r.message);
            if (r.ok) {
              this.showOffseasonModal = false;
              this.close();
            }
          });
        }
        if (act === 'coach-run-offseason' && this.eraWorld && this.offseasonDraft) {
          if (this.eraWorld.ownerState) {
            settleOwnerSeasonFinance(this.eraWorld);
          }
          const res = runOffseasonEvolution(this.eraWorld, {
            db: this.esportsDb,
            seasons: this.seasons,
            milestones: this.eraMilestones,
            rookieClasses: this.rookieClasses,
            coachWishlist: {
              signKeys: this.offseasonDraft.signKeys,
              releaseKeys: this.offseasonDraft.releaseKeys,
              storyOutcomes: this.offseasonDraft.storyOutcomes || {},
            },
          });
          this.offseasonDraft.result = res;
          this.offseasonDraft.directive = compileCoachOffseasonDirective({ world: this.eraWorld, offseasonResult: res });
          this.lastCoachDirective = this.offseasonDraft.directive;
          this.persistEraWorld({ includeWorldDate: true });
          this.refreshLiveDbInjection();
          this.toast(`🎉 已跨入 ${res.nextYear}（${res.nextSeason}）新赛季！`);
          return this.render();
        }
        if (act === 'coach-copy-offseason-directive') {
          const text = this.shellEl.querySelector('#em-offseason-directive-box')?.value || this.offseasonDraft?.directive || '';
          const r = await copyText(text);
          return this.toast(r.ok ? '✅ 休赛期转会战报已复制！' : '复制失败');
        }
        if (act === 'coach-send-offseason-directive') {
          const text = this.shellEl.querySelector('#em-offseason-directive-box')?.value || this.offseasonDraft?.directive || '';
          const r = await sendDirectiveToSillyTavern(text, {
            worldDate: `${this.eraWorld?.meta?.currentYear || 2026}-01-10`,
            worldSeasonId: this.eraWorld?.meta?.currentSeason || '',
          });
          this.toast(r.message);
          if (r.ok) {
            this.awaitingCoachStoryReply = true;
            this.showOffseasonModal = false;
            this.close();
          }
          return;
        }
        if (act === 'skip-cinematic') return this.closeCinematic();
        if (act === 'toggle-stats') { this.showStatsDrawer = !this.showStatsDrawer; soundEngine.playClick(); return this.render(); }
        if (act === 'toggle-db-panel') {
          this.showDbPanel = !this.showDbPanel;
          if (this.showDbPanel) this.refreshLiveDbInjection();
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'db-tab') { this.dbTab = el.getAttribute('data-tab'); this.dbSelectedKey = null; this.dbListScrollTop = 0; this._scrollPositions['db-list'] = 0; this._scrollPositions['db-detail'] = 0; return this.render(); }
        if (act === 'db-type') { this.dbTypeFilter = el.getAttribute('data-type'); this.dbSelectedKey = null; this.dbListScrollTop = 0; this._scrollPositions['db-list'] = 0; this._scrollPositions['db-detail'] = 0; return this.render(); }
        if (act === 'db-select') { this.dbCreateOpen = false; this.dbSelectedKey = el.getAttribute('data-key'); this._scrollPositions['db-detail'] = 0; return this.render(); }
        if (act === 'db-open-create') {
          this.dbTab = 'PEOPLE';
          this.dbCreateOpen = true;
          this.dbCreateDraft = this.dbCreateDraft || { id: '', name: '', gender: '女', category: '艺人', customCategory: '', role: '', ovr: 82, measurements: '', aliases: '', linkedTo: '', relationType: '亲属', triggerKeywords: '', summary: '' };
          return this.render();
        }
        if (act === 'db-cancel-create') { this.dbCreateOpen = false; return this.render(); }
        if (act === 'db-ai-fill-custom') {
          this.captureCustomPersonDraft();
          const draft = this.dbCreateDraft || {};
          if (!draft.id && !draft.name) { this.toast('请先至少填写名字或 ID', true); return; }
          if (this.dbCreateBusy) return;
          this.dbCreateBusy = true;
          this.toast('✨ 正在调用酒馆主 API 生成丰满人物档案，请稍候...');
          this.render();
          const cat = draft.category === '自定义职业' ? (draft.customCategory || '跨行业人士') : draft.category;
          const prompt = buildCustomPersonAiPrompt({ ...draft, category: cat });
          generateWithMainApi(prompt).then((res) => {
            this.dbCreateBusy = false;
            if (res.ok && res.text) {
              this.dbCreateDraft.summary = res.text;
              this.toast('✅ 主 API 已补全完整档案！你可以继续修改后点保存');
            } else {
              this.toast('❌ 调用失败：' + (res.error || '未知错误'), true);
            }
            this.render();
          });
          return;
        }
        if (act === 'db-save-custom') {
          this.captureCustomPersonDraft();
          const draft = this.dbCreateDraft || {};
          if (!draft.id && !draft.name) { this.toast('请至少填写 ID 或姓名', true); return; }
          const rawCat = draft.category === '自定义职业' ? (draft.customCategory || '自定义') : draft.category;
          const cat = rawCat === '俱乐部高层' ? '管理层' : rawCat;
          const types = [cat];
          if (draft.gender === '女' && !types.includes('女')) types.unshift('女');
          const savedKey = saveCustomPerson(this.overlay, {
            id: draft.id || draft.name,
            name: draft.name || draft.id,
            gender: draft.gender,
            category: cat,
            types,
            role: draft.role || cat,
            ovr: Number(draft.ovr) || 82,
            measurements: draft.measurements,
            aliases: draft.aliases,
            linkedTo: draft.linkedTo,
            relationType: draft.relationType,
            triggerKeywords: draft.triggerKeywords,
            summary: draft.summary || `基本信息:\n  姓名: ${draft.name || draft.id}\n  身份定位: ${cat}${draft.measurements ? `\n  身高与三围: ${draft.measurements}` : ''}`,
          });
          saveArchiveOverlay(this.overlay);
          this.refreshLiveDbInjection();
          this.dbCreateOpen = false;
          this.dbCreateDraft = null;
          this.dbSelectedKey = savedKey;
          this.toast(`✅ 已新增自定义人物【${draft.id || draft.name}】并写入当前存档资料库！`);
          return this.render();
        }
        if (act === 'db-delete-custom') {
          const key = el.getAttribute('data-key');
          if (key && deleteCustomPerson(this.overlay, key)) {
            saveArchiveOverlay(this.overlay);
            this.refreshLiveDbInjection();
            this.dbSelectedKey = null;
            this.toast('🗑️ 已删除该自定义人物');
          }
          return this.render();
        }
        if (act === 'db-toggle-gb') {
          const key = el.getAttribute('data-key');
          if (key) {
            const on = togglePersonGenderBend(this.overlay, key);
            saveArchiveOverlay(this.overlay);
            this.refreshLiveDbInjection();
            const p = this.esportsDb?.people?.[key];
            this.toast(on ? `⚧ 已将 ${p?.id || key} 设为单独性转（其余角色保持原版性别）` : `已恢复 ${p?.id || key} 的原版性别`);
          }
          return this.render();
        }
        if (act === 'db-major-event') {
          const key = el.getAttribute('data-key');
          const delta = Number(el.getAttribute('data-delta')) || 0;
          const label = el.getAttribute('data-label') || '';
          if (key) {
            if (!this.overlay.playerChanges) this.overlay.playerChanges = {};
            if (delta === 0) {
              delete this.overlay.playerChanges[key];
              this.toast('已恢复该选手原卡赛季十维基准');
            } else {
              const cur = this.overlay.playerChanges[key] || { ovrDelta: 0, majorEvents: [] };
              cur.ovrDelta = Math.max(-15, Math.min(10, (cur.ovrDelta || 0) + delta));
              cur.majorEvents = [...(cur.majorEvents || []), `${this.config.date} ${label}`].slice(-5);
              this.overlay.playerChanges[key] = cur;
              this.toast(`已记录重大变故：${label}（已绑定当前存档）`);
            }
            saveArchiveOverlay(this.overlay);
            this.refreshLiveDbInjection();
          }
          return this.render();
        }
        if (act === 'toggle-sfx') { soundEngine.sfxEnabled = !soundEngine.sfxEnabled; if (soundEngine.sfxEnabled) soundEngine.playClick(); return this.render(); }
        if (act === 'toggle-bgm') { soundEngine.toggleBgm(); return this.render(); }
        if (act === 'import-bgm') return this.bgmInput?.click();
        if (act === 'toggle-danmaku') { this.danmakuEnabled = !this.danmakuEnabled; return this.render(); }
        if (act === 'toggle-manual') { this.showManualOverride = !this.showManualOverride; return this.render(); }
        if (act === 'sync-card') {
          const recentChat = getRecentChatText(3);
          this.ctx = readProtagonistContext();
          this.config = this.buildDefaultConfig(this.ctx, recentChat);
          this.series.bo = this.config.bo;
          const uTag = this.config.userSide === 'BLUE' ? this.config.blueTeamTag : this.config.redTeamTag;
          const eTag = this.config.userSide === 'BLUE' ? this.config.redTeamTag : this.config.blueTeamTag;
          const detected = detectSideFromChatText(recentChat, uTag, eTag);
          if (detected && detected !== this.config.userSide) {
            this.config.userSide = detected;
            this.config.blueTeamTag = detected === 'BLUE' ? uTag : eTag;
            this.config.redTeamTag = detected === 'BLUE' ? eTag : uTag;
            swapSideRosterOverrides(this.customRosterOverrides);
          }
          this.isScrim = detectMatchTypeFromChatText(recentChat, {
            赛事: this.ctx.currentMatchEvent,
            轮次: this.ctx.currentMatchRound,
          }) === 'scrim';
          this.toast(this.ctx.fromLiveCard ? `已同步角色卡变量！（${this.config.tournament} · ${this.config.bo}）` : '独立预览模式：已刷新默认档案。');
          return this.render();
        }
        if (act === 'start-bp') return this.startBpStage();
        if (act === 'bp-role') { this.roleFilter = el.getAttribute('data-role'); return this.render(); }
        if (act === 'bp-pick') {
          const cid = el.getAttribute('data-champ');
          const res = applyBpAction(this.bp, cid, this.championsById);
          if (!res.ok) return this.toast(res.reason);
          this.handleBpStepSideEffects(res.step, cid);
          this.render();
          return this.maybeAutoEnemyBp();
        }
        if (act === 'bp-undo') { undoBpAction(this.bp); return this.render(); }
        if (act === 'bp-ai-step') {
          const curStep = getCurrentBpStep(this.bp);
          const opInfo = this.getActiveOpInfo();
          const move = pickAiBpMove(this.bp, this.champions, {
            protagonistSignatures: this.getCombinedTargetSignatures(),
            opChampIds: opInfo.opChampIds,
            t1ChampIds: opInfo.t1ChampIds,
            t3ChampIds: opInfo.t3ChampIds,
            coachDraftRating: this.bpCoaches?.[curStep?.side]?.coachStats?.draft || 82,
          });
          if (move) {
            const res = applyBpAction(this.bp, move, this.championsById);
            if (res.ok) this.handleBpStepSideEffects(res.step, move);
            this.render();
            this.maybeAutoEnemyBp();
          }
          return;
        }
        if (act === 'bp-auto-finish' || act === 'bp-auto-reroll') {
          if (act === 'bp-auto-finish') {
            this.bpSnapshotBeforeAuto = JSON.parse(JSON.stringify(this.bp));
          } else if (this.bpSnapshotBeforeAuto) {
            this.bp = JSON.parse(JSON.stringify(this.bpSnapshotBeforeAuto));
            this.loadouts = { BLUE: {}, RED: {} };
          }
          let lastStep = null, lastMove = null;
          while (!this.bp.finished) {
            const curStep = getCurrentBpStep(this.bp);
            const opInfo = this.getActiveOpInfo();
            const move = pickAiBpMove(this.bp, this.champions, {
              protagonistSignatures: this.getCombinedTargetSignatures(),
              opChampIds: opInfo.opChampIds,
              t1ChampIds: opInfo.t1ChampIds,
              t3ChampIds: opInfo.t3ChampIds,
              coachDraftRating: this.bpCoaches?.[curStep?.side]?.coachStats?.draft || 82,
            });
            if (!move) break;
            const res = applyBpAction(this.bp, move, this.championsById);
            if (res.ok) { lastStep = res.step; lastMove = move; }
          }
          if (lastStep && lastMove) this.handleBpStepSideEffects(lastStep, lastMove);
          this.bpAutoPendingConfirm = true;
          this.ensureDefaultLoadouts();
          this.toast(act === 'bp-auto-reroll' ? '🎲 已重新生成一套 AI 阵容！不满意可继续换或回退' : '⚡ 已生成 AI 一键阵容，请在顶部确认、换一套或回退');
          return this.render();
        }
        if (act === 'bp-auto-confirm') {
          this.bpAutoPendingConfirm = false;
          soundEngine.playClick();
          this.toast('✅ 已确认本套 BP 阵容，可以微调符文或开打！');
          return this.render();
        }
        if (act === 'bp-auto-revert') {
          if (this.bpSnapshotBeforeAuto) {
            this.bp = JSON.parse(JSON.stringify(this.bpSnapshotBeforeAuto));
            this.bpSnapshotBeforeAuto = null;
            this.bpAutoPendingConfirm = false;
            this.loadouts = { BLUE: {}, RED: {} };
            soundEngine.playClick();
            this.toast('↩️ 已回退到一键 BP 之前的手动选人进度');
          }
          return this.render();
        }
        if (act === 'select-prep-role') {
          const side = el.getAttribute('data-side');
          const role = el.getAttribute('data-role');
          if (side === this.bp?.userSide) {
            this.activeLoadoutRole = role;
            soundEngine.playClick();
            this.render();
          }
          return;
        }
        if (act === 'swap-btn') {
          const side = el.getAttribute('data-side');
          const role = el.getAttribute('data-role');
          if (!this.swapSelection) {
            this.swapSelection = { side, role };
            this.toast('请点击同方另一位选手的【换位】按钮完成交换');
          } else if (this.swapSelection.side === side && this.swapSelection.role !== role) {
            swapPickRoles(this.bp, side, this.swapSelection.role, role);
            this.swapSelection = null;
            soundEngine.playSwap();
            this.toast('已完成英雄分路交换！');
          } else {
            this.swapSelection = null;
          }
          return this.render();
        }
        // 完整符文重铸树 & 老符文交互
        const curRole = this.activeLoadoutRole || this.config.userRole;
        const curLo = this.bp ? this.loadouts[this.bp.userSide]?.[curRole] : null;
        if (act === 'set-ptree' && curLo) {
          const tId = el.getAttribute('data-tree');
          const t = RUNE_TREES[tId];
          curLo.primaryTree = tId;
          curLo.keystoneId = t.keystones[0].id;
          curLo.primaryMinors = [t.rows[0][0].id, t.rows[1][0].id, t.rows[2][0].id];
          if (curLo.secondaryTree === tId) {
            const alt = Object.keys(RUNE_TREES).find((x) => x !== tId);
            curLo.secondaryTree = alt;
            curLo.secondaryMinors = [RUNE_TREES[alt].rows[0][0].id, RUNE_TREES[alt].rows[1][0].id];
          }
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'set-ks' && curLo) { curLo.keystoneId = el.getAttribute('data-ks'); soundEngine.playClick(); return this.render(); }
        if (act === 'set-classic-ks' && curLo) { curLo.keystoneId = el.getAttribute('data-ks'); soundEngine.playClick(); return this.render(); }
        if (act === 'set-pminor' && curLo) {
          curLo.primaryMinors[Number(el.getAttribute('data-row'))] = el.getAttribute('data-rune');
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'set-stree' && curLo) {
          const tId = el.getAttribute('data-tree');
          curLo.secondaryTree = tId;
          curLo.secondaryMinors = [RUNE_TREES[tId].rows[0][0].id, RUNE_TREES[tId].rows[1][0].id];
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'set-sminor' && curLo) {
          const rId = el.getAttribute('data-rune');
          const list = (curLo.secondaryMinors || []).filter((x) => x !== rId);
          list.push(rId);
          curLo.secondaryMinors = list.slice(-2);
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'set-shard' && curLo) {
          curLo.shards[Number(el.getAttribute('data-row'))] = el.getAttribute('data-shard');
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'select-spell-slot') {
          this.activeSpellSlot = el.getAttribute('data-slot') === 'D' ? 'D' : 'F';
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'swap-spell-df' && curLo) {
          const tmp = curLo.spellD;
          curLo.spellD = curLo.spellF;
          curLo.spellF = tmp;
          soundEngine.playClick();
          return this.render();
        }
        if ((act === 'set-spell' || act === 'set-spellf') && curLo) {
          const sp = el.getAttribute('data-spell');
          const slotKey = act === 'set-spellf' ? 'F' : (this.activeSpellSlot === 'D' ? 'D' : 'F');
          if (slotKey === 'D') {
            if (curLo.spellF === sp) curLo.spellF = curLo.spellD;
            curLo.spellD = sp;
          } else {
            if (curLo.spellD === sp) curLo.spellD = curLo.spellF;
            curLo.spellF = sp;
          }
          soundEngine.playSpell(sp);
          return this.render();
        }
        if (act === 'reset-loadout' && this.bp) {
          const mech = resolveSeasonMechanics(this.config.seasonId, this.config.date);
          const slot = this.bp.picks[this.bp.userSide].find((s) => s.role === curRole);
          const c = slot?.champId ? this.championsById[slot.champId] : null;
          this.loadouts[this.bp.userSide][curRole] = getDefaultLoadout(curRole, c?.archetype || 'balanced', mech.seasonNum);
          soundEngine.playClick();
          return this.render();
        }

        if (act === 'toggle-scrim-override') {
          this.isScrim = !this.isScrim;
          if (this.isScrim) {
            this.activeEraPlayerMatch = null;
            this.config.tournament = '内部训练赛（Scrims · 保密）';
            this.showManualOverride = true;
            this.toast('🧪 已切换为内部训练赛模式（不记积分榜 · 禁出虎扑/抗吧 · 可自由换对手）');
          } else {
            if (this.eraWorld) {
              this.syncPlayerMatchFromEraWorld(null, { forceOfficial: true });
            } else {
              this.config.tournament = 'LPL 常规赛';
            }
            this.toast('⚔️ 已切回正式公开赛模式');
          }
          return this.render();
        }
        if (act === 'to-bp-report') return this.enterBpReportStage();
        if (act === 'back-to-bp') { this.stage = 'BP'; return this.render(); }
        if (act === 'rebuild-bp-report') { this.bpExtraNote = this.shellEl.querySelector('#em-bp-extra')?.value || ''; return this.enterBpReportStage(); }
        if (act === 'copy-bp-report') {
          const r = await copyText(this.shellEl.querySelector('#em-bp-directive-box')?.value || this.bpDirective);
          return this.toast(r.ok ? '第 1 轮 BP 战报已复制！' : '复制失败');
        }
        if (act === 'send-bp-report') {
          return this.runExclusiveAsync('send-bp-report', async () => {
            const r = await sendDirectiveToSillyTavern(this.shellEl.querySelector('#em-bp-directive-box')?.value || this.bpDirective, null);
            this.toast(r.message);
          });
        }
        if (act === 'start-sim') return this.startSimStage();
        if (act === 'sim-choice') {
          const choiceId = el.getAttribute('data-choice');
          const res = stepSimNode(this.sim, choiceId, this.spellsByChampId);
          if (res.ok) {
            this.showStatsDrawer = false;
            this.simViewMode = 'SKIRMISH';
            const casters = pickSeasonCasters(this.seasons[this.config.seasonId]);
            this.pushLiveReaction(reactToSimEvent({ event: res.event, sim: this.sim, casters }));
            this.activeClashPopup = {
              tacticDuel: res.event.tacticDuel,
              processNote: res.event.processNote || '',
              soloKills: res.event.soloKills || [],
              areaLabel: res.skirmish?.areaLabel || '',
              playerTraits: res.event.playerTraits || [],
              voiceCallOutcome: res.event.voiceCallOutcome || null,
              stageCompleted: res.stageCompleted,
              completedStageName: res.completedStageName,
            };
            this.pendingStageAfterSkirmish = res.stageCompleted && this.reportSendMode === 'STAGE'
              ? { stageName: res.completedStageName }
              : null;
            this.render();
          }
          return;
        }
        if (act === 'dismiss-clash-popup') {
          this.activeClashPopup = null;
          this.playSkirmishTimeline();
          return;
        }
        if (act === 'back-to-map') {
          this.clearSkirmishTimers();
          this.simViewMode = 'MAP';
          if (this.pendingStageAfterSkirmish && !this.sim?.finished) {
            this.pendingStageSendModal = this.pendingStageAfterSkirmish;
            this.pendingStageAfterSkirmish = null;
          }
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'show-skirmish' || act === 'replay-skirmish') {
          this.simViewMode = 'SKIRMISH';
          this.playSkirmishTimeline();
          return;
        }
        if (act === 'toggle-realism-mode') {
          this.realismMode = this.realismMode === 'LEGEND' ? 'REALISTIC' : 'LEGEND';
          if (this.sim) setSimRealismMode(this.sim, this.realismMode);
          soundEngine.playClick();
          this.toast(
            this.realismMode === 'LEGEND'
              ? '⚡ 已切换为「传奇主角模式」：保留爽文主角光环与高分单核统治力'
              : '🏆 已切换为「真实5v5电竞」：玩家与NPC平等博弈，团队短板真实拖累、单点血C可能遗憾拿SVP'
          );
          return this.render();
        }
        if (act === 'toggle-report-mode') {
          this.reportSendMode = this.reportSendMode === 'STAGE' ? 'FULL' : 'STAGE';
          soundEngine.playClick();
          this.toast(this.reportSendMode === 'STAGE' ? '📤 已切换为「分阶段发送」：每打完 1 个阶段可直接发给 AI 细写' : '📦 已切换为「整场发送」：打完 4 阶段后统一发给 AI');
          return this.render();
        }
        if (act === 'toggle-shop') {
          this.showShopModal = !this.showShopModal;
          if (this.showShopModal) this.showStatsDrawer = false;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'shop-cat') { this.shopCategory = el.getAttribute('data-cat') || 'ALL'; return this.render(); }
        if (act === 'shop-stat') { this.shopStatFilter = el.getAttribute('data-stat') || 'ALL'; return this.render(); }
        if (act === 'shop-mobile-tab') {
          this.shopMobileTab = el.getAttribute('data-tab') === 'DETAIL' ? 'DETAIL' : 'CATALOG';
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'shop-autobuy' && this.sim) {
          const beforeCount = (this.sim.shop?.inventoryIds || []).length;
          const beforeGold = this.sim.shop?.unspentGold ?? 0;
          protagonistAutoBuy(this.sim);
          const afterGold = this.sim.shop?.unspentGold ?? 0;
          const spent = beforeGold - afterGold;
          soundEngine.playClick();
          this.toast(spent > 0 ? `⚡ 一键补装完成！共花费 ${spent}G（当前 ${(this.sim.shop?.inventoryIds || []).length}/6 格）` : `当前金币 ${afterGold}G 暂无需补装或装备栏已满`);
          if ((this.sim.shop?.inventoryIds || []).length !== beforeCount || spent > 0) this.shopSelectedBagSlot = null;
          return this.render();
        }
        if (act === 'shop-select') {
          this.shopSelectedItemId = el.getAttribute('data-item-id');
          this.shopSelectedBagSlot = null;
          return this.render();
        }
        if (act === 'shop-bag-select') {
          this.shopSelectedBagSlot = Number(el.getAttribute('data-slot'));
          this.shopSelectedItemId = el.getAttribute('data-item-id');
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'shop-buy') {
          const id = el.getAttribute('data-item-id');
          const r = protagonistBuyItem(this.sim, id);
          if (r.ok) {
            this.shopSelectedBagSlot = null;
            soundEngine.playClick();
            this.toast(`✅ 已购买【${r.item.name}】（花费 ${r.spent}G，余额 ${r.gold}G）`);
          } else {
            this.toast(`⚠️ ${r.reason}`);
          }
          return this.render();
        }
        if (act === 'shop-sell') {
          const slot = Number(el.getAttribute('data-slot'));
          const r = protagonistSellItem(this.sim, slot);
          if (r.ok) {
            this.shopSelectedBagSlot = null;
            soundEngine.playClick();
            this.toast(`💰 已出售【${r.soldItem.name}】，返还 ${r.refund}G`);
          }
          return this.render();
        }
        if (act === 'sim-special-choice') {
          const optId = el.getAttribute('data-special-opt');
          const r = resolveSpecialChoice(this.sim, optId);
          if (r.ok) {
            soundEngine.playClick();
            if (r.message) this.toast(r.message);
            if (r.openShop) this.showShopModal = true;
            if (r.finished) return this.enterMatchReportStage();
          }
          return this.render();
        }
        if (act === 'send-stage-report' || act === 'stage-modal-send') {
          const fromIdx = this.sim?.sentEventUpTo || 0;
          const toIdx = (this.sim?.events?.length || 1) - 1;
          const stageDir = compileStageDirective({
            sim: this.sim,
            fromEventIndex: fromIdx <= toIdx ? fromIdx : toIdx,
            toEventIndex: toIdx,
            seasonInfo: this.seasons[this.config.seasonId],
            isScrim: Boolean(this.isScrim),
            promptStyle: this.reportPromptStyle || 'realistic',
          });
          if (!stageDir) return this.toast('暂无可发送的阶段战报');
          const r = await sendDirectiveToSillyTavern(stageDir, null);
          if (r.ok) {
            this.sim.sentEventUpTo = this.sim.events.length;
            this.pendingStageSendModal = null;
            this.pendingStageAfterSkirmish = null;
            if (!this.sim.sentStageIndices) this.sim.sentStageIndices = [];
            if (!this.sim.sentStageIndices.includes(toIdx)) this.sim.sentStageIndices.push(toIdx);
          }
          this.toast(r.ok ? `📤 已发送截至第 ${this.sim.minute} 分钟的完整阶段战报给正文 AI！` : r.message);
          return this.render();
        }
        if (act === 'stage-modal-save') {
          this.pendingStageSendModal = null;
          soundEngine.playClick();
          this.toast('📦 已暂存本阶段战报，下个阶段结束后可一键合并发送！');
          return this.render();
        }
        if (act === 'stage-modal-shop') {
          this.pendingStageSendModal = null;
          this.showShopModal = true;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'toggle-unified-shotcall' && this.sim) {
          this.sim.unifiedShotcall = !this.sim.unifiedShotcall;
          this.unifiedShotcallDefault = this.sim.unifiedShotcall;
          if (this.sim.unifiedShotcall) this.sim.activeVoiceCall = null;
          soundEngine.playClick();
          this.toast(this.sim.unifiedShotcall ? '🎯 已开启「队内战术已统一」：全队服从指挥，不强行触发指挥分歧！' : '🎙️ 已恢复队友随机临场语音建议');
          return this.render();
        }
        if (act === 'open-history-report') {
          this.viewingHistoryGameNum = Number(el.getAttribute('data-gnum')) || null;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'close-history-report') {
          this.viewingHistoryGameNum = null;
          return this.render();
        }
        if (act === 'copy-history-report') {
          const txt = this.shellEl.querySelector('#em-history-report-box')?.value || '';
          const r = await copyText(txt);
          return this.toast(r.ok ? '历史局战报已复制！' : '复制失败');
        }
        if (act === 'send-history-report') {
          return this.runExclusiveAsync('send-history-report', async () => {
            const gNum = Number(el.getAttribute('data-gnum'));
            const g = (this.series.gameHistory || []).find((x) => x.gameNum === gNum);
            const txt = this.shellEl.querySelector('#em-history-report-box')?.value || g?.directive || '';
            const r = await sendDirectiveToSillyTavern(txt, g?.simRef ? buildMvuSyncPatch(g.simRef) : null);
            if (r.ok && g) {
              g.sent = true;
              if (!this.isScrim && this.eraWorld?.meta?.pendingStorySync) this.awaitingCoachStoryReply = true;
              this.viewingHistoryGameNum = null;
            }
            this.toast(r.message);
            this.render();
          });
        }
        if (act === 'series-rollback-prev-game') {
          const hist = this.series.gameHistory || [];
          const prev = hist[hist.length - 1];
          if (!prev) return this.toast('当前没有可回退的上一局记录');
          if (this.bpAiTimer) { clearTimeout(this.bpAiTimer); this.bpAiTimer = null; }
          if (prev.userSide && prev.userSide !== this.config.userSide) {
            swapSideRosterOverrides(this.customRosterOverrides);
          }
          this.sideSelectionNote = '';
          this.bpSnapshotBeforeAuto = null;
          this.bpAutoPendingConfirm = false;
          this.series.gameNum = prev.gameNum;
          this.series.scoreBlue = prev.scoreBlueAfter;
          this.series.scoreRed = prev.scoreRedAfter;
          this.series.fearlessUsedIds = [...(prev.fearlessAfter || [])];
          this.config.blueTeamTag = prev.blueTag;
          this.config.redTeamTag = prev.redTag;
          this.config.userSide = prev.userSide;
          if (prev.simRef) this.sim = prev.simRef;
          if (prev.bpRef) this.bp = prev.bpRef;
          this.matchDirective = prev.directive || this.matchDirective;
          this.bpDirective = prev.bpDirective || this.bpDirective;
          this.stage = 'MATCH_REPORT';
          soundEngine.playClick();
          this.toast(`↩️ 已安全回退到第 ${prev.gameNum} 局结算页面（可补发战报或局间换人）！`);
          return this.render();
        }
        if (act === 'open-series-sub-modal') {
          this.showSeriesSubModal = true;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'close-series-sub-modal') {
          this.showSeriesSubModal = false;
          return this.render();
        }
        if (act === 'apply-series-sub') {
          const changes = [];
          for (const side of ['BLUE', 'RED']) {
            const tag = side === 'BLUE' ? this.config.blueTeamTag : this.config.redTeamTag;
            const curPlayers = this.getTeamPlayers(tag, side);
            const overrideKey = resolveRosterOverrideKey(side, tag, this.config.blueTeamTag, this.config.redTeamTag);
            for (const p of curPlayers) {
              if (p.isProtagonist) continue;
              const ignEl = this.shellEl.querySelector(`[data-sub-side="${side}"][data-sub-role="${p.role}"][data-sub-field="ign"]`);
              const ovrEl = this.shellEl.querySelector(`[data-sub-side="${side}"][data-sub-role="${p.role}"][data-sub-field="ovr"]`);
              const nextIgn = String(ignEl?.value || '').trim();
              const nextOvr = Math.max(55, Math.min(99, Number(ovrEl?.value) || p.ovr || 78));
              if (nextIgn && (nextIgn !== p.ign || Math.round(nextOvr) !== Math.round(p.ovr || 78))) {
                if (!this.customRosterOverrides[overrideKey]) this.customRosterOverrides[overrideKey] = {};
                this.customRosterOverrides[overrideKey][p.role] = { ign: nextIgn, ovr: nextOvr };
                if (nextIgn !== p.ign) {
                  changes.push(`${tag} ${ROLE_CN[p.role]} 换上替补 ${nextIgn}（替换 ${p.ign}）`);
                }
              }
            }
          }
          if (changes.length) {
            this.seriesSubNote = changes.join('；');
            if (this.stage === 'BP' && this.bp) {
              // 若已在 BP 阶段，同步更新 BP 阵容里的选手显示名与战力
              for (const side of ['BLUE', 'RED']) {
                const tag = side === 'BLUE' ? this.config.blueTeamTag : this.config.redTeamTag;
                const updated = this.getTeamPlayers(tag, side);
                for (const slot of this.bp.picks?.[side] || []) {
                  const hit = updated.find((x) => x.role === slot.role);
                  if (hit) slot.player = hit;
                }
              }
            }
            this.toast(`🔄 局间换人已生效：${this.seriesSubNote}`);
          } else {
            this.toast('阵容无变动');
          }
          this.showSeriesSubModal = false;
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'to-match-report') return this.enterMatchReportStage();
        if (act === 'rebuild-match-report') {
          this.matchExtraNote = this.shellEl.querySelector('#em-match-extra')?.value || '';
          this.rebuildCurrentMatchDirective();
          return this.render();
        }
        if (act === 'copy-match-report') {
          const r = await copyText(this.shellEl.querySelector('#em-match-directive-box')?.value || this.matchDirective);
          return this.toast(r.ok ? '第 2 轮赛后战报已复制！' : '复制失败');
        }
        if (act === 'send-match-report') {
          return this.runExclusiveAsync('send-match-report', async () => {
            if (this.defeatGbConfig?.enabled && this.defeatGbConfig.duration === 'permanent' && this.defeatGbConfig.targetIgn) {
              const hit = findPersonInDb(this.esportsDb, this.liveDbIndex, this.defeatGbConfig.targetIgn, this.overlay);
              if (hit?.key) {
                togglePersonGenderBend(this.overlay, hit.key, true);
                saveArchiveOverlay(this.overlay);
                this.refreshLiveDbInjection();
              }
            }
            const r = await sendDirectiveToSillyTavern(this.shellEl.querySelector('#em-match-directive-box')?.value || this.matchDirective, buildMvuSyncPatch(this.sim));
            if (r.ok) {
              const curH = (this.series.gameHistory || []).find((x) => x.gameNum === this.series.gameNum);
              if (curH) curH.sent = true;
              if (!this.isScrim && this.eraWorld?.meta?.pendingStorySync && this.isCurrentSeriesOver()) {
                this.awaitingCoachStoryReply = true;
              }
            }
            this.toast(r.message);
            if (r.ok) this.close();
          });
        }
        if (act === 'next-game' || act === 'next-game-side') {
          const prevEntry = (this.series.gameHistory || []).find((x) => x.gameNum === this.series.gameNum);
          const unsentWarn = prevEntry && !prevEntry.sent ? `（提示：第 ${prevEntry.gameNum} 局战报未发，随时可在顶部点「📜 G${prevEntry.gameNum}」补发或「↩️ 回退上一局」）` : '';
          this.series.gameNum += 1;
          this.bpExtraNote = '';
          this.matchExtraNote = '';
          const userTeamTag = this.config.userSide === 'BLUE' ? this.config.blueTeamTag : this.config.redTeamTag;
          const enemyTeamTag = this.config.userSide === 'BLUE' ? this.config.redTeamTag : this.config.blueTeamTag;
          let nextUserSide = this.config.userSide;
          if (act === 'next-game-side') {
            nextUserSide = el.getAttribute('data-side') === 'RED' ? 'RED' : 'BLUE';
            this.sideSelectionNote = `上局败方 ${userTeamTag}（主角方）行使优先选边权，第 ${this.series.gameNum} 局主动选择了${nextUserSide === 'BLUE' ? '蓝色方（先选优势）' : '红色方（Counter 康特位）'}`;
          } else {
            // 败方 AI 行使选边权：75% 选蓝抢一选，25% 选红留 Counter
            const aiPickBlue = (this.series.gameNum + this.series.scoreBlue + this.series.scoreRed) % 4 !== 0;
            nextUserSide = aiPickBlue ? 'RED' : 'BLUE';
            this.sideSelectionNote = `上局败方 ${enemyTeamTag} 行使优先选边权，第 ${this.series.gameNum} 局选择了${aiPickBlue ? '蓝色方' : '红色方'}，主角方 ${userTeamTag} 位于${nextUserSide === 'BLUE' ? '蓝色方' : '红色方'}`;
          }
          if (nextUserSide !== this.config.userSide) {
            // 换边时同步互换 series 蓝红比分与内战侧边手动名单，保证比分与改名角色永远跟着战队走
            const tmpScore = this.series.scoreBlue;
            this.series.scoreBlue = this.series.scoreRed;
            this.series.scoreRed = tmpScore;
            swapSideRosterOverrides(this.customRosterOverrides);
          }
          this.config.userSide = nextUserSide;
          this.config.blueTeamTag = nextUserSide === 'BLUE' ? userTeamTag : enemyTeamTag;
          this.config.redTeamTag = nextUserSide === 'BLUE' ? enemyTeamTag : userTeamTag;
          this.toast(`🔄 ${this.sideSelectionNote}${unsentWarn}`);
          return this.startBpStage();
        }
        if (act === 'new-series') {
          this.series = { bo: this.config.bo, gameNum: 1, scoreBlue: 0, scoreRed: 0, fearlessUsedIds: [], prevGameSummary: null, gameHistory: [] };
          this.seriesSubNote = '';
          this.viewingHistoryGameNum = null;
          this.stage = 'SETUP';
          return this.render();
        }
        } catch (err) {
          console.error('[EsportsMatch] click handler error:', act, err);
          this.toast(`⚠️ 操作异常（${act}）：${err?.message || err}`);
        }
      });
    });
  }
}
