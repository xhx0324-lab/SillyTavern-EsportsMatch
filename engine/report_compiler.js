/**
 * 两段式导演战报编译器 V2.0
 * 第 1 轮：compileBpDirective  -> 输出 [前端 BP 战报 · 唯一事实源]，要求 AI 写完 BP 与教练握手后停笔
 * 第 2 轮：compileMatchDirective -> 输出 [前端比赛战报 · 唯一事实源]，要求 AI 承接 BP 写局内高光、虎扑评分与赛后剧情
 */

import { ROLE_CN } from './match_rules.js';
import { formatPlayerFullName } from './sim_engine.js';
import { SUMMONER_SPELLS, formatLoadoutSummary } from './loadout_data.js';
import { detectTeamCombos } from './tactics_engine.js';
import { pickDailyBroadcastTeam } from './live_db.js';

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
  isScrim = false,
}) {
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

  const dailyCast = pickDailyBroadcastTeam(seasonInfo, (typeof mechanics !== 'undefined' ? mechanics : sim?.mechanics)?.date || '');
  const castHint = dailyCast.casters.join('、') + (dailyCast.host ? ` ｜ 赛后采访主持：${dailyCast.host}` : '');

  const lines = [
    isScrim ? `[内部训练赛 BP 战报 · 严格保密 · 唯一事实源]` : `[前端 BP 战报 · 唯一事实源]`,
    isScrim
      ? `本局为【俱乐部内部训练赛（Scrims）】，BP 与符文整备已由独立赛场模拟器完成。无观众、无官方直播、无解说席！请严格以以下阵容为唯一事实源，描写训练室内教练组试阵思路、队内语音沟通与进入加载界面的氛围。`
      : `本局 BP 与赛前符文整备已由独立赛场模拟器完成。请严格以以下阵容为唯一事实源，描写本局 BP 博弈、队内语音、解说锐评、教练握手与进入加载界面的赛前氛围。`,
    ``,
    `### 一、赛事与版本红线`,
    `- **赛事**：${isScrim ? '内部训练赛（Scrims · 保密）' : (matchMeta.tournament || 'LPL 常规赛')}｜${matchMeta.round || '第 1 局'}（${matchMeta.bo || 'BO3'}）｜**蓝方 ${blueTag} vs 红方 ${redTag}**`,
    sideSelectionNote ? `- **选边换边说明**：${sideSelectionNote}（请在赛前休息室/BP 开场自然描写双方选边博弈）` : '',
    `- **赛季与规则**：${mechanics.seasonId}（${mechanics.date}）｜${mechanics.summaryTags.join(' / ')}${bp.fearless ? '（全局无畏征召已生效）' : ''}`,
    ``,
    `### 二、禁用与最终阵容（含基石符文与召唤师技能）`,
    coaches?.BLUE || coaches?.RED
      ? `- **双方主教练**：蓝方 ${coaches?.BLUE ? `${coaches.BLUE.name}（BP ${coaches.BLUE.coachStats?.draft ?? 82} / 运营 ${coaches.BLUE.coachStats?.macro ?? 82} · ${coaches.BLUE.coachStats?.style || '均衡'}）` : '待定'} ｜ 红方 ${coaches?.RED ? `${coaches.RED.name}（BP ${coaches.RED.coachStats?.draft ?? 82} / 运营 ${coaches.RED.coachStats?.macro ?? 82} · ${coaches.RED.coachStats?.style || '均衡'}）` : '待定'}`
      : '',
    `- **蓝方 ${blueTag} Ban**：${fmtBans(bp.bans.BLUE)}`,
    `- **红方 ${redTag} Ban**：${fmtBans(bp.bans.RED)}`,
    ``,
    `**蓝方 ${blueTag} 首发阵容**：`,
    fmtSideLineup('BLUE', blueTag),
    ``,
    `**红方 ${redTag} 首发阵容**：`,
    fmtSideLineup('RED', redTag),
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
 * 第 2 轮：比赛进程与赛后结算导演指令
 */
export function compileMatchDirective({ sim, bp, championsById, seasonInfo = null, extraNote = '', genderBendMode = '关闭', defeatGbConfig = null, isScrim = false }) {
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
        const traitTag = p.traitShortTag ? `｜特性:${p.traitShortTag}` : '';
        const moraleIcon = (p.morale || 0) >= 2 ? '🔥爆棚' : (p.morale || 0) === 1 ? '✨火热' : (p.morale || 0) <= -2 ? '💢红温' : (p.morale || 0) === -1 ? '🧊偏凉' : '';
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
      if (ev.dualTrack?.text) extraParts.push(`   · 双轨结果：${ev.dualTrack.text}`);
      if (ev.playerTraits?.length) {
        extraParts.push(
          `   · 选手特性触发：${ev.playerTraits.map((pt) => `${pt.fullName}【${pt.badge}】— ${pt.callout}`).join('；')}`
        );
      }
      if (ev.championMechanics?.length) {
        extraParts.push(
          `   · 英雄专属高光：${ev.championMechanics.map((cm) => `${cm.playerIgn}(${cm.champName})触发「${cm.title}」`).join('；')}`
        );
      }
      if (ev.voiceCallOutcome?.text) {
        extraParts.push(`   · 队内语音指挥：${ev.voiceCallOutcome.text}`);
      }
      if (ev.barrelDragNote) {
        extraParts.push(`   · 团队局势注记：${ev.barrelDragNote}`);
      }
      if (ev.itemEvents?.length) {
        extraParts.push(`   · 装备/视野事件：${ev.itemEvents.join('；')}`);
      }
      if (ev.kills?.length) extraParts.push(`   · 关键击杀：${ev.kills.slice(0, 3).join('；')}`);
      return `${idx + 1}. ${ev.summary}${extraParts.length ? '\n' + extraParts.join('\n') : ''}`;
    })
    .join('\n');

  const specialEndingMap = {
    SPEEDRUN_1557: '🔥 【名场面速通 · 1557 级极速平推】（请重点渲染 16 分钟极速碾压、全场观众与解说震惊失声、对手心态崩盘！）',
    BLADDER_50M: '⏱️ 【50 分钟史诗大膀胱局】（全员六神装+合剂+65 秒复活时间，请重点渲染令人窒息的后期运营与屏息团战！）',
    NEXUS_50HP: '💥 【基地 50 滴血史诗翻盘/绝命换家】（主水晶仅剩 50 滴血时的绝境瞬间，请拉满全场沸腾与解说破音的史诗张力！）',
    MID_STOMP: '⚡ 【中期大龙一波碾压终结】',
  };
  const specialEndingLine = sim.specialEnding && specialEndingMap[sim.specialEnding]
    ? `- **特殊终局标签**：${specialEndingMap[sim.specialEnding]}`
    : '';

  const dailyCast = pickDailyBroadcastTeam(seasonInfo, (typeof mechanics !== 'undefined' ? mechanics : sim?.mechanics)?.date || '');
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
}) {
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
        ev.dualTrack?.text ? `   · 双轨结果：${ev.dualTrack.text}` : '',
        ev.playerTraits?.length
          ? `   · 选手特性触发：${ev.playerTraits.map((pt) => `${pt.fullName}【${pt.badge}】— ${pt.callout}`).join('；')}`
          : '',
        ev.voiceCallOutcome?.text ? `   · 队内语音指挥：${ev.voiceCallOutcome.text}` : '',
        ev.barrelDragNote ? `   · 团队局势注记：${ev.barrelDragNote}` : '',
        `   · 战况摘要：${ev.summary}`,
        ev.kills?.length ? `   · 关键击杀：${ev.kills.join('；')}` : '',
        ev.championMechanics?.length
          ? `   · 英雄专属高光：${ev.championMechanics.map((cm) => `${cm.playerIgn}(${cm.champName}) 触发【${cm.title}】— ${cm.desc}`).join('；')}`
          : '',
        ev.itemEvents?.length ? `   · 装备与视野事件：${ev.itemEvents.join('；')}` : '',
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
