/**
 * V3.0 完全体 · 老板/经理经营界面 & 多帽兼任控制中心 & 30 秒建队向导
 * 前端铁律（强尼·银手签字版）：
 * - 悬浮球底栏零新增，全部老板功能按视觉层级收纳在现有 6 格终端与弹窗中；
 * - 财务首屏只展示「现金流温度计 + 三档投资滑块 + 赞助对赌 + 休赛日场外钩子」；
 * - 所有高戏剧谈判（赞助、挖人、雇解主帅、越权钦点、公关危机、酒局私生活）均配「💬 发酒馆正文演绎」入口！
 */

import { ROLES, ROLE_CN } from '../engine/match_rules.js';
import {
  PLAYABLE_REGIONS,
  FACILITY_TIERS,
  ACADEMY_TIERS,
  ARENA_TIERS,
  CUSTOM_CLUB_CRESTS,
  previewSeasonCashflow,
  getAvailableCoachesForHire,
  isUserStartingPlayer,
  resolveMatchDayControlMode,
  isKeyMatchForOwner,
  getConcurrentHatLimits,
  getClubRosterMissingRoles,
  getClubInvestmentCostPreview,
  getAcademyScoutQuota,
} from '../engine/owner_engine.js';
import { MAJOR_REGIONS, formatNationalityMeta, getClubImportRuleStatus } from '../engine/era_sandbox.js';
import { renderPersonAvatarHtml } from '../engine/avatar_resolver.js';

function renderNatPill(nat, clubRegion = null) {
  const m = formatNationalityMeta(nat || 'CN', clubRegion);
  return `<span class="em-v3-pill ${m.isImport ? 'warn' : ''}" style="font-size:10px;padding:1px 5px;" title="${esc(m.label)}${m.isImport ? '（占用外援名额）' : '（本赛区本土名额）'}">${esc(m.flag)}${esc(m.short)}${m.isImport ? '·外援' : ''}</span>`;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 0. 首发阵容空缺警告横幅（自建俱乐部默认空阵，引导老板亲自去自由市场/别队挖人/青训凑齐 5 人！）
 */
export function renderIncompleteRosterBanner(app) {
  const world = app.eraWorld;
  if (!world?.meta?.userClubTag) return '';
  const missing = getClubRosterMissingRoles(world, world.meta.userClubTag);
  const imp = getClubImportRuleStatus(world, world.meta.userClubTag);
  const blocks = [];

  if (!imp.ok) {
    blocks.push(`
      <div class="em-v3-card" style="margin-bottom:10px;border-color:#ef4444;background:rgba(127,29,29,0.26);">
        <div class="em-v3-card-hdr">
          <strong style="color:#fca5a5;">🚨 外援名额超限（当前首发 ${imp.count}/${imp.maxAllowed} 名外援）</strong>
          <span class="em-v3-pill danger">禁止开赛</span>
        </div>
        <div style="font-size:11.5px;color:#fecaca;line-height:1.55;margin-bottom:8px;">
          ${esc(imp.message)}
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          ${imp.imports.map((x) => `
            <button class="em-btn em-btn-red" style="font-size:10.5px;padding:4px 8px;" data-act="club-demote-starter" data-lane="${esc(x.lane)}">
              🪑 下放 [${ROLE_CN[x.lane] || x.lane}] ${esc(x.ign)} (${esc(x.nationality)})
            </button>
          `).join('')}
        </div>
      </div>
    `);
  }

  if (missing.length) {
    const filledCount = 5 - missing.length;
    const isBossOrGm = Boolean(world.ownerState && (world.meta.mode === 'owner' || world.meta.mode === 'gm' || world.meta.activeHats?.owner || world.meta.activeHats?.gm));
    blocks.push(`
      <div class="em-v3-card" style="margin-bottom:10px;border-color:#f59e0b;background:rgba(120,53,15,0.22);">
        <div class="em-v3-card-hdr">
          <strong style="color:#fde68a;">⚠️ 首发阵容尚未凑齐（当前 ${filledCount}/5 人）</strong>
          <span class="em-v3-pill warn">缺 ${missing.length} 位首发</span>
        </div>
        <div style="font-size:11.5px;color:#fef3c7;line-height:1.55;margin-bottom:8px;">
          空缺位置：<strong>${missing.map((r) => esc(ROLE_CN[r] || r)).join('、')}</strong>。<br/>
          <span class="em-v3-muted">${isBossOrGm ? '自建俱乐部不会强塞随机路人！你可以亲自去自由市场签约、侦察别队买断挖墙脚、或在「战队」页提拔二队青训（注意赛区外援名额上限）；凑齐 5 人即可开赛！' : '请从替补席提拔合规球员补齐首发 5 人后再开赛！'}</span>
        </div>
        ${isBossOrGm ? `
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          <button class="em-btn em-btn-gold" style="flex:1;font-size:11px;padding:5px 7px;font-weight:800;" data-act="owner-go-free-market">🏪 去自由市场签人</button>
          <button class="em-btn em-btn-blue" style="flex:1;font-size:11px;padding:5px 7px;font-weight:800;" data-act="owner-go-standings">🏆 侦察别队挖墙脚</button>
          <button class="em-btn" style="width:100%;font-size:11px;padding:5px 7px;margin-top:2px;" data-act="owner-emergency-fill-roster">⚡ 一键签便宜本土自由人应急凑齐 5 人</button>
        </div>` : ''}
      </div>
    `);
  }
  return blocks.join('');
}

/**
 * 1. 多帽兼任实时切换卡（适用于 教练兼任选手 / 老板兼任主教练 / 老板兼任选手）
 */
export function renderMultiHatPanel(app, perms) {
  const world = app.eraWorld;
  if (!world?.meta) return '';
  const mode = world.meta.mode || 'player';
  if (mode === 'player' && !perms.isBossOrGm && !perms.hasCoachHat) return '';

  const hats = perms.activeHats || {};
  const isStarter = isUserStartingPlayer(world);
  const ctrlMode = resolveMatchDayControlMode(world);
  const ctrlLabel = ctrlMode === 'player_micro'
    ? '🎮 当前比赛日模式：亲自登台手操（12 波微操）'
    : ctrlMode === 'coach_watch'
      ? '📋 当前比赛日模式：主教练上台 BP + 台下零微操观战'
      : '👑 当前比赛日模式：VIP 包厢观战（专职主帅自动执教 · 普通场可快进）';

  const limits = getConcurrentHatLimits(world);
  const userP = world.players?.[world.meta.userPlayerKey || '__user_player__'];
  const lockedRole = userP?.role || app.ctx?.role || 'MID';
  const lockedOvr = userP?.ovr || Math.min(limits.maxPlayerOvr, app.ctx?.playerEvalOvr || limits.defaultPlayerOvr);
  const lockedIgn = userP?.id || world.meta.userName || '主角';

  return `
    <div class="em-v3-card" style="margin-bottom:10px;border-color:rgba(56,189,248,0.35);">
      <div class="em-v3-card-hdr">
        <strong>🎭 多身份自选兼任（Role Hats）</strong>
        <span class="em-v3-pill blue">${ctrlMode === 'player_micro' ? '亲自上场' : ctrlMode === 'coach_watch' ? '主帅执教' : 'VIP 包厢'}</span>
      </div>
      <div class="em-v3-muted" style="font-size:11.5px;margin-bottom:5px;">${esc(ctrlLabel)}</div>
      <div class="em-v3-muted" style="font-size:11px;margin-bottom:8px;color:${limits.isExPro ? '#ffd875' : '#fbbf24'};">${esc(limits.tip)}</div>

      ${
        perms.isBossOrGm
          ? `<div class="em-v3-hat-row">
               <div style="flex:1;">
                 <strong style="font-size:12.5px;">📋 兼任主教练</strong>
                 <div class="em-v3-muted" style="font-size:11px;">开启后解锁 BP / 战术板 / 局间休息室并省下主教练年薪；关闭则交由专职主帅自动执教</div>
               </div>
               <button class="em-btn ${hats.coach ? 'em-btn-gold' : ''}" data-act="owner-toggle-hat" data-hat="coach" data-val="${hats.coach ? '0' : '1'}">
                 ${hats.coach ? '✅ 已兼任（点此卸任）' : '＋ 开启兼任'}
               </button>
             </div>`
          : ''
      }

      <div class="em-v3-hat-row" style="margin-top:6px;">
        <div style="flex:1;">
          <strong style="font-size:12.5px;">🎮 兼任注册职业选手（上场救火）</strong>
          <div class="em-v3-muted" style="font-size:11px;">教练/老板也可像 xPeke、Reginald 或名宿救火一样注册进名单；<strong>仅排入首发 5 人时进入局内手操，坐台下切回观战</strong>！</div>
        </div>
        <button class="em-btn ${hats.player ? 'em-btn-gold' : ''}" data-act="owner-toggle-hat" data-hat="player" data-val="${hats.player ? '0' : '1'}">
          ${hats.player ? '✅ 已注册（点此退队）' : '＋ 注册上场'}
        </button>
      </div>

      ${
        hats.player
          ? `<div class="em-v3-subbox" style="margin-top:8px;">
               <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
                 <span class="em-v3-pill ${isStarter ? 'good' : 'gold'}">${isStarter ? '⚔️ 当前为首发 5 人（进场亲自操作）' : '🪑 当前在替补席（台下观战）'}</span>
                 <span class="em-v3-pill blue" title="兼任位置与评分由开局设定与实战成长决定，局内不可手动篡改">ID：${esc(lockedIgn)} · ${ROLE_CN[lockedRole] || lockedRole} · OVR ${lockedOvr}</span>
               </div>
               <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                 <button class="em-btn em-btn-blue" style="flex:1;padding:5px 9px;font-size:11.5px;font-weight:800;" data-act="owner-update-concurrent-player" data-starter="${isStarter ? '0' : '1'}">
                   ${isStarter ? '🪑 退回替补（切回台下观战）' : '⚔️ 把自己排入首发（亲自打下场！）'}
                 </button>
                 <button class="em-btn" style="padding:5px 9px;font-size:11.5px;" data-act="owner-send-hat-story" data-hat="player">💬 发正文官宣上场</button>
               </div>
             </div>`
          : ''
      }
    </div>
  `;
}

/**
 * 2. 老板/经理个人主页核心经营区（现金流温度计 + 三档投资 + 公关危机 + 赞助对赌 + VIP包厢赛程 + 休赛日场外钩子）
 */
export function renderOwnerDashboardCards(app, perms) {
  const world = app.eraWorld;
  const os = world?.ownerState;
  if (!world || !os || !perms.isBossOrGm) return '';

  const cf = previewSeasonCashflow(world);
  if (!cf) return '';
  const eco = cf.eco;
  const club = world.clubs?.[world.meta.userClubTag];
  const nextMatch = world.schedule?.find((m) => !m.played && m.isUserMatch) || null;
  const nextIsKey = nextMatch ? isKeyMatchForOwner(world, nextMatch) : false;
  const ctrlMode = resolveMatchDayControlMode(world);
  const capPct = eco.capEnabled && eco.salaryCap > 0
    ? Math.min(140, Math.round((cf.payroll.capHitPayroll / eco.salaryCap) * 100))
    : 0;

  const crisisHtml = (os.activeCrises || []).length
    ? `<div class="em-v3-card" style="border-color:#ef4444;background:rgba(127,29,29,0.22);margin-bottom:10px;">
         <div class="em-v3-card-hdr">
           <strong style="color:#fca5a5;">🚨 突发公关危机（${os.activeCrises.length}）</strong>
           <span class="em-v3-pill warn">舆情 ${os.fanApproval}/100</span>
         </div>
         ${os.activeCrises.map((cr) => `
           <div class="em-v3-subbox" style="margin-bottom:6px;border-color:rgba(248,113,113,0.4);">
             <div style="font-weight:800;color:#fecaca;font-size:12.5px;">${esc(cr.title)}</div>
             <div class="em-v3-muted" style="font-size:11.5px;margin:4px 0 7px;">${esc(cr.desc)}</div>
             <div style="display:flex;gap:5px;flex-wrap:wrap;">
               <button class="em-btn em-btn-gold" style="font-size:11px;padding:4px 8px;" data-act="owner-crisis-resolve" data-id="${esc(cr.id)}" data-how="story">💬 发酒馆正文化解</button>
               <button class="em-btn em-btn-blue" style="font-size:11px;padding:4px 8px;" data-act="owner-crisis-resolve" data-id="${esc(cr.id)}" data-how="suppress">💸 花 ${cr.suppressCost}万撤热搜</button>
               <button class="em-btn" style="font-size:11px;padding:4px 8px;" data-act="owner-crisis-resolve" data-id="${esc(cr.id)}" data-how="apologize">📝 官博道歉（省钱掉口碑）</button>
             </div>
           </div>
         `).join('')}
       </div>`
    : '';

  const vipMatchBar = nextMatch
    ? ctrlMode === 'vip_box'
      ? `<div class="em-v3-card" style="margin-bottom:10px;border-color:rgba(250,204,21,0.4);">
           <div class="em-v3-card-hdr">
             <strong>👑 VIP 包厢赛程指挥</strong>
             <span class="em-v3-pill ${nextIsKey ? 'gold' : 'blue'}">${nextIsKey ? '🔥 关键战（建议进正文）' : '普通弱队场（可快进）'}</span>
           </div>
           <div style="font-size:12px;color:#e2e8f0;margin-bottom:8px;">
             下战：<strong>${esc(nextMatch.blueTag)} vs ${esc(nextMatch.redTag)}</strong>（${esc(nextMatch.dateStr)} · ${esc(nextMatch.roundName)}）<br/>
             <span class="em-v3-muted">由在任主帅 <strong>${esc(os.hiredCoach?.name || club?.coachName || '主教练')}</strong>（信任度 ${os.hiredCoach?.trust ?? 75}/100）全自动 BP 与执教</span>
           </div>
           <div style="display:flex;gap:6px;flex-wrap:wrap;">
             <button class="em-btn em-btn-gold" style="flex:1;padding:7px;" data-act="era-open-next-match">🏟️ 进 VIP 包厢观战本场</button>
             ${
               !nextIsKey
                 ? `<button class="em-btn em-btn-blue" style="flex:1;padding:7px;" data-act="owner-skip-ordinary">⏩ 快进普通场出周报</button>`
                 : `<button class="em-btn em-btn-locked" style="flex:1;padding:7px;" disabled title="揭幕战/强强对话/连败危机/季后赛建议亲临包厢并同步酒馆剧情">🔒 关键战不可跳过</button>`
             }
           </div>
         </div>`
      : ctrlMode === 'player_micro'
        ? `<div class="em-v3-card" style="margin-bottom:10px;border-color:rgba(56,189,248,0.45);">
             <div class="em-v3-card-hdr">
               <strong>⚔️ 老板亲自首发 · 比赛日指挥</strong>
               <span class="em-v3-pill good">首发手操模式</span>
             </div>
             <div style="font-size:12px;color:#e2e8f0;margin-bottom:8px;">
               下战：<strong>${esc(nextMatch.blueTag)} vs ${esc(nextMatch.redTag)}</strong>（${esc(nextMatch.dateStr)} · ${esc(nextMatch.roundName)} · ${esc(nextMatch.bo)}）<br/>
               <span class="em-v3-muted">在任主帅：<strong>${esc(os.coachMode === 'concurrent' ? `${world.meta.userName}（兼任）` : (os.hiredCoach?.name || club?.coachName || '主教练'))}</strong>｜你已排入首发，下场将亲自登台手操！</span>
             </div>
             <div style="display:flex;gap:6px;flex-wrap:wrap;">
               <button class="em-btn em-btn-gold" style="flex:1;padding:7px;font-weight:900;" data-act="open-match-wide">⚔️ 亲自登台打本场（${esc(nextMatch.blueTag)} vs ${esc(nextMatch.redTag)}）</button>
               <button class="em-btn" style="padding:7px 10px;" data-act="owner-update-concurrent-player" data-starter="0">🪑 退回替补</button>
             </div>
           </div>`
        : ''
    : '';

  const investPreview = getClubInvestmentCostPreview(world);
  const personalWealth = Number(world.userCareer?.personalWealth) || 0;
  const lockedBrandCount = Object.keys(world.leagueSponsorBindings || {}).length;
  const tierBadge = (t) => t === 'S'
    ? `<span class="em-v3-pill gold">S级巨头</span>`
    : t === 'A'
      ? `<span class="em-v3-pill blue">A级一线</span>`
      : `<span class="em-v3-pill">B级品牌</span>`;

  return `
    ${renderIncompleteRosterBanner(app)}
    ${crisisHtml}
    ${vipMatchBar}

    <div class="em-v3-card" style="margin-bottom:10px;border-color:var(--em-theme-primary);">
      <div class="em-v3-card-hdr">
        <strong>💰 现金流温度计 · ${esc(eco.eraName)}</strong>
        <span class="em-v3-pill ${cf.healthStatus === 'healthy' ? 'good' : cf.healthStatus === 'warning' ? 'warn' : 'bad'}">
          ${cf.healthStatus === 'healthy' ? '资金充裕' : cf.healthStatus === 'warning' ? `⚠️ 约撑 ${cf.runwaySeasons} 季` : '🚨 现金流告急'}
        </span>
      </div>

      <div class="em-v3-mini-stats" style="margin-bottom:8px;">
        <div title="俱乐部对公账户资金，专门用于选手薪资、转会买断、基建运维与公关支出"><span class="em-v3-muted">俱乐部公账</span><strong style="color:${cf.cash < 0 ? '#f87171' : '#ffd875'};">${cf.cash} 万</strong></div>
        <div title="老板个人私产余额，可随时免息注资进俱乐部公账（不稀释股权），俱乐部盈利时也可分红提现"><span class="em-v3-muted">老板私账</span><strong style="color:#6ee7b7;">${personalWealth} 万</strong></div>
        <div><span class="em-v3-muted">本季预计净盈亏</span><strong style="color:${cf.netCashflow >= 0 ? '#34d399' : '#fca5a5'};">${cf.netCashflow >= 0 ? '+' : ''}${cf.netCashflow} 万</strong></div>
        <div><span class="em-v3-muted">持股 / 粉丝舆情</span><strong>${os.equityPct}% · <span style="color:${os.fanApproval < 45 ? '#fca5a5' : '#7ce6ff'};">${os.fanApproval}</span></strong></div>
      </div>

      <div class="em-v3-finance-split">
        <div class="em-v3-fin-col">
          <div style="font-size:11px;color:#6ee7b7;font-weight:800;margin-bottom:4px;">📈 预计五大收入 (${cf.income.total}万)</div>
          <div>品牌赞助：<strong>+${cf.income.sponsors}万</strong></div>
          <div>版权/主场门票：<strong>+${cf.income.mediaAndArena}万</strong></div>
          <div>预计赛事奖金：<strong>+${cf.income.estPrize}万</strong></div>
          <div>转会卖人回血：<strong>+${cf.income.transfers}万</strong></div>
        </div>
        <div class="em-v3-fin-col">
          <div style="font-size:11px;color:#fca5a5;font-weight:800;margin-bottom:4px;">📉 预计五大支出 (${cf.expense.total}万)</div>
          <div>选手+主帅+二队薪资：<strong>-${cf.expense.payroll}万</strong></div>
          <div>基地与主场运维：<strong>-${cf.expense.facilityOps}万</strong></div>
          <div>青训球探投入：<strong>-${cf.expense.academyOps}万</strong></div>
          <div>贷息与奢侈税：<strong>-${cf.expense.loanAndTax}万</strong></div>
          <div>公关与罚款：<strong>-${cf.expense.prAndFines}万</strong></div>
        </div>
      </div>

      ${
        eco.capEnabled
          ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);">
               <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:4px;">
                 <span>⚖️ 联盟工资帽占用：<strong>${cf.payroll.capHitPayroll} / ${eco.salaryCap} 万</strong></span>
                 <span style="color:${cf.payroll.overCap > 0 ? '#f87171' : '#6ee7b7'};">${cf.payroll.overCap > 0 ? `超帽 ${cf.payroll.overCap}万（罚税 ${cf.payroll.luxuryTax}万）` : '未超帽 · 安全'}</span>
               </div>
               <div class="em-v3-bar-track"><div class="em-v3-bar-fill" style="width:${Math.min(100, capPct)}%;background:${cf.payroll.overCap > 0 ? '#ef4444' : '#38bdf8'};"></div></div>
               ${cf.payroll.veteranSavings > 0 ? `<div class="em-v3-muted" style="font-size:10.5px;margin-top:3px;">🏅 队魂/自家青训功勋减免条款已为你节省 <strong>${cf.payroll.veteranSavings} 万</strong> 工资帽空间！</div>` : ''}
             </div>`
          : `<div class="em-v3-muted" style="font-size:11px;margin-top:6px;">🌐 当前时代（${esc(world.meta.currentSeason)}）无硬工资帽限制，可自由砸钱组银河战舰（只受现金流制约）。</div>`
      }

      ${
        os.identityType === 'owner'
          ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;">
               <button class="em-btn em-btn-blue" style="font-size:11px;padding:5px;" data-act="owner-inject-cash" title="从老板私账免息打钱进俱乐部公账，绝不稀释股权">💸 私账免息注资</button>
               <button class="em-btn" style="font-size:11px;padding:5px;" data-act="owner-withdraw-dividend" title="俱乐部账面充裕时提取股东分红到老板私账">💰 股东分红提现</button>
               <button class="em-btn" style="font-size:11px;padding:5px;" data-act="owner-bridge-loan">🏦 应急过桥贷（年息18%）</button>
               <button class="em-btn" style="font-size:11px;padding:5px;" data-act="owner-equity-raise">🤝 出让15%股权融资</button>
             </div>`
          : ''
      }
    </div>

    <div class="em-v3-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr"><strong>🏗️ 俱乐部三档基建投资</strong><span class="em-v3-muted">标明支出 · 点选同步正文</span></div>
      <div class="em-v3-invest-group">
        <div class="em-v3-invest-label">🏠 基地档次（影响选手心态与恢复）</div>
        <div class="em-v3-seg-row">
          ${investPreview.facility.map((t) => `
            <button class="em-btn em-v3-invest-btn ${t.isCurrent ? 'em-btn-gold' : ''}" data-act="owner-set-invest" data-kind="facility" data-tier="${t.id}" title="${esc(t.desc)}">
              <span class="em-v3-invest-title">${esc(t.shortLabel)}</span>
              <span class="em-v3-invest-cost">${t.isCurrent ? `运维 ${t.seasonalUpkeep}万/季` : `${t.upfrontCost > 0 ? `首付-${t.upfrontCost}万 · ` : ''}运维 ${t.seasonalUpkeep}万`}</span>
            </button>
          `).join('')}
        </div>
      </div>
      <div class="em-v3-invest-group" style="margin-top:8px;">
        <div class="em-v3-invest-label">🌱 青训球探投入（决定能否提前锁 S 级历史新秀）</div>
        <div class="em-v3-seg-row">
          ${investPreview.academy.map((t) => `
            <button class="em-btn em-v3-invest-btn ${t.isCurrent ? 'em-btn-gold' : ''}" data-act="owner-set-invest" data-kind="academy" data-tier="${t.id}" title="${esc(t.desc)}">
              <span class="em-v3-invest-title">${esc(t.shortLabel)}</span>
              <span class="em-v3-invest-cost">${t.isCurrent ? `运维 ${t.seasonalUpkeep}万/季` : `${t.upfrontCost > 0 ? `投入-${t.upfrontCost}万 · ` : ''}${t.seasonalUpkeep}万/季`}</span>
            </button>
          `).join('')}
        </div>
      </div>
      <div class="em-v3-invest-group" style="margin-top:8px;">
        <div class="em-v3-invest-label">🏟️ 独立主场运营（高流量印钞 / 垫底亏租金）</div>
        <div class="em-v3-seg-row">
          ${investPreview.arena.map((t) => `
            <button class="em-btn em-v3-invest-btn ${t.isCurrent ? 'em-btn-gold' : ''}" data-act="owner-set-invest" data-kind="arena" data-tier="${t.id}" title="${esc(t.desc)}">
              <span class="em-v3-invest-title">${esc(t.shortLabel)}</span>
              <span class="em-v3-invest-cost">${t.isCurrent ? `运维 ${t.seasonalUpkeep}万/季` : `${t.upfrontCost > 0 ? `建馆-${t.upfrontCost}万 · ` : ''}${t.seasonalUpkeep}万/季`}</span>
            </button>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="em-v3-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr">
        <strong>🤝 真实品牌商业赞助（已签 ${(os.sponsors || []).length}/3）</strong>
        <span class="em-v3-muted">可签 1–3 年长约</span>
      </div>
      <div class="em-v3-muted" style="font-size:10.5px;margin-bottom:7px;">
        🔒 当季已有 <strong>${lockedBrandCount}</strong> 家真实品牌与其他俱乐部处于独家/在签合约中（已自动屏蔽防冲突），每年休赛期随机刷新空闲金主！
      </div>
      ${
        (os.sponsors || []).length
          ? `<div style="margin-bottom:9px;">
               <div style="font-size:11.5px;font-weight:800;color:#6ee7b7;margin-bottom:5px;">📜 生效中的品牌赞助合约</div>
               ${os.sponsors.map((sp) => {
                 const totalY = Number(sp.totalYears || sp.seasons || 1);
                 const leftY = Number(sp.yearsLeft ?? totalY);
                 return `
                 <div class="em-v3-sponsor-contract">
                   <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;flex-wrap:wrap;">
                     <div>${tierBadge(sp.tier)} <strong style="color:#fff5dc;font-size:12px;">${esc(sp.brand)}</strong> <span class="em-v3-muted" style="font-size:10.5px;">${esc(sp.category || '')}</span></div>
                     <span class="em-v3-pill good">余 ${leftY}/${totalY} 年${sp.signedAtYear ? ` (${sp.signedAtYear}–${sp.endYear || sp.signedAtYear})` : ''}</span>
                   </div>
                   <div class="em-v3-muted" style="font-size:11px;margin-top:4px;line-height:1.5;">
                     年保底 <strong style="color:#ffd875;">${sp.baseFee}万/年</strong>${sp.upfrontPaid ? `（本季已预付 ${sp.upfrontPaid}万）` : '（本季末结算全额）'}｜对赌：${esc(sp.targetDesc)}（+${sp.bonusFee}万 / -${sp.penaltyFee}万）
                   </div>
                 </div>`;
               }).join('')}
             </div>`
          : ''
      }
      ${
        (os.sponsorOffers || []).length
          ? (os.sponsorOffers || []).map((o) => `
              <div class="em-v3-subbox" style="margin-bottom:6px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;flex-wrap:wrap;">
                  <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                    ${tierBadge(o.tier)}
                    <strong style="font-size:12.5px;color:#fff5dc;">${esc(o.brand)}</strong>
                    <span class="em-v3-muted" style="font-size:10.5px;">${esc(o.category || '')}</span>
                  </div>
                  <span class="em-v3-pill gold">${o.baseFee}万/年</span>
                </div>
                <div class="em-v3-muted" style="font-size:11px;margin:4px 0 6px;">
                  对赌：达成「${esc(o.targetDesc)}」奖 +${o.bonusFee}万，未达扣 -${o.penaltyFee}万
                </div>
                <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
                  <select id="em-sp-years-${esc(o.id)}" style="padding:3px 6px;font-size:10.5px;border-radius:5px;background:#071122;color:#ffd875;border:1px solid rgba(250,204,21,0.4);">
                    <option value="1">签 1 年</option>
                    <option value="2">签 2 年 (+4%/年)</option>
                    <option value="3">签 3 年 (+8%/年)</option>
                  </select>
                  <button class="em-btn em-btn-blue" style="font-size:10.5px;padding:3px 7px;" data-act="owner-sponsor-story" data-id="${esc(o.id)}">💬 酒桌谈判</button>
                  <button class="em-btn em-btn-gold" style="font-size:10.5px;padding:3px 7px;" data-act="owner-sponsor-sign" data-id="${esc(o.id)}" data-bonus="0">✍️ 签约</button>
                  <button class="em-btn" style="font-size:10.5px;padding:3px 7px;" data-act="owner-sponsor-sign" data-id="${esc(o.id)}" data-bonus="0.15" title="正文里把金主谈爽了？按 +15% 溢价落锤签约！">🔥 谈成+15%</button>
                </div>
              </div>
            `).join('')
          : `<div class="em-v3-muted" style="font-size:11.5px;">本赛季空闲品牌邀约已处理完毕，下赛季休赛期将随机刷新全新品牌方！</div>`
      }
    </div>

    <div class="em-v3-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr"><strong>🥂 休赛日场外大戏 & 私生活快捷钩子</strong><span class="em-v3-muted">随时留日演剧情</span></div>
      <div class="em-v3-muted" style="font-size:11px;margin-bottom:7px;">没比赛的日子也能随时触发商战酒局、VIP 包厢私聊或基地探班（自动衔接私生活/NTL与性转设定）！</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button class="em-btn" style="flex:1;font-size:11px;padding:5px;" data-act="owner-offday-hook" data-scene="高端商务酒局与金主/敌队老板微醺试探">🍷 商务酒局</button>
        <button class="em-btn" style="flex:1;font-size:11px;padding:5px;" data-act="owner-offday-hook" data-scene="VIP 私人包厢招待女主持/嘉宾私下独处">🥂 VIP 招待</button>
        <button class="em-btn" style="flex:1;font-size:11px;padding:5px;" data-act="owner-offday-hook" data-scene="深夜巡视基地与选手/主教练单独谈心">🏢 基地巡视</button>
      </div>
    </div>
  `;
}

/**
 * 3. 战队页内嵌老板专属分区（在任主帅雇解 + VIP 越权钦点首发 + 轻量 5 人二队/青训球探营）
 */
export function renderOwnerClubExtras(app, perms) {
  const world = app.eraWorld;
  const os = world?.ownerState;
  if (!world || !os || !perms.isBossOrGm) return '';

  const club = world.clubs?.[world.meta.userClubTag];
  const hc = os.hiredCoach;
  const benchList = (club?.bench || []).map((k) => world.players?.[k]).filter(Boolean);

  return `
    <div class="em-v3-card" style="margin-bottom:10px;border-color:rgba(250,204,21,0.35);">
      <div class="em-v3-card-hdr">
        <strong>👔 教练组人事大权 & VIP 越权干预</strong>
        <span class="em-v3-pill ${os.coachMode === 'concurrent' ? 'gold' : 'blue'}">${os.coachMode === 'concurrent' ? '你亲自兼任主帅' : '专职主帅执教中'}</span>
      </div>
      ${
        os.coachMode === 'concurrent'
          ? `<div class="em-v3-muted" style="font-size:12px;margin-bottom:8px;">当前由你亲自兼任主教练（省去主帅年薪，可亲自上台 BP 与排战术板）。如果想解放双手去 VIP 包厢，随时可从 115 位真实名帅市场重金聘帅！</div>
             <button class="em-btn em-btn-gold" style="width:100%;" data-act="owner-open-coach-market">📋 浏览 115 位真实名帅市场并聘请主教练</button>`
          : `<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
               ${renderPersonAvatarHtml({ name: hc?.name || '主教练', avatarIndex: app.avatarIndex, size: 42, accentColor: '#ffd875' })}
               <div style="flex:1;min-width:0;">
                 <div style="font-weight:900;font-size:14px;color:#fff5dc;">${esc(hc?.name || '在任主教练')} <span class="em-v3-pill gold">年薪 ${hc?.salary ?? 150}万</span></div>
                 <div class="em-v3-muted" style="font-size:11px;margin-top:2px;">
                   BP ${hc?.attributes?.draft ?? 76} · 运营 ${hc?.attributes?.macro ?? 76} · 应变 ${hc?.attributes?.adapt ?? 75} · 更衣室 ${hc?.attributes?.morale ?? 75}｜信任度 <strong style="color:${(hc?.trust ?? 75) < 50 ? '#fca5a5' : '#6ee7b7'};">${hc?.trust ?? 75}/100</strong>
                 </div>
               </div>
             </div>
             <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
               <button class="em-btn em-btn-gold" style="flex:1;font-size:11.5px;" data-act="owner-open-coach-market">📋 换帅 / 浏览名帅市场</button>
               <button class="em-btn em-btn-red" style="flex:1;font-size:11.5px;" data-act="owner-fire-coach" data-takeover="0">🔥 当场解雇主教练</button>
               <button class="em-btn" style="flex:1;font-size:11.5px;" data-act="owner-fire-coach" data-takeover="1">⚡ 炒帅并亲自兼任</button>
             </div>
             ${
               benchList.length
                 ? `<div class="em-v3-subbox">
                      <div style="font-size:11.5px;font-weight:800;color:#ffd875;margin-bottom:5px;">👑 老板特权：赛前强行钦点替补首发（会扣主教练信任度并触发正文更衣室冲突）</div>
                      <div style="display:flex;gap:5px;flex-wrap:wrap;">
                        ${benchList.map((bp) => `
                          <button class="em-btn" style="font-size:11px;padding:3px 8px;" data-act="owner-force-starter" data-key="${esc(bp.key)}">
                            👑 钦点 [${ROLE_CN[bp.role] || bp.role}] ${esc(bp.id || bp.ign)} (${bp.ovr}) 首发
                          </button>
                        `).join('')}
                      </div>
                    </div>`
                 : ''
             }`
      }
    </div>

    <div class="em-v3-card" style="margin-bottom:10px;">
      ${(() => {
        const quota = getAcademyScoutQuota(world);
        const selRole = app.academyScoutRole || 'TOP';
        const rivalLocked = Object.keys(world.leagueAcademyBindings || {}).length;
        return `
          <div class="em-v3-card-hdr">
            <strong>🌱 轻量二队 / 青训营（${(os.academyRoster || []).length}/5）</strong>
            <span class="em-v3-pill ${quota.remaining > 0 ? 'blue' : 'warn'}">试训剩 ${quota.remaining}/${quota.max} 次${quota.isFirstSeason ? ' · 首季5次' : ''}</span>
          </div>
          <div class="em-v3-muted" style="font-size:11px;margin-bottom:7px;line-height:1.5;">
            先选定需要补强的位置，每次球探试训派出 <strong>3 名该位置无主候选人</strong>（已自动屏蔽别队青训/二队签约选手${rivalLocked ? ` ${rivalLocked} 人` : ''}，且绝不重复刷出已签或已试训人员）。
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:8px;">
            <select id="em-academy-scout-role" style="padding:4px 7px;font-size:11px;border-radius:6px;background:#071122;color:#ffd875;border:1px solid rgba(250,204,21,0.4);">
              ${ROLES.map((r) => `<option value="${r}" ${selRole === r ? 'selected' : ''}>🎯 试训 ${ROLE_CN[r]}（3人）</option>`).join('')}
              <option value="ANY" ${selRole === 'ANY' ? 'selected' : ''}>🌐 随机全位置（3人）</option>
            </select>
            <button class="em-btn ${quota.remaining > 0 ? 'em-btn-blue' : 'em-btn-locked'}" style="flex:1;font-size:11px;padding:5px 8px;font-weight:800;" data-act="owner-scout-academy" ${quota.remaining > 0 ? '' : 'disabled'}>
              ${quota.remaining > 0 ? `🔍 球探试训 3 人（费 ${quota.trialCost}万 · 剩${quota.remaining}次）` : '🔒 本季试训次数已用完（下季刷新）'}
            </button>
          </div>
        `;
      })()}

      ${
        (os.academyRoster || []).length
          ? `<div style="display:flex;flex-direction:column;gap:6px;margin-bottom:8px;">
               ${os.academyRoster.map((ap) => `
                 <div class="em-v3-subbox" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                   <span class="em-v3-role-tag">${ROLE_CN[ap.role] || ap.role}</span>
                   <div style="flex:1;min-width:110px;">
                     <strong style="font-size:12.5px;">${esc(ap.ign)}</strong> ${renderNatPill(ap.nationality || (club?.region === 'LCK' ? 'KR' : 'CN'), club?.region)}
                     <div class="em-v3-muted" style="font-size:10.5px;margin-top:2px;">${ap.age}岁 · 战力 ${ap.ovr} / 潜力 ${ap.potential} · 年薪 ${ap.salary}万</div>
                   </div>
                   <div style="display:flex;gap:4px;">
                     <button class="em-btn em-btn-gold" style="font-size:10.5px;padding:2px 7px;" data-act="owner-promote-academy" data-id="${esc(ap.id)}">⬆️ 提拔一队</button>
                     <button class="em-btn em-btn-blue" style="font-size:10.5px;padding:2px 7px;" data-act="owner-sell-academy" data-id="${esc(ap.id)}">💰 挂牌出售</button>
                   </div>
                 </div>
               `).join('')}
             </div>`
          : `<div class="em-v3-muted" style="font-size:11.5px;margin-bottom:6px;">当前二队暂无签约青训生。</div>`
      }

      ${
        (os.scoutedProspects || []).length
          ? `<div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:7px;">
               <div style="font-size:11.5px;font-weight:800;color:#7ce6ff;margin-bottom:5px;">📋 本季球探试训推荐名单（${os.scoutedProspects.length}）</div>
               ${os.scoutedProspects.map((sp) => `
                 <div class="em-v3-subbox" style="display:flex;align-items:center;gap:6px;margin-bottom:5px;flex-wrap:wrap;">
                   <span class="em-v3-role-tag">${ROLE_CN[sp.role] || sp.role}</span>
                   <div style="flex:1;min-width:120px;">
                     <strong style="font-size:12.5px;color:${sp.potential >= 90 ? '#ffd875' : '#e2e8f0'};">${esc(sp.ign)}</strong>
                     ${renderNatPill(sp.nationality || (club?.region === 'LCK' ? 'KR' : 'CN'), club?.region)}
                     <span class="em-v3-muted" style="font-size:10.5px;"> · ${sp.age}岁 · 现 ${sp.ovr} / 潜 ${sp.potential}</span>
                     <div class="em-v3-muted" style="font-size:10.5px;">${esc(sp.note)}</div>
                   </div>
                   <button class="em-btn em-btn-gold" style="font-size:10.5px;padding:3px 8px;" data-act="owner-sign-academy" data-id="${esc(sp.id)}">✍️ 签约（${sp.signFee}万）</button>
                 </div>
               `).join('')}
             </div>`
          : ''
      }
    </div>
  `;
}

/**
 * 4. 30 秒自建全新俱乐部向导弹窗（队名/简称/赛区/主场/双配色/8套徽章/买席顶替 vs 扩军 +1）
 */
export function renderCustomClubModal(app) {
  if (!app.showCustomClubModal) return '';
  const world = app.eraWorld;
  const d = app.customClubDraft || {
    name: '星耀电竞俱乐部',
    tag: 'STAR',
    region: world?.meta?.userRegion || 'LPL',
    city: '上海',
    primaryColor: '#f59e0b',
    secondaryColor: '#38bdf8',
    crestId: 'dragon',
    entryMode: 'replace',
    replaceTag: '',
    inheritRoster: false,
    capitalBackground: 'industrial',
    concurrentCoach: false,
    concurrentPlayer: false,
  };
  const regClubs = world
    ? Object.values(world.clubs || {}).filter((c) => c.region === d.region)
    : [];

  return `
    <div class="em-v3-social-popup-backdrop" data-act="owner-close-custom-club">
      <div class="em-v3-club-modal" data-scroll-id="custom-club-modal" onclick="event.stopPropagation()">
        <div class="em-v3-card-hdr" style="margin-bottom:10px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:8px;">
          <strong style="font-size:15px;color:#ffd875;">✨ 30 秒创立全新电竞俱乐部</strong>
          <button class="em-btn em-btn-red" style="padding:3px 10px;" data-act="owner-close-custom-club">✕</button>
        </div>

        <div class="em-v3-form-grid">
          <div class="em-v3-field">
            <label>俱乐部全称</label>
            <input type="text" id="em-cc-name" data-cc-draft="name" value="${esc(d.name)}" placeholder="例如：星耀电竞俱乐部" />
          </div>
          <div class="em-v3-field">
            <label>英文简称（2–4 字母）</label>
            <input type="text" id="em-cc-tag" data-cc-draft="tag" value="${esc(d.tag)}" maxlength="5" placeholder="例如：STAR" />
          </div>
          <div class="em-v3-field">
            <label>入驻赛区（仅开放 LPL / LCK）</label>
            <select id="em-cc-region" data-cc-draft="region">
              ${PLAYABLE_REGIONS.map((r) => `<option value="${r}" ${d.region === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
          </div>
          <div class="em-v3-field">
            <label>主场城市</label>
            <input type="text" id="em-cc-city" data-cc-draft="city" value="${esc(d.city)}" placeholder="例如：上海 / 深圳 / 首尔" />
          </div>
          <div class="em-v3-field">
            <label>主题主色（自动换终端皮肤）</label>
            <input type="color" id="em-cc-primary" data-cc-draft="primaryColor" value="${esc(d.primaryColor)}" style="height:34px;padding:2px;" />
          </div>
          <div class="em-v3-field">
            <label>主题辅色</label>
            <input type="color" id="em-cc-secondary" data-cc-draft="secondaryColor" value="${esc(d.secondaryColor)}" style="height:34px;padding:2px;" />
          </div>
          <div class="em-v3-field">
            <label>专属队徽样式</label>
            <select id="em-cc-crest" data-cc-draft="crestId">
              ${CUSTOM_CLUB_CRESTS.map((c) => `<option value="${c.id}" ${d.crestId === c.id ? 'selected' : ''}>${c.glyph} ${esc(c.label)}</option>`).join('')}
            </select>
          </div>
          <div class="em-v3-field">
            <label>入驻联赛席位方式</label>
            <select id="em-cc-entry" data-cc-draft="entryMode">
              <option value="replace" ${d.entryMode === 'replace' ? 'selected' : ''}>🏢 买断垫底/指定席位顶替（默认 · 赛程最贴近史实）</option>
              <option value="expand" ${d.entryMode === 'expand' ? 'selected' : ''}>✨ 联盟特批扩军 +1 队（保留所有历史老队）</option>
            </select>
          </div>
          ${
            d.entryMode === 'replace' && regClubs.length
              ? `<div class="em-v3-field">
                   <label>收购顶替目标战队</label>
                   <select id="em-cc-replace" data-cc-draft="replaceTag">
                     <option value="">自动收购当前赛区垫底弱队</option>
                     ${regClubs.map((c) => `<option value="${esc(c.tag)}" ${d.replaceTag === c.tag ? 'selected' : ''}>${esc(c.tag)}（${c.wins}-${c.losses}）</option>`).join('')}
                   </select>
                 </div>
                 <div class="em-v3-field">
                   <label>原队选手名单处理</label>
                   <select id="em-cc-inherit" data-cc-draft="inheritRoster">
                     <option value="0" ${!d.inheritRoster ? 'selected' : ''}>推倒重来（从自由市场签新班底）</option>
                     <option value="1" ${d.inheritRoster ? 'selected' : ''}>连同原队大名单一起接手改造</option>
                   </select>
                 </div>`
              : ''
          }
        </div>

        <div style="display:flex;gap:8px;margin-top:12px;">
          <button class="em-btn em-btn-gold" style="flex:1;padding:9px;font-weight:900;" data-act="owner-confirm-custom-club">🚀 正式建队官宣并切换专属皮肤！</button>
        </div>
      </div>
    </div>
  `;
}

/**
 * 5. 120 位真实名帅招聘市场弹窗（真实六维 + 赛区/段位筛选 + 多维度排序 + 先发正文拉扯再落锤！）
 */
export function renderCoachHireModal(app) {
  if (!app.showCoachHireModal || !app.eraWorld) return '';
  const coaches = getAvailableCoachesForHire(app.eraWorld, app.esportsDb);
  const q = String(app.coachMarketQuery || '').trim().toLowerCase();
  const regF = app.coachMarketRegion || 'ALL';
  const tierF = app.coachMarketTier || 'ALL';
  const statusF = app.coachMarketStatus || 'ALL';
  const sortF = app.coachMarketSort || 'avg';

  const filtered = coaches
    .filter((c) => {
      if (q && !`${c.name} ${c.realName} ${c.style || ''} ${c.currentClub || ''}`.toLowerCase().includes(q)) return false;
      if (regF !== 'ALL' && c.region !== regF) return false;
      if (tierF === 'S' && c.avgRating < 85) return false;
      if (tierF === 'A' && (c.avgRating < 78 || c.avgRating >= 85)) return false;
      if (tierF === 'B' && c.avgRating >= 78) return false;
      if (statusF === 'FREE' && c.currentClub) return false;
      if (statusF === 'EMPLOYED' && !c.currentClub) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortF === 'draft') return b.attributes.draft - a.attributes.draft || b.avgRating - a.avgRating;
      if (sortF === 'macro') return b.attributes.macro - a.attributes.macro || b.avgRating - a.avgRating;
      if (sortF === 'morale') return b.attributes.morale - a.attributes.morale || b.avgRating - a.avgRating;
      if (sortF === 'salary') return a.salary - b.salary || b.avgRating - a.avgRating;
      return b.avgRating - a.avgRating || b.attributes.draft - a.attributes.draft;
    });

  const regLabel = (r) => (r === 'LPL' ? '🇨🇳 LPL' : r === 'LCK' ? '🇰🇷 LCK' : '🌍 海外');

  return `
    <div class="em-v3-social-popup-backdrop" data-act="owner-close-coach-market">
      <div class="em-v3-club-modal" data-scroll-id="coach-market-modal" onclick="event.stopPropagation()">
        <div class="em-v3-card-hdr" style="margin-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:8px;flex-wrap:nowrap;">
          <strong style="font-size:14px;color:#ffd875;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">📋 全球名帅招聘市场（${app.eraWorld.meta.currentYear} 防穿越 · ${filtered.length}/${coaches.length} 人）</strong>
          <button class="em-btn em-btn-red" style="padding:3px 10px;flex-shrink:0;" data-act="owner-close-coach-market">✕</button>
        </div>
        <input type="text" id="em-coach-market-search" value="${esc(app.coachMarketQuery || '')}" placeholder="🔍 搜索名帅 ID、姓名、在任战队或执教风格（如 kkOma / Homme / SKT）..." style="width:100%;box-sizing:border-box;margin-bottom:7px;padding:6px 10px;border-radius:6px;background:#071122;color:#f0e6d2;border:1px solid rgba(200,170,110,0.4);font-size:12px;" />

        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:5px;align-items:center;">
          <span class="em-v3-muted" style="font-size:10.5px;">赛区:</span>
          ${[['ALL', '全部'], ['LPL', '🇨🇳 LPL'], ['LCK', '🇰🇷 LCK'], ['OTHER', '🌍 海外']].map(([v, l]) =>
            `<button class="em-btn ${regF === v ? 'em-btn-gold' : ''}" style="padding:2px 7px;font-size:10.5px;" data-act="coach-market-region" data-val="${v}">${l}</button>`
          ).join('')}
          <span class="em-v3-muted" style="font-size:10.5px;margin-left:4px;">档位:</span>
          ${[['ALL', '全部'], ['S', '🏆 85+'], ['A', '⭐ 78-84'], ['B', '💡 <78']].map(([v, l]) =>
            `<button class="em-btn ${tierF === v ? 'em-btn-blue' : ''}" style="padding:2px 6px;font-size:10.5px;" data-act="coach-market-tier" data-val="${v}">${l}</button>`
          ).join('')}
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:5px;align-items:center;">
          <span class="em-v3-muted" style="font-size:10.5px;">状态:</span>
          ${[['ALL', '全部'], ['FREE', '🟢 自由身'], ['EMPLOYED', '💼 在任挖角']].map(([v, l]) =>
            `<button class="em-btn ${statusF === v ? 'em-btn-blue' : ''}" style="padding:2px 7px;font-size:10.5px;" data-act="coach-market-status" data-val="${v}">${l}</button>`
          ).join('')}
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;align-items:center;justify-content:space-between;">
          <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;">
            <span class="em-v3-muted" style="font-size:10.5px;">排序:</span>
            ${[['avg', '综合评分'], ['draft', 'BP 博弈'], ['macro', '战术运营'], ['morale', '更衣室'], ['salary', '年薪最低']].map(([v, l]) =>
              `<button class="em-btn ${sortF === v ? 'em-btn-gold' : ''}" style="padding:2px 7px;font-size:10.5px;" data-act="coach-market-sort" data-val="${v}">${l}</button>`
            ).join('')}
          </div>
          <span class="em-v3-muted" style="font-size:10px;">💡 教练不占外援名额</span>
        </div>

        <div class="em-v3-market-list" data-scroll-id="coach-market-list" style="max-height:52vh;overflow-y:auto;">
          ${filtered.slice(0, 60).map((c) => {
            const natM = formatNationalityMeta(c.nationality || (c.region === 'LCK' ? 'KR' : c.region === 'LPL' ? 'CN' : 'EU'));
            return `
            <div class="em-v3-market-card">
              ${renderPersonAvatarHtml({ name: c.name, aliases: [c.realName], avatarIndex: app.avatarIndex, size: 42, accentColor: c.avgRating >= 85 ? '#ffd875' : '#7ce6ff' })}
              <div style="flex:1;min-width:0;">
                <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
                  <strong style="font-size:13px;color:#fff5dc;">${esc(c.name)}</strong>
                  <span class="em-v3-pill ${c.avgRating >= 85 ? 'gold' : c.avgRating >= 78 ? 'blue' : ''}">综合 ${c.avgRating}</span>
                  <span class="em-v3-pill" title="教练国籍（不占选手外援名额）">${esc(natM.label)}</span>
                  <span class="em-v3-pill">年薪 ${c.salary}万</span>
                  ${
                    c.currentClub
                      ? `<span class="em-v3-pill warn" title="当前执教 ${esc(c.currentClub)}，挖角需付违约金 ${c.buyoutFee || 0} 万">💼 在任:${esc(c.currentClub)} · 挖角+${c.buyoutFee || 0}万</span>`
                      : `<span class="em-v3-pill good">🟢 自由身</span>`
                  }
                </div>
                <div class="em-v3-muted" style="font-size:10.5px;margin-top:2px;">
                  BP <strong style="color:#e2e8f0;">${c.attributes.draft}</strong> · 运营 <strong style="color:#e2e8f0;">${c.attributes.macro}</strong> · 应变 <strong style="color:#e2e8f0;">${c.attributes.adapt}</strong> · 更衣室 <strong style="color:#e2e8f0;">${c.attributes.morale}</strong> · 识才 <strong style="color:#e2e8f0;">${c.attributes.scouting}</strong> · 抗压 <strong style="color:#e2e8f0;">${c.attributes.composure}</strong>
                </div>
                <div class="em-v3-muted" style="font-size:10px;margin-top:2px;color:#93c5fd;">🎯 ${esc(c.style || '均衡执教')}</div>
                <div style="display:flex;gap:5px;margin-top:5px;flex-wrap:wrap;">
                  <button class="em-btn em-btn-blue" style="font-size:10.5px;padding:2px 8px;" data-act="owner-coach-story" data-key="${esc(c.key)}">💬 发正文约见拉扯</button>
                  <button class="em-btn em-btn-gold" style="font-size:10.5px;padding:2px 8px;" data-act="owner-coach-hire" data-key="${esc(c.key)}">${c.currentClub ? `💰 违约挖角(${c.buyoutFee || 0}万)` : '✍️ 正式签约上任'}</button>
                </div>
              </div>
            </div>
          `;
          }).join('') || `<div class="em-v3-empty">当前筛选条件下未找到匹配主教练</div>`}
        </div>
      </div>
    </div>
  `;
}

/**
 * 6. 全模式通用：模拟 1 场 / 一键模拟 X 场快捷操作区（选手 / 教练 / 老板均可用！）
 */
export function renderBatchSimBar(app) {
  const world = app.eraWorld;
  if (!world || world.meta?.splitIndex === 2) return '';
  const clubTag = world.meta.userClubTag;
  const remain = (world.schedule || []).filter((m) => !m.played && (m.isUserMatch || m.blueTag === clubTag || m.redTag === clubTag)).length;
  if (remain <= 0) return '';
  const simCount = Number(app.batchSimCount) || 3;
  const stopKey = app.batchSimStopOnKey !== false;

  return `
    <div class="em-v3-subbox" style="margin-top:8px;border-color:rgba(56,189,248,0.35);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;gap:6px;flex-wrap:wrap;">
        <strong style="font-size:11.5px;color:#7ce6ff;">⚡ 快速跳过普通赛（剩余 ${remain} 场 · 结算收支与成长并弹发正文）</strong>
      </div>
      <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
        <button class="em-btn em-btn-blue" style="padding:4px 9px;font-size:11px;font-weight:800;" data-act="era-sim-matches" data-count="1">⚡ 模拟下 1 场</button>
        <select id="em-batch-sim-count" style="padding:4px 6px;font-size:11px;border-radius:5px;background:#071122;color:#f0e6d2;border:1px solid rgba(148,163,184,0.35);">
          <option value="2" ${simCount === 2 ? 'selected' : ''}>模拟 2 场</option>
          <option value="3" ${simCount === 3 ? 'selected' : ''}>模拟 3 场</option>
          <option value="5" ${simCount === 5 ? 'selected' : ''}>模拟 5 场</option>
          <option value="20" ${simCount >= 20 ? 'selected' : ''}>模拟至赛段末</option>
        </select>
        <button class="em-btn em-btn-gold" style="flex:1;padding:4px 9px;font-size:11px;font-weight:800;" data-act="era-sim-matches-batch">⏩ 一键模拟 X 场</button>
      </div>
      <label style="display:inline-flex;align-items:center;gap:5px;font-size:10.5px;color:#94a3b8;margin-top:5px;cursor:pointer;">
        <input type="checkbox" id="em-batch-sim-stop-key" ${stopKey ? 'checked' : ''} style="width:auto;" /> 批量模拟时遇到关键强强对话 / 公关危机自动暂停
      </label>
    </div>
  `;
}

/**
 * 7. 模拟比赛完成后的结算 & 一键发送给正文 AI 弹窗
 */
export function renderBatchSimResultModal(app) {
  const modal = app.simBatchModal;
  if (!modal || !modal.result) return '';
  const r = modal.result;
  const st = r.settlement || {};
  const matches = r.playedMatches || [];

  return `
    <div class="em-v3-social-popup-backdrop" data-act="batch-sim-close">
      <div class="em-v3-club-modal" data-scroll-id="batch-sim-modal" onclick="event.stopPropagation()">
        <div class="em-v3-card-hdr" style="margin-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:8px;">
          <strong style="font-size:15px;color:#ffd875;">⚡ 阶段模拟结算（共 ${matches.length} 场 · 当前 ${esc(r.clubRecord)} / 第 ${r.rank} 名）</strong>
          <button class="em-btn em-btn-red" style="padding:3px 10px;" data-act="batch-sim-close">✕</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:5px;margin-bottom:10px;">
          ${matches.map((m) => `
            <div class="em-v3-subbox" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;border-left:3px solid ${m.won ? '#34d399' : '#f87171'};">
              <div>
                <strong style="font-size:12.5px;color:${m.won ? '#6ee7b7' : '#fca5a5'};">${m.won ? '✅ 胜' : '❌ 负'} ${esc(r.clubTag)} ${esc(m.scoreText)} ${esc(m.oppTag)}</strong>
                <div class="em-v3-muted" style="font-size:10.5px;">${esc(m.dateStr)} · ${esc(m.roundName)} · MVP：${esc(m.mvpText)}</div>
              </div>
            </div>
          `).join('')}
        </div>

        <div class="em-v3-subbox" style="margin-bottom:10px;border-color:rgba(250,204,21,0.35);">
          <div style="font-size:12px;font-weight:800;color:#ffd875;margin-bottom:5px;">📊 期间收入、成长与盘面结算</div>
          ${
            st.isOwner
              ? `<div style="font-size:11.5px;color:#e2e8f0;line-height:1.6;">
                   💰 期间收入 <strong style="color:#6ee7b7;">+${st.periodIncome} 万</strong> ｜ 薪资与运维支出 <strong style="color:#fca5a5;">-${st.periodExpense} 万</strong> ｜ 净现金流 <strong style="color:${st.netCashDelta >= 0 ? '#6ee7b7' : '#fca5a5'};">${st.netCashDelta >= 0 ? '+' : ''}${st.netCashDelta} 万</strong>（可用现金 <strong>${st.endingCash} 万</strong>）<br/>
                   📣 粉丝舆情变动 <strong>${st.fanDelta >= 0 ? '+' : ''}${st.fanDelta}</strong> ｜ 主教练信任变动 <strong>${st.trustDelta >= 0 ? '+' : ''}${st.trustDelta}</strong>
                 </div>`
              : `<div style="font-size:11.5px;color:#e2e8f0;line-height:1.6;">
                   💰 期间个人薪资与赢球奖金入账 <strong style="color:#6ee7b7;">+${st.personalIncome} 万</strong>（个人总存款 <strong>${st.personalWealth} 万</strong>）
                   ${r.mode === 'coach' ? `<br/>📋 执教声望 <strong>${st.repDelta >= 0 ? '+' : ''}${st.repDelta}</strong> ｜ 管理层信任 <strong>${st.trustDelta >= 0 ? '+' : ''}${st.trustDelta}</strong>` : ''}
                 </div>`
          }
          ${
            (st.growthLogs || []).length
              ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08);font-size:11.5px;color:#7ce6ff;">
                   ${st.growthLogs.map((g) => `<div>${esc(g)}</div>`).join('')}
                 </div>`
              : ''
          }
          ${
            (st.events || []).length
              ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08);font-size:11.5px;color:#ffd875;">
                   ${st.events.map((e) => `<div>${esc(e)}</div>`).join('')}
                 </div>`
              : ''
          }
        </div>

        <div style="font-size:12px;font-weight:800;color:#7ce6ff;margin-bottom:5px;">📖 发送给酒馆正文 AI 的阶段战报指令（可微调）</div>
        <textarea id="em-batch-sim-directive" rows="7" style="width:100%;font-size:11.5px;line-height:1.55;padding:8px;border-radius:6px;background:#071122;color:#e2e8f0;border:1px solid rgba(148,163,184,0.3);margin-bottom:8px;">${esc(modal.directive || '')}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="em-btn em-btn-gold" style="flex:2;padding:9px;font-weight:900;" data-act="batch-sim-send">📤 发送给酒馆正文 AI 演绎</button>
          <button class="em-btn em-btn-blue" style="flex:1;padding:9px;" data-act="batch-sim-copy">📋 复制战报</button>
          <button class="em-btn" style="padding:9px;" data-act="batch-sim-close">关闭</button>
        </div>
      </div>
    </div>
  `;
}

/**
 * 8. 老板重大经营动作（如升级基地/建主场/扩青训）同步给酒馆正文 AI 弹窗
 */
export function renderOwnerStorySyncModal(app) {
  const modal = app.ownerStoryModal;
  if (!modal) return '';
  return `
    <div class="em-v3-social-popup-backdrop" data-act="owner-story-close">
      <div class="em-v3-club-modal" data-scroll-id="owner-story-modal" onclick="event.stopPropagation()">
        <div class="em-v3-card-hdr" style="margin-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:8px;">
          <strong style="font-size:14.5px;color:#ffd875;">${esc(modal.title || '🏗️ 俱乐部变动 · 同步酒馆剧情')}</strong>
          <button class="em-btn em-btn-red" style="padding:3px 10px;" data-act="owner-story-close">✕</button>
        </div>
        ${modal.summary ? `<div class="em-v3-subbox" style="margin-bottom:8px;font-size:12px;color:#e2e8f0;line-height:1.55;">${esc(modal.summary)}</div>` : ''}
        <div style="font-size:11.5px;font-weight:800;color:#7ce6ff;margin-bottom:5px;">📖 发给酒馆正文 AI 演绎的剧情指令（可微调）</div>
        <textarea id="em-owner-story-directive" rows="6" style="width:100%;font-size:11.5px;line-height:1.55;padding:8px;border-radius:6px;background:#071122;color:#e2e8f0;border:1px solid rgba(148,163,184,0.3);margin-bottom:8px;">${esc(modal.directive || '')}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="em-btn em-btn-gold" style="flex:2;padding:9px;font-weight:900;" data-act="owner-story-send">📤 发送给酒馆正文 AI 演绎</button>
          <button class="em-btn em-btn-blue" style="flex:1;padding:9px;" data-act="owner-story-copy">📋 复制</button>
          <button class="em-btn" style="padding:9px;" data-act="owner-story-close">仅保存数据</button>
        </div>
      </div>
    </div>
  `;
}

