/**
 * V3.1 Wave 2 (BP-08) · 完整季后赛 / 国际赛全赛制引擎、赛外观战二路推演 & 荣誉名人堂
 * 遵守项目第 0 号铁律：剧情是最重要的（Story First）
 *
 * 设计特点：
 * - 无循环依赖：仅依赖 match_rules.js 与 sim_engine.js，所有赛区/积分计算直接基于 world 快照；
 * - 双赛制随时切换：默认「compact 紧凑高燃赛制」，随时可切「full 完整全赛制」（双败季后赛/冒泡赛/S1-S12小组赛/S13-S16瑞士轮/S13+8队双败MSI/S15+先锋赛/12月德杯）；
 * - 赛外观战 / 二路解说：未晋级或围观别队时，可点任意一场 AI 对决跑出真实每局比分、关键波次转折、10人 KDA 与 MVP/SVP，客观馈入正文 AI；
 * - 老档 100% 兼容：所有字段通过 ensureTournamentAndHofState 懒初始化。
 */

import { ROLES, ROLE_CN, resolveSeasonMechanics } from './match_rules.js';
import { createSimState, stepSimNode } from './sim_engine.js';

const TOURNAMENT_REGIONS = ['LPL', 'LCK', 'LEC', 'LCS', 'PCS'];
const ABILITY_DIMS = ['操作', '意识', '团战', '对线', '发育', '反应', '进攻', '防守', '沟通', '适应'];

export const TOURNAMENT_META = {
  SPRING_PLAYOFFS: { id: 'SPRING_PLAYOFFS', label: '春季季后赛', shortLabel: '春决季后赛', isInternational: false },
  FIRST_STAND: { id: 'FIRST_STAND', label: '全球先锋赛 First Stand', shortLabel: '先锋赛', isInternational: true },
  MSI: { id: 'MSI', label: 'MSI 季中冠军赛', shortLabel: 'MSI', isInternational: true },
  SUMMER_PLAYOFFS: { id: 'SUMMER_PLAYOFFS', label: '夏季季后赛与资格冒泡赛', shortLabel: '夏决季后赛', isInternational: false },
  WORLDS: { id: 'WORLDS', label: '英雄联盟全球总决赛 Worlds', shortLabel: '全球总决赛', isInternational: true },
  DEMACIA_CUP: { id: 'DEMACIA_CUP', label: '德玛西亚杯冬季赛', shortLabel: '德玛西亚杯', isInternational: false },
};

function makeTourRng(seed = 20260801) {
  let s = (Number(seed) || 20260801) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getClubOvrLocal(world, tag) {
  const club = world?.clubs?.[tag];
  if (!club) return 76;
  const ovrs = ROLES.map((r) => world.players?.[club.roster?.[r]]?.ovr).filter((v) => Number.isFinite(v));
  if (!ovrs.length) return 76;
  return Math.round((ovrs.reduce((a, b) => a + b, 0) / ovrs.length) * 10) / 10;
}

function getSortedRegionClubs(world, region) {
  const clubs = Object.values(world?.clubs || {}).filter((c) => c.region === region);
  return clubs
    .map((c) => ({
      tag: c.tag,
      name: c.name || c.tag,
      region: c.region,
      wins: c.wins || 0,
      losses: c.losses || 0,
      diff: (c.gameWins || 0) - (c.gameLosses || 0),
      avgOvr: getClubOvrLocal(world, c.tag),
    }))
    .sort((a, b) => b.wins - a.wins || b.diff - a.diff || b.avgOvr - a.avgOvr);
}

/**
 * 懒初始化老存档/新存档的杯赛、赛制偏好、赛季积分与荣誉名人堂字段
 */
export function ensureTournamentAndHofState(world) {
  if (!world) return null;
  if (!world.meta) world.meta = {};
  if (!world.meta.tournamentFormat) world.meta.tournamentFormat = 'compact'; // 'compact' | 'full'
  if (world.tournament === undefined) world.tournament = null;
  if (!world.seasonPoints || typeof world.seasonPoints !== 'object') world.seasonPoints = {};
  if (!world.lastWorldsPerformance || typeof world.lastWorldsPerformance !== 'object') world.lastWorldsPerformance = {};
  if (!world.hallOfFame || typeof world.hallOfFame !== 'object') {
    world.hallOfFame = {
      champions: [],
      championSkins: [],
      legends: [],
      goldenRoadCompleted: [],
      currentYearWinners: {},
    };
  }
  const hof = world.hallOfFame;
  if (!Array.isArray(hof.champions)) hof.champions = [];
  if (!Array.isArray(hof.championSkins)) hof.championSkins = [];
  if (!Array.isArray(hof.legends)) hof.legends = [];
  if (!Array.isArray(hof.goldenRoadCompleted)) hof.goldenRoadCompleted = [];
  if (!hof.currentYearWinners || typeof hof.currentYearWinners !== 'object') hof.currentYearWinners = {};
  return hof;
}

export function setTournamentFormatMode(world, mode = 'compact') {
  ensureTournamentAndHofState(world);
  const next = mode === 'full' ? 'full' : 'compact';
  world.meta.tournamentFormat = next;
  // 若当前杯赛尚未打过任何一场，允许立即按新赛制重排签表！
  const t = world.tournament;
  if (t && !t.finished && !(t.matches || []).some((m) => m.played)) {
    return startTournament(world, t.type, { formatMode: next });
  }
  return { ok: true, formatMode: next, tournament: world.tournament };
}

function makeTourMatch({
  id,
  tournamentType,
  phaseKey,
  roundKey,
  roundName,
  eventName,
  dateStr,
  region,
  bo = 'BO5',
  blueTag,
  redTag,
  userClubTag,
  isUserEmployed = true,
  groupName = null,
  bracketSlot = null,
}) {
  return {
    id,
    stage: 'tournament',
    tournamentType,
    phaseKey,
    roundKey,
    roundName,
    eventName,
    dateStr,
    region,
    bo,
    blueTag,
    redTag,
    groupName,
    bracketSlot,
    played: false,
    winnerTag: null,
    loserTag: null,
    scoreText: '',
    mvpIgn: '',
    isUserMatch: Boolean(isUserEmployed && userClubTag && (blueTag === userClubTag || redTag === userClubTag)),
    spectatorReport: null,
  };
}

function isUserActiveInClub(world) {
  const mode = world?.meta?.mode;
  if (mode === 'gm') return world?.ownerState?.gmJobStatus !== 'fired_free_agent';
  if (mode === 'coach' && !world?.meta?.activeHats?.owner && !world?.meta?.activeHats?.gm) {
    return world?.userCoach?.jobStatus === 'employed';
  }
  return Boolean(world?.meta?.userClubTag);
}

function pickInternationalSeeds(world, targetCount = 8) {
  const userRegion = world?.meta?.userRegion || 'LPL';
  const year = world?.meta?.currentYear || 2025;
  const hofYear = world?.hallOfFame?.currentYearWinners?.[year] || {};
  const quotas = targetCount >= 16
    ? { LPL: 4, LCK: 4, LEC: 3, LCS: 3, PCS: 2 }
    : targetCount >= 8
      ? { LPL: 2, LCK: 2, LEC: 2, LCS: 1, PCS: 1 }
      : targetCount >= 6
        ? { LPL: 2, LCK: 2, LEC: 1, LCS: 1, PCS: 0 }
        : targetCount === 5
          ? { LPL: 1, LCK: 1, LEC: 1, LCS: 1, PCS: 1 }
          : { LPL: 1, LCK: 1, LEC: 1, LCS: 1, PCS: 0 };

  const picked = [];
  const used = new Set();

  // 先把各赛区已知季后赛种子（如有）优先置顶
  for (const reg of TOURNAMENT_REGIONS) {
    const q = quotas[reg] || 0;
    if (q <= 0) continue;
    const preSeeds = Array.isArray(world?.regionalSeeds?.[reg]) && reg === userRegion
      ? world.regionalSeeds[reg]
      : [];
    const fallback = getSortedRegionClubs(world, reg).map((x) => x.tag);
    const ordered = [...new Set([...preSeeds, ...fallback])].filter((t) => world?.clubs?.[t]);
    let cnt = 0;
    for (const tag of ordered) {
      if (cnt >= q || used.has(tag)) continue;
      used.add(tag);
      picked.push({ tag, region: reg, seed: cnt + 1 });
      cnt += 1;
    }
  }

  // 若某些赛区早年队伍数不足，按全球高 OVR 俱乐部补齐至目标队数
  if (picked.length < targetCount) {
    const allClubs = Object.values(world?.clubs || {})
      .filter((c) => !used.has(c.tag))
      .sort((a, b) => getClubOvrLocal(world, b.tag) - getClubOvrLocal(world, a.tag));
    for (const c of allClubs) {
      if (picked.length >= targetCount) break;
      used.add(c.tag);
      picked.push({ tag: c.tag, region: c.region, seed: 4 });
    }
  }

  // 若是春决/夏决冠军且尚未在列，确保入选
  const champCandidate = hofYear.SUMMER_PLAYOFFS?.champion || hofYear.SPRING_PLAYOFFS?.champion;
  if (champCandidate && !used.has(champCandidate) && world?.clubs?.[champCandidate] && picked.length) {
    picked[picked.length - 1] = { tag: champCandidate, region: world.clubs[champCandidate].region, seed: 1 };
  }

  return picked;
}

function buildDrawSummaryLines(tour) {
  const lines = [];
  if (tour.phase === 'GROUPS' && tour.groups) {
    for (const [gName, members] of Object.entries(tour.groups)) {
      lines.push(`${gName} 组：${members.map((m) => `${m.tag}(${m.region})`).join(' / ')}`);
    }
  } else if (tour.phase === 'SWISS') {
    const r1 = tour.matches.filter((m) => m.roundKey === 'SWISS_R1');
    r1.forEach((m, i) => lines.push(`瑞士轮首轮 #${i + 1}：${m.blueTag} vs ${m.redTag}（${m.bo}）`));
  } else {
    const open = tour.matches.filter((m) => !m.played);
    open.forEach((m) => lines.push(`${m.roundName}：${m.blueTag} vs ${m.redTag}（${m.bo}）`));
  }
  return lines;
}

function buildSwissRoundMatches(world, tour, roundNum) {
  const rng = makeTourRng((world.meta.rngState || 1000) + roundNum * 733 + tour.year * 17);
  const active = Object.values(tour.swissRecords || {}).filter((r) => r.status === 'ACTIVE');
  if (!active.length) return [];

  // 按当前战绩分桶（如 2-0, 1-1, 0-2）
  const buckets = {};
  for (const rec of active) {
    const k = `${rec.wins}-${rec.losses}`;
    if (!buckets[k]) buckets[k] = [];
    buckets[k].push(rec);
  }
  const bucketKeys = Object.keys(buckets).sort((a, b) => {
    const [aw, al] = a.split('-').map(Number);
    const [bw, bl] = b.split('-').map(Number);
    return bw - aw || al - bl;
  });

  const userClubTag = world.meta.userClubTag;
  const employed = isUserActiveInClub(world);
  const newMatches = [];
  let seq = 1;
  let carryOver = null;

  for (const bk of bucketKeys) {
    const list = [...buckets[bk]];
    if (carryOver) {
      list.unshift(carryOver);
      carryOver = null;
    }
    // 洗牌后尽量避免首轮同赛区、避免重复交手
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    while (list.length >= 2) {
      const a = list.shift();
      let pickIdx = list.findIndex((b) => !a.opponents.includes(b.tag) && (roundNum > 1 || b.region !== a.region));
      if (pickIdx < 0) pickIdx = list.findIndex((b) => !a.opponents.includes(b.tag));
      if (pickIdx < 0) pickIdx = 0;
      const [b] = list.splice(pickIdx, 1);
      const isDecider = a.wins === 2 || a.losses === 2 || b.wins === 2 || b.losses === 2;
      const bo = isDecider ? 'BO3' : 'BO1';
      const labelTag = a.wins === 2 && b.wins === 2
        ? '晋级战'
        : a.losses === 2 && b.losses === 2
          ? '生死淘汰战'
          : `${bk} 组`;
      newMatches.push(
        makeTourMatch({
          id: `${tour.id}_SW${roundNum}_${seq++}`,
          tournamentType: tour.type,
          phaseKey: 'SWISS',
          roundKey: `SWISS_R${roundNum}`,
          roundName: `瑞士轮第 ${roundNum} 轮（${labelTag}）`,
          eventName: tour.name,
          dateStr: `${tour.year}-10-${String(Math.min(25, 4 + roundNum * 3)).padStart(2, '0')}`,
          region: 'INTL',
          bo,
          blueTag: a.tag,
          redTag: b.tag,
          userClubTag,
          isUserEmployed: employed,
          bracketSlot: `SW${roundNum}_${seq - 1}`,
        })
      );
    }
    if (list.length === 1) carryOver = list[0];
  }
  return newMatches;
}

function buildKnockoutQuarterfinals(world, tour, top8Tags) {
  const rng = makeTourRng((world.meta.rngState || 2026) + tour.year * 97 + 13);
  const tags = [...top8Tags].slice(0, 8);
  // 分高低种子抽签（前 4 抽后 4，尽量错开同区）
  const poolA = tags.slice(0, 4);
  const poolB = tags.slice(4, 8);
  for (let i = poolB.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [poolB[i], poolB[j]] = [poolB[j], poolB[i]];
  }
  const userClubTag = world.meta.userClubTag;
  const employed = isUserActiveInClub(world);
  const matches = [];
  for (let i = 0; i < Math.min(poolA.length, poolB.length); i++) {
    matches.push(
      makeTourMatch({
        id: `${tour.id}_QF${i + 1}`,
        tournamentType: tour.type,
        phaseKey: 'KNOCKOUT',
        roundKey: 'QF',
        roundName: `八强淘汰赛 #${i + 1}`,
        eventName: tour.name,
        dateStr: `${tour.year}-10-${String(18 + i).padStart(2, '0')}`,
        region: 'INTL',
        bo: 'BO5',
        blueTag: poolA[i],
        redTag: poolB[i],
        userClubTag,
        isUserEmployed: employed,
        bracketSlot: `QF${i + 1}`,
      })
    );
  }
  return matches;
}

function buildKnockoutSemis(world, tour, top4Tags, { month = '04', startDay = 15, region = 'LPL', prefix = '' } = {}) {
  const userClubTag = world.meta.userClubTag;
  const employed = isUserActiveInClub(world);
  const [s1, s2, s3, s4] = top4Tags;
  const res = [];
  if (s1 && s4) {
    res.push(
      makeTourMatch({
        id: `${tour.id}_SF1`,
        tournamentType: tour.type,
        phaseKey: 'KNOCKOUT',
        roundKey: 'SF',
        roundName: `${prefix}半决赛 #1`,
        eventName: tour.name,
        dateStr: `${tour.year}-${month}-${String(startDay).padStart(2, '0')}`,
        region,
        bo: 'BO5',
        blueTag: s1,
        redTag: s4,
        userClubTag,
        isUserEmployed: employed,
        bracketSlot: 'SF1',
      })
    );
  }
  if (s2 && s3) {
    res.push(
      makeTourMatch({
        id: `${tour.id}_SF2`,
        tournamentType: tour.type,
        phaseKey: 'KNOCKOUT',
        roundKey: 'SF',
        roundName: `${prefix}半决赛 #2`,
        eventName: tour.name,
        dateStr: `${tour.year}-${month}-${String(startDay + 1).padStart(2, '0')}`,
        region,
        bo: 'BO5',
        blueTag: s2,
        redTag: s3,
        userClubTag,
        isUserEmployed: employed,
        bracketSlot: 'SF2',
      })
    );
  }
  return res;
}

/**
 * 启动指定杯赛（支持紧凑 compact 与完整 full 双赛制）
 */
export function startTournament(world, type = 'SPRING_PLAYOFFS', { formatMode = null } = {}) {
  if (!world?.meta) return { ok: false, reason: 'NO_WORLD' };
  ensureTournamentAndHofState(world);
  const fmt = formatMode === 'full' || formatMode === 'compact' ? formatMode : (world.meta.tournamentFormat || 'compact');
  world.meta.tournamentFormat = fmt;

  const year = world.meta.currentYear || 2025;
  const seasonNum = world.meta.currentSeasonNum || 15;
  const seasonId = world.meta.currentSeason || `S${seasonNum}`;
  const userRegion = world.meta.userRegion || 'LPL';
  const userClubTag = world.meta.userClubTag;
  const employed = isUserActiveInClub(world);

  const metaInfo = TOURNAMENT_META[type] || TOURNAMENT_META.SPRING_PLAYOFFS;
  const isIntl = metaInfo.isInternational;
  const eventRegion = isIntl ? 'INTL' : userRegion;

  let name = `${year} ${userRegion} ${metaInfo.label}`;
  if (type === 'FIRST_STAND') name = `${year} 全球先锋赛（First Stand）`;
  else if (type === 'MSI') name = `${year} MSI 季中冠军赛`;
  else if (type === 'WORLDS') name = `${year} ${seasonId} 全球总决赛（Worlds）`;
  else if (type === 'DEMACIA_CUP') name = `${year} 德玛西亚杯冬季赛（新阵首秀）`;

  const tour = {
    id: `${seasonId}_${type}_${fmt}_${Date.now() % 10000}`,
    type,
    name,
    shortLabel: metaInfo.shortLabel,
    year,
    seasonId,
    seasonNum,
    region: eventRegion,
    formatMode: fmt,
    isInternational: isIntl,
    phase: 'KNOCKOUT', // 'GROUPS' | 'SWISS' | 'DOUBLE_ELIM' | 'KNOCKOUT' | 'GAUNTLET'
    subFormatLabel: '',
    participants: [],
    matches: [],
    groups: null,
    groupStandings: null,
    swissRecords: null,
    swissRound: 0,
    doubleElimState: null,
    gauntletPool: null,
    userQualified: false,
    finished: false,
    championTag: null,
    runnerUpTag: null,
    fmvp: null,
    drawLines: [],
    drawBroadcasted: false,
    pendingChampionSkins: false,
  };

  if (type === 'SPRING_PLAYOFFS' || type === 'SUMMER_PLAYOFFS') {
    const ranked = getSortedRegionClubs(world, userRegion);
    const month = type === 'SPRING_PLAYOFFS' ? '04' : '08';
    if (fmt === 'full' && ranked.length >= 6) {
      // 完整 6 队双败淘汰制（R1 3v6 / 4v5 → 胜者组半决赛 1v胜 / 2v胜 → 败者组 → 总决赛）
      const top6 = ranked.slice(0, 6);
      tour.phase = 'DOUBLE_ELIM';
      tour.subFormatLabel = type === 'SUMMER_PLAYOFFS'
        ? '完整全赛制 · 6队双败淘汰 + 世界赛资格冒泡赛'
        : '完整全赛制 · 6队双败淘汰制（胜/败者组全 BO5）';
      tour.participants = top6.map((x, idx) => ({ tag: x.tag, region: x.region, seed: idx + 1 }));
      tour.doubleElimState = {
        mode: '6TEAM',
        seeds: top6.map((x) => x.tag),
        step: 'PLAYIN_R1',
        upperWinners: [],
        upperLosers: [],
        lowerAlive: [],
        ubChampion: null,
        lbChampion: null,
      };
      tour.matches.push(
        makeTourMatch({
          id: `${tour.id}_R1_A`, tournamentType: type, phaseKey: 'DOUBLE_ELIM', roundKey: 'DE_R1',
          roundName: '季后赛首轮 #1（3 vs 6）', eventName: name, dateStr: `${year}-${month}-08`,
          region: userRegion, bo: 'BO5', blueTag: top6[2].tag, redTag: top6[5].tag,
          userClubTag, isUserEmployed: employed, bracketSlot: 'DE_R1_A',
        }),
        makeTourMatch({
          id: `${tour.id}_R1_B`, tournamentType: type, phaseKey: 'DOUBLE_ELIM', roundKey: 'DE_R1',
          roundName: '季后赛首轮 #2（4 vs 5）', eventName: name, dateStr: `${year}-${month}-09`,
          region: userRegion, bo: 'BO5', blueTag: top6[3].tag, redTag: top6[4].tag,
          userClubTag, isUserEmployed: employed, bracketSlot: 'DE_R1_B',
        })
      );
    } else {
      const top4 = ranked.slice(0, Math.min(4, ranked.length));
      tour.phase = 'KNOCKOUT';
      tour.subFormatLabel = '紧凑高燃赛制 · 4强单败淘汰（BO5）';
      tour.participants = top4.map((x, idx) => ({ tag: x.tag, region: x.region, seed: idx + 1 }));
      tour.matches.push(...buildKnockoutSemis(world, tour, top4.map((x) => x.tag), { month, startDay: 14, region: userRegion, prefix: type === 'SPRING_PLAYOFFS' ? '春季' : '夏季' }));
    }
  } else if (type === 'FIRST_STAND') {
    const seeds = pickInternationalSeeds(world, fmt === 'full' ? 5 : 4);
    tour.participants = seeds;
    if (fmt === 'full' && seeds.length >= 5) {
      tour.phase = 'GROUPS';
      tour.subFormatLabel = '完整全赛制 · 五大赛区冠军单循环 + 4强全局BP BO5';
      tour.groups = { A: seeds };
      tour.groupStandings = { A: Object.fromEntries(seeds.map((s) => [s.tag, { tag: s.tag, region: s.region, wins: 0, losses: 0 }])) };
      let seq = 1;
      for (let i = 0; i < seeds.length; i++) {
        for (let j = i + 1; j < seeds.length; j++) {
          tour.matches.push(
            makeTourMatch({
              id: `${tour.id}_G_${seq++}`, tournamentType: type, phaseKey: 'GROUPS', roundKey: 'GROUP_STAGE',
              roundName: `先锋赛循环赛 #${seq - 1}`, eventName: name, dateStr: `${year}-03-${String(10 + seq).padStart(2, '0')}`,
              region: 'INTL', bo: 'BO3', blueTag: seeds[i].tag, redTag: seeds[j].tag,
              userClubTag, isUserEmployed: employed, groupName: 'A',
            })
          );
        }
      }
    } else {
      tour.phase = 'KNOCKOUT';
      tour.subFormatLabel = '紧凑高燃赛制 · 4强全局BP BO5 淘汰赛';
      tour.matches.push(...buildKnockoutSemis(world, tour, seeds.map((s) => s.tag), { month: '03', startDay: 14, region: 'INTL', prefix: '先锋赛' }));
    }
  } else if (type === 'MSI') {
    if (fmt === 'full' && seasonNum >= 13) {
      // S13–S16+ MSI 完整 8 队双败淘汰赛（全 BO5！）
      const seeds = pickInternationalSeeds(world, 8);
      tour.participants = seeds;
      tour.phase = 'DOUBLE_ELIM';
      tour.subFormatLabel = '完整全赛制 · MSI 8队双败淘汰（胜/败者组全 BO5）';
      tour.doubleElimState = {
        mode: '8TEAM',
        seeds: seeds.map((s) => s.tag),
        step: 'UB_QF',
        ubChamp: null,
        lbChamp: null,
      };
      const pairs = [[0, 7], [3, 4], [1, 6], [2, 5]];
      pairs.forEach(([a, b], idx) => {
        if (!seeds[a] || !seeds[b]) return;
        tour.matches.push(
          makeTourMatch({
            id: `${tour.id}_UBQF${idx + 1}`, tournamentType: type, phaseKey: 'DOUBLE_ELIM', roundKey: 'UB_QF',
            roundName: `MSI 胜者组首轮 #${idx + 1}`, eventName: name, dateStr: `${year}-05-${String(8 + idx).padStart(2, '0')}`,
            region: 'INTL', bo: 'BO5', blueTag: seeds[a].tag, redTag: seeds[b].tag,
            userClubTag, isUserEmployed: employed, bracketSlot: `UB_QF_${idx + 1}`,
          })
        );
      });
    } else if (fmt === 'full') {
      // S5–S12 MSI 完整 6 队循环小组赛 → 4 强淘汰赛
      const seeds = pickInternationalSeeds(world, 6);
      tour.participants = seeds;
      tour.phase = 'GROUPS';
      tour.subFormatLabel = '完整全赛制 · MSI 6强双循环小组赛 → 4强 BO5';
      tour.groups = { MSI: seeds };
      tour.groupStandings = { MSI: Object.fromEntries(seeds.map((s) => [s.tag, { tag: s.tag, region: s.region, wins: 0, losses: 0 }])) };
      let seq = 1;
      for (let i = 0; i < seeds.length; i++) {
        for (let j = i + 1; j < seeds.length; j++) {
          tour.matches.push(
            makeTourMatch({
              id: `${tour.id}_G_${seq++}`, tournamentType: type, phaseKey: 'GROUPS', roundKey: 'GROUP_STAGE',
              roundName: `MSI 小组赛 #${seq - 1}`, eventName: name, dateStr: `${year}-05-${String(Math.min(18, 6 + Math.floor(seq / 2))).padStart(2, '0')}`,
              region: 'INTL', bo: 'BO1', blueTag: seeds[i].tag, redTag: seeds[j].tag,
              userClubTag, isUserEmployed: employed, groupName: 'MSI',
            })
          );
        }
      }
    } else {
      const seeds = pickInternationalSeeds(world, 4);
      tour.participants = seeds;
      tour.phase = 'KNOCKOUT';
      tour.subFormatLabel = '紧凑高燃赛制 · MSI 四强争霸 BO5';
      tour.matches.push(...buildKnockoutSemis(world, tour, seeds.map((s) => s.tag), { month: '05', startDay: 14, region: 'INTL', prefix: 'MSI ' }));
    }
  } else if (type === 'WORLDS') {
    if (fmt === 'full') {
      const seeds = pickInternationalSeeds(world, 16);
      tour.participants = seeds;
      if (seasonNum >= 13 && seeds.length >= 8) {
        // S13–S16 全球总决赛完整 16 队瑞士轮（3胜晋级 / 3败淘汰）→ 抽签 8 强 BO5
        tour.phase = 'SWISS';
        tour.swissRound = 1;
        tour.subFormatLabel = '完整全赛制 · 16队瑞士轮（3胜晋级/3败淘汰）→ 抽签8强 BO5';
        tour.swissRecords = Object.fromEntries(
          seeds.map((s) => [s.tag, { tag: s.tag, region: s.region, wins: 0, losses: 0, status: 'ACTIVE', opponents: [] }])
        );
        tour.matches.push(...buildSwissRoundMatches(world, tour, 1));
      } else {
        // S1–S12 全球总决赛完整 16 队 4 组双循环小组赛 → 抽签 8 强 BO5
        tour.phase = 'GROUPS';
        tour.subFormatLabel = '完整全赛制 · 16队四组双循环小组赛 → 抽签8强 BO5';
        const gNames = ['A', 'B', 'C', 'D'];
        tour.groups = { A: [], B: [], C: [], D: [] };
        tour.groupStandings = { A: {}, B: {}, C: {}, D: {} };
        seeds.forEach((s, idx) => {
          const g = gNames[idx % 4];
          tour.groups[g].push(s);
          tour.groupStandings[g][s.tag] = { tag: s.tag, region: s.region, wins: 0, losses: 0 };
        });
        let seq = 1;
        for (const g of gNames) {
          const members = tour.groups[g];
          for (let leg = 1; leg <= 2; leg++) {
            for (let i = 0; i < members.length; i++) {
              for (let j = i + 1; j < members.length; j++) {
                const a = leg === 1 ? members[i] : members[j];
                const b = leg === 1 ? members[j] : members[i];
                tour.matches.push(
                  makeTourMatch({
                    id: `${tour.id}_G${g}_L${leg}_${seq++}`, tournamentType: type, phaseKey: 'GROUPS', roundKey: `GROUP_${g}`,
                    roundName: `${g}组小组赛（第${leg}轮）`, eventName: name, dateStr: `${year}-10-${String(Math.min(16, 4 + leg * 4)).padStart(2, '0')}`,
                    region: 'INTL', bo: 'BO1', blueTag: a.tag, redTag: b.tag,
                    userClubTag, isUserEmployed: employed, groupName: g,
                  })
                );
              }
            }
          }
        }
      }
    } else {
      // 紧凑 8 强抽签淘汰赛 BO5
      const seeds = pickInternationalSeeds(world, 8);
      tour.participants = seeds;
      tour.phase = 'KNOCKOUT';
      tour.subFormatLabel = '紧凑高燃赛制 · 全球8强抽签淘汰赛（全 BO5）';
      tour.matches.push(...buildKnockoutQuarterfinals(world, tour, seeds.map((s) => s.tag)));
    }
  } else if (type === 'DEMACIA_CUP') {
    const ranked = getSortedRegionClubs(world, userRegion);
    const pool = ranked.map((x) => x.tag);
    const four = [];
    if (userClubTag && world.clubs?.[userClubTag]) four.push(userClubTag);
    for (const t of pool) {
      if (four.length >= 4) break;
      if (!four.includes(t)) four.push(t);
    }
    tour.phase = 'KNOCKOUT';
    tour.subFormatLabel = '冬季新阵热身 · 4强 BO5 表演淘汰赛（不记正式积分）';
    tour.participants = four.map((t, i) => ({ tag: t, region: userRegion, seed: i + 1 }));
    tour.matches.push(...buildKnockoutSemis(world, tour, four, { month: '12', startDay: 20, region: userRegion, prefix: '德杯' }));
  }

  tour.userQualified = Boolean(employed && userClubTag && tour.participants.some((p) => p.tag === userClubTag));
  tour.drawLines = buildDrawSummaryLines(tour);
  world.tournament = tour;
  world.meta.splitName = `${tour.name}（${tour.userQualified ? '征战中' : '赛外观战'}）`;
  return { ok: true, tournament: tour };
}

function resolveBestPlayerForClub(world, tag) {
  const c = world?.clubs?.[tag];
  if (!c) return `${tag} 核心`;
  const roster = ROLES.map((r) => world.players?.[c.roster?.[r]]).filter(Boolean);
  roster.sort((a, b) => (b.ovr || 75) - (a.ovr || 75));
  return roster[0]?.id || `${tag} 核心`;
}

function computeSeriesResultQuick(world, m, rng) {
  const bOvr = getClubOvrLocal(world, m.blueTag);
  const rOvr = getClubOvrLocal(world, m.redTag);
  const needWins = m.bo === 'BO5' ? 3 : m.bo === 'BO3' ? 2 : 1;
  let bw = 0;
  let rw = 0;
  while (bw < needWins && rw < needWins) {
    const pBlue = 1 / (1 + Math.exp(-(bOvr - rOvr) / 4.2));
    if (rng() < pBlue) bw += 1;
    else rw += 1;
  }
  const winnerTag = bw > rw ? m.blueTag : m.redTag;
  const loserTag = bw > rw ? m.redTag : m.blueTag;
  const mvpIgn = resolveBestPlayerForClub(world, winnerTag);
  return { winnerTag, loserTag, scoreText: `${bw}:${rw}`, mvpIgn };
}

function buildQuickSimRosterForTag(world, tag, db = null) {
  const club = world?.clubs?.[tag];
  const fallbackChamps = { TOP: 'Gnar', JUG: 'Vi', MID: 'Orianna', ADC: 'Varus', SUP: 'Rell' };
  const fallbackNames = { TOP: '纳尔', JUG: '蔚', MID: '发条魔灵', ADC: '韦鲁斯', SUP: '芮尔' };
  return ROLES.map((role) => {
    const pk = club?.roster?.[role];
    const wp = world?.players?.[pk];
    const dbP = db?.people?.[pk];
    const ovr = wp?.ovr || 80;
    const ign = wp?.id || `${tag}_${role}`;
    const ability = Object.fromEntries(ABILITY_DIMS.map((d) => [d, ovr]));
    return {
      role,
      ign,
      fullName: `${tag} ${ign}`,
      champId: fallbackChamps[role],
      champName: fallbackNames[role],
      champArchetype: role === 'SUP' || role === 'TOP' ? 'engage' : role === 'ADC' ? 'scaling' : 'balanced',
      age: wp?.age || 21,
      trait: dbP?.trait || '',
      signatures: wp?.signatures || dbP?.signatures || [],
      ovr,
      condition: wp?.condition || 94,
      morale: Math.max(-2, Math.min(2, Number(wp?.morale) || 0)),
      proficiency: Math.min(96, 84 + (ovr >= 90 ? 6 : 0)),
      isProtagonist: false,
      ability,
    };
  });
}

/**
 * 赛外观战 / 直播二路解说专用：真实逐局推演任意一场 AI BO1/BO3/BO5，产出每局比分、关键转折、10人 KDA 与 MVP/SVP！
 */
export function simulateTournamentMatchDetailed(world, matchId, { db = null } = {}) {
  const tour = world?.tournament;
  if (!tour) return { ok: false, reason: 'NO_TOURNAMENT' };
  const m = (tour.matches || []).find((x) => x.id === matchId);
  if (!m) return { ok: false, reason: 'MATCH_NOT_FOUND' };
  if (m.played && m.spectatorReport) {
    return { ok: true, match: m, report: m.spectatorReport, alreadySimulated: true };
  }

  const needWins = m.bo === 'BO5' ? 3 : m.bo === 'BO3' ? 2 : 1;
  const mech = resolveSeasonMechanics(tour.seasonId, m.dateStr || `${tour.year}-10-20`);
  const games = [];
  let bw = 0;
  let rw = 0;
  let gIdx = 1;
  const mvpScoreByIgn = {};

  while (bw < needWins && rw < needWins && gIdx <= 5) {
    const bluePlayers = buildQuickSimRosterForTag(world, m.blueTag, db);
    const redPlayers = buildQuickSimRosterForTag(world, m.redTag, db);
    const seed = ((world.meta.rngState || 2026) + gIdx * 997 + m.id.length * 131) >>> 0;
    const sim = createSimState({
      matchMeta: {
        tournament: tour.name,
        round: `${m.roundName} 第 ${gIdx} 局`,
        bo: m.bo,
        blueTag: m.blueTag,
        redTag: m.redTag,
        seasonId: tour.seasonId,
        region: tour.region,
      },
      mechanics: mech,
      bluePlayers,
      redPlayers,
      userSide: 'BLUE',
      userRole: 'MID',
      realismMode: 'REALISTIC',
      seed,
    });
    sim.isCoachWatchMode = true;
    let guard = 0;
    while (!sim.finished && sim.nodeIndex < sim.nodes.length && guard < 24) {
      const node = sim.nodes[sim.nodeIndex];
      const cid = node?.choices?.[guard % (node.choices?.length || 1)]?.id || 'CONTEST_DRAGON';
      stepSimNode(sim, cid);
      guard += 1;
    }
    const gWinnerTag = sim.winner === 'BLUE' ? m.blueTag : m.redTag;
    if (sim.winner === 'BLUE') bw += 1;
    else rw += 1;

    const highlights = (sim.events || [])
      .filter((ev) => (ev.kills && ev.kills.length) || (ev.objectives && ev.objectives.length))
      .slice(-4)
      .map((ev) => `${ev.minute}m ${ev.title}：${(ev.kills?.[0] || ev.objectives?.[0] || ev.summary || '').slice(0, 80)}`);

    const bTeam = sim.teams.BLUE;
    const rTeam = sim.teams.RED;
    const fmtSide = (t) =>
      t.players.map((p) => `${p.roleCn} ${p.ign}(${p.k}/${p.d}/${p.a} · 伤${p.dmgShare ?? 0}%)`).join(' / ');

    if (sim.mvp?.ign) {
      mvpScoreByIgn[sim.mvp.ign] = (mvpScoreByIgn[sim.mvp.ign] || 0) + (Number(sim.mvp.rating) || 8.0);
    }

    games.push({
      gameNum: gIdx,
      winnerTag: gWinnerTag,
      minute: sim.minute || 32,
      blueKills: bTeam.kills,
      redKills: rTeam.kills,
      goldDiff: bTeam.gold - rTeam.gold,
      mvp: sim.mvp ? `${sim.mvp.ign}（${sim.mvp.kda} · ${sim.mvp.rating}分）` : '—',
      svp: sim.svp ? `${sim.svp.ign}（${sim.svp.kda} · ${sim.svp.rating}分）` : '—',
      blueLine: fmtSide(bTeam),
      redLine: fmtSide(rTeam),
      highlights,
    });
    gIdx += 1;
  }

  const winnerTag = bw > rw ? m.blueTag : m.redTag;
  const loserTag = bw > rw ? m.redTag : m.blueTag;
  const scoreText = `${bw}:${rw}`;
  const topMvpEntry = Object.entries(mvpScoreByIgn).sort((a, b) => b[1] - a[1])[0];
  const mvpIgn = topMvpEntry?.[0] || resolveBestPlayerForClub(world, winnerTag);

  const report = {
    matchId: m.id,
    tournamentName: tour.name,
    roundName: m.roundName,
    bo: m.bo,
    blueTag: m.blueTag,
    redTag: m.redTag,
    winnerTag,
    loserTag,
    scoreText,
    seriesMvp: mvpIgn,
    games,
  };
  m.spectatorReport = report;

  if (!m.played) {
    recordTournamentMatchResult(world, m.id, { winnerTag, scoreText, mvpIgn, spectatorReport: report });
  }
  return { ok: true, match: m, report };
}

function finalizeTournamentWinner(world, tour, championTag, runnerUpTag, fmvpIgn) {
  tour.finished = true;
  tour.championTag = championTag;
  tour.runnerUpTag = runnerUpTag;
  tour.fmvp = { ign: fmvpIgn || resolveBestPlayerForClub(world, championTag), clubTag: championTag };

  const hof = ensureTournamentAndHofState(world);
  const year = tour.year;
  if (!hof.currentYearWinners[year]) hof.currentYearWinners[year] = {};
  hof.currentYearWinners[year][tour.type] = {
    champion: championTag,
    runnerUp: runnerUpTag,
    fmvp: tour.fmvp.ign,
    formatMode: tour.formatMode,
  };

  if (tour.type !== 'DEMACIA_CUP') {
    const titleStr = `${year} ${tour.name}冠军`;
    if (world.clubs?.[championTag]) {
      world.clubs[championTag].titles = world.clubs[championTag].titles || [];
      if (!world.clubs[championTag].titles.includes(titleStr)) {
        world.clubs[championTag].titles.push(titleStr);
      }
      world.clubs[championTag].prestige = Math.min(99, (world.clubs[championTag].prestige || 75) + (tour.type === 'WORLDS' ? 8 : 4));
    }
    hof.champions.unshift({
      year,
      seasonId: tour.seasonId,
      type: tour.type,
      tournamentName: tour.name,
      championTag,
      runnerUpTag,
      fmvp: tour.fmvp.ign,
      isUserTeam: championTag === world.meta.userClubTag,
      formatMode: tour.formatMode,
    });
    // 检测全年大满贯（Golden Road：同一年包揽 春冠 + MSI + 夏冠 + 全球总决赛冠军！）
    const yw = hof.currentYearWinners[year];
    const hasSpring = yw.SPRING_PLAYOFFS?.champion === championTag;
    const hasMsi = tour.seasonNum < 5 ? true : yw.MSI?.champion === championTag;
    const hasSummer = yw.SUMMER_PLAYOFFS?.champion === championTag;
    const hasWorlds = yw.WORLDS?.champion === championTag;
    if (hasSpring && hasMsi && hasSummer && hasWorlds && !hof.goldenRoadCompleted.some((g) => g.year === year && g.clubTag === championTag)) {
      hof.goldenRoadCompleted.push({ year, seasonId: tour.seasonId, clubTag: championTag, fmvp: tour.fmvp.ign });
      world.chronicle.push({
        year,
        season: tour.seasonId,
        type: 'GOLDEN_ROAD',
        title: `👑 ${year} 史诗大满贯诞生！${championTag} 登顶全年全冠王（Golden Road）！`,
        detail: `${championTag} 在 ${year} 年包揽春冠、MSI、夏冠与全球总决赛冠军，缔造电竞史无前例的黄金之路！`,
      });
    }
  } else if (world.clubs?.[championTag]) {
    world.clubs[championTag].titles = world.clubs[championTag].titles || [];
    world.clubs[championTag].titles.push(`${year} 德玛西亚杯冠军`);
  }

  // 记录本年度世界赛各队成绩（供休赛期 AI 转会引擎触发真实连锁反应：夺冠保核涨价 vs 十六强重建！）
  if (tour.type === 'WORLDS') {
    const perf = {};
    for (const p of tour.participants || []) perf[p.tag] = 'GROUP_OUT';
    for (const m of tour.matches || []) {
      if (m.roundKey === 'QF') {
        if (m.loserTag) perf[m.loserTag] = 'QF_OUT';
        if (m.winnerTag) perf[m.winnerTag] = 'SF_OUT';
      } else if (m.roundKey === 'SF') {
        if (m.loserTag) perf[m.loserTag] = 'SF_OUT';
      }
    }
    if (runnerUpTag) perf[runnerUpTag] = 'RUNNER_UP';
    if (championTag) perf[championTag] = 'CHAMPION';
    world.lastWorldsPerformance = perf;
    if (championTag === world.meta.userClubTag) {
      tour.pendingChampionSkins = true;
    }
  }

  // 记录赛区季后赛种子（供 MSI / Worlds 自动抽取真实冠亚季殿！）
  if (tour.type === 'SPRING_PLAYOFFS' || tour.type === 'SUMMER_PLAYOFFS') {
    world.regionalSeeds = world.regionalSeeds || {};
    const ordered = [championTag, runnerUpTag];
    for (const p of tour.participants || []) {
      if (!ordered.includes(p.tag)) ordered.push(p.tag);
    }
    world.regionalSeeds[world.meta.userRegion || 'LPL'] = ordered.filter(Boolean);
    world.seasonPoints[championTag] = (world.seasonPoints[championTag] || 0) + (tour.type === 'SUMMER_PLAYOFFS' ? 120 : 90);
    if (runnerUpTag) world.seasonPoints[runnerUpTag] = (world.seasonPoints[runnerUpTag] || 0) + (tour.type === 'SUMMER_PLAYOFFS' ? 90 : 70);
  }

  world.chronicle.push({
    year,
    season: tour.seasonId,
    type: 'TOURNAMENT_CHAMPION',
    title: `🏆 ${tour.name}收官 · ${championTag} 捧杯（FMVP：${tour.fmvp.ign}）`,
    detail: `决赛 ${championTag} 击败 ${runnerUpTag} 夺得 ${tour.name} 冠军！总决赛 FMVP 授予 ${championTag} ${tour.fmvp.ign}。`,
  });
}

function advanceTournamentProgression(world, tour) {
  if (!tour || tour.finished) return;
  const userClubTag = world.meta.userClubTag;
  const employed = isUserActiveInClub(world);
  const allPlayed = (arr) => arr.length > 0 && arr.every((m) => m.played);

  // 1) GROUPS → 晋级淘汰赛
  if (tour.phase === 'GROUPS') {
    const groupMatches = tour.matches.filter((m) => m.phaseKey === 'GROUPS');
    if (!allPlayed(groupMatches)) return;
    if (tour.type === 'WORLDS') {
      const top8 = [];
      for (const g of ['A', 'B', 'C', 'D']) {
        const rows = Object.values(tour.groupStandings?.[g] || {})
          .sort((a, b) => b.wins - a.wins || getClubOvrLocal(world, b.tag) - getClubOvrLocal(world, a.tag));
        if (rows[0]) top8.push(rows[0].tag);
        if (rows[1]) top8.push(rows[1].tag);
      }
      // 前 4 放各组第一，后 4 放各组第二
      const firsts = [];
      const seconds = [];
      for (const g of ['A', 'B', 'C', 'D']) {
        const rows = Object.values(tour.groupStandings?.[g] || {})
          .sort((a, b) => b.wins - a.wins || getClubOvrLocal(world, b.tag) - getClubOvrLocal(world, a.tag));
        if (rows[0]) firsts.push(rows[0].tag);
        if (rows[1]) seconds.push(rows[1].tag);
      }
      tour.phase = 'KNOCKOUT';
      const qfs = buildKnockoutQuarterfinals(world, tour, [...firsts, ...seconds]);
      tour.matches.push(...qfs);
      tour.drawLines = qfs.map((m) => `${m.roundName}：${m.blueTag} vs ${m.redTag}（BO5）`);
      tour.drawBroadcasted = false;
      return;
    }
    // MSI / FIRST_STAND 小组前 4 进淘汰赛
    const gKey = Object.keys(tour.groupStandings || {})[0];
    const top4 = Object.values(tour.groupStandings?.[gKey] || {})
      .sort((a, b) => b.wins - a.wins || getClubOvrLocal(world, b.tag) - getClubOvrLocal(world, a.tag))
      .slice(0, 4)
      .map((x) => x.tag);
    tour.phase = 'KNOCKOUT';
    const semis = buildKnockoutSemis(world, tour, top4, {
      month: tour.type === 'FIRST_STAND' ? '03' : '05',
      startDay: 18,
      region: 'INTL',
      prefix: `${tour.shortLabel} `,
    });
    tour.matches.push(...semis);
    tour.drawLines = semis.map((m) => `${m.roundName}：${m.blueTag} vs ${m.redTag}（BO5）`);
    return;
  }

  // 2) SWISS（S13–S16 全球总决赛 16 队瑞士轮）→ 3 胜晋级 8 强抽签
  if (tour.phase === 'SWISS') {
    const curRoundMatches = tour.matches.filter((m) => m.roundKey === `SWISS_R${tour.swissRound}`);
    if (!allPlayed(curRoundMatches)) return;
    const recs = Object.values(tour.swissRecords || {});
    const qualified = recs.filter((r) => r.status === 'QUALIFIED');
    const active = recs.filter((r) => r.status === 'ACTIVE');
    if (qualified.length >= 8 || active.length < 2 || tour.swissRound >= 5) {
      const top8 = recs
        .sort((a, b) => b.wins - a.wins || a.losses - b.losses || getClubOvrLocal(world, b.tag) - getClubOvrLocal(world, a.tag))
        .slice(0, 8)
        .map((r) => r.tag);
      tour.phase = 'KNOCKOUT';
      const qfs = buildKnockoutQuarterfinals(world, tour, top8);
      tour.matches.push(...qfs);
      tour.drawLines = qfs.map((m) => `${m.roundName}：${m.blueTag} vs ${m.redTag}（BO5）`);
      tour.drawBroadcasted = false;
      return;
    }
    tour.swissRound += 1;
    const nextMatches = buildSwissRoundMatches(world, tour, tour.swissRound);
    tour.matches.push(...nextMatches);
    tour.drawLines = nextMatches.map((m) => `${m.roundName}：${m.blueTag} vs ${m.redTag}（${m.bo}）`);
    return;
  }

  // 3) DOUBLE_ELIM（6 队双败季后赛 或 8 队双败 MSI）
  if (tour.phase === 'DOUBLE_ELIM' && tour.doubleElimState) {
    const de = tour.doubleElimState;
    const month = tour.type === 'MSI' ? '05' : tour.type === 'SPRING_PLAYOFFS' ? '04' : '08';
    const reg = tour.region;

    if (de.mode === '6TEAM') {
      if (de.step === 'PLAYIN_R1') {
        const r1 = tour.matches.filter((m) => m.roundKey === 'DE_R1');
        if (!allPlayed(r1)) return;
        const wA = r1[0].winnerTag;
        const wB = r1[1].winnerTag;
        de.step = 'UB_SF';
        tour.matches.push(
          makeTourMatch({
            id: `${tour.id}_UBSF1`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'DE_UBSF',
            roundName: '胜者组半决赛 #1', eventName: tour.name, dateStr: `${tour.year}-${month}-12`,
            region: reg, bo: 'BO5', blueTag: de.seeds[0], redTag: wB, userClubTag, isUserEmployed: employed, bracketSlot: 'UBSF1',
          }),
          makeTourMatch({
            id: `${tour.id}_UBSF2`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'DE_UBSF',
            roundName: '胜者组半决赛 #2', eventName: tour.name, dateStr: `${tour.year}-${month}-13`,
            region: reg, bo: 'BO5', blueTag: de.seeds[1], redTag: wA, userClubTag, isUserEmployed: employed, bracketSlot: 'UBSF2',
          })
        );
        return;
      }
      if (de.step === 'UB_SF') {
        const ubsf = tour.matches.filter((m) => m.roundKey === 'DE_UBSF');
        if (!allPlayed(ubsf)) return;
        de.step = 'UBF_LBSF';
        tour.matches.push(
          makeTourMatch({
            id: `${tour.id}_UBF`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'DE_UBF',
            roundName: '胜者组决赛（胜者直通总决赛）', eventName: tour.name, dateStr: `${tour.year}-${month}-16`,
            region: reg, bo: 'BO5', blueTag: ubsf[0].winnerTag, redTag: ubsf[1].winnerTag, userClubTag, isUserEmployed: employed, bracketSlot: 'UBF',
          }),
          makeTourMatch({
            id: `${tour.id}_LBSF`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'DE_LBSF',
            roundName: '败者组半决赛（生死战）', eventName: tour.name, dateStr: `${tour.year}-${month}-17`,
            region: reg, bo: 'BO5', blueTag: ubsf[0].loserTag, redTag: ubsf[1].loserTag, userClubTag, isUserEmployed: employed, bracketSlot: 'LBSF',
          })
        );
        return;
      }
      if (de.step === 'UBF_LBSF') {
        const ubf = tour.matches.find((m) => m.roundKey === 'DE_UBF');
        const lbsf = tour.matches.find((m) => m.roundKey === 'DE_LBSF');
        if (!ubf?.played || !lbsf?.played) return;
        de.ubChampion = ubf.winnerTag;
        de.step = 'LBF';
        tour.matches.push(
          makeTourMatch({
            id: `${tour.id}_LBF`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'DE_LBF',
            roundName: '败者组决赛（争夺总决赛门票）', eventName: tour.name, dateStr: `${tour.year}-${month}-19`,
            region: reg, bo: 'BO5', blueTag: ubf.loserTag, redTag: lbsf.winnerTag, userClubTag, isUserEmployed: employed, bracketSlot: 'LBF',
          })
        );
        return;
      }
      if (de.step === 'LBF') {
        const lbf = tour.matches.find((m) => m.roundKey === 'DE_LBF');
        if (!lbf?.played) return;
        de.lbChampion = lbf.winnerTag;
        de.step = 'GRAND_FINAL';
        tour.matches.push(
          makeTourMatch({
            id: `${tour.id}_GF`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'GF',
            roundName: `${tour.shortLabel} 总决赛（银龙杯/冠军决战）`, eventName: tour.name, dateStr: `${tour.year}-${month}-22`,
            region: reg, bo: 'BO5', blueTag: de.ubChampion, redTag: de.lbChampion, userClubTag, isUserEmployed: employed, bracketSlot: 'GF',
          })
        );
        return;
      }
      if (de.step === 'GRAND_FINAL') {
        const gf = tour.matches.find((m) => m.roundKey === 'GF');
        if (!gf?.played) return;
        if (tour.type === 'SUMMER_PLAYOFFS') {
          // 完整夏季赛后接续「全球总决赛资格冒泡赛」（第 3–6 名抢夺 3、4 号种子）
          const remain = de.seeds.filter((t) => t !== gf.winnerTag && t !== gf.loserTag);
          if (remain.length >= 2) {
            tour.phase = 'GAUNTLET';
            tour.gauntletPool = { champ: gf.winnerTag, runnerUp: gf.loserTag, fmvpIgn: gf.mvpIgn, seeds: remain };
            tour.matches.push(
              makeTourMatch({
                id: `${tour.id}_GAUNT_1`, tournamentType: tour.type, phaseKey: 'GAUNTLET', roundKey: 'GAUNTLET_S3',
                roundName: '全球总决赛资格冒泡赛 · 三号种子战', eventName: `${tour.year} ${reg} 全球总决赛资格赛`,
                dateStr: `${tour.year}-09-02`, region: reg, bo: 'BO5', blueTag: remain[0], redTag: remain[1],
                userClubTag, isUserEmployed: employed, bracketSlot: 'GAUNTLET_S3',
              })
            );
            return;
          }
        }
        finalizeTournamentWinner(world, tour, gf.winnerTag, gf.loserTag, gf.mvpIgn);
        return;
      }
    }

    if (de.mode === '8TEAM') {
      if (de.step === 'UB_QF') {
        const qfs = tour.matches.filter((m) => m.roundKey === 'UB_QF');
        if (!allPlayed(qfs) || qfs.length < 4) return;
        de.step = 'UBSF_LBR1';
        tour.matches.push(
          makeTourMatch({
            id: `${tour.id}_UBSF1`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'UB_SF',
            roundName: 'MSI 胜者组半决赛 #1', eventName: tour.name, dateStr: `${tour.year}-05-12`,
            region: 'INTL', bo: 'BO5', blueTag: qfs[0].winnerTag, redTag: qfs[1].winnerTag, userClubTag, isUserEmployed: employed,
          }),
          makeTourMatch({
            id: `${tour.id}_UBSF2`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'UB_SF',
            roundName: 'MSI 胜者组半决赛 #2', eventName: tour.name, dateStr: `${tour.year}-05-13`,
            region: 'INTL', bo: 'BO5', blueTag: qfs[2].winnerTag, redTag: qfs[3].winnerTag, userClubTag, isUserEmployed: employed,
          }),
          makeTourMatch({
            id: `${tour.id}_LBR1_1`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'LB_R1',
            roundName: 'MSI 败者组首轮 #1', eventName: tour.name, dateStr: `${tour.year}-05-14`,
            region: 'INTL', bo: 'BO5', blueTag: qfs[0].loserTag, redTag: qfs[1].loserTag, userClubTag, isUserEmployed: employed,
          }),
          makeTourMatch({
            id: `${tour.id}_LBR1_2`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'LB_R1',
            roundName: 'MSI 败者组首轮 #2', eventName: tour.name, dateStr: `${tour.year}-05-15`,
            region: 'INTL', bo: 'BO5', blueTag: qfs[2].loserTag, redTag: qfs[3].loserTag, userClubTag, isUserEmployed: employed,
          })
        );
        return;
      }
      if (de.step === 'UBSF_LBR1') {
        const ubs = tour.matches.filter((m) => m.roundKey === 'UB_SF');
        const lbr1 = tour.matches.filter((m) => m.roundKey === 'LB_R1');
        if (!allPlayed(ubs) || !allPlayed(lbr1)) return;
        de.step = 'UBF_LBR2';
        tour.matches.push(
          makeTourMatch({
            id: `${tour.id}_UBF`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'UB_F',
            roundName: 'MSI 胜者组决赛', eventName: tour.name, dateStr: `${tour.year}-05-17`,
            region: 'INTL', bo: 'BO5', blueTag: ubs[0].winnerTag, redTag: ubs[1].winnerTag, userClubTag, isUserEmployed: employed,
          }),
          makeTourMatch({
            id: `${tour.id}_LBR2_1`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'LB_R2',
            roundName: 'MSI 败者组次轮 #1', eventName: tour.name, dateStr: `${tour.year}-05-18`,
            region: 'INTL', bo: 'BO5', blueTag: ubs[1].loserTag, redTag: lbr1[0].winnerTag, userClubTag, isUserEmployed: employed,
          }),
          makeTourMatch({
            id: `${tour.id}_LBR2_2`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'LB_R2',
            roundName: 'MSI 败者组次轮 #2', eventName: tour.name, dateStr: `${tour.year}-05-18`,
            region: 'INTL', bo: 'BO5', blueTag: ubs[0].loserTag, redTag: lbr1[1].winnerTag, userClubTag, isUserEmployed: employed,
          })
        );
        return;
      }
      if (de.step === 'UBF_LBR2') {
        const ubf = tour.matches.find((m) => m.roundKey === 'UB_F');
        const lbr2 = tour.matches.filter((m) => m.roundKey === 'LB_R2');
        if (!ubf?.played || !allPlayed(lbr2)) return;
        de.ubChamp = ubf.winnerTag;
        de.step = 'LB_SF';
        tour.matches.push(
          makeTourMatch({
            id: `${tour.id}_LBSF`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'LB_SF',
            roundName: 'MSI 败者组半决赛', eventName: tour.name, dateStr: `${tour.year}-05-19`,
            region: 'INTL', bo: 'BO5', blueTag: lbr2[0].winnerTag, redTag: lbr2[1].winnerTag, userClubTag, isUserEmployed: employed,
          })
        );
        return;
      }
      if (de.step === 'LB_SF') {
        const ubf = tour.matches.find((m) => m.roundKey === 'UB_F');
        const lbsf = tour.matches.find((m) => m.roundKey === 'LB_SF');
        if (!lbsf?.played) return;
        de.step = 'LB_F';
        tour.matches.push(
          makeTourMatch({
            id: `${tour.id}_LBF`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'LB_F',
            roundName: 'MSI 败者组决赛', eventName: tour.name, dateStr: `${tour.year}-05-20`,
            region: 'INTL', bo: 'BO5', blueTag: ubf.loserTag, redTag: lbsf.winnerTag, userClubTag, isUserEmployed: employed,
          })
        );
        return;
      }
      if (de.step === 'LB_F') {
        const lbf = tour.matches.find((m) => m.roundKey === 'LB_F');
        if (!lbf?.played) return;
        de.lbChamp = lbf.winnerTag;
        de.step = 'GF';
        tour.matches.push(
          makeTourMatch({
            id: `${tour.id}_GF`, tournamentType: tour.type, phaseKey: 'DOUBLE_ELIM', roundKey: 'GF',
            roundName: 'MSI 季中冠军赛总决赛', eventName: tour.name, dateStr: `${tour.year}-05-22`,
            region: 'INTL', bo: 'BO5', blueTag: de.ubChamp, redTag: de.lbChamp, userClubTag, isUserEmployed: employed,
          })
        );
        return;
      }
      if (de.step === 'GF') {
        const gf = tour.matches.find((m) => m.roundKey === 'GF');
        if (!gf?.played) return;
        finalizeTournamentWinner(world, tour, gf.winnerTag, gf.loserTag, gf.mvpIgn);
        return;
      }
    }
  }

  // 4) GAUNTLET（夏季全球总决赛资格冒泡赛）
  if (tour.phase === 'GAUNTLET' && tour.gauntletPool) {
    const g1 = tour.matches.find((m) => m.roundKey === 'GAUNTLET_S3');
    const g2 = tour.matches.find((m) => m.roundKey === 'GAUNTLET_S4');
    if (g1?.played && !g2 && tour.gauntletPool.seeds.length >= 3) {
      tour.matches.push(
        makeTourMatch({
          id: `${tour.id}_GAUNT_2`, tournamentType: tour.type, phaseKey: 'GAUNTLET', roundKey: 'GAUNTLET_S4',
          roundName: '全球总决赛资格冒泡赛 · 四号种子生死战', eventName: `${tour.year} ${tour.region} 全球总决赛资格赛`,
          dateStr: `${tour.year}-09-04`, region: tour.region, bo: 'BO5',
          blueTag: g1.loserTag, redTag: tour.gauntletPool.seeds[2],
          userClubTag, isUserEmployed: employed, bracketSlot: 'GAUNTLET_S4',
        })
      );
      return;
    }
    if (g1?.played && (!g2 || g2.played)) {
      const seed3 = g1.winnerTag;
      const seed4 = g2 ? g2.winnerTag : g1.loserTag;
      world.regionalSeeds = world.regionalSeeds || {};
      world.regionalSeeds[world.meta.userRegion || 'LPL'] = [tour.gauntletPool.champ, tour.gauntletPool.runnerUp, seed3, seed4].filter(Boolean);
      finalizeTournamentWinner(world, tour, tour.gauntletPool.champ, tour.gauntletPool.runnerUp, tour.gauntletPool.fmvpIgn);
      return;
    }
  }

  // 5) KNOCKOUT（单败 8 强 → 4 强 → 决赛）
  if (tour.phase === 'KNOCKOUT') {
    const qfs = tour.matches.filter((m) => m.roundKey === 'QF');
    const sfs = tour.matches.filter((m) => m.roundKey === 'SF');
    const fin = tour.matches.find((m) => m.roundKey === 'FINAL');
    if (qfs.length >= 4 && !sfs.length && allPlayed(qfs)) {
      const nextSemis = [
        makeTourMatch({
          id: `${tour.id}_SF1`, tournamentType: tour.type, phaseKey: 'KNOCKOUT', roundKey: 'SF',
          roundName: `${tour.shortLabel} 半决赛 #1`, eventName: tour.name, dateStr: `${tour.year}-10-26`,
          region: tour.region, bo: 'BO5', blueTag: qfs[0].winnerTag, redTag: qfs[1].winnerTag,
          userClubTag, isUserEmployed: employed, bracketSlot: 'SF1',
        }),
        makeTourMatch({
          id: `${tour.id}_SF2`, tournamentType: tour.type, phaseKey: 'KNOCKOUT', roundKey: 'SF',
          roundName: `${tour.shortLabel} 半决赛 #2`, eventName: tour.name, dateStr: `${tour.year}-10-27`,
          region: tour.region, bo: 'BO5', blueTag: qfs[2].winnerTag, redTag: qfs[3].winnerTag,
          userClubTag, isUserEmployed: employed, bracketSlot: 'SF2',
        }),
      ];
      tour.matches.push(...nextSemis);
      return;
    }
    if (sfs.length >= 2 && !fin && allPlayed(sfs)) {
      const month = tour.type === 'WORLDS' ? '11' : tour.type === 'MSI' ? '05' : tour.type === 'FIRST_STAND' ? '03' : tour.type === 'DEMACIA_CUP' ? '12' : tour.type === 'SPRING_PLAYOFFS' ? '04' : '08';
      const day = tour.type === 'WORLDS' ? '02' : '22';
      tour.matches.push(
        makeTourMatch({
          id: `${tour.id}_FINAL`, tournamentType: tour.type, phaseKey: 'KNOCKOUT', roundKey: 'FINAL',
          roundName: `${tour.shortLabel} 总决赛（巅峰 BO5）`, eventName: tour.name, dateStr: `${tour.year}-${month}-${day}`,
          region: tour.region, bo: 'BO5', blueTag: sfs[0].winnerTag, redTag: sfs[1].winnerTag,
          userClubTag, isUserEmployed: employed, bracketSlot: 'FINAL',
        })
      );
      return;
    }
    if (fin?.played) {
      finalizeTournamentWinner(world, tour, fin.winnerTag, fin.loserTag, fin.mvpIgn);
    }
  }
}

/**
 * 记录杯赛某一场比赛结果并自动推进签表（玩家手打/教练观战/老板模拟/AI快算全共用）
 */
export function recordTournamentMatchResult(world, matchId, { winnerTag, scoreText = '3:1', mvpIgn = '', spectatorReport = null } = {}) {
  const tour = world?.tournament;
  if (!tour) return { ok: false, reason: 'NO_TOURNAMENT' };
  const m = (tour.matches || []).find((x) => x.id === matchId);
  if (!m) return { ok: false, reason: 'MATCH_NOT_FOUND' };
  if (m.played) return { ok: false, reason: 'ALREADY_PLAYED' };

  const winUpper = String(winnerTag || '').toUpperCase();
  const winner = winUpper === m.redTag ? m.redTag : m.blueTag;
  const loser = winner === m.blueTag ? m.redTag : m.blueTag;
  m.played = true;
  m.winnerTag = winner;
  m.loserTag = loser;
  m.scoreText = scoreText;
  m.mvpIgn = mvpIgn || resolveBestPlayerForClub(world, winner);
  if (spectatorReport) m.spectatorReport = spectatorReport;

  // 更新小组赛积分
  if (m.phaseKey === 'GROUPS' && m.groupName && tour.groupStandings?.[m.groupName]) {
    const gs = tour.groupStandings[m.groupName];
    if (gs[winner]) gs[winner].wins += 1;
    if (gs[loser]) gs[loser].losses += 1;
  }
  // 更新瑞士轮战绩与 3 胜晋级 / 3 败淘汰判定
  if (m.phaseKey === 'SWISS' && tour.swissRecords) {
    const wr = tour.swissRecords[winner];
    const lr = tour.swissRecords[loser];
    if (wr) {
      wr.wins += 1;
      if (!wr.opponents.includes(loser)) wr.opponents.push(loser);
      if (wr.wins >= 3) wr.status = 'QUALIFIED';
    }
    if (lr) {
      lr.losses += 1;
      if (!lr.opponents.includes(winner)) lr.opponents.push(winner);
      if (lr.losses >= 3) lr.status = 'ELIMINATED';
    }
  }

  if (m.isUserMatch) {
    world.meta.pendingStorySync = true;
  }

  advanceTournamentProgression(world, tour);
  return { ok: true, match: m, tournament: tour, finished: Boolean(tour.finished) };
}

export function simulateTournamentMatchQuick(world, matchId) {
  const tour = world?.tournament;
  if (!tour) return { ok: false, reason: 'NO_TOURNAMENT' };
  const m = (tour.matches || []).find((x) => x.id === matchId);
  if (!m) return { ok: false, reason: 'MATCH_NOT_FOUND' };
  if (m.played) return { ok: true, match: m, alreadyPlayed: true };
  const rng = makeTourRng((world.meta.rngState || 2026) + m.id.length * 73 + (tour.matches.filter((x) => x.played).length + 1) * 199);
  world.meta.rngState = ((world.meta.rngState || 2026) + 3571) >>> 0;
  const r = computeSeriesResultQuick(world, m, rng);
  return recordTournamentMatchResult(world, m.id, r);
}

/**
 * 推进当前杯赛 1 轮 AI 比赛（适合赛外观战逐轮看，或一键跳过非我方场次直达我方关键战）
 */
export function advanceTournamentOneRound(world, { stopOnUserMatch = true } = {}) {
  const tour = world?.tournament;
  if (!tour) return { ok: false, reason: 'NO_TOURNAMENT' };
  if (tour.finished) return { ok: true, tournament: tour, finished: true, simulatedCount: 0, highlights: [] };

  const rng = makeTourRng((world.meta.rngState || 2026) + 4999);
  world.meta.rngState = ((world.meta.rngState || 2026) + 7919) >>> 0;
  let simulatedCount = 0;
  const highlights = [];
  const pendingBefore = tour.matches.filter((m) => !m.played);

  for (const m of pendingBefore) {
    if (m.played) continue;
    if (stopOnUserMatch && m.isUserMatch) {
      return { ok: true, nextMatch: m, simulatedCount, highlights, tournament: tour, finished: false };
    }
    const r = computeSeriesResultQuick(world, m, rng);
    recordTournamentMatchResult(world, m.id, r);
    simulatedCount += 1;
    highlights.push(`[${m.roundName}] ${m.blueTag} ${r.scoreText} ${m.redTag}（${r.winnerTag} 胜）`);
  }

  const nextUser = tour.matches.find((m) => !m.played && m.isUserMatch) || null;
  return { ok: true, nextMatch: nextUser, simulatedCount, highlights, tournament: tour, finished: Boolean(tour.finished) };
}

/**
 * 结束当前已打完的杯赛并流转到年度下一赛段（春决→先锋赛/MSI→夏赛→夏决→世界赛→休赛期）
 */
export function completeCurrentTournamentAndTransition(world, { buildScheduleFn = null } = {}) {
  const tour = world?.tournament;
  if (!tour) return { ok: false, reason: 'NO_TOURNAMENT' };
  if (!tour.finished) return { ok: false, reason: 'TOURNAMENT_NOT_FINISHED', message: '当前杯赛尚未决出最终冠军！' };

  const prevType = tour.type;
  const seasonNum = world.meta.currentSeasonNum || 15;
  world.tournament = null;

  if (prevType === 'SPRING_PLAYOFFS') {
    if (seasonNum >= 15) {
      const r = startTournament(world, 'FIRST_STAND');
      return { ok: true, nextStage: 'FIRST_STAND', tournament: r.tournament, message: `春季季后赛落幕！已开启 ${world.meta.currentYear} 全球先锋赛（First Stand）！` };
    }
    if (seasonNum >= 5) {
      const r = startTournament(world, 'MSI');
      return { ok: true, nextStage: 'MSI', tournament: r.tournament, message: `春季季后赛落幕！已开启 ${world.meta.currentYear} MSI 季中冠军赛！` };
    }
    // S1–S4 无 MSI，直接切夏季常规赛
  }

  if (prevType === 'FIRST_STAND') {
    const r = startTournament(world, 'MSI');
    return { ok: true, nextStage: 'MSI', tournament: r.tournament, message: `先锋赛收官！已开启 ${world.meta.currentYear} MSI 季中冠军赛！` };
  }

  if (prevType === 'SPRING_PLAYOFFS' || prevType === 'MSI') {
    world.meta.splitIndex = 1;
    world.meta.splitName = '夏季常规赛与全球赛冲刺';
    world.meta.week = 1;
    for (const c of Object.values(world.clubs || {})) {
      c.wins = 0;
      c.losses = 0;
      c.gameWins = 0;
      c.gameLosses = 0;
      c.streak = 0;
    }
    if (typeof buildScheduleFn === 'function') {
      world.schedule = buildScheduleFn(world);
    }
    world.currentMatchIndex = 0;
    return { ok: true, nextStage: 'SUMMER_REGULAR', message: `${world.meta.currentYear} 春季与季中大赛全部收官，正式步入夏季常规赛！` };
  }

  if (prevType === 'SUMMER_PLAYOFFS') {
    const r = startTournament(world, 'WORLDS');
    return { ok: true, nextStage: 'WORLDS', tournament: r.tournament, message: `夏季季后赛收官！万众瞩目的 ${world.meta.currentYear} 全球总决赛（Worlds）正式开幕！` };
  }

  if (prevType === 'WORLDS') {
    world.meta.splitIndex = 2;
    world.meta.splitName = '年度休赛期 · 冬季转会窗';
    return { ok: true, nextStage: 'OFFSEASON', enteredOffseason: true, message: `${world.meta.currentYear} 全球总决赛圆满落幕！已进入冬季转会休赛期（可选打德玛西亚杯或跨年演进）。` };
  }

  if (prevType === 'DEMACIA_CUP') {
    world.meta.splitIndex = 2;
    world.meta.splitName = '年度休赛期 · 冬季转会窗';
    return { ok: true, nextStage: 'OFFSEASON', enteredOffseason: true, message: `德玛西亚杯新阵首秀结束，已返回冬季转会休赛期！` };
  }

  return { ok: true, nextStage: 'UNKNOWN' };
}

/**
 * 夺得全球总决赛冠军后保存定制冠军皮肤至荣誉名人堂
 */
export function saveWorldsChampionSkins(world, skinPicks = []) {
  const hof = ensureTournamentAndHofState(world);
  if (!hof) return { ok: false, reason: 'NO_WORLD' };
  const year = world.meta.currentYear;
  const clubTag = world.meta.userClubTag;
  const entry = {
    year,
    seasonId: world.meta.currentSeason,
    clubTag,
    skins: (skinPicks || []).slice(0, 6).map((s) => ({
      role: s.role || 'MID',
      ign: String(s.ign || '主力'),
      champName: String(s.champName || '招牌英雄'),
      themeNote: String(s.themeNote || ''),
    })),
  };
  hof.championSkins = hof.championSkins.filter((x) => !(x.year === year && x.clubTag === clubTag));
  hof.championSkins.unshift(entry);
  if (world.tournament) world.tournament.pendingChampionSkins = false;
  return { ok: true, entry };
}

/**
 * 传奇选手退役时自动入驻荣誉名人堂
 */
export function inductRetiredLegendToHallOfFame(world, player, year) {
  const hof = ensureTournamentAndHofState(world);
  if (!hof || !player) return false;
  const peak = Number(player.potential) || Number(player.ovr) || 80;
  if (peak < 90) return false;
  if (hof.legends.some((l) => l.key === player.key)) return false;
  hof.legends.unshift({
    key: player.key,
    ign: player.id || player.ign || player.key,
    name: player.name || player.id,
    role: player.role || 'MID',
    roleCn: ROLE_CN[player.role] || player.role,
    peakOvr: peak,
    retiredYear: year || world.meta.currentYear,
    lastClub: player.clubTag || '自由身',
  });
  return true;
}

export function getNextTournamentUserMatch(world) {
  const tour = world?.tournament;
  if (!tour || tour.finished) return null;
  return (tour.matches || []).find((m) => !m.played && m.isUserMatch) || null;
}
