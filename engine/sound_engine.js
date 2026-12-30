/**
 * 电竞音效与英雄联盟原版中文语音引擎 V5.0
 * - BP 选人/禁人：直接播放 CommunityDragon 官方原版英雄中文配音 (zh_cn) + 官方 BP BGM + 官方 Ban/Pick/换位音效
 * - 召唤师技能：9 个召唤师技能全部使用官方原版专属 OGG
 * - 局内战斗打击：彻底去除尖锐电子蜂鸣，改用厚重物理滤波冲击/斩击鼓点 + 官方闪现/引燃/惩戒原版 OGG + 英雄配音与中文播报
 */

const CDRAGON_CS = 'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champ-select/global/default/sounds/';
const CDRAGON_VO_CHOOSE = (key) => `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/zh_cn/v1/champion-choose-vo/${key}.ogg`;
const CDRAGON_VO_BAN = (key) => `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/zh_cn/v1/champion-ban-vo/${key}.ogg`;
const ANNOUNCER_LOCAL = (name) => new URL(`../assets/announcer/${name}.mp3`, import.meta.url).href;
const ANNOUNCER_WAV = (name) => new URL(`../assets/announcer/${name}.wav`, import.meta.url).href;
const SILVER_SCRAPES_LOCAL = new URL('../assets/music/worlds/s02_silver_scrapes.mp3', import.meta.url).href;

const OFFICIAL_SFX = {
  click: `${CDRAGON_CS}sfx-uikit-generic-click-small.ogg`,
  intro: `${CDRAGON_CS}sfx-cs-draft-10ban-intro.ogg`,
  banSelf: `${CDRAGON_CS}sfx-cs-draft-10ban-your-ban.ogg`,
  banEnemy: `${CDRAGON_CS}sfx-cs-draft-10ban-enemy-ban.ogg`,
  pickLock: `${CDRAGON_CS}sfx-cs-lockin-button-click.ogg`,
  swap: `${CDRAGON_CS}sfx-cs-notif-swaprequest-accepted.ogg`,
  spellFlash: `${CDRAGON_CS}sfx-spellchoose-4.ogg`,
  spellTeleport: `${CDRAGON_CS}sfx-spellchoose-12.ogg`,
  spellIgnite: `${CDRAGON_CS}sfx-spellchoose-14.ogg`,
  spellSmite: `${CDRAGON_CS}sfx-spellchoose-11.ogg`,
  spellHeal: `${CDRAGON_CS}sfx-spellchoose-7.ogg`,
  spellBarrier: `${CDRAGON_CS}sfx-spellchoose-21.ogg`,
  spellCleanse: `${CDRAGON_CS}sfx-spellchoose-1.ogg`,
  spellExhaust: `${CDRAGON_CS}sfx-spellchoose-3.ogg`,
  spellGhost: `${CDRAGON_CS}sfx-spellchoose-6.ogg`,
};

const SPELL_SFX_MAP = {
  Flash: OFFICIAL_SFX.spellFlash,
  Teleport: OFFICIAL_SFX.spellTeleport,
  Ignite: OFFICIAL_SFX.spellIgnite,
  Smite: OFFICIAL_SFX.spellSmite,
  Heal: OFFICIAL_SFX.spellHeal,
  Barrier: OFFICIAL_SFX.spellBarrier,
  Cleanse: OFFICIAL_SFX.spellCleanse,
  Exhaust: OFFICIAL_SFX.spellExhaust,
  Ghost: OFFICIAL_SFX.spellGhost,
};

const OFFICIAL_BGM = {
  bpBan: `${CDRAGON_CS}music-cs-draft-ban-base-layer-01.ogg`,
  bpPick: `${CDRAGON_CS}music-cs-draft-pick-base-layer-01.ogg`,
  bpFinal: `${CDRAGON_CS}music-cs-draft-finalization-01.ogg`,
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.sfxEnabled = true;
    this.voiceEnabled = true;
    this.bgmEnabled = true;
    this.sfxVolume = 0.72;
    this.bgmVolume = 0.28;
    this.bgmPlaying = false;
    this.bgmTracks = [];
    this.bgmIndex = 0;
    this.audioEl = null;
    this.curOfficialKey = null;
  }

  ensureCtx() {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  playUrl(url, volScale = 1.0) {
    if (!this.sfxEnabled || typeof Audio === 'undefined' || !url) return;
    try {
      const a = new Audio(url);
      a.volume = Math.min(1, this.sfxVolume * volScale);
      a.play().catch(() => {});
    } catch (_) {}
  }

  // 物理质感打击/斩击鼓点（使用低通滤波白噪音冲量，绝非尖锐电子蜂鸣）
  playPhysicalImpact(heavy = false) {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const dur = heavy ? 0.24 : 0.13;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = Math.pow(1 - i / data.length, heavy ? 2.2 : 3.0);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 360 : 720, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(90, ctx.currentTime + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime((heavy ? 0.55 : 0.35) * this.sfxVolume, ctx.currentTime);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  playWelcomeToRift() {
    if (!this.voiceEnabled) return;
    this.playUrl(ANNOUNCER_LOCAL('welcome'), 0.95);
  }

  playClick() { this.playUrl(OFFICIAL_SFX.click, 0.7); }
  playBpIntro() { this.playUrl(OFFICIAL_SFX.intro, 0.9); }

  playBan(isEnemy = false, champKey = null) {
    this.playUrl(isEnemy ? OFFICIAL_SFX.banEnemy : OFFICIAL_SFX.banSelf, 0.9);
    if (champKey && this.voiceEnabled) {
      setTimeout(() => this.playUrl(CDRAGON_VO_BAN(champKey), 0.85), 140);
    }
  }

  playPick(champKey = null) {
    this.playUrl(OFFICIAL_SFX.pickLock, 0.9);
    if (champKey && this.voiceEnabled) {
      setTimeout(() => this.playUrl(CDRAGON_VO_CHOOSE(champKey), 0.9), 150);
    }
  }

  playSwap() { this.playUrl(OFFICIAL_SFX.swap, 0.9); }
  playSpell(spellId) { this.playUrl(SPELL_SFX_MAP[spellId] || OFFICIAL_SFX.click, 0.95); }

  // 动态战斗每一拍对应的真实动作音效
  playCombatBeat(beatType) {
    if (beatType === 'FLASH') {
      this.playUrl(OFFICIAL_SFX.spellFlash, 0.95);
    } else if (beatType === 'SKILL_HIT') {
      this.playUrl(OFFICIAL_SFX.spellIgnite, 0.65);
      this.playPhysicalImpact(false);
    } else if (beatType === 'ULT_KILL') {
      this.playUrl(OFFICIAL_SFX.spellSmite, 0.85);
      this.playPhysicalImpact(true);
    } else if (beatType === 'AUTO_CHASE') {
      this.playPhysicalImpact(false);
    }
  }

  playAnnouncerCallout(calloutType) {
    // 胜利 / 失败使用国服客户端原版水晶爆炸 + 女声播报合辑
    if (calloutType === 'VICTORY') {
      if (this.voiceEnabled) this.playUrl(ANNOUNCER_WAV('victory_cn_nexus'), 1.0);
      return;
    }
    if (calloutType === 'DEFEAT') {
      if (this.voiceEnabled) this.playUrl(ANNOUNCER_WAV('defeat_cn_nexus'), 1.0);
      return;
    }
    // 严格 1 对 1 匹配已核验的官方女声播报，绝不拿“五杀/双杀”去顶替大龙/小龙/推塔/团灭
    const exactVoiceMap = {
      FIRST_BLOOD: 'first_blood',
      DOUBLE_KILL: 'double_kill',
      TRIPLE_KILL: 'triple_kill',
      QUADRA_KILL: 'quadra_kill',
      PENTA_KILL: 'penta_kill',
    };
    const key = exactVoiceMap[calloutType];
    if (key) {
      if (this.voiceEnabled) this.playUrl(ANNOUNCER_LOCAL(key), 1.0);
      return;
    }
    // 大龙/小龙/推塔/团灭/超神等使用干净的惩戒/重击资源音效，避免语音与事件对不上号
    if (calloutType === 'BARON' || calloutType === 'DRAGON') {
      this.playUrl(OFFICIAL_SFX.spellSmite, 0.9);
      this.playPhysicalImpact(true);
    } else {
      this.playPhysicalImpact(true);
    }
  }

  ensureAudioEl() {
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.addEventListener('ended', () => {
        if (!this.audioEl?.loop && this.bgmTracks.length) {
          this.playBgm(this.bgmIndex + 1);
        }
      });
    }
    return this.audioEl;
  }

  playOfficialBpMusic(phaseKey = 'bpPick') {
    if (!this.bgmEnabled || this.bgmTracks.length > 0 || typeof Audio === 'undefined') return;
    if (this.curOfficialKey === phaseKey && this.audioEl && !this.audioEl.paused) return;
    try { window.dispatchEvent(new CustomEvent('esportsMatchBgmStart')); } catch (_) {}
    this.curOfficialKey = phaseKey;
    const el = this.ensureAudioEl();
    el.loop = true;
    el.volume = this.bgmVolume;

    if (phaseKey === 'silverScrapes') {
      const candidates = [SILVER_SCRAPES_LOCAL];
      try {
        const cdn = (window.FATE_MUSIC_CDN_BASE || localStorage.getItem('fate_music_cdn_base_v1') || '').trim();
        if (cdn) candidates.push(`${cdn.replace(/\/+$/, '')}/s02_silver_scrapes.mp3`);
      } catch (_) {}
      candidates.push(OFFICIAL_BGM.bpFinal);
      let idx = 0;
      const tryPlay = () => {
        if (idx >= candidates.length || !this.audioEl) return;
        const curIdx = idx++;
        const u = candidates[curIdx];
        let advanced = false;
        const advanceOnce = () => {
          if (advanced) return;
          advanced = true;
          tryPlay();
        };
        el.onerror = advanceOnce;
        el.src = u;
        el.play().then(() => { this.bgmPlaying = true; }).catch(advanceOnce);
      };
      tryPlay();
      return;
    }

    const url = OFFICIAL_BGM[phaseKey] || OFFICIAL_BGM.bpPick;
    el.onerror = null;
    el.src = url;
    el.play().then(() => { this.bgmPlaying = true; }).catch(() => {});
  }

  importFiles(fileList) {
    if (!fileList || !fileList.length) return 0;
    let added = 0;
    for (const f of Array.from(fileList)) {
      if (!/\.(mp3|wav|ogg|flac|m4a|aac|opus)$/i.test(f.name)) continue;
      this.bgmTracks.push({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) });
      added++;
    }
    if (added > 0) this.playBgm(0);
    return added;
  }

  playBgm(idx = this.bgmIndex) {
    if (!this.bgmEnabled || !this.bgmTracks.length) return false;
    this.curOfficialKey = null;
    this.bgmIndex = ((idx % this.bgmTracks.length) + this.bgmTracks.length) % this.bgmTracks.length;
    const el = this.ensureAudioEl();
    el.onerror = null;
    el.loop = false;
    el.src = this.bgmTracks[this.bgmIndex].url;
    el.volume = this.bgmVolume;
    el.play().then(() => { this.bgmPlaying = true; }).catch(() => {});
    return true;
  }

  toggleBgm() {
    this.bgmEnabled = !this.bgmEnabled;
    if (!this.bgmEnabled) {
      if (this.audioEl) this.audioEl.pause();
      this.bgmPlaying = false;
      return false;
    }
    if (this.bgmTracks.length) return this.playBgm(this.bgmIndex);
    this.playOfficialBpMusic(this.curOfficialKey || 'bpPick');
    return true;
  }

  dispose() {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.onerror = null;
      this.audioEl = null;
    }
    if (this.ctx && typeof this.ctx.close === 'function') {
      try { this.ctx.close(); } catch (_) {}
      this.ctx = null;
    }
    this.bgmTracks.forEach((t) => URL.revokeObjectURL(t.url));
    this.bgmTracks = [];
  }
}

export const soundEngine = new SoundEngine();
