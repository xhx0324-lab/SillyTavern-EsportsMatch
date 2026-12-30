/**
 * V3.0 全俱乐部年份感知队标 & 终端主题皮肤解析器
 * - 自动按【俱乐部名 + 当前年份】识别历史前身与换标（如 SKT 2013–2019 -> T1 2020+、ROX -> HLE、SSW/SSG -> GEN、Snake -> LNG、SN -> WBG、RW -> AL、IM -> BLG、TOP -> TES、V5 -> NIP、AF -> KDF -> DNF 等）
 * - 支持全 108+ 支俱乐部深色电竞高可读主题皮肤与手动锁定偏好
 */

export function normalizeClubThemeKey(rawTag, bundle) {
  const up = String(rawTag || '').trim().toUpperCase();
  if (!up) return 'DEFAULT';
  if (bundle?.aliases?.[up]) return bundle.aliases[up];
  // 兼容 "BLG (LPL)" 或 "SKT T1" 等写法
  const firstToken = up.split(/[\s/｜|（(]+/)[0];
  if (bundle?.aliases?.[firstToken]) return bundle.aliases[firstToken];
  if (bundle?.themes?.[up]) return up;
  if (bundle?.themes?.[firstToken]) return firstToken;
  return up;
}

/**
 * 根据俱乐部与当前年份解析该年代对应的真实俱乐部代码（处理前身与换标！）
 */
export function resolveClubEraCode(clubTag, year = 2025, bundle = null) {
  const base = normalizeClubThemeKey(clubTag, bundle);
  const yr = Number(year) || 2025;
  const lineage = bundle?.eraLineages?.[base];
  if (Array.isArray(lineage) && lineage.length) {
    for (const seg of lineage) {
      const okMin = seg.minYear == null || yr >= seg.minYear;
      const okMax = seg.maxYear == null || yr <= seg.maxYear;
      if (okMin && okMax && seg.code) {
        return seg.code;
      }
    }
  }
  return base;
}

/**
 * 解析最终用于渲染的俱乐部主题皮肤对象（含 icon 文件名、自建俱乐部专属配色与 CSS 变量）
 */
export function resolveClubTheme(clubTag, year = 2025, bundle = null, lockedCode = '', world = null) {
  const fallback = {
    code: 'DEFAULT',
    name: '自由人 · 海克斯暗金',
    region: 'ALL',
    primary: '#c8aa6e',
    secondary: '#0ac8f9',
    bgTop: '#0c182c',
    bgBot: '#050a14',
    crest: 'hex',
    icon: '',
  };

  // 优先识别 V3.0 完全体自建俱乐部专属主题皮肤！
  const upTag = String(clubTag || '').trim().toUpperCase();
  if (!lockedCode && world) {
    const customClub = world.clubs?.[upTag]?.theme
      || (world.customClubs || []).find((c) => String(c.tag || '').toUpperCase() === upTag)?.theme;
    if (customClub) {
      return { ...fallback, ...customClub };
    }
  }

  if (!bundle?.themes) return fallback;

  if (lockedCode && bundle.themes[lockedCode]) {
    return { ...fallback, ...bundle.themes[lockedCode] };
  }

  const eraCode = resolveClubEraCode(clubTag, year, bundle);
  const hit = bundle.themes[eraCode] || bundle.themes[normalizeClubThemeKey(clubTag, bundle)] || bundle.themes.DEFAULT;
  return { ...fallback, ...(hit || {}) };
}

function sanitizeHexColor(val, fallback) {
  const s = String(val || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
}

/**
 * 生成可直接挂到终端容器 style 属性的安全 CSS 变量字符串（严格校验十六进制色值防注入）
 */
export function buildThemeCssVars(theme) {
  const t = theme || {};
  const p = sanitizeHexColor(t.primary, '#c8aa6e');
  const s = sanitizeHexColor(t.secondary, '#0ac8f9');
  const top = sanitizeHexColor(t.bgTop, '#0c182c');
  const bot = sanitizeHexColor(t.bgBot, '#050a14');
  return `--em-theme-primary:${p};--em-theme-secondary:${s};--em-theme-bg-top:${top};--em-theme-bg-bot:${bot};`;
}
