/**
 * V3.1 独立 BP 棋盘与赛前符文整备模块（从 app_shell.js 抽离，PC 三栏 + 手机端顶部蓝5红5头像紧凑条）
 */

import { ROLES, ROLE_CN, resolveSeasonMechanics } from '../engine/match_rules.js';
import { getCurrentBpStep, getUnavailableChampIds } from '../engine/bp_engine.js';
import { detectTeamCombos } from '../engine/tactics_engine.js';
import { resolveProtagonistProficiency } from '../engine/champion_alias.js';
import {
  SUMMONER_SPELLS,
  RUNE_TREES,
  STAT_SHARDS,
  CLASSIC_RUNE_SLOTS,
  CLASSIC_KEYSTONES,
  formatLoadoutSummary,
} from '../engine/loadout_data.js';
import { renderPersonAvatarHtml } from '../engine/avatar_resolver.js';

export function renderBpThreeColView(app, { esc, SPLASH_CDN }) {
  const bp = app.bp;
  if (!bp) return '';
  const step = getCurrentBpStep(bp);
  const mech = resolveSeasonMechanics(app.config.seasonId, app.config.date);
  const spellIcon = (id) => SUMMONER_SPELLS.find((s) => s.id === id)?.icon || SUMMONER_SPELLS[0].icon;

  // 手机竖屏专属：顶部一条超紧凑「蓝 5 vs 红 5 头像进度条」，一眼看清 10 个位置选了谁、当前轮到谁
  const renderMobileStripSide = (side) => {
    const isRed = side === 'RED';
    const picks = bp.picks[side] || [];
    const nextIdx = picks.findIndex((x) => !x.champId);
    return `
      <div class="em-bp-mstrip-side ${isRed ? 'red' : 'blue'}">
        <span class="em-bp-mstrip-tag">${esc(isRed ? app.config.redTeamTag : app.config.blueTeamTag)}</span>
        <div class="em-bp-mstrip-slots">
          ${picks
            .map((slot, idx) => {
              const c = slot.champId ? app.championsById[slot.champId] : null;
              const isTurn = step && step.type === 'PICK' && step.side === side && idx === nextIdx;
              const isSel = side === bp.userSide && app.activeLoadoutRole === slot.role && bp.finished;
              return `<div class="em-bp-mstrip-slot ${isTurn ? 'active-turn' : ''} ${isSel ? 'selected' : ''}" data-act="select-prep-role" data-side="${side}" data-role="${slot.role}" title="[${ROLE_CN[slot.role]}] ${esc(slot.player.ign)} · ${c ? esc(c.name) : '待选'}">
                ${c ? `<img src="${esc(c.icon)}" alt="${esc(c.name)}" />` : `<span>${ROLE_CN[slot.role][0]}</span>`}
              </div>`;
            })
            .join('')}
        </div>
      </div>
    `;
  };

  const turnText = bp.finished
    ? '✅ BP 完成 · 请检查下方 D/F 技能与符文后开打'
    : step
      ? `${step.side === 'BLUE' ? '🟦 蓝方' : '🟥 红方'} · ${step.type === 'BAN' ? '禁用 Ban' : '选用 Pick'}（${esc(step.phase || '')}）`
      : 'BP 进行中';

  const mobileStripHtml = `
    <div class="em-bp-mobile-strip">
      <div class="em-bp-mstrip-turn">
        <span style="font-weight:900;color:#ffd875;font-size:11.5px;">${turnText}</span>
        <button class="em-btn" style="padding:2px 7px;font-size:10.5px;" data-act="toggle-mobile-bp-rosters">${app.showMobileBpRosters ? '▲ 收起双方详情' : '👥 看10人详情'}</button>
      </div>
      <div class="em-bp-mstrip-row">
        ${renderMobileStripSide('BLUE')}
        ${renderMobileStripSide('RED')}
      </div>
    </div>
  `;

  const renderRosterCol = (side) => {
    const isRed = side === 'RED';
    const picks = bp.picks[side];
    const coach = app.bpCoaches?.[side];
    const coachHtml = coach
      ? `<div style="padding:4px 8px;margin-bottom:4px;border-radius:4px;border:1px solid ${isRed ? 'rgba(232,64,87,0.45)' : 'rgba(10,200,249,0.45)'};background:rgba(5,12,24,0.82);font-size:11px;display:flex;justify-content:space-between;align-items:center;gap:6px;">
           <span style="display:inline-flex;align-items:center;gap:6px;color:${isRed ? '#ff99a8' : '#7ce6ff'};font-weight:800;min-width:0;">${renderPersonAvatarHtml({ name: coach.id || coach.name, aliases: [coach.name], avatarIndex: app.avatarIndex, size: 24, accentColor: isRed ? '#e84057' : '#0ac8f9' })}<span>${esc(coach.name)}</span></span>
           <span style="color:#dfc184;font-size:10.5px;flex-shrink:0;">BP ${coach.coachStats?.draft ?? 82} · 运营 ${coach.coachStats?.macro ?? 82}</span>
         </div>`
      : '';
    return `
      <div class="em-roster-col ${app.showMobileBpRosters ? 'mobile-expanded' : ''}">
        ${coachHtml}
        ${picks
          .map((slot, idx) => {
            const c = slot.champId ? app.championsById[slot.champId] : null;
            const lo = app.loadouts[side]?.[slot.role];
            const ks = app.getKeystoneMeta(lo, mech.seasonNum);
            const isTurn = step && step.type === 'PICK' && step.side === side && !slot.champId && picks.findIndex((x) => !x.champId) === idx;
            const isSelected = side === bp.userSide && app.activeLoadoutRole === slot.role && bp.finished;
            const isSwapSrc = app.swapSelection && app.swapSelection.side === side && app.swapSelection.role === slot.role;
            const bgStyle = c ? `background-image:url('${SPLASH_CDN}${encodeURIComponent(c.id)}_0.jpg')` : '';
            const playerAv = renderPersonAvatarHtml({
              name: slot.player.ign,
              aliases: [slot.player.fullName],
              avatarIndex: app.avatarIndex,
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
                    ${c ? renderPersonAvatarHtml({ name: slot.player.ign, avatarIndex: app.avatarIndex, size: 20, accentColor: isRed ? '#e84057' : '#0ac8f9' }) : ''}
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

  const centerHtml = bp.finished
    ? renderRunePrepCenterView(app, mech, { esc })
    : renderChampPoolCenterView(app, { esc });

  return `
    ${mobileStripHtml}
    <div class="em-three-col">
      ${renderRosterCol('BLUE')}
      <div class="em-center-stage">${centerHtml}</div>
      ${renderRosterCol('RED')}
    </div>
  `;
}

export function renderChampPoolCenterView(app, { esc }) {
  const bp = app.bp;
  const used = getUnavailableChampIds(bp);
  const fearlessSet = new Set(bp.fearless ? bp.fearlessLocked : []);
  const opInfo = app.getActiveOpInfo();
  const opSet = new Set(opInfo.opChampIds);
  const t1Set = new Set(opInfo.t1ChampIds || []);
  const t3Set = new Set(opInfo.t3ChampIds || []);
  const myCombos = detectTeamCombos(bp.picks[bp.userSide]);
  const q = app.searchQuery.trim().toLowerCase();
  const maxSeason = bp.seasonNum || 16;
  const eraPool = app.champions.filter((c) => (Number(c.releaseSeason) || 1) <= maxSeason);
  const filtered = eraPool.filter((c) => {
    if (app.roleFilter !== 'ALL' && !c.roles.includes(app.roleFilter)) return false;
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q) || (c.aliases || []).some((a) => a.toLowerCase().includes(q));
  });

  return `
    <div class="em-bp-toolbar" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
      <div class="em-bp-role-strip" style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
        ${['ALL', ...ROLES].map((r) => `<button class="em-btn ${app.roleFilter === r ? 'em-btn-blue' : ''}" style="flex-shrink:0;" data-act="bp-role" data-role="${r}">${r === 'ALL' ? '全部' : ROLE_CN[r]}</button>`).join('')}
        <span style="font-size:11px;color:#8d9aab;margin-left:4px;white-space:nowrap;">S${maxSeason} · ${esc(opInfo.splitLabel)} · ${eraPool.length}英雄</span>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button class="em-btn" data-act="bp-undo" ${bp.history.length ? '' : 'disabled'}>↩ 撤销</button>
        <button class="em-btn" data-act="bp-ai-step">🤖 AI 帮选</button>
        <button class="em-btn em-btn-gold" data-act="bp-auto-finish">⚡ 一键 BP</button>
      </div>
    </div>
    <input type="text" id="em-champ-search" class="em-textarea" style="padding:6px 10px;margin-bottom:8px;" value="${esc(app.searchQuery)}" placeholder="搜索英雄名或绰号（如：青钢影、沙皇、小炮、瞎子）" />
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
            app.ctx.signatureProfMap,
            app.championAliasIndex,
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

export function renderRunePrepCenterView(app, mech, { esc }) {
  const userSide = app.bp.userSide;
  const activeRole = app.activeLoadoutRole || app.config.userRole;
  const picks = app.bp.picks[userSide];
  const activeSlot = picks.find((s) => s.role === activeRole) || picks[0];
  const lo = app.loadouts[userSide][activeRole];

  const autoConfirmBar = app.bpAutoPendingConfirm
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
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
      <div>
        <span style="font-size:15px;font-weight:900;color:#dfc184;">✦ 赛前整备</span>
        <span style="font-size:11.5px;color:#8d9aab;margin-left:8px;">${mech.seasonNum >= 8 ? `${mech.seasonId} 符文重铸 · 五系主副符文 + 独立三行属性碎片` : `${mech.seasonId} 经典天赋基石 + 老版符文页镶嵌`}</span>
      </div>
      <div style="display:flex;gap:6px;">
        ${app.bpSnapshotBeforeAuto && !app.bpAutoPendingConfirm ? `<button class="em-btn" data-act="bp-auto-revert">↩️ 回退 BP</button>` : ''}
        <button class="em-btn" data-act="reset-loadout">恢复推荐</button>
      </div>
    </div>
    <div class="em-prep-players">
      ${picks
        .map((s) => {
          const c = app.championsById[s.champId];
          const sLo = app.loadouts[userSide][s.role];
          const ks = app.getKeystoneMeta(sLo, mech.seasonNum);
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
          const activeSlotKey = app.activeSpellSlot === 'D' ? 'D' : 'F';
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
        <span style="font-size:11px;color:#9ba7b8;flex-shrink:0;">点选填入 <strong>${app.activeSpellSlot === 'D' ? 'D' : 'F'} 键</strong>：</span>
        ${SUMMONER_SPELLS.map((sp) => {
          const isD = lo.spellD === sp.id;
          const isF = lo.spellF === sp.id;
          return `<button class="em-btn ${isD || isF ? 'em-btn-gold' : ''}" style="padding:3px 7px;display:inline-flex;align-items:center;gap:4px;flex-shrink:0;font-size:11px;" data-act="set-spell" data-spell="${esc(sp.id)}"><img src="${esc(sp.icon)}" style="width:16px;height:16px;" />${esc(sp.name)}${isD ? '<small style="color:#ffd875;">(D)</small>' : isF ? '<small style="color:#7ce6ff;">(F)</small>' : ''}</button>`;
        }).join('')}
      </div>
    </div>
  `;

  if (mech.seasonNum < 8 || lo.mode === 'CLASSIC') {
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

  const pTree = RUNE_TREES[lo.primaryTree] || RUNE_TREES.Precision;
  const sTree = RUNE_TREES[lo.secondaryTree] || RUNE_TREES.Resolve;
  const ks = app.getKeystoneMeta(lo, mech.seasonNum);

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
