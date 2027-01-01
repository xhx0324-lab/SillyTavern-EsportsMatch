/**
 * V3.1 独立商店视图模块（从 app_shell.js 抽离，PC 三栏 + 手机双 Tab 吸底条 + S1–S16 零断链合成树）
 */

import { isFeatsQuestUnlocked } from '../engine/sim_engine.js';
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

export function renderShopModalView(app, { esc }) {
  const sim = app.sim;
  if (!sim) return '';
  const seasonNum = sim.mechanics?.seasonNum || 15;
  const protag = sim.teams[sim.userSide].players.find((p) => p.isProtagonist) || sim.teams[sim.userSide].players[0];
  const allSeasonItems = getSeasonShopItems(seasonNum);
  const invIds = sim.shop?.inventoryIds || [];
  const gold = sim.shop?.unspentGold ?? 0;
  const invEval = evaluateInventoryCombatState(invIds);
  const hasFlashSpell = sim.shop?.hasFlash !== false;
  const invState = { ...invEval.flags, hasFlash: hasFlashSpell, flashReady: hasFlashSpell && sim.shop?.flashReady !== false };
  const q = (app.shopSearchQuery || '').trim().toLowerCase();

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
    if (app.shopCategory !== 'ALL') {
      if (!(it.cats || []).includes(app.shopCategory)) return false;
    }
    if (app.shopStatFilter !== 'ALL') {
      if (!(it.stats || []).includes(app.shopStatFilter)) return false;
    }
    return true;
  });

  const featsUnlocked = isFeatsQuestUnlocked(sim);
  const ownedMythicId = invIds.find((id) => isItemMythicInSeason(SHOP_ITEMS_BY_ID[String(id)], seasonNum));
  const selectedItem =
    (app.shopSelectedItemId && seasonItemIdSet.has(String(app.shopSelectedItemId)) ? SHOP_ITEMS_BY_ID[String(app.shopSelectedItemId)] : null) ||
    filtered[0] ||
    allSeasonItems[0];
  const selCostInfo = selectedItem ? calcEffectiveItemCost(selectedItem, invIds, seasonNum) : { cost: 0, consumedIndices: [] };
  const selFeatsLocked = Boolean(selectedItem?.requiresFeatsQuest && !featsUnlocked);
  const selMythicLocked = Boolean(selectedItem && isItemMythicInSeason(selectedItem, seasonNum) && ownedMythicId);
  const canBuySel = selectedItem && !selFeatsLocked && !selMythicLocked && gold >= selCostInfo.cost && (invIds.length < 6 || selCostInfo.consumedIndices.length > 0);

  // 递归渲染 1:1 LOL 树状合成图（严格按当前赛季展开，绝不出现老赛季买不了的幽灵小件！）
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
    const isBagSel = app.shopSelectedBagSlot === idx;
    return `<button class="em-bag-slot filled ${isBagSel ? 'bag-selected' : ''}" data-act="shop-bag-select" data-slot="${idx}" data-item-id="${esc(it.id)}" title="点击选中 ${esc(it.name)}（可查看升级路线或在右侧出售）">
      <img src="${esc(getItemIconUrl(it))}" />
      ${isBagSel ? '<span class="em-bag-sell-tag" style="background:#0ac8f9;color:#02101d;">已选</span>' : ''}
    </button>`;
  }).join('');
  const selectedBagItem = app.shopSelectedBagSlot !== null && invIds[app.shopSelectedBagSlot]
    ? SHOP_ITEMS_BY_ID[String(invIds[app.shopSelectedBagSlot])]
    : null;

  return `
    <div class="em-shop-overlay">
      <div class="em-shop-header">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="color:#ffd875;font-size:14px;">🛒 ${esc(eraLabel)} (${allSeasonItems.length}件)</strong>
          <span style="font-size:11.5px;color:#7ce6ff;">${esc(protag?.fullName || '')} · ${esc(protag?.champName || '')}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <input type="text" id="em-shop-search" class="em-textarea" style="width:140px;padding:4px 8px;font-size:11.5px;" value="${esc(app.shopSearchQuery)}" placeholder="🔍 搜索装备名..." />
          <button class="em-btn ${sim.shop?.autoBuyEnabled ? 'em-btn-gold' : ''}" style="padding:4px 8px;font-size:11px;font-weight:800;" data-act="toggle-auto-buy" title="开启后每波结算自动按当前英雄与版本由 AI 帮你智能出装，不用自己挑装备">${sim.shop?.autoBuyEnabled ? '🤖 自动出装：开' : '🤖 自动出装：关'}</button>
          <button class="em-btn em-btn-blue" style="padding:4px 8px;font-size:11px;font-weight:800;" data-act="shop-autobuy" title="立即按当前英雄与版本补齐最优推荐装备">⚡ 一键补装</button>
          <span style="font-size:13px;font-weight:900;color:#ffd875;padding:3px 10px;border-radius:4px;background:rgba(200,170,110,0.18);border:1px solid #dfc184;">💰 ${gold} G</span>
          <button class="em-btn em-btn-close-hl" style="padding:4px 10px;font-size:11px;" data-act="toggle-shop">✕ 关闭</button>
        </div>
      </div>

      <div class="em-shop-mobile-tabs">
        <button class="em-btn ${app.shopMobileTab !== 'DETAIL' ? 'em-btn-gold' : ''}" data-act="shop-mobile-tab" data-tab="CATALOG">🛒 装备目录 (${filtered.length})</button>
        <button class="em-btn ${app.shopMobileTab === 'DETAIL' ? 'em-btn-gold' : ''}" data-act="shop-mobile-tab" data-tab="DETAIL">🌳 合成树与背包 (${invIds.length}/6)</button>
      </div>

      <div class="em-shop-cat-row">
        ${SHOP_CATEGORIES.map((c) => `<button class="em-btn ${app.shopCategory === c.id ? 'em-btn-gold' : ''}" style="padding:3px 9px;font-size:11px;flex-shrink:0;" data-act="shop-cat" data-cat="${esc(c.id)}">${esc(c.label)}</button>`).join('')}
      </div>

      <div class="em-shop-body-3col" data-mobile-tab="${app.shopMobileTab === 'DETAIL' ? 'DETAIL' : 'CATALOG'}">
        <div class="em-shop-stat-col">
          ${SHOP_STAT_FILTERS.map((f) => `<button class="em-stat-pill ${app.shopStatFilter === f.id ? 'active' : ''}" data-act="shop-stat" data-stat="${esc(f.id)}">${esc(f.label)}</button>`).join('')}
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
                    ? `<button class="em-btn" style="width:100%;margin-top:6px;padding:6px;border-color:#ef4444;color:#fca5a5;font-weight:800;" data-act="shop-sell" data-slot="${app.shopSelectedBagSlot}">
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
            <div style="margin-top:7px;padding:6px 8px;border-radius:5px;background:rgba(15,23,42,0.55);border:1px solid rgba(250,204,21,0.25);">
              <div style="font-size:10.5px;color:#fde68a;font-weight:800;margin-bottom:4px;">👁️ 免费独立饰品格（0G · 不占装备格 · 防抓不再硬吃真眼税）：</div>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                <button class="em-btn ${(sim.shop?.trinket || 'YELLOW_WARD') === 'YELLOW_WARD' ? 'em-btn-gold' : ''}" style="flex:1;padding:3px 6px;font-size:10.5px;" data-act="shop-set-trinket" data-trinket="YELLOW_WARD" title="免费假眼：稳保对线河道视野，没钱买真眼也不会轻易被抓">🟡 假眼</button>
                <button class="em-btn ${sim.shop?.trinket === 'ORACLE_LENS' ? 'em-btn-gold' : ''}" style="flex:1;padding:3px 6px;font-size:10.5px;" data-act="shop-set-trinket" data-trinket="ORACLE_LENS" title="免费扫描：排空龙坑与河道视野，抢先手">🔴 扫描</button>
                <button class="em-btn ${sim.shop?.trinket === 'FARSIGHT' ? 'em-btn-gold' : ''}" style="flex:1;padding:3px 6px;font-size:10.5px;" data-act="shop-set-trinket" data-trinket="FARSIGHT" title="免费蓝眼：中后期远距离照草防脸探">🔵 蓝眼</button>
              </div>
            </div>
            <div style="font-size:10.5px;color:#b2bfd0;display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
              <span style="color:${invState.hasControlWard ? '#6ee7b7' : '#fde68a'};">${invState.hasControlWard ? '👁️ 已带真眼（主动抢视野加分）' : `👁️ 免费饰品护航（${sim.shop?.trinket === 'ORACLE_LENS' ? '🔴扫描' : sim.shop?.trinket === 'FARSIGHT' ? '🔵蓝眼' : '🟡假眼'}）`}</span>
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
