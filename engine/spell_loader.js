/**
 * Riot Data Dragon 真实英雄 Q/W/E/R 官方技能名与官方技能图标加载器
 * 运行时按需并发拉取本场 10 位英雄的完整技能数据（带内存缓存，离线自动兜底）
 */

import { applyLegacySpellOverride } from './legacy_spells.js';

const DDRAGON_VER = '16.11.1';
const CHAMP_DETAIL_URL = (id) => `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VER}/data/zh_CN/champion/${encodeURIComponent(id)}.json`;
const SPELL_ICON_URL = (file) => `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VER}/img/spell/${file}`;
const FALLBACK_FLASH = `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VER}/img/spell/SummonerFlash.png`;

const spellCache = new Map();
const inflightFetches = new Map();

export async function fetchChampionSpells(champId) {
  if (!champId) return getFallbackSpells();
  if (spellCache.has(champId)) return spellCache.get(champId);
  if (typeof fetch !== 'function') return getFallbackSpells();
  if (inflightFetches.has(champId)) return inflightFetches.get(champId);

  const req = (async () => {
    let ctrl = null;
    let tid = null;
    try {
      if (typeof AbortController !== 'undefined') {
        ctrl = new AbortController();
        tid = setTimeout(() => ctrl.abort(), 5000);
      }
      const resp = await fetch(CHAMP_DETAIL_URL(champId), ctrl ? { signal: ctrl.signal } : undefined);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      const raw = json?.data?.[champId]?.spells || [];
      const keys = ['Q', 'W', 'E', 'R'];
      const parsed = raw.slice(0, 4).map((sp, i) => ({
        key: keys[i],
        name: sp.name || `${keys[i]}技能`,
        icon: sp.image?.full ? SPELL_ICON_URL(sp.image.full) : FALLBACK_FLASH,
      }));
      if (parsed.length === 4) {
        spellCache.set(champId, parsed);
        return parsed;
      }
    } catch (_) {
      // 网络抖动失败时不写入永久缓存，允许后续重试
    } finally {
      if (tid) clearTimeout(tid);
      inflightFetches.delete(champId);
    }
    return getFallbackSpells();
  })();
  inflightFetches.set(champId, req);
  return req;
}

export async function preloadMatchSpells(champIds = [], seasonNum = 16) {
  const unique = [...new Set(champIds.filter(Boolean))];
  const entries = await Promise.all(
    unique.map(async (id) => {
      const raw = await fetchChampionSpells(id);
      return [id, applyLegacySpellOverride(id, raw, seasonNum)];
    })
  );
  return Object.fromEntries(entries);
}

export function getCachedChampionSpells(champId, seasonNum = 16) {
  const raw = spellCache.get(champId) || getFallbackSpells();
  return applyLegacySpellOverride(champId, raw, seasonNum);
}

function getFallbackSpells() {
  return [
    { key: 'Q', name: '主力技能', icon: FALLBACK_FLASH },
    { key: 'W', name: '位移/强化', icon: FALLBACK_FLASH },
    { key: 'E', name: '控制技能', icon: FALLBACK_FLASH },
    { key: 'R', name: '终极技能', icon: FALLBACK_FLASH },
  ];
}
