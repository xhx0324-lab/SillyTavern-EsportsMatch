/**
 * V3.0 悬浮球电竞小手机终端（统一「个人资料主页」+ 独立赛程页 + 社交按人聚合弹窗 + 折叠编年史 + 权限灰锁 + 俱乐部年份换肤）
 */

import { ROLES, ROLE_CN, calcOvr } from '../engine/match_rules.js';
import {
  MAJOR_REGIONS,
  getRegionStandings,
  getClubAverageOvr,
  getFullScheduleOverview,
  getRetiredLegendsForWorld,
  seasonNumToId,
  formatNationalityMeta,
  getClubImportRuleStatus,
  isImportForClub,
} from '../engine/era_sandbox.js';
import { resolveTeamCoach } from '../engine/bp_engine.js';
import {
  COACH_ROLE_ORIGINS,
  FAMILY_BACKGROUNDS,
  COACH_EARLY_PLANS,
  COACH_FIGHT_PLANS,
  COACH_TRAINING_OPTIONS,
  getIdentityPermissions,
} from '../engine/coach_engine.js';
import { resolveClubTheme, buildThemeCssVars } from '../engine/club_themes.js';
import { renderPersonAvatarHtml } from '../engine/avatar_resolver.js';
import { hasLegacyV25PhoneDom, isSillyTavernEnv } from './st_bridge.js';
import {
  PLAYABLE_REGIONS,
  OWNER_CAPITAL_BACKGROUNDS,
  OWNER_ATTR_LABELS,
  COACH_ATTR_LABELS,
  ensureCoachGrowthState,
  ensureOwnerGrowthState,
  getIdentityBreakthroughStatus,
  estimateBuyoutFee,
  resolveMatchDayControlMode,
  getPlayableClubsForSeasonRegion,
  estimateClubAcquisitionPrice,
  getMinOwnerThresholdForEra,
} from '../engine/owner_engine.js';
import {
  renderIncompleteRosterBanner,
  renderMultiHatPanel,
  renderOwnerDashboardCards,
  renderOwnerClubExtras,
  renderCustomClubModal,
  renderCoachHireModal,
  renderBatchSimBar,
  renderBatchSimResultModal,
  renderOwnerStorySyncModal,
} from './owner_view.js';
import { getNextTournamentUserMatch } from '../engine/tournament_engine.js';
import {
  renderActiveTournamentCard,
  renderTournamentPreferenceBar,
  renderHallOfFameSubtab,
} from './tournament_view.js';

export const WORLDS_TRACKS = [
  { season: 'S1', title: 'S1 · 召唤师峡谷经典主题曲', file: 's01_classic.mp3' },
  { season: 'S2', title: 'S2 · Silver Scrapes (BO5 战歌)', file: 's02_silver_scrapes.mp3' },
  { season: 'S3', title: 'S3 · Season 3 Worlds Theme', file: 's03_worlds_theme.mp3' },
  { season: 'S4', title: 'S4 · Warriors (Imagine Dragons)', file: 's04_warriors.mp3' },
  { season: 'S5', title: 'S5 · Worlds Collide', file: 's05_worlds_collide.mp3' },
  { season: 'S6', title: 'S6 · Ignite (Zedd)', file: 's06_ignite.mp3' },
  { season: 'S7', title: 'S7 · Legends Never Die', file: 's07_legends_never_die.mp3' },
  { season: 'S8', title: 'S8 · RISE', file: 's08_rise.mp3' },
  { season: 'S9', title: 'S9 · Phoenix', file: 's09_phoenix.mp3' },
  { season: 'S10', title: 'S10 · Take Over', file: 's10_take_over.mp3' },
  { season: 'S11', title: 'S11 · Burn It All Down', file: 's11_burn_it_all_down.mp3' },
  { season: 'S12', title: "S12 · STAR WALKIN'", file: 's12_star_walkin.mp3' },
  { season: 'S13', title: 'S13 · GODS (NewJeans)', file: 's13_gods.mp3' },
  { season: 'S14', title: 'S14 · Heavy Is The Crown', file: 's14_heavy_is_the_crown.mp3' },
  { season: 'S15', title: 'S15 · Sacrifice', file: 's15_sacrifice.mp3' },
  { season: 'S16', title: 'S16 · 全球总决赛主题曲', file: 's16_worlds.mp3' },
];

const MANAGER_STYLE_LABELS = {
  galactico: '银河战舰 · 舍得砸钱',
  moneyball: '高性价比 · 偏爱淘小将',
  chaotic: '宫斗整活 · 决策跳脱',
  balanced: '稳健务实 · 看重战绩',
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanChronicleText(str) {
  return String(str || '')
    .replace(/\s*\|\s*置信度\s*[:：]\s*[a-zA-Z0-9_\u4e00-\u9fa5]+/gi, '')
    .replace(/\s*置信度\s*[:：]\s*[a-zA-Z0-9_\u4e00-\u9fa5]+/gi, '')
    .trim();
}

export class TerminalMusicPlayer {
  constructor() {
    this.audio = null;
    this.trackIndex = 14;
    this.playing = false;
    this.loopMode = 'list';
    this.volume = 0.55;
  }
  getTrack() { return WORLDS_TRACKS[this.trackIndex] || WORLDS_TRACKS[0]; }
  getTrackUrl(track) {
    const base =
      (typeof window !== 'undefined' && (window.ESPORTS_MATCH_MUSIC_BASE || window.parent?.ESPORTS_MATCH_MUSIC_BASE)) ||
      new URL('../assets/music/worlds/', import.meta.url).href;
    return `${base}${track.file}`;
  }
  ensureAudio(onStateChange) {
    if (typeof Audio === 'undefined') return null;
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.volume = this.volume;
      this.audio.addEventListener('ended', () => {
        if (this.loopMode === 'single') { this.audio.currentTime = 0; this.audio.play().catch(() => {}); }
        else this.next(onStateChange);
      });
      this.audio.addEventListener('error', () => { this.playing = false; if (onStateChange) onStateChange(); });
    }
    return this.audio;
  }
  playIndex(idx, onStateChange) {
    this.trackIndex = ((idx % WORLDS_TRACKS.length) + WORLDS_TRACKS.length) % WORLDS_TRACKS.length;
    const a = this.ensureAudio(onStateChange);
    if (!a) return;
    a.src = this.getTrackUrl(this.getTrack());
    a.volume = this.volume;
    a.play().then(() => { this.playing = true; if (onStateChange) onStateChange(); }).catch(() => { this.playing = false; if (onStateChange) onStateChange(); });
  }
  toggle(onStateChange) {
    const a = this.ensureAudio(onStateChange);
    if (!a) return;
    if (this.playing) { a.pause(); this.playing = false; if (onStateChange) onStateChange(); }
    else if (a.src) a.play().then(() => { this.playing = true; if (onStateChange) onStateChange(); }).catch(() => this.playIndex(this.trackIndex, onStateChange));
    else this.playIndex(this.trackIndex, onStateChange);
  }
  prev(cb) { this.playIndex(this.trackIndex - 1, cb); }
  next(cb) { this.playIndex(this.loopMode === 'shuffle' ? Math.floor(Math.random() * WORLDS_TRACKS.length) : this.trackIndex + 1, cb); }
  cycleLoopMode() { this.loopMode = this.loopMode === 'list' ? 'single' : this.loopMode === 'single' ? 'shuffle' : 'list'; return this.loopMode; }
  dispose() { if (this.audio) { try { this.audio.pause(); } catch (_) {} this.audio = null; } this.playing = false; }
}

export function shouldShowExtensionPhoneDock() {
  return !hasLegacyV25PhoneDom();
}

function renderBar(label, value, max = 100, color = 'var(--em-theme-primary, #0ac8f9)') {
  const num = Math.max(0, Math.min(max, Number(value) || 0));
  const pct = Math.round((num / max) * 100);
  return `
    <div class="em-v3-bar-row">
      <div class="em-v3-bar-head"><span>${esc(label)}</span><strong>${num}</strong></div>
      <div class="em-v3-bar-track"><div class="em-v3-bar-fill" style="width:${pct}%;background:${color};"></div></div>
    </div>
  `;
}

function renderCapBar(label, value, cap, color = 'var(--em-theme-primary, #0ac8f9)') {
  const raw = Math.max(0, Math.min(100, Number(value) || 0));
  const disp = Number.isInteger(raw) ? String(raw) : raw.toFixed(1);
  const capNum = Math.max(Math.ceil(raw), Math.min(100, Number(cap) || 90));
  return `
    <div class="em-v3-bar-row" title="${esc(label)}：当前 ${raw.toFixed(2)} / 能力上限 ${capNum}（封顶 100，仅通过冠军荣誉与瓶颈突破提升上限）">
      <div class="em-v3-bar-head"><span>${esc(label)}</span><strong>${disp} <span class="em-v3-muted" style="font-weight:600;font-size:10px;">/ 上限${capNum}</span></strong></div>
      <div class="em-v3-bar-track" style="position:relative;">
        <div style="position:absolute;inset:0;width:${capNum}%;background:rgba(255,216,117,0.18);border-right:1.5px solid rgba(255,216,117,0.8);pointer-events:none;"></div>
        <div class="em-v3-bar-fill" style="width:${raw}%;background:${color};position:relative;"></div>
      </div>
    </div>
  `;
}

function renderNatBadge(nat, clubRegion = null) {
  const m = formatNationalityMeta(nat || 'CN', clubRegion);
  return `<span class="em-v3-pill ${m.isImport ? 'warn' : ''}" style="font-size:10px;padding:1px 5px;" title="${esc(m.label)}${m.isImport ? '（占用外援名额）' : '（本土名额）'}">${esc(m.flag)}${esc(m.short)}${m.isImport ? '·外援' : ''}</span>`;
}

function moraleBadge(val = 0) {
  const n = Number(val) || 0;
  if (n >= 2) return `<span class="em-v3-pill good">🔥 亢奋 (+2)</span>`;
  if (n === 1) return `<span class="em-v3-pill good">✨ 稳定 (+1)</span>`;
  if (n <= -2) return `<span class="em-v3-pill danger">💢 红温 (-2)</span>`;
  if (n === -1) return `<span class="em-v3-pill warn">😟 承压 (-1)</span>`;
  return `<span class="em-v3-pill">😐 平稳</span>`;
}

export function getActiveClubAndYear(app) {
  const world = app.eraWorld;
  const ctx = app.ctx || {};
  const clubTag = world?.meta?.userClubTag || ctx.teamTag || app.config?.blueTeamTag || '';
  const year = world?.meta?.currentYear || Number(String(ctx.date || app.config?.date || '').slice(0, 4)) || 2025;
  const seasonId = world?.meta?.currentSeason || ctx.seasonId || app.config?.seasonId || 'S15';
  return { clubTag, year, seasonId };
}

export function resolveActiveTerminalTheme(app) {
  const { clubTag, year } = getActiveClubAndYear(app);
  return resolveClubTheme(clubTag, year, app.clubThemes || null, app.lockedThemeCode || '', app.eraWorld || null);
}

function getEffectivePermissions(app) {
  if (app.eraWorld) return getIdentityPermissions(app.eraWorld);
  const ctx = app.ctx || {};
  const isCoach = ctx.identityMode === 'coach';
  const wealth = Number(ctx.personalWealth) || 18;
  return {
    mode: isCoach ? 'coach' : 'player',
    jobTitle: isCoach ? (ctx.coachInfo?.岗位职级 || '主教练') : `${ROLE_CN[ctx.role] || '中单'} · 职业选手`,
    isInterim: Boolean(ctx.coachInfo?.是否代理),
    canPlayPlayerMatch: !isCoach,
    canControlCoachBp: isCoach,
    canManageRosterAndTactics: isCoach,
    canSubmitWishlist: isCoach && !ctx.coachInfo?.是否代理,
    canPromoteInterim: false,
    canRetireToCoach: !isCoach,
    canAcquireClub: false,
    locks: {
      playerMatch: isCoach ? '当前为教练身份，不可亲自上场操作英雄' : '',
      coachBp: isCoach ? '' : '需处于「代理主教练 / 正式主教练」身份才可上台 BP',
      rosterEdit: isCoach ? '' : '仅主教练 / 代理主教练有权调整首发替补与战术板',
      wishlist: isCoach ? '' : '仅正式主教练可向俱乐部经理递交休赛期引援心愿单',
      acquireClub: `进入「转型」页积累资产或引入资方即可收购/自建俱乐部（当前个人资产 ${wealth} 万）`,
    },
  };
}

/**
 * 智能解析 MVU 社交关系网（完美兼容两层结构 关系[人名]={ID,姓名,身份,好感度,关系,秘密,资源,最近互动} 与三层结构 社交[分组][人名]）
 */
export function parseSocialPersons(socialObj) {
  if (!socialObj || typeof socialObj !== 'object') return [];
  const personFieldSet = new Set(['ID', 'id', '姓名', '身份', '好感度', '好感', '信任度', '关系', '秘密', '资源', '最近互动', '备注', '状态']);
  const isPersonObj = (obj) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    const keys = Object.keys(obj);
    if (!keys.length) return false;
    const primitiveOrFieldHits = keys.filter((k) => personFieldSet.has(k) || typeof obj[k] !== 'object').length;
    return primitiveOrFieldHits >= Math.ceil(keys.length * 0.6);
  };

  const out = [];
  const pushPerson = (keyName, detail, groupLabel = '') => {
    if (!detail || typeof detail !== 'object') {
      out.push({
        key: keyName,
        id: keyName,
        name: keyName,
        role: groupLabel || '熟人',
        favor: null,
        relation: '',
        secret: '',
        resource: '',
        recent: '',
        extra: String(detail || ''),
      });
      return;
    }
    const idStr = String(detail.ID || detail.id || keyName).trim();
    const realName = String(detail.姓名 || '').trim();
    out.push({
      key: `${groupLabel}_${keyName}`,
      id: idStr,
      name: realName && realName !== idStr ? realName : '',
      displayTitle: realName && realName !== idStr ? `${realName}（${idStr}）` : idStr,
      role: String(detail.身份 || groupLabel || '电竞圈人士').trim(),
      favor: detail.好感度 ?? detail.好感 ?? detail.信任度 ?? null,
      relation: String(detail.关系 || '').trim(),
      secret: String(detail.秘密 || '').trim(),
      resource: String(detail.资源 || '').trim(),
      recent: String(detail.最近互动 || detail.备注 || detail.状态 || '').trim(),
      rawDetail: detail,
    });
  };

  for (const [k, v] of Object.entries(socialObj)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      pushPerson(k, v);
    } else if (isPersonObj(v)) {
      pushPerson(k, v);
    } else {
      for (const [subKey, subVal] of Object.entries(v)) {
        pushPerson(subKey, subVal, k);
      }
    }
  }
  return out;
}

/**
 * 年代沙盒开档向导
 */
export function renderEraSetupWizard(app) {
  const draft = app.eraSetupDraft || {
    mode: (app.ctx?.identityMode === 'owner' || app.ctx?.identityMode === 'gm') ? 'owner' : app.ctx?.identityMode === 'coach' ? 'coach' : 'player',
    coachRoleOrigin: 'analyst',
    familyBackground: 'ordinary',
    capitalBackground: 'industrial',
    capPolicy: 'auto',
    concurrentCoach: false,
    concurrentPlayer: false,
    concurrentPlayerRole: 'MID',
    concurrentPlayerOvr: 83,
    startSeason: app.config?.seasonId || 'S15',
    region: app.ctx?.region === 'LCK' ? 'LCK' : 'LPL',
    worldlineMode: 'free',
    clubTag: app.config?.blueTeamTag || 'BLG',
    userName: app.ctx?.ign || '林深',
  };
  const isBossMode = draft.mode === 'owner';
  const regionVal = draft.region === 'LCK' ? 'LCK' : 'LPL';
  const seasonList = Array.from({ length: 16 }, (_, i) => seasonNumToId(i + 1));
  const teams = getPlayableClubsForSeasonRegion(draft.startSeason, regionVal, app.seasons, app.regionalEraClubs, app.esportsDb);
  const validClub = teams.some((t) => t.tag === draft.clubTag) ? draft.clubTag : (teams[0]?.tag || '');
  const ms = app.eraMilestones?.seasons?.[draft.startSeason];
  const originObj = COACH_ROLE_ORIGINS[draft.coachRoleOrigin] || COACH_ROLE_ORIGINS.head_coach;
  const draftHasExPro = isBossMode ? draft.capitalBackground === 'ex_pro' : draft.coachRoleOrigin === 'ex_pro_coach';

  return `
    <div class="em-v3-wizard-card">
      <div class="em-v3-section-title">
        <span>🌍 开启《英雄联盟电竞之路 V3.0》年代动态世界</span>
        ${app.eraWorld ? `<button class="em-btn" data-act="era-close-wizard">返回个人主页</button>` : ''}
      </div>
      <div class="em-v3-form-grid">
        <div class="em-v3-field">
          <label>开局职业路线</label>
          <select id="em-era-mode" data-era-draft="mode">
            <option value="owner" ${draft.mode === 'owner' ? 'selected' : ''}>👑 俱乐部老板路线（收购现役或 30 秒自建新俱乐部）</option>
            <option value="coach" ${draft.mode === 'coach' ? 'selected' : ''}>📋 赛训 / 教练路线（支持前职业/分析师 · 可兼任选手）</option>
            <option value="player" ${draft.mode === 'player' ? 'selected' : ''}>🎮 职业选手路线（后续可退役转教练或收购战队）</option>
          </select>
        </div>

        ${
          draft.mode === 'coach'
            ? `<div class="em-v3-field">
                <label>起手岗位出身（自带属性加成 · 非主帅自动临危代理）</label>
                <select id="em-era-coach-origin" data-era-draft="coachRoleOrigin">
                  ${Object.values(COACH_ROLE_ORIGINS)
                    .map((o) => `<option value="${o.id}" ${draft.coachRoleOrigin === o.id ? 'selected' : ''}>${esc(o.label)}</option>`)
                    .join('')}
                </select>
              </div>`
            : ''
        }

        ${
          isBossMode
            ? `<div class="em-v3-field">
                <label>资本背景与初始财力（按年代自动缩放物价）</label>
                <select id="em-era-capital" data-era-draft="capitalBackground">
                  ${Object.values(OWNER_CAPITAL_BACKGROUNDS)
                    .map((b) => `<option value="${b.id}" ${draft.capitalBackground === b.id ? 'selected' : ''}>${esc(b.label)}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="em-v3-field">
                <label>联盟工资帽与奢侈税规则</label>
                <select id="em-era-cappolicy" data-era-draft="capPolicy">
                  <option value="auto" ${(draft.capPolicy || 'auto') === 'auto' ? 'selected' : ''}>📅 按真实历史自动生效（S1–S12无帽 / S13+激活工资帽与奢侈税）</option>
                  <option value="always_on" ${draft.capPolicy === 'always_on' ? 'selected' : ''}>⚖️ 全年代强制开启工资帽（按时代物价折算）</option>
                  <option value="always_off" ${draft.capPolicy === 'always_off' ? 'selected' : ''}>💸 全年代关闭工资帽（自由银河战舰）</option>
                </select>
              </div>`
            : ''
        }

        <div class="em-v3-field">
          <label>起始年代（S1–S16 自动切换历史前身队标与皮肤）</label>
          <select id="em-era-season" data-era-draft="startSeason">
            ${seasonList
              .map((sid) => {
                const s = app.seasons?.[sid];
                const yr = s?.year || (2010 + Number(sid.slice(1)));
                return `<option value="${sid}" ${draft.startSeason === sid ? 'selected' : ''}>${sid} (${yr}) · ${esc(s?.name || sid)}</option>`;
              })
              .join('')}
          </select>
        </div>

        <div class="em-v3-field">
          <label>所属赛区（仅开放 LPL / LCK）</label>
          <select id="em-era-region" data-era-draft="region">
            ${PLAYABLE_REGIONS.map((r) => `<option value="${r}" ${regionVal === r ? 'selected' : ''}>${r === 'LCK' ? 'LCK（韩国赛区 · S2–S4 为 OGN）' : 'LPL（中国大陆赛区）'}</option>`).join('')}
          </select>
        </div>

        <div class="em-v3-field">
          <label>${draft.mode === 'owner' ? '接手目标俱乐部（当季在役 · 进档后也可 30 秒自建新队）' : '首站俱乐部（仅显示所选赛季+赛区真实在役战队）'}</label>
          <select id="em-era-club" data-era-draft="clubTag">
            ${
              teams.length
                ? teams.map((t) => `<option value="${esc(t.tag)}" ${validClub === t.tag ? 'selected' : ''}>${esc(t.tag)} · ${esc(t.fullName || t.tag)}</option>`).join('')
                : `<option value="">⚠️ ${esc(draft.startSeason)} 尚未成立 ${regionVal} 联赛，请切至 S2+ 或 LPL</option>`
            }
          </select>
        </div>

        <div class="em-v3-field">
          <label>世界线模式</label>
          <select id="em-era-worldline" data-era-draft="worldlineMode">
            <option value="free" ${draft.worldlineMode === 'free' ? 'selected' : ''}>🌀 自由沙盒线（大蝴蝶效应）</option>
            <option value="anchored" ${draft.worldlineMode === 'anchored' ? 'selected' : ''}>⚓ 历史锚定线（微蝴蝶效应）</option>
          </select>
        </div>

        ${
          !isBossMode
            ? `<div class="em-v3-field">
                <label>家庭背景与个人存款</label>
                <select id="em-era-family" data-era-draft="familyBackground">
                  ${Object.values(FAMILY_BACKGROUNDS)
                    .map((f) => `<option value="${f.id}" ${draft.familyBackground === f.id ? 'selected' : ''}>${esc(f.label)}（初始 ${f.initialWealth} 万）</option>`)
                    .join('')}
                </select>
              </div>`
            : ''
        }

        <div class="em-v3-field">
          <label>你的名字 / 职业 ID</label>
          <input type="text" id="em-era-name" data-era-draft="userName" value="${esc(draft.userName || '')}" placeholder="例如：林深 / Starlight" />
        </div>
      </div>

      ${
        draft.mode === 'coach' || isBossMode
          ? `<div class="em-v3-era-preview" style="border-color:#38bdf8;margin-top:8px;">
               <strong style="color:#7ce6ff;">🎭 开局自选多帽兼任（进档后也可随时切换）：</strong>
               <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:6px;">
                 ${isBossMode ? `<label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;cursor:pointer;"><input type="checkbox" data-era-draft-bool="concurrentCoach" ${draft.concurrentCoach ? 'checked' : ''} /> 📋 兼任主教练（${draftHasExPro ? '前职业上限 92' : '非职业上限 75'}）</label>` : ''}
                 <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;cursor:pointer;"><input type="checkbox" data-era-draft-bool="concurrentPlayer" ${draft.concurrentPlayer ? 'checked' : ''} /> 🎮 兼任注册选手（${draftHasExPro ? '前职业上限 92 OVR' : `非职业上限 ${isBossMode ? 72 : 74} OVR`}）</label>
               </div>
             </div>`
          : ''
      }

      ${
        draft.mode === 'coach'
          ? `<div class="em-v3-era-preview" style="border-color:var(--em-theme-primary);">
              <strong>📋 出身加成预览：</strong>
              BP+${originObj.bonuses.draft} / 运营+${originObj.bonuses.macro} / 应变+${originObj.bonuses.adapt} / 更衣室+${originObj.bonuses.morale} / 识才+${originObj.bonuses.scouting} / 抗压+${originObj.bonuses.composure}<br/>
              <span class="em-v3-muted">${esc(originObj.aiHook)}</span>
            </div>`
          : ''
      }
      ${
        ms?.environmentEvents?.length
          ? `<div class="em-v3-era-preview"><strong>📌 ${esc(draft.startSeason)} 当年大环境：</strong>${esc(ms.environmentEvents[0])}</div>`
          : ''
      }

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
        <button class="em-btn em-btn-gold" style="flex:1;padding:9px;font-weight:900;" data-act="era-create-world">🚀 载入 ${esc(draft.startSeason)} 动态世界</button>
        <button class="em-btn" data-act="era-import-json-trigger">📥 导入 JSON</button>
      </div>
    </div>
  `;
}

/**
 * 子页 1（主页）：👤 统一个人资料主页
 */
function renderProfileHomeTab(app, perms, theme) {
  const world = app.eraWorld;
  const ctx = app.ctx || {};
  const isCoach = perms.mode === 'coach';
  const { clubTag, year, seasonId } = getActiveClubAndYear(app);
  const club = world?.clubs?.[clubTag] || null;
  const coach = world?.userCoach || {};
  const career = world?.userCareer || {};
  const wealth = world ? (career.personalWealth ?? 0) : (ctx.personalWealth || 18);
  const pendingLock = Boolean(world?.meta?.pendingStorySync);
  const isLiveSt = isSillyTavernEnv();
  const isOffseason = world?.meta?.splitIndex === 2 && !world?.tournament;
  const isUnemployed = isCoach && coach.jobStatus === 'free_agent';
  const nextTourMatch = world?.tournament ? getNextTournamentUserMatch(world) : null;
  const nextMatch = app.activeCoachMatch || nextTourMatch || world?.schedule?.find((m) => !m.played && m.isUserMatch) || null;
  const ability = ctx.ability || {};
  const ovr = Object.keys(ability).length ? calcOvr(ability, ctx.role || 'MID') : 86;
  const logoHtml = theme?.icon
    ? `<img class="em-v3-club-crest" src="${esc(app.emAsset('teams/' + theme.icon))}" alt="${esc(clubTag)}" />`
    : `<div class="em-v3-club-crest-fallback">${esc((clubTag || 'LOL').slice(0, 3))}</div>`;

  const interimBanner = isCoach && coach.isInterim && !isUnemployed
    ? `<div class="em-v3-interim-box">
         <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
           <strong style="color:#ffd875;font-size:12.5px;">📋 代理主教练转正考核（原${esc(coach.originalRole || '赛训岗位')}）</strong>
           <span class="em-v3-pill ${perms.canPromoteInterim ? 'good' : 'warn'}">代理胜场 ${coach.interimWins || 0}/${coach.interimTargetWins || 3} · 信任 ${coach.boardTrust || 0}/80</span>
         </div>
         <div class="em-v3-muted" style="font-size:11.5px;margin:4px 0 8px;">已解锁全部上台 BP 与更衣室权；转正后额外解锁「休赛期引援心愿单」并获 40 万签字奖金！</div>
         <button class="em-btn ${perms.canPromoteInterim ? 'em-btn-gold' : 'em-btn-locked'}" style="width:100%;" data-act="coach-promote-interim" ${perms.canPromoteInterim ? '' : 'disabled'}>
           ${perms.canPromoteInterim ? '✍️ 考核达标！立即正式转正并同步酒馆剧情' : '🔒 尚未达标（赢满 3 场或管理层信任 ≥ 80 解锁转正）'}
         </button>
       </div>`
    : '';

  const storyLockBanner = pendingLock
    ? `<div class="em-v3-story-gate-banner">
         <div style="font-weight:900;color:#ffd875;font-size:13px;">📖 强制剧情同步锁 · 请先演完上一场酒馆剧情</div>
         <div style="font-size:11.5px;color:#e2e8f0;margin:4px 0 8px;">${esc(world.meta.lastSyncedSummary || '上一场已结算')}</div>
         <div style="display:flex;gap:6px;flex-wrap:wrap;">
           ${app.lastCoachDirective ? `<button class="em-btn em-btn-gold" data-act="coach-resend-directive">📤 发战报到酒馆</button>` : ''}
           <button class="em-btn" data-act="coach-manual-unlock-story">${isLiveSt ? '✅ 已读剧情 · 手动解锁' : '🧪 离线模拟解锁'}</button>
         </div>
       </div>`
    : '';

  const offersHtml = isUnemployed
    ? `<div class="em-v3-card" style="border-color:#ef4444;margin-bottom:10px;">
         <div class="em-v3-card-hdr"><strong style="color:#fca5a5;">🚨 自由教练市场 · 挑选下家复出</strong></div>
         <div style="display:flex;flex-direction:column;gap:6px;">
           ${(coach.pendingOffers || [])
             .map(
               (o) => `<div class="em-v3-player-row">
                 <div style="flex:1;"><strong>${esc(o.tag)}</strong> <span class="em-v3-muted">${esc(o.region)} · OVR ${o.avgOvr} · ${esc(o.managerName)}</span></div>
                 <button class="em-btn em-btn-gold" data-act="coach-accept-offer" data-club="${esc(o.tag)}">✍️ 签约</button>
               </div>`
             )
             .join('')}
         </div>
       </div>`
    : '';

  let statsHtml = '';
  if (perms.isBossOrGm && world?.ownerState) {
    const os = ensureOwnerGrowthState(world);
    const oa = os.attributes || { commerce: 76, negotiation: 76, scouting: 75, prestige: 76, pr: 75, capital: 76 };
    const oCaps = os.attrCaps || {};
    const bt = getIdentityBreakthroughStatus(world, { target: 'owner' });
    const advs = os.advantages || [];
    const weaks = os.weaknesses || [];
    const gLogs = (os.growthLogs || []).slice(0, 3);
    statsHtml = `
      <div class="em-v3-card" style="margin-bottom:10px;">
        <div class="em-v3-card-hdr">
          <strong>📊 老板六维经营能力与能力上限</strong>
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            <span class="em-v3-pill gold">均上限 ${os.potential}</span>
            <span class="em-v3-pill blue">突破 ${os.breakthroughsUsed || 0}/4</span>
          </div>
        </div>
        <div class="em-v3-dims-grid">
          ${Object.entries(OWNER_ATTR_LABELS).map(([k, lbl]) => renderCapBar(lbl, oa[k] ?? 75, oCaps[k] ?? 90)).join('')}
        </div>
        <div class="em-v3-subbox" style="margin-top:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;gap:6px;flex-wrap:wrap;">
            <strong style="font-size:11px;color:#ffd875;">📈 成长与瓶颈突破（对齐原卡选手规则）</strong>
            <span class="em-v3-muted" style="font-size:10px;">专注 ${bt?.weeks ?? 0}/8 周 · 累计+${bt?.windowDelta ?? 0}</span>
          </div>
          <div class="em-v3-muted" style="font-size:10.5px;margin-bottom:6px;line-height:1.45;">
            随比赛周与经营事件按边际递减公式精细成长；<strong>能力上限（最高100）仅通过冠军/荣誉或单维专注满 8 周瓶颈突破（20%–40%，生涯限4次）提升</strong>！
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
            <select id="em-owner-focus-attr" data-growth-focus="owner" style="flex:1;padding:4px 6px;font-size:10.5px;border-radius:5px;background:#071122;color:#f0e6d2;border:1px solid rgba(148,163,184,0.35);">
              ${Object.entries(OWNER_ATTR_LABELS).map(([k, lbl]) => `<option value="${k}" ${os.focusAttr === k ? 'selected' : ''}>🎯 周专注：${lbl}（${Number(oa[k] ?? 75).toFixed(1)}/${oCaps[k] ?? 90}）</option>`).join('')}
            </select>
            <button class="em-btn ${bt?.eligible ? 'em-btn-gold' : 'em-btn-locked'}" style="padding:4px 9px;font-size:10.5px;font-weight:800;" data-act="identity-try-breakthrough" data-target="owner" ${bt?.eligible ? '' : `disabled title="${esc(bt?.reason || '')}"`}>
              ${bt?.eligible ? `🌟 尝试瓶颈突破 (${Math.round((bt.probability || 0.25) * 100)}%)` : `🔒 未遇瓶颈 (${bt?.weeks ?? 0}/8周)`}
            </button>
          </div>
          ${gLogs.length ? `<div class="em-v3-muted" style="font-size:10.5px;margin-top:6px;line-height:1.5;">${gLogs.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}
        </div>
        ${
          advs.length || weaks.length
            ? `<div class="em-v3-chip-wrap" style="margin-top:8px;">
                ${advs.map((a) => `<span class="em-v3-pill good">✨ ${esc(a)}</span>`).join('')}
                ${weaks.map((w) => `<span class="em-v3-pill danger">⚠️ ${esc(w)}</span>`).join('')}
               </div>`
            : ''
        }
      </div>
    `;
  } else if (isCoach) {
    const uc = world ? ensureCoachGrowthState(world) : coach;
    const ca = uc?.attributes || { draft: 78, macro: 78, adapt: 76, morale: 76, scouting: 75, composure: 76 };
    const cCaps = uc?.attrCaps || { draft: 90, macro: 90, adapt: 90, morale: 90, scouting: 90, composure: 90 };
    const cPot = uc?.potential ?? 90;
    const bt = world ? getIdentityBreakthroughStatus(world, { target: 'coach' }) : null;
    const advs = uc?.advantages || [];
    const weaks = uc?.weaknesses || [];
    const gLogs = (uc?.growthLogs || []).slice(0, 3);
    statsHtml = `
      <div class="em-v3-card" style="margin-bottom:10px;">
        <div class="em-v3-card-hdr">
          <strong>📊 教练六维执教能力与能力上限</strong>
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            <span class="em-v3-pill gold">均上限 ${cPot}</span>
            <span class="em-v3-pill blue">突破 ${uc?.breakthroughsUsed || 0}/4</span>
          </div>
        </div>
        <div class="em-v3-dims-grid">
          ${renderCapBar('BP 博弈', ca.draft, cCaps.draft)}
          ${renderCapBar('战术运营', ca.macro, cCaps.macro)}
          ${renderCapBar('临场应变', ca.adapt, cCaps.adapt)}
          ${renderCapBar('更衣室掌控', ca.morale, cCaps.morale)}
          ${renderCapBar('眼光识才', ca.scouting, cCaps.scouting, 'var(--em-theme-secondary, #fbbf24)')}
          ${renderCapBar('公关抗压', ca.composure, cCaps.composure, 'var(--em-theme-secondary, #34d399)')}
        </div>
        ${
          world
            ? `<div class="em-v3-subbox" style="margin-top:8px;">
                 <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;gap:6px;flex-wrap:wrap;">
                   <strong style="font-size:11px;color:#ffd875;">📈 执教成长与瓶颈突破（对齐原卡选手规则）</strong>
                   <span class="em-v3-muted" style="font-size:10px;">专注 ${bt?.weeks ?? 0}/8 周 · 累计+${bt?.windowDelta ?? 0}</span>
                 </div>
                 <div class="em-v3-muted" style="font-size:10.5px;margin-bottom:6px;line-height:1.45;">
                   每场比赛当场结算（季后赛×1.5 / 决赛×1.8）+ 周复盘边际递减累积；<strong>能力上限仅通过冠军荣誉或连续 8 周专注瓶颈突破（20%–40%，生涯限4次）提升</strong>！
                 </div>
                 <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
                   <select id="em-coach-focus-attr" data-growth-focus="coach" style="flex:1;padding:4px 6px;font-size:10.5px;border-radius:5px;background:#071122;color:#f0e6d2;border:1px solid rgba(148,163,184,0.35);">
                     ${Object.entries(COACH_ATTR_LABELS).map(([k, lbl]) => `<option value="${k}" ${uc?.focusAttr === k ? 'selected' : ''}>🎯 周专注：${lbl}（${Number(ca[k] ?? 75).toFixed(1)}/${cCaps[k] ?? 90}）</option>`).join('')}
                   </select>
                   <button class="em-btn ${bt?.eligible ? 'em-btn-gold' : 'em-btn-locked'}" style="padding:4px 9px;font-size:10.5px;font-weight:800;" data-act="identity-try-breakthrough" data-target="coach" ${bt?.eligible ? '' : `disabled title="${esc(bt?.reason || '')}"`}>
                     ${bt?.eligible ? `🌟 尝试瓶颈突破 (${Math.round((bt.probability || 0.25) * 100)}%)` : `🔒 未遇瓶颈 (${bt?.weeks ?? 0}/8周)`}
                   </button>
                 </div>
                 ${gLogs.length ? `<div class="em-v3-muted" style="font-size:10.5px;margin-top:6px;line-height:1.5;">${gLogs.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}
               </div>`
            : ''
        }
        ${
          advs.length || weaks.length
            ? `<div class="em-v3-chip-wrap" style="margin-top:8px;">
                ${advs.map((a) => `<span class="em-v3-pill good">✨ ${esc(a)}</span>`).join('')}
                ${weaks.map((w) => `<span class="em-v3-pill danger">⚠️ ${esc(w)}</span>`).join('')}
               </div>`
            : ''
        }
        <div class="em-v3-muted" style="font-size:11.5px;margin-top:6px;">
          🎯 目标：${esc(uc?.seasonTarget || '冲击季后赛')}｜声望 ${uc?.reputation ?? 72} · 信任 ${uc?.boardTrust ?? 75}｜生涯 ${uc?.careerWins || 0}胜 ${uc?.careerLosses || 0}负
        </div>
      </div>
    `;
  } else {
    const ms = ctx.mentalState || { 体能: 90, 心态: 90, 手感: 88 };
    const dims = ['进攻', '防守', '发育', '团战', '支援', '操作', '反应', '意识', '沟通', '适应'];
    const profEntries = Object.entries(ctx.signatureProfMap || {}).sort((a, b) => b[1] - a[1]);
    statsHtml = `
      <div class="em-v3-card" style="margin-bottom:10px;">
        <div class="em-v3-card-hdr">
          <strong>📊 选手竞技状态 & 十维评估</strong>
          <span class="em-v3-pill gold">OVR ${ovr}</span>
        </div>
        <div class="em-v3-kpi-row" style="grid-template-columns:repeat(3,1fr);margin-bottom:8px;">
          <div class="em-v3-kpi"><span>体能</span><strong style="color:#34d399;">${ms.体能}</strong></div>
          <div class="em-v3-kpi"><span>心态</span><strong style="color:#38bdf8;">${ms.心态}</strong></div>
          <div class="em-v3-kpi"><span>手感</span><strong style="color:#fbbf24;">${ms.手感}</strong></div>
        </div>
        <div class="em-v3-dims-grid">
          ${dims.map((d) => renderBar(d, ability[d] ?? 80, 100)).join('')}
        </div>
        ${
          profEntries.length
            ? `<div class="em-v3-chip-wrap" style="margin-top:8px;">
                ${profEntries.slice(0, 6).map(([h, sc]) => `<span class="em-v3-pill ${sc >= 92 ? 'gold' : 'blue'}">${esc(h)} ${sc}</span>`).join('')}
               </div>`
            : ''
        }
      </div>
    `;
  }

  const ctrlMode = world ? resolveMatchDayControlMode(world) : (isCoach ? 'coach_watch' : 'player_micro');
  let matchCtaHtml = '';
  if ((isCoach || perms.isBossOrGm) && world && ctrlMode !== 'player_micro') {
    if (isOffseason) {
      matchCtaHtml = `<button class="em-btn ${!pendingLock ? 'em-btn-gold' : 'em-btn-locked'}" style="width:100%;padding:10px;font-weight:900;" data-act="coach-open-offseason" ${pendingLock ? 'disabled' : ''}>
        ${pendingLock ? '🔒 待同步剧情解锁休赛期' : perms.isBossOrGm ? '❄️ 进入冬季转会窗与年度财务结算' : perms.canSubmitWishlist ? '❄️ 进入休赛期转会窗（提引援心愿单 & 跨年）' : '❄️ 代理主帅直接开启跨年演进（转正后可提心愿单）'}
      </button>`;
    } else if (app.activeCoachMatch && !app.activeCoachMatch.played) {
      matchCtaHtml = `<button class="em-btn em-btn-gold" style="width:100%;padding:10px;font-weight:900;" data-act="coach-enter-matchday" ${pendingLock || isUnemployed ? 'disabled' : ''}>
        ${ctrlMode === 'vip_box' ? '👑 进入 VIP 包厢观战' : '⚔️ 进入教练比赛日'}（${esc(app.activeCoachMatch.blueTag)} vs ${esc(app.activeCoachMatch.redTag)} · 自动宽屏）
      </button>`;
    } else {
      matchCtaHtml = `<button class="em-btn em-btn-gold" style="width:100%;padding:10px;font-weight:900;" data-act="coach-advance-day" ${pendingLock || isUnemployed ? 'disabled' : ''}>
        ${pendingLock ? '🔒 待酒馆同步剧情后解锁推进' : '⏩ 推进至下一比赛日（后台结算全球赛果）'}
      </button>`;
    }
  } else if (world && isOffseason) {
    matchCtaHtml = `<button class="em-btn ${!pendingLock ? 'em-btn-gold' : 'em-btn-locked'}" style="width:100%;padding:10px;font-weight:900;" data-act="coach-open-offseason" ${pendingLock ? 'disabled' : ''}>
      ${pendingLock ? '🔒 待同步剧情解锁休赛期' : perms.isBossOrGm ? '❄️ 进入冬季转会窗与年度财务结算' : '❄️ 进入休赛期转会窗与跨年演进'}
    </button>`;
  } else if (world) {
    const matchLabel = nextMatch ? `（${esc(nextMatch.blueTag)} vs ${esc(nextMatch.redTag)} · ${esc(nextMatch.bo)}）` : '';
    if (!nextMatch && !app.activeCoachMatch) {
      const tour = world.tournament;
      const advText = tour
        ? (tour.finished
            ? `🏆 ${esc(tour.shortLabel)}已决出冠军 ${esc(tour.championTag)} · 点此进入下一赛段 →`
            : `📺 ${esc(tour.shortLabel)}进行中（点击推进本轮 AI 赛程，或前往「📅 赛程」观战二路详报）`)
        : '⏩ 结算本赛段其余场次 → 进入季后赛 / 国际赛 / 休赛期';
      matchCtaHtml = `
        <div style="display:flex;flex-direction:column;gap:6px;">
          <button class="em-btn em-btn-gold" style="width:100%;padding:10px;font-weight:900;" data-act="coach-advance-day" ${pendingLock ? 'disabled' : ''}>
            ${pendingLock ? '🔒 待酒馆同步剧情后解锁结算' : advText}
          </button>
          ${
            tour
              ? `<button class="em-btn em-btn-blue" style="width:100%;padding:7px;font-weight:800;" data-act="phone-tab" data-tab="schedule">🏆 打开 ${esc(tour.shortLabel)} 完整签表与观战面板</button>`
              : `<div class="em-v3-muted" style="font-size:11px;text-align:center;">本赛段你的个人赛程已全部打完，点上方按钮即可推进其余战队赛果并切入季后赛或休赛期。</div>`
          }
        </div>
      `;
    } else {
      matchCtaHtml = `
        <div style="display:flex;flex-direction:column;gap:6px;">
          <button class="em-btn em-btn-gold" style="width:100%;padding:10px;font-weight:900;" data-act="open-match-wide" ${pendingLock ? 'disabled' : ''}>
            ${pendingLock ? '🔒 待酒馆同步剧情后解锁开赛' : `⚔️ ${perms.isBossOrGm || isCoach ? '亲自登台首发！进入赛场手操' : '进入选手比赛日 BP / 峡谷手操'}${matchLabel}`}
          </button>
          ${
            !app.activeCoachMatch
              ? `<button class="em-btn em-btn-blue" style="width:100%;padding:8px;font-weight:800;" data-act="coach-advance-day" ${pendingLock ? 'disabled' : ''}>
                   ⏩ 推进至下一比赛日（后台结算期间全球 AI 赛果）
                 </button>`
              : ''
          }
        </div>
      `;
    }
  } else {
    matchCtaHtml = `<button class="em-btn em-btn-gold" style="width:100%;padding:10px;font-weight:900;" data-act="open-match-wide">
      ⚔️ 进入选手赛场 BP / 峡谷比赛（自动宽屏）
    </button>`;
  }

  const scrimBtnHtml = !isUnemployed
    ? `<button class="em-btn" style="width:100%;padding:8px;margin-top:6px;border-color:rgba(56,189,248,0.45);color:#7dd3fc;font-weight:800;" data-act="open-scrim-modal" title="自由约战任意队伍打内部保密训练赛，绝不改动正式赛程与积分榜">
         🧪 约场内部训练赛（Scrims · 不记积分榜）
       </button>`
    : '';

  const activeMatchBanner = app.hasActiveInProgressMatch?.()
    ? `<div style="margin-bottom:8px;padding:9px 10px;border-radius:8px;border:1px solid rgba(56,189,248,0.55);background:linear-gradient(135deg,rgba(14,165,233,0.18),rgba(200,170,110,0.12));">
         <div style="font-size:12px;font-weight:900;color:#7dd3fc;margin-bottom:4px;">⚡ 有进行中的比赛尚未结束（已自动云端缓存，刷新页面也不丢！）</div>
         <div style="font-size:11.5px;color:#e2e8f0;margin-bottom:7px;">${esc(app.getActiveMatchResumeLabel?.() || '赛场进行中')}</div>
         <div style="display:flex;gap:6px;">
           <button class="em-btn em-btn-gold" style="flex:2;padding:8px;font-weight:900;" data-act="resume-active-match">⚔️ 回到赛场继续</button>
           <button class="em-btn" style="flex:1;padding:8px;border-color:rgba(239,68,68,0.55);color:#fca5a5;" data-act="abandon-active-match" title="放弃当前未打完的比赛并清空缓存">🗑️ 放弃</button>
         </div>
       </div>`
    : '';

  const mvuDiff = app.mvuSyncPreview;
  const mvuSyncBanner = mvuDiff?.hasDiff && mvuDiff.sig !== app.dismissedMvuDiffSig
    ? `<div style="margin-bottom:8px;padding:9px 10px;border-radius:8px;border:1px solid rgba(251,191,36,0.55);background:linear-gradient(135deg,rgba(245,158,11,0.16),rgba(14,165,233,0.12));">
         <div style="font-size:12px;font-weight:900;color:#fde68a;margin-bottom:4px;">✨ 检测到正文新进展（点确认才写入，绝不误改存档）</div>
         <div style="font-size:11px;color:#e2e8f0;line-height:1.5;margin-bottom:7px;">
           ${mvuDiff.changes.slice(0, 3).map((c) => `• ${esc(c)}`).join('<br/>')}
           ${mvuDiff.changes.length > 3 ? `<br/><span style="color:#94a3b8;">…另有 ${mvuDiff.changes.length - 3} 项变动</span>` : ''}
         </div>
         <div style="display:flex;gap:6px;">
           <button class="em-btn em-btn-gold" style="flex:2;padding:7px;font-weight:900;" data-act="mvu-banner-apply">✅ 一键同步进扩展</button>
           <button class="em-btn" style="flex:1;padding:7px;" data-act="mvu-banner-dismiss">暂不同步</button>
         </div>
       </div>`
    : '';

  const history = career.careerHistory || [];

  return `
    <div class="em-v3-profile-hero">
      <div class="em-v3-profile-top">
        ${logoHtml}
        <div style="flex:1;min-width:0;">
          <div class="em-v3-hero-name">${esc(world?.meta?.userName || ctx.ign || 'NewPlayer')}</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:3px;">
            <span class="em-v3-pill gold">${esc(perms.jobTitle)}</span>
            <span class="em-v3-pill blue">${esc(clubTag || '自由人')} · ${year} ${esc(seasonId)}</span>
          </div>
          <div class="em-v3-muted" style="font-size:11px;margin-top:4px;">🎨 主题：${esc(theme.name)}</div>
        </div>
      </div>

      <div class="em-v3-kpi-row" style="margin-top:10px;">
        ${
          perms.isBossOrGm && world?.ownerState
            ? `<div class="em-v3-kpi" title="俱乐部对公账户资金，专门用于发薪/引援/基建"><span>俱乐部公账</span><strong style="color:#fbbf24;">${world.ownerState.cash} 万</strong></div>
               <div class="em-v3-kpi" title="老板个人私产，可免息注资进俱乐部或分红提现"><span>老板私账</span><strong style="color:#6ee7b7;">${wealth} 万</strong></div>`
            : `<div class="em-v3-kpi"><span>个人资产</span><strong style="color:#fbbf24;">${wealth} 万</strong></div>
               <div class="em-v3-kpi"><span>当前战绩</span><strong>${club ? `${club.wins}-${club.losses}` : '待开赛'}</strong></div>`
        }
        <div class="em-v3-kpi"><span>${perms.isBossOrGm && world?.ownerState ? '当前战绩' : '世界线'}</span><strong>${perms.isBossOrGm && world?.ownerState ? (club ? `${club.wins}-${club.losses}` : '0-0') : (world ? (world.meta.worldlineMode === 'anchored' ? '锚定' : '自由') : '未开档')}</strong></div>
        <div class="em-v3-kpi"><span>赛段</span><strong>${esc(world?.meta?.splitName?.slice(0, 4) || ctx.phase || '常规赛')}</strong></div>
      </div>
    </div>

    ${storyLockBanner}
    ${interimBanner}
    ${offersHtml}
    ${renderOwnerDashboardCards(app, perms)}
    ${renderMultiHatPanel(app, perms)}

    <div class="em-v3-card" style="margin-bottom:10px;">
      ${activeMatchBanner}
      ${mvuSyncBanner}
      ${matchCtaHtml}
      ${scrimBtnHtml}
      ${renderBatchSimBar(app)}
      <div class="em-v3-app-shortcuts">
        <button class="em-btn" data-act="open-db-wide">📚 联盟资料库 (${Object.keys(app.esportsDb?.people || {}).length})</button>
        <button class="em-btn" data-act="phone-tab" data-sub="schedule">📅 赛季赛程表</button>
        <button class="em-btn" data-act="era-open-wizard">🌍 ${world ? '切换/重开年代' : '开启年代沙盒'}</button>
        <button class="em-btn" data-act="refresh-live-ctx">🔄 同步角色卡</button>
      </div>
      ${
        nextMatch && world
          ? `<div class="em-v3-muted" style="font-size:11.5px;margin-top:8px;text-align:center;">
               📅 下一战：<strong>${esc(nextMatch.blueTag)} vs ${esc(nextMatch.redTag)}</strong>（${esc(nextMatch.dateStr)} · ${esc(nextMatch.bo)}）
             </div>`
          : ''
      }
    </div>

    ${statsHtml}

    <div class="em-v3-card">
      <div class="em-v3-card-hdr"><strong>🏅 个人电竞生涯履历</strong><span class="em-v3-muted">${history.length} 条记录</span></div>
      ${
        history.length
          ? [...history]
              .reverse()
              .slice(0, 6)
              .map(
                (h) => `<div class="em-v3-news-line"><strong>[${h.year} ${esc(h.season)}] ${esc(h.clubTag)} · ${esc(h.roleTitle)}</strong><br/><span class="em-v3-muted">${esc(h.note)}</span></div>`
              )
              .join('')
          : `<div class="em-v3-muted" style="font-size:12px;">开启年代动态沙盒或完成职业转型后，你的选手/教练/老板十年传奇履历将自动沉淀于此。</div>`
      }
    </div>
  `;
}

/**
 * 子页 2：🏟️ 共通战队与阵容页（图一修复：战术板完整显示效果说明与数值克制标签！）
 */
function renderClubRosterTab(app, perms) {
  const world = app.eraWorld;
  const ctx = app.ctx || {};
  const { clubTag, year } = getActiveClubAndYear(app);
  const club = world?.clubs?.[clubTag] || null;
  const coach = world?.userCoach || {};
  const curPlan = coach.nextMatchPlan || { earlyPlan: 'OBJ_CONTROL', fightPlan: 'HARD_ENGAGE' };
  const canEdit = perms.canControlCoachBp;
  const lockTip = perms.locks.coachBp || perms.locks.rosterEdit || '仅主教练 / 代理主教练有权调整首发替补与战术板';

  const impStatus = club ? getClubImportRuleStatus(world, clubTag) : { ok: true, count: 0, maxAllowed: 2 };
  const rosterRows = club
    ? ROLES.map((r) => {
        const p = world.players[club.roster[r]];
        if (!p) {
          return `
            <div class="em-v3-player-row" style="border-style:dashed;opacity:0.85;">
              <span class="em-v3-role-tag">${esc(ROLE_CN[r])}</span>
              <div style="flex:1;min-width:0;color:#fbbf24;font-size:12px;">空缺（待老板签约或青训提拔）</div>
              <button class="em-btn em-btn-blue" style="padding:2px 7px;font-size:10.5px;" data-act="owner-go-free-market">🏪 签人</button>
            </div>`;
        }
        const av = renderPersonAvatarHtml({ name: p.id, aliases: [p.name, p.key], avatarIndex: app.avatarIndex, size: 34, accentColor: 'var(--em-theme-primary, #c8aa6e)' });
        const canDemote = Boolean(p.isUserConcurrentPlayer) || ((canEdit || perms.isBossOrGm) && (!impStatus.ok || isImportForClub(p, club.region)));
        return `
          <div class="em-v3-player-row" style="align-items:center;flex-wrap:nowrap;gap:8px;">
            ${av}
            <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                <div style="display:flex;align-items:center;gap:5px;min-width:0;flex-wrap:wrap;">
                  <span class="em-v3-role-tag">${esc(ROLE_CN[r])}</span>
                  <strong style="font-size:13px;color:#fff5dc;white-space:nowrap;">${esc(p.id)}</strong>
                  ${renderNatBadge(p.nationality, club.region)}
                </div>
                <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
                  <span class="em-v3-pill gold" title="综合战力 OVR">${p.ovr}</span>
                  ${canDemote ? `<button class="em-btn" style="padding:2px 6px;font-size:10.5px;white-space:nowrap;" data-act="club-demote-starter" data-lane="${r}" title="下放至替补席以腾出外援/首发位">🪑下放</button>` : ''}
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                <span class="em-v3-muted" style="font-size:11px;white-space:nowrap;">${p.age}岁 · 潜${p.potential}</span>
                <span class="em-v3-pill" style="font-size:10px;padding:1px 6px;">态${p.condition}</span>
                ${moraleBadge(p.morale)}
              </div>
            </div>
          </div>`;
      }).join('')
    : ['上单', '打野', '中单', '下路', '辅助']
        .map((cn) => {
          const name = ctx.clubInfo?.首发?.[cn] || (cn === ROLE_CN[ctx.role] ? ctx.ign : '待定');
          return `<div class="em-v3-player-row"><span class="em-v3-role-tag">${cn}</span><strong style="flex:1;">${esc(name)}</strong><span class="em-v3-muted">来自角色卡 MVU</span></div>`;
        })
        .join('');

  const benchRows = club
    ? (club.bench || [])
        .map((bk) => {
          const p = world.players[bk];
          if (!p) return '';
          return `
            <div class="em-v3-player-row bench" style="flex-wrap:nowrap;gap:8px;">
              <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;">
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                  <span class="em-v3-role-tag">${esc(ROLE_CN[p.role] || p.role)}</span>
                  <strong style="font-size:12.5px;white-space:nowrap;">${esc(p.id)}</strong>
                  ${renderNatBadge(p.nationality, club.region)}
                </div>
                <span class="em-v3-muted" style="font-size:10.5px;">${p.age}岁 · OVR ${p.ovr} / 潜${p.potential}</span>
              </div>
              ${
                canEdit
                  ? `<button class="em-btn" style="flex-shrink:0;white-space:nowrap;" data-act="coach-swap-bench" data-key="${esc(bk)}">🔄 换上首发</button>`
                  : `<button class="em-btn em-btn-locked" style="flex-shrink:0;white-space:nowrap;" disabled title="${esc(lockTip)}">🔒 换首发</button>`
              }
            </div>`;
        })
        .join('')
    : `<div class="em-v3-muted" style="font-size:12px;">开启年代动态沙盒后自动载入全球俱乐部替补席与潜力数值。</div>`;

  const mgr = club?.manager || { name: `${clubTag || '俱乐部'} 经理`, role: '总经理', style: 'balanced' };

  return `
    ${renderIncompleteRosterBanner(app)}
    <div class="em-v3-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr">
        <strong>🏟️ ${esc(clubTag || '所属战队')} 首发五虎与替补席</strong>
        <div style="display:flex;gap:4px;flex-wrap:wrap;">
          ${club ? `<span class="em-v3-pill ${impStatus.ok ? 'blue' : 'danger'}" title="${club.region === 'LCK' ? 'LCK 纯韩班（外援上限 0）' : `${club.region} 首发外援上限 ${impStatus.maxAllowed} 人`}">${club.region === 'LCK' ? `纯韩班 ${impStatus.count}/0` : `外援 ${impStatus.count}/${impStatus.maxAllowed}`}</span>` : ''}
          <span class="em-v3-pill">${club ? `均分 ${getClubAverageOvr(world, clubTag).toFixed(1)}` : `${year} 现役`}</span>
        </div>
      </div>
      <div class="em-v3-muted" style="font-size:11.5px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
        <span>💼 当季在任管理层：<strong>${esc(mgr.name)}</strong>（${esc(MANAGER_STYLE_LABELS[mgr.style] || '稳健务实')}）</span>
        ${club ? `<span style="display:inline-flex;gap:4px;flex-wrap:wrap;">
          <button class="em-btn em-btn-blue" style="padding:2px 7px;font-size:10.5px;" data-act="era-sync-from-mvu" title="从酒馆最新楼层 MVU 自动同步主角首发、截胡转会与赛季战绩">🔄 从正文同步</button>
          <button class="em-btn" style="padding:2px 7px;font-size:10.5px;" data-act="era-open-calibrate" title="老档升级或正文未写入 MVU 时，可手动快速校准首发名单与胜负连胜">✏️ 校准阵容/战绩</button>
        </span>` : ''}
      </div>
      <div class="em-v3-roster-table">${rosterRows}</div>
      <div class="em-v3-divider"></div>
      <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:6px;">🪑 替补席</div>
      <div class="em-v3-roster-table">${benchRows}</div>
    </div>

    ${renderOwnerClubExtras(app, perms)}

    <div class="em-v3-card ${canEdit ? '' : 'em-v3-locked-panel'}">
      <div class="em-v3-card-hdr">
        <strong>🧠 赛前赛训与战术板（${canEdit ? '真实生效 · 教练权限区' : '主教练自动统筹 · 选手模式完全对称'}）</strong>
        ${canEdit ? `<span class="em-v3-pill good">✅ 已解锁</span>` : `<span class="em-v3-pill blue">🔒 ${esc(perms.locks.rosterEdit || lockTip)} · ⚖️ 选手模式双方均无额外赛训差</span>`}
      </div>
      ${
        !canEdit
          ? `<div class="em-v3-muted" style="font-size:11.5px;margin-bottom:8px;line-height:1.5;color:#93c5fd;">
               💡 安心说明：选手模式下此板块由球队主教练自动统筹，<strong>对方 AI 战队同样吃不到任何额外赛训加成</strong>（仅在教练/VIP 观战模式下双方启用双帅赛训博弈），绝不会让你在数值上吃亏！
             </div>`
          : ''
      }
      <div class="em-v3-choice-stack">
        ${Object.values(COACH_TRAINING_OPTIONS)
          .map(
            (opt) => `<button class="em-v3-plan-btn ${coach.trainingFocus === opt.id ? 'active' : ''} ${canEdit ? '' : 'em-btn-locked'}" data-act="coach-set-training" data-id="${opt.id}" ${canEdit ? '' : 'disabled'}>
              <strong>${canEdit ? '' : '🔒 '}${esc(opt.label)}</strong>
              <span>${esc(opt.desc)}</span>
            </button>`
          )
          .join('')}
      </div>
      <div class="em-v3-divider"></div>
      <div class="em-v3-muted" style="font-size:11.5px;margin-bottom:5px;">① 前期节奏（0–14 分钟 · 真实加战力且与敌方主帅猜拳克制）</div>
      <div class="em-v3-choice-stack">
        ${Object.values(COACH_EARLY_PLANS)
          .map(
            (p) => `<button class="em-v3-plan-btn ${curPlan.earlyPlan === p.id ? 'active' : ''} ${canEdit ? '' : 'em-btn-locked'}" data-act="coach-set-early" data-id="${p.id}" ${canEdit ? '' : 'disabled'}>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                <strong>${esc(p.label)}</strong>
                <span class="em-v3-eff-badge">${esc(p.effectTag || '')}</span>
              </div>
              <span>${esc(p.desc)}</span>
            </button>`
          )
          .join('')}
      </div>
      <div class="em-v3-muted" style="font-size:11.5px;margin:10px 0 5px;">② 中后期团战思路（15 分钟后 · 真实加团战力且相互克制）</div>
      <div class="em-v3-choice-stack">
        ${Object.values(COACH_FIGHT_PLANS)
          .map(
            (p) => `<button class="em-v3-plan-btn ${curPlan.fightPlan === p.id ? 'active' : ''} ${canEdit ? '' : 'em-btn-locked'}" data-act="coach-set-fight" data-id="${p.id}" ${canEdit ? '' : 'disabled'}>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                <strong>${esc(p.label)}</strong>
                <span class="em-v3-eff-badge">${esc(p.effectTag || '')}</span>
              </div>
              <span>${esc(p.desc)}</span>
            </button>`
          )
          .join('')}
      </div>
    </div>
  `;
}

/**
 * 子页 3（全新独立页）：📅 赛季赛程表（首年真实历史赛历与赛制，后续按战绩排名动态编排！）
 */
function renderScheduleTab(app) {
  const world = app.eraWorld;
  if (!world) {
    return `
      <div class="em-v3-card" style="text-align:center;padding:24px 14px;">
        <div style="font-size:15px;font-weight:900;color:#ffd875;margin-bottom:6px;">📅 尚未载入赛季赛程</div>
        <p class="em-v3-muted" style="font-size:12px;margin:0 0 12px;">开启年代动态沙盒后，首年将自动载入该年真实历史赛历与赛制，后续年份按战绩种子动态编排全部赛程！</p>
        <button class="em-btn em-btn-gold" data-act="era-open-wizard">🌍 开启 S1–S16 年代赛程</button>
      </div>
    `;
  }

  const ov = getFullScheduleOverview(world);
  const userTag = world.meta.userClubTag;
  const year = world.meta.currentYear;
  const calStages = ov.calendar?.stages || [];

  const renderMatchRow = (m, isNext = false) => {
    const oppTag = m.blueTag === userTag ? m.redTag : m.blueTag;
    const isBlue = m.blueTag === userTag;
    const myTheme = resolveClubTheme(userTag, year, app.clubThemes || null);
    const oppTheme = resolveClubTheme(oppTag, year, app.clubThemes || null);
    const myLogo = myTheme?.icon ? `<img class="em-v3-mini-logo" src="${esc(app.emAsset('teams/' + myTheme.icon))}" alt="" />` : '';
    const oppLogo = oppTheme?.icon ? `<img class="em-v3-mini-logo" src="${esc(app.emAsset('teams/' + oppTheme.icon))}" alt="" />` : '';
    const won = m.played && m.winnerTag === userTag;
    return `
      <div class="em-v3-sched-row ${isNext ? 'next-focus' : ''}">
        <div class="em-v3-sched-date">
          <strong>${esc(m.dateStr.slice(5))}</strong>
          <span>W${m.week} · ${esc(m.bo)}</span>
        </div>
        <div style="flex:1;min-width:0;">
          <div class="em-v3-sched-matchup">
            <span class="em-v3-side-badge ${isBlue ? 'blue' : 'red'}">${isBlue ? '主·蓝' : '客·红'}</span>
            ${myLogo}<strong>${esc(userTag)}</strong>
            <span class="em-v3-muted" style="font-size:10.5px;">vs</span>
            <button type="button" class="em-v3-club-link" data-act="inspect-club" data-club="${esc(oppTag)}" title="点击查看 ${esc(oppTag)} 完整首发阵容、替补与主教练六维">${oppLogo}<strong>${esc(oppTag)}</strong><span class="em-v3-club-peek">▸</span></button>
          </div>
          <div class="em-v3-muted" style="font-size:11px;margin-top:2px;">${esc(m.eventName)} · ${esc(m.roundName)}</div>
        </div>
        <div>
          ${
            m.played
              ? `<span class="em-v3-pill ${won ? 'good' : 'danger'}">${won ? '胜' : '负'} ${esc(m.scoreText)}</span>`
              : isNext
                ? `<span class="em-v3-pill gold">下一战</span>`
                : `<span class="em-v3-pill">待开赛</span>`
          }
        </div>
      </div>
    `;
  };

  return `
    <div class="em-v3-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr">
        <strong>📅 ${ov.year}（${esc(ov.seasonId)}）全年赛历路线</strong>
        <span class="em-v3-pill ${ov.scheduleMode === 'historical' ? 'gold' : 'blue'}">${ov.scheduleMode === 'historical' ? '历史赛历' : '动态排表'}</span>
      </div>
      <div class="em-v3-muted" style="font-size:11.5px;margin-bottom:8px;">${esc(ov.scheduleModeLabel)}</div>
      <div class="em-v3-stage-flow">
        ${calStages
          .map(
            (st) => `<div class="em-v3-stage-chip ${st.splitIndex === ov.splitIndex ? 'active' : st.splitIndex < ov.splitIndex ? 'done' : ''}">
              <strong>${esc(st.label)}</strong>
              <span>${esc(st.month)} · ${esc(st.bo)}</span>
            </div>`
          )
          .join('')}
      </div>
    </div>

    ${world.tournament ? renderActiveTournamentCard(app, world, { esc }) : renderTournamentPreferenceBar(world, { esc })}

    <div class="em-v3-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr">
        <strong>⚔️ ${esc(userTag || '我方')} 本赛段待打赛程 (${ov.userUpcoming.length})</strong>
        <div style="display:flex;align-items:center;gap:6px;">
          <button class="em-btn" style="padding:2px 8px;font-size:11px;border-color:rgba(56,189,248,0.5);color:#7dd3fc;" data-act="open-scrim-modal">🧪 约训练赛</button>
          <span class="em-v3-muted">第 ${ov.week} 周</span>
        </div>
      </div>
      ${
        ov.userUpcoming.length
          ? `<div class="em-v3-sched-list">${ov.userUpcoming.map((m, idx) => renderMatchRow(m, idx === 0)).join('')}</div>`
          : `<div class="em-v3-empty" style="display:flex;flex-direction:column;gap:8px;align-items:center;">
               <span>本赛段常规赛已全部打完！</span>
               <button class="em-btn em-btn-gold" style="padding:7px 14px;font-weight:900;" data-act="${world.meta.splitIndex >= 2 ? 'coach-open-offseason' : 'coach-advance-day'}">
                 ${world.meta.splitIndex >= 2 ? '❄️ 进入冬季转会休赛期' : '⏩ 结算本赛段并进入下一阶段 / 休赛期'}
               </button>
             </div>`
      }
    </div>

    <div class="em-v3-card">
      <div class="em-v3-card-hdr">
        <strong>✅ 已完赛记录 (${ov.userCompleted.length})</strong>
      </div>
      ${
        ov.userCompleted.length
          ? `<div class="em-v3-sched-list">${[...ov.userCompleted].reverse().map((m) => renderMatchRow(m, false)).join('')}</div>`
          : `<div class="em-v3-muted" style="font-size:12px;">尚无已完赛记录，打完首战后将自动在此归档比分与胜负！</div>`
      }
    </div>
  `;
}

/**
 * 子页 4：🌍 共通联盟（4大清爽子标签：🏆积分榜[点击看阵容] / 🏪自由市场 / 🏛️退役名宿 / 📜编年史与音乐盒）
 */
export function renderLeagueChronicleView(app) {
  const world = app.eraWorld;
  const mp = app.musicPlayer;
  const curTrack = mp.getTrack();
  const subTab = app.leagueSubTab || 'standings'; // standings | free_agents | retired | chronicle
  const reg = app.leagueRegionTab || world?.meta?.userRegion || app.ctx?.region || 'LPL';
  const standings = world ? getRegionStandings(world, reg) : [];
  const { seasonId, year } = getActiveClubAndYear(app);
  const ms = app.eraMilestones?.seasons?.[seasonId];
  const envList = world?.seasonEnvironment?.length ? world.seasonEnvironment : (ms?.environmentEvents || []);
  const chronFilter = app.chronicleFilter || 'ALL';
  const rawChron = [...(world?.chronicle || [])].reverse();
  const filteredChron = rawChron.filter((c) => {
    if (chronFilter === 'DYNAMIC') return c.type !== 'HISTORICAL';
    if (chronFilter === 'HISTORICAL') return c.type === 'HISTORICAL';
    return true;
  });

  const faList = world
    ? (world.freeAgents || [])
        .map((k) => world.players?.[k])
        .filter((p) => p && !p.retired && !p.clubTag)
    : [];
  const retiredList = world ? getRetiredLegendsForWorld(world, app.esportsDb) : [];

  const subTabsBar = `
    <div class="em-v3-subtabs">
      <button class="em-v3-subtab ${subTab === 'standings' ? 'active' : ''}" data-act="league-sub" data-sub="standings">🏆 积分榜</button>
      <button class="em-v3-subtab ${subTab === 'hof' ? 'active' : ''}" data-act="league-sub" data-sub="hof">👑 名人堂</button>
      <button class="em-v3-subtab ${subTab === 'free_agents' ? 'active' : ''}" data-act="league-sub" data-sub="free_agents">🏪 自由市场 <span class="em-v3-sub-cnt">${faList.length}</span></button>
      <button class="em-v3-subtab ${subTab === 'retired' ? 'active' : ''}" data-act="league-sub" data-sub="retired">🏛️ 退役名宿 <span class="em-v3-sub-cnt">${retiredList.length}</span></button>
      <button class="em-v3-subtab ${subTab === 'chronicle' ? 'active' : ''}" data-act="league-sub" data-sub="chronicle">📜 编年史</button>
    </div>
  `;

  if (subTab === 'hof') {
    return `${subTabsBar}${renderHallOfFameSubtab(app, world, { esc })}`;
  }

  if (subTab === 'free_agents') {
    const roleF = app.faRoleFilter || 'ALL';
    const natF = app.faNatFilter || 'ALL'; // ALL | NATIVE | IMPORT
    const q = String(app.faSearch || '').trim().toLowerCase();
    const sortBy = app.faSort || 'ovr';
    const perms = getIdentityPermissions(world);
    const wishKeys = app.offseasonDraft?.signKeys || [];
    const myReg = world?.clubs?.[world?.meta?.userClubTag]?.region || world?.meta?.userRegion || 'LPL';
    const filtered = faList
      .filter((p) => {
        if (roleF !== 'ALL' && p.role !== roleF) return false;
        const isImp = isImportForClub(p, myReg);
        if (natF === 'NATIVE' && isImp) return false;
        if (natF === 'IMPORT' && !isImp) return false;
        if (q && !`${p.id} ${p.name || ''} ${p.nationality || ''}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => (sortBy === 'potential' ? (b.potential - a.potential || b.ovr - a.ovr) : sortBy === 'age' ? (a.age - b.age || b.ovr - a.ovr) : (b.ovr - a.ovr || b.potential - a.potential)));

    return `
      ${subTabsBar}
      <div class="em-v3-card">
        <div class="em-v3-card-hdr">
          <strong>🏪 ${year}（${esc(seasonId)}）全球自由市场 (${filtered.length})</strong>
          <div style="display:flex;gap:4px;">
            <button class="em-btn ${sortBy === 'ovr' ? 'em-btn-gold' : ''}" style="padding:2px 6px;font-size:10.5px;" data-act="fa-sort" data-sort="ovr">按战力</button>
            <button class="em-btn ${sortBy === 'potential' ? 'em-btn-gold' : ''}" style="padding:2px 6px;font-size:10.5px;" data-act="fa-sort" data-sort="potential">按潜力</button>
            <button class="em-btn ${sortBy === 'age' ? 'em-btn-gold' : ''}" style="padding:2px 6px;font-size:10.5px;" data-act="fa-sort" data-sort="age">按年龄</button>
          </div>
        </div>
        ${
          world
            ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;align-items:center;">
                <input id="em-fa-search" class="em-textarea" style="flex:1;min-width:120px;padding:4px 8px;font-size:12px;" value="${esc(app.faSearch || '')}" placeholder="搜自由人 ID 或姓名…" />
                <div style="display:flex;gap:3px;flex-wrap:wrap;">
                  ${['ALL', ...ROLES].map((r) => `<button class="em-btn ${roleF === r ? 'em-btn-blue' : ''}" style="padding:2px 6px;font-size:10.5px;" data-act="fa-role" data-role="${r}">${r === 'ALL' ? '全部' : ROLE_CN[r]}</button>`).join('')}
                </div>
              </div>
              <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;align-items:center;">
                <span class="em-v3-muted" style="font-size:10.5px;">国籍名额:</span>
                ${[['ALL', '全部'], ['NATIVE', `🏠 ${myReg} 本土`], ['IMPORT', '✈️ 外援']].map(([v, l]) =>
                  `<button class="em-btn ${natF === v ? 'em-btn-gold' : ''}" style="padding:2px 7px;font-size:10.5px;" data-act="fa-nat" data-nat="${v}">${l}</button>`
                ).join('')}
              </div>
              <div class="em-v3-market-list" data-scroll-id="fa-list">
                ${
                  filtered.slice(0, 60).map((p) => {
                    const dbP = app.esportsDb?.people?.[p.key];
                    const badge = p.isComebackLegend
                      ? `<span class="em-v3-pill gold">🔥 传奇复出</span>`
                      : p.age <= 19
                        ? `<span class="em-v3-pill blue">🌟 潜力新秀</span>`
                        : p.ovr >= 85
                          ? `<span class="em-v3-pill good">⚔️ 顶薪即战力</span>`
                          : `<span class="em-v3-pill">自由身</span>`;
                    const inWish = wishKeys.includes(p.key);
                    return `
                      <div class="em-v3-market-card">
                        ${renderPersonAvatarHtml({ name: p.id, aliases: [p.name, ...(dbP?.aliases || [])], avatarIndex: app.avatarIndex, size: 38, accentColor: '#7ce6ff' })}
                        <div style="flex:1;min-width:0;">
                          <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
                            <span class="em-v3-role-tag">${ROLE_CN[p.role] || p.role}</span>
                            <strong style="font-size:13px;">${esc(p.id)}</strong>
                            ${renderNatBadge(p.nationality, myReg)}
                            ${badge}
                          </div>
                          <div class="em-v3-muted" style="font-size:11px;margin-top:2px;">
                            ${esc(p.name !== p.id ? p.name + ' · ' : '')}${p.age}岁 · 估价年薪 ${p.salary || 120}万
                          </div>
                        </div>
                        <div style="text-align:right;flex-shrink:0;">
                          <div style="font-size:12.5px;font-weight:900;color:#ffd875;">OVR ${p.ovr}</div>
                          <div class="em-v3-muted" style="font-size:10.5px;">潜力 ${p.potential}</div>
                          ${
                            perms.isBossOrGm
                              ? `<div style="display:flex;gap:3px;margin-top:3px;justify-content:flex-end;">
                                   <button class="em-btn em-btn-blue" style="padding:1px 5px;font-size:10px;" data-act="owner-poach-story" data-key="${esc(p.key)}">💬 约谈</button>
                                   <button class="em-btn em-btn-gold" style="padding:1px 6px;font-size:10px;" data-act="owner-poach-sign" data-key="${esc(p.key)}">✍️ 签约</button>
                                 </div>`
                              : perms.canSubmitWishlist
                                ? `<button class="em-btn ${inWish ? 'em-btn-gold' : ''}" style="margin-top:3px;padding:1px 6px;font-size:10px;" data-act="wishlist-quick-add" data-key="${esc(p.key)}">${inWish ? '⭐ 已入心愿单' : '＋ 心愿单'}</button>`
                                : ''
                          }
                        </div>
                      </div>`;
                  }).join('') || `<div class="em-v3-empty">当前筛选条件下暂无自由球员</div>`
                }
              </div>`
            : `<div class="em-v3-empty">请先在「👤 个人」页开启年代沙盒，即可实时浏览当季全球自由市场！</div>`
        }
      </div>
    `;
  }

  if (subTab === 'retired') {
    const roleF = app.faRoleFilter || 'ALL';
    const q = String(app.retiredSearch || '').trim().toLowerCase();
    const filtered = retiredList.filter(
      (p) => (roleF === 'ALL' || p.role === roleF) && (!q || `${p.id} ${p.name || ''}`.toLowerCase().includes(q))
    );
    return `
      ${subTabsBar}
      <div class="em-v3-card">
        <div class="em-v3-card-hdr">
          <strong>🏛️ ${year}（${esc(seasonId)}）退役名宿殿堂 (${filtered.length})</strong>
          <span class="em-v3-pill">已按年份防时空穿越</span>
        </div>
        <div class="em-v3-muted" style="font-size:11px;margin-bottom:8px;line-height:1.5;">
          按「离场年限 + 年龄 + 直播保持手感」四档计算复出估算 OVR（大局观保底、操作自然衰减，封顶 89）。可先点「💬 劝说复出」发给 AI 写剧情，谈成后再点「🔄 确认复出」送进自由市场！
        </div>
        ${
          world
            ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;align-items:center;">
                <input id="em-ret-search" class="em-textarea" style="flex:1;min-width:120px;padding:4px 8px;font-size:12px;" value="${esc(app.retiredSearch || '')}" placeholder="搜退役名宿 ID 或姓名（如 Uzi / 若风 / Bang）…" />
                <div style="display:flex;gap:3px;flex-wrap:wrap;">
                  ${['ALL', ...ROLES].map((r) => `<button class="em-btn ${roleF === r ? 'em-btn-blue' : ''}" style="padding:2px 6px;font-size:10.5px;" data-act="fa-role" data-role="${r}">${r === 'ALL' ? '全部' : ROLE_CN[r]}</button>`).join('')}
                </div>
              </div>
              <div class="em-v3-market-list" data-scroll-id="ret-list">
                ${
                  filtered.slice(0, 60).map((lg) => {
                    const dbP = app.esportsDb?.people?.[lg.key];
                    return `
                      <div class="em-v3-market-card retired">
                        ${renderPersonAvatarHtml({ name: lg.id, aliases: [lg.name, ...(dbP?.aliases || [])], avatarIndex: app.avatarIndex, size: 42, accentColor: '#c8aa6e' })}
                        <div style="flex:1;min-width:0;">
                          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                            <span class="em-v3-role-tag">${ROLE_CN[lg.role] || lg.role}</span>
                            <strong style="font-size:13px;color:#f3e6c8;">${esc(lg.id)}</strong>
                            <span class="em-v3-pill ${lg.tierTone === 'good' ? 'good' : lg.tierTone === 'gold' ? 'gold' : lg.tierTone === 'blue' ? 'blue' : ''}">${esc(lg.tierTag)}</span>
                          </div>
                          <div class="em-v3-muted" style="font-size:11px;margin-top:2px;">
                            ${lg.age}岁 · ${lg.retiredYear}年退役（离场${lg.yearsOut}年）· ${esc(lg.willingness)}
                          </div>
                          <div style="display:flex;gap:5px;margin-top:6px;flex-wrap:wrap;">
                            <button class="em-btn em-btn-blue" style="padding:2px 8px;font-size:10.5px;" data-act="legend-invite-comeback" data-key="${esc(lg.key)}">💬 劝说复出（发剧情）</button>
                            <button class="em-btn em-btn-gold" style="padding:2px 8px;font-size:10.5px;" data-act="legend-confirm-comeback" data-key="${esc(lg.key)}">🔄 确认复出进自由市场</button>
                          </div>
                        </div>
                        <div style="text-align:right;flex-shrink:0;">
                          <div style="font-size:10.5px;color:#94a3b8;">巅峰 <strong>${lg.peakOvr}</strong></div>
                          <div style="font-size:13px;font-weight:900;color:#ffd875;margin-top:2px;">现估 ${lg.currentOvr}</div>
                        </div>
                      </div>`;
                  }).join('') || `<div class="em-v3-empty">当前年代暂无符合条件的已退役选手（早年赛季很多名将仍在现役！）</div>`
                }
              </div>`
            : `<div class="em-v3-empty">请先在「👤 个人」页开启年代沙盒，即可查看对应年份的退役名宿殿堂！</div>`
        }
      </div>
    `;
  }

  if (subTab === 'chronicle') {
    return `
      ${subTabsBar}
      <div class="em-v3-card" style="margin-bottom:10px;">
        <div class="em-v3-card-hdr">
          <strong>📜 时代规则与编年史</strong>
          <div style="display:flex;gap:4px;">
            <button class="em-btn ${chronFilter === 'ALL' ? 'em-btn-gold' : ''}" style="padding:2px 7px;font-size:10.5px;" data-act="chron-filter" data-f="ALL">全部</button>
            <button class="em-btn ${chronFilter === 'DYNAMIC' ? 'em-btn-gold' : ''}" style="padding:2px 7px;font-size:10.5px;" data-act="chron-filter" data-f="DYNAMIC">本档动态</button>
            <button class="em-btn ${chronFilter === 'HISTORICAL' ? 'em-btn-gold' : ''}" style="padding:2px 7px;font-size:10.5px;" data-act="chron-filter" data-f="HISTORICAL">史实纪要</button>
          </div>
        </div>
        ${envList.map((e) => `<div class="em-v3-news-line" style="border-left-color:#38bdf8;">🌐 ${esc(cleanChronicleText(e))}</div>`).join('')}
        ${(world?.transferNews || []).slice(0, 5).map((n) => `<div class="em-v3-news-line">${esc(cleanChronicleText(n))}</div>`).join('')}
        ${
          filteredChron.length
            ? `<div class="em-v3-chronicle-list" style="margin-top:6px;">
                ${filteredChron
                  .slice(0, 14)
                  .map((c, idx) => {
                    const isDyn = c.type !== 'HISTORICAL';
                    const bullets = cleanChronicleText(c.detail || '')
                      .split(/[；;]+/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    return `
                      <details class="em-v3-chron-card ${isDyn ? 'dyn' : 'hist'}" ${idx < 2 ? 'open' : ''}>
                        <summary class="em-v3-chron-sum">
                          <span class="em-v3-pill ${isDyn ? 'gold' : ''}">${c.year} ${esc(c.season)}</span>
                          <span class="em-v3-chron-title">${esc(cleanChronicleText(c.title))}</span>
                        </summary>
                        ${
                          bullets.length
                            ? `<ul class="em-v3-chron-ul">${bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
                            : ''
                        }
                      </details>`;
                  })
                  .join('')}
               </div>`
            : `<div class="em-v3-muted" style="font-size:12px;">暂无符合筛选条件的编年史记录</div>`
        }
      </div>

      <div class="em-v3-card">
        <div class="em-v3-card-hdr">
          <strong>🎵 S1–S16 全球总决赛战歌音乐盒</strong>
          <span class="em-v3-pill ${mp.playing ? 'good' : ''}">${mp.playing ? '播放中' : '暂停'}</span>
        </div>
        <div class="em-v3-music-now">${esc(curTrack.title)}</div>
        <div class="em-v3-music-controls">
          <button class="em-btn" data-act="music-prev">⏮</button>
          <button class="em-btn em-btn-gold" data-act="music-toggle">${mp.playing ? '⏸ 暂停' : '▶ 播放'}</button>
          <button class="em-btn" data-act="music-next">⏭</button>
          <button class="em-btn" data-act="music-loop">${mp.loopMode === 'single' ? '🔂 单曲' : mp.loopMode === 'shuffle' ? '🔀 随机' : '🔁 列表'}</button>
        </div>
        <div class="em-v3-track-list">
          ${WORLDS_TRACKS.map(
            (t, idx) => `<button class="em-v3-track-btn ${idx === mp.trackIndex ? 'active' : ''}" data-act="music-pick" data-idx="${idx}"><span>${esc(t.season)}</span><span>${esc(t.title.replace(/^S\d+\s*·\s*/, ''))}</span></button>`
          ).join('')}
        </div>
      </div>
    `;
  }

  // 默认：🏆 全球积分榜（点击任意战队弹出完整阵容、替补与教练六维！）
  return `
    ${subTabsBar}
    <div class="em-v3-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr">
        <strong>🏆 ${year}（${esc(seasonId)}）全球积分榜</strong>
        <div style="display:flex;gap:4px;flex-wrap:wrap;">
          ${MAJOR_REGIONS.map(
            (r) => `<button class="em-btn ${reg === r ? 'em-btn-gold' : ''}" style="padding:2px 7px;font-size:11px;" data-act="league-region" data-region="${r}">${r}</button>`
          ).join('')}
        </div>
      </div>
      <div class="em-v3-muted" style="font-size:11px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
        <span>💡 点击任意战队行，即可查看该队首发五虎、替补名单、主教练六维与当年管理层</span>
        ${world ? `<span style="display:inline-flex;gap:4px;flex-wrap:wrap;">
          <button class="em-btn em-btn-blue" style="padding:2px 7px;font-size:10.5px;" data-act="era-sync-from-mvu" title="把正文/MVU 里的最新胜负战绩与阵容变动同步进终端">🔄 同步正文战绩</button>
          <button class="em-btn" style="padding:2px 7px;font-size:10.5px;" data-act="era-open-calibrate" title="老档已有连胜/截胡但未自动同步时，可 10 秒手动校准对齐">✏️ 校准战绩</button>
        </span>` : ''}
      </div>
      ${
        standings.length
          ? `<table class="em-v3-table">
              <thead><tr><th>#</th><th>战队</th><th title="大场胜负（如 BO3/BO5 场次）">战绩</th><th title="小局净胜分：赢的小局减输的小局；同战绩按净胜排季后赛种子，进而影响 MSI 与世界赛名额">净胜ⓘ</th><th title="战队首发五虎平均综合战力（平均 OVR）">战力(均)ⓘ</th></tr></thead>
              <tbody>
                ${standings
                  .map((s, idx) => {
                    const isMe = s.tag === world?.meta?.userClubTag;
                    const tTheme = resolveClubTheme(s.tag, year, app.clubThemes || null);
                    const miniLogo = tTheme?.icon ? `<img class="em-v3-mini-logo" src="${esc(app.emAsset('teams/' + tTheme.icon))}" alt="" />` : '';
                    return `<tr class="em-v3-club-row-click ${isMe ? 'me-row' : ''}" data-act="inspect-club" data-club="${esc(s.tag)}" title="点击查看 ${esc(s.tag)} 完整阵容与教练组">
                      <td>${idx + 1}</td>
                      <td><span style="display:inline-flex;align-items:center;gap:5px;">${miniLogo}<strong>${esc(s.tag)}</strong><span class="em-v3-club-peek">阵容▸</span></span></td>
                      <td>${s.wins}-${s.losses}</td>
                      <td style="color:${s.gameDiff >= 0 ? '#6ee7b7' : '#fca5a5'};">${s.gameDiff >= 0 ? '+' : ''}${s.gameDiff}</td>
                      <td>${s.avgOvr}</td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>`
          : `<div class="em-v3-empty">尚未开启年代动态沙盒，点击个人页「🌍 开启年代沙盒」激活五大联赛积分榜！</div>`
      }
    </div>
  `;
}

/**
 * V3.0.4 俱乐部完整阵容 & 教练组侦察弹窗（从积分榜 / 赛程页点击任意战队触发）
 */
export function renderClubRosterModal(app) {
  const clubTag = app.inspectedClubTag;
  const world = app.eraWorld;
  if (!clubTag || !world?.clubs?.[clubTag]) return '';

  const club = world.clubs[clubTag];
  const year = world.meta.currentYear || 2025;
  const seasonId = world.meta.currentSeason || 'S15';
  const theme = resolveClubTheme(clubTag, year, app.clubThemes || null);
  const logoHtml = theme?.icon
    ? `<img class="em-v3-crest-logo" style="width:42px;height:42px;" src="${esc(app.emAsset('teams/' + theme.icon))}" alt="${esc(clubTag)}" />`
    : '🏟️';
  const avgOvr = getClubAverageOvr(world, clubTag).toFixed(1);
  const isMe = clubTag === world.meta.userClubTag;
  const coachObj = isMe && world.meta.mode === 'coach' && world.userCoach
    ? { id: world.userCoach.name, name: `${world.userCoach.name}（你）`, coachStats: world.userCoach.attributes }
    : resolveTeamCoach(app.esportsDb, clubTag, seasonId);
  const cs = coachObj?.coachStats || { draft: 76, macro: 76, adapt: 75, morale: 75, scouting: 75, composure: 75 };
  const mgr = club.manager || { name: `${clubTag} 经理`, role: '俱乐部经理', style: 'balanced' };
  const mgrStyleMap = { galactico: '银河战舰·舍得砸钱', moneyball: '精打细算·偏爱青训', chaotic: '高压宫斗·战绩至上', balanced: '稳健均衡' };
  const perms = getIdentityPermissions(world);
  const wishKeys = app.offseasonDraft?.signKeys || [];

  const renderPlayerItem = (p, isBench = false) => {
    if (!p) return '';
    const dbP = app.esportsDb?.people?.[p.key];
    const inWish = wishKeys.includes(p.key);
    const sigStr = (p.signatures || []).slice(0, 3).map((s) => (typeof s === 'string' ? s : s.name || s.id)).filter(Boolean).join(' / ');
    return `
      <div class="em-v3-market-card ${isBench ? 'bench' : ''}">
        ${renderPersonAvatarHtml({ name: p.id, aliases: [p.name, ...(dbP?.aliases || [])], avatarIndex: app.avatarIndex, size: isBench ? 34 : 40, accentColor: theme?.primary || '#c8aa6e' })}
        <div style="flex:1;min-width:0;">
          <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
            <span class="em-v3-role-tag">${ROLE_CN[p.role] || p.role}</span>
            <strong style="font-size:13px;">${esc(p.id)}</strong>
            ${renderNatBadge(p.nationality, world.clubs?.[world.meta?.userClubTag]?.region || club.region)}
            ${isBench ? `<span class="em-v3-pill">替补</span>` : ''}
            ${p.isComebackLegend ? `<span class="em-v3-pill gold">🔥 复出</span>` : ''}
          </div>
          <div class="em-v3-muted" style="font-size:11px;margin-top:2px;">
            ${p.age}岁 · 合同余 ${p.contractYears ?? 1} 年 · 年薪 ${p.salary || 150}万${sigStr ? ` · 绝活：${esc(sigStr)}` : ''}
          </div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div style="font-size:13px;font-weight:900;color:#ffd875;">OVR ${p.ovr}</div>
          <div class="em-v3-muted" style="font-size:10.5px;">潜力 ${p.potential}</div>
          ${!isMe && perms.canSubmitWishlist ? `<button class="em-btn ${inWish ? 'em-btn-gold' : ''}" style="margin-top:3px;padding:1px 6px;font-size:10px;" data-act="wishlist-quick-add" data-key="${esc(p.key)}">${inWish ? '⭐ 已关注' : '＋ 心愿单'}</button>` : ''}
          ${!isMe && perms.isBossOrGm ? `<div style="display:flex;gap:3px;margin-top:3px;justify-content:flex-end;">
            <button class="em-btn em-btn-blue" style="padding:1px 5px;font-size:10px;" data-act="owner-poach-story" data-key="${esc(p.key)}">💬 谈</button>
            <button class="em-btn em-btn-gold" style="padding:1px 5px;font-size:10px;" data-act="owner-poach-sign" data-key="${esc(p.key)}">💰 买断(${estimateBuyoutFee(world, p.key)}万)</button>
          </div>` : ''}
        </div>
      </div>`;
  };

  const starters = ROLES.map((r) => world.players?.[club.roster?.[r]]).filter(Boolean);
  const bench = (club.bench || []).map((k) => world.players?.[k]).filter(Boolean);

  return `
    <div class="em-v3-social-popup-backdrop" data-act="close-club-modal">
      <div class="em-v3-club-modal" data-scroll-id="club-modal" style="${buildThemeCssVars(theme)}" onclick="event.stopPropagation()">
        <div class="em-v3-card-hdr" style="margin-bottom:10px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:10px;">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            ${logoHtml}
            <div style="min-width:0;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <strong style="font-size:16px;color:#fff6dc;">${esc(clubTag)}</strong>
                <span class="em-v3-pill gold">${esc(club.region)} · ${year} ${esc(seasonId)}</span>
                ${isMe ? `<span class="em-v3-pill good">我方主队</span>` : ''}
              </div>
              <div class="em-v3-muted" style="font-size:11.5px;margin-top:3px;">
                战绩 <strong>${club.wins}-${club.losses}</strong>（净胜 ${(club.gameWins - club.gameLosses) >= 0 ? '+' : ''}${club.gameWins - club.gameLosses}）· 均战力 <strong style="color:#ffd875;">${avgOvr}</strong> · 预算 ${club.finance?.budget || 1500}万
              </div>
            </div>
          </div>
          <button class="em-btn em-btn-red" style="padding:3px 10px;font-size:12px;" data-act="close-club-modal">✕</button>
        </div>

        <div class="em-v3-club-staff-grid">
          <div class="em-v3-staff-box">
            <div style="display:flex;align-items:center;gap:8px;">
              ${renderPersonAvatarHtml({ name: coachObj?.id || '主教练', aliases: [coachObj?.name], avatarIndex: app.avatarIndex, size: 36, accentColor: '#ffd875' })}
              <div style="min-width:0;">
                <div style="font-size:11px;color:#94a3b8;">📋 主教练</div>
                <strong style="font-size:13px;color:#ffd875;">${esc(coachObj?.id || '主教练')}</strong>
              </div>
            </div>
            <div class="em-v3-muted" style="font-size:10.5px;margin-top:5px;">
              BP ${cs.draft ?? 76} · 运营 ${cs.macro ?? 76} · 应变 ${cs.adapt ?? 75} · 更衣室 ${cs.morale ?? 75} · 识才 ${cs.scouting ?? 75} · 抗压 ${cs.composure ?? 75}
            </div>
          </div>
          <div class="em-v3-staff-box">
            <div style="display:flex;align-items:center;gap:8px;">
              ${renderPersonAvatarHtml({ name: mgr.id || mgr.name, aliases: [mgr.name], avatarIndex: app.avatarIndex, size: 36, accentColor: '#7ce6ff' })}
              <div style="min-width:0;">
                <div style="font-size:11px;color:#94a3b8;">💼 当季在任管理层</div>
                <strong style="font-size:13px;color:#e2e8f0;">${esc(mgr.name)}</strong>
              </div>
            </div>
            <div class="em-v3-muted" style="font-size:10.5px;margin-top:5px;">
              ${esc(mgr.role || '经理')} · ${esc(mgrStyleMap[mgr.style] || '稳健均衡')}
            </div>
          </div>
        </div>

        <div style="font-size:12px;font-weight:800;color:#7ce6ff;margin:10px 0 6px;">⚔️ 首发五虎 (${starters.length})</div>
        <div class="em-v3-market-list">${starters.map((p) => renderPlayerItem(p, false)).join('')}</div>

        ${
          bench.length
            ? `<div style="font-size:12px;font-weight:800;color:#94a3b8;margin:10px 0 6px;">🪑 替补与青训 (${bench.length})</div>
               <div class="em-v3-market-list">${bench.map((p) => renderPlayerItem(p, true)).join('')}</div>`
            : ''
        }
      </div>
    </div>
  `;
}

/**
 * 子页 5：💬 共通社交页（图二修复：按人聚合展示「姓名 + ID + 身份 + 好感」，点击弹出悬浮详情卡片！）
 */
function renderSocialLockerTab(app) {
  const ctx = app.ctx || {};
  const world = app.eraWorld;
  const persons = parseSocialPersons(ctx.social);
  const club = world?.meta?.userClubTag ? world.clubs[world.meta.userClubTag] : null;
  const mgr = club?.manager;
  const selIdx = app.selectedSocialPersonIdx;
  const selPerson = Number.isInteger(selIdx) && persons[selIdx] ? persons[selIdx] : null;

  const popupHtml = selPerson
    ? `<div class="em-v3-social-popup-backdrop" data-act="social-close-detail">
         <div class="em-v3-social-popup" onclick="event.stopPropagation()">
           <div class="em-v3-card-hdr" style="margin-bottom:8px;">
             <div style="display:flex;align-items:center;gap:10px;min-width:0;">
               ${renderPersonAvatarHtml({ name: selPerson.id, aliases: [selPerson.name], avatarIndex: app.avatarIndex, size: 48, accentColor: 'var(--em-theme-primary, #ffd875)' })}
               <div style="min-width:0;">
                 <strong style="font-size:15px;color:#ffd875;">${esc(selPerson.displayTitle)}</strong>
                 <div style="display:flex;gap:5px;margin-top:4px;flex-wrap:wrap;">
                   <span class="em-v3-pill blue">${esc(selPerson.role)}</span>
                   ${selPerson.relation ? `<span class="em-v3-pill">${esc(selPerson.relation)}</span>` : ''}
                   ${selPerson.favor !== null ? `<span class="em-v3-pill gold">好感度 ${esc(selPerson.favor)}</span>` : ''}
                 </div>
               </div>
             </div>
             <div style="display:flex;gap:4px;">
               <button class="em-btn" style="padding:3px 7px;font-size:11px;" data-act="upload-person-avatar" data-person="${esc(selPerson.id)}" title="为该人物上传自定义本地头像">📷</button>
               <button class="em-btn" data-act="social-close-detail">✕</button>
             </div>
           </div>
           ${selPerson.secret ? `<div class="em-v3-news-line" style="border-left-color:#f472b6;"><strong>🤫 隐秘/心思：</strong>${esc(selPerson.secret)}</div>` : ''}
           ${selPerson.resource ? `<div class="em-v3-news-line" style="border-left-color:#38bdf8;"><strong>💼 掌握资源：</strong>${esc(selPerson.resource)}</div>` : ''}
           ${selPerson.recent ? `<div class="em-v3-news-line" style="border-left-color:#34d399;"><strong>📌 最近互动：</strong>${esc(selPerson.recent)}</div>` : ''}
           ${selPerson.extra ? `<div class="em-v3-news-line">${esc(selPerson.extra)}</div>` : ''}
         </div>
       </div>`
    : '';

  return `
    ${
      mgr
        ? `<div class="em-v3-card" style="margin-bottom:10px;">
            <div class="em-v3-card-hdr"><strong>💼 在任俱乐部管理层</strong><span class="em-v3-pill gold">${world.meta.currentYear} 在任</span></div>
            <div style="display:flex;align-items:center;gap:10px;">
              ${renderPersonAvatarHtml({ name: mgr.id || mgr.name, aliases: [mgr.name], avatarIndex: app.avatarIndex, size: 42, accentColor: 'var(--em-theme-primary, #ffd875)' })}
              <div>
                <div style="font-size:15px;font-weight:900;color:#fff5dc;">${esc(mgr.name)} <span class="em-v3-pill">${esc(mgr.role || '经理')}</span></div>
                <div class="em-v3-muted" style="font-size:12px;margin-top:3px;">建队风格：${esc(MANAGER_STYLE_LABELS[mgr.style] || '稳健务实')}｜信任度 ${world.userCoach?.boardTrust ?? 75}/100</div>
              </div>
            </div>
          </div>`
        : ''
    }
    <div class="em-v3-card">
      <div class="em-v3-card-hdr"><strong>💬 电竞圈社交关系网 (${persons.length}人)</strong><span class="em-v3-muted">点击人物看详情</span></div>
      ${
        persons.length
          ? `<div class="em-v3-person-grid">
              ${persons
                .map(
                  (p, idx) => `<button type="button" class="em-v3-person-card" data-act="social-open-detail" data-idx="${idx}">
                    <div style="display:flex;align-items:center;gap:9px;">
                      ${renderPersonAvatarHtml({ name: p.id, aliases: [p.name], avatarIndex: app.avatarIndex, size: 38, accentColor: 'var(--em-theme-primary, #c8aa6e)' })}
                      <div style="flex:1;min-width:0;">
                        <div class="em-v3-person-head">
                          <strong>${esc(p.displayTitle)}</strong>
                          ${p.favor !== null ? `<span class="em-v3-pill gold">♥ ${esc(p.favor)}</span>` : ''}
                        </div>
                        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:3px;">
                          <span class="em-v3-pill blue">${esc(p.role)}</span>
                          ${p.relation ? `<span class="em-v3-pill">${esc(p.relation)}</span>` : ''}
                        </div>
                      </div>
                    </div>
                    ${p.recent ? `<div class="em-v3-person-snip">${esc(p.recent)}</div>` : ''}
                  </button>`
                )
                .join('')}
             </div>`
          : `<div class="em-v3-empty">当前对话尚无 MVU 社交人物记录；剧情结识队友、解说或管理层后会自动同步显示。</div>`
      }
    </div>
    ${popupHtml}
  `;
}

/**
 * 子页 6：🔄 跨身份职业转型与财富中心
 */
function renderCareerTransitionTab(app, perms) {
  const world = app.eraWorld;
  const wealth = world?.userCareer?.personalWealth ?? (app.ctx?.personalWealth || 18);
  const foundValuation = world ? estimateClubAcquisitionPrice(world, world.meta.userClubTag, { action: 'found' }) : null;
  const threshold = foundValuation?.totalPrice || (world ? getMinOwnerThresholdForEra(world) : 5400);
  const pct = Math.min(100, Math.round((wealth / Math.max(1, threshold)) * 100));
  const clubs = world ? Object.keys(world.clubs || {}) : (app.seasons?.[app.config?.seasonId || 'S15']?.teams || []).map((t) => t.tag);
  const acquireTargetTag = (app.careerAcquireTargetTag && world?.clubs?.[app.careerAcquireTargetTag])
    ? app.careerAcquireTargetTag
    : (world?.meta?.userClubTag || clubs[0] || 'BLG');
  const acquireValuation = world ? estimateClubAcquisitionPrice(world, acquireTargetTag, { action: 'acquire' }) : null;
  const canAffordAcquire = Boolean(acquireValuation && wealth >= acquireValuation.totalPrice);
  const canAffordFound = Boolean(foundValuation && wealth >= foundValuation.totalPrice);

  const os = world?.ownerState || null;

  return `
    <div class="em-v3-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr">
        <strong>📋 选手退役转型教练</strong>
        ${perms.canRetireToCoach ? `<span class="em-v3-pill good">可随时转型</span>` : perms.isOwner ? `<span class="em-v3-pill blue">🔒 老板请用多帽兼任</span>` : `<span class="em-v3-pill">🔒 当前已是教练身份</span>`}
      </div>
      <p class="em-v3-muted" style="font-size:12px;margin:0 0 8px;">
        脱下队服拿起战术板！系统会根据你选手时期的意识、沟通、适应与荣誉自动折算教练六维属性，并发送转型剧情给酒馆 AI。
      </p>
      ${
        perms.canRetireToCoach
          ? `<div class="em-v3-form-grid" style="margin-bottom:8px;">
              <div class="em-v3-field">
                <label>转型起步岗位</label>
                <select id="em-retire-origin">
                  <option value="assistant_coach">🎧 一队助教 → 临危代理主教练（推荐）</option>
                  <option value="youth_coach">🌱 青训教练 → 临危代理主教练</option>
                  <option value="head_coach">👔 名宿直聘正式主教练</option>
                </select>
              </div>
              <div class="em-v3-field">
                <label>执教目标俱乐部</label>
                <select id="em-retire-club">
                  ${clubs.map((c) => `<option value="${esc(c)}" ${c === (world?.meta?.userClubTag || app.ctx?.teamTag) ? 'selected' : ''}>${esc(c)}</option>`).join('')}
                </select>
              </div>
            </div>
            <button class="em-btn em-btn-gold" style="width:100%;padding:9px;font-weight:900;" data-act="career-retire-to-coach">🔄 正式退役并转型执教（同步 MVU 与酒馆剧情）</button>`
          : `<button class="em-btn em-btn-locked" style="width:100%;" disabled>${perms.isOwner ? '🔒 老板可在「👤 个人 → 多帽兼任」随时开启兼任主教练' : '🔒 你当前已经处于教练职业路径中'}</button>`
      }
    </div>

    <div class="em-v3-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr">
        <strong>👔 代理主教练正式转正</strong>
        ${perms.isInterim ? (perms.canPromoteInterim ? `<span class="em-v3-pill good">考核达标</span>` : `<span class="em-v3-pill warn">考核进行中</span>`) : `<span class="em-v3-pill">🔒 无需考核</span>`}
      </div>
      <p class="em-v3-muted" style="font-size:12px;margin:0 0 8px;">
        由分析师、青训教练或助教临危受命担任代理主帅后，带队赢满 3 场或管理层信任度 ≥ 80 即可正式转正，解锁休赛期引援心愿单与高薪长约！
      </p>
      <button class="em-btn ${perms.canPromoteInterim ? 'em-btn-gold' : 'em-btn-locked'}" style="width:100%;" data-act="coach-promote-interim" ${perms.canPromoteInterim ? '' : 'disabled'}>
        ${perms.canPromoteInterim ? '✍️ 立即签署正式主教练合同' : perms.isInterim ? '🔒 尚未满足转正考核条件' : '🔒 当前并非代理主教练'}
      </button>
    </div>

    ${
      perms.isOwner && os
        ? `<div class="em-v3-card" style="border-color:rgba(52,211,153,0.45);">
             <div class="em-v3-card-hdr">
               <strong>👑 俱乐部控股与私账 / 公账调度</strong>
               <span class="em-v3-pill good">✅ 控股 ${os.equityPct ?? 100}%</span>
             </div>
             <p class="em-v3-muted" style="font-size:12px;margin:0 0 10px;line-height:1.55;">
               你已是 <strong>${esc(world?.meta?.userClubTag || '本俱乐部')}</strong> 实际控制人！<strong>俱乐部公账</strong>专用于发薪、引援与基建运维，<strong>老板私账</strong>是你的个人身家；你可随时用私账免息注资驰援俱乐部（不稀释股权），或在账面盈余时提取股东分红！
             </p>
             <div class="em-v3-mini-stats" style="margin-bottom:10px;">
               <div><span class="em-v3-muted">俱乐部公账</span><strong style="color:#ffd875;">${os.cash ?? 0} 万</strong></div>
               <div><span class="em-v3-muted">老板私账</span><strong style="color:#6ee7b7;">${wealth} 万</strong></div>
             </div>
             <div style="display:flex;gap:6px;flex-wrap:wrap;">
               <button class="em-btn em-btn-blue" style="flex:1;padding:8px;font-weight:800;" data-act="owner-inject-cash">💸 私账免息注资进公账</button>
               <button class="em-btn em-btn-gold" style="flex:1;padding:8px;font-weight:800;" data-act="owner-withdraw-dividend">💰 提取股东分红至私账</button>
             </div>
           </div>`
        : `<div class="em-v3-card" style="border-color:rgba(250,204,21,0.4);">
             <div class="em-v3-card-hdr">
               <strong>🏢 收购 / 自建俱乐部转老板</strong>
               <span class="em-v3-pill ${canAffordFound || canAffordAcquire ? 'good' : 'warn'}">${canAffordFound || canAffordAcquire ? '✅ 资金达标' : '🔒 需全额实缴（禁个人贷款）'}</span>
             </div>
             <p class="em-v3-muted" style="font-size:12px;margin:0 0 8px;line-height:1.5;">
               不同年份、不同赛区与豪门/垫底俱乐部的收购价差异巨大（S1–S3 百余万，S7–S12 联盟化豪门 2–3 亿+，S13+ 回调）。<strong>选手/教练严禁个人无门槛贷款买队</strong>，必须实打实攒够个人资产，或在酒馆正文谈判拉来投资财团！
             </p>
             ${renderBar(`个人存款 vs ${world?.meta?.currentYear || ''}年新建席位基准（${wealth} 万 / ${threshold} 万）`, pct, 100, '#fbbf24')}
             ${
               world && acquireValuation
                 ? `<div style="margin-top:8px;padding:8px 10px;border-radius:7px;background:rgba(15,23,42,0.55);border:1px solid rgba(250,204,21,0.28);">
                      <div class="em-v3-field" style="margin-bottom:6px;">
                        <label style="font-size:11px;color:#fde68a;">选择目标收购战队（实时按年份/阵容/品牌估值）</label>
                        <select id="em-acquire-club-select">
                          ${clubs.map((c) => {
                            const v = estimateClubAcquisitionPrice(world, c, { action: 'acquire' });
                            return `<option value="${esc(c)}" ${c === acquireTargetTag ? 'selected' : ''}>${esc(c)} · ${esc(v.tierLabel)}（估值 ${v.totalPrice} 万）</option>`;
                          }).join('')}
                        </select>
                      </div>
                      <div style="font-size:11.5px;color:#e2e8f0;line-height:1.5;">
                        <div>🏷️ <strong>${esc(acquireTargetTag)}</strong> 收购报价：<strong style="color:#ffd875;">${acquireValuation.totalPrice} 万 RMB</strong>（${esc(acquireValuation.eraTierNote)}）</div>
                        <div style="color:#94a3b8;font-size:11px;">明细：${esc(acquireValuation.breakdownText)}</div>
                        <div style="color:${canAffordAcquire ? '#6ee7b7' : '#fca5a5'};font-size:11px;margin-top:2px;">
                          ${canAffordAcquire ? '✅ 你的个人存款足以全款收购该俱乐部！' : `⚠️ 个人存款还差 ${acquireValuation.totalPrice - wealth} 万（严禁个人贷款买队）`}
                        </div>
                      </div>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                      <button class="em-btn ${canAffordFound ? 'em-btn-gold' : 'em-btn-locked'}" style="flex:1;padding:8px;font-weight:900;" data-act="owner-open-custom-club" ${canAffordFound ? '' : 'disabled'}>
                        ${canAffordFound ? `✨ 自建新队（${foundValuation.totalPrice}万）` : `🔒 自建需 ${foundValuation.totalPrice}万`}
                      </button>
                      <button class="em-btn ${canAffordAcquire ? 'em-btn-blue' : 'em-btn-locked'}" style="flex:1;padding:8px;font-weight:900;" data-act="career-acquire-club" ${canAffordAcquire ? '' : 'disabled'}>
                        ${canAffordAcquire ? `🏢 全款收购 ${esc(acquireTargetTag)}` : `🔒 收购需 ${acquireValuation.totalPrice}万`}
                      </button>
                    </div>
                    <button class="em-btn" style="width:100%;margin-top:6px;padding:7px;font-size:11.5px;border-color:rgba(125,211,252,0.45);color:#7dd3fc;font-weight:800;" data-act="career-pitch-investors">
                      💬 资金不够？发给正文 AI 演「拉金主 / 联合财团入股」谈判剧情
                    </button>`
                 : `<button class="em-btn em-btn-gold" style="width:100%;margin-top:8px;" data-act="era-open-wizard">🌍 开启年代沙盒并以老板身份建队</button>`
             }
           </div>`
    }
  `;
}

/**
 * 统一悬浮球小手机终端主渲染入口（6 格底部导航：个人 / 战队 / 赛程 / 联盟 / 社交 / 转型）
 */
export function renderUnifiedTerminalView(app) {
  const theme = resolveActiveTerminalTheme(app);
  if (app.showEraWizard) {
    return `<div class="em-v3-terminal-wrap">${renderEraSetupWizard(app)}</div>`;
  }

  const perms = getEffectivePermissions(app);
  const tab = app.phoneSubTab || 'profile';
  const tabs = [
    { id: 'profile', label: '👤 个人' },
    { id: 'club', label: '🏟️ 战队' },
    { id: 'schedule', label: '📅 赛程' },
    { id: 'league', label: '🌍 联盟' },
    { id: 'social', label: '💬 社交' },
    { id: 'career', label: '🔄 转型' },
  ];

  let bodyHtml = '';
  if (tab === 'profile') bodyHtml = renderProfileHomeTab(app, perms, theme);
  else if (tab === 'club') bodyHtml = renderClubRosterTab(app, perms);
  else if (tab === 'schedule') bodyHtml = renderScheduleTab(app);
  else if (tab === 'league') bodyHtml = renderLeagueChronicleView(app);
  else if (tab === 'social') bodyHtml = renderSocialLockerTab(app);
  else bodyHtml = renderCareerTransitionTab(app, perms);

  return `
    <div class="em-v3-phone-body">
      <div class="em-v3-phone-scroll" data-scroll-id="phone-scroll">
        ${bodyHtml}
      </div>
      <div class="em-v3-phone-dock-tabs cols-6">
        ${tabs
          .map(
            (t) => `<button class="em-v3-phone-tab ${tab === t.id ? 'active' : ''}" data-act="phone-tab" data-sub="${t.id}">${t.label}</button>`
          )
          .join('')}
      </div>
      ${renderCustomClubModal(app)}
      ${renderCoachHireModal(app)}
      ${renderBatchSimResultModal(app)}
      ${renderOwnerStorySyncModal(app)}
      ${renderEraCalibrateModal(app)}
      ${renderScrimSetupModal(app)}
    </div>
  `;
}

function renderScrimSetupModal(app) {
  if (!app.showScrimModal) return '';
  const world = app.eraWorld;
  const userTag = world?.meta?.userClubTag || app.config?.blueTeamTag || 'RNG';
  const userRegion = world?.meta?.userRegion || 'LPL';
  const allClubs = world
    ? Object.values(world.clubs || {}).filter((c) => c && c.tag && c.tag !== userTag)
    : [];
  const sameReg = allClubs.filter((c) => c.region === userRegion).sort((a, b) => a.tag.localeCompare(b.tag));
  const otherReg = allClubs.filter((c) => c.region !== userRegion).sort((a, b) => String(a.region).localeCompare(String(b.region)) || a.tag.localeCompare(b.tag));
  const fallbackTags = ['BLG', 'TES', 'JDG', 'EDG', 'RNG', 'IG', 'WBG', 'T1', 'GEN', 'HLE', 'DK', 'G2'].filter((t) => t !== userTag);
  const defaultOpp = app.scrimDraft?.opponentTag || sameReg[0]?.tag || otherReg[0]?.tag || fallbackTags[0] || 'T1';
  const defaultBo = app.scrimDraft?.bo || 'BO3';
  const defaultSide = app.scrimDraft?.userSide || 'BLUE';

  return `
    <div class="em-v3-social-popup-backdrop" data-act="close-scrim-modal">
      <div class="em-v3-social-popup" style="max-width:420px;width:92vw;" onclick="event.stopPropagation()">
        <div class="em-v3-card-hdr" style="margin-bottom:8px;">
          <strong>🧪 约场内部训练赛（Scrims）</strong>
          <button class="em-btn" style="padding:2px 8px;" data-act="close-scrim-modal">✕</button>
        </div>
        <div style="font-size:11.5px;color:#7dd3fc;background:rgba(14,165,233,0.12);border:1px solid rgba(56,189,248,0.35);border-radius:6px;padding:8px;margin-bottom:10px;line-height:1.5;">
          🔒 <strong>严格保密 · 独立于正式联赛</strong>：可随时任选本赛区或跨赛区强队试阵约战，打完<strong>绝不改动正式赛程、积分榜、资金或下课考核</strong>；生成的战报自动开启训练赛保密红线，严禁输出虎扑/抗吧评分与公开解说。
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div>
            <label style="font-size:11.5px;color:#9ba7b8;display:block;margin-bottom:3px;">约战对手俱乐部</label>
            <select id="em-scrim-opp" class="em-v3-select">
              ${
                allClubs.length
                  ? `${sameReg.length ? `<optgroup label="${esc(userRegion)} 本赛区战队">${sameReg.map((c) => `<option value="${esc(c.tag)}" ${c.tag === defaultOpp ? 'selected' : ''}>${esc(c.tag)}（${esc(c.name || c.tag)}）</option>`).join('')}</optgroup>` : ''}
                     ${otherReg.length ? `<optgroup label="跨赛区国际强队约战">${otherReg.map((c) => `<option value="${esc(c.tag)}" ${c.tag === defaultOpp ? 'selected' : ''}>[${esc(c.region)}] ${esc(c.tag)}（${esc(c.name || c.tag)}）</option>`).join('')}</optgroup>` : ''}`
                  : fallbackTags.map((t) => `<option value="${esc(t)}" ${t === defaultOpp ? 'selected' : ''}>${esc(t)}</option>`).join('')
              }
            </select>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div>
              <label style="font-size:11.5px;color:#9ba7b8;display:block;margin-bottom:3px;">训练赛赛制</label>
              <select id="em-scrim-bo" class="em-v3-select">
                <option value="BO1" ${defaultBo === 'BO1' ? 'selected' : ''}>BO1（单局试阵）</option>
                <option value="BO3" ${defaultBo === 'BO3' ? 'selected' : ''}>BO3（常规训练块）</option>
                <option value="BO5" ${defaultBo === 'BO5' ? 'selected' : ''}>BO5（高强度满打）</option>
              </select>
            </div>
            <div>
              <label style="font-size:11.5px;color:#9ba7b8;display:block;margin-bottom:3px;">我方阵营（${esc(userTag)}）</label>
              <select id="em-scrim-side" class="em-v3-select">
                <option value="BLUE" ${defaultSide === 'BLUE' ? 'selected' : ''}>蓝色方（先选）</option>
                <option value="RED" ${defaultSide === 'RED' ? 'selected' : ''}>红色方（后手康特）</option>
              </select>
            </div>
          </div>
        </div>
        <div style="display:flex;gap:8px;margin-top:12px;">
          <button class="em-btn" style="flex:1;" data-act="close-scrim-modal">取消</button>
          <button class="em-btn em-btn-gold" style="flex:2;font-weight:900;" data-act="confirm-start-scrim">⚔️ 立即开打内部训练赛</button>
        </div>
      </div>
    </div>
  `;
}

function renderEraCalibrateModal(app) {
  if (!app.showEraCalibrateModal || !app.eraWorld) return '';
  const world = app.eraWorld;
  const userTag = world.meta.userClubTag;
  const club = userTag ? world.clubs?.[userTag] : null;
  if (!club) return '';
  const ctx = app.ctx || {};
  const userP = world.players?.[world.meta.userPlayerKey || '__user_player__'] || null;
  const curIgn = userP?.id || ctx.ign || world.meta.userName || '主角';
  const curRole = userP?.role || ctx.role || 'MID';
  const curOvr = userP?.ovr || ctx.playerEvalOvr || 85;
  const isUserAlreadyStarter = Object.values(club.roster || {}).includes(world.meta.userPlayerKey || '__user_player__');
  const isPlayerMode = world.meta.mode === 'player';

  return `
    <div class="em-v3-social-popup-backdrop" data-act="era-close-calibrate">
      <div class="em-v3-social-popup" style="max-width:440px;width:92vw;max-height:84vh;overflow-y:auto;" onclick="event.stopPropagation()">
        <div class="em-v3-card-hdr" style="margin-bottom:8px;">
          <strong style="font-size:14.5px;color:#ffd875;">✏️ 校准 ${esc(club.tag)} 阵容与赛季战绩（老档/正文对齐）</strong>
          <button class="em-btn em-btn-red" style="padding:2px 8px;" data-act="era-close-calibrate">✕</button>
        </div>

        <div class="em-v3-notice-box" style="margin-bottom:10px;font-size:11.5px;line-height:1.55;">
          💡 <strong>剧情优先对齐工具：</strong>老档升级到 V3.0 或直接在正文里打完比赛/截胡换人后，先点「🔄 一键读取正文 MVU」，若正文还没写进变量，也可直接在下方填数字与首发名单，10 秒与正文完全同步！
          <div style="margin-top:6px;">
            <button class="em-btn em-btn-blue" style="width:100%;padding:5px 8px;font-size:11.5px;font-weight:700;" data-act="era-sync-from-mvu">🔄 一键从酒馆最新楼层 MVU 自动同步</button>
          </div>
        </div>

        <div style="margin-bottom:10px;">
          <div class="em-v3-label" style="margin-bottom:4px;">🏆 1. 校准本队大场战绩与连胜（同步推进后台联盟赛程）</div>
          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;">
            <label style="font-size:11px;color:#cbd5e1;">胜场
              <input id="em-cal-wins" type="number" min="0" max="40" class="em-v3-input" value="${Number(club.wins) || 0}" />
            </label>
            <label style="font-size:11px;color:#cbd5e1;">负场
              <input id="em-cal-losses" type="number" min="0" max="40" class="em-v3-input" value="${Number(club.losses) || 0}" />
            </label>
            <label style="font-size:11px;color:#cbd5e1;">连胜(负为连败)
              <input id="em-cal-streak" type="number" min="-20" max="40" class="em-v3-input" value="${Number(club.streak) || 0}" />
            </label>
          </div>
          <label style="display:block;font-size:11px;color:#cbd5e1;margin-top:6px;">
            已击败过的对手（可选，逗号或空格分隔，如 <code style="color:#ffd875;">EDG, LNG</code>，自动扣除对方伪全胜）
            <input id="em-cal-beat-opps" type="text" class="em-v3-input" value="" placeholder="例：EDG, LNG" style="margin-top:3px;" />
          </label>
        </div>

        ${isPlayerMode ? `
        <div style="margin-bottom:10px;padding:8px 10px;border-radius:8px;background:rgba(10,200,249,0.08);border:1px solid rgba(10,200,249,0.3);">
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#7ce6ff;font-weight:700;cursor:pointer;">
            <input id="em-cal-put-user" type="checkbox" ${!isUserAlreadyStarter ? 'checked' : ''} />
            <span>把我本人设为 ${esc(club.tag)} 首发（原首发自动移入替补席）</span>
          </label>
          <div style="display:grid;grid-template-columns:1.2fr 0.9fr 0.8fr;gap:6px;margin-top:6px;">
            <label style="font-size:10.5px;color:#94a3b8;">主角 ID
              <input id="em-cal-user-ign" type="text" class="em-v3-input" value="${esc(curIgn)}" />
            </label>
            <label style="font-size:10.5px;color:#94a3b8;">位置
              <select id="em-cal-user-role" class="em-v3-input">
                ${ROLES.map((r) => `<option value="${r}" ${r === curRole ? 'selected' : ''}>${ROLE_CN[r]}</option>`).join('')}
              </select>
            </label>
            <label style="font-size:10.5px;color:#94a3b8;">评分
              <input id="em-cal-user-ovr" type="number" min="55" max="99" class="em-v3-input" value="${curOvr}" />
            </label>
          </div>
        </div>` : ''}

        <div style="margin-bottom:10px;">
          <div class="em-v3-label" style="margin-bottom:4px;">⚔️ 2. 可选：微调本队 5 路首发（填选手 ID，如正文截胡了某位选手）</div>
          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;">
            ${ROLES.map((r) => {
              const p = world.players?.[club.roster?.[r]];
              return `<label style="font-size:10.5px;color:#94a3b8;">${ROLE_CN[r]}
                <input id="em-cal-slot-${r}" type="text" class="em-v3-input" value="${esc(p?.id || '')}" placeholder="选手 ID" />
              </label>`;
            }).join('')}
          </div>
        </div>

        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button class="em-btn" data-act="era-close-calibrate">取消</button>
          <button class="em-btn em-btn-gold" style="font-weight:800;" data-act="era-confirm-calibrate">✅ 保存并同步对齐</button>
        </div>
      </div>
    </div>
  `;
}
