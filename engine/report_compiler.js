/**
 * 两段式导演战报编译器 V2.0
 * 第 1 轮：compileBpDirective  -> 输出 [前端 BP 战报 · 唯一事实源]，要求 AI 写完 BP 与教练握手后停笔
 * 第 2 轮：compileMatchDirective -> 输出 [前端比赛战报 · 唯一事实源]，要求 AI 承接 BP 写局内高光、虎扑评分与赛后剧情
 */

import { ROLE_CN } from './match_rules.js';
import { formatPlayerFullName } from './sim_engine.js';
import { SUMMONER_SPELLS, formatLoadoutSummary } from './loadout_data.js';
import { detectTeamCombos, evaluateDraftMatchupCounters } from './tactics_engine.js';
import { pickDailyBroadcastTeam } from './live_db.js';
import { resolveActiveClubCoach } from './coach_engine.js';

function resolveSpellName(id) {
  return SUMMONER_SPELLS.find((s) => s.id === id)?.name || id || '闪现';
}

/**
 * 第 1 轮：BP 与赛前符文整备导演指令（发给 AI 后必须停笔于进入召唤师峡谷前）
 */
export function compileBpDirective({
  bp,
  loadouts,
  matchMeta,
  mechanics,
  championsById,
  seasonInfo = null,
  coaches = null,
  extraNote = '',
  sideSelectionNote = '',
  subNote = '',
  isScrim = false,
  promptStyle = 'realistic',
}) {
  const isMemePrompt = promptStyle === 'meme';
  const champName = (id) => championsById?.[id]?.name || id || '未选';
  const fmtBans = (arr) => arr.filter(Boolean).map(champName).join('、') || '无';
  const blueTag = matchMeta.blueTag || 'BLUE';
  const redTag = matchMeta.redTag || 'RED';

  const fmtSideLineup = (side, tag) =>
    bp.picks[side]
      .map((s) => {
        const full = formatPlayerFullName(tag, s.player.ign);
        const lo = loadouts?.[side]?.[s.role];
        const loText = lo
          ? `｜${formatLoadoutSummary(lo, mechanics.seasonNum)}｜召唤师技能：${resolveSpellName(lo.spellD)}+${resolveSpellName(lo.spellF)}`
          : '';
        return `- ${ROLE_CN[s.role]} **${full}**${s.player.isProtagonist ? '【主角】' : ''}：${champName(s.champId)}${loText}`;
      })
      .join('\n');

  const dailyCast = pickDailyBroadcastTeam(seasonInfo, mechanics?.date || '');
  const castHint = dailyCast.casters.join('、') + (dailyCast.host ? ` ｜ 赛后采访主持：${dailyCast.host}` : '');

  // 自动提炼 BP 逐手博弈流程轴（一抢 / 针对禁选 / 摇摆落位，让玩家不用再手打一遍 BP 经过！）
  const buildDraftTimelineLines = () => {
    const hist = Array.isArray(bp?.history) ? bp.history : [];
    if (!hist.length) return [];
    const pickCounters = { BLUE: 0, RED: 0 };
    const phaseBuckets = [];
    const phaseMap = new Map();
    const findFinalRole = (side, cid) => (bp.picks?.[side] || []).find((s) => s.champId === cid)?.role || null;
    for (const h of hist) {
      const phase = h.phase || (h.type === 'BAN' ? '禁用阶段' : '选用阶段');
      if (!phaseMap.has(phase)) {
        const bucket = { phase, items: [] };
        phaseMap.set(phase, bucket);
        phaseBuckets.push(bucket);
      }
      const tag = h.side === 'BLUE' ? blueTag : redTag;
      const cObj = championsById?.[h.champId];
      const cname = cObj?.name || h.champId;
      if (h.type === 'BAN') {
        phaseMap.get(phase).items.push(`${tag} Ban ${cname}`);
      } else {
        pickCounters[h.side] = (pickCounters[h.side] || 0) + 1;
        const ord = `${h.side === 'BLUE' ? 'B' : 'R'}${pickCounters[h.side]}`;
        const finalRole = findFinalRole(h.side, h.champId);
        const primaryRole = Array.isArray(cObj?.roles) ? cObj.roles[0] : null;
        const isFlexSwing = Boolean(finalRole && primaryRole && finalRole !== primaryRole && (cObj?.roles?.length || 0) >= 2);
        const tagSuffix = ord === 'B1' ? '（蓝色方一抢）' : ord === 'R5' ? '（红方五楼康特位）' : '';
        const roleNote = finalRole ? (isFlexSwing ? `→摇摆落位${ROLE_CN[finalRole]}` : `(${ROLE_CN[finalRole]})`) : '';
        phaseMap.get(phase).items.push(`${ord} ${tag} 选 ${cname}${roleNote}${tagSuffix}`);
      }
    }
    return phaseBuckets.map((b) => `- **${b.phase}**：${b.items.join(' → ')}`);
  };

  // 自动提炼双方阵容羁绊 + 细粒度英雄对位克制看点（发条芮尔带球 / 双射手 / 塞拉斯偷大 / 蔚锁无位移等）
  const blueCombos = detectTeamCombos(bp.picks.BLUE || []);
  const redCombos = detectTeamCombos(bp.picks.RED || []);
  const blueCounters = evaluateDraftMatchupCounters(bp.picks.BLUE || [], bp.picks.RED || [], championsById).counters;
  const redCounters = evaluateDraftMatchupCounters(bp.picks.RED || [], bp.picks.BLUE || [], championsById).counters;
  const bpTacticalNotes = [
    blueCombos.length ? `- **蓝方 ${blueTag} 体系联动**：${blueCombos.map((c) => `${c.name}（${c.desc}）`).join('；')}` : '',
    redCombos.length ? `- **红方 ${redTag} 体系联动**：${redCombos.map((c) => `${c.name}（${c.desc}）`).join('；')}` : '',
    blueCounters.length ? `- **蓝方 ${blueTag} 对位克制点**：${blueCounters.map((c) => c.label).join('；')}` : '',
    redCounters.length ? `- **红方 ${redTag} 对位克制点**：${redCounters.map((c) => c.label).join('；')}` : '',
  ].filter(Boolean);
  const draftTimelineLines = buildDraftTimelineLines();

  const lines = [
    isScrim ? `[内部训练赛 BP 战报 · 严格保密 · 唯一事实源]` : `[前端 BP 战报 · 唯一事实源]`,
    isScrim
      ? `本局为【俱乐部内部训练赛（Scrims）】，BP 与符文整备已由独立赛场模拟器完成。无观众、无官方直播、无解说席！请严格以以下阵容为唯一事实源，描写训练室内教练组试阵思路、队内语音沟通与进入加载界面的氛围。`
      : `本局 BP 与赛前符文整备已由独立赛场模拟器完成。请严格以以下阵容为唯一事实源，描写本局 BP 博弈、队内语音、解说锐评、教练握手与进入加载界面的赛前氛围。`,
    ``,
    `### 一、赛事与版本红线`,
    `- **赛事**：${isScrim ? '内部训练赛（Scrims · 保密）' : (matchMeta.tournament || 'LPL 常规赛')}｜${matchMeta.round || '第 1 局'}（${matchMeta.bo || 'BO3'}）｜**蓝方 ${blueTag} vs 红方 ${redTag}**`,
    sideSelectionNote ? `- **选边换边说明**：${sideSelectionNote}（请在赛前休息室/BP 开场自然描写双方选边博弈）` : '',
    subNote ? `- **🔄 局间换人/替补轮换**：${subNote}（请务必在赛前休息室与解说登场介绍中重点渲染本次换人调整！）` : '',
    `- **赛季与规则**：${mechanics.seasonId}（${mechanics.date}）｜${mechanics.summaryTags.join(' / ')}${bp.fearless ? '（全局无畏征召已生效）' : ''}`,
    ``,
    `### 二、禁用与最终阵容（含基石符文与召唤师技能）`,
    coaches?.BLUE || coaches?.RED
      ? (isMemePrompt
          ? `- **双方主教练**：蓝方 ${coaches?.BLUE ? `${coaches.BLUE.name}（BP ${coaches.BLUE.coachStats?.draft ?? 82} / 运营 ${coaches.BLUE.coachStats?.macro ?? 82} · ${coaches.BLUE.coachStats?.style || '均衡'}）` : '待定'} ｜ 红方 ${coaches?.RED ? `${coaches.RED.name}（BP ${coaches.RED.coachStats?.draft ?? 82} / 运营 ${coaches.RED.coachStats?.macro ?? 82} · ${coaches.RED.coachStats?.style || '均衡'}）` : '待定'}`
          : `- **双方主教练**：蓝方 ${coaches?.BLUE ? `${coaches.BLUE.name}（执教风格：${coaches.BLUE.coachStats?.style || '均衡'}）` : '待定'} ｜ 红方 ${coaches?.RED ? `${coaches.RED.name}（执教风格：${coaches.RED.coachStats?.style || '均衡'}）` : '待定'}`)
      : '',
    `- **蓝方 ${blueTag} Ban**：${fmtBans(bp.bans.BLUE)}`,
    `- **红方 ${redTag} Ban**：${fmtBans(bp.bans.RED)}`,
    ``,
    `**蓝方 ${blueTag} 首发阵容**：`,
    fmtSideLineup('BLUE', blueTag),
    ``,
    `**红方 ${redTag} 首发阵容**：`,
    fmtSideLineup('RED', redTag),
    ...(draftTimelineLines.length ? [``, `### 二之补充、BP 逐手博弈流程（请据此还原一抢、针对 Ban 与摇摆换位博弈）`, ...draftTimelineLines] : []),
    ...(bpTacticalNotes.length ? [``, `### 二之补充、阵容联动与对位克制看点（供解说与教练分析）`, ...bpTacticalNotes] : []),
    ``,
    `### 三、正文描写与强制停笔要求（铁律）`,
    `- 正文叙事遵循角色卡原命名规则（直接写选手 ID 或对话中的真名/昵称，不必在正文里反复加战队前缀）。`,
    isScrim
      ? `- **【训练赛保密红线】** 本局无官方直播、无观众、无解说席，严禁出现官方解说、现场欢呼或直播弹幕！`
      : `- 解说席参考当季解说（${castHint}），无需输出 \`<live_panel>\`。`,
    `- **【强制停笔门禁】本轮回复必须在「${isScrim ? '双方确认阵容进入训练赛加载界面' : '教练握手下台 / 双方进入召唤师峡谷加载界面'}」处立即停笔！严禁提前编造一血、对线结果、团战过程或比赛胜负！** 停笔后提示玩家回到模拟器完成局内比赛。`,
  ];

  if (extraNote && extraNote.trim()) {
    lines.push(`- **玩家补充剧情要求**：${extraNote.trim()}`);
  }
  return lines.join('\n');
}

/**
 * 汇总整场 BO2 / BO3 / BO5 系列赛总数据（各局战果、全员累计 KDA / 总伤害 / 均分 / 使用英雄池 / 系列赛 FMVP）
 */
export function compileSeriesSummarySection({
  seriesHistory = [],
  boLabel = 'BO3',
  blueTag = '',
  redTag = '',
} = {}) {
  if (!Array.isArray(seriesHistory) || seriesHistory.length < 2) return '';
  const winByTag = {};
  for (const g of seriesHistory) {
    if (g.winnerTag) winByTag[g.winnerTag] = (winByTag[g.winnerTag] || 0) + 1;
  }
  const allTags = [...new Set([blueTag, redTag, ...Object.keys(winByTag)].filter(Boolean))];
  const tA = allTags[0] || blueTag || 'BLUE';
  const tB = allTags[1] || redTag || 'RED';
  const wA = winByTag[tA] || 0;
  const wB = winByTag[tB] || 0;
  const seriesWinnerTag = wA > wB ? tA : wB > wA ? tB : '';

  const perGameStr = seriesHistory
    .map((g) => `G${g.gameNum}：${g.winnerTag} 胜（${g.minute}m｜MVP: ${g.mvp?.ign || '—'}）`)
    .join(' ｜ ');

  const byPlayer = new Map();
  for (const g of seriesHistory) {
    const collect = (arr, tag) => {
      for (const p of arr || []) {
        const key = `${tag}::${p.ign}`;
        if (!byPlayer.has(key)) {
          byPlayer.set(key, {
            teamTag: tag,
            ign: p.ign,
            roleCn: p.roleCn || p.role,
            games: 0,
            k: 0,
            d: 0,
            a: 0,
            damage: 0,
            cs: 0,
            ratingSum: 0,
            mvpCount: 0,
            champs: [],
          });
        }
        const rec = byPlayer.get(key);
        rec.games += 1;
        rec.k += Number(p.k) || 0;
        rec.d += Number(p.d) || 0;
        rec.a += Number(p.a) || 0;
        rec.damage += Number(p.damage) || 0;
        rec.cs += Number(p.cs) || 0;
        rec.ratingSum += Number(p.rating) || 7.0;
        if (g.mvp?.ign === p.ign && g.winnerTag === tag) rec.mvpCount += 1;
        if (p.champName && !rec.champs.includes(p.champName)) rec.champs.push(p.champName);
      }
    };
    collect(g.bluePlayers, g.blueTag);
    collect(g.redPlayers, g.redTag);
  }

  const allStats = [...byPlayer.values()].map((r) => ({
    ...r,
    avgRating: Number((r.ratingSum / Math.max(1, r.games)).toFixed(1)),
    kdaRatio: Number(((r.k + r.a) / Math.max(1, r.d)).toFixed(1)),
  }));
  const fmvpCand = allStats
    .filter((r) => !seriesWinnerTag || r.teamTag === seriesWinnerTag)
    .sort((a, b) => (b.avgRating + b.mvpCount * 0.4) - (a.avgRating + a.mvpCount * 0.4) || b.kdaRatio - a.kdaRatio)[0];

  const fmtTeamBlock = (tag) => allStats
    .filter((r) => r.teamTag === tag)
    .map((r) => `  - [${r.roleCn}] **${r.ign}**（出战 ${r.games} 局｜英雄：${r.champs.join('/')}）：总 KDA **${r.k}/${r.d}/${r.a}**（${r.kdaRatio}）｜总伤 ${(r.damage / 1000).toFixed(1)}k｜均分 **${r.avgRating}**${r.mvpCount ? `｜MVP×${r.mvpCount}` : ''}`)
    .join('\n');

  const lines = [
    ``,
    `### 🏆 ${boLabel} 整场系列赛总数据汇总（收官决胜）`,
    `- **系列赛总比分**：**${tA} ${wA} : ${wB} ${tB}**${seriesWinnerTag ? `（**${seriesWinnerTag} 赢得整轮 ${boLabel} 胜利！**）` : '（BO2 战平）'}`,
    `- **逐局回顾**：${perGameStr}`,
    fmvpCand ? `- **🏅 系列赛 FMVP**：**${fmvpCand.teamTag} ${fmvpCand.ign}**（${fmvpCand.roleCn}｜总 KDA ${fmvpCand.k}/${fmvpCand.d}/${fmvpCand.a}｜场均评分 ${fmvpCand.avgRating}｜单局 MVP×${fmvpCand.mvpCount}）` : '',
    `- **${tA} 全员系列赛总数据**：\n${fmtTeamBlock(tA)}`,
    `- **${tB} 全员系列赛总数据**：\n${fmtTeamBlock(tB)}`,
    `- **叙事提示**：本局为整轮 ${boLabel} 收官战，请结合上方系列赛总比分、逐局走势与 FMVP 累计数据完整描写赛后握手、群访与总评！`,
  ];
  return lines.filter(Boolean).join('\n');
}

/**
 * 第 2 轮：比赛进程与赛后结算导演指令
 */
/**
 * 写实赛场风（默认）去游戏化转译辅助：
 * 前端模拟器和数值演算照常保留全部特性/英雄机制，但发给正文 AI 的战报默认剥离“摇到999”“如来神掌一拍三”“特性触发”“+3.5战力”等系统/梗词，
 * 避免正文与教练复盘出戏！若玩家在设置中手动切为 'meme'（高燃玩梗风），则原样保留趣味词条。
 */
function sanitizeCoachDuelForRealistic(text) {
  return String(text || '')
    .replace(/（[^）]*[+-]\d+(?:\.\d+)?[^）]*）/g, '')
    .replace(/\([^)]*[+-]\d+(?:\.\d+)?[^)]*\)/g, '')
    .replace(/特质触发[:：]?/g, '执教风格体现：')
    .replace(/优势特质|弱点词条/g, '执教特点')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function summarizePlayerTraitRealistic(pt) {
  const raw = `${pt?.badge || ''} ${pt?.callout || ''}`;
  const isNegative = /333|红温|上头|送|断电|崩|拉胯|失误|暴毙|下饭|犯罪|迷路|昏头|急眼|心态/i.test(raw);
  if (isNegative) {
    return `${pt.fullName} 本波站位与进场偏急躁、出现明显决策失误，给对手留下突破口`;
  }
  return `${pt.fullName} 本波临场操作与对线/团战手感极佳，关键节点压制力拉满`;
}

function summarizeChampMechRealistic(cm) {
  return `${cm.playerIgn}(${cm.champName}) 本波抓准技能衔接与地形时机打出关键团战发挥（请按真实职业比赛口吻自然描写具体操作，勿直套固定梗名）`;
}

export function compileMatchDirective({ sim, bp, championsById, seasonInfo = null, extraNote = '', genderBendMode = '关闭', defeatGbConfig = null, isScrim = false, seriesHistory = null, seriesOver = false, promptStyle = 'realistic' }) {
  const isMemePrompt = promptStyle === 'meme';
  const m = sim.matchMeta;
  const mech = sim.mechanics;
  const blue = sim.teams.BLUE;
  const red = sim.teams.RED;
  const winnerTag = sim.winner === 'BLUE' ? blue.tag : red.tag;
  const loserTag = sim.winner === 'BLUE' ? red.tag : blue.tag;
  const userWon = sim.winner === sim.userSide;

  const fmtStatsTable = (team) =>
    team.players
      .map((p) => {
        const itemText = (p.items || []).length ? `｜出装：${p.items.map((it) => it.name).join('+')}` : '';
        const traitTag = isMemePrompt && p.traitShortTag ? `｜特性:${p.traitShortTag}` : '';
        const moraleIcon = isMemePrompt
          ? ((p.morale || 0) >= 2 ? '🔥爆棚' : (p.morale || 0) === 1 ? '✨火热' : (p.morale || 0) <= -2 ? '💢红温' : (p.morale || 0) === -1 ? '🧊偏凉' : '')
          : ((p.morale || 0) >= 2 ? '状态极佳' : (p.morale || 0) === 1 ? '手感火热' : (p.morale || 0) <= -2 ? '心态波动' : (p.morale || 0) === -1 ? '略显紧绷' : '');
        const moraleText = moraleIcon ? `｜状态:${moraleIcon}` : '';
        return `- ${p.roleCn} **${p.fullName}**${p.isProtagonist ? '★' : ''}｜${p.champName}｜KDA ${p.k}/${p.d}/${p.a}｜参团 ${p.kp ?? 0}%｜伤害 ${p.damage}(${p.dmgShare ?? 0}%)｜视野 ${p.vision ?? 0}｜补刀 ${p.cs}｜经济 ${(p.gold / 1000).toFixed(1)}k｜官方分 ${p.lolRating ?? p.rating ?? '-'} / 社区基准 ${p.rating ?? '-'}${traitTag}${moraleText}${itemText}`;
      })
      .join('\n');

  const laneSummaryLine = sim.laneStates
    ? `- **五路对位经济与局势**：${Object.values(sim.laneStates)
        .map((ls) => {
          const g = Number(ls.goldGap) || 0;
          const leadStr = Math.abs(g) < 350 ? '均势' : `${g > 0 ? blue.tag : red.tag} +${(Math.abs(g) / 1000).toFixed(1)}k`;
          return `${ls.roleCn}(${leadStr})`;
        })
        .join(' ｜ ')}`
    : '';
  const seriesEffectLine = (sim.seriesEffects || []).length
    ? `- **BO 跨局状态延续**：${sim.seriesEffects.join('；')}`
    : '';
  const voiceFrictionList = (sim.voiceCallHistory || []).filter((v) => v.status === 'OVERRIDDEN').slice(-2);
  const voiceSummaryLine = voiceFrictionList.length
    ? `- **关键队内麦克风博弈**：${voiceFrictionList.map((v) => `${v.minute}m ${v.text}`).join('；')}`
    : '';

  const blueCombos = detectTeamCombos(blue.players).map((c) => c.name);
  const redCombos = detectTeamCombos(red.players).map((c) => c.name);
  const comboLine =
    blueCombos.length || redCombos.length
      ? `- **触发经典羁绊**：蓝方 ${blueCombos.join('、') || '无'} ｜ 红方 ${redCombos.join('、') || '无'}`
      : '';

  const timelineText = sim.events
    .map((ev, idx) => {
      const extraParts = [];
      if (ev.customWaveNote) {
        extraParts.push(`   · 【玩家本波自定义打法/细节（正文请重点演绎）】：${ev.customWaveNote}`);
      }
      if (ev.dualTrack?.text) extraParts.push(`   · 双轨结果：${ev.dualTrack.text}`);
      if (ev.playerTraits?.length) {
        extraParts.push(
          isMemePrompt
            ? `   · 选手特性触发：${ev.playerTraits.map((pt) => `${pt.fullName}【${pt.badge}】— ${pt.callout}`).join('；')}`
            : `   · 选手临场表现：${ev.playerTraits.map((pt) => summarizePlayerTraitRealistic(pt)).join('；')}`
        );
      }
      if (ev.championMechanics?.length) {
        extraParts.push(
          isMemePrompt
            ? `   · 英雄专属高光：${ev.championMechanics.map((cm) => `${cm.playerIgn}(${cm.champName})触发「${cm.title}」`).join('；')}`
            : `   · 关键英雄操作：${ev.championMechanics.map((cm) => summarizeChampMechRealistic(cm)).join('；')}`
        );
      }
      if (ev.voiceCallOutcome?.text) {
        const vcTxt = isMemePrompt ? ev.voiceCallOutcome.text : sanitizeCoachDuelForRealistic(ev.voiceCallOutcome.text);
        extraParts.push(`   · 队内语音指挥：${vcTxt}`);
      }
      if (ev.barrelDragNote) {
        extraParts.push(`   · 团队局势注记：${ev.barrelDragNote}`);
      }
      if (ev.itemEvents?.length) {
        const itemStr = isMemePrompt
          ? ev.itemEvents.join('；')
          : ev.itemEvents.map((s) => sanitizeCoachDuelForRealistic(s)).join('；');
        extraParts.push(`   · 装备/视野事件：${itemStr}`);
      }
      if (ev.kills?.length) extraParts.push(`   · 关键击杀：${ev.kills.slice(0, 3).join('；')}`);
      return `${idx + 1}. ${ev.summary}${extraParts.length ? '\n' + extraParts.join('\n') : ''}`;
    })
    .join('\n');

  const seasonNumVal = Number(mech?.seasonNum) || 15;
  const speedrunLabel = seasonNumVal >= 9
    ? '🔥 【名场面速通 · 1557 级极速平推】（约 16 分钟极速碾压终结，请渲染全场观众与解说震惊失声、对手心态受挫的压迫感！）'
    : '🔥 【极速碾压终局】（约 16 分钟平推对手基地，请重点渲染一边倒的速通压迫感与全场哗然！注意当前早于 2019 年，严禁提及“1557”等未来梗！）';
  const specialEndingMap = {
    SPEEDRUN_1557: speedrunLabel,
    BLADDER_50M: isMemePrompt
      ? '⏱️ 【50 分钟史诗大膀胱局】（全员六神装+合剂+65 秒复活时间，请重点渲染令人窒息的后期运营与屏息团战！）'
      : '⏱️ 【50 分钟超长拉锯焦灼局】（全员六神装+合剂+超长复活时间，请重点渲染令人窒息的后期运营与决胜团战！）',
    NEXUS_50HP: '💥 【基地 50 滴血史诗翻盘/绝命换家】（主水晶仅剩 50 滴血时的绝境瞬间，请拉满全场沸腾与解说破音的史诗张力！）',
    MID_STOMP: '⚡ 【中期大龙一波碾压终结】',
  };
  const specialEndingLine = sim.specialEnding && specialEndingMap[sim.specialEnding]
    ? `- **特殊终局标签**：${specialEndingMap[sim.specialEnding]}`
    : '';

  const dailyCast = pickDailyBroadcastTeam(seasonInfo, sim?.mechanics?.date || '');
  const castHint = dailyCast.casters.join('、') + (dailyCast.host ? ` ｜ 赛后采访主持：${dailyCast.host}` : '');

  const lines = [
    isScrim ? `[内部训练赛战报 · 严格保密 · 唯一事实源]` : `[前端比赛战报 · 唯一事实源]`,
    isScrim
      ? `本局为【俱乐部内部训练赛（Scrims）】，局内进程与数据已由模拟引擎结算。请承接上轮训练赛 BP，严格以下方时间线与 KDA 为唯一事实源续写局内操作与基地内部复盘，严禁篡改胜负与数据，并绝对禁止输出任何公开舆论/评分面板！`
      : `本局局内进程与赛后数据已由独立模拟引擎精确结算。请承接上轮 BP 画面，严格以下方时间线与 KDA/MVP 为唯一事实源续写本局赛场高光、解说反应、虎扑评分与赛后剧情，严禁篡改胜负与数据。`,
    ``,
    `### 一、赛事与终局概览`,
    `- **对阵与胜负**：${isScrim ? '内部训练赛（Scrims · 保密）' : (m.tournament || 'LPL 常规赛')}｜${m.round || '第 1 局'}（${m.bo || 'BO3'}）｜**${winnerTag} 击败 ${loserTag}**（时长 ${sim.minute} 分钟，主角方${userWon ? '获胜' : '落败'}）`,
    `- **版本红线**：${mech.seasonId}（${mech.date}）｜${mech.hasAtakhan ? '有厄塔汗' : '无厄塔汗'}｜${mech.hasGrubs ? '有巢虫' : '无巢虫'}｜${mech.hasDragonSoul ? '有龙魂' : '无龙魂'}`,
    specialEndingLine,
    `- **团队数据**：蓝方 ${blue.tag}（人头 ${blue.kills}｜推塔 ${blue.towers}｜小龙 ${blue.dragons}｜大龙 ${blue.barons}｜经济 ${(blue.gold / 1000).toFixed(1)}k） vs 红方 ${red.tag}（人头 ${red.kills}｜推塔 ${red.towers}｜小龙 ${red.dragons}｜大龙 ${red.barons}｜经济 ${(red.gold / 1000).toFixed(1)}k）`,
    laneSummaryLine,
    seriesEffectLine,
    voiceSummaryLine,
    comboLine,
    sim.mvp
      ? `- **本局 MVP**：**${sim.mvp.fullName}**（${sim.mvp.roleCn} · ${sim.mvp.champName}）｜KDA ${sim.mvp.kda}｜参团 ${sim.mvp.kp}%｜伤占 ${sim.mvp.dmgShare ?? 0}%｜视野 ${sim.mvp.vision ?? 0}｜官方评分 ${sim.mvp.rating}`
      : '',
    sim.svp
      ? `- **败方 SVP（尽力局院长）**：**${sim.svp.fullName}**（${sim.svp.roleCn} · ${sim.svp.champName}）｜KDA ${sim.svp.kda}｜参团 ${sim.svp.kp}%｜视野 ${sim.svp.vision ?? 0}｜官方评分 ${sim.svp.rating}`
      : '',
    ``,
    `### 二、关键比赛时间线`,
    timelineText,
    ``,
    `### 三、十人完整赛后数据`,
    `**蓝方 ${blue.tag}**：`,
    fmtStatsTable(blue),
    ``,
    `**红方 ${red.tag}**：`,
    fmtStatsTable(red),
    ``,
    `### 四、正文描写与输出要求`,
    `- 正文叙事遵循角色卡原命名规则（直接写选手 ID 或对话中的真名/昵称，不必在正文里反复加战队前缀）。`,
    `- 围绕关键转折团战与主角（${ROLE_CN[sim.userRole] || sim.userRole}）第一视角操作描写，不要流水账复读全部数字。`,
    !isMemePrompt
      ? `- **【写实赛场文风红线】** 请严格以真实职业电竞赛事解说与俱乐部日常口吻撰写赛场描写与更衣室复盘；**严禁在正文旁白、教练复盘或选手对话中直出“触发特性”“摇到999”“红温爆棚”“如来神掌一拍三”等游戏化词条或固定贴吧梗名**（网络热梗仅限赛后虎扑/贴吧网友评论区自然玩梗）。`
      : '',
    ...(isScrim
      ? [
          `- **【训练赛绝密红线（严禁越界）】** 本局为俱乐部内部训练赛，无观众、无官方直播！**严禁输出 \`<hupu_rating>\`、\`<tieba_rating>\`、官方解说反应、人气二路直播间与 B 站复盘切片！**`,
          `- 赛后请重点描写：基地训练室摘耳机后的真实氛围、教练拉进度条复盘失误与阵容得失、队友间坦诚沟通/甩锅/互相鼓励，以及与对面教练或熟人选手私聊约下一局。`,
        ]
      : [
          `- 解说席参考（${castHint}），正文无需再输出 \`<live_panel>\`、\`<bp_board>\`、\`<map_tracker>\`、\`<game_scoreboard>\`、\`<mvp_board>\`、\`<announcement>\`。`,
          `- 赛后请同时输出 \`<hupu_rating>\`（**虎扑老哥语料**：重操作/数据/金句玩梗/神评风格）和 \`<tieba_rating>\`（**抗压背锅吧老哥语料**：尖锐拷打/分锅/黑称/串子/逆天锐评风格），两者均须严格使用竖线方括号格式（\`[赛事|...]\`、\`[对阵|${sim.teams.BLUE.tag}|${sim.teams.RED.tag}]\`、\`[比分|${sim.winner === 'BLUE' ? '1|0' : '0|1'}]\`、\`[MVP|...]\` 及 \`[蓝上|ID|英雄|评分|短评|K/D/A|伤害|补刀|承伤|经济|参团率]\` 共10行，严禁自创 XML 子标签，严禁与上方 KDA/胜负矛盾）。`,
          `- **真实评分尺度红线**：胜方常规 7.5–9.9 分；**败方严禁端水打 5–6 分**——虎扑败方除 1 名真正“尽力局院长”可给 5.5–7.6 外，其余正常落败打 **2.2–3.6 分**，最大战犯直接打 **1.1–2.1 分**；贴吧抗压背锅吧更尖锐，败方战犯直接 **0.5–1.9 分** 并允许自然使用电竞圈常见黑称、分锅与冥场面玩梗清算！`,
          `- **赛后人气二路解说 & B站吹逼/清算切片（拒绝打完比赛直接跳日常）**：在两张评分之后，请用 1–2 段生动描写【人气二路直播间实时反应】（按 ${mech.seasonId} 时代自然选取当季活跃二路如姿态/水晶哥/严君泽/Doinb/Uzi/宁王/德云色等抱头惊呼、复盘狂吹或拷打战犯的台词）+【B站赛后爆款复盘/吹逼视频】（列出 2–3 条高播放量切片标题与高赞神评，如逐帧解析主角神级操作或全网清算败方战犯）。`,
        ]),
  ];

  const defeatGbEnabled = defeatGbConfig ? Boolean(defeatGbConfig.enabled) : String(genderBendMode || '').includes('战败');
  if (defeatGbEnabled) {
    const loserTeam = sim.winner === 'BLUE' ? red : blue;
    const defaultTarget = [...loserTeam.players].sort((a, b) => (b.ovr || 0) - (a.ovr || 0))[0];
    const targetIgn = defeatGbConfig?.targetIgn || defaultTarget?.ign || loserTag;
    const isPermanent = defeatGbConfig?.duration === 'permanent';
    const durText = isPermanent
      ? '【长期契约】持续保持性转状态（后续可在活资料库随时手动恢复），并在 世界.蝴蝶效应 或 关系 中留档'
      : '【限时惩罚契约】仅持续赛后 7 天或直至对方下次复仇获胜即自动解除（避免全联盟泛滥成全员性转）';
    lines.push(`- **⚡ 战败性转惩罚已触发（指定目标：${targetIgn}）**：本局 **${loserTag}** 落败（主角方${userWon ? '获胜' : '落败'}）！请按【战败性转惩罚】规则，仅针对 **${targetIgn}** 触发战败性转转化与赛后战败惩罚桥段（其余未点名选手保持原性别）；${durText}。`);
  }

  if (seriesOver && Array.isArray(seriesHistory) && seriesHistory.length >= 2) {
    const summaryBlock = compileSeriesSummarySection({
      seriesHistory,
      boLabel: m.bo || 'BO3',
      blueTag: blue.tag,
      redTag: red.tag,
    });
    if (summaryBlock) lines.push(summaryBlock);
  }

  if (extraNote && extraNote.trim()) {
    lines.push(`- **玩家补充剧情要求**：${extraNote.trim()}`);
  }

  return lines.filter((l) => l !== undefined && l !== '').join('\n');
}

/**
 * V2.4 新增：分阶段实时战报导演指令（支持单阶段 3 波完整决策，或将之前攒着的多个未发阶段一次性合并发送；不限制字数，严格在当前时间点停笔）
 */
export function compileStageDirective({
  sim,
  stageIndex = null,
  fromEventIndex = null,
  toEventIndex = null,
  seasonInfo = null,
  extraNote = '',
  isScrim = false,
  promptStyle = 'realistic',
}) {
  const isMemePrompt = promptStyle === 'meme';
  const totalEv = sim?.events?.length || 0;
  if (!totalEv) return '';

  let startIdx = 0;
  let endIdx = totalEv - 1;
  if (fromEventIndex !== null && fromEventIndex !== undefined) {
    startIdx = Math.max(0, Math.min(totalEv - 1, fromEventIndex));
    endIdx = toEventIndex !== null && toEventIndex !== undefined ? Math.max(startIdx, Math.min(totalEv - 1, toEventIndex)) : totalEv - 1;
  } else if (stageIndex !== null && stageIndex !== undefined) {
    startIdx = Math.max(0, Math.min(totalEv - 1, stageIndex));
    endIdx = startIdx;
  }

  const slice = sim.events.slice(startIdx, endIdx + 1);
  if (!slice.length) return '';
  const lastEv = slice[slice.length - 1];
  const firstEv = slice[0];

  const m = sim.matchMeta;
  const mech = sim.mechanics;
  const blue = sim.teams.BLUE;
  const red = sim.teams.RED;
  const protag = sim.teams[sim.userSide].players.find((p) => p.isProtagonist) || sim.teams[sim.userSide].players[0];
  const dailyCast = pickDailyBroadcastTeam(seasonInfo, mech?.date || '');
  const castHint = dailyCast.casters.join('、');

  const protagItemsText = (protag?.items || []).map((it) => it.name).join('、') || '暂无成装';
  const stageNumLabel = slice.length > 1 ? `第 ${Math.floor(startIdx / 3) + 1}–${Math.floor(endIdx / 3) + 1} 阶段（共 ${slice.length} 波交锋 · ${firstEv.minute}m→${lastEv.minute}m）` : `第 ${Math.floor(endIdx / 3) + 1} 阶段（${lastEv.minute}m）`;

  const beatsText = slice
    .map((ev, i) => {
      const sub = [
        `${i + 1}. **${ev.minute} 分钟 · ${ev.title}**`,
        `   · 双方决策对拼：我方「${ev.userChoice}」 vs 敌方「${ev.enemyChoice}」${ev.tacticDuel?.summary ? ` → ${ev.tacticDuel.summary}` : ''}`,
        ev.customWaveNote ? `   · 【玩家本波自定义打法/细节（正文请重点演绎）】：${ev.customWaveNote}` : '',
        ev.dualTrack?.text ? `   · 双轨结果：${ev.dualTrack.text}` : '',
        ev.playerTraits?.length
          ? (isMemePrompt
              ? `   · 选手特性触发：${ev.playerTraits.map((pt) => `${pt.fullName}【${pt.badge}】— ${pt.callout}`).join('；')}`
              : `   · 选手临场表现：${ev.playerTraits.map((pt) => summarizePlayerTraitRealistic(pt)).join('；')}`)
          : '',
        ev.voiceCallOutcome?.text
          ? `   · 队内语音指挥：${isMemePrompt ? ev.voiceCallOutcome.text : sanitizeCoachDuelForRealistic(ev.voiceCallOutcome.text)}`
          : '',
        ev.barrelDragNote ? `   · 团队局势注记：${ev.barrelDragNote}` : '',
        `   · 战况摘要：${ev.summary}`,
        ev.kills?.length ? `   · 关键击杀：${ev.kills.join('；')}` : '',
        ev.championMechanics?.length
          ? (isMemePrompt
              ? `   · 英雄专属高光：${ev.championMechanics.map((cm) => `${cm.playerIgn}(${cm.champName}) 触发【${cm.title}】— ${cm.desc}`).join('；')}`
              : `   · 关键英雄操作：${ev.championMechanics.map((cm) => summarizeChampMechRealistic(cm)).join('；')}`)
          : '',
        ev.itemEvents?.length
          ? `   · 装备与视野事件：${isMemePrompt ? ev.itemEvents.join('；') : ev.itemEvents.map((s) => sanitizeCoachDuelForRealistic(s)).join('；')}`
          : '',
      ].filter(Boolean);
      return sub.join('\n');
    })
    .join('\n\n');

  const lines = [
    isScrim
      ? `[内部训练赛分阶段战报 · ${stageNumLabel} · 严格保密 · 唯一事实源]`
      : `[前端分阶段战报 · ${stageNumLabel} · 唯一事实源]`,
    `本局正在按阶段实时推进。请承接上文，**完整描写以下 ${slice.length} 波关键交锋（截至比赛第 ${lastEv.minute} 分钟）的赛场操作、战术博弈、队内语音与${isScrim ? '教练组观察' : '解说反应'}**，严禁篡改下方事实！`,
    ``,
    `### 一、本阶段完整战况（截至 ${lastEv.minute} 分钟）`,
    `- **对阵**：${isScrim ? '内部训练赛（保密）' : (m.tournament || 'LPL 常规赛')}｜${m.round || '第 1 局'}｜蓝方 ${blue.tag} vs 红方 ${red.tag}（${mech.seasonId}）`,
    beatsText,
    ``,
    `### 二、当前实时比分与主角状态（截至 ${lastEv.minute} 分钟）`,
    `- **实时比分与资源**：${blue.tag} ${blue.kills}:${red.kills} ${red.tag}｜推塔 ${blue.towers}:${red.towers}｜小龙 ${blue.dragons}:${red.dragons}｜大龙 ${blue.barons}:${red.barons}｜当前经济差 ${lastEv.goldDiff >= 0 ? blue.tag : red.tag} 领先 ${(Math.abs(lastEv.goldDiff) / 1000).toFixed(1)}k`,
    sim.laneStates
      ? `- **当前五路对位**：${Object.values(sim.laneStates)
          .map((ls) => {
            const g = Number(ls.goldGap) || 0;
            const leadStr = Math.abs(g) < 350 ? '均势' : `${g > 0 ? blue.tag : red.tag} +${(Math.abs(g) / 1000).toFixed(1)}k`;
            return `${ls.roleCn}(${leadStr})`;
          })
          .join(' ｜ ')}`
      : '',
    protag ? `- **主角当前状态**：${protag.fullName}（${protag.champName}）｜KDA ${protag.k}/${protag.d}/${protag.a}｜补刀 ${protag.cs}｜当前装备：${protagItemsText}` : '',
    ``,
    `### 三、正文描写与【强制阶段停笔门禁】`,
    `- 篇幅与细节由当前预设自由发挥（绝不限制字数），请充分刻画主角（${ROLE_CN[sim.userRole] || sim.userRole}）第一视角微操、兵线/视野博弈与队内麦克风语音。`,
    !isMemePrompt
      ? `- **【写实赛场文风红线】** 请以真实职业比赛口吻自然描写操作与团战，严禁在正文和队内语音里直出“触发特性”“摇到999”“如来神掌一拍三”等游戏词条名。`
      : '',
    isScrim
      ? `- **【训练赛保密红线】** 无观众、无官方直播、无解说席，严禁出现公开弹幕与评分面板！`
      : `- 解说席参考当季解说（${castHint}），无需输出 \`<live_panel>\` / \`<map_tracker>\` / \`<game_scoreboard>\`。`,
    `- **【强制停笔门禁（铁律）】写完截至第 ${lastEv.minute} 分钟的战况后必须立即停笔！严禁提前编造后续阶段团战、严禁提前结束比赛、严禁在本阶段输出 \`<hupu_rating>\` 或 \`<tieba_rating>\`！** 停笔后提示玩家回到局内模拟器买装备并进入下一阶段。`,
  ];

  if (extraNote && extraNote.trim()) {
    lines.push(`- **玩家补充剧情要求**：${extraNote.trim()}`);
  }
  return lines.filter((l) => l !== undefined && l !== '').join('\n');
}

export function buildMvuSyncPatch(sim) {
  const userWon = sim.winner === sim.userSide;
  const userTeam = sim.teams[sim.userSide];
  const enemyTeam = sim.teams[sim.userSide === 'BLUE' ? 'RED' : 'BLUE'];
  const protagonist = userTeam.players.find((p) => p.isProtagonist) || userTeam.players[0];

  return {
    deltas: {
      体能: sim.minute >= 30 ? -12 : -8,
      心态: userWon ? 5 : -6,
      手感: protagonist && protagonist.rating >= 8.5 ? 5 : userWon ? 2 : -3,
    },
    matchSnapshot: {
      赛事: sim.matchMeta.tournament || 'LPL 常规赛',
      轮次: sim.matchMeta.round || '第 1 局',
      对手: enemyTeam.tag,
      结果: `${userWon ? '胜' : '负'}（${userTeam.tag} ${userTeam.kills}:${enemyTeam.kills} ${enemyTeam.tag}，${sim.minute}分钟）`,
      主角数据: protagonist
        ? `${protagonist.fullName}(${protagonist.champName}) ${protagonist.k}/${protagonist.d}/${protagonist.a}（评分 ${protagonist.rating}）`
        : '',
      MVP: sim.mvp ? `${sim.mvp.fullName}（${sim.mvp.champName}）` : '',
    },
  };
}

/**
 * V3.0 教练模式专属：赛后剧情强同步战报指令（让酒馆 AI 演绎更衣室复盘、BP 博弈、赛后群访与舆论风评）
 */
export function compileCoachMatchDirective({
  world,
  match,
  winnerTag,
  scoreText = '2:0',
  gameSummaries = [],
  lockerRoomLogs = [],
  coachDuelSummaries = [],
  tacticalNote = '',
  bpSummary = '',
  warningMsg = '',
  fired = false,
  extraNote = '',
  isScrim = false,
  promptStyle = 'realistic',
} = {}) {
  const isMemePrompt = promptStyle === 'meme';
  const cleanCoachDuels = isMemePrompt ? coachDuelSummaries : coachDuelSummaries.map(sanitizeCoachDuelForRealistic);
  const activeCoach = resolveActiveClubCoach(world);
  const isVipBox = activeCoach.isVipBox;
  const coachName = activeCoach.name || '主教练';
  const userName = world?.meta?.userName || '主角';
  const clubTag = world?.meta?.userClubTag || match?.blueTag || '主队';
  const userWon = String(winnerTag || '').toUpperCase() === String(clubTag || '').toUpperCase();
  const mgrName = world?.clubs?.[clubTag]?.manager?.name || '俱乐部经理';
  const os = world?.ownerState || {};
  const scrim = Boolean(isScrim || match?.isScrim);

  if (scrim) {
    const scrimLines = [
      isVipBox
        ? `[内部训练赛老板督战复盘战报 · 严格保密 · 唯一事实源]`
        : `[内部训练赛教练组复盘战报 · 严格保密 · 唯一事实源]`,
      isVipBox
        ? `本场为【俱乐部内部训练赛（Scrims · 保密）】！请以 **${clubTag} ${os.jobTitle || '俱乐部老板'}「${userName}」** 在基地训练室旁听督战的视角，描写在任主教练 **「${coachName}」** 带队试阵与赛后训练室内部复盘对话。`
        : `本场为【俱乐部内部训练赛（Scrims · 保密）】！请以 **${clubTag} ${world?.userCoach?.jobTitle || '主教练'}「${coachName}」** 视角，紧接描写训练室内试阵 BP、局间调教与赛后白板复盘，严禁篡改下方对局事实！`,
      ``,
      `### 一、训练赛硬性战果（不计入正式积分榜）`,
      `- **年代与性质**：${world?.meta?.currentYear || 2025}（${world?.meta?.currentSeason || 'S15'}）· 内部训练赛（Scrims · 严格保密 · ${match?.bo || 'BO3'}）`,
      `- **对阵与比分**：${match?.blueTag} ${scoreText} ${match?.redTag}（**${winnerTag} 胜出**，我方 ${clubTag} ${userWon ? '试阵奏效拿下胜利' : '暴露问题遗憾落败'}）`,
      bpSummary ? `- **试阵 BP 记录**：${bpSummary}` : '',
      tacticalNote ? `- **赛前战术演练**：${tacticalNote}` : '',
      cleanCoachDuels.length ? `- **双方教练组试阵博弈**：\n${cleanCoachDuels.map((d, i) => `  - 第 ${i + 1} 局：${d}`).join('\n')}` : '',
      gameSummaries.length ? `- **各小局复盘要点**：\n${gameSummaries.map((g, i) => `  - 第 ${i + 1} 局：${g}`).join('\n')}` : '',
      lockerRoomLogs.length ? `- **训练室局间调整**：\n${lockerRoomLogs.map((l, i) => `  - 局间 ${i + 1}：${l}`).join('\n')}` : '',
      ``,
      `### 二、训练赛绝密红线（严禁越界）`,
      `- 本场为基地内部保密训练赛，**无观众、无官方直播、无解说席**！`,
      `- **严禁输出 \`<hupu_rating>\`、\`<tieba_rating>\`、官方解说反应、粉丝舆论、赞助商风波、人气二路直播间与 B 站复盘切片！**`,
      `- 请聚焦于训练室内的战术复盘、队员沟通摩擦、新阵磨合与下一场正式赛的备战准备；演完即可停笔。`,
    ];
    if (extraNote && String(extraNote).trim()) {
      scrimLines.push(`- **玩家补充剧情要求**：${String(extraNote).trim()}`);
    }
    return scrimLines.filter((l) => l !== undefined && l !== '').join('\n');
  }

  const lines = isVipBox
    ? [
        `[前端老板 VIP 包厢观战赛后战报 · 唯一事实源 · 强制剧情同步]`,
        `请以 **${clubTag} ${os.jobTitle || '俱乐部老板'}「${userName}」** 在 **VIP 包厢督战** 的第一视角，承接本场已打完的完整比赛事实！本场由在任专职主教练 **「${coachName}」** 亲自登台执掌 BP 与临场指挥。请重点刻画：**老板在 VIP 包厢观赛的真实情绪与商业算盘、主教练「${coachName}」与敌方主帅的 BP 博弈表现、赛后老板视察更衣室与主教练/核心选手的复盘对话、以及粉丝舆论/赞助商反应**！`,
        ``,
        `### 一、本场硬性赛果（严禁篡改）`,
        `- **年代与赛事**：${world?.meta?.currentYear || 2025}（${world?.meta?.currentSeason || 'S15'}）· ${match?.eventName || '常规赛'} · ${match?.roundName || ''}（${match?.bo || 'BO3'}）`,
        `- **最终比分**：${match?.blueTag} ${scoreText} ${match?.redTag}（**${winnerTag} 获胜**，我方 ${clubTag} ${userWon ? '拿下胜利' : '遗憾落败'}）`,
        `- **在任执教主教练**：**${coachName}**（专职主帅，信任度 ${activeCoach.trust}/100；非主角本人上台 BP）`,
        bpSummary ? `- **BP 博弈记录**：${bpSummary}` : '',
        cleanCoachDuels.length ? `- **双帅博弈记录**：\n${cleanCoachDuels.map((d, i) => `  - 第 ${i + 1} 局：${d}`).join('\n')}` : '',
        gameSummaries.length ? `- **各小局战况要点**：\n${gameSummaries.map((g, i) => `  - 第 ${i + 1} 局：${g}`).join('\n')}` : '',
        lockerRoomLogs.length ? `- **BO 局间休息室动态**：\n${lockerRoomLogs.map((l, i) => `  - 局间 ${i + 1}：${l}`).join('\n')}` : '',
        ``,
        `### 二、俱乐部经营盘面`,
        `- **俱乐部状态**：公账余额 **${os.cash ?? 0} 万 RMB**｜粉丝舆情 **${os.fanApproval ?? 72}/100**｜主教练「${coachName}」信任度 **${activeCoach.trust}/100**`,
        ``,
        `### 三、叙事与输出要求`,
        `- 主角是**俱乐部老板/管理层（在 VIP 包厢观战）**，绝不能写成“主角自己上台做 BP”或“主角自己上场操作英雄”；BP 与局间战术安排归在任主教练「${coachName}」。`,
        `- 本轮剧情演完后即可停笔，玩家将回到扩展面板推进下一比赛日或进行俱乐部经营决策。`,
      ]
    : [
        `[前端教练模式赛后战报 · 唯一事实源 · 强制剧情同步]`,
        `请以 **${clubTag} ${world?.userCoach?.jobTitle || '主教练'}「${coachName}」** 的第一视角，承接本场已打完的完整比赛事实，重点刻画：**与对面主教练的 BP 与战术板隔空博弈、台下观战血压瞬间、局间休息室换人/喊话名场面、赛后更衣室复盘、赛后群访与虎扑/贴吧舆论风评（称赞 BP 鬼才或痛批战犯教练）**！`,
        ``,
        `### 一、本场硬性赛果（严禁篡改）`,
        `- **年代与赛事**：${world?.meta?.currentYear || 2025}（${world?.meta?.currentSeason || 'S15'}）· ${match?.eventName || '常规赛'} · ${match?.roundName || ''}（${match?.bo || 'BO3'}）`,
        `- **最终比分**：${match?.blueTag} ${scoreText} ${match?.redTag}（**${winnerTag} 获胜**，我方 ${clubTag} ${userWon ? '拿下胜利' : '遗憾落败'}）`,
        bpSummary ? `- **BP 博弈记录**：${bpSummary}` : '',
        tacticalNote ? `- **赛前战术板部署**：${tacticalNote}` : '',
        cleanCoachDuels.length ? `- **双帅博弈与执教临场**：\n${cleanCoachDuels.map((d, i) => `  - 第 ${i + 1} 局：${d}`).join('\n')}` : '',
        gameSummaries.length ? `- **各小局战况要点**：\n${gameSummaries.map((g, i) => `  - 第 ${i + 1} 局：${g}`).join('\n')}` : '',
        lockerRoomLogs.length ? `- **BO 局间休息室名场面**：\n${lockerRoomLogs.map((l, i) => `  - 局间 ${i + 1}：${l}`).join('\n')}` : '',
        ``,
        `### 二、俱乐部生态与教练处境`,
        `- **执教状态**：声望 ${world?.userCoach?.reputation ?? 72}｜管理层（${mgrName}）信任度 ${world?.userCoach?.boardTrust ?? 75}/100｜本季目标：${world?.userCoach?.seasonTarget || '冲击季后赛'}`,
        warningMsg ? `- **⚠️ 管理层动向**：${warningMsg}` : '',
        fired ? `- **🚨 突发下课事件**：${clubTag} 管理层已正式宣布解除 ${coachName} 主教练职务！请重点描写下课当晚的更衣室告别、舆论地震以及自由教练市场的新邀约！` : '',
        ``,
        `### 三、叙事与输出要求`,
        `- 主角是**主教练**而非场上选手，绝不能写成“主角自己上场操作英雄拿五杀”；请突出运筹帷幄、台下揪心观战与更衣室掌控力。`,
        `- 本轮剧情演完后即可停笔，玩家将回到扩展面板推进下一比赛日。`,
      ];
  if (extraNote && String(extraNote).trim()) {
    lines.push(`- **玩家补充剧情要求**：${String(extraNote).trim()}`);
  }
  return lines.filter((l) => l !== undefined && l !== '').join('\n');
}

/**
 * V3.0 教练模式专属：休赛期转会大新闻与经理谈判剧情指令
 */
function sanitizeFoldSafe(text) {
  return String(text || '').replace(/<\/?(?:details|summary|div|script|iframe|style)[^>]*>/gi, '');
}

export function compileCoachOffseasonDirective({ world, offseasonResult, extraNote = '' } = {}) {
  const coachName = world?.userCoach?.name || '主教练';
  const clubTag = world?.meta?.userClubTag || '主队';
  const mgrName = world?.clubs?.[clubTag]?.manager?.name || '俱乐部经理';
  const roster = world?.clubs?.[clubTag]?.roster || {};
  const rosterLine = Object.entries(roster)
    .map(([r, pk]) => `${r}:${world?.players?.[pk]?.id || '待定'}(OVR ${world?.players?.[pk]?.ovr || 78})`)
    .join(' / ');
  const fb = offseasonResult?.wishlistFeedback || [];
  const news = offseasonResult?.transferNews || [];
  const env = offseasonResult?.environmentEvents || [];

  const roleDesc = world?.ownerState
    ? `${clubTag} ${world.ownerState.jobTitle || '俱乐部老板'}「${world?.meta?.userName || coachName}」`
    : `${clubTag} ${world?.userCoach?.jobTitle || '主教练'}「${coachName}」`;
  const safeExtra = sanitizeFoldSafe(extraNote);
  const lines = [
    `[前端休赛期转会与新纪元战报 · 唯一事实源 · 强制剧情同步]`,
    `请承接冬季转会期谈判与跨年动态演变，以 **${roleDesc}** 视角描写：**与管理层/教练组敲定新赛季阵容的博弈、新援报到或老将告别的更衣室氛围，以及全联盟冬季转会地震引发的贴吧/NGA 热议**！`,
    ``,
    `### 一、跨入新纪元：${world?.meta?.currentYear}（${world?.meta?.currentSeason}）`,
    env.length ? `- **时代大环境变动**：${env.join('；')}` : '',
    `- **${clubTag} 新赛季最终首发名单**：${rosterLine}`,
    fb.length ? `- **你向 ${mgrName} 提交的引援/清洗心愿单结果**：\n${fb.map((x) => `  - ${x.accepted ? '✅' : '❌'} ${x.note}`).join('\n')}` : '',
    news.length ? `- **全球联盟重磅转会大新闻**：\n${news.slice(0, 8).map((n) => `  - ${n}`).join('\n')}` : '',
    safeExtra ? `- **玩家补充剧情要求**：${safeExtra}` : '',
  ];
  return lines.filter(Boolean).join('\n');
}

/**
 * V3.0 教练模式专属：BO3 / BO5 单局结束 + 局间休息室可选剧情战报（让想细写每局与局间喊话的玩家一键发送）
 */
export function compileCoachSingleGameDirective({
  world,
  match,
  gameNum = 1,
  scoreBlue = 0,
  scoreRed = 0,
  gameBrief = '',
  bpSummary = '',
  coachDuelSummary = '',
  lockerActionText = '',
  isScrim = false,
  promptStyle = 'realistic',
} = {}) {
  const isMemePrompt = promptStyle === 'meme';
  const cleanDuel = isMemePrompt ? coachDuelSummary : sanitizeCoachDuelForRealistic(coachDuelSummary);
  const activeCoach = resolveActiveClubCoach(world);
  const coachName = activeCoach.name || '主教练';
  const userName = world?.meta?.userName || '主角';
  const clubTag = world?.meta?.userClubTag || match?.blueTag || '主队';
  const scrim = Boolean(isScrim || match?.isScrim);
  if (scrim) {
    return [
      `[内部训练赛单局复盘战报 · 严格保密 · 唯一事实源]`,
      `本场为【俱乐部内部训练赛（Scrims · 保密）】！请以 **${clubTag} ${activeCoach.isVipBox ? `${world?.ownerState?.jobTitle || '俱乐部老板'}「${userName}」旁听督战` : `${world?.userCoach?.jobTitle || '主教练'}「${coachName}」`}** 的视角，紧接描写第 ${gameNum} 局训练赛打完后，队员在基地训练室内摘下耳机、白板复盘与下一局试阵调整！`,
      ``,
      `- **训练赛局分**：${world?.meta?.currentYear || 2025} 内部训练赛（保密 · ${match?.bo || 'BO3'}）· 第 ${gameNum} 局结束，当前比分 **${match?.blueTag} ${scoreBlue} : ${scoreRed} ${match?.redTag}**`,
      `- **本局赛果与 MVP**：${gameBrief}`,
      bpSummary ? `- **本局试阵 BP**：${bpSummary}` : '',
      cleanDuel ? `- **教练组试阵博弈**：${cleanDuel}` : '',
      lockerActionText ? `- **训练室局间布置**：${lockerActionText}` : '',
      `- **【训练赛保密红线】** 无观众、无官方直播、无解说席，严禁输出 \`<hupu_rating>\`、\`<tieba_rating>\` 或公开弹幕！写完训练室局间复盘即可停笔。`,
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (activeCoach.isVipBox) {
    return [
      `[前端老板 VIP 包厢单局与局间战报 · 唯一事实源]`,
      `请以 **${clubTag} ${world?.ownerState?.jobTitle || '俱乐部老板'}「${userName}」** 在 VIP 包厢观战与局间探班休息室的视角，紧接描写：**第 ${gameNum} 局的赛场胜负 + 在任主教练「${coachName}」带队回到休息室后的复盘调整 + 老板进休息室鼓劲/施压的真实互动**！`,
      ``,
      `- **赛事与局分**：${world?.meta?.currentYear || 2025} ${match?.eventName || '联赛'}（${match?.bo || 'BO3'}）· 第 ${gameNum} 局结束，当前大比分 **${match?.blueTag} ${scoreBlue} : ${scoreRed} ${match?.redTag}**`,
      `- **本局赛果与 MVP**：${gameBrief}`,
      `- **在任主帅**：**${coachName}**（由主帅全权执行 BP 与战术布置，老板不亲自上台 BP）`,
      bpSummary ? `- **本局 BP 对弈**：${bpSummary}` : '',
      cleanDuel ? `- **双帅博弈**：${cleanDuel}` : '',
      lockerActionText ? `- **局间休息室动态**：${lockerActionText}` : '',
      `- 本段局间剧情写完即可停笔，玩家将在扩展内继续观战下一局。`,
    ]
      .filter(Boolean)
      .join('\n');
  }
  return [
    `[前端教练模式单局与局间休息室战报 · 唯一事实源]`,
    `请以 **${clubTag} ${world?.userCoach?.jobTitle || '主教练'}「${coachName}」** 视角，紧接描写：**第 ${gameNum} 局的赛场胜负复盘 + 队员下台回到局间休息室后的真实情绪反应 + 主教练的局间喊话/换人/下一局 BP 调整名场面**！`,
    ``,
    `- **赛事与局分**：${world?.meta?.currentYear || 2025} ${match?.eventName || '联赛'}（${match?.bo || 'BO3'}）· 第 ${gameNum} 局结束，当前大比分 **${match?.blueTag} ${scoreBlue} : ${scoreRed} ${match?.redTag}**`,
    `- **本局赛果与 MVP**：${gameBrief}`,
    bpSummary ? `- **本局 BP 对弈**：${bpSummary}` : '',
    cleanDuel ? `- **双帅博弈与临场博弈**：${cleanDuel}` : '',
    lockerActionText ? `- **局间休息室布置**：${lockerActionText}` : '',
    `- 本段局间休息室剧情写完即可停笔，玩家将在扩展内继续下一局 BP 与观战（严禁越权替主角打下一局或操作英雄）。`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * V3.0 跨身份职业转型 / 代理主教练转正剧情同步指令
 */
export function compileCareerTransitionDirective({ world, transitionType = 'RETIRE_TO_COACH', detail = '' } = {}) {
  const m = world?.meta || {};
  const uc = world?.userCoach || {};
  const clubTag = m.userClubTag || '主队';
  const mgrName = world?.clubs?.[clubTag]?.manager?.name || '俱乐部经理';
  const isPromote = transitionType === 'INTERIM_PROMOTED';

  const lines = [
    `[前端职业转型与晋升战报 · 唯一事实源 · 强制剧情同步]`,
    isPromote
      ? `请描写 **${clubTag} 代理主教练「${m.userName}」正式转正为【正式主教练】** 的关键剧情节点：包括与经理「${mgrName}」正式签下长约、队员在训练室起哄祝贺，以及微博/贴吧官宣引发的舆论热议！`
      : `请描写 **「${m.userName}」正式退役并转型出任 ${clubTag}「${uc.jobTitle || '主教练'}」** 的人生转折名场面：脱下选手队服、接过战术板、在俱乐部与经理「${mgrName}」和老队友/新队员正式亮相，以及全网粉丝的震动与热议！`,
    ``,
    `- **时间与年代**：${m.currentYear || 2025}（${m.currentSeason || 'S15'}）`,
    `- **最新身份与职级**：${uc.jobTitle || '正式主教练'}（此后严格按教练视角演绎，不可再描写主角上场操作英雄）`,
    uc.attributes
      ? `- **教练六维属性**：BP博弈 ${uc.attributes.draft} / 战术运营 ${uc.attributes.macro} / 临场应变 ${uc.attributes.adapt} / 更衣室掌控 ${uc.attributes.morale} / 眼光识才 ${uc.attributes.scouting} / 公关抗压 ${uc.attributes.composure}`
      : '',
    detail ? `- **事件摘要**：${detail}` : '',
  ];
  return lines.filter(Boolean).join('\n');
}

/**
 * V3.0.4 退役名宿劝说复出 / 试训邀请剧情指令（发给正文 AI 演绎“三顾茅庐请老将出山”）
 */
export function compileLegendComebackDirective({ world, legend } = {}) {
  const m = world?.meta || {};
  const clubTag = m.userClubTag || '我方俱乐部';
  const os = world?.ownerState || null;
  const isBoss = m.mode === 'owner' || m.mode === 'gm' || Boolean(m.activeHats?.owner) || Boolean(m.activeHats?.gm);
  const roleLabel = isBoss
    ? `${clubTag} ${os?.jobTitle || (m.mode === 'gm' ? '俱乐部总经理' : '俱乐部老板')}「${m.userName || '老板'}」`
    : m.mode === 'coach'
      ? `${clubTag} ${world?.userCoach?.jobTitle || '主教练'}「${m.userName || '主教练'}」`
      : `${clubTag} 核心选手「${m.userName || '主角'}」`;
  const mgrName = world?.clubs?.[clubTag]?.manager?.name || `${clubTag} 管理层`;

  return [
    `[前端退役名宿复出邀请 · 唯一事实源]`,
    `请描写 **${roleLabel}** 主动联系退役名宿 **${legend?.id || '传奇老将'}（${legend?.name || ''}）**，诚意邀请其**复出试训、重返职业赛场**的沉浸剧情场景（含双方试探拉扯、体能与版本顾虑、以及若复出加盟 ${clubTag} 时与经理「${mgrName}」及全网热搜的震动反应）：`,
    `- **当前年代**：${m.currentYear || 2025}（${m.currentSeason || 'S15'}）｜邀请方：${roleLabel}`,
    `- **名宿档案**：${legend?.id}（${legend?.role || 'MID'}，现年 ${legend?.age || 26} 岁，自 ${legend?.retiredYear || ''} 年退役已离场 ${legend?.yearsOut ?? 2} 年）`,
    `- **能力与状态评估**：当年巅峰 OVR **${legend?.peakOvr || 88}** → 当前复出估算 OVR **${legend?.currentOvr || 78}**（定位：${legend?.tierTag || '老将救火'}；意愿：${legend?.willingness || '可尝试劝说复出'}）`,
    `- 请尊重现实规律：大局观、指挥经验与抗压仍在，但反应/操作/长时间高强度 Rank 体能有明显考验，不要写成一复出就秒杀现役世界第一。若剧情中对方答应复出，玩家将在扩展内点「🔄 确认复出进自由市场」同步落地。`,
  ].join('\n');
}

/**
 * V3.0.5 Story-First 冬季转会期开窗与竞价拉扯指令（严守主教练权限边界：教练提建队方案与游说选手，经理掌握预算与签字权！）
 */
export function compileOffseasonNegotiationDirective({ world, preview, signKeys = [], releaseKeys = [] } = {}) {
  const m = world?.meta || {};
  const uc = world?.userCoach || {};
  const clubTag = preview?.userTag || m.userClubTag || '主队';
  const mgr = preview?.manager || { name: `${clubTag} 经理`, role: '俱乐部经理', style: 'balanced' };
  const isInterim = Boolean(uc.isInterim);

  const warLines = (preview?.biddingWars || []).map((w) => {
    const rivalStr = w.rivals?.length
      ? `竞价对手：${w.rivals.map((r) => `${r.tag}（经理 ${r.manager} / 预算 ${r.budget}万）`).join('、')}`
      : '暂无强力同区截胡者';
    return `  · 目标 **${w.id}**（${w.role} / OVR ${w.ovr} / ${w.age}岁 / 现属：${w.fromClub} / 估价约 ${w.estCost}万）｜${rivalStr}｜自家经理态度：${w.mgrAttitude}`;
  });
  const expLines = (preview?.expiringOwn || []).map(
    (e) => `  · 到期主力 **${e.id}**（${e.role} / OVR ${e.ovr} / 年薪 ${e.salary}万）${e.poacherTag ? ` —— 外部警报：${e.poacherTag}（${e.poacherManager || '管理层'}）正试图高薪挖角！` : ''}`
  );
  const relLines = (preview?.releaseTargets || []).map((r) => `${r.id}(${r.role}/OVR ${r.ovr})`);
  const rookLines = (preview?.nextRookies || []).slice(0, 5).map((rk) => `${rk.id}(${rk.role}/潜力${rk.potential})`);

  return [
    `[前端冬季转会期开窗与竞价局势 · 唯一事实源 · 正文拉扯优先]`,
    `现在正式进入 **${m.currentYear || 2025} 年底长达一个月的冬季转会期（11月中旬～12月中旬 · 憋气大赛开打）**！请以 **${clubTag} ${uc.jobTitle || '主教练'}「${m.userName || '主教练'}」** 视角开启多回合转会谈判与博弈大戏：`,
    ``,
    `- **【严守主教练权限铁律】**：主角是**主教练**而非俱乐部老板或总经理！主角**无权直接拍板签字花钱**；一切转会费、买断金、年薪报价和合同年限都必须向当季在任经理 **「${mgr.name}」（${mgr.role || '经理'}，俱乐部预算约 ${preview?.budget || 1500}万）** 汇报拉扯、争取批预算。主角的真正筹码是：**向经理提交专业建队方案 + 亲自打电话/约饭游说选手、承诺战术核心地位与夺冠蓝图**！${isInterim ? '（注意：主角目前仍是代理主教练，在转会桌上话语权有限，更需要靠专业说服力赢得管理层认可。）' : ''}`,
    expLines.length ? `- **队内合同到期挽留警报**：\n${expLines.join('\n')}` : '',
    warLines.length ? `- **主教练递交的引援目标 & 竞价局势**：\n${warLines.join('\n')}` : `- **主教练暂未指定具体大牌目标**（可在会议室先听取 ${mgr.name} 汇报预算与市场流言）。`,
    relLines.length ? `- **建议挂牌/清洗名单**：${relLines.join('、')}` : '',
    rookLines.length ? `- **${preview?.nextYear || (m.currentYear + 1)} 届即将入池的高潜新秀风声**：${rookLines.join('、')}` : '',
    `- **剧情演绎建议**：不要一回合直接写完整个转会期！请先从「基地会议室与经理 ${mgr.name} 对账预算、聊建队思路」或「贴吧/微博转会瓜主发谜语 + 竞争对手抢人传闻」切入，给玩家留足讨价还价、约见选手画大饼、防截胡的拉扯空间；等玩家在正文里把去留谈定后，玩家会回到扩展勾选【正文已促成 / 正文未谈妥】一键落锤官宣！`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * V3.0 完全体 · Story-First 老板/经理经营与多帽兼任剧情指令编译器
 */
export function compileOwnerBusinessDirective({ world, actionType = 'OFFDAY_SOCIAL', payload = {} } = {}) {
  const m = world?.meta || {};
  const os = world?.ownerState || {};
  const clubTag = m.userClubTag || '我方俱乐部';
  const club = world?.clubs?.[clubTag] || {};
  const roleTitle = os.identityType === 'gm'
    ? (os.coachMode === 'concurrent' ? '总经理兼主教练' : '俱乐部总经理（GM）')
    : (os.coachMode === 'concurrent' ? '俱乐部老板兼主教练' : '俱乐部老板（Owner）');
  const who = `${clubTag} ${roleTitle}「${m.userName || '主角'}」`;
  const timeStr = `${m.currentYear || 2025}（${m.currentSeason || 'S15'} · ${m.splitName || ''} 第${m.week || 1}周）`;

  if (actionType === 'SPONSOR_NEGOTIATION') {
    const sp = payload.offer || {};
    const years = Math.max(1, Math.min(3, Number(payload.years) || 1));
    return [
      `[前端商业赞助酒桌谈判 · 唯一事实源 · 正文拉扯优先]`,
      `请描写 **${who}** 与知名品牌 **「${sp.brand || '商业赞助商'}」（${sp.tier ? `${sp.tier} 级品牌 · ` : ''}${sp.category || '品牌方'}）** 商务总监展开正式赞助谈判的精彩拉扯戏码（饭局/会议室博弈、拿战队流量与冲冠蓝图画大饼、谈长约年限与保底溢价）：`,
      `- **时间与背景**：${timeStr}｜俱乐部公账：${os.cash ?? 0} 万 RMB｜粉丝舆情：${os.fanApproval ?? 70}/100`,
      `- **意向合约方案**：意向签约 **${years} 年期合约**｜初始年保底报价 **${sp.baseFee || 300} 万/年**｜对赌条款：达成「${sp.targetDesc || '季后赛'}」每年追加 **+${sp.bonusFee || 100} 万**，未达成扣款 **-${sp.penaltyFee || 50} 万**`,
      `- **后续落锤**：请先给足对话与交锋空间，不要一笔带过直接签字；待玩家在正文里谈妥年限或溢价后，玩家将回到扩展一键落锤入账并登记合约！`,
    ].join('\n');
  }

  if (actionType === 'INFRA_UPGRADE') {
    const kindMap = { facility: '战队训练基地档次', academy: '青训与球探投入档次', arena: '独立主场场馆运营' };
    const kLabel = kindMap[payload.kind] || '俱乐部基建投资';
    const isUpgrade = (payload.upfrontCost || 0) > 0 || (payload.nextSeasonalUpkeep || 0) > (payload.prevSeasonalUpkeep || 0);
    return [
      `[前端俱乐部基建投资变动 · 唯一事实源 · 剧情同步]`,
      `请描写 **${who}** 拍板调整 **「${kLabel}」** 的俱乐部大事件：由 **「${payload.prevLabel || '原档次'}」** 正式切换为 **「${payload.nextLabel || '新档次'}」**！`,
      `- **时间与财务实账**：${timeStr}｜本次立即投入首付/改造费 **-${payload.upfrontCost || 0} 万 RMB**｜每季运维支出变为 **${payload.nextSeasonalUpkeep || 0} 万/季**（俱乐部公账余额 **${payload.cash ?? os.cash ?? 0} 万**）`,
      `- **档位效果**：${payload.desc || '已实时影响俱乐部状态恢复/青训质量/主场收入'}`,
      `- **剧情切入**：${isUpgrade ? '请写出全队搬迁新基地/升级球探部门/官宣城市主场的震撼与队员们的兴奋反应，以及微博/贴吧网友对俱乐部砸钱魄力的热议！' : '请写出俱乐部缩减开支/降级基建后，队员与管理层之间的微妙情绪与舆论猜测！'}`,
    ].join('\n');
  }

  if (actionType === 'IDENTITY_GROWTH') {
    const isOwnerT = payload.target === 'owner';
    const actor = isOwnerT ? who : `${clubTag} ${world?.userCoach?.jobTitle || '主教练'}「${m.userName || '主角'}」`;
    return [
      `[前端${isOwnerT ? '老板' : '教练'}瓶颈顿悟突破 · 唯一事实源 · 对齐选手突破法则]`,
      `经过连续 **8 周以上** 对「${payload.attrLabel || '核心能力'}」的高强度专注沉淀与瓶颈磨砺，**${actor}** 终于在一次关键复盘/实战博弈中迎来 **生涯第 ${payload.breakthroughsUsed || 1}/4 次瓶颈顿悟突破**！`,
      `- **时间与实账变动**：${timeStr}｜${payload.logText || '单项属性与上限获得突破'}`,
      `- **剧情演绎要点**：严格遵守现实积累逻辑，不要写成无缘无故的爽文爆种，重点写出这 8 周来屡屡卡在瓶颈里的焦灼与此刻醍醐灌顶的顿悟瞬间！`,
    ].join('\n');
  }

  if (actionType === 'POACH_PLAYER') {
    const p = payload.player || {};
    const fromClub = p.clubTag || '自由市场';
    return [
      `[前端重磅引援/跨队挖角谈判 · 唯一事实源 · 正文拉扯优先]`,
      `请描写 **${who}** 亲自出马运作重磅引援目标 **${p.id || p.ign || '目标选手'}（${p.role || 'MID'} · 战力 ${p.ovr || 85} · 现属：${fromClub}）** 的幕后谈判大戏（${p.clubTag ? `先与 ${fromClub} 管理层交锋压低买断违约金，再私下约见选手画冠军大饼` : '与自由人及经纪人面谈年薪、战术地位与夺冠蓝图'}）：`,
      `- **时间与资金**：${timeStr}｜我方可用资金：${os.cash ?? 0} 万 RMB`,
      `- **参考估价**：买断违约金约 **${payload.buyoutFee ?? 0} 万**｜预计年薪 **${payload.estSalary ?? 200} 万**`,
      `- **后续落锤**：请展现真实电竞圈转会拉扯与舆论暗流；谈成后玩家可按正文实际谈出的价格回扩展一键落锤签约！`,
    ].join('\n');
  }

  if (actionType === 'COACH_HIRE_FIRE') {
    const isFire = payload.subAction === 'fire';
    const coachName = payload.coachName || os.hiredCoach?.name || '主教练';
    return [
      `[前端主教练人事震动 · 唯一事实源 · 强制剧情同步]`,
      isFire
        ? `请描写 **${who}** 在基地办公室/更衣室宣布 **正式解雇主教练「${coachName}」** 的高张力名场面（交代战绩或理念冲突、支付违约补偿 ${payload.severance ?? 0} 万、更衣室选手的震动反应与微博/贴吧瞬间炸锅）！${payload.takeOverConcurrent ? `随后 ${m.userName} 宣布**亲自兼任主教练接管教鞭**，舆论直接沸腾！` : ''}`
        : `请描写 **${who}** 亲自约见并重金礼聘名帅 **「${coachName}」**（年薪约 ${payload.salary ?? 200} 万，BP/运营/更衣室综合评分 ${payload.avgRating ?? 82}）出任 ${clubTag} 新主教练的签约大戏（理念碰撞、引援承诺与官宣震动）！`,
      `- **时间与格局**：${timeStr}｜俱乐部当前战绩：${club.wins || 0}胜 ${club.losses || 0}负`,
    ].join('\n');
  }

  if (actionType === 'VIP_OVERRIDE') {
    return [
      `[前端老板越权钦点首发 · 唯一事实源 · 更衣室张力事件]`,
      `请描写赛前更衣室/战术室里，**${who}** 动用资方最高权限，**强行钦点替补「${payload.starterIgn || '新首发'}」（${payload.lane || ''}）顶替「${payload.benchedIgn || '原首发'}」出任本场首发** 的戏剧冲突！`,
      `- **在任主教练反应**：主教练 **${os.hiredCoach?.name || '教练'}** 对管理层插手赛训明显不满（信任度下降 ${payload.trustDrop ?? 6} 点，当前 ${payload.coachTrust ?? 70}/100），请写出双方围绕战绩、流量与话语权的尖锐拉扯，以及被按上替补席选手的微妙情绪！`,
    ].join('\n');
  }

  if (actionType === 'PR_CRISIS') {
    const cr = payload.crisis || {};
    return [
      `[前端突发公关危机 · 唯一事实源 · 正文化解优先]`,
      `请描写 **${clubTag}** 突发重大舆论公关危机：**「${cr.title || '粉丝冲官博/开卡车抗议'}」**！`,
      `- **危机详情**：${cr.desc || '愤怒粉丝与赞助商同时施压俱乐部管理层'}`,
      `- **当前局面**：时间 ${timeStr}｜粉丝满意度 ${os.fanApproval ?? 40}/100｜撤热搜公关费参考 ${cr.suppressCost ?? 50} 万`,
      `- **剧情演绎**：请描写基地门口的混乱、热搜词条与高管紧急公关会，看 **${who}** 是花钱撤热搜、发诚恳道歉信、还是亲自露面直播/发长文逆转风评！`,
    ].join('\n');
  }

  if (actionType === 'CUSTOM_CLUB_LAUNCH') {
    return [
      `[前端全新俱乐部创立官宣 · 唯一事实源]`,
      `请描写 **${who}** 正式创立全新战队 **「${club.name || clubTag}（${clubTag}）」**（主场：${club.city || '上海'}，赛区：${club.region || m.userRegion}）的盛大发布会与建队揭幕名场面！`,
      `- **入驻方式**：${club.entryMode === 'replace' && club.replacedTag ? `重金买断原 ${club.replacedTag} 联赛席位并更名重塑` : `获联盟特批扩军席位以全新豪门姿态空降 ${club.region || m.userRegion}`}`,
      `- **时代与资本**：${timeStr}｜启动可用现金：${os.cash ?? 0} 万 RMB｜全网热搜与业内大佬/老牌豪门经理的震动反应！`,
    ].join('\n');
  }

  if (actionType === 'CONCURRENT_HAT_EVENT') {
    const hatDesc = payload.hat === 'player'
      ? `**兼任注册职业选手**（ID：${payload.ign || m.userName}，分路 ${payload.role || 'MID'}，战力 ${payload.ovr || 82}）——${payload.isStarter ? '并且亲自把自己排进了本场首发五人名单，即将登台打比赛！' : '正式列入大名单随时准备临危救火上场！'}`
      : `**亲自兼任主教练**接管一队 BP、赛训与更衣室指挥大权！`;
    return [
      `[前端多身份兼任震动官宣 · 唯一事实源]`,
      `请描写 **${m.userName}（${clubTag}）** 做出轰动整个电竞圈的决定：宣布 ${hatDesc}`,
      `- **时间**：${timeStr}`,
      `- **演绎要点**：请重点写出队友的震惊与玩梗（如当年 xPeke / Reginald / 老板亲自打 AD / 主教练热身亲自上场救火的经典电竞名场面）、解说与贴吧虎扑的炸裂讨论，以及随之而来的舆论压力！`,
    ].join('\n');
  }

  // 默认：休赛日场外日常 / VIP 邀约 / 商务酒局（天然衔接私生活与性转剧情！）
  const sceneLabel = payload.sceneLabel || '休赛日商务酒局 / VIP 私人邀约 / 巡视基地';
  return [
    `[前端休赛日场外剧情钩子 · 故事优先]`,
    `今日暂无官方赛程，时间停留在 **${timeStr}**。请以 **${who}** 视角展开一段节奏舒缓、张力拉满的 **「${sceneLabel}」** 场外大戏！`,
    `- **俱乐部现状**：可用资金 ${os.cash ?? 0} 万｜当前战绩 ${club.wins || 0}-${club.losses || 0}｜粉丝舆情 ${os.fanApproval ?? 70}/100`,
    `- **人物与氛围**：可自然引入本队核心选手、在任主教练「${os.hiredCoach?.name || club.coachName || '主帅'}」、敌队管理层、赞助商高管，或当季活跃女主持/女主播/关联伴侣；若存档已开启私生活/NTL或性转模式，请充分释放场外独处、酒局微醺、基地探班或 VIP 包厢私聊的沉浸戏份！`,
  ].join('\n');
}

/**
 * V3.0 完全体 · 纯老板快进普通弱队场后的《阶段赛况与经营周报》
 */
export function compileOwnerWeeklyDigestDirective({ world, skipResult } = {}) {
  const m = world?.meta || {};
  const os = world?.ownerState || {};
  const clubTag = m.userClubTag || '主队';
  const club = world?.clubs?.[clubTag] || {};
  const matches = skipResult?.playedMatches || [];
  const matchLines = matches.map(
    (x) => `  · ${x.dateStr} ${x.roundName}：${clubTag} **${x.scoreText}** ${x.oppTag}（${x.won ? '✅ 胜' : '❌ 负'} · 执教主帅：${x.coachName || club.coachName}）`
  );
  const stopHint = skipResult?.stopReason === 'KEY_MATCH_AHEAD'
    ? '⚠️ **下一场即将迎来重磅关键战/强强对话！请做好大战前的舆论预热与更衣室动员铺垫。**'
    : skipResult?.stopReason === 'PR_CRISIS_TRIGGERED'
      ? '🚨 **因战绩波动已触发粉丝开卡车/冲官博突发公关危机！请重点展开公关善后与高层施压剧情！**'
      : '接下来是短暂休赛调整期，可展开经营决策或私生活场外日常。';

  return [
    `[前端老板模式 · 阶段赛况与经营周报 · 唯一事实源]`,
    `在主教练 **「${os.hiredCoach?.name || club.coachName || '主教练'}」** 的日常带队下，**${clubTag}** 刚刚走完近期的 ${matches.length} 场常规赛，请以 **${m.userName}（${os.jobTitle || '俱乐部老板'}）** 在 VIP 包厢/老板办公室听取汇报的视角，将这段赛程浓缩写成一段真实有沉浸感的阶段总结与场外波澜：`,
    matchLines.length ? matchLines.join('\n') : `  · 近期无普通场快进记录。`,
    `- **最新战绩与盘面**：${clubTag} 当前 **${club.wins || 0}胜 ${club.losses || 0}负**｜现金余额 **${os.cash ?? 0} 万**｜主教练信任度 **${os.hiredCoach?.trust ?? 78}/100**｜粉丝舆情 **${os.fanApproval ?? 70}/100**`,
    `- **下一步剧情切入**：${stopHint}`,
  ].join('\n');
}

/**
 * V3.0 全模式通用 · 模拟 1 场 / 一键模拟 X 场后的《阶段赛果、收支与成长战报》
 */
export function compileBatchSimDigestDirective({ world, batchResult } = {}) {
  const m = world?.meta || {};
  const os = world?.ownerState || null;
  const uc = world?.userCoach || null;
  const clubTag = batchResult?.clubTag || m.userClubTag || '主队';
  const matches = batchResult?.playedMatches || [];
  const st = batchResult?.settlement || {};
  const roleLabel = os
    ? `${clubTag} ${os.jobTitle || (os.identityType === 'gm' ? '俱乐部总经理' : '俱乐部老板')}「${sanitizeFoldSafe(m.userName || '主角')}」`
    : m.mode === 'coach'
      ? `${clubTag} ${uc?.jobTitle || '主教练'}「${sanitizeFoldSafe(m.userName || '主角')}」`
      : `${clubTag} 职业选手「${sanitizeFoldSafe(m.userName || '主角')}」`;

  const matchLines = matches.map(
    (x, i) => `  ${i + 1}. ${x.dateStr} ${x.roundName}：${clubTag} **${x.scoreText}** ${x.oppTag}（${x.won ? '✅ 胜' : '❌ 负'} · MVP：${x.mvpText}）`
  );

  const financeLine = st.isOwner
    ? `- **期间俱乐部财务结算**：门票/商业阶段收入 **+${st.periodIncome} 万**，薪资与运维摊销 **-${st.periodExpense} 万**，期间净现金流 **${st.netCashDelta >= 0 ? '+' : ''}${st.netCashDelta} 万**（当前可用现金 **${st.endingCash} 万 RMB**）`
    : `- **期间个人收入结算**：发薪与赢球奖金入账 **+${st.personalIncome} 万**（当前个人存款 **${st.personalWealth} 万 RMB**）`;

  const statusLine = st.isOwner
    ? `- **俱乐部口碑与管理层盘面**：最新战绩 **${batchResult.clubRecord}**（${m.userRegion || 'LPL'} 第 **${batchResult.rank}** 名）｜粉丝舆情 ${os?.fanApproval ?? 70}/100（${st.fanDelta >= 0 ? '+' : ''}${st.fanDelta}）｜在任主帅信任 ${os?.hiredCoach?.trust ?? 75}/100`
    : m.mode === 'coach'
      ? `- **教练声望与战绩**：最新战绩 **${batchResult.clubRecord}**（${m.userRegion || 'LPL'} 第 **${batchResult.rank}** 名）｜执教声望 ${uc?.reputation ?? 75}（${st.repDelta >= 0 ? '+' : ''}${st.repDelta}）｜管理层信任 ${uc?.boardTrust ?? 75}/100（${st.trustDelta >= 0 ? '+' : ''}${st.trustDelta}）`
      : `- **战队与积分榜**：最新战绩 **${batchResult.clubRecord}**（${m.userRegion || 'LPL'} 第 **${batchResult.rank}** 名）`;

  const growthSection = (st.growthLogs || []).length
    ? `- **期间成长与突破**：\n${st.growthLogs.map((g) => `  · ${g}`).join('\n')}`
    : `- **期间成长**：全队保持日常高强度训练与状态磨合。`;

  const eventSection = (st.events || []).length
    ? `- **期间触发重要节点**：\n${st.events.map((e) => `  · ${e}`).join('\n')}`
    : '';

  return [
    `[前端阶段快速模拟战报 · 唯一事实源 · 跳过普通场直达关键剧情]`,
    `时间快进走完了最近 **${matches.length} 场**常规赛（期间联盟其他战队同步完成了 ${batchResult?.backgroundAiSimulated || 0} 场赛程），请以 **${roleLabel}** 视角，用精炼且有画面感的笔触综述这段赛程的胜负走势、收支/成长变化与贴吧虎扑舆论，随后自然切入接下来的重磅关键战或休赛日场外生活！`,
    ``,
    `- **模拟赛果清单**：`,
    matchLines.join('\n'),
    financeLine,
    statusLine,
    growthSection,
    eventSection,
    `- **演绎要求**：严格忠实于上述每一场胜负、比分与 MVP，不要篡改赛果；总结完毕后自然停在“大战前夕/基地休赛日”，把主动权交回玩家！`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * V3.1 Wave 2 (BP-08) · 大赛抽签仪式 / 签表落位剧情指令（Story First）
 */
export function compileTournamentDrawDirective({ world, tournament } = {}) {
  const t = tournament || world?.tournament;
  if (!t) return '';
  const m = world?.meta || {};
  const userClub = m.userClubTag || '';
  const drawLines = (t.drawLines || []).length
    ? t.drawLines.map((l, i) => `  ${i + 1}. ${l}`).join('\n')
    : (t.matches || []).filter((x) => !x.played).slice(0, 8).map((x, i) => `  ${i + 1}. ${x.roundName}：${x.blueTag} vs ${x.redTag}（${x.bo}）`).join('\n');

  return [
    `[前端大赛抽签仪式 · 唯一事实源 · 故事优先]`,
    `**${t.name}**（${t.subFormatLabel || t.formatMode}）正式完成抽签落位！请严格按照下方客观签表，描写抽签现场氛围、媒体舆论、贴吧虎扑热议与宿敌对阵看点：`,
    `- **抽签对阵签表**：`,
    drawLines,
    `- **主角视角状态**：${t.userQualified ? `主角所在战队 **${userClub}** 已成功晋级本项大赛，请描写队内看到签表后的真实反应与备战讨论。` : `主角所在战队 **${userClub || '我方'}** 本次未获得参赛资格；请勿越权替主角定死情绪或行动，把主角是去现场观赛加油、开直播二路解说还是基地复盘的选择权完全留给玩家！`}`,
  ].join('\n');
}

/**
 * V3.1 Wave 2 (BP-08) · 赛外观战 / 直播二路解说专用：纯客观比赛进程与真实比分详报（绝不越权代写场外情绪！）
 */
export function compileSpectatorBroadcastDirective({ world, report } = {}) {
  if (!report) return '';
  const m = world?.meta || {};
  const gameBlocks = (report.games || []).map((g) => {
    const hl = (g.highlights || []).length ? `\n     · 关键转折：${g.highlights.join('；')}` : '';
    return [
      `  - **第 ${g.gameNum} 局**（${g.minute}分钟）：**${g.winnerTag} 胜**｜人头 ${report.blueTag} ${g.blueKills} : ${g.redKills} ${report.redTag}｜经济差 ${g.goldDiff >= 0 ? `${report.blueTag}+` : `${report.redTag}+`}${(Math.abs(g.goldDiff) / 1000).toFixed(1)}k｜MVP：${g.mvp}｜SVP：${g.svp}`,
      `     · ${report.blueTag}：${g.blueLine}`,
      `     · ${report.redTag}：${g.redLine}${hl}`,
    ].join('\n');
  });

  return [
    `[前端赛外观战 / 二路解说赛况实录 · 纯客观赛果唯一事实源]`,
    `以下为 **${report.tournamentName} · ${report.roundName}**（${report.bo}）的真实模拟比赛进程与最终比分，供正文 AI 在玩家「现场观赛」「直播间二路解说」「基地看录像复盘」等剧情中作为客观赛况依据：`,
    `- **对阵与最终大比分**：**${report.blueTag} ${report.scoreText} ${report.redTag}**（**${report.winnerTag}** 获胜晋级｜系列赛 MVP：**${report.seriesMvp}**）`,
    `- **逐局真实进程与十人数据**：`,
    gameBlocks.join('\n'),
    `- **【Story First 边界铁律】**：请严格忠实于上述每局胜负、比分、KDA 与名场面进行赛况转播与解说还原；**严禁强行替主角决定场外行为或心境**，主角此刻是在现场观赛加油、开直播二路锐评，还是在基地看录像，完全承接玩家正文决定！`,
  ].join('\n');
}

/**
 * V3.1 Wave 2 (BP-08) · 全球总决赛夺冠颁奖 + 冠军皮肤定制导演指令
 */
export function compileWorldsChampionSkinsDirective({ world, skinEntry, fmvpIgn = '' } = {}) {
  const m = world?.meta || {};
  const clubTag = skinEntry?.clubTag || m.userClubTag || '冠军队';
  const year = skinEntry?.year || m.currentYear || 2025;
  const seasonId = skinEntry?.seasonId || m.currentSeason || 'S15';
  const hof = world?.hallOfFame || {};
  const isGoldenRoad = (hof.goldenRoadCompleted || []).some((g) => g.year === year && g.clubTag === clubTag);
  const skinLines = (skinEntry?.skins || []).map(
    (s) => `  - ${ROLE_CN[s.role] || s.role} **${s.ign}**：选定 **${s.champName}**${s.themeNote ? `（设计灵感：${s.themeNote}）` : ''}`
  );

  return [
    `[前端全球总决赛夺冠盛典 & 冠军皮肤定制 · 唯一事实源]`,
    `**${year} ${seasonId} 英雄联盟全球总决赛** 尘埃落定！**${clubTag}** 捧起召唤师奖杯${isGoldenRoad ? '，并正式达成史诗级 **全年大满贯（Golden Road）**' : ''}！`,
    `- **总决赛 FMVP**：**${fmvpIgn || world?.tournament?.fmvp?.ign || m.userName}**`,
    `- **冠军首发专属皮肤方案（将永久镌刻进荣誉名人堂）**：`,
    skinLines.join('\n') || '  - 冠军首发五人商议各自本命招牌英雄冠军皮肤。',
    `- **演绎要求**：请围绕金色雨降落、捧杯瞬间、FMVP 颁奖、赛后群访聊冠军皮肤选择与全球社区沸腾展开盛大而细腻的夺冠之夜剧情！`,
  ].join('\n');
}
