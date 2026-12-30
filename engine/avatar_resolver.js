/**
 * V3.0 真实电竞人物头像解析器（BP 界面 / 观战面板 / 社交关系网 / 联盟资料库 / 双帅对位通用）
 * 优先级：
 * 1. 用户自定义上传头像（localStorage: em_v3_custom_avatars_v1）
 * 2. 腾讯 LPL / 全球总决赛官方真实人物高清头像库（data/person_avatars.json，已收录 842 位真选手/教练/解说/主持）
 * 3. 精致暗金战队配色首字徽章兜底（且图片加载失败 onerror 自动平滑降级，绝不出现裂图！）
 */

const CUSTOM_AVATAR_LS_KEY = 'em_v3_custom_avatars_v1';
let _customAvatarCache = null;

function normKey(s) {
  return String(s || '').trim().toLowerCase().replace(/[\s._\-·'’]/g, '');
}

export function loadCustomAvatars() {
  if (_customAvatarCache) return _customAvatarCache;
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CUSTOM_AVATAR_LS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    _customAvatarCache = parsed && typeof parsed === 'object' ? parsed : {};
    return _customAvatarCache;
  } catch (_) {
    return {};
  }
}

export function saveCustomAvatar(personKey, dataUrl) {
  if (typeof localStorage === 'undefined' || !personKey) return false;
  try {
    const map = { ...loadCustomAvatars() };
    const k = String(personKey).trim().toLowerCase();
    if (dataUrl) {
      const s = String(dataUrl).trim();
      if (s.length > 1500000 || !resolveAvatarHref(s)) return false;
      map[k] = s;
    } else {
      delete map[k];
    }
    localStorage.setItem(CUSTOM_AVATAR_LS_KEY, JSON.stringify(map));
    _customAvatarCache = map;
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * 构建带快速别名索引的头像查找器
 */
export function buildAvatarIndex(personAvatarsBundle = null, esportsDb = null) {
  const exact = new Map();
  const norm = new Map();
  const rawMap = personAvatarsBundle?.avatars || {};
  for (const [k, url] of Object.entries(rawMap)) {
    if (!url) continue;
    const lo = String(k).trim().toLowerCase();
    exact.set(lo, url);
    const nk = normKey(k);
    if (nk.length >= 2) norm.set(nk, url);
    const p = esportsDb?.people?.[k];
    if (p) {
      for (const alias of [p.id, p.name, ...(p.aliases || [])]) {
        if (!alias) continue;
        const alo = String(alias).trim().toLowerCase();
        if (!exact.has(alo)) exact.set(alo, url);
        const ank = normKey(alias);
        if (ank.length >= 2 && !norm.has(ank)) norm.set(ank, url);
      }
    }
  }
  return { exact, norm };
}

function resolveAvatarHref(rawUrl) {
  if (!rawUrl) return null;
  const s = String(rawUrl).trim();
  if (s.startsWith('local:')) {
    const rel = s.slice('local:'.length).replace(/^\/+/, '');
    if (!rel || rel.includes('..') || rel.includes('\\')) return null;
    try {
      return new URL(`../assets/em/${rel}`, import.meta.url).href;
    } catch (_) {
      return `./assets/em/${rel}`;
    }
  }
  if (/^data:image\/svg/i.test(s)) return null;
  if (/^(?:https?:\/\/|data:image\/(?:png|jpe?g|webp|gif|avif);|\.?\/)/i.test(s)) return s;
  return null;
}

/**
 * 解析人物真实头像 URL（若无则返回 null，由渲染层使用精致徽章兜底）
 */
export function resolvePersonAvatarUrl(candidates, avatarIndex = null) {
  const list = Array.isArray(candidates) ? candidates : [candidates];
  const custom = loadCustomAvatars();
  for (const c of list) {
    if (!c) continue;
    const lo = String(c).trim().toLowerCase();
    if (custom[lo]) return resolveAvatarHref(custom[lo]);
    const nk = normKey(c);
    if (custom[nk]) return resolveAvatarHref(custom[nk]);
  }
  if (!avatarIndex) return null;
  for (const c of list) {
    if (!c) continue;
    const lo = String(c).trim().toLowerCase();
    if (avatarIndex.exact?.has(lo)) return resolveAvatarHref(avatarIndex.exact.get(lo));
  }
  for (const c of list) {
    if (!c) continue;
    const nk = normKey(c);
    if (nk.length >= 2 && avatarIndex.norm?.has(nk)) return resolveAvatarHref(avatarIndex.norm.get(nk));
  }
  return null;
}

function escAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeAccentColor(val) {
  const s = String(val || '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
  if (/^var\(--[a-zA-Z0-9_-]+(?:,\s*#[0-9a-fA-F]{3,8})?\)$/.test(s)) return s;
  return '#c8aa6e';
}

/**
 * 渲染统一真实人物头像（圆形高清肖像 + 自动 onerror 降级为首字徽章，永不裂图！）
 */
export function renderPersonAvatarHtml({
  name = '',
  aliases = [],
  avatarIndex = null,
  size = 38,
  accentColor = '#c8aa6e',
  extraClass = '',
  title = '',
} = {}) {
  const url = resolvePersonAvatarUrl([name, ...aliases], avatarIndex);
  const label = String(name || aliases[0] || '?').replace(/^(?:RNG|BLG|TES|EDG|IG|JDG|T1|SKT|GEN|DK|AL|WBG|LNG|FPX|WE|OMG|LGD)\s+/i, '').trim();
  const abbr = label.slice(0, /[\u4e00-\u9fa5]/.test(label[0] || '') ? 1 : 2).toUpperCase() || '?';
  const safeAccent = sanitizeAccentColor(accentColor);
  const safeSize = Math.max(16, Math.min(128, Math.round(Number(size) || 38)));
  const styleSize = `width:${safeSize}px;height:${safeSize}px;border-color:${safeAccent};`;
  const safeExtraClass = escAttr(String(extraClass || '').replace(/[^a-zA-Z0-9_\-\s]/g, ''));
  if (url) {
    return `<span class="em-person-avatar em-person-avatar-zoomable ${safeExtraClass}" style="${styleSize}" data-avatar-zoom-url="${escAttr(url)}" data-avatar-zoom-name="${escAttr(name || label)}" title="${escAttr((title || name || label) + '（点击放大头像）')}">
      <img src="${escAttr(url)}" alt="${escAttr(label)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';" />
      <span class="em-person-avatar-fb" style="display:none;color:${safeAccent};">${escAttr(abbr)}</span>
    </span>`;
  }
  return `<span class="em-person-avatar ${safeExtraClass}" style="${styleSize}" title="${escAttr(title || name)}">
    <span class="em-person-avatar-fb" style="display:flex;color:${safeAccent};">${escAttr(abbr)}</span>
  </span>`;
}
