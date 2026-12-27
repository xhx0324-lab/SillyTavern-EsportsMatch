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
} from '../engine/report_compiler.js';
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
  loadArchiveOverlay,
  saveArchiveOverlay,
  getRecentChatText,
  applyLiveDbExtensionPrompt,
  subscribeStLiveDbHook,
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
    .replace(/"/g, '&quot;');
}

export class EsportsMatchApp {
  constructor({ seasons, champions, seasonMeta = {}, highlightIndex = {}, esportsDb = { people: {}, clubs: {} }, mountRoot = document.body }) {
    this.seasons = seasons;
    this.champions = champions;
    this.seasonMeta = seasonMeta;
    this.highlightIndex = highlightIndex;
    this.esportsDb = esportsDb || { people: {}, clubs: {} };
    this.liveDbIndex = buildLiveDbIndex(this.esportsDb);
    this.championsById = Object.fromEntries(champions.map((c) => [c.id, c]));
    this.championAliasIndex = buildChampionAliasIndex(champions);
    this.mountRoot = mountRoot;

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
    };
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
    this.lastInjectionInfo = { matchedPeople: [], matchedClubs: [], text: '' };

    this.ctx = readProtagonistContext();
    this.config = this.buildDefaultConfig(this.ctx);
    this.series.bo = this.config.bo;
    const initYear = Number(String(this.config.date || '').slice(0, 4)) || (2010 + resolveSeasonMechanics(this.config.seasonId, this.config.date).seasonNum);
    this.overlay = loadArchiveOverlay(initYear);
    this.bp = null;
    this.sim = null;
  }

  initLiveDbAutoInjection() {
    this.refreshLiveDbInjection();
    subscribeStLiveDbHook(() => this.refreshLiveDbInjection());
  }

  refreshLiveDbInjection() {
    const fresh = readProtagonistContext();
    if (fresh.fromLiveCard) {
      this.ctx = fresh;
      const yr = Number(String(fresh.date || '').slice(0, 4)) || 2025;
      this.overlay = loadArchiveOverlay(yr);
    }
    const curYear = Number(String(this.config.date || '').slice(0, 4)) || 2025;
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
      seasonId: this.config.seasonId,
      region: this.ctx.region || 'LPL',
      location: this.ctx.location || '',
      seasonObj: this.seasons[this.config.seasonId] || null,
      dateStr: this.config.date,
      currentYear: curYear,
      ntlMode: this.ctx.ntlMode || '自然暗流',
      genderBendMode: this.ctx.genderBendMode || '关闭',
    });
    if (info.eventTimer?.shouldTrigger && this.config.date) {
      this.overlay.lastEventDate = String(this.config.date).slice(0, 10);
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
    this.launcherEl.className = 'em-launcher';
    this.launcherEl.title = '点击打开赛场模拟器 · 按住可自由拖动位置';
    this.launcherEl.innerHTML = `<span class="em-launcher-ico">⚔️</span><span class="em-launcher-txt">赛场模拟</span>`;
    this.mountRoot.appendChild(this.launcherEl);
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
    setTimeout(applySaved, 0);
    window.addEventListener('resize', applySaved);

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
        this.open();
      }
    };
    btn.addEventListener('pointerup', finishDrag);
    btn.addEventListener('pointercancel', finishDrag);
  }

  emAsset(rel) {
    return new URL(`../assets/em/${rel}`, import.meta.url).href;
  }

  getTeamLogoHtml(tag) {
    const t = String(tag || '').toUpperCase();
    const fn = this.highlightIndex?.teamIcons?.[t];
    if (!fn) return '';
    return `<img class="em-team-logo" src="${esc(this.emAsset('teams/' + fn))}" alt="${esc(t)}" />`;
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
    soundEngine.dispose();
    this.launcherEl?.remove();
    this.overlayEl?.remove();
    this.bgmInput?.remove();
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

  open() {
    this.isOpen = true;
    if (window.innerWidth <= 900 && document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      try { document.activeElement.blur(); } catch (_) {}
    }
    const fresh = readProtagonistContext();
    if (fresh.fromLiveCard && this.stage === 'SETUP') {
      const recentChat = getRecentChatText(3);
      this.ctx = fresh;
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
      const onVp = () => { if (this.isOpen) this.syncMobileViewport(); };
      window.addEventListener('resize', onVp);
      window.visualViewport?.addEventListener?.('resize', onVp);
      window.visualViewport?.addEventListener?.('scroll', onVp);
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
        el.style.top = `${6 + lane * 28}px`;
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
    const liveTransferMap = this.ctx?.transfersByTeam?.[tagKey] || {};
    const liveOwnMap = isUserTeam ? (this.ctx?.ownLineup || {}) : {};
    const overrideKey = resolveRosterOverrideKey(side, tag, this.config.blueTeamTag, this.config.redTeamTag);
    const manualMap = this.customRosterOverrides?.[overrideKey] || {};

    return ROLES.map((role, idx) => {
      const isProtag = isUserTeam && role === this.config.userRole;
      let ign = '';
      let source = 'history';
      if (isProtag) {
        ign = this.config.userIgn;
        source = 'protag';
      } else if (manualMap[role]) {
        ign = manualMap[role];
        source = 'manual';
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
      if (isProtag && Object.keys(this.ctx.ability || {}).length) {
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
        ovr = prof.ovr;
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
        age: isProtag ? (Number(this.ctx.age) || 19) : null,
        advantages: isProtag ? (this.ctx.advantages || []) : [],
        weaknesses: isProtag ? (this.ctx.weaknesses || []) : [],
        fullName: formatPlayerFullName(tag, ign),
        isProtagonist: isProtag,
        ability,
        ovr,
        condition: isProtag ? this.ctx.condition : 90,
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
      setTimeout(() => {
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
      },
      mechanics: mech,
      championsById: this.championsById,
      seasonInfo: this.seasons[this.config.seasonId],
      coaches: this.bpCoaches,
      extraNote: this.bpExtraNote,
      sideSelectionNote: this.sideSelectionNote || '',
      isScrim: Boolean(this.isScrim),
    });
    this.stage = 'BP_REPORT';
    soundEngine.playClick();
    this.render();
  }

  async startSimStage() {
    if (!this.bp?.finished) return;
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
  }

  enterMatchReportStage() {
    if (!this.sim?.finished) return;
    if (this.sim.winner === 'BLUE') this.series.scoreBlue += 1;
    else this.series.scoreRed += 1;
    for (const s of [...this.bp.picks.BLUE, ...this.bp.picks.RED]) {
      if (s.champId && !this.series.fearlessUsedIds.includes(s.champId)) {
        this.series.fearlessUsedIds.push(s.champId);
      }
    }
    const loserSide = this.sim.winner === 'BLUE' ? 'RED' : 'BLUE';
    this.series.prevGameSummary = {
      gameNum: this.series.gameNum,
      winnerTag: this.sim.teams[this.sim.winner]?.tag || '',
      loserTag: this.sim.teams[loserSide]?.tag || '',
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
    this.matchDirective = compileMatchDirective({
      sim: this.sim,
      bp: this.bp,
      championsById: this.championsById,
      seasonInfo: this.seasons[this.config.seasonId],
      extraNote: this.matchExtraNote,
      genderBendMode: this.ctx.genderBendMode || '关闭',
      defeatGbConfig: this.defeatGbConfig,
      isScrim: Boolean(this.isScrim),
    });
    soundEngine.playPhysicalImpact(true);
    setTimeout(() => {
      soundEngine.playAnnouncerCallout(this.sim.winner === this.sim.userSide ? 'VICTORY' : 'DEFEAT');
    }, 650);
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

  renderTopBroadcast() {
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
      BP: this.bp?.finished
        ? '最后 20 秒整备与分路 · 调整召唤师技能、当季符文与换位'
        : `赛场 BP 对弈 · 当前：${step?.side === 'BLUE' ? '蓝方' : '红方'} ${step?.phase || ''}`,
      BP_REPORT: '第 1 轮导演战报 · 发送 BP 与符文给酒馆 AI',
      SIM: this.simViewMode === 'SKIRMISH'
        ? `⚔️ 赛场高光特写镜头 · ${this.sim?.minute || 0}:00`
        : `🗺️ 召唤师峡谷实时指挥 · ${this.sim?.minute || 0}:00（${this.sim?.mapAsset?.eraLabel || ''}）`,
      MATCH_REPORT: '第 2 轮导演战报 · 发送赛后数据与 MVP 给酒馆 AI',
    };

    return `
      <div class="em-top-broadcast">
        <div class="em-team-hdr">
          <div class="em-team-line">
            ${this.getTeamLogoHtml(this.config.blueTeamTag)}
            <span class="em-team-pill blue">${esc(this.config.blueTeamTag)} · 蓝色方${this.config.userSide === 'BLUE' ? '（玩家）' : '（AI）'}</span>
          </div>
          <div class="em-top-bans">${renderBans('BLUE')}</div>
        </div>

        <div class="em-center-hdr">
          <div class="em-meta-strip">📅 ${esc(mech.date)} · ${esc(this.config.tournament)} · ${esc(mech.seasonId)} · ${mech.banCountPerTeam * 2}-Ban</div>
          <div class="em-phase-title">${titles[this.stage] || ''}</div>
          <div class="em-toolbar-row">
            <span class="em-score-pill">${esc(this.config.bo)} · 第 ${this.series.gameNum} 局｜${esc(this.config.blueTeamTag)} ${this.series.scoreBlue} : ${this.series.scoreRed} ${esc(this.config.redTeamTag)}${this.config.bo === 'BO5' && this.series.gameNum === 5 && (parseInt(String(this.config.seasonId || 'S15').replace(/\D/g, ''), 10) || 15) >= 2 ? ' · 🔥 战歌响起' : ''}</span>
            ${this.isScrim ? `<button class="em-btn" data-act="toggle-scrim-override" style="border-color:#38bdf8;color:#7dd3fc;background:rgba(14,165,233,0.16);" title="已根据正文自动识别为内部训练赛（禁止出虎扑/抗吧/二路），点击可手动切回正式赛">🧪 自动识别：内部训练赛</button>` : ''}
            <button class="em-btn" data-act="toggle-db-panel">📚 联盟资料库 (${Object.keys(this.esportsDb?.people || {}).length})</button>
            <button class="em-btn" data-act="toggle-sfx">${soundEngine.sfxEnabled ? '🔊 音效/语音' : '🔇 静音'}</button>
            <button class="em-btn" data-act="toggle-bgm">${soundEngine.bgmEnabled ? '🎵 官方BP曲' : '🎵 音乐关'}</button>
            <button class="em-btn" data-act="import-bgm">📂 换本地BGM</button>
            <button class="em-btn" data-act="toggle-danmaku">${this.danmakuEnabled ? '💬 弹幕开' : '💬 弹幕关'}</button>
            <button class="em-btn em-btn-close-hl" data-act="close">✕ 收起</button>
          </div>
        </div>

        <div class="em-team-hdr right">
          <div class="em-team-line">
            <span class="em-team-pill red">${esc(this.config.redTeamTag)} · 红色方${this.config.userSide === 'RED' ? '（玩家）' : '（AI）'}</span>
            ${this.getTeamLogoHtml(this.config.redTeamTag)}
          </div>
          <div class="em-top-bans">${renderBans('RED')}</div>
        </div>
      </div>
    `;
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
    if (!this.shellEl) return;
    let bodyHtml = '';
    if (this.stage === 'SETUP') bodyHtml = this.renderSetup();
    else if (this.stage === 'BP') bodyHtml = this.renderBpThreeCol();
    else if (this.stage === 'BP_REPORT') bodyHtml = this.renderBpReport();
    else if (this.stage === 'SIM') bodyHtml = this.renderSimStage();
    else bodyHtml = this.renderMatchReport();

    const latestCaster = this.liveComments[0];
    const footerHtml = `
      <div class="em-footer-bar">
        <div class="em-footer-caster" style="min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          ${
            latestCaster
              ? `<span style="color:#ff4d5a;font-weight:900;margin-right:6px;">● LIVE</span><strong style="color:#dfc184;">${esc(latestCaster.speaker)}：</strong><span style="color:#dce5f2;">${esc(latestCaster.text)}</span>`
              : `<span style="color:#8d9aab;">《电竞之路 V2.5》赛场模拟客户端 · S1-S16 时代装备/地图/符文/官方语音就绪</span>`
          }
        </div>
        <div style="display:flex;gap:8px;flex-shrink:0;">
          ${this.stage === 'SETUP' ? `<button class="em-btn em-btn-gold" style="padding:7px 20px;" data-act="start-bp">进入赛场 BP 棋盘 →</button>` : ''}
          ${this.stage === 'BP' && this.bp?.finished ? `<button class="em-btn em-btn-gold" style="padding:7px 18px;" data-act="to-bp-report">确认最终分路 · 生成第 1 轮 BP 战报 →</button>` : ''}
          ${this.stage === 'BP' && this.bp?.finished ? `<button class="em-btn em-btn-blue" style="padding:7px 14px;" data-act="start-sim">跳过发BP直接开打 →</button>` : ''}
        </div>
      </div>
    `;

    const bpBgHtml = this.stage === 'BP'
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

    const dbModalHtml = this.showDbPanel ? this.renderDbPanelOverlay() : '';
    const shopModalHtml = this.stage === 'SIM' && this.showShopModal ? this.renderShopModal() : '';
    const clashModalHtml = this.stage === 'SIM' && this.activeClashPopup ? this.renderClashPopupModal() : '';
    const stageSendModalHtml = this.stage === 'SIM' && this.pendingStageSendModal ? this.renderStageSendModal() : '';
    this.shellEl.innerHTML = `${bpBgHtml}${this.renderTopBroadcast()}<div class="em-body" style="z-index:1;">${bodyHtml}</div>${footerHtml}${dbModalHtml}${shopModalHtml}${clashModalHtml}${stageSendModalHtml}${cinematicHtml}`;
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
        detailHtml = `
          ${coachCardHtml}
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
            <div>
              <strong style="font-size:18px;color:#ffd875;">${esc(sel.id)}</strong>
              <span style="color:#b2bfd0;margin-left:8px;">${esc(sel.name || '')} · ${esc((sel.types || []).join('/'))} · ${esc(sel.birth || '')}</span>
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
                    ${Object.entries(prof.ability).map(([k, v]) => `<span>${k} <strong>${v}</strong></span>`).join('')}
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
          <div style="border:1px solid rgba(200,170,110,0.3);border-radius:4px;overflow-y:auto;background:rgba(6,14,28,0.85);">${listHtml}</div>
          <div style="border:1px solid rgba(200,170,110,0.3);border-radius:4px;padding:12px;overflow-y:auto;background:rgba(6,14,28,0.85);">${this.dbCreateOpen ? this.renderCreatePersonForm() : detailHtml}</div>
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
    const teamOpts = (sel) =>
      teams.map((t) => `<option value="${esc(t.tag)}" ${t.tag === sel ? 'selected' : ''}>${esc(t.tag)}（${esc(t.tier)}）</option>`).join('');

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
          <div style="display:flex;gap:8px;">
            <button class="em-btn" data-act="sync-card">↻ 同步角色卡变量</button>
            <button class="em-btn" data-act="toggle-manual">${this.showManualOverride ? '▲ 收起手动调整' : '⚙️ 手动切换赛季/对阵（预览用）'}</button>
          </div>
        </div>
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
        ? `<div style="padding:4px 8px;margin-bottom:4px;border-radius:4px;border:1px solid ${isRed ? 'rgba(232,64,87,0.45)' : 'rgba(10,200,249,0.45)'};background:rgba(5,12,24,0.82);font-size:11px;display:flex;justify-content:space-between;align-items:center;gap:4px;">
             <span style="color:${isRed ? '#ff99a8' : '#7ce6ff'};font-weight:800;">👔 ${esc(coach.name)}</span>
             <span style="color:#dfc184;font-size:10.5px;">BP ${coach.coachStats?.draft ?? 82} · 运营 ${coach.coachStats?.macro ?? 82}</span>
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
              return `
                <div class="em-player-card ${isRed ? 'red' : ''} ${isTurn ? 'active-turn' : ''} ${isSelected ? 'selected' : ''} ${isSwapSrc ? 'swap-src' : ''}" style="${bgStyle}" data-act="select-prep-role" data-side="${side}" data-role="${slot.role}">
                  <div class="em-hero-circle">${c ? `<img src="${esc(c.icon)}" />` : ROLE_CN[slot.role]}</div>
                  <div class="em-card-info">
                    <div class="em-card-champ">${c ? esc(c.name) : '等待选用'}</div>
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
      <div class="em-champ-grid">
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
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;padding:6px 10px;background:#060e1b;border:1px solid rgba(200,170,110,0.25);">
        <span style="font-size:12px;font-weight:800;color:#fff;">[${ROLE_CN[activeRole]}] ${esc(activeSlot.player.fullName)}</span>
        <span style="font-size:11px;color:#9ba7b8;">召唤师技能 (D/F)：</span>
        ${SUMMONER_SPELLS.map((sp) => `<button class="em-btn ${lo.spellF === sp.id || lo.spellD === sp.id ? 'em-btn-gold' : ''}" style="padding:2px 6px;display:inline-flex;align-items:center;gap:4px;" data-act="set-spellf" data-spell="${esc(sp.id)}"><img src="${esc(sp.icon)}" style="width:16px;height:16px;" />${esc(sp.name)}</button>`).join('')}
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
            <span style="font-size:11px;color:#ffd875;margin-left:10px;">${goldDiff >= 0 ? b.tag : r.tag} +${(Math.abs(goldDiff) / 1000).toFixed(1)}k</span>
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
                return `<div class="em-my5-cell ${p.isProtagonist ? 'protag' : ''}" title="${esc(p.fullName)} · ${esc(p.champName)} · 特性:${esc(p.traitProfile?.name || '均衡')} · 心态:${esc(mMeta.label)} · ${(p.items || []).map((x) => x.name).join('+') || '散件'}">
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
    const invState = { ...invEval.flags, flashReady: sim.shop?.flashReady !== false };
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
    const selCostInfo = selectedItem ? calcEffectiveItemCost(selectedItem, invIds) : { cost: 0, consumedIndices: [] };
    const selFeatsLocked = Boolean(selectedItem?.requiresFeatsQuest && !featsUnlocked);
    const selMythicLocked = Boolean(selectedItem && isItemMythicInSeason(selectedItem, seasonNum) && ownedMythicId);
    const canBuySel = selectedItem && !selFeatsLocked && !selMythicLocked && gold >= selCostInfo.cost && (invIds.length < 6 || selCostInfo.consumedIndices.length > 0);

    // 递归渲染 1:1 LOL 树状合成图（最多展示 3 层：大件 -> 史诗件 -> 基础小件）
    const renderTreeNode = (itemId, depth = 0) => {
      const node = SHOP_ITEMS_BY_ID[String(itemId)];
      if (!node) return '';
      const owned = invIds.some((x) => String(x) === String(node.id));
      const isRoot = depth === 0;
      const children = depth < 2 ? (node.from || []).filter((cid) => SHOP_ITEMS_BY_ID[String(cid)]) : [];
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
                const cInfo = calcEffectiveItemCost(it, invIds);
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
            <input type="text" id="em-shop-search" class="em-textarea" style="width:150px;padding:4px 8px;font-size:11.5px;" value="${esc(this.shopSearchQuery)}" placeholder="🔍 搜索装备名..." />
            <span style="font-size:13px;font-weight:900;color:#ffd875;padding:3px 10px;border-radius:4px;background:rgba(200,170,110,0.18);border:1px solid #dfc184;">💰 ${gold} G</span>
            <button class="em-btn em-btn-close-hl" style="padding:4px 10px;font-size:11px;" data-act="toggle-shop">✕ 关闭</button>
          </div>
        </div>

        <div class="em-shop-cat-row">
          ${SHOP_CATEGORIES.map((c) => `<button class="em-btn ${this.shopCategory === c.id ? 'em-btn-gold' : ''}" style="padding:3px 9px;font-size:11px;" data-act="shop-cat" data-cat="${esc(c.id)}">${esc(c.label)}</button>`).join('')}
        </div>

        <div class="em-shop-body-3col">
          <div class="em-shop-stat-col">
            ${SHOP_STAT_FILTERS.map((f) => `<button class="em-stat-pill ${this.shopStatFilter === f.id ? 'active' : ''}" data-act="shop-stat" data-stat="${esc(f.id)}">${esc(f.label)}</button>`).join('')}
          </div>

          <div class="em-shop-catalog-scroll">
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
                <span style="color:${invState.flashReady ? '#ffd875' : '#9ba7b8'};">${invState.flashReady ? '⚡ 闪现就绪' : '⏳ 闪现冷却'}</span>
              </div>
            </div>
          </div>
        </div>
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
        <div style="position:relative;z-index:1;display:flex;justify-content:space-between;align-items:center;background:rgba(5,11,22,0.78);padding:12px 16px;">
          <div>
            <div style="font-size:20px;font-weight:900;color:#fff5dc;">🏆 ${esc(winTag)} 赢得第 ${this.series.gameNum} 局胜利！（${this.series.scoreBlue} : ${this.series.scoreRed}）${isBo2Draw ? ' · 🤝 BO2 战平（各积1分）' : ''}</div>
            ${mvp ? `<div style="font-size:13px;color:#ffd875;margin-top:4px;font-weight:700;">👑 本局 MVP：${esc(mvp.fullName)}（${esc(mvp.roleCn)} · ${esc(mvp.champName)}）｜KDA ${esc(mvp.kda)}｜伤占 ${mvp.dmgShare ?? 0}%｜视野 ${mvp.vision ?? 0}｜官方分 ${mvp.rating}</div>` : ''}
            ${sim.svp ? `<div style="font-size:12px;color:#93c5fd;margin-top:2px;font-weight:600;">🛡️ 败方 SVP：${esc(sim.svp.fullName)}（${esc(sim.svp.roleCn)} · ${esc(sim.svp.champName)}）｜KDA ${esc(sim.svp.kda)}｜视野 ${sim.svp.vision ?? 0}｜官方分 ${sim.svp.rating}</div>` : ''}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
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
      shopSearch.addEventListener('input', (e) => {
        this.shopSearchQuery = e.target.value;
        const pos = e.target.selectionStart;
        this.render();
        const el = this.shellEl.querySelector('#em-shop-search');
        if (el) { el.focus(); el.setSelectionRange(pos, pos); }
      });
    }

    const gbChk = this.shellEl.querySelector('#em-defeat-gb-chk');
    if (gbChk) {
      gbChk.addEventListener('change', (e) => {
        if (!this.defeatGbConfig) return;
        this.defeatGbConfig.enabled = Boolean(e.target.checked);
        this.matchExtraNote = this.shellEl.querySelector('#em-match-extra')?.value || this.matchExtraNote;
        this.matchDirective = compileMatchDirective({ sim: this.sim, bp: this.bp, championsById: this.championsById, seasonInfo: this.seasons[this.config.seasonId], extraNote: this.matchExtraNote, genderBendMode: this.ctx.genderBendMode || '关闭', defeatGbConfig: this.defeatGbConfig, isScrim: Boolean(this.isScrim) });
        this.render();
      });
    }
    const gbTarget = this.shellEl.querySelector('#em-defeat-gb-target');
    if (gbTarget) {
      gbTarget.addEventListener('change', (e) => {
        if (!this.defeatGbConfig) return;
        this.defeatGbConfig.targetIgn = e.target.value;
        this.matchDirective = compileMatchDirective({ sim: this.sim, bp: this.bp, championsById: this.championsById, seasonInfo: this.seasons[this.config.seasonId], extraNote: this.matchExtraNote, genderBendMode: this.ctx.genderBendMode || '关闭', defeatGbConfig: this.defeatGbConfig, isScrim: Boolean(this.isScrim) });
        this.render();
      });
    }
    const gbDur = this.shellEl.querySelector('#em-defeat-gb-duration');
    if (gbDur) {
      gbDur.addEventListener('change', (e) => {
        if (!this.defeatGbConfig) return;
        this.defeatGbConfig.duration = e.target.value;
        this.matchDirective = compileMatchDirective({ sim: this.sim, bp: this.bp, championsById: this.championsById, seasonInfo: this.seasons[this.config.seasonId], extraNote: this.matchExtraNote, genderBendMode: this.ctx.genderBendMode || '关闭', defeatGbConfig: this.defeatGbConfig, isScrim: Boolean(this.isScrim) });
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
        if (key === 'bo') this.series.bo = val;
        if (key === 'blueTeamTag') delete this.customRosterOverrides['SIDE:BLUE'];
        if (key === 'redTeamTag') delete this.customRosterOverrides['SIDE:RED'];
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
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        const pos = e.target.selectionStart;
        this.render();
        const nextInput = this.shellEl.querySelector('#em-champ-search');
        if (nextInput) { nextInput.focus(); nextInput.setSelectionRange(pos, pos); }
      });
    }

    const dbSearchInput = this.shellEl.querySelector('#em-db-search');
    if (dbSearchInput) {
      dbSearchInput.addEventListener('input', (e) => {
        this.dbSearch = e.target.value;
        const pos = e.target.selectionStart;
        this.render();
        const nextDb = this.shellEl.querySelector('#em-db-search');
        if (nextDb) { nextDb.focus(); nextDb.setSelectionRange(pos, pos); }
      });
    }

    this.shellEl.querySelectorAll('[data-act]').forEach((el) => {
      el.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const act = el.getAttribute('data-act');
        if (act === 'close') return this.close();
        if (act === 'skip-cinematic') return this.closeCinematic();
        if (act === 'toggle-stats') { this.showStatsDrawer = !this.showStatsDrawer; soundEngine.playClick(); return this.render(); }
        if (act === 'toggle-db-panel') {
          this.showDbPanel = !this.showDbPanel;
          if (this.showDbPanel) this.refreshLiveDbInjection();
          soundEngine.playClick();
          return this.render();
        }
        if (act === 'db-tab') { this.dbTab = el.getAttribute('data-tab'); this.dbSelectedKey = null; return this.render(); }
        if (act === 'db-type') { this.dbTypeFilter = el.getAttribute('data-type'); this.dbSelectedKey = null; return this.render(); }
        if (act === 'db-select') { this.dbCreateOpen = false; this.dbSelectedKey = el.getAttribute('data-key'); return this.render(); }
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
        if (act === 'set-spellf' && curLo) {
          const sp = el.getAttribute('data-spell');
          if (sp === 'Flash') { curLo.spellD = 'Flash'; } else { curLo.spellF = sp; }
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
          this.toast(this.isScrim ? '已切换为内部训练赛模式（禁出虎扑/抗吧）' : '已手动切回正式公开赛模式');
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
          const r = await sendDirectiveToSillyTavern(this.shellEl.querySelector('#em-bp-directive-box')?.value || this.bpDirective, null);
          return this.toast(r.message);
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
        if (act === 'shop-auto-buy') {
          const r = protagonistAutoBuy(this.sim);
          this.toast(r.ok ? `⚡ 已一键购入：${r.bought.join('、')}` : '当前金币暂不足以购买下一件推荐装备');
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
        if (act === 'to-match-report') return this.enterMatchReportStage();
        if (act === 'rebuild-match-report') {
          this.matchExtraNote = this.shellEl.querySelector('#em-match-extra')?.value || '';
          this.matchDirective = compileMatchDirective({ sim: this.sim, bp: this.bp, championsById: this.championsById, seasonInfo: this.seasons[this.config.seasonId], extraNote: this.matchExtraNote, genderBendMode: this.ctx.genderBendMode || '关闭', defeatGbConfig: this.defeatGbConfig, isScrim: Boolean(this.isScrim) });
          return this.render();
        }
        if (act === 'copy-match-report') {
          const r = await copyText(this.shellEl.querySelector('#em-match-directive-box')?.value || this.matchDirective);
          return this.toast(r.ok ? '第 2 轮赛后战报已复制！' : '复制失败');
        }
        if (act === 'send-match-report') {
          if (this.defeatGbConfig?.enabled && this.defeatGbConfig.duration === 'permanent' && this.defeatGbConfig.targetIgn) {
            const hit = findPersonInDb(this.esportsDb, this.liveDbIndex, this.defeatGbConfig.targetIgn, this.overlay);
            if (hit?.key) {
              togglePersonGenderBend(this.overlay, hit.key, true);
              saveArchiveOverlay(this.overlay);
              this.refreshLiveDbInjection();
            }
          }
          const r = await sendDirectiveToSillyTavern(this.shellEl.querySelector('#em-match-directive-box')?.value || this.matchDirective, buildMvuSyncPatch(this.sim));
          this.toast(r.message);
          if (r.ok) this.close();
          return;
        }
        if (act === 'next-game' || act === 'next-game-side') {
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
          this.toast(`🔄 ${this.sideSelectionNote}`);
          return this.startBpStage();
        }
        if (act === 'new-series') { this.series = { bo: this.config.bo, gameNum: 1, scoreBlue: 0, scoreRed: 0, fearlessUsedIds: [], prevGameSummary: null }; this.stage = 'SETUP'; return this.render(); }
      });
    });
  }
}
