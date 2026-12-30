/**
 * V3.0 教练比赛日与休赛期转会界面（含赛前双帅对位 + BP/战术克制可视化横幅 + 4段清爽战报流 + 局间单局战报可选发送）
 * 严格遵循设计红线：单局观战阶段严禁出现任何局内手动微操按钮！
 */

import { ROLES, ROLE_CN } from '../engine/match_rules.js';
import { prepareOffseasonMarketPreview } from '../engine/era_sandbox.js';
import {
  COACH_EARLY_PLANS,
  COACH_FIGHT_PLANS,
  LOCKER_ROOM_SPEECHES,
  resolveEnemyCoachForMatch,
  resolveActiveClubCoach,
  getIdentityPermissions,
} from '../engine/coach_engine.js';
import { renderPersonAvatarHtml } from '../engine/avatar_resolver.js';
import { isSillyTavernEnv } from './st_bridge.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getNeedWins(bo = 'BO3') {
  if (bo === 'BO5') return 3;
  if (bo === 'BO1') return 1;
  return 2;
}

/**
 * 把密集的整段战报拆成干净的摘要 + 彩色小标签，彻底告别一坨字！
 */
function parseStructuredWaveEvent(ev) {
  const raw = String(ev.summary || ev.headline || ev.processNote || '').trim();
  // 去掉开头的 [8分钟·一阶段...] 重复前缀和末尾内联的 【选手特性】/【英雄高光】/当前经济差
  let core = raw
    .replace(/^\[[^\]]+\]\s*/, '')
    .replace(/【选手特性】[\s\S]*?(?=【|当前经济差|🔥|⚠️|$)/g, '')
    .replace(/【英雄高光】[\s\S]*?(?=【|当前经济差|🔥|⚠️|$)/g, '')
    .replace(/当前经济差[:：][^。]+。?/g, '')
    .replace(/🔥\s*撕开敌方突破口[^。]+。?/g, '')
    .replace(/⚠️\s*团队短板拖累[^。]+。?/g, '')
    .trim();
  if (!core) core = ev.dualTrack?.text || '双方围绕关键资源展开拉扯博弈。';

  const pills = [];
  if (Array.isArray(ev.playerTraits)) {
    for (const pt of ev.playerTraits.slice(0, 4)) {
      const txt = typeof pt === 'string' ? pt : `${pt.player || ''}·${pt.label || pt.name || ''}`;
      if (txt.trim()) pills.push({ type: 'trait', text: txt.trim() });
    }
  }
  if (Array.isArray(ev.championMechanics)) {
    for (const cm of ev.championMechanics.slice(0, 2)) {
      const txt = typeof cm === 'string' ? cm : `${cm.ign || ''}(${cm.champName || ''})·${cm.name || ''}`;
      if (txt.trim()) pills.push({ type: 'mech', text: txt.trim() });
    }
  }
  if (ev.soloKills?.length) {
    for (const sk of ev.soloKills.slice(0, 2)) {
      pills.push({ type: 'kill', text: `⚔️ 单杀：${typeof sk === 'string' ? sk : (sk.text || sk.killer || '')}` });
    }
  }

  return {
    core,
    pills,
    userAct: ev.userChoice || ev.tacticDuel?.userChoice || '',
    enemyAct: ev.enemyChoice || ev.tacticDuel?.enemyChoice || '',
    dualText: ev.dualTrack?.text || '',
    goldDelta: Number(ev.userGoldDelta) || 0,
  };
}

export function renderCoachMatchdayView(app) {
  const world = app.eraWorld;
  const cm = app.coachMatchSession;
  if (!world || !cm) {
    return `
      <div class="em-v3-card" style="text-align:center;padding:28px;">
        <div style="font-size:16px;font-weight:900;color:#ffd875;margin-bottom:8px;">📋 尚未进入教练比赛日</div>
        <p class="em-v3-muted" style="margin:0 auto 14px;max-width:480px;">请先在小手机个人页推进到你的下一场联赛比赛日，再进入主教练赛场指挥台。</p>
        <button class="em-btn em-btn-gold" data-act="back-to-phone">📱 返回小手机个人主页</button>
      </div>
    `;
  }

  const match = cm.match;
  const userTag = world.meta.userClubTag;
  const userSide = match.blueTag === userTag ? 'BLUE' : 'RED';
  const oppTag = userSide === 'BLUE' ? match.redTag : match.blueTag;
  const needWins = getNeedWins(match.bo);
  const perms = getIdentityPermissions(world);
  const activeCoach = resolveActiveClubCoach(world);
  const isVipBox = !perms.canControlCoachBp && activeCoach.isVipBox;
  const curPlan = world.userCoach?.nextMatchPlan || { earlyPlan: 'OBJ_CONTROL', fightPlan: 'HARD_ENGAGE' };
  const enemyCoach = resolveEnemyCoachForMatch(world, match, app.esportsDb);
  const uStats = activeCoach.attributes;

  const headerHtml = `
    <div class="em-v3-cm-hdr">
      <div>
        <div class="em-v3-muted" style="font-size:11.5px;">${esc(match.dateStr)} · ${esc(match.eventName)} · ${esc(match.roundName)} (${esc(match.bo)})</div>
        <div class="em-v3-cm-score">
          <span class="hl-blue">${esc(match.blueTag)}</span>
          <span class="em-v3-cm-num">${cm.scoreBlue} : ${cm.scoreRed}</span>
          <span class="hl-red">${esc(match.redTag)}</span>
          <span class="em-v3-pill gold">第 ${cm.gameNum} 局 · 先赢 ${needWins} 局胜出</span>
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <span class="em-v3-pill ${isVipBox ? 'gold' : 'blue'}">${isVipBox ? `👑 VIP 包厢观战（主帅：${esc(activeCoach.name)}）` : '📋 主教练观战模式（局内禁止微操）'}</span>
        <button class="em-btn" data-act="back-to-phone">📱 返回小手机</button>
      </div>
    </div>
  `;

  if (cm.phase === 'PRE_BP') {
    const myClub = world.clubs[userTag];
    const oppClub = world.clubs[oppTag];
    return `
      <div class="em-v3-cm-wrap">
        ${headerHtml}

        <!-- 双帅赛前对位交锋卡（带真实主教练头像） -->
        <div class="em-v3-coach-duel-bar">
          <div class="em-v3-coach-side blue" style="display:flex;align-items:center;gap:10px;">
            ${renderPersonAvatarHtml({ name: activeCoach.name || '主教练', aliases: [activeCoach.key], avatarIndex: app.avatarIndex, size: 46, accentColor: '#0ac8f9' })}
            <div>
              <div class="em-v3-coach-title">🔵 我方主帅：${esc(activeCoach.name || '主教练')} <span class="em-v3-pill gold">${esc(isVipBox ? `专职主帅 · 信任 ${activeCoach.trust}` : (activeCoach.jobTitle || '主教练'))}</span></div>
              <div class="em-v3-coach-dims">BP <strong>${uStats.draft}</strong> · 运营 <strong>${uStats.macro}</strong> · 应变 <strong>${uStats.adapt}</strong> · 更衣室 <strong>${uStats.morale}</strong></div>
              ${(activeCoach.advantages || []).length ? `<div class="em-v3-muted" style="font-size:11px;margin-top:2px;">✨ 特质：${esc(activeCoach.advantages.join(' / '))}</div>` : (isVipBox ? `<div class="em-v3-muted" style="font-size:11px;margin-top:2px;">👑 老板正在 VIP 包厢观赛，本场由专职主帅全权执教</div>` : '')}
            </div>
          </div>
          <div class="em-v3-duel-vs">⚔️<br/><small>双帅斗法</small></div>
          <div class="em-v3-coach-side red" style="display:flex;align-items:center;justify-content:flex-end;gap:10px;">
            <div>
              <div class="em-v3-coach-title">🔴 敌方主帅：${esc(enemyCoach.name)} <span class="em-v3-pill">${esc(oppTag)}</span></div>
              <div class="em-v3-coach-dims">BP <strong>${enemyCoach.stats.draft}</strong> · 运营 <strong>${enemyCoach.stats.macro}</strong> · 应变 <strong>${enemyCoach.stats.adapt}</strong> · 更衣室 <strong>${enemyCoach.stats.morale}</strong></div>
              <div class="em-v3-muted" style="font-size:11px;margin-top:2px;">🎯 风格情报：${esc(enemyCoach.style)}</div>
            </div>
            ${renderPersonAvatarHtml({ name: enemyCoach.id, aliases: [enemyCoach.name], avatarIndex: app.avatarIndex, size: 46, accentColor: '#e84057' })}
          </div>
        </div>

        <div class="em-v3-grid-2">
          <div class="em-v3-card">
            <div class="em-v3-card-hdr"><strong>⚔️ 本局双方首发对比</strong><span class="em-v3-pill">${userSide === 'BLUE' ? '我方蓝色方（先选）' : '我方红色方（康特位）'}</span></div>
            <div class="em-v3-versus-list">
              ${ROLES.map((r) => {
                const mp = world.players[myClub?.roster?.[r]];
                const op = world.players[oppClub?.roster?.[r]];
                const mAv = renderPersonAvatarHtml({ name: mp?.id || r, aliases: [mp?.name], avatarIndex: app.avatarIndex, size: 28, accentColor: '#0ac8f9' });
                const oAv = renderPersonAvatarHtml({ name: op?.id || r, aliases: [op?.name], avatarIndex: app.avatarIndex, size: 28, accentColor: '#e84057' });
                return `
                  <div class="em-v3-versus-row">
                    <span class="hl-blue" style="flex:1;display:flex;align-items:center;justify-content:flex-end;gap:6px;">${esc(mp?.id || r)} <small>(${mp?.ovr || 78})</small>${mAv}</span>
                    <span class="em-v3-role-tag">${esc(ROLE_CN[r])}</span>
                    <span class="hl-red" style="flex:1;display:flex;align-items:center;justify-content:flex-start;gap:6px;">${oAv}<small>(${op?.ovr || 78})</small> ${esc(op?.id || r)}</span>
                  </div>`;
              }).join('')}
            </div>
          </div>

          ${
            isVipBox
              ? `<div class="em-v3-card" style="border-color:rgba(250,204,21,0.45);">
                   <div class="em-v3-card-hdr"><strong>👑 VIP 包厢督战 · 专职主帅全权 BP</strong><span class="em-v3-pill gold">已授权主帅</span></div>
                   <div class="em-v3-notice-box" style="margin:6px 0 12px;border-color:rgba(250,204,21,0.4);">
                     你已聘请专职主教练 <strong>「${esc(activeCoach.name)}」</strong>（BP ${uStats.draft} / 运营 ${uStats.macro} / 应变 ${uStats.adapt} / 更衣室 ${uStats.morale}）执掌教鞭。<br/>
                     本场 BP 与赛前战术板将由 <strong>${esc(activeCoach.name)}</strong> 根据对手情报全权自主决策，老板本人留在 VIP 包厢观战，不亲自上台 BP。
                   </div>
                   <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
                     <button class="em-btn em-btn-gold" style="width:100%;padding:11px;font-weight:900;" data-act="coach-quick-bp-and-watch">👑 由主帅「${esc(activeCoach.name)}」全自动 BP · 进入 VIP 包厢观战 →</button>
                     <button class="em-btn em-btn-locked" style="width:100%;padding:8px;font-size:12px;" disabled title="当前已聘专职主帅；如需亲自上台 BP，请回小手机个人页「开启兼任主教练」或「炒帅并亲自兼任」">🔒 亲自上台执掌 BP（已聘专职主帅，老板不可越权上台）</button>
                   </div>
                   <div class="em-v3-muted" style="font-size:11px;margin-top:10px;line-height:1.5;">
                     💡 若想亲自上台 BP，可返回小手机「战队 → 在任主教练」选择 <strong>炒帅并亲自兼任</strong>，或在「个人页 → 多帽兼任」开启兼任主教练。
                   </div>
                 </div>`
              : `<div class="em-v3-card">
                   <div class="em-v3-card-hdr"><strong>🧠 确认本局赛前 2 项战术板（与敌帅真实克制！）</strong></div>
                   <div class="em-v3-muted" style="font-size:11.5px;margin-bottom:6px;">① 前期节奏重点（0–14 分钟）</div>
                   <div class="em-v3-plan-grid">
                     ${Object.values(COACH_EARLY_PLANS)
                       .map(
                         (p) => `<button class="em-v3-plan-btn ${curPlan.earlyPlan === p.id ? 'active' : ''}" data-act="coach-set-early" data-id="${p.id}">
                           <strong>${esc(p.label)}</strong>
                           <span class="em-v3-eff-inline">${esc(p.effectTag || p.desc)}</span>
                         </button>`
                       )
                       .join('')}
                   </div>
                   <div class="em-v3-muted" style="font-size:11.5px;margin:10px 0 6px;">② 中后期团战思路（15 分钟后）</div>
                   <div class="em-v3-plan-grid">
                     ${Object.values(COACH_FIGHT_PLANS)
                       .map(
                         (p) => `<button class="em-v3-plan-btn ${curPlan.fightPlan === p.id ? 'active' : ''}" data-act="coach-set-fight" data-id="${p.id}">
                           <strong>${esc(p.label)}</strong>
                           <span class="em-v3-eff-inline">${esc(p.effectTag || p.desc)}</span>
                         </button>`
                       )
                       .join('')}
                   </div>
                   <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;">
                     <button class="em-btn em-btn-gold" style="flex:1;padding:10px;font-weight:900;" data-act="coach-start-manual-bp">🎯 亲自上台执掌 BP（进入完整棋盘）</button>
                     <button class="em-btn em-btn-blue" style="padding:10px;" data-act="coach-quick-bp-and-watch">⚡ 助教快速 BP 并直接观战</button>
                   </div>
                 </div>`
          }
        </div>
      </div>
    `;
  }

  if (cm.phase === 'WATCH') {
    const sim = cm.sim;
    const blue = sim?.teams?.BLUE || { tag: match.blueTag, kills: 0, gold: 0, towers: 0, dragons: 0, barons: 0, players: [] };
    const red = sim?.teams?.RED || { tag: match.redTag, kills: 0, gold: 0, towers: 0, dragons: 0, barons: 0, players: [] };
    const goldDiff = (blue.gold || 0) - (red.gold || 0);
    const diffLabel = `${goldDiff >= 0 ? blue.tag : red.tag} +${(Math.abs(goldDiff) / 1000).toFixed(1)}k`;
    const events = sim?.events || [];
    const duel = sim?.coachDuel || null;

    const duelBannerHtml = duel
      ? `<div class="em-v3-duel-verdict-box">
           <div class="em-v3-duel-pills">
             <span class="em-v3-pill ${duel.bpPowerDelta > 0 ? 'good' : duel.bpPowerDelta < 0 ? 'danger' : 'blue'}">🧠 ${esc(duel.bpVerdict)} (${duel.bpPowerDelta >= 0 ? '+' : ''}${duel.bpPowerDelta})</span>
             <span class="em-v3-pill ${duel.earlyCounterDelta > 0 ? 'good' : duel.earlyCounterDelta < 0 ? 'danger' : ''}">${esc(duel.earlyVerdict)}</span>
             <span class="em-v3-pill ${duel.lateCounterDelta > 0 ? 'good' : duel.lateCounterDelta < 0 ? 'danger' : ''}">${esc(duel.lateVerdict)}</span>
             <span class="em-v3-pill gold">前期总修正 ${duel.totalEarlyBonus >= 0 ? '+' : ''}${duel.totalEarlyBonus} · 团战总修正 ${duel.totalLateBonus >= 0 ? '+' : ''}${duel.totalLateBonus}</span>
           </div>
           <div class="em-v3-muted" style="font-size:11.5px;margin-top:5px;">
             <strong>双方战术板明牌：</strong>我方（${esc(duel.userCoachName)}）【${esc(duel.userPlan.early.label)} + ${esc(duel.userPlan.fight.label)}】 <strong>VS</strong> 敌方（${esc(duel.enemyCoach.name)}）【${esc(duel.enemyPlan.early.label)} + ${esc(duel.enemyPlan.fight.label)}】
           </div>
           ${duel.triggers?.length ? `<div class="em-v3-chip-wrap" style="margin-top:5px;">${duel.triggers.map((t) => `<span class="em-v3-pill blue">${esc(t)}</span>`).join('')}</div>` : ''}
         </div>`
      : '';

    return `
      <div class="em-v3-cm-wrap">
        ${headerHtml}

        <div class="em-v3-watch-board">
          <div class="em-v3-watch-team blue">
            <strong>${esc(blue.tag)}</strong>
            <span>击杀 ${blue.kills} · 推塔 ${blue.towers} · 小龙 ${blue.dragons} · 大龙 ${blue.barons}</span>
          </div>
          <div class="em-v3-watch-clock">
            <div style="font-size:20px;font-weight:900;color:#ffd875;">${sim?.minute || 0}:00</div>
            <div style="font-size:11.5px;color:#7ce6ff;">经济领先：${esc(diffLabel)}</div>
          </div>
          <div class="em-v3-watch-team red">
            <strong>${esc(red.tag)}</strong>
            <span>击杀 ${red.kills} · 推塔 ${red.towers} · 小龙 ${red.dragons} · 大龙 ${red.barons}</span>
          </div>
        </div>

        ${duelBannerHtml}

        <div class="em-v3-watch-controls">
          <div class="em-v3-muted" style="font-size:12px;">
            ${isVipBox ? `👑 VIP 包厢观战中（在任主帅「${esc(activeCoach.name)}」临场指挥 · 全部由双帅博弈与选手状态自动推演）` : '📋 教练台下观战中（严禁微操 · 全部由赛前双帅博弈 + 选手特性自动推演）'}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${
              sim?.finished
                ? `<button class="em-btn em-btn-gold" style="padding:8px 18px;font-weight:900;" data-act="coach-finish-game">✅ 结束本局 · 进入休息室 / 结算 →</button>`
                : `
                  <button class="em-btn em-btn-gold" data-act="coach-watch-step">▶ 逐波观战 (+1 波)</button>
                  <button class="em-btn ${app.coachWatchTimer ? 'em-btn-red' : 'em-btn-blue'}" data-act="coach-watch-autoplay">${app.coachWatchTimer ? '⏸ 暂停 3× 自动观战' : '⏩ 3× 倍速自动观战'}</button>
                  <button class="em-btn" data-act="coach-watch-skip">⏭️ 跳过本局直达结算</button>
                `
            }
          </div>
        </div>

        <div class="em-v3-grid-2">
          <div class="em-v3-card">
            <div class="em-v3-card-hdr"><strong>📊 场上十人实时数据面板</strong></div>
            <div class="em-v3-watch-players">
              <div style="font-size:11.5px;color:#7ce6ff;font-weight:700;margin-bottom:4px;">🔵 ${esc(blue.tag)}</div>
              ${(blue.players || [])
                .map(
                  (p) => `<div class="em-v3-wp-row"><span>${esc(ROLE_CN[p.role] || p.role)}</span><strong style="display:inline-flex;align-items:center;gap:5px;min-width:0;">${renderPersonAvatarHtml({ name: p.ign, avatarIndex: app.avatarIndex, size: 24, accentColor: '#0ac8f9' })}<span>${esc(p.ign)}</span></strong><span class="em-v3-muted">${esc(p.champName || p.champId)}</span><span>${p.k}/${p.d}/${p.a}</span><span style="color:#fbbf24;">${(p.gold / 1000).toFixed(1)}k</span></div>`
                )
                .join('')}
              <div class="em-v3-divider"></div>
              <div style="font-size:11.5px;color:#ff8c9b;font-weight:700;margin-bottom:4px;">🔴 ${esc(red.tag)}</div>
              ${(red.players || [])
                .map(
                  (p) => `<div class="em-v3-wp-row"><span>${esc(ROLE_CN[p.role] || p.role)}</span><strong style="display:inline-flex;align-items:center;gap:5px;min-width:0;">${renderPersonAvatarHtml({ name: p.ign, avatarIndex: app.avatarIndex, size: 24, accentColor: '#e84057' })}<span>${esc(p.ign)}</span></strong><span class="em-v3-muted">${esc(p.champName || p.champId)}</span><span>${p.k}/${p.d}/${p.a}</span><span style="color:#fbbf24;">${(p.gold / 1000).toFixed(1)}k</span></div>`
                )
                .join('')}
            </div>
          </div>

          <div class="em-v3-card">
            <div class="em-v3-card-hdr"><strong>📡 台下观战实时战报流</strong><span class="em-v3-pill">已完成 ${events.length} / ${sim?.nodes?.length || 12} 波</span></div>
            <div class="em-v3-watch-log" data-scroll-id="watch-log">
              ${
                events.length
                  ? [...events]
                      .reverse()
                      .map((ev) => {
                        const st = parseStructuredWaveEvent(ev);
                        const gd = st.goldDelta;
                        return `
                          <div class="em-v3-wave-card">
                            <div class="em-v3-wave-head">
                              <span class="em-v3-wave-time">[${ev.minute}:00] ${esc(ev.nodeTitle || '关键节点')}</span>
                              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                                ${st.dualText ? `<span class="em-v3-pill blue">${esc(st.dualText)}</span>` : ''}
                                <span class="em-v3-pill ${gd >= 0 ? 'good' : 'danger'}">${gd >= 0 ? '+' : ''}${(gd / 1000).toFixed(1)}k</span>
                              </div>
                            </div>
                            ${
                              st.userAct || st.enemyAct
                                ? `<div class="em-v3-wave-clash">
                                     <span class="hl-blue">🔵 我方：${esc(st.userAct || '常规运营')}</span>
                                     <span class="vs-sep">VS</span>
                                     <span class="hl-red">🔴 敌方：${esc(st.enemyAct || '常规应对')}</span>
                                   </div>`
                                : ''
                            }
                            <div class="em-v3-wave-core">${esc(st.core)}</div>
                            ${
                              st.pills.length
                                ? `<div class="em-v3-wave-pills">
                                     ${st.pills.map((pl) => `<span class="em-v3-pill ${pl.type === 'kill' ? 'danger' : pl.type === 'mech' ? 'gold' : ''}">${esc(pl.text)}</span>`).join('')}
                                   </div>`
                                : ''
                            }
                          </div>`;
                      })
                      .join('')
                  : `<div class="em-v3-empty">比赛刚刚加载完成，点击上方「▶ 逐波观战」或「⏩ 3× 倍速自动观战」开始台下观赛！</div>`
              }
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (cm.phase === 'LOCKER_ROOM') {
    const myClub = world.clubs[userTag];
    const draft = cm.lockerDraft || { subBenchKey: '', speechId: 'CALM', earlyPlan: curPlan.earlyPlan, fightPlan: curPlan.fightPlan };
    if (isVipBox) {
      return `
        <div class="em-v3-cm-wrap">
          ${headerHtml}
          <div class="em-v3-card" style="border-color:#c8aa6e;">
            <div class="em-v3-card-hdr">
              <strong style="font-size:15px;color:#ffd875;">👑 BO 局间休息室 · 主帅「${esc(activeCoach.name)}」带队复盘（VIP 包厢视角）</strong>
              <span class="em-v3-pill">${esc(cm.lastGameBrief || '上一局结束')}</span>
            </div>
            <div class="em-v3-notice-box" style="margin:8px 0 12px;border-color:rgba(250,204,21,0.4);">
              主教练 <strong>「${esc(activeCoach.name)}」</strong>（更衣室掌控 ${uStats.morale} / 临场应变 ${uStats.adapt}）正在后台休息室复盘上一局、调整队员心态并敲定第 ${cm.gameNum + 1} 局 BP 与战术变招；老板在 VIP 包厢观赛，也可选择将本局战况发往酒馆正文演绎「老板进休息室探班 / 施压」。
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:14px;">
              <button class="em-btn em-btn-blue" style="padding:9px 16px;" data-act="coach-send-single-game-report">
                📤 发送第 ${cm.gameNum} 局包厢战报给酒馆 AI（可选，写局间探班剧情）
              </button>
              <button class="em-btn em-btn-gold" style="padding:10px 24px;font-weight:900;" data-act="coach-confirm-locker">
                👑 主帅完成局间调整 · 进入第 ${cm.gameNum + 1} 局观战 →
              </button>
            </div>
          </div>
        </div>
      `;
    }
    return `
      <div class="em-v3-cm-wrap">
        ${headerHtml}
        <div class="em-v3-card" style="border-color:#c8aa6e;">
          <div class="em-v3-card-hdr">
            <strong style="font-size:15px;color:#ffd875;">🚪 BO 局间休息室 · 主教练 10 分钟黄金调整</strong>
            <span class="em-v3-pill">${esc(cm.lastGameBrief || '上一局结束')}</span>
          </div>
          <div class="em-v3-notice-box" style="margin:6px 0 10px;border-color:rgba(10,200,249,0.4);">
            🔄 <strong>敌方主帅动向（${esc(enemyCoach.name)} · 应变 ${enemyCoach.stats.adapt}）：</strong>对方正在后台复盘上一局并准备第 ${cm.gameNum + 1} 局变招！如果你带有「头铁倔强」弱点，切忌连续两局一成不变，建议针对性调整战术板或选择「拆解录像」抢占局间洞察先机！
          </div>

          <div class="em-v3-grid-3" style="margin-top:10px;">
            <div>
              <div class="em-v3-label">① 临场换替补（可选）</div>
              <select class="em-v3-select" data-locker-field="subBenchKey">
                <option value="">维持原首发 5 人不变</option>
                ${(myClub?.bench || [])
                  .map((bk) => {
                    const p = world.players[bk];
                    if (!p) return '';
                    return `<option value="${esc(bk)}" ${draft.subBenchKey === bk ? 'selected' : ''}>派上 ${esc(p.id)}（${esc(ROLE_CN[p.role] || p.role)} / OVR ${p.ovr}）</option>`;
                  })
                  .join('')}
              </select>
            </div>

            <div>
              <div class="em-v3-label">② 调整下局前期节奏</div>
              <select class="em-v3-select" data-locker-field="earlyPlan">
                ${Object.values(COACH_EARLY_PLANS)
                  .map((p) => `<option value="${p.id}" ${draft.earlyPlan === p.id ? 'selected' : ''}>${esc(p.label)}（${esc(p.effectTag || '')}）</option>`)
                  .join('')}
              </select>
            </div>

            <div>
              <div class="em-v3-label">③ 调整下局中后期团战</div>
              <select class="em-v3-select" data-locker-field="fightPlan">
                ${Object.values(COACH_FIGHT_PLANS)
                  .map((p) => `<option value="${p.id}" ${draft.fightPlan === p.id ? 'selected' : ''}>${esc(p.label)}（${esc(p.effectTag || '')}）</option>`)
                  .join('')}
              </select>
            </div>
          </div>

          <div class="em-v3-label" style="margin-top:14px;">④ 休息室复盘喊话（3 选 1，真实生效到下局 BP 洞察/心态/爆发！）</div>
          <div class="em-v3-grid-3">
            ${Object.values(LOCKER_ROOM_SPEECHES)
              .map(
                (sp) => `
              <button class="em-v3-plan-btn ${draft.speechId === sp.id ? 'active' : ''}" data-act="coach-locker-speech" data-id="${sp.id}">
                <strong>${esc(sp.label)}</strong>
                <span>${esc(sp.desc)}</span>
                <em style="display:block;margin-top:4px;color:#ffd875;font-size:11px;">${esc(sp.quote)}</em>
              </button>`
              )
              .join('')}
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:16px;">
            <button class="em-btn em-btn-blue" style="padding:9px 16px;" data-act="coach-send-single-game-report">
              📤 发送第 ${cm.gameNum} 局战报 & 休息室布置给酒馆 AI（可选，写单局+局间剧情）
            </button>
            <button class="em-btn em-btn-gold" style="padding:10px 24px;font-weight:900;" data-act="coach-confirm-locker">
              ✅ 完成休息室布置 · 进入第 ${cm.gameNum + 1} 局 BP →
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // SERIES_END
  const isLiveSt = isSillyTavernEnv();
  return `
    <div class="em-v3-cm-wrap">
      ${headerHtml}
      <div class="em-v3-card" style="border-color:#ffd875;">
        <div class="em-v3-card-hdr">
          <strong style="font-size:15px;color:#ffd875;">${isVipBox ? '👑 本场系列赛结束 · VIP 包厢战报同步酒馆正文' : '📖 本场系列赛结束 · 强制同步酒馆正文剧情'}</strong>
          <span class="em-v3-pill ${cm.userWon ? 'good' : 'danger'}">${cm.userWon ? (isVipBox ? '🏆 战队获胜' : '🏆 执教胜利') : '💔 遗憾落败'} · ${esc(match.blueTag)} ${cm.scoreBlue}:${cm.scoreRed} ${esc(match.redTag)}</span>
        </div>
        ${cm.warningMsg ? `<div class="em-v3-story-gate-banner" style="margin:8px 0;border-color:#f87171;">${esc(cm.warningMsg)}</div>` : ''}
        ${cm.fired ? `<div class="em-v3-story-gate-banner" style="margin:8px 0;border-color:#ef4444;">🚨 管理层已宣布解雇！发送本段战报演绎下课风暴后，可前往自由教练市场挑选下家！</div>` : ''}

        <p class="em-v3-muted" style="font-size:12px;margin:6px 0 8px;">
          下方战报已汇总本场双帅 BP 裁定、战术板克制、局间休息室喊话/换人与赛果。发送给酒馆 AI 演绎完赛后更衣室与舆论后自动解锁下一比赛日！
        </p>
        <textarea id="em-coach-directive-box" class="em-v3-textarea" rows="11">${esc(cm.directive || '')}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
          <button class="em-btn em-btn-gold" style="padding:9px 20px;font-weight:900;" data-act="coach-send-match-directive">📤 一键发送战报到酒馆（演剧情）</button>
          <button class="em-btn" data-act="coach-copy-match-directive">📋 一键复制战报</button>
          <button class="em-btn" data-act="coach-manual-unlock-story">${isLiveSt ? '✅ 我已同步剧情 · 返回小手机' : '🧪 离线预览 · 解锁并返回小手机'}</button>
        </div>
      </div>
    </div>
  `;
}

export function renderOffseasonModal(app) {
  const world = app.eraWorld;
  if (!world || !app.showOffseasonModal) return '';
  const userTag = world.meta.userClubTag;
  const club = userTag ? world.clubs[userTag] : null;
  const mgr = club?.manager || { name: '俱乐部经理', style: 'balanced' };
  const draft = app.offseasonDraft || { signKeys: [], releaseKeys: [], search: '', result: null, directive: '' };

  if (draft.result) {
    const res = draft.result;
    return `
      <div class="em-modal-backdrop">
        <div class="em-v3-modal">
          <div class="em-v3-card-hdr">
            <strong style="font-size:16px;color:#ffd875;">🎉 跨入 ${res.nextYear}（${esc(res.nextSeason)}）新纪元 · 冬季转会汇总</strong>
            <button class="em-btn" data-act="coach-close-offseason">✕ 关闭</button>
          </div>
          <div class="em-v3-muted" style="font-size:12px;margin-bottom:10px;">
            本次跨年共有 <strong>${res.retiredCount}</strong> 位老将退役，<strong>${res.debutedRookiesCount}</strong> 位新秀涌入联赛池！
          </div>
          ${
            res.wishlistFeedback?.length
              ? `<div style="margin-bottom:10px;">
                  <strong style="font-size:12.5px;color:#7ce6ff;">📨 ${esc(mgr.name)} 对你心愿单的答复：</strong>
                  ${res.wishlistFeedback.map((f) => `<div class="em-v3-news-line">${f.accepted ? '✅' : '❌'} ${esc(f.note)}</div>`).join('')}
                 </div>`
              : ''
          }
          ${
            res.transferNews?.length
              ? `<div style="margin-bottom:10px;">
                  <strong style="font-size:12.5px;color:#ffd875;">🔥 全联盟重磅转会大新闻：</strong>
                  ${res.transferNews.slice(0, 6).map((n) => `<div class="em-v3-news-line">${esc(n)}</div>`).join('')}
                 </div>`
              : ''
          }
          <textarea id="em-offseason-directive-box" class="em-v3-textarea" rows="8">${esc(draft.directive || '')}</textarea>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <button class="em-btn em-btn-gold" data-act="coach-send-offseason-directive">📤 发送休赛期转会战报到酒馆</button>
            <button class="em-btn" data-act="coach-copy-offseason-directive">📋 复制休赛期战报</button>
            <button class="em-btn" data-act="coach-manual-unlock-story">✅ 解锁并开启 ${res.nextYear} 新赛季</button>
          </div>
        </div>
      </div>
    `;
  }

  const myKeys = club ? [...Object.values(club.roster || {}), ...(club.bench || [])].filter(Boolean) : [];
  const q = String(draft.search || '').trim().toLowerCase();
  const perms = getIdentityPermissions(world);
  const storyOutcomes = draft.storyOutcomes || {};
  const preview = prepareOffseasonMarketPreview(world, {
    db: app.esportsDb,
    rookieClasses: app.rookieClasses,
    signKeys: draft.signKeys || [],
    releaseKeys: draft.releaseKeys || [],
  });
  const marketPool = Object.values(world.players || {})
    .filter((p) => p && !p.retired && p.clubTag !== userTag && (!q || String(p.id).toLowerCase().includes(q) || String(p.clubTag || '自由人').toLowerCase().includes(q) || String(p.role).toLowerCase().includes(q)))
    .sort((a, b) => (!a.clubTag ? -1 : 1) - (!b.clubTag ? -1 : 1) || b.ovr - a.ovr)
    .slice(0, 32);

  const outcomeLabel = (mode) => {
    if (mode === 'SIGNED') return '✅ 正文已促成（经理批&人点头）';
    if (mode === 'FAILED') return '❌ 正文未谈妥';
    return '🎲 交经理谈';
  };
  const outcomeClass = (mode) => (mode === 'SIGNED' ? 'em-btn-gold' : mode === 'FAILED' ? 'em-btn-red' : '');

  const canPickOffseason = Boolean(perms.canManageOffseasonTransfers ?? (perms.isBossOrGm || perms.canSubmitWishlist));
  const offseasonRoleTitle = perms.isBossOrGm
    ? `❄️ ${world.meta.currentYear} 冬季转会期 · 老板拍板休赛期建队`
    : `❄️ ${world.meta.currentYear} 冬季转会期 · 向经理 ${esc(mgr.name)} 递交建队方案`;
  const offseasonNoticeHtml = perms.isBossOrGm
    ? `👑 <strong>老板决策权限（剧情优先）：</strong>你拥有俱乐部转会最终拍板权！可勾选拟挂牌/引援目标并先点下方「💬 发给正文 AI 演转会拉扯」演完冬季憋气大赛，回来按正文谈成的结果落锤官宣（预算参考 ${preview?.budget || 1500}万）。`
    : !perms.hasCoachHat
      ? `🎮 <strong>职业选手视角（剧情优先）：</strong>你当前是注册选手，休赛期转会决策由俱乐部管理层主导；你仍可浏览市场并点下方「💬 发给正文 AI 演转会拉扯」在正文里推动续约或沟通去留。`
      : `📋 <strong>主教练权限边界（剧情优先）：</strong>你负责提交<strong>引援/清洗建议</strong>并亲自约谈选手画大饼，但<strong>预算审批与合同签字权在当季经理「${esc(mgr.name)}」（预算 ${preview?.budget || 1500}万）手里</strong>！建议先点下方「💬 发给正文 AI 演转会拉扯」演完憋气大赛与谈判，回来按正文真实结果勾选后落锤官宣！${perms.isInterim ? `<div style="margin-top:4px;color:#fca5a5;">🔒 提示：你目前还是<strong>代理主教练</strong>，正式引援签字建议权将在转正后解锁（当前仍可列席会议发剧情演转会谈判）。</div>` : ''}`;

  return `
    <div class="em-modal-backdrop">
      <div class="em-v3-modal">
        <div class="em-v3-card-hdr">
          <strong style="font-size:16px;color:#ffd875;">${offseasonRoleTitle}</strong>
          <button class="em-btn" data-act="coach-close-offseason">✕ 暂离</button>
        </div>

        <div class="em-v3-notice-box" style="margin:6px 0 10px;border-color:rgba(200,170,110,0.5);">
          ${offseasonNoticeHtml}
        </div>

        ${
          preview?.expiringOwn?.length
            ? `<div style="margin-bottom:8px;padding:7px 10px;border-radius:6px;background:rgba(248,113,113,0.10);border:1px solid rgba(248,113,113,0.38);font-size:11.5px;">
                <strong style="color:#fca5a5;">⚠️ 队内主力合同到期警报（建议在正文里挽留或找经理谈续约）：</strong>
                ${preview.expiringOwn.map((e) => `<span style="display:inline-block;margin-right:8px;color:#f1f5f9;">${esc(ROLE_CN[e.role] || e.role)} <strong>${esc(e.id)}</strong>(OVR ${e.ovr}${e.poacherTag ? ` · ${esc(e.poacherTag)}蠢蠢欲动` : ''})</span>`).join('')}
               </div>`
            : ''
        }

        <div class="em-v3-grid-2">
          <div>
            <div class="em-v3-label">📤 ${perms.isBossOrGm ? '拟挂牌 / 离队名单' : '建议清洗 / 挂牌离队'}（已选 ${draft.releaseKeys.length}/3）</div>
            <div class="em-v3-scroll-box" data-scroll-id="off-release">
              ${myKeys
                .map((pk) => {
                  const p = world.players[pk];
                  if (!p) return '';
                  const picked = draft.releaseKeys.includes(pk);
                  return `<button class="em-v3-pick-row ${picked ? 'picked-red' : ''}" data-act="offseason-toggle-release" data-key="${esc(pk)}" ${!canPickOffseason ? 'disabled style="opacity:0.55;"' : ''}>
                    <span>${esc(ROLE_CN[p.role] || p.role)} · <strong>${esc(p.id)}</strong> (${p.age}岁)</span>
                    <span>OVR ${p.ovr} ${picked ? '✓ 已选挂牌' : ''}</span>
                  </button>`;
                })
                .join('')}
            </div>
          </div>

          <div>
            <div class="em-v3-label">🔥 ${perms.isBossOrGm ? '重点引援目标名单' : '建议引援心愿单'}（已选 ${draft.signKeys.length}/3）</div>
            <input type="text" id="em-offseason-search" class="em-v3-input" value="${esc(draft.search || '')}" placeholder="搜选手 ID / 战队 / 位置（自由人优先展示）..." style="margin-bottom:6px;" />
            <div class="em-v3-scroll-box" data-scroll-id="off-sign">
              ${marketPool
                .map((p) => {
                  const picked = draft.signKeys.includes(p.key);
                  return `<button class="em-v3-pick-row ${picked ? 'picked-gold' : ''}" data-act="offseason-toggle-sign" data-key="${esc(p.key)}" ${!canPickOffseason ? 'disabled style="opacity:0.55;"' : ''}>
                    <span>${esc(ROLE_CN[p.role] || p.role)} · <strong>${esc(p.id)}</strong> <small>(${esc(p.clubTag || '自由人')} · ${p.age}岁 · ${esc(p.nationality || 'CN')})</small></span>
                    <span>OVR ${p.ovr} ${picked ? '✓ 已点名' : ''}</span>
                  </button>`;
                })
                .join('')}
            </div>
          </div>
        </div>

        ${
          preview?.biddingWars?.length
            ? `<div style="margin-top:10px;padding:9px 11px;border-radius:8px;background:rgba(10,200,249,0.08);border:1px solid rgba(10,200,249,0.32);">
                <div style="font-size:12px;font-weight:800;color:#7ce6ff;margin-bottom:6px;">🔥 本冬竞价局势 & 正文谈判结果落锤（点击右侧按钮切换正文实际谈成结果）：</div>
                ${preview.biddingWars
                  .map((w) => {
                    const mode = storyOutcomes[w.key] || 'AUTO';
                    const rivalTxt = w.rivals.length ? `竞价对手：${w.rivals.map((r) => `${r.tag}(${r.manager})`).join(' / ')}` : '暂无强力同区截胡';
                    return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06);font-size:11.5px;">
                      <div style="flex:1;min-width:200px;">
                        <strong style="color:#ffd875;">${esc(w.id)}</strong>（${esc(ROLE_CN[w.role] || w.role)} / OVR ${w.ovr} / 估价 ${w.estCost}万）· <span style="color:#94a3b8;">${esc(rivalTxt)}</span>
                        <div style="color:#cbd5e1;font-size:11px;margin-top:2px;">💼 ${esc(w.mgrAttitude)}</div>
                      </div>
                      <button class="em-btn ${outcomeClass(mode)}" style="padding:3px 9px;font-size:11px;flex-shrink:0;" data-act="offseason-cycle-outcome" data-key="${esc(w.key)}" title="点击在【交经理谈 → 正文已促成(必签) → 正文未谈妥】之间切换">${outcomeLabel(mode)}</button>
                    </div>`;
                  })
                  .join('')}
               </div>`
            : ''
        }

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:14px;">
          <button class="em-btn em-btn-blue" style="padding:9px 16px;font-weight:900;" data-act="coach-send-offseason-negotiation">
            💬 ① 向经理递方案 · 发给正文 AI 演转会拉扯（推荐！）
          </button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="em-btn em-btn-gold" style="padding:9px 18px;font-weight:900;" data-act="coach-run-offseason">
              🏁 ② 截止转会窗 · 按正文结果官宣并跨入 ${world.meta.currentYear + 1} →
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}
