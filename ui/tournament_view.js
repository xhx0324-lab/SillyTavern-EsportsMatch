/**
 * V3.1 Wave 2 (BP-08) · 独立杯赛签表 / 瑞士轮 / 小组赛 / 赛外观战弹窗 / 冠军皮肤 / 荣誉名人堂 UI 模块
 * 与 ui/app_shell.js 完全解耦，遵循 A0 最少耦合原则与 Story First 铁律。
 */

import { ROLES, ROLE_CN } from '../engine/match_rules.js';
import { ensureTournamentAndHofState, TOURNAMENT_META } from '../engine/tournament_engine.js';

function renderFormatSwitchBar(world, { esc, locked = false } = {}) {
  const fmt = world?.meta?.tournamentFormat === 'full' ? 'full' : 'compact';
  return `
    <div class="em-tour-format-bar">
      <span style="font-size:11px;color:#cbd5e1;font-weight:700;">大赛赛制模式：</span>
      <div style="display:flex;gap:4px;">
        <button class="em-btn ${fmt === 'compact' ? 'em-btn-gold' : ''}" style="padding:2px 8px;font-size:10.5px;" data-act="tour-set-format" data-fmt="compact" ${locked ? 'disabled title="本项杯赛已开打，将在下项大赛生效"' : ''}>⚡ 紧凑高燃</button>
        <button class="em-btn ${fmt === 'full' ? 'em-btn-gold' : ''}" style="padding:2px 8px;font-size:10.5px;" data-act="tour-set-format" data-fmt="full" ${locked ? 'disabled title="本项杯赛已开打，将在下项大赛生效"' : ''}>🏆 完整全赛制</button>
      </div>
    </div>
  `;
}

/**
 * 渲染当前激活杯赛（季后赛 / 先锋赛 / MSI / 全球总决赛 / 德杯）完整签表与观战面板
 */
export function renderActiveTournamentCard(app, world, { esc }) {
  const tour = world?.tournament;
  if (!tour) return '';
  const hasAnyPlayed = (tour.matches || []).some((m) => m.played);
  const userClub = world?.meta?.userClubTag || '';

  // 1) 小组赛积分表（S1–S12 世界赛 4 组 / S5–S12 MSI / 先锋赛循环）
  let groupsHtml = '';
  if (tour.groups && tour.groupStandings) {
    const gCards = Object.entries(tour.groupStandings).map(([gName, map]) => {
      const rows = Object.values(map).sort((a, b) => b.wins - a.wins || a.losses - b.losses);
      const cutLine = tour.type === 'WORLDS' ? 2 : 4;
      return `
        <div class="em-tour-group-box">
          <div class="em-tour-group-hdr">${esc(gName)} 组积分（前 ${cutLine} 晋级）</div>
          ${rows
            .map(
              (r, i) => `<div class="em-tour-group-row ${i < cutLine ? 'qual' : ''} ${r.tag === userClub ? 'mine' : ''}">
                <span>#${i + 1} <strong>${esc(r.tag)}</strong> <span class="em-v3-muted">${esc(r.region)}</span></span>
                <strong style="color:${i < cutLine ? '#6ee7b7' : '#cbd5e1'};">${r.wins}-${r.losses}</strong>
              </div>`
            )
            .join('')}
        </div>
      `;
    });
    groupsHtml = `<div class="em-tour-groups-grid">${gCards.join('')}</div>`;
  }

  // 2) 瑞士轮战绩表（S13–S16 全球总决赛 16 队瑞士轮）
  let swissHtml = '';
  if (tour.swissRecords) {
    const rows = Object.values(tour.swissRecords).sort((a, b) => b.wins - a.wins || a.losses - b.losses);
    swissHtml = `
      <div class="em-tour-swiss-box">
        <div class="em-tour-group-hdr">🇨🇭 瑞士轮战绩榜（第 ${tour.swissRound || 1} 轮 · 3胜晋级八强 / 3败淘汰）</div>
        <div class="em-tour-swiss-grid">
          ${rows
            .map((r) => {
              const cls = r.status === 'QUALIFIED' ? 'qual' : r.status === 'ELIMINATED' ? 'elim' : '';
              const badge = r.status === 'QUALIFIED' ? '✅ 晋级' : r.status === 'ELIMINATED' ? '❌ 淘汰' : `${r.wins}-${r.losses}`;
              return `<div class="em-tour-swiss-pill ${cls} ${r.tag === userClub ? 'mine' : ''}">
                <span><strong>${esc(r.tag)}</strong> <small>${esc(r.region)}</small></span>
                <strong>${badge}</strong>
              </div>`;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  // 3) 横向职业转播级淘汰赛签表树（当存在淘汰赛/双败/冒泡赛轮次时启用）+ 紧凑列表兜底
  const byRound = [];
  const roundMap = new Map();
  for (const m of tour.matches || []) {
    const rk = `${m.phaseKey}::${m.roundKey}`;
    if (!roundMap.has(rk)) {
      const bucket = { phaseKey: m.phaseKey, roundKey: m.roundKey, title: m.roundName.replace(/\s*#\d+$/, ''), matches: [] };
      roundMap.set(rk, bucket);
      byRound.push(bucket);
    }
    roundMap.get(rk).matches.push(m);
  }

  const knockoutBuckets = byRound.filter((b) => b.phaseKey === 'KNOCKOUT' || b.phaseKey === 'DOUBLE_ELIM' || b.phaseKey === 'GAUNTLET');
  const otherBuckets = byRound.filter((b) => b.phaseKey !== 'KNOCKOUT' && b.phaseKey !== 'DOUBLE_ELIM' && b.phaseKey !== 'GAUNTLET');

  const renderMatchActionBtns = (m) => {
    if (!m.played && m.isUserMatch) {
      return `<button class="em-btn em-btn-gold" style="padding:3px 9px;font-size:11px;font-weight:900;" data-act="tour-play-user-match" data-match-id="${esc(m.id)}">⚔️ 开战</button>`;
    }
    if (!m.played) {
      return `<button class="em-btn" style="padding:2px 7px;font-size:10.5px;" data-act="tour-sim-quick" data-match-id="${esc(m.id)}" title="一秒快速算出本场比分与MVP">⚡ 速算</button>
              <button class="em-btn em-btn-blue" style="padding:2px 7px;font-size:10.5px;font-weight:800;" data-act="tour-sim-detailed" data-match-id="${esc(m.id)}" title="逐局跑出真实比分、10人KDA与关键转折，供正文现场观赛/直播二路解说">📺 观战详报</button>`;
    }
    if (m.spectatorReport) {
      return `<button class="em-btn em-btn-blue" style="padding:2px 7px;font-size:10.5px;" data-act="tour-view-spectator" data-match-id="${esc(m.id)}">📺 看/发二路详报</button>`;
    }
    return `<span style="font-size:10.5px;color:#94a3b8;">MVP: ${esc(m.mvpIgn || '—')}</span>`;
  };

  const trophySvg = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 4h12v3a6 6 0 0 1-12 0V4Z" stroke="#f6e0a8" stroke-width="1.8" fill="rgba(212,175,99,0.22)"/><path d="M6 6H3.5a2 2 0 0 0 2 3.5H6M18 6h2.5a2 2 0 0 1-2 3.5H18M12 13v5M8.5 21h7M9.5 18h5" stroke="#d4af63" stroke-width="1.8" stroke-linecap="round"/></svg>`;

  const bracketTreeHtml = knockoutBuckets.length
    ? `<div class="em-bracket-scroll" data-scroll-id="tour-bracket">
         <div class="em-bracket-tree">
           ${knockoutBuckets
             .map(
               (grp) => `<div class="em-bracket-col">
                 <div class="em-bracket-col-hdr">${esc(grp.title)}</div>
                 ${grp.matches
                   .map((m) => {
                     const [bSc, rSc] = m.played ? String(m.scoreText || '0:0').split(':') : ['—', '—'];
                     const bWin = m.played && m.winnerTag === m.blueTag;
                     const rWin = m.played && m.winnerTag === m.redTag;
                     return `<div class="em-bracket-node ${m.isUserMatch ? 'mine' : ''}">
                       <div class="em-bracket-team-row ${bWin ? 'winner' : ''}">
                         <span>${esc(m.blueTag)}${m.blueTag === userClub ? ' ★' : ''}</span>
                         <span class="em-bracket-score">${esc(bSc)}</span>
                       </div>
                       <div class="em-bracket-team-row ${rWin ? 'winner' : ''}">
                         <span>${esc(m.redTag)}${m.redTag === userClub ? ' ★' : ''}</span>
                         <span class="em-bracket-score">${esc(rSc)}</span>
                       </div>
                       <div class="em-bracket-actions">
                         <span class="em-v3-pill" style="font-size:9.5px;padding:1px 5px;">${esc(m.bo)}</span>
                         ${renderMatchActionBtns(m)}
                       </div>
                     </div>`;
                   })
                   .join('')}
               </div>`
             )
             .join('')}
           <div class="em-bracket-podium">
             ${trophySvg}
             <div style="font-size:10.5px;color:#94a3b8;">${esc(tour.shortLabel)} 冠军</div>
             <div style="font-size:15px;font-weight:900;color:${tour.finished ? '#f6e0a8' : '#64748b'};">${tour.finished ? esc(tour.championTag) : '悬念待定'}</div>
             ${tour.finished ? `<div style="font-size:10.5px;color:#cbd5e1;">FMVP · ${esc(tour.fmvp?.ign || '—')}</div>` : ''}
           </div>
         </div>
       </div>`
    : '';

  const roundsHtml = otherBuckets
    .slice(-4)
    .map(
      (grp) => `
        <div class="em-tour-round-block">
          <div class="em-tour-round-title">${esc(grp.title)}</div>
          <div class="em-tour-match-list">
            ${grp.matches
              .map((m) => {
                const isMine = m.isUserMatch;
                const blueWin = m.played && m.winnerTag === m.blueTag;
                const redWin = m.played && m.winnerTag === m.redTag;
                return `
                  <div class="em-tour-match-card ${isMine ? 'mine' : ''} ${m.played ? 'played' : ''}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                      <div style="font-size:12.5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span class="${blueWin ? 'em-tour-winner' : ''}">${esc(m.blueTag)}</span>
                        <span style="color:#94a3b8;font-size:11px;">${m.played ? `<strong>${esc(m.scoreText)}</strong>` : 'vs'}</span>
                        <span class="${redWin ? 'em-tour-winner' : ''}">${esc(m.redTag)}</span>
                        <span class="em-v3-pill" style="font-size:10px;padding:1px 5px;">${esc(m.bo)}</span>
                        ${isMine ? `<span class="em-v3-pill gold" style="font-size:10px;padding:1px 5px;">我方</span>` : ''}
                      </div>
                      <div style="display:flex;gap:4px;flex-wrap:wrap;">
                        ${renderMatchActionBtns(m)}
                      </div>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `
    )
    .join('');

  const confettiPieces = Array.from({ length: 14 }, (_, idx) => {
    const left = Math.round(((idx + 0.5) / 14) * 96);
    const delay = ((idx * 0.37) % 2.6).toFixed(2);
    const dur = (2.6 + (idx % 4) * 0.45).toFixed(2);
    return `<span class="em-rain-confetti" style="left:${left}%;animation-delay:${delay}s;animation-duration:${dur}s;"></span>`;
  }).join('');

  const hofNow = world?.hallOfFame || {};
  const isGoldenRoadChamp = Boolean(
    tour.finished && (hofNow.goldenRoadCompleted || []).some((g) => g.year === tour.year && g.clubTag === tour.championTag)
  );

  const championBanner = tour.finished
    ? `<div class="em-golden-rain-banner">
         <div class="em-rain-layer" aria-hidden="true">${confettiPieces}</div>
         <div style="position:relative;z-index:2;display:flex;align-items:center;gap:10px;">
           <div style="flex-shrink:0;">${trophySvg}</div>
           <div style="min-width:0;flex:1;">
             <div style="font-size:14px;font-weight:900;color:#f6e0a8;">
               金色雨降落 · ${esc(tour.championTag)} 捧起 ${esc(tour.name)} 冠军奖杯！
             </div>
             <div style="font-size:11.5px;color:#e2e8f0;margin-top:3px;">
               亚军：${esc(tour.runnerUpTag || '—')} ｜ 总决赛 FMVP：<strong style="color:#f6e0a8;">${esc(tour.fmvp?.ign || '—')}</strong>
               ${isGoldenRoadChamp ? ' ｜ <strong style="color:#fde047;">👑 全年大满贯达成！</strong>' : ''}
             </div>
           </div>
         </div>
         <div style="position:relative;z-index:2;display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">
           ${
             tour.pendingChampionSkins
               ? `<button class="em-btn em-btn-gold" style="flex:1;padding:7px;font-weight:900;" data-act="tour-open-skins">✨ 定制 S 赛冠军皮肤并发给正文 AI</button>`
               : ''
           }
           <button class="em-btn em-btn-blue" style="flex:1;padding:7px;font-weight:900;" data-act="tour-complete-next">⏩ 结案进入下一赛段 →</button>
         </div>
       </div>`
    : '';

  return `
    <div class="em-v3-card em-tour-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr">
        <strong style="color:#ffd875;">🏆 ${esc(tour.name)}</strong>
        <span class="em-v3-pill ${tour.userQualified ? 'good' : 'blue'}">${tour.userQualified ? '✅ 已晋级征战中' : '📺 赛外观战 / 二路解说模式'}</span>
      </div>
      <div class="em-v3-muted" style="font-size:11px;margin-bottom:6px;line-height:1.45;">
        ${esc(tour.subFormatLabel || '')}
        ${!tour.userQualified ? '<br/>💡 你未参赛，可在下方任选一场强强对话点「📺 观战详报」模拟真实逐局进程与 10 人 KDA，发给正文 AI 演现场观赛或直播二路解说！' : ''}
      </div>
      ${renderFormatSwitchBar(world, { esc, locked: hasAnyPlayed })}
      ${championBanner}
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 8px;">
        <button class="em-btn" style="flex:1;padding:5px 8px;font-size:11px;border-color:rgba(250,204,21,0.45);color:#fde68a;" data-act="tour-send-draw">🎲 发抽签签表给正文 AI</button>
        ${
          !tour.finished
            ? `<button class="em-btn em-btn-blue" style="flex:1;padding:5px 8px;font-size:11px;font-weight:800;" data-act="tour-advance-round">⏩ 推进本轮 AI 赛程</button>`
            : ''
        }
      </div>
      ${groupsHtml}
      ${swissHtml}
      ${bracketTreeHtml}
      ${roundsHtml}
    </div>
  `;
}

/**
 * 赛程页常驻：大赛赛制偏好切换条 + 休赛期德玛西亚杯热身赛入口
 */
export function renderTournamentPreferenceBar(world, { esc }) {
  if (!world) return '';
  ensureTournamentAndHofState(world);
  const isOffseason = world.meta.splitIndex === 2 && !world.tournament;
  return `
    <div class="em-v3-card" style="margin-bottom:10px;padding:9px 11px;">
      ${renderFormatSwitchBar(world, { esc, locked: false })}
      <div class="em-v3-muted" style="font-size:10.5px;margin-top:4px;line-height:1.45;">
        ⚡ <strong>紧凑高燃</strong>：季后赛4强 / MSI4强 / 世界赛抽签8强（每季6–8场高燃BO5）；🏆 <strong>完整全赛制</strong>：6队双败季后赛+冒泡赛、S1–S12四组小组赛 / S13–S16十六队瑞士轮、S13+八队双败MSI！
      </div>
      ${
        isOffseason
          ? `<button class="em-btn em-btn-blue" style="width:100%;margin-top:7px;padding:7px;font-size:11.5px;font-weight:800;" data-act="tour-start-demacia">
               ❄️ 开启 12 月德玛西亚杯（可选新阵首秀 BO5 热身赛）
             </button>`
          : ''
      }
    </div>
  `;
}

/**
 * 联盟页新增子页：🏛️ 荣誉名人堂（历届全球大赛冠军 / FMVP / 大满贯 / 冠军皮肤 / 退役传奇殿堂）
 */
export function renderHallOfFameSubtab(app, world, { esc }) {
  const hof = world ? ensureTournamentAndHofState(world) : null;
  if (!hof) {
    return `<div class="em-v3-card"><div class="em-v3-empty">请先在「👤 个人」页开启年代沙盒，所有全球大赛冠军、FMVP、大满贯与退役传奇将永久镌刻于此！</div></div>`;
  }

  const year = world.meta.currentYear;
  const yw = hof.currentYearWinners?.[year] || {};
  const userTag = world.meta.userClubTag || '';
  const roadSteps = [
    { key: 'SPRING_PLAYOFFS', label: '春季冠军' },
    ...(world.meta.currentSeasonNum >= 15 ? [{ key: 'FIRST_STAND', label: '先锋赛' }] : []),
    ...(world.meta.currentSeasonNum >= 5 ? [{ key: 'MSI', label: 'MSI 冠军' }] : []),
    { key: 'SUMMER_PLAYOFFS', label: '夏季冠军' },
    { key: 'WORLDS', label: '全球总决赛' },
  ];

  return `
    <div class="em-v3-card" style="margin-bottom:10px;border-color:rgba(250,204,21,0.45);">
      <div class="em-v3-card-hdr">
        <strong style="color:#ffd875;">👑 ${year} 全年大满贯（Golden Road）进度</strong>
        <span class="em-v3-pill gold">已达成 ${hof.goldenRoadCompleted.length} 次</span>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:4px;">
        ${roadSteps
          .map((st) => {
            const rec = yw[st.key];
            const isMine = rec?.champion === userTag;
            return `<div class="em-tour-road-chip ${rec ? (isMine ? 'mine' : 'done') : ''}">
              <span>${esc(st.label)}</span>
              <strong>${rec ? esc(rec.champion) : '待决出'}</strong>
            </div>`;
          })
          .join('')}
      </div>
      ${
        hof.goldenRoadCompleted.length
          ? `<div style="margin-top:7px;font-size:11.5px;color:#fde68a;">
               🌟 史诗全冠王：${hof.goldenRoadCompleted.map((g) => `${g.year} ${esc(g.clubTag)} (FMVP: ${esc(g.fmvp)})`).join(' ｜ ')}
             </div>`
          : ''
      }
    </div>

    <div class="em-v3-card" style="margin-bottom:10px;">
      <div class="em-v3-card-hdr">
        <strong>🏆 历届大赛冠军与 FMVP 殿堂 (${hof.champions.length})</strong>
      </div>
      ${
        hof.champions.length
          ? `<div class="em-v3-sched-list">
              ${hof.champions
                .slice(0, 30)
                .map(
                  (c) => `<div class="em-tour-match-card ${c.isUserTeam ? 'mine' : ''}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                      <strong style="font-size:12px;color:#fff5dc;">${c.year} ${esc(c.tournamentName)}</strong>
                      <span class="em-v3-pill ${c.type === 'WORLDS' ? 'gold' : 'blue'}">${esc(TOURNAMENT_META[c.type]?.shortLabel || c.type)}</span>
                    </div>
                    <div style="font-size:11.5px;color:#cbd5e1;margin-top:3px;">
                      🏆 冠军：<strong style="color:#ffd875;">${esc(c.championTag)}</strong>（亚军 ${esc(c.runnerUpTag || '—')}）｜ FMVP：<strong>${esc(c.fmvp || '—')}</strong>
                    </div>
                  </div>`
                )
                .join('')}
            </div>`
          : `<div class="em-v3-empty">本档尚未决出大赛冠军，打完季后赛 / MSI / 全球总决赛后将永久入驻殿堂！</div>`
      }
    </div>

    ${
      hof.championSkins.length
        ? `<div class="em-v3-card" style="margin-bottom:10px;border-color:rgba(125,211,252,0.45);">
             <div class="em-v3-card-hdr"><strong style="color:#7dd3fc;">✨ 全球总决赛冠军皮肤展柜 (${hof.championSkins.length})</strong></div>
             ${hof.championSkins
               .map(
                 (s) => `<div style="margin-bottom:8px;padding:7px 9px;border-radius:6px;background:rgba(15,23,42,0.55);">
                   <div style="font-size:12px;font-weight:900;color:#ffd875;">${s.year} ${esc(s.seasonId)} · ${esc(s.clubTag)} 冠军限定皮肤</div>
                   <div style="font-size:11px;color:#e2e8f0;margin-top:3px;line-height:1.5;">
                     ${(s.skins || []).map((k) => `${ROLE_CN[k.role] || k.role} ${esc(k.ign)}【${esc(k.champName)}】`).join(' · ')}
                   </div>
                 </div>`
               )
               .join('')}
           </div>`
        : ''
    }

    <div class="em-v3-card">
      <div class="em-v3-card-hdr">
        <strong>🕊️ 退役传奇名人堂 (${hof.legends.length})</strong>
        <span class="em-v3-pill">巅峰 OVR ≥ 90 自动入驻</span>
      </div>
      ${
        hof.legends.length
          ? `<div class="em-v3-sched-list">
              ${hof.legends
                .slice(0, 24)
                .map(
                  (lg) => `<div class="em-v3-player-row">
                    <span class="em-v3-role-tag">${esc(lg.roleCn || lg.role)}</span>
                    <strong style="flex:1;color:#fff5dc;">${esc(lg.ign)} <span class="em-v3-muted">(${esc(lg.name)})</span></strong>
                    <span class="em-v3-pill gold">巅峰 ${lg.peakOvr}</span>
                    <span class="em-v3-muted">${lg.retiredYear}退役</span>
                  </div>`
                )
                .join('')}
            </div>`
          : `<div class="em-v3-empty">尚未有巅峰 90+ 传奇老将在本档跨年退役，随赛季推进传奇名宿将在此永存！</div>`
      }
    </div>
  `;
}

/**
 * 赛外观战 / 直播二路解说详报弹窗
 */
export function renderSpectatorBroadcastModal(app, { esc }) {
  const rep = app.spectatorReportModal;
  if (!rep) return '';
  return `
    <div class="em-modal-backdrop" data-act="tour-close-spectator">
      <div class="em-modal-panel" style="max-width:680px;width:94%;" onclick="event.stopPropagation()">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="font-size:15px;color:#ffd875;">📺 赛外观战 / 二路解说赛况实录</strong>
          <button class="em-btn em-btn-close-hl" style="padding:3px 9px;" data-act="tour-close-spectator">✕ 关闭</button>
        </div>
        <div style="padding:8px 10px;border-radius:7px;background:rgba(14,165,233,0.12);border:1px solid rgba(56,189,248,0.4);margin-bottom:10px;">
          <div style="font-size:13.5px;font-weight:900;color:#fff5dc;">
            ${esc(rep.tournamentName)} · ${esc(rep.roundName)}：${esc(rep.blueTag)} <span style="color:#ffd875;">${esc(rep.scoreText)}</span> ${esc(rep.redTag)}
          </div>
          <div style="font-size:11.5px;color:#cbd5e1;margin-top:3px;">
            胜者晋级：<strong style="color:#6ee7b7;">${esc(rep.winnerTag)}</strong> ｜ 系列赛 MVP：<strong>${esc(rep.seriesMvp)}</strong>
          </div>
        </div>
        <div style="max-height:360px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-bottom:10px;">
          ${(rep.games || [])
            .map(
              (g) => `<div style="padding:8px 10px;border-radius:6px;background:rgba(15,23,42,0.7);border:1px solid rgba(148,163,184,0.22);">
                <div style="font-size:12.5px;font-weight:900;color:#fde68a;">
                  第 ${g.gameNum} 局（${g.minute}m）· ${esc(g.winnerTag)} 胜 ｜ 人头 ${g.blueKills}:${g.redKills} ｜ MVP：${esc(g.mvp)}
                </div>
                <div style="font-size:11px;color:#cbd5e1;margin-top:4px;line-height:1.45;">
                  <div><strong>${esc(rep.blueTag)}</strong>：${esc(g.blueLine)}</div>
                  <div><strong>${esc(rep.redTag)}</strong>：${esc(g.redLine)}</div>
                  ${(g.highlights || []).length ? `<div style="color:#93c5fd;margin-top:3px;">⚡ ${g.highlights.map((h) => esc(h)).join(' ｜ ')}</div>` : ''}
                </div>
              </div>`
            )
            .join('')}
        </div>
        <div style="font-size:11px;color:#94a3b8;margin-bottom:8px;">
          💡 Story First：发送后仅把上述客观赛况喂给正文 AI，你在正文里可以自由演去现场观赛加油、开直播二路解说或赛后复盘！
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button class="em-btn" data-act="tour-close-spectator">关闭</button>
          <button class="em-btn em-btn-gold" style="font-weight:900;" data-act="tour-send-spectator">🚀 发送赛况给正文 AI（现场观赛 / 二路解说）</button>
        </div>
      </div>
    </div>
  `;
}

/**
 * 全球总决赛冠军皮肤定制弹窗
 */
export function renderChampionSkinsModal(app, world, { esc }) {
  if (!app.showChampionSkinsModal || !world) return '';
  const club = world.clubs?.[world.meta.userClubTag];
  const starters = ROLES.map((r) => {
    const pk = club?.roster?.[r];
    const p = world.players?.[pk];
    const defaultChamp = (p?.signatures || [])[0] || (r === 'TOP' ? '纳尔' : r === 'JUG' ? '盲僧' : r === 'MID' ? '发条魔灵' : r === 'ADC' ? '卡莎' : '锤石');
    return { role: r, ign: p?.id || `${world.meta.userClubTag}_${r}`, defaultChamp };
  });

  return `
    <div class="em-modal-backdrop" data-act="tour-close-skins">
      <div class="em-modal-panel" style="max-width:560px;width:94%;" onclick="event.stopPropagation()">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="font-size:15px;color:#ffd875;">🏆 定制 ${world.meta.currentYear} 全球总决赛冠军皮肤</strong>
          <button class="em-btn em-btn-close-hl" style="padding:3px 9px;" data-act="tour-close-skins">✕ 关闭</button>
        </div>
        <p style="font-size:12px;color:#cbd5e1;margin:0 0 10px;">
          为夺冠首发五虎挑选专属冠军皮肤英雄（将永久镌刻进「🏛️ 荣誉名人堂」并发给酒馆 AI 演绎夺冠之夜）！
        </p>
        <div style="display:flex;flex-direction:column;gap:7px;margin-bottom:12px;">
          ${starters
            .map(
              (s) => `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="em-v3-role-tag" style="min-width:44px;text-align:center;">${ROLE_CN[s.role]}</span>
                <strong style="min-width:80px;font-size:12.5px;color:#fff5dc;">${esc(s.ign)}</strong>
                <input type="text" class="em-textarea" data-skin-role="${s.role}" data-skin-ign="${esc(s.ign)}" style="flex:1;min-width:120px;padding:4px 8px;font-size:12px;" value="${esc(String(s.defaultChamp).split(':')[0])}" placeholder="输入冠军皮肤英雄名…" />
              </div>`
            )
            .join('')}
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button class="em-btn" data-act="tour-close-skins">稍后再选</button>
          <button class="em-btn em-btn-gold" style="font-weight:900;" data-act="tour-confirm-skins">🏆 封存冠军皮肤并发给正文 AI</button>
        </div>
      </div>
    </div>
  `;
}
