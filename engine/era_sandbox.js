/**
 * V3.0 年代动态沙盒底座引擎（Era Sandbox Core Spine）
 * - 支持 S1(2011) ~ S16(2026) 任意起始年代快照（含 S17+ 无限延伸）
 * - 全球主要赛区（LPL / LCK / LEC / LCS / PCS）全量动态名单与后台积分榜模拟
 * - 双世界线模式：free（自由沙盒大蝴蝶效应） vs anchored（历史锚定微蝴蝶效应）
 * - 真实历史新秀池（948人按真实出道年份入池）+ 老化衰退/退役 + 100位真实管理层性格谈判
 * - 预留 V3.1 经理/老板模式数据结构（clubFinance / playerContracts / customClubs）
 * - 按酒馆聊天 ID 独立存储与 JSON 存档导入导出 + 每场剧情强同步门禁（pendingStorySync）
 */

import { resolveClubKey, resolveManagementStatus } from './live_db.js';
import { ROLES, resolveMatchFormat } from './match_rules.js';
import { resolveTeamCoach } from './bp_engine.js';
import {
  ensureTournamentAndHofState,
  startTournament,
  recordTournamentMatchResult,
  advanceTournamentOneRound,
  completeCurrentTournamentAndTransition,
  inductRetiredLegendToHallOfFame,
  getNextTournamentUserMatch,
} from './tournament_engine.js';

export const ERA_STORAGE_PREFIX = 'st_esports_v3_era_world_v1::';
export const MAJOR_REGIONS = ['LPL', 'LCK', 'LEC', 'LCS', 'PCS'];

export function makeEraRng(seed = 2026) {
  let s = (Number(seed) || 2026) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seasonIdToNum(seasonId = 'S15') {
  const n = Number(String(seasonId || 'S15').replace(/\D/g, ''));
  return Number.isFinite(n) && n >= 1 ? n : 15;
}

export function seasonNumToId(num = 15) {
  return `S${Math.max(1, Math.round(Number(num) || 15))}`;
}

export function seasonNumToYear(num = 15) {
  return 2010 + Math.max(1, Math.round(Number(num) || 15));
}

const REGION_FALLBACK_MAP = {
  // LPL
  BLG: 'LPL', TES: 'LPL', JDG: 'LPL', AL: 'LPL', WBG: 'LPL', IG: 'LPL', EDG: 'LPL', RNG: 'LPL',
  FPX: 'LPL', LNG: 'LPL', WE: 'LPL', OMG: 'LPL', NIP: 'LPL', TT: 'LPL', UP: 'LPL', LGD: 'LPL',
  RA: 'LPL', V5: 'LPL', SN: 'LPL', SNG: 'LPL', RW: 'LPL', TOP: 'LPL', DAN: 'LPL', QG: 'LPL',
  SNAKE: 'LPL', SS: 'LPL', VG: 'LPL', IM: 'LPL', IMAY: 'LPL', NB: 'LPL', ROYAL: 'LPL', RYL: 'LPL',
  SHRC: 'LPL', PE: 'LPL', M3: 'LPL', KING: 'LPL', EPA: 'LPL', GT: 'LPL', DMO: 'LPL', SDG: 'LPL',
  ES: 'LPL', ESTAR: 'LPL',
  // LCK
  T1: 'LCK', SKT: 'LCK', GEN: 'LCK', 'GEN.G': 'LCK', HLE: 'LCK', DK: 'LCK', DWG: 'LCK', KT: 'LCK',
  DRX: 'LCK', KDF: 'LCK', DNF: 'LCK', NS: 'LCK', BRO: 'LCK', BFX: 'LCK', FOX: 'LCK', LSB: 'LCK',
  GRF: 'LCK', ROX: 'LCK', KOO: 'LCK', SSG: 'LCK', SSW: 'LCK', SSB: 'LCK', LZ: 'LCK', KZ: 'LCK',
  AF: 'LCK', AFS: 'LCK', CJ: 'LCK', FROST: 'LCK', BLAZE: 'LCK', NJS: 'LCK', NJWS: 'LCK', JAG: 'LCK',
  MVP: 'LCK', BBQ: 'LCK',
  // LEC
  G2: 'LEC', FNC: 'LEC', MAD: 'LEC', MDK: 'LEC', MKOI: 'LEC', BDS: 'LEC', KC: 'LEC', VIT: 'LEC',
  TH: 'LEC', GX: 'LEC', SK: 'LEC', RGE: 'LEC', XL: 'LEC', OG: 'LEC', MSF: 'LEC', SPY: 'LEC',
  H2K: 'LEC', UOL: 'LEC', GMB: 'LEC', M5: 'LEC', CLG_EU: 'LEC', 'CLG.EU': 'LEC', ALL: 'LEC',
  // LCS
  TL: 'LCS', C9: 'LCS', FLY: 'LCS', '100T': 'LCS', '100': 'LCS', TSM: 'LCS', CLG: 'LCS', NRG: 'LCS',
  SR: 'LCS', DIG: 'LCS', IMT: 'LCS', EG: 'LCS', GG: 'LCS', CG: 'LCS', OPT: 'LCS',
  // PCS / LMS / LCP / VCS
  PSG: 'PCS', CFO: 'PCS', FW: 'PCS', AHQ: 'PCS', TPA: 'PCS', JT: 'PCS', HKA: 'PCS', BYG: 'PCS',
  SHG: 'PCS', DFM: 'PCS', GAM: 'PCS', VKE: 'PCS', TSW: 'PCS', MVKE: 'PCS',
};

const FAMOUS_NAT_OVERRIDES = {
  rookie: 'KR', theshy: 'KR', doinb: 'KR', scout: 'KR', viper: 'KR', tarzan: 'KR',
  kanavi: 'KR', ruler: 'KR', peyz: 'KR', deft: 'KR', pawn: 'KR', imp: 'KR',
  dandy: 'KR', mata: 'KR', looper: 'KR', marin: 'KR', easyhoon: 'KR', duke: 'KR',
  gimgoon: 'KR', khan: 'KR', nuguri: 'KR', rich: 'KR', summit: 'KR', kramer: 'KR',
  mystic: 'KR', ben: 'KR', loken: 'KR', clid: 'KR', flawless: 'KR', moojin: 'KR',
  wadid: 'KR', kiin: 'KR', chovy: 'KR', showmaker: 'KR', canyon: 'KR', faker: 'KR',
  zeus: 'KR', oner: 'KR', gumayusi: 'KR', keria: 'KR', swift: 'KR', insec: 'KR',
  zero: 'KR', acorn: 'KR', flame: 'KR', dade: 'KR', kakao: 'KR', spirit: 'KR',
  wolf: 'KR', bang: 'KR', bengi: 'KR', huni: 'KR', impact: 'KR', corejj: 'KR',
  ssumday: 'KR', huhi: 'KR', siwoo: 'KR', smash: 'KR', quad: 'KR', thanatos: 'KR',
  loki: 'KR', pyosik: 'KR', rapidstar: 'KR', lustboy: 'KR', coco: 'KR', gbm: 'KR',
  chei: 'KR', lira: 'KR', snowflower: 'KR', crash: 'KR', seonghwan: 'KR', zzus: 'KR', bao: 'KR', canna: 'KR',
  poohmandu: 'KR', gorilla: 'KR', score: 'KR', homme: 'KR', heart: 'KR', kim: 'KR', daeny: 'KR',
  nofe: 'KR', sim: 'KR', tom: 'KR', edgar: 'KR', cvmax: 'KR', hirai: 'KR', mafa: 'KR',
  helper: 'KR', shine: 'KR', zefa: 'KR', kkoma: 'KR', kezman: 'KR', ssong: 'KR', reapered: 'KR',
  piglet: 'KR', expession: 'KR', peanut: 'KR', reignover: 'KR', expect: 'KR', trick: 'KR',
  doran: 'KR', life: 'KR', ian: 'KR', aiming: 'KR', deokdam: 'KR', juhan: 'KR',
  kael: 'KR', vicla: 'KR', peter: 'KR',
  knight: 'CN', jackeylove: 'CN', missing: 'CN', yagao: 'CN', tian: 'CN', uzi: 'CN',
  weixiao: 'CN', clearlove: 'CN', xiaohu: 'CN', ming: 'CN', mlxg: 'CN', letme: 'CN',
  bin: 'CN', elk: 'CN', on: 'CN', wei: 'CN', xun: 'CN', gala: 'CN', meiko: 'CN',
  jiejie: 'CN', crisp: 'CN', lwx: 'CN', flandre: 'CN', xiye: 'CN', '369': 'CN',
  pyl: 'CN', loong: 'CN', peco: 'CN', baka: 'CN', vasilii: 'CN', mor: 'CN', bo: 'CN',
  大司马: 'CN', ratis: 'CN', renzhe: 'CN', ken: 'CN', 宁艺卓: 'CN', ningning: 'CN',
  karsa: 'TW', swordart: 'TW', maple: 'TW', betty: 'TW', fofo: 'TW', doggo: 'TW',
  junjia: 'TW', firefox: 'TW', warhorse: 'TW', chashao: 'TW', bigwei: 'TW', poppy: 'TW',
  dog8: 'TW', domo: 'TW', corgi: 'TW', benny: 'TW', greentea: 'TW', steak: 'TW',
  bebe: 'TW', rest: 'TW', uniboy: 'TW', wako: 'TW', '1jiang': 'TW',
  toyz: 'HK', tabe: 'HK', wh1t3zz: 'HK', domhoxz: 'HK', supercatt: 'HK', yskm: 'HK', kaiwing: 'HK',
  sofm: 'VN', levi: 'VN', archie: 'VN', celebrity: 'VN', hani: 'VN', kratos: 'VN', naul: 'VN',
  chawy: 'SG', spawn: 'AU',
  revolta: 'BR', yang: 'BR', tockers: 'BR', micao: 'BR', jockster: 'BR',
  ayu: 'BR', duduhh: 'BR', tatu: 'BR', tutsz: 'BR', guigo: 'BR', curse_br: 'BR',
  ackerman: 'LATAM',
  anda: 'NA', doublelift: 'NA', blaber: 'NA', sneaky: 'NA', hauntzer: 'NA', apa: 'NA',
  busio: 'NA', spica: 'NA', massu: 'NA', aphromoo: 'NA', stixxay: 'NA', xmithie: 'NA',
  biofrost: 'NA', darshan: 'NA', meteos: 'NA', wildturtle: 'NA', pobelter: 'NA',
  dylanfalco: 'NA', 'dylan falco': 'NA', parth: 'NA',
  caps: 'EU', perkz: 'EU', rekkles: 'EU', jankos: 'EU', bjergsen: 'EU', jensen: 'EU',
  santorin: 'EU', zven: 'EU', inspired: 'EU', bwipo: 'EU', shad0w: 'EU', forg1ven: 'EU',
  xpeke: 'EU', froggen: 'EU', soaz: 'EU', wunder: 'EU', mikyx: 'EU', broxah: 'EU',
  diamondprox: 'EU', febiven: 'EU', yellowstar: 'EU', mithy: 'EU', hylissang: 'EU',
  amazing: 'EU', grabbz: 'EU', yamatocannon: 'EU', mac: 'EU', melzhet: 'EU', nukeduck: 'EU',
  lamiazealot: 'EU', amiracle: 'EU', svenskeren: 'EU',
};

// 真实电竞史上的「已获赛区本土席位（绿卡/双国籍/归化）」选手：保留真实国籍徽章，但不占用该赛区外援名额
const NATURALIZED_RESIDENTS_BY_REGION = {
  LCS: new Set(['corejj', 'impact', 'ssumday', 'bjergsen', 'jensen', 'santorin', 'huhi', 'zven', 'inspired', 'busio']),
  LEC: new Set(['busio']),
};

const KR_ROMAN_SURNAME_RE = /^(Kim|Lee|Park|Choi|Jung|Jeong|Kang|Cho|Yoon|Jang|Lim|Han|Oh|Seo|Shin|Kwon|Hwang|Ahn|Song|Jeon|Hong|Moon|Son|Bae|Ryu|Heo|Kwak|Go|Ko|Noh|Sim|Ha|Joo|Woo|Gwak|Nam|Chae|Baek)\s+[A-Za-z\-]{2,}/i;

/**
 * 精准推导选手/教练国籍（绝不因为韩援效力 LPL 就误标成 CN，也不因简介提及“法国巴黎赛事/土耳其赛区/搭档韩援”或欧美纯拉丁姓名回退 CN！）
 */
export function inferPersonNationality(dbP = null, fallbackNat = 'CN', keyHint = '') {
  const kLo = String(keyHint || dbP?.key || dbP?.id || '').trim().toLowerCase();
  if (kLo && FAMOUS_NAT_OVERRIDES[kLo]) return FAMOUS_NAT_OVERRIDES[kLo];

  // 1) 优先读结构化显式字段
  const rawC = String(`${dbP?.country || ''} ${dbP?.nationality || ''}`).trim();
  if (rawC) {
    if (/(韩国|韩籍|\bKR\b)/i.test(rawC)) return 'KR';
    if (/(台湾|\bTW\b)/i.test(rawC)) return 'TW';
    if (/(香港|\bHK\b)/i.test(rawC)) return 'HK';
    if (/(越南|\bVN\b)/i.test(rawC)) return 'VN';
    if (/(日本|\bJP\b)/i.test(rawC)) return 'JP';
    if (/(中国大陆|中国籍|\bCN\b)/i.test(rawC)) return 'CN';
    if (/(美国|加拿大|澳大利亚|\bNA\b|\bUS\b|\bCA\b)/i.test(rawC)) return 'NA';
    if (/(欧洲|波兰|丹麦|瑞典|法国|德国|西班牙|英国|荷兰|比利时|捷克|斯洛文尼亚|芬兰|挪威|希腊|\bEU\b)/i.test(rawC)) return 'EU';
  }

  const summary = String(dbP?.summary || '');
  const identityLines = summary.split('\n').slice(0, 6).join('\n');
  const head = summary.slice(0, 520);
  const rawName = String(dbP?.name || '').replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '').trim();
  const isLatinName = /^[A-Za-zÀ-ÿ\-\s'\.]+$/.test(rawName) && rawName.length > 3;
  const isKrRomanName = isLatinName && KR_ROMAN_SURNAME_RE.test(rawName);

  // 2) 姓名行含韩文谚文/明确韩语姓名标注 -> 必为韩国籍
  if (/[\uAC00-\uD7AF]/.test(identityLines) || /韩语[：:]/.test(identityLines)) return 'KR';

  // 3) 明确国产 / 中国大陆 / 港澳台 / 越日标识（优先于正文里“搭档韩援 / 对抗韩援”）
  if (/(中国大陆|中国籍|中国本土|国产(?:上单|打野|中单|AD|射手|辅助|选手|天才|老将|法师|蓝领|野王|双C|团队型|炮台|新人)|全华班核心|国服第一|峡谷之巅|(?:北京|上海|天津|重庆|广东|浙江|江苏|福建|湖北|湖南|江西|安徽|山东|河南|河北|山西|陕西|四川|贵州|云南|辽宁|吉林|黑龙江|广西|海南|甘肃|青海|宁夏|新疆|内蒙古)[^\n]{0,6}人|[（(][^）)\n]{0,10}(?:安徽|湖南|湖北|江苏|浙江|广东|福建|四川|重庆|上海|北京|天津|山东|河南|河北|江西|陕西|辽宁|吉林|黑龙江|广西|贵州|云南|山西|甘肃|海南|芜湖|杭州|成都|武汉|长沙|南京|深圳|广州|哈尔滨))/.test(head)) {
    return 'CN';
  }
  if (/(中国台湾|台湾(?:人|籍|省|台北|高雄|台中|本土|选手))/.test(head)) return 'TW';
  if (/(中国香港|香港(?:人|籍|本土|选手))/.test(head)) return 'HK';
  if (/(新加坡)/.test(identityLines)) return 'SG';
  if (/(澳大利亚)/.test(identityLines)) return 'AU';
  if (/(挪威|英国|法国|德国|西班牙|丹麦|瑞典|波兰|荷兰|比利时|希腊|捷克|俄罗斯)/.test(identityLines)) return 'EU';
  if (/(美国|加拿大)/.test(identityLines)) return 'NA';
  if (/(越南(?:人|籍|本土|选手|国家队|土匪))/.test(head)) return 'VN';
  if (/(日本(?:人|籍|本土|选手))/.test(head)) return 'JP';

  // 4) 明确欧美籍贯标识（先于兵役判断，防止希腊选手 FORG1VEN 因服兵役被误判韩国！）
  if (/(美国(?:人|籍)|加拿大(?:人|籍)|北美本土|北美第一|北美(?:最稳|型男|传奇|天才|老将|法王)|美服高分)/.test(head)) return 'NA';
  if (/(波兰(?:人|籍)|丹麦(?:人|籍)|瑞典(?:人|籍)|法国(?:人|籍)|德国(?:人|籍)|西班牙(?:人|籍)|英国(?:人|籍)|荷兰(?:人|籍)|比利时(?:人|籍)|捷克(?:人|籍)|斯洛文尼亚(?:人|籍)|芬兰(?:人|籍)|挪威(?:人|籍)|希腊(?:人|籍)|俄罗斯(?:人|籍)|欧洲本土|欧洲法王|欧洲传奇|欧洲天才|欧洲第一|欧洲(?:老将|明星|顶级))/.test(head)) {
    return 'EU';
  }

  // 5) 明确韩国籍标识（排除“搭档韩援 / 被韩援顶替 / 硬刚韩援 / 韩援大潮”及欧美拉丁名选手的兵役）
  if (/(韩国(?:人|籍|本土|选手|首尔|釜山|仁川|大邱|光州|江原|京畿|庆尚|忠清|全罗|济州)|韩籍)/.test(head)) {
    return 'KR';
  }
  if (/(服兵役|兵役)/.test(head) && (!isLatinName || isKrRomanName)) {
    return 'KR';
  }
  if (/(?<![搭被替抗刚迎战抗衡面对])(?:顶级|顶尖|传奇|知名|天才|S\d+|LPL)?韩援(?!大潮|时代|中野|上单|下路|队友|Loki|TANK)/.test(head)) {
    return 'KR';
  }

  // 6) 纯拉丁姓名（或无中文姓名的海外选手）：按出道联赛/俱乐部精准区分 NA / EU / KR / TW / VN / JP，绝不糊里糊涂回退成 CN！
  if (isLatinName) {
    if (isKrRomanName && /\b(LCK|OGN|CK|KeSPA|SKT|T1|KT|DWG|DK|SSG|GEN|ROX|GRF|HLE|DRX|CJ|NaJin|Jin Air|Afreeca)\b/i.test(head)) {
      return 'KR';
    }
    const naMatch = head.match(/\b(NA\s*LCS|NACL|LCS|CLG(?!\.EU)|TSM|Cloud9|C9|Team Liquid|FlyQuest|100 Thieves|100T|Golden Guardians|Dignitas|Immortals|Team Curse|Echo Fox|Evil Geniuses|NRG)\b|北美/i);
    const euMatch = head.match(/\b(EU\s*LCS|LEC|EMEA|Fnatic|FNC|G2|H2K|Origen|Moscow Five|M5|Gambit|SK Gaming|Misfits|Splyce|Vitality|Rogue|MAD Lions|Karmine Corp|BDS|UOL|CLG\.EU|Alliance|Excel|Heretics)\b|欧洲/i);
    if (naMatch && euMatch) {
      return (naMatch.index ?? 9999) <= (euMatch.index ?? 9999) ? 'NA' : 'EU';
    }
    if (naMatch) return 'NA';
    if (euMatch) return 'EU';
    if (/\b(VCS|GAM|SAJ|EVOS|MVKE)\b/i.test(head)) return 'VN';
    if (/\b(LJL|DFM|SHG)\b/i.test(head)) return 'JP';
    if (/\b(LMS|PCS|TPA|FW|ahq|HKA|JT|PSG Talon|CFO)\b/i.test(head)) return 'TW';
    if (isKrRomanName) return 'KR';
    // 仍有欧美姓名但无赛区词时，避免被误标成 CN
    return fallbackNat && !['CN', 'KR'].includes(String(fallbackNat).toUpperCase())
      ? String(fallbackNat).toUpperCase()
      : 'EU';
  }

  return String(fallbackNat || 'CN').toUpperCase();
}

/**
 * 按赛季精准解析选手真实主位置（支持跨赛季转位置，如 Aphromoo S2射手/S3-S12辅助、Ambition S2-S4中单/S5-S8打野、CoreJJ S6夏转辅助）
 */
export function inferPersonRole(dbP = null, fallbackRole = 'MID', seasonNum = 15) {
  const sn = Number(seasonNum) || 15;
  const mapCnRole = (txt) => {
    const s = String(txt || '');
    if (/辅助/.test(s)) return 'SUP';
    if (/打野/.test(s)) return 'JUG';
    if (/上单/.test(s)) return 'TOP';
    if (/射手|AD|下路/.test(s)) return 'ADC';
    if (/中单/.test(s)) return 'MID';
    return null;
  };
  const sum = String(dbP?.summary || '');
  const m = sum.match(/常用位置[:：]\s*([^\n]+)/);
  if (m) {
    const mainPart = m[1].split(/[（(]/)[0].trim();
    // 1) 优先匹配带明确赛季区间的分段（如 "S2射手/S3-S12辅助"、"S4-S6春射手 / S6夏-S16辅助"）
    const segs = mainPart.split(/[\/、，,]/).map((x) => x.trim()).filter(Boolean);
    for (const seg of segs) {
      const rm = seg.match(/S(\d{1,2})(?:[春夏])?(?:\s*[-–~至]\s*S(\d{1,2})(?:[春夏])?)?(?:起)?[^\s]*?(上单|打野|中单|射手|辅助|AD|下路)/i);
      if (rm) {
        const f = Number(rm[1]);
        const t = rm[2] ? Number(rm[2]) : (/起/.test(seg) ? 20 : f);
        if (sn >= f && sn <= t) {
          const hit = mapCnRole(rm[3]);
          if (hit) return hit;
        }
      }
    }
    // 2) 若无精确命中，取主位置第一个明确中文角色（忽略括号里的偶发客串/退役转型）
    const first = mapCnRole(mainPart);
    if (first) return first;
  }
  if (dbP?.role && ROLES.includes(dbP.role)) return dbP.role;
  return ROLES.includes(fallbackRole) ? fallbackRole : 'MID';
}

const COACH_CLUB_TOKEN_RE = /(SKT|T1|GEN\.?G?|SSG|SSW|SSB|HLE|ROX|KOO|KT|DK|DWG|NS|DRX|Longzhu|LZ|KING-ZONE|KZ|BRO|BFX|FOX|LSB|SB|KDF|DNF|AFS|AF|GRF|BLG|JDG|TES|TOP|EDG|WBG|SNAKE|SNG|SN|AL|RW|LNG|IG|RNG|FPX|WE|OMG|LGD|NIP|V5|TT|UP|RA|VG|QG|NB|SHR|Royal|G2|FNC|MAD|MDK|KC|TL|C9|TSM|FLY|100T|CLG|PSG|FW|HKA|AHQ|JT|SHG|GAM|EVOS|MVKE|KDM)/i;
const COACH_CLUB_NORM = {
  LONGZHU: 'LZ',
  'KING-ZONE': 'KZ',
  'GEN.G': 'GEN',
  GENG: 'GEN',
  AFS: 'AF',
  ROYAL: 'RNG',
  SHR: 'SHRC',
  KOO: 'ROX',
};

/**
 * 按赛季解析教练的真实执教出道年份与当年在任俱乐部（杜绝 2017 年把 kkOma/Homme 显示成自由身，也杜绝 S10/S16 未来教练穿越到 S7！）
 */
export function resolveCoachStatusForSeason(dbP = null, seasonNum = 15, db = null) {
  if (!dbP) return { debutSeasonNum: null, currentClubTag: null, inOffice: false };
  const sn = Number(seasonNum) || 15;
  const sum = String(dbP.summary || '');
  const traj = sum.match(/职业轨迹[:：]\s*([^\n]+)/)?.[1] || '';
  const seasons = [];
  const tenures = []; // { fromS, toS, club }

  const normClub = (raw) => {
    const up = String(raw || '').toUpperCase().trim();
    if (!up) return null;
    if (COACH_CLUB_NORM[up]) return COACH_CLUB_NORM[up];
    const resolved = (db ? resolveClubKey(db, up) : null) || up;
    const base = String(resolved).split(/\s*\/\s*/)[0].trim().toUpperCase();
    // 保留时代队名（如 S9 及之前叫 SKT 而非 T1；S7 叫 LZ、S8 叫 KZ 而非 DRX）
    if (base === 'T1' && sn <= 9) return 'SKT';
    if (base === 'DRX' && sn <= 7) return 'LZ';
    if (base === 'DRX' && sn === 8) return 'KZ';
    return base;
  };

  // 1) 解析「职业轨迹: S3-S9 SKT/T1 主教练、S7 WE ...」与「转型教练后执教 ...（2020–2023）」
  const coachOnlyTraj = traj
    ? (traj.includes('转型教练') ? traj.slice(traj.indexOf('转型教练')) : traj)
    : '';
  const srcText = coachOnlyTraj || sum.slice(0, 560);
  const segs = srcText.split(/[、；;，,\n→]/);
  for (const seg of segs) {
    // 排除纯选手履历片段（如 "S4 SSB 辅助"、"选手期效力 SGS、TPA、ahq（S5/S6/S7 世界赛）"）
    if (/(上单|打野|中单|射手|辅助|AD|选手期|职业选手|出道)/.test(seg) && !/(教练|主帅|监督|赛训|助教)/.test(seg)) {
      continue;
    }
    const clubM = seg.match(COACH_CLUB_TOKEN_RE);
    const clubTag = clubM ? normClub(clubM[1]) : null;
    // 匹配 S3-S9 或 S6/S10 或 S7
    const rangeMatches = [...seg.matchAll(/S(\d{1,2})(?:\s*[春夏秋冬季赛]*\s*[-–~至]\s*S(\d{1,2}))?/gi)];
    for (const rm of rangeMatches) {
      const f = Number(rm[1]);
      const t = rm[2] ? Number(rm[2]) : f;
      if (!Number.isFinite(f) || f < 1 || f > 20) continue;
      seasons.push(f, t);
      if (clubTag) tenures.push({ fromS: f, toS: t, club: clubTag });
    }
    // 匹配括号里的执教年份（如 "Team Liquid（2024–2026 主教练）"、"MAD Lions（2020–2023）"）
    // 注意：若该段已由 Sx 显式标出赛季（如 "S16 HLE（2025-11-27 官宣）"），不再重复按官宣日 2025 算进 S15！
    if (coachOnlyTraj && !rangeMatches.length) {
      const yrRangeMatches = [...seg.matchAll(/(20\d{2})(?:[\.\-](\d{1,2}))?(?:\s*[-–~至]\s*(20\d{2})(?:[\.\-](\d{1,2}))?)?/g)];
      for (const ym of yrRangeMatches) {
        const y1 = Number(ym[1]);
        const m1 = ym[2] ? Number(ym[2]) : 1;
        const f = Math.max(1, y1 - 2010 + (m1 >= 11 && !ym[3] ? 1 : 0));
        const t = ym[3] ? Math.max(f, Number(ym[3]) - 2010) : f;
        seasons.push(f, t);
        if (clubTag) tenures.push({ fromS: f, toS: t, club: clubTag });
      }
    }
  }

  // 2) 解析年份写法（如 "2014 年转教练"、"2017 年起转型教练，先后执教 HKA、RNG"、"2018.07–2019.05任WE监督"）
  const yrCoachMatches = [
    ...sum.slice(0, 700).matchAll(/(20\d{2})(?:\.\d{1,2})?(?:\s*[-–~至]\s*(20\d{2})(?:\.\d{1,2})?)?[^\n；;。]{0,28}(?:转型[^\n；;，,。]{0,8}教练|转任[^\n；;，,。]{0,8}教练|转教练|任\s*([A-Za-z0-9\.\u4e00-\u9fa5]{2,14})\s*(?:主?教练|助教|副教练|监督)|执教\s*([A-Za-z0-9\.\u4e00-\u9fa5]{2,14})|出任\s*([A-Za-z0-9\.\u4e00-\u9fa5]{2,14})\s*(?:主?教练|总教练|监督)|教练组)/g),
  ];
  for (const ym of yrCoachMatches) {
    const f = Math.max(1, Number(ym[1]) - 2010);
    const t = ym[2] ? Math.max(f, Number(ym[2]) - 2010) : f;
    seasons.push(f);
    const clubRaw = ym[3] || ym[4] || ym[5] || '';
    const cm = clubRaw.match(COACH_CLUB_TOKEN_RE);
    if (cm) {
      const tag = normClub(cm[1]);
      if (tag) tenures.push({ fromS: f, toS: t, club: tag });
    }
  }

  const debutSeasonNum = seasons.length ? Math.min(...seasons) : null;
  const hit = tenures.find((x) => sn >= x.fromS && sn <= x.toS) || null;
  return {
    debutSeasonNum,
    currentClubTag: hit?.club || null,
    inOffice: Boolean(hit),
  };
}

export function formatNationalityMeta(nat = 'CN', clubRegion = null) {
  const code = String(nat || 'CN').toUpperCase();
  const map = {
    CN: { code: 'CN', flag: '🇨🇳', short: '中', label: '🇨🇳 中国' },
    TW: { code: 'TW', flag: '🇨🇳', short: '台', label: '🇨🇳 台湾' },
    HK: { code: 'HK', flag: '🇨🇳', short: '港', label: '🇨🇳 香港' },
    MO: { code: 'MO', flag: '🇨🇳', short: '澳', label: '🇨🇳 澳门' },
    KR: { code: 'KR', flag: '🇰🇷', short: '韩', label: '🇰🇷 韩国' },
    VN: { code: 'VN', flag: '🇻🇳', short: '越', label: '🇻🇳 越南' },
    EU: { code: 'EU', flag: '🇪🇺', short: '欧', label: '🇪🇺 欧洲' },
    NA: { code: 'NA', flag: '🇺🇸', short: '美', label: '🇺🇸 北美' },
    JP: { code: 'JP', flag: '🇯🇵', short: '日', label: '🇯🇵 日本' },
    SG: { code: 'SG', flag: '🇸🇬', short: '新', label: '🇸🇬 新加坡' },
    AU: { code: 'AU', flag: '🇦🇺', short: '澳', label: '🇦🇺 澳大利亚' },
    BR: { code: 'BR', flag: '🇧🇷', short: '巴', label: '🇧🇷 巴西' },
    LATAM: { code: 'LATAM', flag: '🌎', short: '拉', label: '🌎 拉美' },
  };
  const info = map[code] || { code, flag: '🌐', short: code, label: `🌐 ${code}` };
  const isImport = clubRegion ? isImportForClub({ nationality: code }, clubRegion) : false;
  return { ...info, isImport };
}

export function resolveClubRegion(tag, db = null) {
  const raw = String(tag || '').trim().toUpperCase();
  if (!raw) return 'LPL';
  if (db?.clubs) {
    const ck = resolveClubKey(db, raw);
    const reg = String(db.clubs[ck]?.region || '').toUpperCase();
    if (reg.includes('LPL')) return 'LPL';
    if (reg.includes('LCK') || reg.includes('OGN')) return 'LCK';
    if (reg.includes('LEC') || reg.includes('EU')) return 'LEC';
    if (reg.includes('LCS') || reg.includes('NA') || reg.includes('LTA')) return 'LCS';
    if (reg.includes('PCS') || reg.includes('LMS') || reg.includes('LCP') || reg.includes('VCS') || reg.includes('LJL')) return 'PCS';
  }
  return REGION_FALLBACK_MAP[raw] || 'PCS';
}

function normalizeRole(r) {
  const s = String(r || '').toUpperCase();
  if (s.includes('TOP') || s.includes('上')) return 'TOP';
  if (s.includes('JUG') || s.includes('JNG') || s.includes('野')) return 'JUG';
  if (s.includes('MID') || s.includes('中')) return 'MID';
  if (s.includes('ADC') || s.includes('BOT') || s.includes('下') || s.includes('射')) return 'ADC';
  if (s.includes('SUP') || s.includes('辅')) return 'SUP';
  return 'MID';
}

function findDbPersonByIgn(db, ign) {
  if (!db?.people || !ign) return null;
  const norm = String(ign).trim().toLowerCase();
  if (db.people[norm]) return { key: norm, person: db.people[norm] };
  for (const [k, p] of Object.entries(db.people)) {
    if (String(p.id || '').toLowerCase() === norm) return { key: k, person: p };
    if (Array.isArray(p.aliases) && p.aliases.some((a) => String(a).toLowerCase() === norm)) {
      return { key: k, person: p };
    }
  }
  return null;
}

function resolveClubManagerForYear(db, clubTag, year) {
  if (!db?.people) return { key: '', name: `${clubTag} 总经理`, style: 'balanced' };
  const ck = resolveClubKey(db, clubTag) || String(clubTag || '').toUpperCase();
  let best = null;
  for (const [k, p] of Object.entries(db.people)) {
    const ms = resolveManagementStatus(p, year);
    if (!ms || !ms.inOffice) continue;
    for (const t of ms.tenures) {
      const tc = resolveClubKey(db, t.club) || String(t.club || '').toUpperCase();
      if (tc !== ck) continue;
      const isGm = /经理|总经理|GM|团长|赛训/.test(t.role || '');
      const prio = (isGm ? 10 : 5) + (p.types?.includes('管理层') ? 2 : 0);
      if (!best || prio > best.prio) {
        const traitStr = `${p.trait || ''} ${p.summary || ''}`;
        let style = 'balanced';
        if (/性价比|捡漏|小预算|淘宝|抠|黄埔/.test(traitStr)) style = 'moneyball';
        else if (/银河战舰|砸钱|豪门|天价|话疗|买人/.test(traitStr)) style = 'galactico';
        else if (/宫斗|抽卡|摆烂|卡合同/.test(traitStr)) style = 'chaotic';
        best = { key: k, id: p.id || k, name: p.name || p.id || k, role: t.role || '俱乐部经理', style, prio };
      }
    }
  }
  return best || { key: '', id: `${clubTag}经理`, name: `${clubTag} 俱乐部经理`, role: '俱乐部经理', style: 'balanced' };
}

function estimateClubBudget(tier = '') {
  const t = String(tier || '');
  if (/顶级|豪门|霸主|王朝|争冠/.test(t)) return 3200; // 万 RMB 等效
  if (/劲旅|强队|季后赛|上游/.test(t)) return 2000;
  if (/黑马|中游/.test(t)) return 1300;
  return 850;
}

export function getEraSalaryScale(seasonNum = 15) {
  const sn = Math.max(1, Number(seasonNum) || 15);
  if (sn <= 3) return 0.04;
  if (sn <= 6) return 0.25;
  if (sn <= 12) return 0.9;
  return 1.0;
}

export function estimatePlayerSalary(ovr = 78, seasonNum = 15) {
  let base = 70;
  if (ovr >= 94) base = 1200;
  else if (ovr >= 90) base = 800;
  else if (ovr >= 86) base = 480;
  else if (ovr >= 82) base = 260;
  else if (ovr >= 78) base = 140;
  const scale = getEraSalaryScale(seasonNum);
  return Math.max(scale < 0.1 ? 3 : scale < 0.5 ? 10 : 35, Math.round(base * scale));
}

function getTierBaseOvr(tier = '') {
  const t = String(tier || '');
  if (/顶级|豪门|霸主|争冠/.test(t)) return 86;
  if (/劲旅|强队|上游/.test(t)) return 82;
  if (/中游|黑马/.test(t)) return 78;
  return 74;
}

function parseBirthYearFromSummary(summary, fallbackYear) {
  const m = String(summary || '').match(/(?:生日|出生(?:年月日)?)[:：]\s*(19\d{2}|20[01]\d)/);
  return m ? Number(m[1]) : fallbackYear;
}

function makeBenchRookie(clubTag, role, seasonNum, rng, suffix = '青训', region = 'LPL') {
  const year = seasonNumToYear(seasonNum);
  const ovr = 71 + Math.floor(rng() * 8);
  const potential = Math.min(91, ovr + 6 + Math.floor(rng() * 8));
  const id = `${clubTag}_${role}_${suffix}${Math.floor(10 + rng() * 89)}`;
  const homeNat = region === 'LCK' ? 'KR' : region === 'LEC' ? 'EU' : region === 'LCS' ? 'NA' : region === 'PCS' ? 'TW' : 'CN';
  return {
    key: id.toLowerCase(),
    id,
    name: `${clubTag}二队${role}`,
    role,
    nationality: homeNat,
    clubTag,
    ovr,
    potential,
    age: 17 + Math.floor(rng() * 3),
    birthYear: year - 18,
    retired: false,
    morale: 0,
    condition: 94,
    contractYears: 2,
    salary: estimatePlayerSalary(ovr, seasonNum),
    careerTitles: 0,
    isGeneratedRookie: true,
    signatures: [],
  };
}

/**
 * 1. 创建全新 V3.0 年代动态沙盒世界快照（支持 S1–S16 任意起点）
 */
export function createEraWorld({
  startSeason = 'S15',
  mode = 'coach', // 'player' | 'coach' | 'manager'
  worldlineMode = 'free', // 'free' | 'anchored'
  userClubTag = '',
  userName = '主教练',
  userProfile = {},
  coachRoleOrigin = 'head_coach',
  coachAttributes = null,
  coachAdvantages = [],
  coachWeaknesses = [],
  familyBackground = 'ordinary',
  initialWealth = null,
  db = null,
  seasons = {},
  milestones = null,
  rookieClasses = null,
  regionalEraClubs = null,
  seed = 202603,
} = {}) {
  const startNum = Math.max(1, Math.min(16, seasonIdToNum(startSeason)));
  const startSid = seasonNumToId(startNum);
  const startYear = seasonNumToYear(startNum);
  const rng = makeEraRng(seed + startNum * 997);
  const seasonObj = seasons?.[startSid] || {};
  const baseTeams = Array.isArray(seasonObj.teams) ? seasonObj.teams : [];
  const baseTagSet = new Set(baseTeams.map((t) => String(t.tag || '').trim().toUpperCase()));
  const extraTeams = (regionalEraClubs?.seasons?.[startSid] || []).filter(
    (t) => t?.tag && !baseTagSet.has(String(t.tag).trim().toUpperCase())
  );
  const seasonTeams = [...baseTeams, ...extraTeams];

  const clubs = {};
  const players = {};
  const assignedKeys = new Set();
  const usedCoachIds = new Set();

  for (const t of seasonTeams) {
    const tag = String(t.tag || '').trim().toUpperCase();
    if (!tag) continue;
    const region = t.region || resolveClubRegion(tag, db);
    const tier = t.tier || '中游劲旅';
    const mgr = resolveClubManagerForYear(db, tag, startYear);
    const rosterKeys = {};
    const rawRoster = t.roster || {};

    for (const role of ROLES) {
      const rawIgn = String(rawRoster[role] || `${tag}_${role}`).trim();
      const found = findDbPersonByIgn(db, rawIgn);
      const pKey = found ? found.key : `${tag}_${role}_${rawIgn}`.toLowerCase();
      const dbP = found?.person;
      const st = dbP?.seasonStats?.[startSid];
      const allOvrs = dbP?.seasonStats
        ? Object.values(dbP.seasonStats).map((x) => Number(x?.ovr) || 75)
        : [];
      const baseOvr = Number(st?.ovr) || (allOvrs.length ? Math.round(allOvrs[0]) : getTierBaseOvr(tier));
      const peakOvr = allOvrs.length ? Math.max(...allOvrs) : Math.min(93, baseOvr + 5);
      const birthYear = parseBirthYearFromSummary(dbP?.summary, startYear - 20);
      const age = Math.max(17, Math.min(33, startYear - birthYear));

      rosterKeys[role] = pKey;
      assignedKeys.add(pKey);
      const defaultRegNat = region === 'LCK' ? 'KR' : region === 'LEC' ? 'EU' : region === 'LCS' ? 'NA' : region === 'PCS' ? 'TW' : 'CN';
      const nat = inferPersonNationality(dbP, defaultRegNat, pKey);
      players[pKey] = {
        key: pKey,
        id: dbP?.id || rawIgn,
        name: dbP?.name || rawIgn,
        role,
        nationality: nat,
        clubTag: tag,
        ovr: baseOvr,
        potential: Math.min(99, Math.max(peakOvr, baseOvr + (age <= 20 ? 5 : 2))),
        age,
        birthYear,
        retired: false,
        morale: 0,
        condition: 94,
        contractYears: 1 + Math.floor(rng() * 3),
        salary: estimatePlayerSalary(baseOvr, startNum),
        careerTitles: 0,
        isGeneratedRookie: false,
        signatures: (dbP?.signatures || []).slice(0, 4),
      };
    }

    // 为每支战队生成真实感替补（最优先载入 benchSubs 历史轮换第六人如 S12 BLG Uzi / S8 RNG Karsa / S5 SKT Easyhoon，其次 summerRoster，不足 2 人再补青训替补！）
    const benchKeys = [];
    const benchCandidates = [];
    if (Array.isArray(t.benchSubs)) {
      for (const sb of t.benchSubs) {
        if (sb && sb.ign) benchCandidates.push({ role: sb.role || 'MID', ign: String(sb.ign).trim(), priority: true });
      }
    }
    const summer = t.summerRoster || {};
    for (const role of ROLES) {
      const sIgn = String(summer[role] || '').trim();
      if (!sIgn || sIgn.toLowerCase() === String(rawRoster[role] || '').trim().toLowerCase()) continue;
      benchCandidates.push({ role, ign: sIgn, priority: false });
    }
    for (const cand of benchCandidates) {
      const { role, ign: sIgn, priority } = cand;
      if (!sIgn) continue;
      const found = findDbPersonByIgn(db, sIgn);
      const bKey = found ? found.key : `${tag}_sub_${role}_${sIgn}`.toLowerCase();
      const maxBench = priority ? 4 : 3;
      if (assignedKeys.has(bKey) || benchKeys.length >= maxBench) continue;
      const dbP = found?.person;
      const st = dbP?.seasonStats?.[startSid];
      const ovr = Number(st?.ovr) || Math.max(72, getTierBaseOvr(tier) - 4);
      const birthYear = parseBirthYearFromSummary(dbP?.summary, startYear - 19);
      const defaultBenchNat = region === 'LCK' ? 'KR' : region === 'LEC' ? 'EU' : region === 'LCS' ? 'NA' : region === 'PCS' ? 'TW' : 'CN';
      players[bKey] = {
        key: bKey,
        id: dbP?.id || sIgn,
        name: dbP?.name || sIgn,
        role,
        nationality: inferPersonNationality(dbP, defaultBenchNat, bKey),
        clubTag: tag,
        ovr,
        potential: Math.min(95, ovr + 5),
        age: Math.max(17, startYear - birthYear),
        birthYear,
        retired: false,
        morale: 0,
        condition: 95,
        contractYears: 2,
        salary: estimatePlayerSalary(ovr, startNum),
        careerTitles: 0,
        isGeneratedRookie: false,
        signatures: (dbP?.signatures || []).slice(0, 3),
      };
      assignedKeys.add(bKey);
      benchKeys.push(bKey);
    }
    const benchRoles = ['TOP', 'JUG', 'MID', 'ADC', 'SUP'];
    let rbIdx = 0;
    while (benchKeys.length < 2) {
      const r = benchRoles[(Math.floor(rng() * 5) + rbIdx++) % 5];
      if (benchKeys.some((bk) => players[bk]?.role === r)) continue;
      const sub = makeBenchRookie(tag, r, startNum, rng, '替补', region);
      players[sub.key] = sub;
      assignedKeys.add(sub.key);
      benchKeys.push(sub.key);
    }

    const budget = estimateClubBudget(tier);
    const payroll = [...Object.values(rosterKeys), ...benchKeys].reduce((sum, pk) => sum + (players[pk]?.salary || 80), 0);
    const histCoach = db ? resolveTeamCoach(db, tag, startSid, region, [...usedCoachIds]) : null;
    const isRealCoach = Boolean(histCoach && !histCoach.isFallback && histCoach.id);
    if (isRealCoach) {
      usedCoachIds.add(String(histCoach.id).toLowerCase());
      if (histCoach.name) usedCoachIds.add(String(histCoach.name).toLowerCase());
    }
    const realCoachName = isRealCoach ? (histCoach.id || histCoach.name) : `${tag} 主教练`;

    clubs[tag] = {
      tag,
      fullName: db?.clubs?.[resolveClubKey(db, tag)]?.fullName || tag,
      region,
      tier,
      style: t.style || '均衡运营',
      manager: mgr,
      coachKey: isRealCoach ? String(histCoach.id || histCoach.name || '').toLowerCase() : '',
      coachName: realCoachName,
      roster: rosterKeys,
      bench: benchKeys,
      wins: 0,
      losses: 0,
      gameWins: 0,
      gameLosses: 0,
      streak: 0,
      titles: [],
      isCustom: false,
      // V3.1 预留俱乐部经营字段
      finance: {
        budget,
        cash: Math.round(budget * 0.45),
        payroll,
        sponsorTier: budget >= 3000 ? 'S' : budget >= 1800 ? 'A' : 'B',
      },
    };
  }

  // 把起始赛季及之前已出道但未在首发名单中的真实选手纳入自由市场
  const freeAgents = [];
  if (rookieClasses?.classes) {
    for (let sn = Math.max(1, startNum - 2); sn <= startNum; sn++) {
      const cls = rookieClasses.classes[seasonNumToId(sn)] || [];
      for (const rk of cls) {
        if (assignedKeys.has(rk.key)) continue;
        const age = Math.max(17, startYear - (rk.birthYear || startYear - 19));
        if (age > 29) continue;
        players[rk.key] = {
          key: rk.key,
          id: rk.id,
          name: rk.name,
          role: rk.role,
          nationality: inferPersonNationality(db?.people?.[rk.key], rk.nationality || 'CN', rk.key),
          clubTag: null,
          ovr: rk.debutOvr,
          potential: rk.potential,
          age,
          birthYear: rk.birthYear || startYear - 19,
          retired: false,
          morale: 0,
          condition: 94,
          contractYears: 0,
          salary: estimatePlayerSalary(rk.debutOvr, startNum),
          careerTitles: 0,
          isGeneratedRookie: false,
          signatures: rk.signatures || [],
        };
        assignedKeys.add(rk.key);
        freeAgents.push(rk.key);
      }
    }
  }
  // 同时从全库筛选当年/前一年仍有职业数据但暂未在首发名单的真实选手（如待业老将、休赛期试训选手），让自由市场开局即有真实大牌与即战力！
  if (db?.people) {
    const prevSid = startNum > 1 ? seasonNumToId(startNum - 1) : '';
    const extraFa = [];
    for (const [pk, p] of Object.entries(db.people)) {
      if (assignedKeys.has(pk) || !(p.types || []).includes('选手')) continue;
      const stCur = p.seasonStats?.[startSid];
      const stPrev = prevSid ? p.seasonStats?.[prevSid] : null;
      const st = stCur || stPrev;
      if (!st) continue;
      const birthYear = parseBirthYearFromSummary(p.summary, startYear - 21);
      const age = Math.max(17, Math.min(31, startYear - birthYear));
      if (age > 30) continue;
      const allOvrs = Object.values(p.seasonStats || {}).map((x) => Number(x?.ovr) || 74);
      const baseOvr = Number(st.ovr) || 76;
      const peakOvr = allOvrs.length ? Math.max(...allOvrs) : Math.min(92, baseOvr + 3);
      const role = inferPersonRole(p, p.role || 'MID', startNum);
      extraFa.push({ pk, p, baseOvr, peakOvr, age, birthYear, role });
    }
    extraFa.sort((a, b) => b.baseOvr - a.baseOvr);
    for (const item of extraFa.slice(0, 40)) {
      const { pk, p, baseOvr, peakOvr, age, birthYear, role } = item;
      players[pk] = {
        key: pk,
        id: p.id || pk,
        name: p.name || p.id || pk,
        role,
        nationality: inferPersonNationality(p, 'CN', pk),
        clubTag: null,
        ovr: baseOvr,
        potential: Math.min(99, Math.max(peakOvr, baseOvr + (age <= 21 ? 4 : 1))),
        age,
        birthYear,
        retired: false,
        morale: 0,
        condition: 93,
        contractYears: 0,
        salary: estimatePlayerSalary(baseOvr, startNum),
        careerTitles: 0,
        isGeneratedRookie: false,
        signatures: p.signatures || [],
      };
      assignedKeys.add(pk);
      freeAgents.push(pk);
    }
  }

  // 选定玩家俱乐部
  const clubTags = Object.keys(clubs);
  const pickedClub =
    clubs[String(userClubTag || '').toUpperCase()]?.tag ||
    clubTags.find((tg) => clubs[tg].region === 'LPL') ||
    clubTags[0] ||
    'BLG';
  if (clubs[pickedClub] && mode === 'coach') {
    clubs[pickedClub].coachKey = '';
    clubs[pickedClub].coachName = userName || '主教练';
  }

  // 载入起始年份之前的真实历史编年史（< startYear 按史实，>= startYear 动态演进！）
  const chronicle = [];
  if (milestones?.seasons) {
    for (let sn = 1; sn < startNum; sn++) {
      const sid = seasonNumToId(sn);
      const ms = milestones.seasons[sid];
      if (!ms) continue;
      chronicle.push({
        year: ms.year,
        season: sid,
        type: 'HISTORICAL',
        title: `${ms.year}（${sid}）史实纪要：${ms.name}`,
        detail: (ms.historicalHighlights || []).slice(0, 2).join('；') || ms.identity || ms.name,
      });
    }
    const curMs = milestones.seasons[startSid];
    if (curMs) {
      chronicle.push({
        year: startYear,
        season: startSid,
        type: 'ERA_START',
        title: `${startYear}（${startSid}）新纪元开启 · 历史分歧点确立`,
        detail: `${(curMs.environmentEvents || []).join('；')}。世界线模式：${worldlineMode === 'anchored' ? '历史锚定线' : '自由沙盒线'}。`,
      });
    }
  }

  const targetRank = /顶级|豪门|争冠/.test(clubs[pickedClub]?.tier || '')
    ? 2
    : /劲旅|强队|上游/.test(clubs[pickedClub]?.tier || '')
      ? 4
      : 6;

  const isInterimOrigin = ['analyst', 'youth_coach', 'assistant_coach', 'interim_head'].includes(coachRoleOrigin);
  const origRoleLabelMap = {
    analyst: '数据分析师',
    youth_coach: '青训/二队教练',
    assistant_coach: '一队助教',
    interim_head: '代理主教练',
    head_coach: '正式主教练',
    ex_pro_coach: '前职业选手',
    director: '赛训总监',
  };
  const origRoleLabel = origRoleLabelMap[coachRoleOrigin] || '正式主教练';
  const coachJobTitle = coachRoleOrigin === 'director' ? '赛训总监兼主教练' : isInterimOrigin ? '代理主教练' : '正式主教练';
  const baseAttrs = {
    draft: 76,
    macro: 76,
    adapt: 75,
    morale: 75,
    scouting: 74,
    composure: 75,
    ...(coachAttributes && typeof coachAttributes === 'object' ? coachAttributes : {}),
  };
  const wealthMap = { ordinary: 18, well_off: 120, tycoon: 2800 };
  const startWealth = Number.isFinite(Number(initialWealth)) && initialWealth !== null
    ? Number(initialWealth)
    : (wealthMap[familyBackground] ?? 18);

  const world = {
    meta: {
      version: '3.0.0',
      mode,
      primaryRole: mode,
      hasExProBackground: coachRoleOrigin === 'ex_pro_coach' || mode === 'player',
      activeHats: {
        player: mode === 'player',
        coach: mode === 'coach',
        gm: mode === 'gm',
        owner: mode === 'owner',
      },
      startSeason: startSid,
      startYear,
      currentSeason: startSid,
      currentSeasonNum: startNum,
      currentYear: startYear,
      splitIndex: 0, // 0=春季赛/第一赛段, 1=夏季赛/季后赛与世界赛, 2=休赛期
      splitName: startNum >= 15 ? '第一赛段常规赛' : '春季常规赛',
      week: 1,
      worldlineMode: worldlineMode === 'anchored' ? 'anchored' : 'free',
      userClubTag: pickedClub,
      userRegion: clubs[pickedClub]?.region || 'LPL',
      userName: userName || (mode === 'coach' ? '主教练' : '职业选手'),
      userProfile: { ...userProfile },
      pendingStorySync: false,
      lastSyncedSummary: '',
      lastSyncedAt: null,
      seed,
      rngState: (seed + 7919) >>> 0,
    },
    userCareer: {
      jobTitle: mode === 'coach'
        ? coachJobTitle
        : mode === 'owner'
          ? '俱乐部老板（Owner）'
          : mode === 'gm'
            ? '俱乐部总经理（GM）'
            : (userProfile.roleTitle || '职业选手'),
      familyBackground: familyBackground || 'ordinary',
      personalWealth: startWealth, // 万 RMB
      ownerThreshold: 5000, // 收购/建队参考门槛（万 RMB）
      careerHistory: [
        {
          year: startYear,
          season: startSid,
          clubTag: pickedClub,
          roleTitle: mode === 'coach'
            ? (isInterimOrigin ? `${coachJobTitle}（原${origRoleLabel}）` : coachJobTitle)
            : mode === 'owner'
              ? '俱乐部老板（Owner）'
              : mode === 'gm'
                ? '俱乐部总经理（GM）'
                : (userProfile.roleTitle || '职业选手'),
          note: mode === 'coach'
            ? (isInterimOrigin ? `由${origRoleLabel}临危受命暂任 ${pickedClub} 代理主教练` : `正式上任 ${pickedClub} ${coachJobTitle}`)
            : mode === 'owner'
              ? `正式入主 ${pickedClub} 成为全资大老板`
              : mode === 'gm'
                ? `正式出任 ${pickedClub} 俱乐部总经理（GM）`
                : `加盟 ${pickedClub} 开启职业选手生涯`,
        },
      ],
    },
    userCoach: {
      name: userName || '主教练',
      clubTag: pickedClub,
      roleOrigin: coachRoleOrigin || 'head_coach',
      originalRole: origRoleLabel,
      jobTitle: coachJobTitle,
      isInterim: isInterimOrigin,
      interimWins: 0,
      interimTargetWins: 3,
      jobStatus: 'employed', // 'employed' | 'free_agent'
      reputation: coachRoleOrigin === 'director' ? 86 : isInterimOrigin ? 69 : 75,
      boardTrust: coachRoleOrigin === 'director' ? 84 : isInterimOrigin ? 72 : 76,
      warnings: 0,
      careerWins: 0,
      careerLosses: 0,
      attributes: baseAttrs,
      advantages: Array.isArray(coachAdvantages) ? [...coachAdvantages] : [],
      weaknesses: Array.isArray(coachWeaknesses) ? [...coachWeaknesses] : [],
      seasonTarget: `常规赛前 ${targetRank} 名并冲击季后赛`,
      targetRank,
      titles: [],
      trainingFocus: null, // 'hero_pool' | 'team_synergy' | 'mental_rest'
      nextMatchPlan: null, // { earlyPlan, fightPlan }
      pendingOffers: [],
      wishlistHistory: [],
    },
    clubs,
    players,
    freeAgents,
    customClubs: [], // V3.1 预留
    schedule: [],
    currentMatchIndex: 0,
    chronicle,
    transferNews: [],
    seasonEnvironment: milestones?.seasons?.[startSid]?.environmentEvents || [],
    seasonMemes: milestones?.seasons?.[startSid]?.memes || [],
    seasonPatches: milestones?.seasons?.[startSid]?.patches || [],
    seasonCalendar: buildSeasonCalendarStages(startSid, startYear, milestones?.seasons?.[startSid] || null),
  };

  world.schedule = buildSplitSchedule(world);
  ensureTournamentAndHofState(world);
  return world;
}

export function buildSeasonCalendarStages(seasonId = 'S15', year = 2025, ms = null) {
  const num = seasonIdToNum(seasonId);
  const rawCal = Array.isArray(ms?.calendar) ? ms.calendar : [];
  const stages = [
    { key: 'spring_reg', splitIndex: 0, label: num >= 15 ? '第一赛段常规赛' : '春季常规赛', month: '1–3月', bo: num >= 15 ? '全局BP BO5' : 'BO3' },
    { key: 'spring_po', splitIndex: 0, label: num >= 15 ? '第一赛段季后赛' : '春季季后赛', month: '4月', bo: 'BO5' },
  ];
  if (num >= 15) {
    stages.push({ key: 'first_stand', splitIndex: 0, label: '先锋赛 First Stand', month: '3月', bo: '全局BP BO5' });
  }
  if (num >= 5) {
    stages.push({ key: 'msi', splitIndex: 0, label: `${year} MSI 季中冠军赛`, month: '5月', bo: 'BO5' });
  }
  if (num >= 7 && num <= 9) {
    stages.push({ key: 'rift_rivals', splitIndex: 1, label: `${year} 洲际对抗赛`, month: '7月', bo: 'BO5 接力' });
  }
  stages.push(
    { key: 'summer_reg', splitIndex: 1, label: '夏季常规赛', month: '6–8月', bo: 'BO3' },
    { key: 'summer_po', splitIndex: 1, label: '夏季季后赛与冒泡赛', month: '8–9月', bo: 'BO5' },
    { key: 'worlds', splitIndex: 1, label: `${year} ${seasonId} 全球总决赛`, month: '10–11月', bo: 'BO5' },
    { key: 'offseason', splitIndex: 2, label: '年度休赛期 · 冬季转会窗', month: '11–12月', bo: '转会期' }
  );
  if (num >= 4) {
    stages.push({ key: 'demacia_cup', splitIndex: 2, label: `${year} 德玛西亚杯（LPL 冬季新阵首秀）`, month: '12月', bo: 'BO1/BO5' });
  }
  return {
    stages,
    historicalNotes: rawCal.slice(0, 6),
  };
}

/**
 * 供独立「📅 赛程」页面读取的全赛季赛程总览（区分首年历史赛历模式 vs 后续动态排名编排模式）
 */
export function getFullScheduleOverview(world) {
  if (!world) return null;
  const userTag = world.meta.userClubTag;
  const isInitialSeason = world.meta.currentSeasonNum === seasonIdToNum(world.meta.startSeason);
  const all = world.schedule || [];
  const userMatches = all.filter((m) => m.isUserMatch || (userTag && (m.blueTag === userTag || m.redTag === userTag)));
  const userCompleted = userMatches.filter((m) => m.played);
  const userUpcoming = userMatches.filter((m) => !m.played);
  const recentLeagueResults = all
    .filter((m) => m.played && m.region === world.meta.userRegion)
    .slice(-10)
    .reverse();

  return {
    seasonId: world.meta.currentSeason,
    year: world.meta.currentYear,
    splitIndex: world.meta.splitIndex,
    splitName: world.meta.splitName,
    week: world.meta.week,
    scheduleMode: isInitialSeason ? 'historical' : 'dynamic',
    scheduleModeLabel: isInitialSeason
      ? `首年真实历史赛历与赛制（${world.meta.currentYear} ${world.meta.currentSeason}）`
      : `按上季战绩种子与当年赛制动态编排（${world.meta.currentYear} ${world.meta.currentSeason}）`,
    calendar: world.seasonCalendar || buildSeasonCalendarStages(world.meta.currentSeason, world.meta.currentYear),
    userCompleted,
    userUpcoming,
    recentLeagueResults,
  };
}

/**
 * 2. 为当前赛季构建紧凑而有沉浸感的双赛段赛程表（每个赛区循环对阵 + 季后赛决战节点）
 */
export function buildSplitSchedule(world) {
  const rng = makeEraRng(world.meta.rngState + world.meta.currentSeasonNum * 313 + world.meta.splitIndex * 97);
  const seasonId = world.meta.currentSeason;
  const year = world.meta.currentYear;
  const splitIdx = world.meta.splitIndex || 0;
  const isSecondHalf = splitIdx === 1;
  const baseMonth = isSecondHalf ? 6 : 1;
  const userTag = world.meta.userClubTag;
  const schedule = [];

  // 按赛区分组生成常规赛单循环对阵（首年按历史强弱/热门宿敌排焦点周；后续赛季按战绩与战力种子动态编排！）
  const isInitialSeason = world.meta.currentSeasonNum === seasonIdToNum(world.meta.startSeason);
  const byRegion = {};
  for (const c of Object.values(world.clubs)) {
    if (!byRegion[c.region]) byRegion[c.region] = [];
    byRegion[c.region].push(c.tag);
  }

  let matchSeq = 1;
  for (const [region, tags] of Object.entries(byRegion)) {
    if (tags.length < 2) continue;
    // 确定性洗牌打乱首尾序列，避免前 5 周全是前 5 强单方面暴打倒数 5 名导致满屏 5-0 (+10) 全胜榜！
    const ordered = [...tags];
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    }
    const maxRounds = Math.min(ordered.length - 1, 7);
    const teams = ordered.length % 2 === 0 ? ordered : [...ordered, '__BYE__'];
    const half = teams.length / 2;
    const blueCount = Object.fromEntries(ordered.map((t) => [t, 0]));

    for (let r = 0; r < maxRounds; r++) {
      const week = r + 1;
      const day = Math.min(28, 5 + week * 3);
      const month = Math.min(11, baseMonth + Math.floor((week - 1) / 2));
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const eventName = isSecondHalf
        ? `${year} ${region} 夏季赛`
        : (world.meta.currentSeasonNum >= 15 && region === 'LPL' ? `${year} LPL 第一赛段` : `${year} ${region} 春季赛`);
      const fmt = resolveMatchFormat({ seasonId, date: dateStr, region, eventName, roundName: '常规赛' });

      for (let i = 0; i < half; i++) {
        const a = teams[i];
        const b = teams[teams.length - 1 - i];
        if (a === '__BYE__' || b === '__BYE__') continue;
        // 严格按各队累计主场(蓝方)次数均衡分配，确保主/客（蓝/红方）交替出现！
        const aBlue = blueCount[a] ?? 0;
        const bBlue = blueCount[b] ?? 0;
        const aIsBlue = aBlue !== bBlue ? aBlue < bBlue : ((r + i) % 2 === 0);
        const blueTag = aIsBlue ? a : b;
        const redTag = aIsBlue ? b : a;
        blueCount[blueTag] = (blueCount[blueTag] || 0) + 1;
        const isEmployed = world.meta.mode === 'gm'
          ? world.ownerState?.gmJobStatus !== 'fired_free_agent'
          : (world.meta.mode !== 'coach' || world.userCoach?.jobStatus === 'employed');
        const isUserMatch = Boolean(userTag && (blueTag === userTag || redTag === userTag) && isEmployed);
        schedule.push({
          id: `${seasonId}_SP${splitIdx}_W${week}_${matchSeq++}`,
          stage: 'regular',
          week,
          dateStr,
          region,
          blueTag,
          redTag,
          bo: fmt?.bo || 'BO3',
          eventName,
          roundName: `第 ${week} 周常规赛`,
          played: false,
          winnerTag: null,
          scoreText: '',
          isUserMatch,
        });
      }
      // 轮转配对
      const fixed = teams[0];
      const rest = teams.slice(1);
      rest.unshift(rest.pop());
      teams.splice(0, teams.length, fixed, ...rest);
    }
  }

  // 按周次排序，且同周把玩家比赛排在最后（这样推进到玩家比赛时，同周其他队战绩已实时更新！）
  schedule.sort((a, b) => a.week - b.week || (a.isUserMatch ? 1 : 0) - (b.isUserMatch ? 1 : 0));
  return schedule;
}

export function getClubAverageOvr(world, tag) {
  const club = world?.clubs?.[tag];
  if (!club) return 75;
  const ovrs = ROLES.map((r) => world.players?.[club.roster?.[r]]?.ovr || 75);
  return ovrs.reduce((a, b) => a + b, 0) / ovrs.length;
}

function quickSimulateAiMatch(world, match, rng) {
  const bAvg = getClubAverageOvr(world, match.blueTag);
  const rAvg = getClubAverageOvr(world, match.redTag);
  const boNum = match.bo === 'BO5' ? 5 : match.bo === 'BO1' ? 1 : 3;
  const needWins = Math.ceil(boNum / 2);
  // 真实竞技 Logistic 单局胜率曲线（高 6 分约 80% 单局胜率，保留 2:1 丢小局与小概率爆冷，告别满屏 5-0 +10 零封机器！）
  const pBlue = Math.max(0.10, Math.min(0.90, 1 / (1 + Math.exp(-(bAvg - rAvg) / 4.2))));
  let bw = 0;
  let rw = 0;
  while (bw < needWins && rw < needWins) {
    if (rng() < pBlue) bw += 1;
    else rw += 1;
  }
  const winnerTag = bw > rw ? match.blueTag : match.redTag;
  const loserTag = winnerTag === match.blueTag ? match.redTag : match.blueTag;
  match.played = true;
  match.winnerTag = winnerTag;
  match.scoreText = `${bw}:${rw}`;

  const wClub = world.clubs[winnerTag];
  const lClub = world.clubs[loserTag];
  if (wClub) {
    wClub.wins += 1;
    wClub.gameWins += Math.max(bw, rw);
    wClub.gameLosses += Math.min(bw, rw);
    wClub.streak = wClub.streak >= 0 ? wClub.streak + 1 : 1;
  }
  if (lClub) {
    lClub.losses += 1;
    lClub.gameWins += Math.min(bw, rw);
    lClub.gameLosses += Math.max(bw, rw);
    lClub.streak = lClub.streak <= 0 ? lClub.streak - 1 : -1;
  }
  return { winnerTag, loserTag, scoreText: match.scoreText };
}

export function getRegionStandings(world, region = null) {
  const reg = region || world?.meta?.userRegion || 'LPL';
  return Object.values(world?.clubs || {})
    .filter((c) => c.region === reg)
    .map((c) => {
      const total = c.wins + c.losses;
      return {
        tag: c.tag,
        fullName: c.fullName,
        region: c.region,
        wins: c.wins,
        losses: c.losses,
        gameDiff: (c.gameWins || 0) - (c.gameLosses || 0),
        winRate: total ? Math.round((c.wins / total) * 100) : 0,
        streak: c.streak || 0,
        avgOvr: Number(getClubAverageOvr(world, c.tag).toFixed(1)),
      };
    })
    .sort((a, b) => b.wins - a.wins || b.gameDiff - a.gameDiff || b.avgOvr - a.avgOvr);
}

/**
 * 3. 推进全球赛程到下一场玩家比赛（后台静默算完期间全部 AI 赛程；强制检查剧情同步门禁！）
 */
export function advanceLeagueToNextUserMatch(world, { bypassStoryGate = false } = {}) {
  if (!world) return { ok: false, reason: 'NO_WORLD' };
  ensureTournamentAndHofState(world);
  if (world.meta.splitIndex === 2 && !world.tournament) {
    return {
      ok: false,
      reason: 'ALREADY_IN_OFFSEASON',
      enteredOffseason: true,
      message: '当前已进入冬季休赛期转会窗，请先在休赛期页面完成跨年演进！',
    };
  }
  if (world.meta.pendingStorySync && !bypassStoryGate) {
    return {
      ok: false,
      reason: 'STORY_SYNC_REQUIRED',
      message: '请先将上一场赛后战报同步至酒馆正文、待 AI 演绎完该段剧情后再推进下一比赛日！',
    };
  }
  const isPureCoach = world.meta.mode === 'coach' && !world.meta.activeHats?.owner && !world.meta.activeHats?.gm;
  if (isPureCoach && world.userCoach?.jobStatus === 'free_agent') {
    return {
      ok: false,
      reason: 'COACH_UNEMPLOYED',
      message: '你当前处于下课/自由教练状态，请先在自由教练市场接手一支新俱乐部后再推进赛程！',
    };
  }
  const isFiredGm = world.ownerState?.identityType === 'gm' && world.ownerState?.gmJobStatus === 'fired_free_agent';
  if (isFiredGm) {
    return {
      ok: false,
      reason: 'GM_UNEMPLOYED',
      message: '你已被原俱乐部董事会解雇，请先接手新俱乐部 Offer 后再推进赛程！',
    };
  }

  // V3.1 Wave 2 (BP-08)：若当前处于季后赛 / 先锋赛 / MSI / 全球总决赛 / 德杯，优先按杯赛签表推进！
  if (world.tournament) {
    const tour = world.tournament;
    if (!tour.finished) {
      const step = advanceTournamentOneRound(world, { stopOnUserMatch: true });
      if (step.nextMatch) {
        return {
          ok: true,
          nextMatch: step.nextMatch,
          simulatedCount: step.simulatedCount,
          simulatedHighlights: (step.highlights || []).slice(-6),
          standings: getRegionStandings(world, world.meta.userRegion),
          tournament: world.tournament,
          splitEnded: false,
        };
      }
      if (step.finished) {
        return {
          ok: true,
          nextMatch: null,
          simulatedCount: step.simulatedCount,
          simulatedHighlights: (step.highlights || []).slice(-6),
          standings: getRegionStandings(world, world.meta.userRegion),
          tournament: world.tournament,
          tournamentFinished: true,
          splitEnded: true,
          splitSummary: `🏆 ${tour.name}决出最终冠军：${tour.championTag}（FMVP：${tour.fmvp?.ign || '核心'}）！`,
        };
      }
      return {
        ok: true,
        nextMatch: null,
        simulatedCount: step.simulatedCount,
        simulatedHighlights: (step.highlights || []).slice(-6),
        standings: getRegionStandings(world, world.meta.userRegion),
        tournament: world.tournament,
        spectatingRoundDone: true,
        splitEnded: false,
        splitSummary: `📺 ${tour.name}已完成本轮 AI 对决，可继续观战下一轮或任选强强对话推演详细赛况！`,
      };
    }
    const trans = completeCurrentTournamentAndTransition(world, { buildScheduleFn: buildSplitSchedule });
    return {
      ok: true,
      nextMatch: world.tournament ? getNextTournamentUserMatch(world) : null,
      simulatedCount: 0,
      simulatedHighlights: [],
      standings: getRegionStandings(world, world.meta.userRegion),
      tournament: world.tournament,
      splitEnded: true,
      enteredOffseason: Boolean(trans.enteredOffseason),
      enteredTournament: Boolean(world.tournament),
      splitSummary: trans.message,
    };
  }

  const rng = makeEraRng(world.meta.rngState + (world.currentMatchIndex || 0) * 131);
  world.meta.rngState = (world.meta.rngState + 4099) >>> 0;

  let simulatedCount = 0;
  const simulatedHighlights = [];

  for (let i = 0; i < world.schedule.length; i++) {
    const m = world.schedule[i];
    if (m.played) continue;
    world.meta.week = m.week || world.meta.week;

    if (m.isUserMatch) {
      world.currentMatchIndex = i;
      return {
        ok: true,
        nextMatch: m,
        simulatedCount,
        simulatedHighlights: simulatedHighlights.slice(-6),
        standings: getRegionStandings(world, world.meta.userRegion),
        splitEnded: false,
      };
    }

    const res = quickSimulateAiMatch(world, m, rng);
    simulatedCount += 1;
    if (m.region === world.meta.userRegion || m.stage !== 'regular') {
      simulatedHighlights.push(`[${m.region}] ${m.blueTag} ${res.scoreText} ${m.redTag}（${res.winnerTag} 胜）`);
    }
  }

  // 本赛段常规赛全部打完 → 结算常规赛第一并正式切入季后赛（后续接续先锋赛 / MSI / 全球总决赛完整闭环！）
  const regionRank = getRegionStandings(world, world.meta.userRegion);
  const champTag = regionRank[0]?.tag || world.meta.userClubTag;
  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'SPLIT_END',
    title: `${world.meta.currentYear} ${world.meta.splitName}常规赛收官 · ${champTag} 斩获常规赛第一`,
    detail: `前三名：${regionRank.slice(0, 3).map((x, idx) => `#${idx + 1} ${x.tag}(${x.wins}-${x.losses})`).join(' / ')}`,
  });

  if (world.meta.splitIndex === 0) {
    const tRes = startTournament(world, 'SPRING_PLAYOFFS');
    const tour = tRes.tournament;
    return {
      ok: true,
      nextMatch: getNextTournamentUserMatch(world),
      simulatedCount,
      simulatedHighlights: simulatedHighlights.slice(-6),
      standings: regionRank,
      tournament: tour,
      splitEnded: true,
      enteredTournament: true,
      enteredOffseason: false,
      splitSummary: `${world.meta.currentYear} 春季常规赛收官！已正式进入「${tour.name}」（${tour.userQualified ? '你已晋级，随时可切紧凑/完整双败赛制' : '未晋级 · 已开启赛外观战/二路推演模式'}）！`,
    };
  }

  // 夏季常规赛收官 → 正式进入夏季季后赛（后续接续全球总决赛 Worlds！）
  const tRes = startTournament(world, 'SUMMER_PLAYOFFS');
  const tour = tRes.tournament;
  return {
    ok: true,
    nextMatch: getNextTournamentUserMatch(world),
    simulatedCount,
    simulatedHighlights: simulatedHighlights.slice(-6),
    standings: regionRank,
    tournament: tour,
    splitEnded: true,
    enteredTournament: true,
    enteredOffseason: false,
    splitSummary: `${world.meta.currentYear} 夏季常规赛收官！已正式进入「${tour.name}」（${tour.userQualified ? '晋级冲击银龙杯与世界赛门票' : '未晋级 · 可观战季后赛与全球总决赛'}）！`,
  };
}

/**
 * 4. 记录玩家本场比赛结果，并立刻开启剧情强同步门禁（pendingStorySync = true）
 */
export function recordUserMatchResult(world, { matchId, winnerTag, scoreText = '2:0', mvpIgn = '', summaryNote = '' } = {}) {
  if (!world) return { ok: false, reason: 'NO_WORLD' };
  ensureTournamentAndHofState(world);
  const tourMatch = world.tournament?.matches?.find((x) => x.id === matchId) || null;
  if (tourMatch) {
    const tRec = recordTournamentMatchResult(world, tourMatch.id, { winnerTag, scoreText, mvpIgn });
    if (!tRec.ok) return tRec;
    const userTag = String(world.meta.userClubTag || '').toUpperCase();
    const userWon = String(tRec.match.winnerTag || '').toUpperCase() === userTag;
    if (world.ownerState) {
      world.ownerState.fanApproval = Math.max(5, Math.min(100, (world.ownerState.fanApproval || 72) + (userWon ? 4 : -3)));
    }
    if (world.userCoach && (world.meta.mode === 'coach' || Boolean(world.meta.activeHats?.coach))) {
      if (userWon) {
        world.userCoach.careerWins += 1;
        world.userCoach.reputation = Math.min(99, (world.userCoach.reputation || 75) + 3);
        world.userCoach.boardTrust = Math.min(100, (world.userCoach.boardTrust || 75) + 6);
      } else {
        world.userCoach.careerLosses += 1;
        world.userCoach.boardTrust = Math.max(0, (world.userCoach.boardTrust || 75) - 5);
      }
      world.userCoach.trainingFocus = null;
      world.userCoach.nextMatchPlan = null;
      world.userCoach.activeLockerBuff = null;
      world.userCoach.prevMatchPlan = null;
    }
    world.meta.pendingStorySync = true;
    world.meta.lastStorySyncNote = summaryNote || `${tourMatch.eventName} ${tourMatch.roundName}：${tourMatch.blueTag} ${scoreText} ${tourMatch.redTag}`;
    return { ok: true, match: tourMatch, userWon, fired: false, warningMsg: '', tournament: world.tournament, tournamentFinished: Boolean(tRec.finished) };
  }
  const m = world.schedule.find((x) => x.id === matchId) || world.schedule[world.currentMatchIndex];
  if (!m) return { ok: false, reason: 'MATCH_NOT_FOUND' };
  if (m.played) return { ok: false, reason: 'ALREADY_PLAYED' };

  const userTag = world.meta.userClubTag;
  const winUpper = String(winnerTag || '').toUpperCase();
  const blueUpper = String(m.blueTag || '').toUpperCase();
  const redUpper = String(m.redTag || '').toUpperCase();
  const isDraw = winUpper === 'DRAW' || winUpper === '';
  const bWon = !isDraw && winUpper === blueUpper;
  const rWon = !isDraw && winUpper === redUpper;
  const userWon = !isDraw && winUpper === String(userTag || '').toUpperCase();
  const [bwStr, rwStr] = String(scoreText || '2:0').split(':');
  const bw = Number.isFinite(Number(bwStr)) ? Number(bwStr) : (bWon ? 2 : 0);
  const rw = Number.isFinite(Number(rwStr)) ? Number(rwStr) : (rWon ? 2 : 0);

  m.played = true;
  m.winnerTag = isDraw ? 'DRAW' : (bWon ? m.blueTag : m.redTag);
  m.scoreText = `${bw}:${rw}`;

  const bClub = world.clubs[m.blueTag];
  const rClub = world.clubs[m.redTag];
  if (bClub && rClub) {
    if (!isDraw) {
      bClub.wins += bWon ? 1 : 0;
      bClub.losses += bWon ? 0 : 1;
      bClub.streak = bWon ? (bClub.streak >= 0 ? bClub.streak + 1 : 1) : (bClub.streak <= 0 ? bClub.streak - 1 : -1);
      rClub.wins += rWon ? 1 : 0;
      rClub.losses += rWon ? 0 : 1;
      rClub.streak = rWon ? (rClub.streak >= 0 ? rClub.streak + 1 : 1) : (rClub.streak <= 0 ? rClub.streak - 1 : -1);
    }
    bClub.gameWins += bw;
    bClub.gameLosses += rw;
    rClub.gameWins += rw;
    rClub.gameLosses += bw;
  }

  // 更新教练战绩、声望与老板满意度（仅主角本人执教时结算 userCoach；若老板已雇专职主帅则更新主帅信任与舆情）
  let fired = false;
  let warningMsg = '';
  const os = world.ownerState;
  const isBossWithHiredCoach = Boolean(
    os &&
    (world.meta.mode === 'owner' || world.meta.mode === 'gm' || world.meta.activeHats?.owner || world.meta.activeHats?.gm) &&
    !world.meta.activeHats?.coach &&
    os.coachMode === 'hired' &&
    os.hiredCoach
  );
  if (os) {
    os.fanApproval = Math.max(5, Math.min(100, (os.fanApproval || 72) + (userWon ? 2 : -2)));
  }
  if (isBossWithHiredCoach) {
    os.hiredCoach.trust = Math.max(15, Math.min(100, (os.hiredCoach.trust || 78) + (userWon ? 2 : -3)));
    os.hiredCoach.activeLockerBuff = null;
    os.hiredCoach.prevMatchPlan = null;
  } else if (world.userCoach && (world.meta.mode === 'coach' || Boolean(world.meta.activeHats?.coach))) {
    const composure = Number(world.userCoach.attributes?.composure) || 75;
    const trustLoss = composure >= 86 ? 6 : composure <= 68 ? 10 : 8;
    if (userWon) {
      world.userCoach.careerWins += 1;
      if (world.userCoach.isInterim) {
        world.userCoach.interimWins = (world.userCoach.interimWins || 0) + 1;
      }
      world.userCoach.reputation = Math.min(99, world.userCoach.reputation + 2);
      world.userCoach.boardTrust = Math.min(100, world.userCoach.boardTrust + 5);
    } else {
      world.userCoach.careerLosses += 1;
      world.userCoach.reputation = Math.max(30, world.userCoach.reputation - 1);
      world.userCoach.boardTrust = Math.max(0, world.userCoach.boardTrust - trustLoss);
    }
  }
  if (world.userCareer && world.meta.mode !== 'owner') {
    const eraScale = getEraSalaryScale(world.meta.currentSeasonNum || 15);
    const bonus = Math.max(1, Math.round((userWon ? 12 : 4) * eraScale));
    world.userCareer.personalWealth = Math.round((Number(world.userCareer.personalWealth) || 0) + bonus);
  }
  const isPureCoachMode = world.meta.mode === 'coach' && !world.meta.activeHats?.owner && !world.meta.activeHats?.gm;
  if (isPureCoachMode && world.userCoach) {
    const myClub = world.clubs[userTag];
    if (myClub && myClub.streak <= -3 && world.userCoach.boardTrust <= 45) {
      world.userCoach.warnings += 1;
      warningMsg = `⚠️ 俱乐部管理层（${myClub.manager?.name || '管理层'}）因近期连败发出正式警告（第 ${world.userCoach.warnings} 次）！`;
    }
    if (world.userCoach.boardTrust <= 20 || world.userCoach.warnings >= 3) {
      fired = true;
      world.userCoach.jobStatus = 'free_agent';
      world.userCoach.clubTag = null;
      world.meta.userClubTag = null;
      if (myClub) {
        myClub.coachKey = '';
        myClub.coachName = `${myClub.tag} 临时主教练`;
      }
      for (const sm of world.schedule || []) {
        if (!sm.played) sm.isUserMatch = false;
      }
      world.userCoach.pendingOffers = buildFreeCoachJobOffers(world);
      world.chronicle.push({
        year: world.meta.currentYear,
        season: world.meta.currentSeason,
        type: 'COACH_FIRED',
        title: `${world.meta.currentYear} 主教练 ${world.userCoach.name} 遭 ${userTag} 解雇`,
        detail: `因战绩低于管理层预期，${userTag} 宣布换帅，${world.userCoach.name} 进入自由教练市场。`,
      });
    }
  }

  // 清除本场已消费的一次性赛训、战术板与局间休息室 Buff（杜绝跨场永久滞留！）
  if (world.userCoach) {
    world.userCoach.trainingFocus = null;
    world.userCoach.nextMatchPlan = null;
    world.userCoach.activeLockerBuff = null;
    world.userCoach.prevMatchPlan = null;
  }
  world.meta.pendingStorySync = true;
  world.meta.lastSyncedSummary = summaryNote || `${m.dateStr} ${m.eventName}：${m.blueTag} ${m.scoreText} ${m.redTag}（胜者：${winnerTag}${mvpIgn ? `，MVP：${mvpIgn}` : ''}）`;

  return {
    ok: true,
    userWon,
    fired,
    warningMsg,
    pendingStorySync: true,
    standings: getRegionStandings(world, world.meta.userRegion),
  };
}

export function buildFreeCoachJobOffers(world) {
  const rep = world?.userCoach?.reputation || 60;
  const all = Object.values(world?.clubs || {})
    .filter((c) => c.tag !== world?.meta?.userClubTag)
    .map((c) => ({
      tag: c.tag,
      region: c.region,
      tier: c.tier,
      avgOvr: Number(getClubAverageOvr(world, c.tag).toFixed(1)),
      managerName: c.manager?.name || `${c.tag} 经理`,
      minRep: /顶级|豪门/.test(c.tier) ? 78 : /劲旅|强队/.test(c.tier) ? 62 : 40,
    }))
    .filter((x) => rep >= x.minRep - 8)
    .sort((a, b) => (a.region === world.meta.userRegion ? -1 : 1) || b.avgOvr - a.avgOvr);
  return all.slice(0, 5);
}

export function acceptCoachJobOffer(world, targetClubTag) {
  const tag = String(targetClubTag || '').toUpperCase();
  const club = world?.clubs?.[tag];
  if (!club) return { ok: false, reason: 'CLUB_NOT_FOUND' };
  world.meta.userClubTag = tag;
  world.meta.userRegion = club.region;
  club.coachName = world.userCoach.name;
  world.userCoach.clubTag = tag;
  world.userCoach.jobStatus = 'employed';
  world.userCoach.boardTrust = 72;
  world.userCoach.warnings = 0;
  world.userCoach.pendingOffers = [];
  // 将未来未打完的赛程中该队的比赛标记为玩家比赛
  for (const m of world.schedule || []) {
    if (!m.played) {
      m.isUserMatch = m.blueTag === tag || m.redTag === tag;
    }
  }
  world.chronicle.push({
    year: world.meta.currentYear,
    season: world.meta.currentSeason,
    type: 'COACH_HIRED',
    title: `${world.meta.currentYear} ${world.userCoach.name} 正式出任 ${tag} 主教练`,
    detail: `${club.manager?.name || '管理层'} 宣布签下 ${world.userCoach.name} 执掌 ${tag} 教鞭。`,
  });
  return { ok: true, clubTag: tag, region: club.region };
}

export function markStorySynced(world, note = '') {
  if (!world?.meta) return { ok: false };
  world.meta.pendingStorySync = false;
  world.meta.lastSyncedAt = new Date().toISOString();
  if (note) world.meta.lastSyncedSummary = note;
  return { ok: true, pendingStorySync: false };
}

const REGION_HOME_NAT = { LPL: 'CN', LCK: 'KR', LEC: 'EU', LCS: 'NA', PCS: 'TW' };
const ALL_CHINESE_TENDENCY_CLUBS = new Set(['RNG', 'BLG', 'TES', 'OMG', 'WE']);
const FRANCHISE_LOYALTY_PAIRS = {
  faker: ['T1', 'SKT'],
  uzi: ['RNG', 'RYL'],
  rookie: ['IG'],
  showmaker: ['DK', 'DWG'],
  chovy: ['GEN'],
  knight: ['BLG', 'TES'],
  xiaohu: ['RNG'],
  bin: ['BLG'],
  keria: ['T1'],
  gumayusi: ['T1'],
  oner: ['T1'],
  zeus: ['T1'],
  meiko: ['EDG'],
  scout: ['EDG'],
  jackeylove: ['TES'],
  theshy: ['IG'],
  ming: ['RNG'],
  caps: ['G2'],
  bjergsen: ['TSM'],
  ruler: ['GEN', 'SSG'],
  clearlove: ['EDG'],
};

export function isImportForClub(player, clubRegion = 'LPL') {
  if (!player) return false;
  const reg = String(clubRegion || 'LPL').toUpperCase();
  const home = REGION_HOME_NAT[reg] || 'CN';
  const nat = String(player.nationality || home).toUpperCase();
  if (reg === 'LPL' && (nat === 'CN' || nat === 'TW' || nat === 'HK' || nat === 'MO')) return false;
  const idKey = String(player.key || player.id || player.ign || '').trim().toLowerCase();
  if (idKey && NATURALIZED_RESIDENTS_BY_REGION[reg]?.has(idKey)) return false;
  return nat !== home;
}

export function countClubStarterImports(world, club, excludeRole = null) {
  if (!club?.roster) return 0;
  let cnt = 0;
  for (const r of ROLES) {
    if (r === excludeRole) continue;
    const p = world.players?.[club.roster[r]];
    if (p && !p.retired && isImportForClub(p, club.region)) cnt++;
  }
  return cnt;
}

export function getClubImportLimit(clubRegion = 'LPL') {
  return String(clubRegion || 'LPL').toUpperCase() === 'LCK' ? 0 : 2;
}

/**
 * 兼容旧存档：根据 esports_db 权威信息自动修补旧存档里缺失/误标的选手国籍、错位自由人位置及各俱乐部历史主教练！
 */
export function backfillWorldNationalities(world, db = null) {
  if (!world) return;
  const sn = world.meta?.currentSeasonNum || 15;
  const sid = world.meta?.currentSeason || seasonNumToId(sn);
  for (const p of Object.values(world.players || {})) {
    if (!p) continue;
    const dbP = db?.people?.[p.key] || db?.people?.[String(p.id || p.ign || '').toLowerCase()] || null;
    p.nationality = inferPersonNationality(dbP, p.nationality || 'CN', p.key || p.id || p.ign);
    // 自由人若之前因缺 role 字段被误塞成 MID，按 esports_db 权威位置精准纠偏
    if (!p.clubTag && dbP && p.role === 'MID') {
      const realRole = inferPersonRole(dbP, p.role, sn);
      if (realRole && realRole !== p.role) p.role = realRole;
    }
  }
  for (const ap of world.ownerState?.academyRoster || []) {
    if (!ap) continue;
    const dbP = db?.people?.[ap.key] || db?.people?.[String(ap.ign || '').toLowerCase()] || null;
    ap.nationality = inferPersonNationality(dbP, ap.nationality || 'CN', ap.key || ap.ign);
  }
  // 顺带修补旧存档里各 AI 俱乐部默认占位的「XXX 主教练」为真实历史主教练（且去重避免一帅兼多队）
  if (db?.people) {
    const usedCoachIds = new Set();
    for (const c of Object.values(world.clubs || {})) {
      if (c?.coachName && !/主教练$/.test(String(c.coachName).trim())) {
        usedCoachIds.add(String(c.coachName).toLowerCase());
        if (c.coachKey) usedCoachIds.add(String(c.coachKey).toLowerCase());
      }
    }
    for (const c of Object.values(world.clubs || {})) {
      if (!c || c.tag === world.meta?.userClubTag) continue;
      if (!c.coachName || /主教练$/.test(String(c.coachName).trim())) {
        const tc = resolveTeamCoach(db, c.tag, sid, c.region, [...usedCoachIds]);
        if (tc && !tc.isFallback && tc.id) {
          c.coachKey = String(tc.id || tc.name || '').toLowerCase();
          c.coachName = tc.id || tc.name || c.coachName;
          usedCoachIds.add(c.coachKey);
          if (tc.name) usedCoachIds.add(String(tc.name).toLowerCase());
        }
      }
    }
  }
}

export function getClubImportRuleStatus(world, clubTag = null) {
  const tag = clubTag || world?.meta?.userClubTag;
  const club = world?.clubs?.[tag];
  if (!club) return { ok: true, count: 0, maxAllowed: 2, imports: [], message: '' };
  const maxAllowed = getClubImportLimit(club.region);
  const imports = [];
  for (const lane of ROLES) {
    const pk = club.roster?.[lane];
    const p = pk ? world.players?.[pk] : null;
    if (p && !p.retired && isImportForClub(p, club.region)) {
      imports.push({ lane, key: pk, ign: p.id || p.ign || pk, nationality: p.nationality || 'KR' });
    }
  }
  const ok = imports.length <= maxAllowed;
  const message = ok
    ? ''
    : club.region === 'LCK'
      ? `🚫 外援违规：LCK 赛区坚持纯韩班传统（外援上限 0 人），当前首发包含 ${imports.length} 名非韩籍外援（${imports.map((x) => `${x.ign}[${x.nationality}]`).join('、')}），请调整首发后再开赛！`
      : `🚫 外援超限：${club.region} 联赛首发最多同时上场 ${maxAllowed} 名外援，当前首发已有 ${imports.length} 名外援（${imports.map((x) => `${x.ign}[${x.nationality}]`).join('、')}），请先将多余外援换回替补或签约本土选手！`;
  return { ok, count: imports.length, maxAllowed, imports, message };
}

export function canClubSignPlayerByImportRule(world, club, player, targetRole = null) {
  if (!club || !player) return true;
  const isImp = isImportForClub(player, club.region);
  if (!isImp) return true;
  // LCK 坚持纯韩班传统，严禁跨赛区引入非韩籍选手
  if (club.region === 'LCK') return false;
  // 全球一级联赛首发严格限制最多 2 名外援
  const existingImports = countClubStarterImports(world, club, targetRole || player.role);
  return existingImports < 2;
}

export function isFranchiseIconForClub(player, clubTag) {
  if (!player || !clubTag) return false;
  const tag = String(clubTag).toUpperCase();
  const idLo = String(player.id || player.key || '').toLowerCase();
  const homes = FRANCHISE_LOYALTY_PAIRS[idLo];
  if (homes && homes.includes(tag)) return true;
  return (player.ovr || 0) >= 91 && (player.careerTitles || 0) >= 1;
}

/**
 * 4.9 休赛期开窗局势预览（Story First：先给正文 AI 生成真实的竞价对手、自家到期主力预警与经理预算态度，绝不直接锁死结果！）
 */
export function prepareOffseasonMarketPreview(world, { db = null, rookieClasses = null, signKeys = [], releaseKeys = [] } = {}) {
  if (!world?.meta) return null;
  const nextYear = (world.meta.currentYear || 2025) + 1;
  const nextSid = seasonNumToId((world.meta.currentSeasonNum || 15) + 1);
  const userTag = world.meta.userClubTag;
  const userClub = userTag ? world.clubs[userTag] : null;
  const mgr = userClub?.manager || { name: `${userTag || '主队'} 经理`, role: '俱乐部经理', style: 'balanced' };
  const budget = userClub?.finance?.budget || 1500;

  // 1) 我方合同即将到期（contractYears <= 1）的主力预警（外部豪门蠢蠢欲动！）
  const expiringOwn = [];
  if (userClub) {
    for (const r of ROLES) {
      const p = world.players?.[userClub.roster?.[r]];
      if (!p || p.retired) continue;
      if ((p.contractYears ?? 1) <= 1) {
        const poacher = Object.values(world.clubs || {})
          .filter((c) => c.tag !== userTag && c.region === userClub.region && (c.finance?.budget || 1000) >= 1500 && canClubSignPlayerByImportRule(world, c, p, p.role))
          .sort((a, b) => (b.finance?.budget || 0) - (a.finance?.budget || 0))[0];
        expiringOwn.push({
          key: p.key,
          id: p.id,
          role: p.role,
          ovr: p.ovr,
          age: p.age,
          salary: p.salary,
          poacherTag: poacher?.tag || null,
          poacherManager: poacher?.manager?.name || null,
        });
      }
    }
  }

  // 2) 下季即将涌入的高潜历史新秀预告
  const nextRookies = (rookieClasses?.classes?.[nextSid] || [])
    .filter((rk) => !world.players?.[rk.key])
    .sort((a, b) => (b.potential || 0) - (a.potential || 0))
    .slice(0, 6)
    .map((rk) => ({ id: rk.id, role: rk.role, debutOvr: rk.debutOvr, potential: rk.potential }));

  // 3) 针对教练当前勾的引援目标，算出每人的竞价对手豪门 + 经理初步预算反馈 + 外援名额预警
  const biddingWars = (signKeys || []).slice(0, 3).map((sk) => {
    const p = world.players?.[sk];
    if (!p) return null;
    const importOk = userClub ? canClubSignPlayerByImportRule(world, userClub, p, p.role) : true;
    const isFree = !p.clubTag;
    const estCost = isFree ? (p.salary || 200) : Math.round((p.salary || 200) * 1.45);
    const affordable = estCost <= budget * 0.48;
    const rivals = Object.values(world.clubs || {})
      .filter((c) => {
        if (c.tag === userTag || c.tag === p.clubTag) return false;
        if (c.region !== (userClub?.region || 'LPL') && !(c.region === 'LPL' && p.nationality === 'KR')) return false;
        if (!canClubSignPlayerByImportRule(world, c, p, p.role)) return false;
        const curSlot = world.players?.[c.roster?.[p.role]];
        return !curSlot || curSlot.ovr <= p.ovr - 1;
      })
      .sort((a, b) => (b.finance?.budget || 0) - (a.finance?.budget || 0))
      .slice(0, 2)
      .map((c) => ({ tag: c.tag, manager: c.manager?.name || `${c.tag} 经理`, budget: c.finance?.budget || 1500 }));

    let mgrAttitude = `${mgr.name} 觉得性价比尚可，愿意试着报价拉扯`;
    if (!importOk) {
      mgrAttitude = `⚠️ 外援名额冲突：${userTag} 首发外援已满（或赛区限制），除非先清洗现有外援，否则经理无法注册！`;
    } else if (!affordable) {
      mgrAttitude = `${mgr.name} 皱眉提醒：${p.id} 估价约 ${estCost}万（占预算过高），除非你能说服选手降薪或管理层额外批预算`;
    } else if (mgr.style === 'galactico') {
      mgrAttitude = `${mgr.name} 拍板支持：“只要教练你去聊战术把人说动，钱的事我来跟对面硬刚！”`;
    } else if (mgr.style === 'moneyball' && p.age >= 24) {
      mgrAttitude = `${mgr.name} 偏爱便宜青训，对高薪老将有些犹豫，需要教练极力说服`;
    }

    return {
      key: p.key,
      id: p.id,
      role: p.role,
      ovr: p.ovr,
      age: p.age,
      nationality: p.nationality || 'CN',
      fromClub: p.clubTag || '自由身',
      estCost,
      affordable,
      importOk,
      rivals,
      mgrAttitude,
    };
  }).filter(Boolean);

  return {
    nextYear,
    nextSid,
    userTag,
    manager: mgr,
    budget,
    expiringOwn,
    nextRookies,
    biddingWars,
    releaseTargets: (releaseKeys || []).map((k) => world.players?.[k]).filter(Boolean).map((p) => ({ id: p.id, role: p.role, ovr: p.ovr })),
  };
}

/**
 * 5. 休赛期全球动态演进（NBA 2K Offseason 2.0：外援≤2红线 + 队魂忠诚锁 + 豪门翻车重建/省钱淘宝 + 正文谈成结果最高优先）
 */
export function runOffseasonEvolution(world, { db = null, seasons = {}, milestones = null, rookieClasses = null, coachWishlist = null } = {}) {
  if (!world) return { ok: false, reason: 'NO_WORLD' };
  const rng = makeEraRng(world.meta.rngState + world.meta.currentYear * 1009);
  world.meta.rngState = (world.meta.rngState + 8191) >>> 0;

  const prevYear = world.meta.currentYear;
  const nextNum = world.meta.currentSeasonNum + 1;
  const nextSid = seasonNumToId(nextNum);
  const nextYear = seasonNumToYear(nextNum);
  const news = [];
  const retiredList = [];
  const debutedRookies = [];

  // 0) 先记录本赛季结束时各俱乐部在所属赛区的真实名次（用于判定“卫冕保核” vs “银河战舰翻车重建”）
  const clubRankInfo = {};
  for (const reg of MAJOR_REGIONS) {
    const st = getRegionStandings(world, reg);
    st.forEach((row, idx) => {
      clubRankInfo[row.tag] = { rank: idx + 1, total: st.length, wins: row.wins, losses: row.losses };
    });
  }

  // 1) 年龄增长 + 动态 OVR 成长/衰退 + 合同减一年 + 老将退役 + 队魂忠诚锁
  for (const p of Object.values(world.players)) {
    if (p.retired) continue;
    // 老板/教练兼任选手：只增年龄并恢复状态，永不自动退役、不改 0 薪资、不自动合同到期流出！
    if (p.isUserConcurrentPlayer) {
      p.age = (p.age || 23) + 1;
      p.salary = 0;
      p.morale = 1;
      p.condition = 92;
      p.contractYears = Math.max(2, Number(p.contractYears) || 2);
      continue;
    }
    p.age = (p.age || 20) + 1;
    if (p.age <= 21) {
      const grow = Math.min(Math.max(0, (p.potential || 85) - p.ovr), 1 + Math.floor(rng() * 3));
      p.ovr = Math.min(99, p.ovr + grow);
    } else if (p.age <= 25) {
      const delta = rng() < 0.45 ? 1 : rng() < 0.75 ? 0 : -1;
      p.ovr = Math.max(68, Math.min(p.potential || 96, p.ovr + delta));
    } else {
      const drop = p.age >= 29 ? (1 + Math.floor(rng() * 3)) : (rng() < 0.65 ? 1 : 0);
      p.ovr = Math.max(64, p.ovr - drop);
    }
    // Story-First 合同保护：合同尚有 ≥2 年（扣减 1 年后仍未到期）的在约选手，保留既有合同薪资（尤其玩家正文谈成的锁价合同），绝不跨年擅自改价！
    const stillUnderContract = Boolean(p.clubTag && (Number(p.contractYears) || 0) >= 2);
    if (!stillUnderContract) {
      p.salary = estimatePlayerSalary(p.ovr, nextNum);
      if (p.storyNegotiatedSalaryLocked) delete p.storyNegotiatedSalaryLocked;
    }
    p.morale = 0;
    p.condition = 95;

    const retireProb = p.age >= 32 ? 0.65 : p.age >= 29 ? 0.30 : p.age >= 27 && p.ovr <= 74 ? 0.25 : 0;
    if (retireProb > 0 && rng() < retireProb) {
      p.retired = true;
      p.retiredYear = prevYear;
      p.preRetireOvr = p.ovr;
      const oldClub = p.clubTag;
      if (oldClub && world.clubs[oldClub]) {
        const c = world.clubs[oldClub];
        for (const r of ROLES) {
          if (c.roster[r] === p.key) c.roster[r] = null;
        }
        c.bench = c.bench.filter((bk) => bk !== p.key);
      }
      p.clubTag = null;
      retiredList.push(`${p.id}(${p.age}岁, 巅峰${p.potential})`);
      if (p.potential >= 88) {
        inductRetiredLegendToHallOfFame(world, { ...p, clubTag: oldClub || '自由身' }, prevYear);
        news.push(`🕊️ 【功勋退役 · 名人堂】传奇老将 ${p.id}（${p.name}）于 ${prevYear} 赛季结束后正式宣布退役！`);
      }
      continue;
    }

    if (p.clubTag) {
      p.contractYears = Math.max(0, (p.contractYears || 1) - 1);
      // 自由沙盒线：合同到期流出概率受「队魂忠诚锁」「战队战绩」与「本年世界赛表现连锁反应」共同影响！
      const isUserClub = p.clubTag === world.meta.userClubTag;
      const rInfo = clubRankInfo[p.clubTag] || { rank: 5, total: 10 };
      const isTopContender = rInfo.rank <= 3;
      const isBottomCollapse = rInfo.total >= 6 && rInfo.rank > Math.ceil(rInfo.total * 0.65);
      const isIcon = isFranchiseIconForClub(p, p.clubTag);
      const worldsRes = world.lastWorldsPerformance?.[p.clubTag] || '';
      let leaveProb = isIcon
        ? (isBottomCollapse ? 0.28 : 0.12)
        : isTopContender
          ? 0.28
          : isBottomCollapse
            ? 0.68
            : 0.50;
      if (worldsRes === 'CHAMPION') leaveProb *= 0.45; // 夺冠阵容强烈倾向保核卫冕
      else if (worldsRes === 'GROUP_OUT') leaveProb = Math.min(0.85, leaveProb + 0.22); // 世界赛止步十六强触发重建换血潮
      if (p.contractYears === 0 && !isUserClub && world.meta.worldlineMode === 'free' && rng() < leaveProb) {
        const c = world.clubs[p.clubTag];
        if (c) {
          for (const r of ROLES) {
            if (c.roster[r] === p.key) c.roster[r] = null;
          }
          c.bench = c.bench.filter((bk) => bk !== p.key);
        }
        p.clubTag = null;
        if (!world.freeAgents.includes(p.key)) world.freeAgents.push(p.key);
      } else if (p.contractYears === 0 && !isUserClub && isIcon) {
        // 队魂触发母队顶薪长约续留
        p.contractYears = 2;
      }
    }
  }

  // 2) 解锁下一年真实历史新秀池（NBA 2K Draft Class）+ 补充青训新星（支持 S17+ 无限沙盒）
  const nextClass = rookieClasses?.classes?.[nextSid] || [];
  for (const rk of nextClass) {
    if (world.players[rk.key]) continue;
    world.players[rk.key] = {
      key: rk.key,
      id: rk.id,
      name: rk.name,
      role: rk.role,
      nationality: inferPersonNationality(db?.people?.[rk.key], rk.nationality || 'CN', rk.key),
      clubTag: null,
      ovr: rk.debutOvr,
      potential: rk.potential,
      age: Math.max(17, nextYear - (rk.birthYear || nextYear - 18)),
      birthYear: rk.birthYear || nextYear - 18,
      retired: false,
      morale: 0,
      condition: 95,
      contractYears: 0,
      salary: estimatePlayerSalary(rk.debutOvr, nextNum),
      careerTitles: 0,
      isGeneratedRookie: false,
      signatures: rk.signatures || [],
    };
    world.freeAgents.push(rk.key);
    if (rk.peakOvr >= 88) debutedRookies.push(`${rk.id}(${rk.role}, 潜力${rk.potential})`);
  }
  // 额外生成 6 名高潜力随机青训路人王（保障 S17+ 或冷门位不枯竭）
  const regenSurnames = ['林', '陈', '周', '徐', '许', '韩', '崔', '朴', '宋', '陆'];
  for (let i = 0; i < 6; i++) {
    const role = ROLES[i % 5];
    const ovr = 74 + Math.floor(rng() * 9);
    const pot = Math.min(95, ovr + 6 + Math.floor(rng() * 8));
    const tagId = `Youth${nextYear}_${i + 1}`;
    const k = tagId.toLowerCase();
    world.players[k] = {
      key: k,
      id: tagId,
      name: `${regenSurnames[Math.floor(rng() * regenSurnames.length)]}青训`,
      role,
      nationality: i % 2 === 0 ? 'CN' : 'KR',
      clubTag: null,
      ovr,
      potential: pot,
      age: 17 + (i % 2),
      birthYear: nextYear - 18,
      retired: false,
      morale: 0,
      condition: 96,
      contractYears: 0,
      salary: estimatePlayerSalary(ovr, nextNum),
      careerTitles: 0,
      isGeneratedRookie: true,
      signatures: [],
    };
    world.freeAgents.push(k);
  }
  if (debutedRookies.length) {
    news.push(`🌟 【${nextYear} 选秀大年】超新星正式涌入联赛池：${debutedRookies.slice(0, 6).join('、')}！`);
  }

  // 3) 处理教练提交给自家真实经理的休赛期心愿单（wantSignKeys / wantReleaseKeys）
  const wishlistFeedback = [];
  const userTag = world.meta.userClubTag;
  const userClub = userTag ? world.clubs[userTag] : null;
  if (coachWishlist && userClub) {
    const mgr = userClub.manager || { name: `${userTag} 经理`, style: 'balanced' };
    // 先处理建议清洗名单
    for (const relKey of (coachWishlist.releaseKeys || []).slice(0, 3)) {
      const rp = world.players[relKey];
      if (!rp || rp.clubTag !== userTag) continue;
      for (const r of ROLES) {
        if (userClub.roster[r] === relKey) userClub.roster[r] = null;
      }
      userClub.bench = userClub.bench.filter((bk) => bk !== relKey);
      rp.clubTag = null;
      rp.contractYears = 0;
      if (!world.freeAgents.includes(relKey)) world.freeAgents.push(relKey);
      const msg = `${mgr.name} 采纳了你的清洗建议，挂牌放行 ${rp.id}（${rp.role}）进入自由市场。`;
      wishlistFeedback.push({ action: 'release', target: rp.id, accepted: true, note: msg });
      news.push(`📤 【${userTag} 官宣】${msg}`);
    }
    // 再处理建议引援名单（Story First：正文里已促成的谈判 100% 尊重落地；未在正文定死的按外援红线+预算+经理性格+教练声望结算！）
    const storyOutcomes = coachWishlist.storyOutcomes || {};
    for (const signKey of (coachWishlist.signKeys || []).slice(0, 3)) {
      const sp = world.players[signKey];
      if (!sp || sp.retired || sp.clubTag === userTag) continue;
      const outcome = storyOutcomes[signKey] || 'AUTO';
      if (outcome === 'FAILED') {
        const msg = `按酒馆正文谈判结果，${mgr.name} 最终未能签下 ${sp.id}（预算分歧或遭豪门截胡）。`;
        wishlistFeedback.push({ action: 'sign', target: sp.id, accepted: false, note: msg });
        continue;
      }
      const importOk = canClubSignPlayerByImportRule(world, userClub, sp, sp.role);
      const isLckIllegal = userClub.region === 'LCK' && isImportForClub(sp, 'LCK');
      if (isLckIllegal) {
        const msg = `${mgr.name} 遗憾回复：LCK 赛区坚持纯韩班红线，联盟无法为非韩籍外援 ${sp.id} 注册。`;
        wishlistFeedback.push({ action: 'sign', target: sp.id, accepted: false, note: msg });
        continue;
      }
      if (!importOk && outcome !== 'SIGNED') {
        const msg = `${mgr.name} 遗憾回复：${userTag} 首发外援名额已满（或赛区限制），无法直接注册 ${sp.id}。`;
        wishlistFeedback.push({ action: 'sign', target: sp.id, accepted: false, note: msg });
        continue;
      }
      const affordable = sp.salary <= (userClub.finance?.budget || 1500) * 0.45;
      const mgrBonus = mgr.style === 'galactico' ? 0.18 : mgr.style === 'moneyball' ? (sp.age <= 21 ? 0.22 : -0.15) : 0.08;
      const repFactor = ((world.userCoach?.reputation || 70) - 60) * 0.006;
      const scoutFactor = (((world.userCoach?.attributes?.scouting) || 75) - 75) * 0.005;
      const isFree = !sp.clubTag;
      const prob = Math.min(0.94, Math.max(0.18, (isFree ? 0.65 : 0.35) + (affordable ? 0.12 : -0.22) + mgrBonus + repFactor + scoutFactor));
      const succeeded = outcome === 'SIGNED' ? true : (rng() < prob);
      if (succeeded) {
        if (sp.clubTag && world.clubs[sp.clubTag]) {
          const oldC = world.clubs[sp.clubTag];
          for (const r of ROLES) {
            if (oldC.roster[r] === sp.key) oldC.roster[r] = null;
          }
          oldC.bench = oldC.bench.filter((bk) => bk !== sp.key);
        }
        // 若首发外援已满（正文强行签下第 3 名外援），先放替补席保护首发外援红线，绝不违规塞进首发！
        if (importOk) {
          const prevStarter = userClub.roster[sp.role];
          if (prevStarter && prevStarter !== sp.key && !userClub.bench.includes(prevStarter)) {
            userClub.bench.unshift(prevStarter);
          }
          userClub.roster[sp.role] = sp.key;
        } else if (!userClub.bench.includes(sp.key)) {
          userClub.bench.unshift(sp.key);
        }
        sp.clubTag = userTag;
        sp.contractYears = 2;
        world.freeAgents = world.freeAgents.filter((fk) => fk !== sp.key);
        const msg = outcome === 'SIGNED'
          ? `【正文剧情落锤】经你游说与 ${mgr.name} 拍板预算，${sp.id}（${sp.role} / OVR ${sp.ovr}）正式官宣加盟 ${userTag}！`
          : `${mgr.name} 成功敲定你建议引进的 ${sp.id}（${sp.role} / OVR ${sp.ovr}）加盟 ${userTag}！`;
        wishlistFeedback.push({ action: 'sign', target: sp.id, accepted: true, note: msg });
        news.push(`🔥 【${userTag} 重磅引援】${msg}`);
      } else {
        const reason = !affordable
          ? `${mgr.name} 摊手表示预算吃紧，${sp.id} 要价太高实在签不下`
          : `${mgr.name} 反馈竞价激烈，${sp.id} 最终被其他豪门截胡`;
        wishlistFeedback.push({ action: 'sign', target: sp.id, accepted: false, note: reason });
      }
    }
    if (world.userCoach) {
      world.userCoach.wishlistHistory.push({ year: nextYear, feedback: wishlistFeedback });
    }
  }

  // 4) 全球主要赛区按双世界线规则（free vs anchored）完成休赛期阵容洗牌与补空缺
  world.freeAgents = world.freeAgents.filter((fk) => world.players[fk] && !world.players[fk].retired && !world.players[fk].clubTag);
  const nextHistTeams = Array.isArray(seasons?.[nextSid]?.teams) ? seasons[nextSid].teams : [];
  const nextHistByTag = Object.fromEntries(nextHistTeams.map((t) => [String(t.tag || '').toUpperCase(), t]));

  for (const club of Object.values(world.clubs)) {
    // 同步刷新当年在任真实管理层（防时空穿越！）
    club.manager = resolveClubManagerForYear(db, club.tag, nextYear);
    // 重置新赛季积分
    club.wins = 0;
    club.losses = 0;
    club.gameWins = 0;
    club.gameLosses = 0;
    club.streak = 0;

    const isUserClub = club.tag === userTag;
    // 历史锚定线：非玩家俱乐部优先对齐新赛季真实史实阵容（只要该选手没被玩家抢走/未退役）
    if (!isUserClub && world.meta.worldlineMode === 'anchored' && nextHistByTag[club.tag]) {
      const histR = nextHistByTag[club.tag].roster || {};
      for (const role of ROLES) {
        const targetIgn = histR[role];
        if (!targetIgn) continue;
        const found = findDbPersonByIgn(db, targetIgn);
        const pk = found?.key;
        if (!pk || !world.players[pk] || world.players[pk].retired) continue;
        if (world.players[pk].clubTag === userTag) continue; // 玩家蝴蝶效应优先！
        const curP = world.players[pk];
        if (curP.clubTag && curP.clubTag !== club.tag && world.clubs[curP.clubTag]) {
          const oldC = world.clubs[curP.clubTag];
          for (const rr of ROLES) {
            if (oldC.roster[rr] === pk) oldC.roster[rr] = null;
          }
          oldC.bench = oldC.bench.filter((bk) => bk !== pk);
        }
        const displaced = club.roster[role];
        if (displaced && displaced !== pk && world.players[displaced]) {
          world.players[displaced].clubTag = null;
          if (!world.freeAgents.includes(displaced)) world.freeAgents.push(displaced);
        }
        club.roster[role] = pk;
        curP.clubTag = club.tag;
        curP.contractYears = 2;
        world.freeAgents = world.freeAgents.filter((fk) => fk !== pk);
      }
    }

    // 自由沙盒线：银河战舰翻车触发“大拆重建”（高预算却跌到赛区后 40%）
    const rInfo = clubRankInfo[club.tag] || { rank: 5, total: 10 };
    const isGalacticoFlop = !isUserClub && world.meta.worldlineMode === 'free' && (club.finance?.budget || 1000) >= 1800 && rInfo.total >= 6 && rInfo.rank > Math.ceil(rInfo.total * 0.6);
    if (isGalacticoFlop) {
      const weakest = ROLES
        .map((r) => ({ r, p: world.players[club.roster[r]] }))
        .filter((x) => x.p && !x.p.retired && !isFranchiseIconForClub(x.p, club.tag))
        .sort((a, b) => a.p.ovr - b.p.ovr)
        .slice(0, 2);
      const cutNames = [];
      for (const item of weakest) {
        club.roster[item.r] = null;
        item.p.clubTag = null;
        if (!world.freeAgents.includes(item.p.key)) world.freeAgents.push(item.p.key);
        cutNames.push(item.p.id);
      }
      if (cutNames.length) {
        news.push(`💣 【豪门翻车重建】${club.tag} 上季战绩跌至赛区第 ${rInfo.rank}，经理 ${club.manager?.name || '管理层'} 痛下决心大拆重建，挂牌放行 ${cutNames.join('、')}！`);
      }
    }

    // 选人评分函数：严格卡死外援 ≤ 2（LCK 纯韩）+ 区分全华班倾向 / 豪门即战力 / 小预算淘宝高潜新秀！
    const pickBestFreeAgentForRole = (role, minOvr = 0) => {
      const isMoneyball = club.manager?.style === 'moneyball' || (club.finance?.budget || 1000) < 1200;
      const preferCn = club.region === 'LPL' && ALL_CHINESE_TENDENCY_CLUBS.has(club.tag);
      const cands = world.freeAgents
        .map((fk) => world.players[fk])
        .filter((p) => p && !p.retired && !p.clubTag && p.role === role && p.ovr >= minOvr && canClubSignPlayerByImportRule(world, club, p, role));
      if (!cands.length) return null;
      const scoreFn = (p) => {
        let s = p.ovr;
        if (preferCn && !isImportForClub(p, club.region)) s += 4.2;
        if (isMoneyball) {
          s = p.ovr * 0.65 + (p.potential || p.ovr) * 0.45 + (p.age <= 20 ? 5 : 0) - ((p.salary || 150) > 450 ? 8 : 0);
        } else if (club.manager?.style === 'galactico') {
          s += (p.ovr >= 86 ? 4 : 0);
        }
        return s;
      };
      return cands.sort((a, b) => scoreFn(b) - scoreFn(a))[0];
    };

    // 无论哪种世界线：补齐所有空缺首发位置（严格遵守外援红线 + 建队性格）
    for (const role of ROLES) {
      if (club.roster[role] && world.players[club.roster[role]] && !world.players[club.roster[role]].retired) {
        const curStarter = world.players[club.roster[role]];
        const upgradeThreshold = isGalacticoFlop ? 86 : 83;
        const upgradeProb = isGalacticoFlop ? 0.65 : 0.35;
        if (!isUserClub && world.meta.worldlineMode === 'free' && curStarter.ovr < upgradeThreshold && (club.finance?.budget || 1000) >= 1600 && rng() < upgradeProb) {
          const bestFa = pickBestFreeAgentForRole(role, curStarter.ovr + 3);
          if (bestFa) {
            curStarter.clubTag = null;
            world.freeAgents.push(curStarter.key);
            club.roster[role] = bestFa.key;
            bestFa.clubTag = club.tag;
            bestFa.contractYears = 2;
            world.freeAgents = world.freeAgents.filter((fk) => fk !== bestFa.key);
            if (bestFa.ovr >= 85) {
              const importTag = club.region === 'LPL' && isImportForClub(bestFa, 'LPL') ? '（重磅外援！）' : '';
              news.push(`💥 【转会大瓜】${club.tag}（${club.manager?.name || '管理层'}）高薪签下自由人 ${bestFa.id}（${role} / OVR ${bestFa.ovr}）${importTag}！`);
            }
          }
        }
        continue;
      }

      // 空缺补位：优先自由市场合规最佳，再提拔自家替补，最后本土青训兜底
      const faCand = pickBestFreeAgentForRole(role, 0);
      if (faCand) {
        club.roster[role] = faCand.key;
        faCand.clubTag = club.tag;
        faCand.contractYears = 2;
        world.freeAgents = world.freeAgents.filter((fk) => fk !== faCand.key);
        if (faCand.ovr >= 85) {
          news.push(`✍️ 【官宣加盟】${club.tag} 签下 ${faCand.id}（${role} / OVR ${faCand.ovr}）填补首发空缺。`);
        }
      } else {
        const subKey = club.bench.find((bk) => world.players[bk] && !world.players[bk].retired && world.players[bk].role === role && canClubSignPlayerByImportRule(world, club, world.players[bk], role))
          || club.bench.find((bk) => world.players[bk] && !world.players[bk].retired && canClubSignPlayerByImportRule(world, club, world.players[bk], role));
        if (subKey && world.players[subKey]) {
          club.roster[role] = subKey;
          club.bench = club.bench.filter((bk) => bk !== subKey);
        } else {
          const regen = makeBenchRookie(club.tag, role, nextNum, rng, '一队提拔', club.region);
          regen.nationality = REGION_HOME_NAT[club.region] || 'CN';
          world.players[regen.key] = regen;
          club.roster[role] = regen.key;
        }
      }
    }

    // 保持每队至少 2 名合规本土青训替补
    while (club.bench.length < 2) {
      const r = ROLES[Math.floor(rng() * 5)];
      const sub = makeBenchRookie(club.tag, r, nextNum, rng, '青训', club.region);
      sub.nationality = REGION_HOME_NAT[club.region] || 'CN';
      world.players[sub.key] = sub;
      club.bench.push(sub.key);
    }
  }

  // 5) 切入新赛季并更新时代大环境 + 编年史 + 强制同步剧情门禁
  world.meta.currentSeasonNum = nextNum;
  world.meta.currentSeason = nextSid;
  world.meta.currentYear = nextYear;
  world.meta.splitIndex = 0;
  world.meta.splitName = nextNum >= 15 ? '第一赛段常规赛' : '春季常规赛';
  world.meta.week = 1;
  world.meta.pendingStorySync = true;

  const nextMs = milestones?.seasons?.[nextSid];
  world.seasonEnvironment = nextMs?.environmentEvents || [`${nextYear}（${nextSid}）新纪元延续：全联盟进入深度动态博弈时代`];
  world.seasonMemes = nextMs?.memes || [];
  world.seasonPatches = nextMs?.patches || [];
  world.seasonCalendar = buildSeasonCalendarStages(nextSid, nextYear, nextMs || null);
  world.transferNews = news.slice(0, 14);
  world.schedule = buildSplitSchedule(world);
  world.currentMatchIndex = 0;

  world.chronicle.push({
    year: nextYear,
    season: nextSid,
    type: 'OFFSEASON',
    title: `${nextYear}（${nextSid}）冬季转会落幕 · 新赛季启航`,
    detail: [
      world.seasonEnvironment[0] || '',
      ...news.slice(0, 3),
    ].filter(Boolean).join('｜'),
  });

  // 教练若带队上赛季声望 >= 80，休赛期可收到豪门挖角 Offer；在职非老板身份按时代物价结算年度薪资入账（老板靠分红取现，失业不白领年薪）
  const isEmployedForPay =
    world.meta.mode !== 'owner' &&
    !(world.meta.mode === 'coach' && world.userCoach?.jobStatus === 'free_agent') &&
    !(world.ownerState?.identityType === 'gm' && world.ownerState?.gmJobStatus === 'fired_free_agent');
  if (world.userCareer && isEmployedForPay) {
    const eraScale = getEraSalaryScale(nextNum);
    const rawPay = world.meta.mode === 'coach'
      ? (world.userCoach?.isInterim ? 80 : 180 + Math.max(0, ((world.userCoach?.reputation || 75) - 70) * 6))
      : 220;
    const annualPay = Math.max(eraScale < 0.1 ? 8 : 30, Math.round(rawPay * eraScale));
    world.userCareer.personalWealth = Math.round((Number(world.userCareer.personalWealth) || 0) + annualPay);
  }
  if (world.userCoach) {
    world.userCoach.trainedThisSplit = false;
    if (world.userCoach.reputation >= 80) {
      world.userCoach.pendingOffers = buildFreeCoachJobOffers(world).slice(0, 3);
    }
  }

  world.tournament = null;
  world.lastWorldsPerformance = {};
  world.regionalSeeds = {};

  return {
    ok: true,
    nextSeason: nextSid,
    nextYear,
    retiredCount: retiredList.length,
    debutedRookiesCount: nextClass.length + 6,
    wishlistFeedback,
    transferNews: world.transferNews,
    environmentEvents: world.seasonEnvironment,
  };
}

/**
 * 6. 按酒馆聊天 ID 独立存档 + JSON 备份导入导出（永不撑爆角色卡 MVU 上下文）
 */
export function serializeEraWorld(world) {
  return JSON.stringify(world);
}

export function deserializeEraWorld(raw) {
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!parsed || typeof parsed !== 'object' || !parsed.meta || !parsed.clubs || !parsed.players) {
    throw new Error('无效的 V3.0 年代沙盒存档格式');
  }
  // 旧档自愈：补齐缺失数组、清洗非数字属性/NaN现金，并若老板/经理已聘请专职主教练则同步卸下残留兼任主教练帽子与头衔
  if (!Array.isArray(parsed.freeAgents)) parsed.freeAgents = [];
  if (!Array.isArray(parsed.chronicle)) parsed.chronicle = [];
  if (!Array.isArray(parsed.schedule)) parsed.schedule = [];
  ensureTournamentAndHofState(parsed);
  const isBoss = parsed.meta.mode === 'owner' || parsed.meta.mode === 'gm' || parsed.meta.activeHats?.owner || parsed.meta.activeHats?.gm;
  if (parsed.ownerState) {
    const os = parsed.ownerState;
    if (!Number.isFinite(Number(os.cash))) os.cash = 500;
    for (const k of ['loans', 'sponsors', 'sponsorOffers', 'academyRoster', 'scoutedProspects', 'scoutedSeenKeys', 'activeCrises', 'ledgerHistory', 'advantages', 'weaknesses']) {
      if (!Array.isArray(os[k])) os[k] = [];
    }
    if (os.hiredCoach?.attributes) {
      const a = os.hiredCoach.attributes;
      os.hiredCoach.attributes = {
        draft: Number.isFinite(Number(a.draft)) ? Number(a.draft) : 76,
        macro: Number.isFinite(Number(a.macro)) ? Number(a.macro) : 76,
        adapt: Number.isFinite(Number(a.adapt)) ? Number(a.adapt) : 75,
        morale: Number.isFinite(Number(a.morale)) ? Number(a.morale) : 75,
        scouting: Number.isFinite(Number(a.scouting)) ? Number(a.scouting) : 74,
        composure: Number.isFinite(Number(a.composure)) ? Number(a.composure) : 75,
      };
    }
    if (isBoss && os.coachMode === 'hired' && os.hiredCoach) {
      const hasP = Boolean(parsed.meta.activeHats?.player);
      parsed.meta.activeHats = {
        player: hasP,
        coach: false,
        gm: Boolean(parsed.meta.activeHats?.gm || parsed.meta.mode === 'gm'),
        owner: Boolean(parsed.meta.activeHats?.owner || parsed.meta.mode === 'owner'),
      };
      const fixedTitle = os.identityType === 'gm'
        ? (hasP ? '俱乐部总经理兼注册选手' : '俱乐部总经理（GM）')
        : (hasP ? '俱乐部老板兼注册选手' : '俱乐部老板（Owner）');
      os.jobTitle = fixedTitle;
      if (parsed.userCareer) parsed.userCareer.jobTitle = fixedTitle;
    }
  }
  return parsed;
}

export function getEraStorageKey(chatId = 'default') {
  const clean = String(chatId || 'default').trim().replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g, '_').slice(0, 80) || 'default';
  return `${ERA_STORAGE_PREFIX}${clean}`;
}

export function saveEraWorldToStorage(chatId, world, storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  if (!storage || !world) return false;
  try {
    storage.setItem(getEraStorageKey(chatId), serializeEraWorld(world));
    return true;
  } catch {
    return false;
  }
}

export function loadEraWorldFromStorage(chatId, storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(getEraStorageKey(chatId));
    return raw ? deserializeEraWorld(raw) : null;
  } catch {
    return null;
  }
}

export function deleteEraWorldFromStorage(chatId, storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  if (!storage) return false;
  try {
    storage.removeItem(getEraStorageKey(chatId));
    return true;
  } catch {
    return false;
  }
}

/**
 * 7. V3.0.4 退役名宿四档衰减能力模型（大局观/意识保底，操作/反应按离场年限与年龄阶梯自然下滑，严控上下限 55~89）
 */
export function computeRetiredPlayerRating({
  peakOvr = 86,
  lastOvr = null,
  yearsOut = 2,
  age = 26,
  summary = '',
} = {}) {
  const base = (lastOvr !== null && lastOvr !== undefined && lastOvr !== '' && Number.isFinite(Number(lastOvr)))
    ? Number(lastOvr)
    : (Number(peakOvr) || 84);
  const peak = Math.max(base, Number(peakOvr) || base);
  const yOut = Math.max(0, Number(yearsOut) || 0);
  const curAge = Math.max(19, Number(age) || 26);

  let decay = 0;
  let tierTag = '';
  let tierTone = 'gold';
  let willingness = '可尝试劝说复出';

  if (yOut <= 1 && curAge < 32) {
    decay = 3 + Math.min(2, yOut * 2);
    tierTag = '🔥 半步现役 · 复出即战力';
    tierTone = 'good';
    willingness = '仍有战心，极易劝动试训';
  } else if (yOut <= 3 && curAge < 32) {
    decay = 7 + (yOut - 1) * 2;
    tierTag = '⚡ 老将救火 · 意识仍在';
    tierTone = 'gold';
    willingness = '看重阵容与诚意，可劝说复出';
  } else if (yOut <= 6 && curAge < 33) {
    decay = 13 + Math.min(5, (yOut - 3) * 1.6);
    tierTag = '🎮 情怀名宿 · 老头杯水准';
    tierTone = 'blue';
    willingness = '复出难度较高，主打情怀救场';
  } else {
    decay = 18 + Math.min(8, Math.max(0, yOut - 6) * 1.2 + Math.max(0, curAge - 31) * 1.1);
    tierTag = '🏛️ 殿堂传奇 · 适合转教练/管理层';
    tierTone = 'muted';
    willingness = '已淡出职业赛场，强请复出阻力极大';
  }

  // 常年高强度直播/峡谷之巅/老头杯保持手感的选手少掉 2~3 分；彻底淡出圈子的多掉 3 分
  const sumStr = String(summary || '');
  const keepsPlaying = /直播|韩服|峡谷之巅|老头杯|复盘|二路|解说/.test(sumStr);
  const fullyLeft = /退圈|彻底淡出|经商|转型演员|隐退/.test(sumStr);
  if (keepsPlaying) decay = Math.max(2, decay - 2.5);
  else if (fullyLeft) decay += 3;

  // 年龄额外修正
  if (curAge >= 30) decay += (curAge - 29) * 1.2;

  let currentOvr = Math.round(base - decay);
  // 按档位硬边界保护（确保退役 ≥7 年或 ≥32 岁绝不超过 68，任何退役复出者第一天不超过 89）
  if (yOut >= 7 || curAge >= 32) {
    currentOvr = Math.min(68, currentOvr);
  }
  currentOvr = Math.max(55, Math.min(89, currentOvr));

  return {
    peakOvr: Math.round(peak),
    currentOvr,
    yearsOut: yOut,
    tierTag,
    tierTone,
    willingness,
    keepsPlaying,
  };
}

/**
 * 获取当前年份所有“可浏览的退役名宿”（融合本档新退役选手 + 严格早于当前赛季的历史已退役名宿，绝不时空穿越！）
 */
export function getRetiredLegendsForWorld(world, db = null) {
  if (!world?.meta) return [];
  const curSeasonNum = Number(world.meta.currentSeasonNum) || seasonIdToNum(world.meta.currentSeason);
  const curYear = Number(world.meta.currentYear) || seasonNumToYear(curSeasonNum);
  const list = [];
  const seenKeys = new Set();

  // 1) 本档沙盒内退役的选手
  for (const p of Object.values(world.players || {})) {
    if (!p?.retired) continue;
    const dbP = db?.people?.[p.key] || null;
    const retYear = Number(p.retiredYear) || Math.max(2011, curYear - 1);
    const yearsOut = Math.max(0, curYear - retYear);
    const evalRes = computeRetiredPlayerRating({
      peakOvr: Math.max(p.potential || 85, p.preRetireOvr || p.ovr || 80),
      lastOvr: p.preRetireOvr || p.ovr || 80,
      yearsOut,
      age: p.age || (curYear - (p.birthYear || curYear - 27)),
      summary: dbP?.summary || '',
    });
    seenKeys.add(p.key);
    list.push({
      key: p.key,
      id: p.id,
      name: p.name || p.id,
      role: ROLES.includes(p.role) ? p.role : 'MID',
      nationality: p.nationality || 'CN',
      age: p.age || (curYear - (p.birthYear || curYear - 27)),
      birthYear: p.birthYear || (curYear - 27),
      retiredYear: retYear,
      source: 'sandbox',
      signatures: p.signatures || dbP?.signatures || [],
      ...evalRes,
    });
  }

  // 2) 历史上早于当前赛季就已经退役的真实名宿（最后一季 < curSeasonNum，防时空穿越！）
  if (db?.people) {
    for (const [pk, p] of Object.entries(db.people)) {
      if (seenKeys.has(pk) || !(p.types || []).includes('选手')) continue;
      // 如果已在当前世界现役（在某队或自由市场），不算退役
      if (world.players?.[pk] && !world.players[pk].retired) continue;
      const statsEntries = Object.entries(p.seasonStats || {})
        .map(([sId, st]) => ({ sn: seasonIdToNum(sId), ovr: Number(st?.ovr) || 75 }))
        .filter((x) => x.sn >= 1 && x.sn <= 16)
        .sort((a, b) => a.sn - b.sn);
      if (!statsEntries.length) continue;
      const lastEntry = statsEntries[statsEntries.length - 1];
      // 仅收录明确在当前赛季之前结束职业赛季数据（且不是刚刚才打完上一季准备待业的极年轻选手）的退役名宿
      if (lastEntry.sn >= curSeasonNum) continue;
      const lastYear = seasonNumToYear(lastEntry.sn);
      const yearsOut = curYear - lastYear;
      const birthYear = parseBirthYearFromSummary(p.summary, lastYear - 21);
      const age = Math.max(20, Math.min(42, curYear - birthYear));
      const peakOvr = Math.max(...statsEntries.map((x) => x.ovr));
      // 若只差 1 年且年龄 <= 24 岁，大概率仍在待业而非退役，留给自由市场不误判为退役
      if (yearsOut <= 1 && age <= 24 && !/退役/.test(p.summary || '')) continue;
      const evalRes = computeRetiredPlayerRating({
        peakOvr,
        lastOvr: lastEntry.ovr,
        yearsOut,
        age,
        summary: p.summary || '',
      });
      seenKeys.add(pk);
      list.push({
        key: pk,
        id: p.id || pk,
        name: p.name || p.id || pk,
        role: inferPersonRole(p, p.role || 'MID', lastEntry.sn),
        nationality: inferPersonNationality(p, 'CN', pk),
        age,
        birthYear,
        retiredYear: lastYear,
        source: 'historical',
        signatures: p.signatures || [],
        ...evalRes,
      });
    }
  }

  return list.sort((a, b) => b.currentOvr - a.currentOvr || b.peakOvr - a.peakOvr);
}

/**
 * 退役名宿正式宣布复出 -> 写入 world.players 并进入自由市场（供剧情劝说成功后一键落地！）
 */
export function unretireLegendToFreeAgency(world, legend) {
  if (!world?.players || !legend?.key) return { ok: false, reason: 'INVALID_LEGEND' };
  const key = legend.key;
  const curYear = world.meta?.currentYear || 2025;
  const curSeason = world.meta?.currentSeason || 'S15';
  const comebackOvr = Math.max(55, Math.min(89, Number(legend.currentOvr) || 76));
  const comebackPot = Math.min(92, comebackOvr + 4);

  if (world.players[key]) {
    const p = world.players[key];
    p.retired = false;
    p.clubTag = null;
    p.ovr = comebackOvr;
    p.potential = Math.max(comebackPot, comebackOvr);
    p.contractYears = 0;
    p.condition = 86;
    p.morale = 1;
    p.salary = estimatePlayerSalary(comebackOvr, world.meta?.currentSeasonNum || 15);
    p.isComebackLegend = true;
  } else {
    world.players[key] = {
      key,
      id: legend.id || key,
      name: legend.name || legend.id || key,
      role: ROLES.includes(legend.role) ? legend.role : 'MID',
      nationality: legend.nationality || 'CN',
      clubTag: null,
      ovr: comebackOvr,
      potential: comebackPot,
      age: Number(legend.age) || 26,
      birthYear: Number(legend.birthYear) || (curYear - 26),
      retired: false,
      morale: 1,
      condition: 86,
      contractYears: 0,
      salary: estimatePlayerSalary(comebackOvr, world.meta?.currentSeasonNum || 15),
      careerTitles: 0,
      isGeneratedRookie: false,
      isComebackLegend: true,
      signatures: legend.signatures || [],
    };
  }

  if (!Array.isArray(world.freeAgents)) world.freeAgents = [];
  if (!world.freeAgents.includes(key)) world.freeAgents.unshift(key);

  const msg = `🔥 【传奇复出】退役名宿 ${legend.id}（${legend.age}岁，巅峰 ${legend.peakOvr} → 复出初评 ${comebackOvr}）正式宣布重返职业赛场，进入自由市场！`;
  world.transferNews = [msg, ...(world.transferNews || [])].slice(0, 14);
  world.chronicle = world.chronicle || [];
  world.chronicle.push({
    year: curYear,
    season: curSeason,
    type: 'COMEBACK',
    title: `${legend.id} 宣布复出重返职业赛场`,
    detail: `离开赛场 ${legend.yearsOut} 年后重披战袍，复出初始评估 OVR ${comebackOvr}（巅峰 ${legend.peakOvr}），已进入全球自由市场。`,
  });

  return { ok: true, player: world.players[key], message: msg };
}

/**
 * 解析正文/MVU 中的赛季战绩文本或对象（支持 "4胜0负" / "4-0" / "4W0L" / "4连胜" / { 胜: 4, 负: 0 }）
 */
export function parseSeasonRecordText(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const w = Number(raw.胜 ?? raw.wins ?? raw.win ?? raw.W);
    const l = Number(raw.负 ?? raw.losses ?? raw.loss ?? raw.L ?? 0);
    if (Number.isFinite(w) && w >= 0 && Number.isFinite(l) && l >= 0) {
      const streak = Number.isFinite(Number(raw.连胜 ?? raw.streak)) ? Number(raw.连胜 ?? raw.streak) : null;
      return { wins: Math.round(w), losses: Math.round(l), streak };
    }
    return null;
  }
  const s = String(raw || '').trim();
  if (!s || /^(?:待定|暂无|无|-|—|0)$/.test(s)) return null;
  const mCn = s.match(/(\d+)\s*胜[^\d]{0,4}(\d+)\s*[负败]/);
  if (mCn) {
    const stM = s.match(/(\d+)\s*连胜/);
    const stL = s.match(/(\d+)\s*连败/);
    return {
      wins: Number(mCn[1]),
      losses: Number(mCn[2]),
      streak: stM ? Number(stM[1]) : stL ? -Number(stL[1]) : null,
    };
  }
  const mDash = s.match(/(?:^|[^\d])(\d+)\s*[-–—:\/]\s*(\d+)(?:[^\d]|$)/);
  if (mDash) {
    const stM = s.match(/(\d+)\s*连胜/);
    const stL = s.match(/(\d+)\s*连败/);
    return {
      wins: Number(mDash[1]),
      losses: Number(mDash[2]),
      streak: stM ? Number(stM[1]) : stL ? -Number(stL[1]) : null,
    };
  }
  const mWL = s.match(/(\d+)\s*W\s*[-–—:\/]?\s*(\d+)\s*L/i);
  if (mWL) {
    return { wins: Number(mWL[1]), losses: Number(mWL[2]), streak: null };
  }
  const mStreak = s.match(/(\d+)\s*连胜/);
  if (mStreak) {
    const n = Number(mStreak[1]);
    return { wins: n, losses: 0, streak: n };
  }
  const mOnlyWin = s.match(/(\d+)\s*胜/);
  if (mOnlyWin) {
    return { wins: Number(mOnlyWin[1]), losses: 0, streak: null };
  }
  return null;
}

function findOrCreatePlayerByNameInWorld(world, rawIgn, role, clubTag, db = null) {
  const cleanIgn = String(rawIgn || '').trim();
  if (!cleanIgn || /^(?:待定|暂无|无|空缺)$/.test(cleanIgn)) return null;
  const lo = cleanIgn.toLowerCase();

  // 1) 优先在当前动态世界 players 里按 id / ign / name / key 匹配
  for (const [pk, p] of Object.entries(world.players || {})) {
    if (!p) continue;
    if (
      String(pk).toLowerCase() === lo ||
      String(p.id || '').toLowerCase() === lo ||
      String(p.ign || '').toLowerCase() === lo ||
      String(p.name || '').toLowerCase() === lo
    ) {
      return pk;
    }
  }

  // 2) 再查 esports_db.json 真实人物库
  const found = db ? findDbPersonByIgn(db, cleanIgn) : null;
  if (found && found.key) {
    const pk = found.key;
    if (world.players[pk]) return pk;
    const dbP = found.person;
    const sn = world.meta?.currentSeasonNum || 15;
    const sid = seasonNumToId(sn);
    const curYear = world.meta?.currentYear || 2025;
    const st = dbP?.seasonStats?.[sid];
    const allOvrs = Object.values(dbP?.seasonStats || {}).map((x) => Number(x?.ovr) || 76);
    const baseOvr = Number(st?.ovr) || (allOvrs.length ? Math.round(allOvrs[allOvrs.length - 1]) : 78);
    const peakOvr = allOvrs.length ? Math.max(...allOvrs) : Math.min(94, baseOvr + 4);
    const birthYear = parseBirthYearFromSummary(dbP?.summary, curYear - 20);
    const reg = world.clubs?.[clubTag]?.region || world.meta?.userRegion || 'LPL';
    const defNat = reg === 'LCK' ? 'KR' : reg === 'LEC' ? 'EU' : reg === 'LCS' ? 'NA' : reg === 'PCS' ? 'TW' : 'CN';
    world.players[pk] = {
      key: pk,
      id: dbP?.id || cleanIgn,
      ign: dbP?.id || cleanIgn,
      name: dbP?.name || cleanIgn,
      role: ROLES.includes(role) ? role : inferPersonRole(dbP, 'MID', sn),
      nationality: inferPersonNationality(dbP, defNat, pk),
      clubTag: null,
      ovr: baseOvr,
      potential: Math.min(99, Math.max(peakOvr, baseOvr + 3)),
      age: Math.max(17, curYear - birthYear),
      birthYear,
      retired: false,
      morale: 0,
      condition: 94,
      contractYears: 2,
      salary: estimatePlayerSalary(baseOvr, sn),
      careerTitles: 0,
      isGeneratedRookie: false,
      signatures: (dbP?.signatures || []).slice(0, 4),
    };
    return pk;
  }

  // 3) 若为剧情原创选手，创建干净档案
  const pk = `story_${lo.replace(/[^a-z0-9_\u4e00-\u9fa5]/g, '_')}`;
  if (!world.players[pk]) {
    const sn = world.meta?.currentSeasonNum || 15;
    const curYear = world.meta?.currentYear || 2025;
    const reg = world.clubs?.[clubTag]?.region || world.meta?.userRegion || 'LPL';
    world.players[pk] = {
      key: pk,
      id: cleanIgn,
      ign: cleanIgn,
      name: cleanIgn,
      role: ROLES.includes(role) ? role : 'MID',
      nationality: reg === 'LCK' ? 'KR' : 'CN',
      clubTag: null,
      ovr: 80,
      potential: 88,
      age: 19,
      birthYear: curYear - 19,
      retired: false,
      morale: 0,
      condition: 94,
      contractYears: 2,
      salary: estimatePlayerSalary(80, sn),
      careerTitles: 0,
      isGeneratedRookie: true,
      signatures: [],
    };
  }
  return pk;
}

function assignPlayerToClubStarterSlot(world, clubTag, lane, playerKey) {
  const club = world?.clubs?.[clubTag];
  const p = world?.players?.[playerKey];
  if (!club || !p || !ROLES.includes(lane)) return false;

  // 若该选手原在别的俱乐部，先干净迁出（原队用合规替补顶上，避免空阵）
  if (p.clubTag && p.clubTag !== clubTag && world.clubs?.[p.clubTag]) {
    const oldClub = world.clubs[p.clubTag];
    oldClub.bench = (oldClub.bench || []).filter((k) => k !== playerKey);
    for (const r of ROLES) {
      if (oldClub.roster?.[r] === playerKey) {
        oldClub.roster[r] = null;
        const subIdx = oldClub.bench.findIndex((bk) => world.players[bk]?.role === r) >= 0
          ? oldClub.bench.findIndex((bk) => world.players[bk]?.role === r)
          : oldClub.bench.findIndex((bk) => world.players[bk]);
        if (subIdx >= 0) {
          oldClub.roster[r] = oldClub.bench.splice(subIdx, 1)[0];
        }
      }
    }
  }

  // 从自由市场移除
  if (Array.isArray(world.freeAgents)) {
    world.freeAgents = world.freeAgents.filter((k) => k !== playerKey);
  }

  // 若自己原本在本队替补或其他位置，先清出旧位置
  club.bench = (club.bench || []).filter((k) => k !== playerKey);
  for (const r of ROLES) {
    if (r !== lane && club.roster?.[r] === playerKey) {
      club.roster[r] = null;
    }
  }

  // 把该位置原来的首发安全移到替补席（不删人、不丢数据）
  const prevKey = club.roster?.[lane];
  if (prevKey && prevKey !== playerKey) {
    if (!club.bench.includes(prevKey)) club.bench.unshift(prevKey);
  }

  p.retired = false;
  p.clubTag = clubTag;
  club.roster[lane] = playerKey;
  return true;
}

function advanceUserClubRecordToTarget(world, targetWins, targetLosses, targetStreak = null) {
  const userTag = world?.meta?.userClubTag;
  const club = userTag ? world.clubs?.[userTag] : null;
  if (!club) return { applied: false, advancedMatches: 0 };

  const tw = Math.max(0, Math.round(Number(targetWins) || 0));
  const tl = Math.max(0, Math.round(Number(targetLosses) || 0));
  const curW = Number(club.wins) || 0;
  const curL = Number(club.losses) || 0;
  let addW = Math.max(0, tw - curW);
  let addL = Math.max(0, tl - curL);
  const rng = makeEraRng((world.meta.rngState || 2026) + (tw * 37 + tl * 17));
  let advancedMatches = 0;

  // 若正文/老档总场次多于终端当前场次：同步消耗对应场次的未打赛程（并顺带推演期间 AI 队赛程，让全联盟积分榜真实对齐！）
  if (addW + addL > 0 && Array.isArray(world.schedule)) {
    // 若传入连胜（如 4 连胜），优先把负场排前面、连胜排最后
    const outcomes = [];
    if (targetStreak !== null && targetStreak > 0) {
      for (let i = 0; i < addL; i++) outcomes.push(false);
      for (let i = 0; i < addW; i++) outcomes.push(true);
    } else if (targetStreak !== null && targetStreak < 0) {
      for (let i = 0; i < addW; i++) outcomes.push(true);
      for (let i = 0; i < addL; i++) outcomes.push(false);
    } else {
      for (let i = 0; i < addW; i++) outcomes.push(true);
      for (let i = 0; i < addL; i++) outcomes.push(false);
    }

    let outIdx = 0;
    for (let i = 0; i < world.schedule.length && outIdx < outcomes.length; i++) {
      const m = world.schedule[i];
      if (m.played) continue;
      if (!m.isUserMatch) {
        quickSimulateAiMatch(world, m, rng);
        continue;
      }
      const userWon = outcomes[outIdx++];
      const oppTag = m.blueTag === userTag ? m.redTag : m.blueTag;
      const oppClub = world.clubs?.[oppTag];
      const needWins = m.bo === 'BO5' ? 3 : m.bo === 'BO1' ? 1 : 2;
      const loseGames = needWins >= 2 && rng() < 0.35 ? 1 : 0;
      const bIsUser = m.blueTag === userTag;
      const bw = bIsUser ? (userWon ? needWins : loseGames) : (userWon ? loseGames : needWins);
      const rw = bIsUser ? (userWon ? loseGames : needWins) : (userWon ? needWins : loseGames);

      m.played = true;
      m.winnerTag = userWon ? userTag : oppTag;
      m.scoreText = `${bw}:${rw}`;
      club.wins += userWon ? 1 : 0;
      club.losses += userWon ? 0 : 1;
      club.gameWins += userWon ? needWins : loseGames;
      club.gameLosses += userWon ? loseGames : needWins;
      club.streak = userWon ? (club.streak >= 0 ? club.streak + 1 : 1) : (club.streak <= 0 ? club.streak - 1 : -1);
      if (oppClub) {
        oppClub.wins += userWon ? 0 : 1;
        oppClub.losses += userWon ? 1 : 0;
        oppClub.gameWins += userWon ? loseGames : needWins;
        oppClub.gameLosses += userWon ? needWins : loseGames;
        oppClub.streak = userWon ? (oppClub.streak <= 0 ? oppClub.streak - 1 : -1) : (oppClub.streak >= 0 ? oppClub.streak + 1 : 1);
      }
      world.meta.week = Math.max(world.meta.week || 1, m.week || 1);
      world.currentMatchIndex = i + 1;
      advancedMatches += 1;
    }
  }

  // 最终严格校准到目标胜负与连胜（兼容跨赛段/手动下调/超出单循环场次的情况）
  const changedFinal = club.wins !== tw || club.losses !== tl || (targetStreak !== null && club.streak !== targetStreak);
  club.wins = tw;
  club.losses = tl;
  if (targetStreak !== null && Number.isFinite(Number(targetStreak))) {
    club.streak = Math.round(Number(targetStreak));
  } else if (tw > 0 && tl === 0) {
    club.streak = Math.max(club.streak, tw);
  }
  if (club.gameWins < tw * 2 && advancedMatches === 0 && (tw > 0 || tl > 0)) {
    club.gameWins = Math.max(club.gameWins, tw * 2);
    club.gameLosses = Math.max(club.gameLosses, tl * 2);
  }
  world.meta.pendingStorySync = false;
  return { applied: advancedMatches > 0 || changedFinal, advancedMatches };
}

/**
 * Story-First 核心同步：从酒馆正文 MVU（stat_data）自动同步选手主角首发、自家/别队截胡转会、以及赛季战绩与积分榜！
 * 完美解决「选手模式主角不在首发五虎 / 正文已截胡原首发 / 老档已有连胜战绩但终端仍显示 0-0」问题！
 */
export function syncEraWorldFromMvuContext(world, ctx, {
  db = null,
  syncRoster = true,
  syncRecord = true,
  syncStandings = true,
  forceUserStarter = false,
} = {}) {
  if (!world?.meta || !world?.clubs || !ctx) return { ok: false, changed: false, changes: [] };
  const userTag = world.meta.userClubTag;
  const club = userTag ? world.clubs[userTag] : null;
  if (!club) return { ok: false, changed: false, changes: [] };

  const changes = [];
  const mode = world.meta.mode || 'player';
  const ign = String(ctx.ign || world.meta.userName || '').trim();
  const realName = String(ctx.realName || ign).trim();
  const ignLo = ign.toLowerCase();
  const nameLo = realName.toLowerCase();
  const isProtagName = (v) => {
    const s = String(v || '').trim().toLowerCase();
    if (!s || s === '待定') return false;
    return (ignLo && (s === ignLo || s.includes(ignLo))) || (nameLo && nameLo !== ignLo && (s === nameLo || s.includes(nameLo)));
  };

  // 1) 选手模式主角档案注册与首发落位（把被截胡的原首发自动移到替补席！）
  if (syncRoster && mode === 'player' && ign && ign !== '待定') {
    const key = world.meta.userPlayerKey || '__user_player__';
    world.meta.userPlayerKey = key;
    const role = ROLES.includes(String(ctx.role || '').toUpperCase()) ? String(ctx.role).toUpperCase() : 'MID';
    const abVals = Object.values(ctx.ability || {}).map((x) => Number(x)).filter((x) => Number.isFinite(x) && x > 0);
    const calcFromAb = abVals.length ? Math.round(abVals.reduce((a, b) => a + b, 0) / abVals.length) : 82;
    const ovr = Math.max(55, Math.min(99, Math.round(Number(ctx.playerEvalOvr) || calcFromAb || 82)));
    const rawNat = String(ctx.nationality || '');
    const nat = /韩|KR/i.test(rawNat) ? 'KR' : /台|TW/i.test(rawNat) ? 'TW' : /港|HK/i.test(rawNat) ? 'HK' : /越|VN/i.test(rawNat) ? 'VN' : /欧|EU/i.test(rawNat) ? 'EU' : /美|NA/i.test(rawNat) ? 'NA' : (club.region === 'LCK' ? 'KR' : 'CN');
    const existing = world.players[key];
    world.players[key] = {
      ...(existing || {}),
      key,
      id: ign,
      ign,
      name: realName || ign,
      role,
      nationality: nat,
      age: Number(ctx.age) || existing?.age || 19,
      ovr,
      potential: Math.max(ovr, existing?.potential || Math.min(99, ovr + 6)),
      clubTag: club.tag,
      retired: false,
      morale: existing?.morale ?? 1,
      condition: Number(ctx.condition) || existing?.condition || 94,
      contractYears: existing?.contractYears || 2,
      salary: existing?.salary ?? estimatePlayerSalary(ovr, world.meta.currentSeasonNum || 15),
      careerTitles: existing?.careerTitles || 0,
      isUserMainPlayer: true,
      signatures: Array.isArray(ctx.signatures) && ctx.signatures.length ? ctx.signatures.slice(0, 6) : (existing?.signatures || []),
    };

    // 判断主角在 MVU 中是否为首发（若 ownLineup 显式写了主角，或队内地位/合同不是替补青训）
    const ownLineup = ctx.ownLineup || {};
    let targetLane = null;
    for (const r of ROLES) {
      if (isProtagName(ownLineup[r])) {
        targetLane = r;
        break;
      }
    }
    const statusText = `${ctx.clubInfo?.队内地位 || ''} ${ctx.contract?.定位 || ''} ${ctx.contract?.类型 || ''}`;
    const explicitBench = /(?:替补|饮水机|二队|青训|LDL|次级)/.test(statusText) && !/(?:首发|主力|核心|一队主力)/.test(statusText);
    const shouldStart = Boolean(forceUserStarter || targetLane || !explicitBench);
    const finalLane = targetLane || role;

    if (shouldStart) {
      const prevStarterKey = club.roster?.[finalLane];
      const prevStarterName = prevStarterKey && prevStarterKey !== key ? (world.players[prevStarterKey]?.id || prevStarterKey) : '';
      if (prevStarterKey !== key) {
        assignPlayerToClubStarterSlot(world, club.tag, finalLane, key);
        changes.push(
          prevStarterName
            ? `主角「${ign}」已落位 ${club.tag} ${finalLane} 首发（原首发 ${prevStarterName} 移入替补）`
            : `主角「${ign}」已落位 ${club.tag} ${finalLane} 首发`
        );
      }
    } else if (!Object.values(club.roster || {}).includes(key) && !(club.bench || []).includes(key)) {
      club.bench = club.bench || [];
      club.bench.unshift(key);
      changes.push(`主角「${ign}」已登记入 ${club.tag} 替补席`);
    }
  }

  // 2) 同步 MVU 自家 5 路首发（如正文截胡/换上了其他队友）
  if (syncRoster && ctx.ownLineup && typeof ctx.ownLineup === 'object') {
    for (const lane of ROLES) {
      const rawName = String(ctx.ownLineup[lane] || '').trim();
      if (!rawName || /^(?:待定|暂无|无)$/.test(rawName)) continue;
      if (mode === 'player' && isProtagName(rawName)) continue; // 已在步骤 1 处理
      const curKey = club.roster?.[lane];
      const curP = curKey ? world.players[curKey] : null;
      const curMatch = curP && (
        String(curP.id || '').toLowerCase() === rawName.toLowerCase() ||
        String(curP.name || '').toLowerCase() === rawName.toLowerCase()
      );
      if (curMatch) continue;
      const targetKey = findOrCreatePlayerByNameInWorld(world, rawName, lane, club.tag, db);
      if (targetKey && targetKey !== curKey) {
        const oldName = curP?.id || '';
        assignPlayerToClubStarterSlot(world, club.tag, lane, targetKey);
        changes.push(`${club.tag} ${lane} 首发已同步为 ${world.players[targetKey]?.id || rawName}${oldName ? `（原 ${oldName} 转替补）` : ''}`);
      }
    }
  }

  // 3) 同步 MVU 世界.战队变动（其他战队在正文里发生的转会/截胡）
  if (syncRoster && ctx.transfersByTeam && typeof ctx.transfersByTeam === 'object') {
    for (const [rawTeam, lanes] of Object.entries(ctx.transfersByTeam)) {
      const tTag = String(rawTeam || '').toUpperCase();
      const targetClub = world.clubs?.[tTag];
      if (!targetClub || !lanes || typeof lanes !== 'object') continue;
      for (const [lane, rawName] of Object.entries(lanes)) {
        if (!ROLES.includes(lane) || !rawName) continue;
        if (tTag === club.tag && mode === 'player' && isProtagName(rawName)) continue;
        const curKey = targetClub.roster?.[lane];
        const curP = curKey ? world.players[curKey] : null;
        if (curP && (String(curP.id || '').toLowerCase() === String(rawName).toLowerCase() || String(curP.name || '').toLowerCase() === String(rawName).toLowerCase())) {
          continue;
        }
        const pk = findOrCreatePlayerByNameInWorld(world, rawName, lane, tTag, db);
        if (pk && pk !== curKey) {
          assignPlayerToClubStarterSlot(world, tTag, lane, pk);
          changes.push(`蝴蝶效应转会：${world.players[pk]?.id || rawName} → ${tTag} (${lane})`);
        }
      }
    }
  }

  // 4) 同步 MVU 所属战队.赛季战绩（仅在正文战绩场次多于终端当前场次时自动推进对齐，绝不倒退已有终端战绩）
  if (syncRecord) {
    const recRaw = ctx.clubInfo?.赛季战绩 || ctx.clubInfo?.战绩 || '';
    const parsedRec = parseSeasonRecordText(recRaw);
    if (parsedRec) {
      const mvuTotal = parsedRec.wins + parsedRec.losses;
      const curTotal = (Number(club.wins) || 0) + (Number(club.losses) || 0);
      if (mvuTotal > curTotal) {
        const res = advanceUserClubRecordToTarget(world, parsedRec.wins, parsedRec.losses, parsedRec.streak);
        if (res.applied) {
          changes.push(`${club.tag} 赛季战绩已对齐为 ${parsedRec.wins}胜${parsedRec.losses}负（同步推进 ${res.advancedMatches} 场赛程）`);
        }
      }
    }
  }

  // 5) 同步 MVU 联赛.积分榜（若正文 AI 维护了各队战绩数组）
  if (syncStandings && Array.isArray(ctx.statDataRaw?.联赛?.积分榜)) {
    for (const row of ctx.statDataRaw.联赛.积分榜) {
      const rTag = String(row?.战队 || row?.队伍 || row?.tag || '').trim().toUpperCase();
      if (!rTag || rTag === club.tag || !world.clubs?.[rTag]) continue;
      const parsed = parseSeasonRecordText(row?.战绩 ?? row);
      if (!parsed) continue;
      const tc = world.clubs[rTag];
      if ((parsed.wins + parsed.losses) > ((tc.wins || 0) + (tc.losses || 0))) {
        tc.wins = parsed.wins;
        tc.losses = parsed.losses;
        if (tc.gameWins < parsed.wins * 2) tc.gameWins = parsed.wins * 2;
        if (tc.gameLosses < parsed.losses * 2) tc.gameLosses = parsed.losses * 2;
        changes.push(`积分榜同步：${rTag} ${parsed.wins}-${parsed.losses}`);
      }
    }
  }

  return { ok: true, changed: changes.length > 0, changes };
}

/**
 * 纯只读 MVU 同步差异预览（绝不修改真实 world）：
 * 打开小手机时自动探测正文最新楼层 MVU 与当前动态世界的实质差异，供顶部温和确认卡展示。
 */
export function previewMvuSyncDiff(world, ctx, { db = null } = {}) {
  if (!world?.meta || !world?.clubs || !ctx?.fromLiveCard) {
    return { hasDiff: false, changes: [], sig: '' };
  }
  try {
    const dryWorld = JSON.parse(JSON.stringify(world));
    const res = syncEraWorldFromMvuContext(dryWorld, ctx, { db });
    const changes = res?.ok && res?.changed && Array.isArray(res.changes) ? res.changes : [];
    return {
      hasDiff: changes.length > 0,
      changes,
      sig: changes.join('|'),
    };
  } catch (_) {
    return { hasDiff: false, changes: [], sig: '' };
  }
}

/**
 * Story-First 老档/正文手动校准：玩家可直接补录当前胜负/连胜，或一键把自己/截胡选手落位首发，10 秒对齐老档！
 */
export function calibrateEraClubStateManually(world, {
  wins = null,
  losses = null,
  streak = null,
  defeatedOpponents = [],
  putUserInStarter = false,
  userRole = null,
  userIgn = null,
  userOvr = null,
  replaceSlots = null,
  db = null,
} = {}) {
  if (!world?.meta || !world?.clubs) return { ok: false, reason: 'NO_WORLD' };
  const userTag = world.meta.userClubTag;
  const club = userTag ? world.clubs[userTag] : null;
  if (!club) return { ok: false, reason: 'NO_CLUB' };

  const notes = [];
  if (putUserInStarter) {
    const key = world.meta.userPlayerKey || '__user_player__';
    world.meta.userPlayerKey = key;
    const role = ROLES.includes(String(userRole || '').toUpperCase()) ? String(userRole).toUpperCase() : (world.players[key]?.role || 'MID');
    const ign = String(userIgn || world.meta.userName || world.players[key]?.id || '主角').trim();
    const ovr = Number.isFinite(Number(userOvr)) && Number(userOvr) > 0 ? Math.max(55, Math.min(99, Math.round(Number(userOvr)))) : (world.players[key]?.ovr || 85);
    const existing = world.players[key];
    world.players[key] = {
      ...(existing || {}),
      key,
      id: ign,
      ign,
      name: existing?.name || ign,
      role,
      nationality: existing?.nationality || (club.region === 'LCK' ? 'KR' : 'CN'),
      age: existing?.age || 19,
      ovr,
      potential: Math.max(ovr, existing?.potential || Math.min(99, ovr + 5)),
      clubTag: club.tag,
      retired: false,
      morale: existing?.morale ?? 1,
      condition: existing?.condition ?? 95,
      contractYears: existing?.contractYears || 2,
      salary: existing?.salary ?? estimatePlayerSalary(ovr, world.meta.currentSeasonNum || 15),
      careerTitles: existing?.careerTitles || 0,
      isUserMainPlayer: world.meta.mode === 'player',
      signatures: existing?.signatures || [],
    };
    const prevKey = club.roster?.[role];
    const prevName = prevKey && prevKey !== key ? (world.players[prevKey]?.id || '') : '';
    assignPlayerToClubStarterSlot(world, club.tag, role, key);
    notes.push(`已将「${ign}」排入 ${club.tag} ${role} 首发${prevName ? `（${prevName} 已移入替补席）` : ''}`);
  }

  if (replaceSlots && typeof replaceSlots === 'object') {
    for (const lane of ROLES) {
      const rawName = String(replaceSlots[lane] || '').trim();
      if (!rawName) continue;
      const curKey = club.roster?.[lane];
      const curP = curKey ? world.players[curKey] : null;
      if (curP && (String(curP.id || '').toLowerCase() === rawName.toLowerCase() || String(curP.name || '').toLowerCase() === rawName.toLowerCase())) {
        continue;
      }
      const pk = findOrCreatePlayerByNameInWorld(world, rawName, lane, club.tag, db);
      if (pk && pk !== curKey) {
        assignPlayerToClubStarterSlot(world, club.tag, lane, pk);
        notes.push(`${lane} 首发已校准为 ${world.players[pk]?.id || rawName}`);
      }
    }
  }

  const hasW = wins !== null && wins !== undefined && wins !== '' && Number.isFinite(Number(wins));
  const hasL = losses !== null && losses !== undefined && losses !== '' && Number.isFinite(Number(losses));
  const hasS = streak !== null && streak !== undefined && streak !== '' && Number.isFinite(Number(streak));
  if (hasW || hasL || hasS) {
    const tw = hasW ? Math.max(0, Math.round(Number(wins))) : (club.wins || 0);
    const tl = hasL ? Math.max(0, Math.round(Number(losses))) : (club.losses || 0);
    const ts = hasS ? Math.round(Number(streak)) : null;
    const res = advanceUserClubRecordToTarget(world, tw, tl, ts);
    notes.push(`${club.tag} 战绩已校准为 ${tw}胜${tl}负${ts !== null ? `（${ts >= 0 ? `${ts}连胜` : `${Math.abs(ts)}连败`}）` : ''}${res.advancedMatches > 0 ? `，并同步推进 ${res.advancedMatches} 场赛程` : ''}`);
  }

  // 处理老档指定「已击败过的对手」（例如 EDG, LNG）：优先标已打且将对方从伪全胜扣回真实负场（支持幂等，重复保存不重复扣分！）
  const rawDefeated = Array.isArray(defeatedOpponents)
    ? defeatedOpponents
    : String(defeatedOpponents || '').split(/[,，、;\s\/]+/);
  const defeatedList = [...new Set(rawDefeated.map((x) => String(x || '').trim().toUpperCase()).filter((t) => t && t !== userTag && world.clubs?.[t]))];
  if (defeatedList.length) {
    world.meta.calibratedDefeatedOpps = Array.isArray(world.meta.calibratedDefeatedOpps) ? world.meta.calibratedDefeatedOpps : [];
    const appliedOpps = [];
    for (const oppTag of defeatedList) {
      const oppClub = world.clubs[oppTag];
      if (!oppClub) continue;
      const alreadyBeatInSched = (world.schedule || []).some(
        (m) => m.played && m.winnerTag === userTag && ((m.blueTag === userTag && m.redTag === oppTag) || (m.redTag === userTag && m.blueTag === oppTag))
      );
      if (alreadyBeatInSched || world.meta.calibratedDefeatedOpps.includes(oppTag)) continue;

      const pendingMatch = (world.schedule || []).find(
        (m) => !m.played && ((m.blueTag === userTag && m.redTag === oppTag) || (m.redTag === userTag && m.blueTag === oppTag))
      );
      if (pendingMatch) {
        pendingMatch.played = true;
        pendingMatch.winnerTag = userTag;
        pendingMatch.scoreText = pendingMatch.blueTag === userTag ? '2:0' : '0:2';
      }
      // 若对方已有后台模拟出的伪全胜/多胜场，将 1 场胜转换为 1 场负（保持总场次合理）；否则直接 +1 负
      if ((oppClub.wins || 0) > 0 && (oppClub.wins + oppClub.losses) >= (club.wins + club.losses)) {
        oppClub.wins -= 1;
        oppClub.losses += 1;
        oppClub.gameWins = Math.max(0, (oppClub.gameWins || 0) - 2);
        oppClub.gameLosses = (oppClub.gameLosses || 0) + 2;
      } else {
        oppClub.losses = (oppClub.losses || 0) + 1;
        oppClub.gameLosses = (oppClub.gameLosses || 0) + 2;
      }
      oppClub.streak = oppClub.streak <= 0 ? oppClub.streak - 1 : -1;
      world.meta.calibratedDefeatedOpps.push(oppTag);
      appliedOpps.push(oppTag);
    }
    if (appliedOpps.length) {
      notes.push(`已将老档击败过的对手 ${appliedOpps.join('、')} 同步记为对阵 ${club.tag} 落败`);
    }
  }

  return { ok: true, notes, club };
}
