/**
 * SillyTavern 原生第三方扩展入口 (index.js)
 * 安装路径：SillyTavern/data/<用户目录>/extensions/SillyTavern-EsportsMatch/
 * 或 public/scripts/extensions/third-party/SillyTavern-EsportsMatch/
 */

import { EsportsMatchApp } from './ui/app_shell.js';
import { setShopItemsCatalog } from './engine/shop_data.js';

// 暴露当前宿主真实扩展音乐目录 URL，供状态栏小喇叭播放器在 TauriTavern / SillyTavern 下精准读取
try {
  window.ESPORTS_MATCH_MUSIC_BASE = new URL('./assets/music/worlds/', import.meta.url).href;
} catch (_) {}

let appInstance = null;
let bootPromise = null;

async function loadJson(relPath) {
  const url = new URL(relPath, import.meta.url);
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`[EsportsMatch] 加载 ${relPath} 失败: HTTP ${resp.status}`);
  return await resp.json();
}

export async function bootEsportsMatch({ autoOpen = false } = {}) {
  if (appInstance) {
    if (autoOpen) appInstance.open();
    return appInstance;
  }
  if (bootPromise) {
    const inst = await bootPromise;
    if (autoOpen) inst?.open();
    return inst;
  }
  bootPromise = (async () => {

  const [seasons, champions, seasonMeta, highlightIndex, esportsDb, shopCatalog, eraMilestones, rookieClasses, clubThemes, regionalEraClubs, personAvatars, seasonLore] = await Promise.all([
    loadJson('./data/seasons.json'),
    loadJson('./data/champions.json'),
    loadJson('./data/season_meta.json').catch(() => ({})),
    loadJson('./data/highlight_videos.json').catch(() => ({})),
    loadJson('./data/esports_db.json').catch(() => ({ people: {}, clubs: {} })),
    loadJson('./data/shop_items.json').catch(() => ({ items: [] })),
    loadJson('./data/era_milestones.json').catch(() => ({ seasons: {} })),
    loadJson('./data/rookie_classes.json').catch(() => ({ classes: {} })),
    loadJson('./data/club_themes.json').catch(() => ({ themes: {}, eraLineages: {}, aliases: {} })),
    loadJson('./data/regional_era_clubs.json').catch(() => ({ seasons: {} })),
    loadJson('./data/person_avatars.json').catch(() => ({ avatars: {} })),
    loadJson('./data/season_lore.json').catch(() => ({ seasons: {} })),
  ]);
  if (Array.isArray(shopCatalog?.items) && shopCatalog.items.length) {
    setShopItemsCatalog(shopCatalog.items);
  }

  appInstance = new EsportsMatchApp({
    seasons,
    champions,
    seasonMeta,
    highlightIndex,
    esportsDb,
    eraMilestones,
    rookieClasses,
    clubThemes,
    regionalEraClubs,
    personAvatars,
    seasonLore,
    mountRoot: document.body,
  });
  appInstance.mount();
  appInstance.initLiveDbAutoInjection();
  if (typeof window !== 'undefined') {
    window.ESPORTS_MATCH_DB = esportsDb;
    window.ESPORTS_MATCH_SEASONS = seasons;
    window.ESPORTS_MATCH_CLUB_THEMES = clubThemes;
    window.ESPORTS_MATCH_APP = appInstance;
    window.ESPORTS_MATCH_API = {
      app: appInstance,
      esportsDb,
      seasons,
      syncWorldFromOpeningSetup: (payload) => appInstance.syncWorldFromOpeningSetup(payload),
    };
  }

  // 挂载到 SillyTavern 扩展菜单
  const extMenu = document.querySelector('#extensionsMenu');
  if (extMenu && !document.querySelector('#em-ext-menu-item')) {
    const item = document.createElement('div');
    item.id = 'em-ext-menu-item';
    item.className = 'list-group-item flex-container flexGap5 interactable';
    item.innerHTML = `<i class="fa-solid fa-trophy"></i><span>电竞之路 V3.0 · 三身份终端与赛场模拟器 (S1–S16)</span>`;
    item.addEventListener('click', () => appInstance.open());
    extMenu.appendChild(item);
  }

  // 注册 /match 斜杠命令
  const stCtx = window.SillyTavern?.getContext?.();
  if (stCtx?.SlashCommandParser && stCtx?.SlashCommand) {
    try {
      stCtx.SlashCommandParser.addCommandObject(
        stCtx.SlashCommand.fromProps({
          name: 'match',
          callback: () => {
            appInstance.open();
            return '';
          },
          helpString: '打开《电竞之路》赛场 BP 与半自动比赛模拟器',
        })
      );
    } catch (_) {}
  }

  if (autoOpen) appInstance.open();
  return appInstance;
  })().catch((err) => {
    bootPromise = null;
    throw err;
  });
  return bootPromise;
}

export function disposeEsportsMatch() {
  bootPromise = null;
  if (appInstance) {
    appInstance.dispose();
    appInstance = null;
  }
  if (typeof window !== 'undefined') {
    window.ESPORTS_MATCH_APP = null;
    window.ESPORTS_MATCH_API = null;
    window.ESPORTS_MATCH_DB = null;
    window.ESPORTS_MATCH_SEASONS = null;
    window.ESPORTS_MATCH_CLUB_THEMES = null;
  }
  document.querySelector('#em-ext-menu-item')?.remove();
}

if (typeof window !== 'undefined' && !window.__ESPORTS_MATCH_SKIP_AUTOBOOT) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bootEsportsMatch().catch(console.error));
  } else {
    bootEsportsMatch().catch(console.error);
  }
}
