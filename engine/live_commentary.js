/**
 * 实时赛场直播间引擎 V3.0（当季解说席 + 抗吧老哥 / 串子 / 黑子 / 乐子人流动弹幕库）
 */

export function pickSeasonCasters(seasonInfo) {
  const raw = (seasonInfo?.cast || [])
    .map((c) => (typeof c === 'string' ? c : c?.name || ''))
    .filter(Boolean);
  if (raw.length >= 2) return [raw[0], raw[1]];
  return ['管泽元', '米勒'];
}

function pickMany(pool, count = 5) {
  const copy = [...pool];
  const out = [];
  while (copy.length && out.length < count) {
    const i = Math.floor(Math.random() * copy.length);
    out.push(copy.splice(i, 1)[0]);
  }
  return out;
}

export function reactToBpMove({ step, champ, teamTag, enemyTag, isProtagSig, fearless, casters }) {
  const [c1, c2] = casters;
  const cname = champ?.name || '英雄';
  const comments = [];
  let danmakuPool = [];

  if (step.type === 'BAN') {
    if (isProtagSig) {
      comments.push({ speaker: c1, text: `哎哟！${teamTag} 直接把对面绝活【${cname}】按死在 Ban 位上，丝毫不给机会！` });
      comments.push({ speaker: c2, text: `太尊重了，看看 ${enemyTag} 教练组兜里还有没有藏东西。` });
      danmakuPool = [
        `笑死，${teamTag}吓尿了不敢放${cname}`,
        `尊不尊重啊？太尊重了！`,
        `经典头铁？不，这次教练带脑子了`,
        `抗吧连夜开贴：${cname}含金量还在上升`,
        `串子别急，放出来你们又要喊查银行卡`,
        `英雄勺鉴定开始！没了${cname}会玩啥？`,
      ];
    } else {
      comments.push({ speaker: c1, text: `${teamTag} 禁掉【${cname}】，先拆掉对面最舒服的体系。` });
      danmakuPool = [
        `Ban${cname}？教练买了吧`,
        `放着版本爹不Ban去Ban${cname}，味太冲了`,
        `懂的都懂，${teamTag}这手BP已经领先三层`,
        `别Ban了赶紧选吧，看困了`,
        `这Ban位我上我也行`,
        `${enemyTag}教练在后台笑嘻了`,
      ];
    }
  } else {
    comments.push({
      speaker: c1,
      text: `${teamTag} 锁下【${cname}】！${fearless ? '全局 BP 环境下这手英雄非常关键！' : '看看两边这套阵容怎么博弈！'}`,
    });
    if (step.slot >= 3) {
      comments.push({ speaker: c2, text: `后两手 Counter 位亮剑了，${teamTag} 这把胜负手全压在这套阵容上！` });
    }
    danmakuPool = [
      `科研呢？正式比赛掏${cname}？`,
      `完了完了，${teamTag}这手${cname}一锁我已经看到基地爆炸了`,
      `帅！我就喜欢看硬汉拿${cname}拼操作！`,
      `串子们先别急着贷款冠军，等会打完再清算`,
      `这阵容选出来我奶奶都能赢，输了直接游泳`,
      `？？？？教练头这么铁？真不信邪啊`,
      `${teamTag}这把输了我倒立吃键盘`,
      `抗吧老哥已经把分锅模板写好了`,
    ];
  }

  return { comments, danmaku: pickMany(danmakuPool, 6) };
}

export function reactToSimEvent({ event, sim, casters }) {
  const [c1, c2] = casters;
  const wSide = event?.winnerSide === 'RED' ? 'RED' : 'BLUE';
  const wTeam = sim?.teams?.[wSide];
  const lTeam = sim?.teams?.[wSide === 'BLUE' ? 'RED' : 'BLUE'];
  if (!wTeam?.players?.length || !lTeam?.players?.length) return { comments: [], danmaku: [] };
  const firstKill = event.kills?.[0] || '';
  const objText = event.objectives?.[0] || '';
  const comments = [];
  let danmakuPool = [];

  // 真实识别本场表现最亮眼的 Carry 选手、阵亡最多的背锅选手与主角
  const wStar = [...wTeam.players].sort((a, b) => (b.k * 2 + b.a - b.d * 2) - (a.k * 2 + a.a - a.d * 2))[0] || wTeam.players[0];
  const lFeed = [...lTeam.players].sort((a, b) => (b.d * 2 - b.k) - (a.d * 2 - a.k))[0] || lTeam.players[0];
  const protag = [...sim.teams.BLUE.players, ...sim.teams.RED.players].find((p) => p.isProtagonist);
  const wStarKda = `${wStar.k}/${wStar.d}/${wStar.a}`;
  const lFeedKda = `${lFeed.k}/${lFeed.d}/${lFeed.a}`;
  const protagKda = protag ? `${protag.k}/${protag.d}/${protag.a}` : '';

  if (event.outcomeTier === 'CRUSH') {
    comments.push({
      speaker: c1,
      text: `我的天呐！！${event.minute}分钟这波【${event.title}】，${wTeam.tag} 直接打穿了！${firstKill ? firstKill + '，' : ''}操作拉满！`,
    });
    comments.push({
      speaker: c2,
      text: `${objText || '资源全收'}！${lTeam.tag} 这波溃败得太彻底了，直接失去呼吸权！`,
    });
    danmakuPool = [
      `？？？？？${lFeed.ign}的${lFeed.champName}键盘扣了？${lFeedKda}还在逛街！`,
      `查查${lFeed.ign}银行卡吧，这波${lFeed.champName}演得太明显了`,
      `磕头了！${wStar.ign}这手${wStar.champName}(${wStarKda})是人玩出来的？`,
      `黑子说话！！刚才喷${wStar.ign}的人怎么全哑巴了？？`,
      `抗吧连夜给${lFeed.ign}开分锅大会哈哈哈`,
      `赶紧点了吧别折磨观众了，${lTeam.tag}下一把！`,
      `这把不给${wStar.ign} MVP 我直接吃！`,
      `${lTeam.tag}游回去吧别坐飞机了，${lFeed.ign}全责`,
      protag ? `${protag.ign}这把${protag.champName}(${protagKda})节奏太离谱了！` : `6666666666 卧槽这操作人是人？`,
    ];
  } else if (event.outcomeTier === 'WIN') {
    comments.push({
      speaker: c1,
      text: `${event.minute}分钟 ${wTeam.tag} 这波决策太果断了！${objText || '抢先拿到关键节奏'}。`,
    });
    comments.push({
      speaker: c2,
      text: `${lTeam.tag} 稍微慢了一拍，只能让出地图资源止损。`,
    });
    danmakuPool = [
      `${wStar.ign}的${wStar.champName}(${wStarKda})这波太关键了`,
      `${lFeed.ign}在干嘛？${lFeed.champName}打出${lFeedKda}，技能留着过年？`,
      `分锅大会提前预热，我先说${lFeed.ign}背大锅`,
      `小优势而已，经典${wTeam.tag}待会儿大龙送一波`,
      `串子狂喜：这就开始吹${wStar.ign}了？`,
      `稳住别浪！${wTeam.tag}千万别犯病！`,
      protag ? `有一说一，${protag.ign}这手${protag.champName}意识挺老道` : `还行，起码没15投`,
    ];
  } else {
    comments.push({
      speaker: c1,
      text: `哇！${event.minute}分钟两边打得火星撞地球，人头互换谁都不肯让步！`,
    });
    comments.push({
      speaker: c2,
      text: `这才是顶级强队碰撞的味道！下一波龙团谁先犯错谁就得交大节奏！`,
    });
    danmakuPool = [
      `经典大乱斗，${wStar.ign}跟对面拉满了！`,
      `两边都在犯罪哈哈哈，${lFeed.ign}差点白给`,
      `好焦灼啊！速效救心丸呢！`,
      `串子们先别急，现在谁都有机会被清算`,
      `这把真精彩，${wStar.ign}的${wStar.champName}细节怪！`,
      protag ? `${protag.ign}(${protagKda})这波细节可以的，没被抓死` : `？？？？怎么又打起来了，全员红温`,
    ];
  }

  // 选手专属特性高光实时融入解说台词与直播间弹幕（如 369 摇骰子、春之虎帝、超威小心脏、Ruler 血C）
  const traits = Array.isArray(event.playerTraits) ? event.playerTraits : [];
  if (traits.length) {
    const topTr = traits[0];
    if (topTr.callout) {
      comments.unshift({ speaker: c2, text: `${topTr.icon || '✨'} ${topTr.callout}` });
    }
    for (const tr of traits) {
      if (tr.danmaku) danmakuPool.unshift(tr.danmaku);
    }
  }
  if (event.barrelDragNote) {
    danmakuPool.push(`这队友怎么带啊？一条路血C救不了三路崩！`);
  }

  if (sim.finished) {
    const winTag = sim.teams[sim.winner].tag;
    comments.push({
      speaker: c1,
      text: `恭喜 ${winTag} 推平水晶拿下胜利！！${sim.mvp ? `MVP 给到 ${sim.mvp.fullName}（${sim.mvp.champName}）毫无悬念！` : ''}`,
    });
    danmakuPool.push(
      `恭喜${winTag}！！清算时刻到！`,
      `${sim.mvp ? sim.mvp.fullName + ' 爹！永远的神！' : 'GGWP！'}`,
      `虎扑评分2.5预定，快去开会！`,
      `黑子们今晚睡得着吗哈哈哈哈`
    );
  }

  return { comments, danmaku: pickMany(danmakuPool, 7) };
}
