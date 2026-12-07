(() => {
  const API_URL = './api.php';
  const STORAGE_KEY = 'erzet_ludo_session_v3';
  const PROFILE_KEY = 'erzet_ludo_profile_v1';
  const POLL_MS = 850;

  const COLOR_HEX = {
    red: '#ef4444',
    orange: '#f97316',
    yellow: '#eab308',
    green: '#22c55e',
    teal: '#14b8a6',
    blue: '#3b82f6',
    purple: '#a855f7',
    pink: '#ec4899'
  };

  // === CLASSIC (2 atau 4 PEMAIN, 15x15) ===
  const CLASSIC_STAR_INDICES = new Set([8, 21, 34, 47]);
  const CLASSIC_RING_COORDS = [
    [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
    [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
    [0, 7], [0, 8],
    [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
    [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
    [7, 14], [8, 14],
    [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
    [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
    [14, 7], [14, 6],
    [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
    [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
    [7, 0], [6, 0]
  ];
  const CLASSIC_HOME_STRETCH = {
    red:    [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6.2]],
    green:  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6.2, 7]],
    yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 7.8]],
    blue:   [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [7.8, 7]]
  };
  const CLASSIC_YARD_SLOTS = {
    red:    [[1.62, 1.62], [1.62, 3.38], [3.38, 1.62], [3.38, 3.38]],
    green:  [[1.62, 10.62], [1.62, 12.38], [3.38, 10.62], [3.38, 12.38]],
    yellow: [[10.62, 10.62], [10.62, 12.38], [12.38, 10.62], [12.38, 12.38]],
    blue:   [[10.62, 1.62], [10.62, 3.38], [12.38, 1.62], [12.38, 3.38]]
  };

  function computePolygonGeometry(n) {
    const LANE = 32;
    const RADIAL = [195, 248, 301, 354];
    const TIP_R = 407;
    const YARD_R = 392;
    const stepDeg = 360 / n;

    const ringPoints = [];
    const homePoints = [];
    const yardPoints = [];

    function ptAt(k, r, laneOffset) {
      const deg = -90 + k * stepDeg;
      const a = deg * (Math.PI / 180);
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const px = -uy;
      const py = ux;
      return [500 + ux * r + px * laneOffset, 500 + uy * r + py * laneOffset, deg];
    }

    for (let k = 0; k < n; k++) {
      for (let s = 0; s < 4; s++) ringPoints.push(ptAt(k, RADIAL[s], -LANE));
      ringPoints.push(ptAt(k, TIP_R, 0));
      for (let s = 3; s >= 0; s--) ringPoints.push(ptAt(k, RADIAL[s], LANE));

      const stretch = [];
      for (let s = 3; s >= 0; s--) stretch.push(ptAt(k, RADIAL[s], 0));
      stretch.push(ptAt(k, 96, 0));
      homePoints.push(stretch);

      const ya = (-90 + k * stepDeg + stepDeg / 2) * (Math.PI / 180);
      const yx = 500 + Math.cos(ya) * YARD_R;
      const yy = 500 + Math.sin(ya) * YARD_R;
      yardPoints.push({
        cx: yx,
        cy: yy,
        slots: [
          [yx - 17, yy - 17],
          [yx + 17, yy - 17],
          [yx - 17, yy + 17],
          [yx + 17, yy + 17]
        ]
      });
    }

    return { n, stepDeg, ringPoints, homePoints, yardPoints };
  }

  const PIP_MAP = {
    1: [4],
    2: [2, 6],
    3: [2, 4, 6],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8]
  };

  const el = {
    splashScreen: document.getElementById('splash-screen'),
    btnSplashGo: document.getElementById('btn-splash-go'),
    splashProgress: document.getElementById('splash-progress'),
    splashBar: document.getElementById('splash-bar'),
    splashText: document.getElementById('splash-text'),
    roomSubtitle: document.getElementById('room-subtitle'),
    btnSound: document.getElementById('btn-sound'),
    btnLeave: document.getElementById('btn-leave'),
    viewHome: document.getElementById('view-home'),
    viewLobby: document.getElementById('view-lobby'),
    viewGame: document.getElementById('view-game'),
    inputName: document.getElementById('input-name'),
    avatarPreview: document.getElementById('avatar-preview'),
    emojiChoices: document.getElementById('emoji-choices'),
    btnUploadPhoto: document.getElementById('btn-upload-photo'),
    btnClearPhoto: document.getElementById('btn-clear-photo'),
    inputAvatarFile: document.getElementById('input-avatar-file'),
    selectTokens: document.getElementById('select-tokens'),
    inputCode: document.getElementById('input-code'),
    btnCreate: document.getElementById('btn-create'),
    btnJoin: document.getElementById('btn-join'),
    homeError: document.getElementById('home-error'),
    lobbyModeBadge: document.getElementById('lobby-mode-badge'),
    lobbyCode: document.getElementById('lobby-code'),
    btnCopyLink: document.getElementById('btn-copy-link'),
    copyFeedback: document.getElementById('copy-feedback'),
    lobbyCount: document.getElementById('lobby-count'),
    lobbyMax: document.getElementById('lobby-max'),
    lobbyPlayers: document.getElementById('lobby-players'),
    hostControls: document.getElementById('host-controls'),
    btnAddBot: document.getElementById('btn-add-bot'),
    btnRemoveBot: document.getElementById('btn-remove-bot'),
    btnStart: document.getElementById('btn-start'),
    guestWait: document.getElementById('guest-wait'),
    lobbyError: document.getElementById('lobby-error'),
    playersBar: document.getElementById('players-bar'),
    eventBanner: document.getElementById('event-banner'),
    ludoBoard: document.getElementById('ludo-board'),
    boardGrid: document.getElementById('board-grid'),
    boardOverlays: document.getElementById('board-overlays'),
    boardSvg: document.getElementById('board-svg'),
    tokensLayer: document.getElementById('tokens-layer'),
    rollerAvatar: document.getElementById('roller-avatar'),
    diceBox: document.getElementById('dice-box'),
    diceBadge: document.getElementById('dice-badge'),
    turnLabel: document.getElementById('turn-label'),
    turnHint: document.getElementById('turn-hint'),
    turnTimer: document.getElementById('turn-timer'),
    turnTimerBarWrap: document.getElementById('turn-timer-bar-wrap'),
    turnTimerBar: document.getElementById('turn-timer-bar'),
    btnRoll: document.getElementById('btn-roll'),
    btnUnafk: document.getElementById('btn-unafk'),
    modalLeave: document.getElementById('modal-leave'),
    btnConfirmLeave: document.getElementById('btn-confirm-leave'),
    btnCancelLeave: document.getElementById('btn-cancel-leave'),
    modalFinish: document.getElementById('modal-finish'),
    appFooter: document.getElementById('app-footer'),
    chatPanel: document.getElementById('chat-panel'),
    chatBackdrop: document.getElementById('chat-backdrop'),
    chatToast: document.getElementById('chat-toast'),
    btnChatToggle: document.getElementById('btn-chat-toggle'),
    chatPreview: document.getElementById('chat-preview'),
    chatUnread: document.getElementById('chat-unread'),
    chatMessages: document.getElementById('chat-messages'),
    chatStatus: document.getElementById('chat-status'),
    chatForm: document.getElementById('chat-form'),
    chatInput: document.getElementById('chat-input'),
    voiceDraft: document.getElementById('voice-draft'),
    btnVoicePreview: document.getElementById('btn-voice-preview'),
    btnVoiceDiscard: document.getElementById('btn-voice-discard'),
    btnVoice: document.getElementById('btn-voice'),
    btnChatSend: document.getElementById('btn-chat-send'),
    winnerList: document.getElementById('winner-list'),
    btnRematch: document.getElementById('btn-rematch'),
    btnFinishLeave: document.getElementById('btn-finish-leave')
  };

  const Sound = (() => {
    let ac = null;
    let masterOut = null;
    let noiseBuf = null;
    let enabled = true;
    const exitAudio = new Audio('./assets/keluar.mp3?v=2');
    exitAudio.preload = 'auto';
    const captureAudio = new Audio('./assets/gusur.mp3?v=1');
    captureAudio.preload = 'auto';
    let lastCapturePlay = 0;

    function getCtx() {
      if (!enabled) return null;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ac) {
        ac = new Ctx();
        const boost = ac.createGain();
        boost.gain.value = 2.2;
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 12;
        comp.ratio.value = 8;
        comp.attack.value = 0.002;
        comp.release.value = 0.12;
        boost.connect(comp);
        comp.connect(ac.destination);
        masterOut = boost;
      }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return ac;
    }

    function unlock() {
      if (!enabled) return;
      getCtx();
      if ('speechSynthesis' in window && typeof window.speechSynthesis.getVoices === 'function') {
        try { window.speechSynthesis.getVoices(); } catch {}
      }
    }
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });

    function getNoiseBuffer(ctx) {
      if (noiseBuf) return noiseBuf;
      const len = Math.floor(ctx.sampleRate * 0.065);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.4));
      }
      noiseBuf = buf;
      return buf;
    }

    function tone(freq, dur, type = 'square', vol = 0.45, endFreq = null, delay = 0) {
      const ctx = getCtx();
      if (!ctx || !masterOut) return;
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
      gain.gain.setValueAtTime(vol, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(masterOut);
      osc.start(start);
      osc.stop(start + dur);
    }

    function diceClick(delay, filterFreq, vol) {
      const ctx = getCtx();
      if (!ctx || !masterOut) return;
      const start = ctx.currentTime + delay;

      const src = ctx.createBufferSource();
      src.buffer = getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(filterFreq, start);
      filter.Q.setValueAtTime(1.0, start);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol, start);
      nGain.gain.exponentialRampToValueAtTime(0.001, start + 0.055);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(masterOut);
      src.start(start);

      tone(filterFreq * 0.34, 0.038, 'square', vol * 0.55, 110, delay);
    }

    return {
      toggle() {
        enabled = !enabled;
        el.btnSound.textContent = enabled ? '🔊' : '🔇';
        if (!enabled && 'speechSynthesis' in window) {
          try { window.speechSynthesis.cancel(); } catch {}
        }
      },
      shake() {
        const offsets = [0, 0.065, 0.13, 0.20, 0.28, 0.36];
        offsets.forEach((off, idx) => {
          const freq = 1200 + ((idx * 317 + Math.random() * 500) % 1300);
          const vol = 0.95 - idx * 0.06;
          diceClick(off, freq, vol);
        });
      },
      land(isSix = false) {
        diceClick(0, 950, 0.95);
        tone(240, 0.08, 'square', 0.5, 95, 0);
        if (isSix) {
          tone(587, 0.11, 'square', 0.45, null, 0.05);
          tone(880, 0.2, 'square', 0.55, null, 0.14);
        }
      },
      step() {
        tone(620, 0.055, 'square', 0.38, 860);
      },
      exitHome() {
        if (!enabled) return;
        try {
          exitAudio.currentTime = 0;
          exitAudio.volume = 1.0;
          const p = exitAudio.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => tone(620, 0.055, 'square', 0.38, 860));
          }
        } catch {
          tone(620, 0.055, 'square', 0.38, 860);
        }
      },
      move() {
        tone(560, 0.09, 'square', 0.42, 780);
      },
      tick() {
        tone(880, 0.04, 'square', 0.25, 660);
      },
      chat() {
        tone(680, 0.05, 'triangle', 0.28, 920);
      },
      capture() {
        if (!enabled) return;
        const nowMs = performance.now();
        if (nowMs - lastCapturePlay < 350) return;
        lastCapturePlay = nowMs;
        try {
          captureAudio.currentTime = 0;
          captureAudio.volume = 1.0;
          const p = captureAudio.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => tone(460, 0.22, 'sawtooth', 0.55, 110));
          }
        } catch {
          tone(460, 0.22, 'sawtooth', 0.55, 110);
        }
      },
      goal() {
        tone(523, 0.1, 'square', 0.42, null, 0);
        tone(659, 0.1, 'square', 0.45, null, 0.09);
        tone(784, 0.2, 'square', 0.52, null, 0.18);
      },
      win() {
        tone(523, 0.12, 'square', 0.45, null, 0);
        tone(659, 0.12, 'square', 0.45, null, 0.11);
        tone(784, 0.12, 'square', 0.48, null, 0.22);
        tone(1046, 0.32, 'square', 0.55, null, 0.33);
      },
      remind(playerName, isMovePhase = false) {
        if (!enabled) return;
        tone(660, 0.08, 'triangle', 0.35, null, 0);
        tone(880, 0.11, 'triangle', 0.4, null, 0.09);
        if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
          try {
            window.speechSynthesis.cancel();
            const cleanName = String(playerName || 'Pemain').trim();
            const msg = isMovePhase
              ? `Woi ${cleanName}, pilih pion!`
              : `Woi ${cleanName}, giliran kamu!`;
            const u = new SpeechSynthesisUtterance(msg);
            u.lang = 'id-ID';
            u.rate = 1.02;
            u.pitch = 1.05;
            u.volume = 1.0;
            const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
            const idVoice = voices.find((v) => /^id/i.test(v.lang));
            if (idVoice) u.voice = idVoice;
            window.speechSynthesis.speak(u);
          } catch {}
        }
      },
      stopRemind() {
        if ('speechSynthesis' in window) {
          try { window.speechSynthesis.cancel(); } catch {}
        }
      }
    };
  })();

  let session = loadSession();
  let profile = loadProfile();
  let roomState = null;
  let pollTimer = null;
  let uiTimer = null;
  let timerDeadlineClient = null;
  let timerTotalMs = 20000;
  let lastTimerBeepSec = null;
  let turnEpoch = 0;
  let lastTurnSig = '';
  let lastWarnTurnEpoch = 0;
  let timeoutSyncSent = false;
  let lastVersion = -1;
  let lastSeenRollSeq = 0;
  let lastRenderedChatSeq = '';
  let lastChatSyncSeq = 0;
  let chatUnreadCount = 0;
  let chatSending = false;
  let diceAnimating = false;
  let builtKey = null;
  let polyGeom = null;
  let busyAction = false;
  const tokenElements = new Map();
  const prevProgressMap = new Map();
  const animatingTokens = new Set();

  function renderDiceFace(value, borderColor = '#94a3b8') {
    if (!value || !PIP_MAP[value]) {
      el.diceBox.className = 'dice-box idle';
      el.diceBox.style.borderColor = borderColor;
      el.diceBox.innerHTML = '🎲';
      el.diceBadge.classList.add('hidden');
      return;
    }

    const active = new Set(PIP_MAP[value]);
    const cells = [];
    for (let i = 0; i < 9; i++) {
      if (active.has(i)) {
        const oneCls = value === 1 ? ' pip-one' : '';
        cells.push(`<span class="dice-pip${oneCls}"></span>`);
      } else {
        cells.push('<span></span>');
      }
    }
    el.diceBox.className = 'dice-box';
    el.diceBox.style.borderColor = borderColor;
    el.diceBox.innerHTML = cells.join('');
    el.diceBadge.textContent = String(value);
    el.diceBadge.classList.remove('hidden');
  }

  function animateDiceTumble(finalValue, borderColor, durationMs = 460) {
    diceAnimating = true;
    el.diceBadge.classList.add('hidden');
    Sound.shake();
    const started = performance.now();

    return new Promise((resolve) => {
      const step = () => {
        const elapsed = performance.now() - started;
        if (elapsed < durationMs) {
          const fake = Math.floor(Math.random() * 6) + 1;
          renderDiceFace(fake, borderColor);
          el.diceBox.classList.add('rolling');
          el.diceBadge.classList.add('hidden');
          setTimeout(step, 75);
          return;
        }
        diceAnimating = false;
        renderDiceFace(finalValue, borderColor);
        el.diceBox.classList.add('landed');
        Sound.land(finalValue === 6);
        setTimeout(() => el.diceBox.classList.remove('landed'), 300);
        resolve();
      };
      step();
    });
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(next) {
    session = next;
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
  }

  function loadProfile() {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object') {
        return {
          emoji: parsed.emoji || '😎',
          photoData: parsed.photoData || null
        };
      }
    } catch {}
    return { emoji: '😎', photoData: null };
  }

  function saveProfile(next) {
    profile = next;
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
    } catch {}
  }

  function renderAvatarNode(node, playerOrProfile, borderColor = null) {
    const photo = playerOrProfile && (playerOrProfile.avatarUrl || playerOrProfile.photoData);
    const emoji = (playerOrProfile && (playerOrProfile.avatarEmoji || playerOrProfile.emoji)) || '😎';
    if (borderColor) {
      node.style.borderColor = borderColor;
    }
    if (photo) {
      node.innerHTML = `<img src="${escapeHtml(photo)}" alt="Profil">`;
    } else {
      node.textContent = emoji;
    }
  }

  function renderProfilePicker() {
    renderAvatarNode(el.avatarPreview, profile, '#10b981');
    el.btnClearPhoto.classList.toggle('hidden', !profile.photoData);
    el.emojiChoices.querySelectorAll('.emoji-btn').forEach((btn) => {
      btn.classList.toggle('active', !profile.photoData && btn.dataset.emoji === profile.emoji);
    });
  }

  function compressImageToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
        img.onload = () => {
          const size = 96;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function api(action, payload = {}) {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Terjadi kesalahan server.');
    }
    return data;
  }

  function showError(target, msg) {
    target.textContent = msg;
    target.classList.remove('hidden');
  }

  function clearErrors() {
    el.homeError.classList.add('hidden');
    el.lobbyError.classList.add('hidden');
  }

  function buildClassicBoard(players) {
    el.boardGrid.innerHTML = '';
    const activeColors = new Set(players.map((p) => p.color));
    const cellLookup = new Map();

    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        const div = document.createElement('div');
        div.className = 'cell';
        el.boardGrid.appendChild(div);
        cellLookup.set(`${r},${c}`, div);
      }
    }

    const startByColor = { 0: 'red', 13: 'green', 26: 'yellow', 39: 'blue' };
    CLASSIC_RING_COORDS.forEach(([r, c], idx) => {
      const cell = cellLookup.get(`${r},${c}`);
      if (!cell) return;
      const startColor = startByColor[idx];
      if (startColor) {
        if (activeColors.has(startColor)) {
          cell.classList.add(`start-${startColor}`);
          cell.textContent = '★';
        } else {
          cell.classList.add('star');
          cell.textContent = '☆';
        }
      } else if (CLASSIC_STAR_INDICES.has(idx)) {
        cell.classList.add('star');
        cell.textContent = '☆';
      }
    });

    for (const color of ['red', 'green', 'yellow', 'blue']) {
      if (!activeColors.has(color)) continue;
      for (let i = 0; i < 5; i++) {
        const [r, c] = CLASSIC_HOME_STRETCH[color][i];
        const cell = cellLookup.get(`${r},${c}`);
        if (cell) cell.classList.add(`home-${color}`);
      }
    }

    el.boardOverlays.innerHTML = ['red', 'green', 'yellow', 'blue'].map((color) => {
      const emptyClass = activeColors.has(color) ? '' : 'yard-empty';
      return `
        <div class="yard yard-${color} ${emptyClass}">
          <div class="yard-inner">
            <div class="yard-slot"></div>
            <div class="yard-slot"></div>
            <div class="yard-slot"></div>
            <div class="yard-slot"></div>
          </div>
        </div>
      `;
    }).join('') + '<div class="center-goal"><div class="center-logo-badge"><img src="./assets/erzet-works-logo.png?v=4" alt="Erzet Works"></div></div>';
  }

  function buildPolygonBoard(players) {
    const n = players.length;
    polyGeom = computePolygonGeometry(n);
    const parts = [];

    parts.push('<circle cx="500" cy="500" r="460" fill="#081c15" stroke="#174032" stroke-width="3" />');

    polyGeom.ringPoints.forEach(([x, y, deg], idx) => {
      const arm = Math.floor(idx / 9);
      const local = idx % 9;
      const isStart = (local === 6);
      const isStar = (local === 1);
      const color = isStart ? COLOR_HEX[players[arm].color] : (isStar ? '#cbd5e1' : '#f8fafc');
      const rot = deg + 90;
      parts.push(`<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${rot.toFixed(2)})">`);
      parts.push(`<rect x="-15" y="-22" width="30" height="44" rx="5" fill="${color}" stroke="#475569" stroke-width="1.5" />`);
      if (isStart) {
        parts.push('<text x="0" y="6" text-anchor="middle" font-size="18" fill="#ffffff" font-weight="bold">★</text>');
      } else if (isStar) {
        parts.push('<text x="0" y="6" text-anchor="middle" font-size="16" fill="#334155" font-weight="bold">☆</text>');
      }
      parts.push('</g>');
    });

    for (let k = 0; k < n; k++) {
      const color = COLOR_HEX[players[k].color];
      for (let i = 0; i < 4; i++) {
        const [x, y, deg] = polyGeom.homePoints[k][i];
        const rot = deg + 90;
        parts.push(
          `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${rot.toFixed(2)})">` +
          `<rect x="-15" y="-22" width="30" height="44" rx="5" fill="${color}" stroke="#0f172a" stroke-width="1.5" />` +
          '</g>'
        );
      }
    }

    const halfStep = polyGeom.stepDeg / 2;
    for (let k = 0; k < n; k++) {
      const a1 = (-90 + k * polyGeom.stepDeg - halfStep) * (Math.PI / 180);
      const a2 = (-90 + k * polyGeom.stepDeg + halfStep) * (Math.PI / 180);
      const r = 152;
      const x1 = (500 + Math.cos(a1) * r).toFixed(1);
      const y1 = (500 + Math.sin(a1) * r).toFixed(1);
      const x2 = (500 + Math.cos(a2) * r).toFixed(1);
      const y2 = (500 + Math.sin(a2) * r).toFixed(1);
      parts.push(`<polygon points="500,500 ${x1},${y1} ${x2},${y2}" fill="${COLOR_HEX[players[k].color]}" stroke="#0f172a" stroke-width="2" />`);
    }
    parts.push('<circle cx="500" cy="500" r="52" fill="#061812" stroke="#10b981" stroke-width="3" />');
    parts.push('<image href="./assets/erzet-works-logo.png?v=4" x="458" y="479" width="84" height="42" preserveAspectRatio="xMidYMid meet" />');

    for (let k = 0; k < n; k++) {
      const y = polyGeom.yardPoints[k];
      const col = COLOR_HEX[players[k].color];
      parts.push(`<circle cx="${y.cx.toFixed(1)}" cy="${y.cy.toFixed(1)}" r="54" fill="${col}" stroke="#ffffff" stroke-width="3" />`);
      parts.push(`<circle cx="${y.cx.toFixed(1)}" cy="${y.cy.toFixed(1)}" r="41" fill="#ffffff" />`);
      for (const [sx, sy] of y.slots) {
        parts.push(`<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="12" fill="${col}" fill-opacity="0.25" stroke="${col}" stroke-width="2" />`);
      }
    }

    el.boardSvg.innerHTML = parts.join('');
  }

  function ensureBoard(state) {
    const key = `${state.boardType}:${state.armCount}:${state.players.map((p) => p.color).join(',')}`;
    if (builtKey === key) return;
    builtKey = key;

    const isPoly = state.boardType === 'polygon';
    el.ludoBoard.classList.toggle('party-theme', isPoly);
    el.boardGrid.classList.toggle('hidden', isPoly);
    el.boardOverlays.classList.toggle('hidden', isPoly);
    el.boardSvg.classList.toggle('hidden', !isPoly);

    if (isPoly) {
      buildPolygonBoard(state.players);
    } else {
      polyGeom = null;
      buildClassicBoard(state.players);
    }
  }

  function tokenPercentCoord(state, player, tokenIdx, progress) {
    if (state.boardType === 'polygon' && polyGeom) {
      const ringLen = state.armCount * 9;
      const ringEnd = ringLen - 2;
      if (progress === -1) {
        const [x, y] = polyGeom.yardPoints[player.id].slots[tokenIdx];
        return [x / 10, y / 10];
      }
      if (progress >= 0 && progress <= ringEnd) {
        const ringIdx = (player.startOffset + progress) % ringLen;
        const [x, y] = polyGeom.ringPoints[ringIdx];
        return [x / 10, y / 10];
      }
      if (progress > ringEnd && progress <= state.goalProgress) {
        const [x, y] = polyGeom.homePoints[player.id][progress - (ringEnd + 1)];
        return [x / 10, y / 10];
      }
      return [50, 50];
    }

    let rc;
    if (progress === -1) {
      rc = CLASSIC_YARD_SLOTS[player.color][tokenIdx];
    } else if (progress >= 0 && progress <= 50) {
      const ringIdx = (player.startOffset + progress) % 52;
      rc = CLASSIC_RING_COORDS[ringIdx];
    } else if (progress >= 51 && progress <= 56) {
      rc = CLASSIC_HOME_STRETCH[player.color][progress - 51];
    } else {
      rc = [7, 7];
    }
    return [((rc[1] + 0.5) / 15) * 100, ((rc[0] + 0.5) / 15) * 100];
  }

  function animateTokenSteps(domKey, node, state, player, fromProg, toProg) {
    animatingTokens.add(domKey);
    const steps = [];
    for (let p = fromProg + 1; p <= toProg; p++) {
      steps.push(p);
    }

    let idx = 0;
    const runNext = () => {
      if (!tokenElements.has(domKey) || !roomState) {
        animatingTokens.delete(domKey);
        return;
      }
      if (idx >= steps.length) {
        node.classList.remove('stepping');
        animatingTokens.delete(domKey);
        if (toProg === state.goalProgress) {
          Sound.goal();
        }
        if (roomState) renderTokens(roomState);
        return;
      }

      const stepProg = steps[idx++];
      const [leftPct, topPct] = tokenPercentCoord(state, player, 0, stepProg);
      node.classList.add('stepping');
      node.style.left = `${leftPct}%`;
      node.style.top = `${topPct}%`;
      Sound.step();

      setTimeout(() => {
        node.classList.remove('stepping');
        setTimeout(runNext, 35);
      }, 115);
    };

    runNext();
  }

  function renderTokens(state) {
    const activePlayer = state.players[state.turnIndex];
    const isMyMove = state.phase === 'playing' &&
      state.myPlayerId !== null &&
      activePlayer &&
      activePlayer.id === state.myPlayerId &&
      state.turnPhase === 'move';

    const validSet = new Set(isMyMove ? state.validTokens : []);
    const activeKeys = new Set();
    const isInitialLoad = prevProgressMap.size === 0;

    const groups = new Map();
    for (const p of state.players) {
      p.tokens.forEach((prog, tIdx) => {
        const [leftPct, topPct] = tokenPercentCoord(state, p, tIdx, prog);
        const key = `${leftPct.toFixed(1)},${topPct.toFixed(1)}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ player: p, tIdx, prog, leftPct, topPct });
      });
    }

    for (const list of groups.values()) {
      const count = list.length;
      list.forEach((item, posIdx) => {
        const { player, tIdx, prog, leftPct, topPct } = item;
        const domKey = `${player.id}-${tIdx}`;
        activeKeys.add(domKey);

        let node = tokenElements.get(domKey);
        if (!node) {
          node = document.createElement('button');
          node.type = 'button';
          node.className = `token c-${player.color}`;
          node.textContent = String(tIdx + 1);
          node.addEventListener('click', () => handleTokenClick(tIdx));
          el.tokensLayer.appendChild(node);
          tokenElements.set(domKey, node);
        } else {
          node.className = `token c-${player.color}` + (animatingTokens.has(domKey) ? ' stepping' : '');
        }

        const prevProg = prevProgressMap.get(domKey);
        prevProgressMap.set(domKey, prog);

        if (!isInitialLoad && prevProg !== undefined && prevProg >= 0 && prog > prevProg && !animatingTokens.has(domKey)) {
          animateTokenSteps(domKey, node, state, player, prevProg, prog);
        } else if (!animatingTokens.has(domKey)) {
          if (!isInitialLoad && prevProg === -1 && prog === 0) {
            Sound.exitHome();
          } else if (!isInitialLoad && prevProg >= 0 && prog === -1 && state.phase === 'playing') {
            Sound.capture();
          }
          let offsetX = 0;
          let offsetY = 0;
          if (count > 1) {
            const angle = (posIdx / count) * Math.PI * 2;
            const radius = state.boardType === 'polygon' ? 0.95 : 1.2;
            offsetX = Math.cos(angle) * radius;
            offsetY = Math.sin(angle) * radius;
          }

          node.style.left = `${leftPct + offsetX}%`;
          node.style.top = `${topPct + offsetY}%`;
        }

        const canClick = player.id === state.myPlayerId && validSet.has(tIdx) && animatingTokens.size === 0;
        node.classList.toggle('movable', canClick);
        node.disabled = !canClick;
      });
    }

    for (const [key, node] of tokenElements.entries()) {
      if (!activeKeys.has(key)) {
        node.remove();
        tokenElements.delete(key);
        prevProgressMap.delete(key);
        animatingTokens.delete(key);
      }
    }
  }

  function describeBoardCount(count, tokenCount) {
    if (count < 2) return `MENUNGGU PEMAIN • ${tokenCount} PION`;
    if (count === 2) return `2 PEMAIN • PAPAN DUEL • ${tokenCount} PION`;
    if (count === 4) return `4 PEMAIN • PAPAN KLASIK • ${tokenCount} PION`;
    return `${count} PEMAIN • PAPAN SEGI-${count} • ${tokenCount} PION`;
  }

  function renderState(state) {
    if (session && state.myPlayerId === null) {
      leaveRoom();
      showError(el.homeError, 'Anda dikeluarkan dari room oleh pembuat room.');
      return;
    }
    roomState = state;
    const wasFirstSync = (lastVersion === -1);
    const isNewVersion = state.version !== lastVersion;
    if (isNewVersion && !wasFirstSync) {
      if (state.phase === 'finished') Sound.win();
    }
    lastVersion = state.version;

    el.roomSubtitle.textContent = `Room: ${state.code}`;
    el.btnLeave.classList.remove('hidden');

    if (state.phase === 'lobby') {
      el.viewHome.classList.add('hidden');
      el.viewGame.classList.add('hidden');
      el.modalFinish.classList.add('hidden');
      el.viewLobby.classList.remove('hidden');
      el.appFooter.classList.remove('hidden');

      el.lobbyModeBadge.textContent = describeBoardCount(state.players.length, state.tokenCount);
      el.lobbyCode.textContent = state.code;
      el.lobbyCount.textContent = String(state.players.length);
      el.lobbyMax.textContent = String(state.maxPlayers);

      const isHost = state.myPlayerId === state.hostId;
      el.lobbyPlayers.innerHTML = state.players.map((p) => {
        const badges = [];
        if (p.id === state.hostId) badges.push('Host');
        if (p.id === state.myPlayerId) badges.push('Anda');
        if (p.isBot) badges.push('Bot AI');
        const avHtml = p.avatarUrl
          ? `<img src="${escapeHtml(p.avatarUrl)}" alt="">`
          : escapeHtml(p.avatarEmoji || '😎');
        const kickHtml = (isHost && p.id !== state.hostId)
          ? `<button type="button" class="kick-btn" data-id="${p.id}" title="Hapus ${escapeHtml(p.name)} dari room">✕</button>`
          : '';
        return `
          <li class="player-item">
            <div class="player-left">
              <span class="avatar-circle avatar-sm" style="border-color:${COLOR_HEX[p.color]}">${avHtml}</span>
              <strong>${escapeHtml(p.name)}</strong>
            </div>
            <div class="player-right">
              <span class="tag">${badges.join(' • ') || p.label}</span>
              ${kickHtml}
            </div>
          </li>
        `;
      }).join('');
      if (isHost) {
        el.lobbyPlayers.querySelectorAll('.kick-btn').forEach((btn) => {
          btn.addEventListener('click', () => handleLobbyAction('kick_player', { targetId: Number(btn.dataset.id) }));
        });
      }

      el.hostControls.classList.toggle('hidden', !isHost);
      el.guestWait.classList.toggle('hidden', isHost);

      if (isHost) {
        const hasBot = state.players.some((p) => p.isBot);
        el.btnAddBot.disabled = state.players.length >= state.maxPlayers;
        el.btnRemoveBot.disabled = !hasBot;
        el.btnStart.disabled = state.players.length < 2;
      }
      return;
    }

    ensureBoard(state);
    el.viewHome.classList.add('hidden');
    el.viewLobby.classList.add('hidden');
    el.appFooter.classList.add('hidden');
    el.viewGame.classList.remove('hidden');

    const activePlayer = state.players[state.turnIndex];
    const totalTokens = state.tokenCount || 4;
    const goalProg = state.goalProgress || 56;

    el.playersBar.innerHTML = state.players.map((p) => {
      const finishedCount = p.tokens.filter((t) => t === goalProg).length;
      const isActive = state.phase === 'playing' && activePlayer && activePlayer.id === p.id;
      const meMark = p.id === state.myPlayerId ? ' ★' : '';
      const avHtml = p.avatarUrl
        ? `<img src="${escapeHtml(p.avatarUrl)}" alt="">`
        : escapeHtml(p.avatarEmoji || '😎');
      const maxH = p.maxHearts || 4;
      const curH = typeof p.hearts === 'number' ? p.hearts : maxH;
      const heartsStr = p.isBot ? '' : ('❤️'.repeat(curH) + '🤍'.repeat(Math.max(0, maxH - curH)));
      const pct = typeof p.progressPct === 'number' ? p.progressPct : 0;
      const statusText = p.isAfk
        ? `<span class="afk-badge">AFK • ${pct}%</span>`
        : (p.finished ? `Juara #${p.rank}` : `Gol: ${finishedCount}/${totalTokens} (${pct}%)`);
      return `
        <div class="p-chip c-${p.color} ${isActive ? 'active' : ''} ${p.isAfk ? 'is-afk' : ''}">
          <div class="p-chip-head">
            <span class="p-chip-av" style="border:1.5px solid ${COLOR_HEX[p.color]}">${avHtml}</span>
            <span class="p-chip-name" style="color:${COLOR_HEX[p.color]}">${escapeHtml(p.name)}${meMark}</span>
          </div>
          <span class="p-chip-sub">${statusText}</span>
          ${heartsStr ? `<span class="p-chip-hearts">${heartsStr}</span>` : ''}
        </div>
      `;
    }).join('');

    el.eventBanner.textContent = state.lastEvent || '';

    const rollInfo = state.lastRoll;
    const rollPlayer = rollInfo
      ? state.players.find((p) => p.id === rollInfo.playerId)
      : null;
    const dockPlayer = (state.turnPhase === 'move' && rollPlayer) ? rollPlayer : (activePlayer || rollPlayer);
    if (dockPlayer) {
      renderAvatarNode(el.rollerAvatar, dockPlayer, COLOR_HEX[dockPlayer.color]);
      el.rollerAvatar.title = dockPlayer.name;
    }

    const rollColor = rollInfo && COLOR_HEX[rollInfo.color] ? COLOR_HEX[rollInfo.color] : '#94a3b8';
    const rollSeq = rollInfo ? rollInfo.rollSeq : 0;

    if (!diceAnimating) {
      if (rollSeq > lastSeenRollSeq && isNewVersion && lastVersion !== -1) {
        lastSeenRollSeq = rollSeq;
        animateDiceTumble(rollInfo.value, rollColor, 440);
      } else {
        lastSeenRollSeq = Math.max(lastSeenRollSeq, rollSeq);
        if (rollInfo) {
          renderDiceFace(rollInfo.value, rollColor);
        } else {
          renderDiceFace(null);
        }
      }
    }

    const isMyTurn = state.phase === 'playing' &&
      activePlayer &&
      activePlayer.id === state.myPlayerId;

    if (state.phase === 'playing' && activePlayer) {
      el.turnLabel.textContent = isMyTurn ? 'Giliran Anda!' : `Giliran ${activePlayer.name}`;
      if (isMyTurn) {
        el.turnHint.textContent = state.turnPhase === 'roll'
          ? 'Tekan tombol Lempar Dadu'
          : 'Ketuk pion yang berkedip di papan';
      } else {
        el.turnHint.textContent = activePlayer.isBot ? 'Bot sedang berpikir...' : 'Menunggu pemain lain...';
      }
    } else {
      el.turnLabel.textContent = 'Game Selesai';
      el.turnHint.textContent = 'Lihat hasil akhir';
    }

    const myPlayer = state.players.find((p) => p.id === state.myPlayerId);
    el.btnUnafk.classList.toggle('hidden', !(state.phase === 'playing' && myPlayer && myPlayer.isAfk && myPlayer.hearts > 0));
    if (state.phase === 'playing' && myPlayer && myPlayer.isAfk && myPlayer.hearts <= 0) {
      el.turnHint.textContent = 'Nyawa ❤️ Anda sudah habis (AFK)';
    }

    el.btnRoll.disabled = !(isMyTurn && state.turnPhase === 'roll' && !busyAction);
    renderTokens(state);

    // Sinkronisasi countdown 20 detik
    if (state.phase === 'playing' && typeof state.turnRemainingMs === 'number') {
      timerTotalMs = (state.turnTimeoutSec || 20) * 1000;
      const serverDeadline = performance.now() + state.turnRemainingMs;
      const turnSig = `${state.turnIndex}:${state.turnPhase}`;
      const deadlineJumped = timerDeadlineClient === null || Math.abs(serverDeadline - timerDeadlineClient) > 750;
      if (turnSig !== lastTurnSig || deadlineJumped) {
        lastTurnSig = turnSig;
        turnEpoch++;
        Sound.stopRemind();
      }
      if (isNewVersion || deadlineJumped) {
        timerDeadlineClient = serverDeadline;
        lastTimerBeepSec = null;
        timeoutSyncSent = false;
      }
      startUiTimer();
    } else {
      timerDeadlineClient = null;
      lastTimerBeepSec = null;
      lastTurnSig = '';
      Sound.stopRemind();
      updateTimerUI();
    }

    renderChat(state, wasFirstSync);

    if (state.phase === 'finished') {
      const sorted = [...state.players].sort((a, b) => (a.rank || 99) - (b.rank || 99));
      el.winnerList.innerHTML = sorted.map((p) => {
        const pct = typeof p.progressPct === 'number' ? p.progressPct : 0;
        const badge = p.isAfk
          ? `AFK (${pct}%)`
          : (p.rank === 1 ? '🥇 Juara' : `${pct}% • Selesai`);
        return `
        <li>
          <span>#${p.rank || '-'} <strong style="color:${COLOR_HEX[p.color]}">${escapeHtml(p.name)}</strong></span>
          <span>${badge}</span>
        </li>
      `;
      }).join('');
      const isHost = state.myPlayerId === state.hostId;
      el.btnRematch.classList.toggle('hidden', !isHost);
      el.modalFinish.classList.remove('hidden');
    } else {
      el.modalFinish.classList.add('hidden');
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(async () => {
      if (!session || busyAction) return;
      try {
        const data = await api('state', { code: session.code, token: session.token });
        renderState(data);
      } catch (err) {
        if (/tidak ditemukan/i.test(err.message)) {
          leaveRoom();
          showError(el.homeError, 'Room sudah tidak aktif atau berakhir.');
        }
      }
    }, POLL_MS);
  }

  function updateTimerUI() {
    if (!roomState || roomState.phase !== 'playing' || timerDeadlineClient === null) {
      el.turnTimer.classList.add('hidden');
      el.turnTimerBarWrap.classList.add('hidden');
      return;
    }

    const leftMs = Math.max(0, timerDeadlineClient - performance.now());
    const leftSec = Math.ceil(leftMs / 1000);
    const pct = Math.max(0, Math.min(100, (leftMs / timerTotalMs) * 100));

    el.turnTimer.classList.remove('hidden');
    el.turnTimerBarWrap.classList.remove('hidden');
    el.turnTimer.textContent = `${leftSec}d`;
    el.turnTimerBar.style.width = `${pct}%`;

    const isDanger = leftSec <= 3;
    const isWarn = leftSec === 4;
    el.turnTimer.classList.toggle('danger', isDanger);
    el.turnTimer.classList.toggle('warn', isWarn);
    el.turnTimerBar.classList.toggle('danger', isDanger);
    el.turnTimerBar.classList.toggle('warn', isWarn);

    const activePlayer = roomState.players[roomState.turnIndex];
    const isMyTurn = activePlayer && !activePlayer.isBot && activePlayer.id === roomState.myPlayerId;
    if (isMyTurn && leftSec <= 10 && leftSec > 0 && lastWarnTurnEpoch !== turnEpoch) {
      lastWarnTurnEpoch = turnEpoch;
      Sound.remind(activePlayer.name, roomState.turnPhase === 'move');
      if (navigator.vibrate) {
        try { navigator.vibrate([120, 70, 120]); } catch {}
      }
    }
    if (isMyTurn && isDanger && leftSec > 0 && leftSec !== lastTimerBeepSec) {
      lastTimerBeepSec = leftSec;
      Sound.tick();
    }

    if (leftMs <= 0 && !timeoutSyncSent && session && !busyAction) {
      timeoutSyncSent = true;
      api('state', { code: session.code, token: session.token })
        .then((data) => renderState(data))
        .catch(() => {});
    }
  }

  function startUiTimer() {
    updateTimerUI();
    if (uiTimer) return;
    uiTimer = setInterval(updateTimerUI, 100);
  }

  function stopUiTimer() {
    if (uiTimer) {
      clearInterval(uiTimer);
      uiTimer = null;
    }
    timerDeadlineClient = null;
    updateTimerUI();
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function leaveRoom() {
    stopPolling();
    stopUiTimer();
    cancelVoiceRecord();
    Sound.stopRemind();
    lastTurnSig = '';
    lastWarnTurnEpoch = 0;
    clearChatToast();
    setChatStatus('');
    el.chatPanel.classList.add('is-collapsed');
    el.chatBackdrop.classList.add('hidden');
    if (voiceAudio) {
      voiceAudio.pause();
      voiceAudio = null;
    }
    saveSession(null);
    roomState = null;
    lastVersion = -1;
    lastSeenRollSeq = 0;
    lastRenderedChatSeq = '';
    lastChatSyncSeq = 0;
    chatUnreadCount = 0;
    el.chatMessages.innerHTML = '<div class="chat-empty">Belum ada obrolan. Sapa teman mabar!</div>';
    el.chatPreview.textContent = 'Belum ada pesan';
    el.chatUnread.classList.add('hidden');
    diceAnimating = false;
    builtKey = null;
    polyGeom = null;
    el.tokensLayer.innerHTML = '';
    tokenElements.clear();
    prevProgressMap.clear();
    animatingTokens.clear();
    el.btnLeave.classList.add('hidden');
    el.roomSubtitle.textContent = 'erzetworks.com/ludo';
    el.viewLobby.classList.add('hidden');
    el.viewGame.classList.add('hidden');
    el.modalLeave.classList.add('hidden');
    el.modalFinish.classList.add('hidden');
    el.viewHome.classList.remove('hidden');
    el.appFooter.classList.remove('hidden');
  }

  async function handleCreate() {
    clearErrors();
    const name = el.inputName.value.trim() || 'Pemain 1';
    const tokenCount = Number(el.selectTokens.value);
    busyAction = true;
    el.btnCreate.disabled = true;
    try {
      const data = await api('create', {
        name,
        tokenCount,
        avatarEmoji: profile.emoji,
        avatarData: profile.photoData
      });
      saveSession({ code: data.code, token: data.token, name });
      renderState(data);
      startPolling();
    } catch (err) {
      showError(el.homeError, err.message);
    } finally {
      busyAction = false;
      el.btnCreate.disabled = false;
    }
  }

  async function handleJoin() {
    clearErrors();
    const name = el.inputName.value.trim() || 'Pemain';
    const code = el.inputCode.value.trim().toUpperCase();
    if (!code) {
      showError(el.homeError, 'Masukkan kode room terlebih dahulu.');
      return;
    }
    busyAction = true;
    el.btnJoin.disabled = true;
    try {
      const existingToken = session && session.code === code ? session.token : null;
      const data = await api('join', {
        code,
        name,
        token: existingToken,
        avatarEmoji: profile.emoji,
        avatarData: profile.photoData
      });
      saveSession({ code: data.code, token: data.token, name });
      renderState(data);
      startPolling();
    } catch (err) {
      showError(el.homeError, err.message);
    } finally {
      busyAction = false;
      el.btnJoin.disabled = false;
    }
  }

  async function handleLobbyAction(action, extra = {}) {
    if (!session || busyAction) return;
    clearErrors();
    busyAction = true;
    try {
      const data = await api(action, { code: session.code, token: session.token, ...extra });
      renderState(data);
    } catch (err) {
      showError(el.lobbyError, err.message);
    } finally {
      busyAction = false;
    }
  }

  async function handleRoll() {
    if (!session || busyAction) return;
    Sound.stopRemind();
    busyAction = true;
    el.btnRoll.disabled = true;

    const myPlayer = roomState && roomState.players.find((p) => p.id === roomState.myPlayerId);
    const myColor = myPlayer ? COLOR_HEX[myPlayer.color] : '#38bdf8';

    // Mulai efek kocok dadu + suara kocokan di layar sambil menunggu respon server (minimal 460ms)
    diceAnimating = true;
    Sound.shake();
    let keepRolling = true;
    const tumbleLoop = () => {
      if (!keepRolling) return;
      const fake = Math.floor(Math.random() * 6) + 1;
      renderDiceFace(fake, myColor);
      el.diceBox.classList.add('rolling');
      el.diceBadge.classList.add('hidden');
      setTimeout(tumbleLoop, 75);
    };
    tumbleLoop();

    try {
      const [data] = await Promise.all([
        api('roll', { code: session.code, token: session.token }),
        new Promise((r) => setTimeout(r, 460))
      ]);
      keepRolling = false;
      diceAnimating = false;
      if (data.lastRoll) {
        lastSeenRollSeq = data.lastRoll.rollSeq;
      }
      renderState(data);
      if (data.lastRoll) {
        renderDiceFace(data.lastRoll.value, COLOR_HEX[data.lastRoll.color] || myColor);
        el.diceBox.classList.add('landed');
        Sound.land(data.lastRoll.value === 6);
        setTimeout(() => el.diceBox.classList.remove('landed'), 300);
      }
    } catch (err) {
      keepRolling = false;
      diceAnimating = false;
      el.eventBanner.textContent = err.message;
      if (roomState) renderState(roomState);
    } finally {
      busyAction = false;
      if (roomState) renderState(roomState);
    }
  }

  function renderChat(state, isFirstSync) {
    const list = Array.isArray(state.chat) ? state.chat : [];
    const latestSeq = list.length ? list[list.length - 1].seq : 0;
    const chatSig = list.length ? `${list[0].seq}:${latestSeq}:${list.length}` : 'empty';

    if (chatSig !== lastRenderedChatSeq) {
      lastRenderedChatSeq = chatSig;
      if (list.length === 0) {
        el.chatMessages.innerHTML = '<div class="chat-empty">Belum ada obrolan. Sapa teman mabar!</div>';
        el.chatPreview.textContent = 'Belum ada pesan';
      } else {
        el.chatMessages.innerHTML = list.map((m) => {
          const contentHtml = m.voiceUrl
            ? `<button type="button" class="voice-play-btn" data-url="${escapeHtml(m.voiceUrl)}" data-dur="${m.duration || 1}">▶ 🎤 ${m.duration || 1}d</button>`
            : `<span>${escapeHtml(m.text)}</span>`;
          return `
          <div class="chat-msg">
            <span class="chat-msg-author" style="color:${COLOR_HEX[m.color] || '#6ee7b7'}">${escapeHtml(m.name)}:</span>
            ${contentHtml}
          </div>
        `;
        }).join('');
        el.chatMessages.querySelectorAll('.voice-play-btn').forEach((btn) => {
          btn.addEventListener('click', () => playVoiceNote(btn));
        });
        el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
        const last = list[list.length - 1];
        el.chatPreview.textContent = last.voiceUrl
          ? `${last.name}: 🎤 Pesan suara (${last.duration || 1}d)`
          : `${last.name}: ${last.text}`;
      }
    }

    if (latestSeq > lastChatSyncSeq) {
      const incoming = list.filter((m) => m.seq > lastChatSyncSeq && m.playerId !== state.myPlayerId);
      lastChatSyncSeq = latestSeq;
      if (!isFirstSync && incoming.length > 0) {
        Sound.chat();
        if (window.innerWidth < 880 && el.chatPanel.classList.contains('is-collapsed')) {
          chatUnreadCount += incoming.length;
          el.chatUnread.textContent = String(chatUnreadCount);
          el.chatUnread.classList.remove('hidden');
          showChatToast(incoming[incoming.length - 1]);
        }
      }
    }
  }

  let chatToastTimer = null;

  function clearChatToast() {
    if (chatToastTimer) {
      clearTimeout(chatToastTimer);
      chatToastTimer = null;
    }
    el.chatToast.classList.add('hidden');
    el.chatToast.innerHTML = '';
  }

  function showChatToast(msg) {
    if (!msg) return;
    clearChatToast();
    const author = `<strong style="color:${COLOR_HEX[msg.color] || '#6ee7b7'}">${escapeHtml(msg.name)}:</strong>`;
    if (msg.voiceUrl) {
      const dur = msg.duration || 1;
      el.chatToast.innerHTML = `<span class="chat-toast-text">${author} Pesan suara</span><button type="button" class="voice-play-btn" data-url="${escapeHtml(msg.voiceUrl)}" data-dur="${dur}">▶ 🎤 ${dur}d</button>`;
      const playBtn = el.chatToast.querySelector('.voice-play-btn');
      if (playBtn) {
        playBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (chatToastTimer) clearTimeout(chatToastTimer);
          chatToastTimer = setTimeout(clearChatToast, (Number(dur) + 2) * 1000);
          playVoiceNote(playBtn);
        });
      }
    } else {
      el.chatToast.innerHTML = `<span class="chat-toast-text">${author} ${escapeHtml(msg.text)}</span>`;
    }
    el.chatToast.classList.remove('hidden');
    chatToastTimer = setTimeout(clearChatToast, msg.voiceUrl ? 7000 : 4200);
  }

  function setMobileChatOpen(open) {
    if (window.innerWidth >= 880) return;
    el.chatPanel.classList.toggle('is-collapsed', !open);
    el.chatBackdrop.classList.toggle('hidden', !open);
    if (open) {
      clearChatToast();
      chatUnreadCount = 0;
      el.chatUnread.classList.add('hidden');
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    }
  }

  let voiceRecorder = null;
  let voiceStream = null;
  let voiceChunks = [];
  let voiceRecTimer = null;
  let voiceRecStartedAt = 0;
  let voiceCancelFlag = false;
  let voiceAudio = null;
  let activeVoiceBtn = null;
  let pendingVoice = null;

  function setChatStatus(msg, isError = true) {
    if (!msg) {
      el.chatStatus.textContent = '';
      el.chatStatus.classList.add('hidden');
      el.chatStatus.classList.remove('is-info');
      return;
    }
    el.chatStatus.textContent = msg;
    el.chatStatus.classList.toggle('is-info', !isError);
    el.chatStatus.classList.remove('hidden');
  }

  function playVoiceNote(btn) {
    const url = btn.dataset.url;
    const dur = btn.dataset.dur || '1';
    if (!url) return;

    if (voiceAudio && activeVoiceBtn === btn && !voiceAudio.paused) {
      voiceAudio.pause();
      voiceAudio.currentTime = 0;
      btn.classList.remove('playing');
      btn.textContent = `▶ 🎤 ${dur}d`;
      activeVoiceBtn = null;
      return;
    }

    if (voiceAudio) {
      voiceAudio.pause();
      if (activeVoiceBtn) {
        activeVoiceBtn.classList.remove('playing');
        activeVoiceBtn.textContent = `▶ 🎤 ${activeVoiceBtn.dataset.dur || '1'}d`;
      }
    }

    const audio = new Audio(url);
    voiceAudio = audio;
    activeVoiceBtn = btn;
    btn.classList.add('playing');
    btn.textContent = `⏹ 🔊 ${dur}d`;

    const resetBtn = () => {
      btn.classList.remove('playing');
      btn.textContent = `▶ 🎤 ${dur}d`;
      if (activeVoiceBtn === btn) activeVoiceBtn = null;
    };
    audio.addEventListener('ended', resetBtn);
    audio.addEventListener('error', () => {
      resetBtn();
      const msg = 'Pesan suara tidak didukung oleh browser perangkat ini.';
      el.eventBanner.textContent = msg;
      setChatStatus(msg);
    });
    audio.play().catch(resetBtn);
  }

  function pickVoiceMime() {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
    const candidates = [
      'audio/mp4;codecs=mp4a.40.2',
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4'
    ];
    return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  }

  function cleanupMicStream() {
    if (voiceRecTimer) {
      clearInterval(voiceRecTimer);
      voiceRecTimer = null;
    }
    if (voiceStream) {
      voiceStream.getTracks().forEach((t) => t.stop());
      voiceStream = null;
    }
    el.btnVoice.classList.remove('recording');
    el.btnVoice.textContent = '🎤';
    el.btnChatSend.disabled = false;
  }

  function clearPendingVoice() {
    setChatStatus('');
    if (voiceAudio && activeVoiceBtn === el.btnVoicePreview) {
      voiceAudio.pause();
      voiceAudio.currentTime = 0;
      activeVoiceBtn = null;
    }
    if (pendingVoice) {
      URL.revokeObjectURL(pendingVoice.objectUrl);
      pendingVoice = null;
    }
    el.btnVoicePreview.classList.remove('playing');
    el.btnVoicePreview.dataset.url = '';
    el.btnVoicePreview.dataset.dur = '1';
    el.btnVoicePreview.textContent = '▶ 🎤 1d';
    el.voiceDraft.classList.add('hidden');
    el.chatForm.classList.remove('has-voice-draft');
    el.chatInput.classList.remove('hidden');
    el.btnVoice.classList.remove('hidden');
  }

  function setPendingVoice(blob, mime, durationSec) {
    clearPendingVoice();
    const objectUrl = URL.createObjectURL(blob);
    pendingVoice = { blob, mime, durationSec, objectUrl };
    el.btnVoicePreview.dataset.url = objectUrl;
    el.btnVoicePreview.dataset.dur = String(durationSec);
    el.btnVoicePreview.textContent = `▶ 🎤 ${durationSec}d`;
    el.chatInput.classList.add('hidden');
    el.btnVoice.classList.add('hidden');
    el.voiceDraft.classList.remove('hidden');
    el.chatForm.classList.add('has-voice-draft');
  }

  function cancelVoiceRecord() {
    voiceCancelFlag = true;
    if (voiceRecorder && voiceRecorder.state !== 'inactive') {
      try { voiceRecorder.stop(); } catch {}
    }
    cleanupMicStream();
    clearPendingVoice();
    voiceRecorder = null;
    voiceChunks = [];
  }

  async function uploadVoiceBlob(blob, mime, durationSec) {
    if (!session || chatSending) return false;
    chatSending = true;
    el.btnVoice.disabled = true;
    el.btnVoiceDiscard.disabled = true;
    el.btnChatSend.disabled = true;
    setChatStatus('Mengirim suara...', false);
    try {
      const m = (mime || blob.type || '').toLowerCase();
      const ext = m.includes('ogg') ? 'ogg' : ((m.includes('mp4') || m.includes('m4a') || m.includes('aac')) ? 'mp4' : 'webm');
      const fd = new FormData();
      fd.append('action', 'voice_chat');
      fd.append('code', session.code);
      fd.append('token', session.token);
      fd.append('duration', String(durationSec));
      fd.append('mime', mime || blob.type || 'audio/webm');
      fd.append('audio', blob, `voice.${ext}`);

      const res = await fetch(API_URL, { method: 'POST', body: fd });
      const raw = await res.text();
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Respon server tidak valid (HTTP ${res.status}).`);
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Gagal mengirim pesan suara (HTTP ${res.status}).`);
      }
      setChatStatus('');
      renderState(data);
      return true;
    } catch (err) {
      el.eventBanner.textContent = err.message;
      setChatStatus(err.message);
      return false;
    } finally {
      chatSending = false;
      el.btnVoice.disabled = false;
      el.btnVoiceDiscard.disabled = false;
      el.btnChatSend.disabled = false;
    }
  }

  async function toggleVoiceRecord() {
    if (!session) return;
    setChatStatus('');

    // Jika sedang merekam -> hentikan dan siapkan pratinjau sebelum kirim
    if (voiceRecorder && voiceRecorder.state === 'recording') {
      voiceRecorder.stop();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      const msg = 'Browser ini belum mendukung rekam mikrofon (pastikan memakai HTTPS).';
      el.eventBanner.textContent = msg;
      setChatStatus(msg);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStream = stream;
      voiceChunks = [];
      voiceCancelFlag = false;

      const mime = pickVoiceMime();
      let rec;
      try {
        const opts = { audioBitsPerSecond: 24000 };
        if (mime) opts.mimeType = mime;
        rec = new MediaRecorder(stream, opts);
      } catch {
        rec = new MediaRecorder(stream);
      }
      voiceRecorder = rec;
      voiceRecStartedAt = performance.now();

      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) voiceChunks.push(e.data);
      };

      rec.onerror = () => {
        cleanupMicStream();
        voiceRecorder = null;
        voiceChunks = [];
        setChatStatus('Perekaman mikrofon gagal di perangkat ini.');
      };

      rec.onstop = () => {
        const elapsedSec = Math.max(1, Math.min(10, Math.round((performance.now() - voiceRecStartedAt) / 1000)));
        const usedMime = rec.mimeType || mime || 'audio/webm';
        const chunks = voiceChunks.slice();
        cleanupMicStream();
        voiceRecorder = null;
        voiceChunks = [];

        if (voiceCancelFlag) return;
        const blob = new Blob(chunks, { type: usedMime });
        if (chunks.length === 0 || blob.size < 64) {
          setChatStatus('Rekaman suara kosong. Coba rekam lagi minimal 1 detik.');
          return;
        }
        setPendingVoice(blob, usedMime, elapsedSec);
      };

      el.btnVoice.classList.add('recording');
      el.btnVoice.textContent = '⏹ 0d';
      el.btnChatSend.disabled = true;
      rec.start();

      voiceRecTimer = setInterval(() => {
        const sec = Math.floor((performance.now() - voiceRecStartedAt) / 1000);
        el.btnVoice.textContent = `⏹ ${Math.min(10, sec)}d`;
        if (sec >= 10 && rec.state === 'recording') {
          rec.stop();
        }
      }, 250);
    } catch (err) {
      cleanupMicStream();
      let msg = 'Izin mikrofon ditolak atau tidak tersedia.';
      if (err && err.name === 'NotAllowedError') {
        msg = 'Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan browser.';
      } else if (err && err.name === 'NotFoundError') {
        msg = 'Mikrofon tidak ditemukan di perangkat ini.';
      } else if (err && err.name === 'NotReadableError') {
        msg = 'Mikrofon sedang dipakai aplikasi lain.';
      }
      el.eventBanner.textContent = msg;
      setChatStatus(msg);
    }
  }

  async function sendChatMessage(rawText) {
    if (!session || chatSending) return;
    const text = String(rawText || '').trim();
    if (!text) return;
    chatSending = true;
    el.btnChatSend.disabled = true;
    try {
      const data = await api('chat', {
        code: session.code,
        token: session.token,
        text
      });
      renderState(data);
    } catch (err) {
      el.eventBanner.textContent = err.message;
    } finally {
      chatSending = false;
      el.btnChatSend.disabled = false;
    }
  }

  async function handleTokenClick(tokenIndex) {
    if (!session || busyAction) return;
    Sound.stopRemind();
    busyAction = true;
    try {
      const data = await api('move', {
        code: session.code,
        token: session.token,
        tokenIndex
      });
      renderState(data);
    } catch (err) {
      el.eventBanner.textContent = err.message;
    } finally {
      busyAction = false;
      if (roomState) renderState(roomState);
    }
  }

  async function handleConfirmLeave() {
    el.btnConfirmLeave.disabled = true;
    try {
      if (session && roomState && roomState.phase === 'lobby') {
        await api('leave', { code: session.code, token: session.token });
      }
    } catch {
      // Tetap keluar di sisi klien meski server gagal dijangkau
    } finally {
      el.btnConfirmLeave.disabled = false;
      leaveRoom();
    }
  }

  el.btnSound.addEventListener('click', () => Sound.toggle());
  el.btnLeave.addEventListener('click', () => el.modalLeave.classList.remove('hidden'));
  el.btnCancelLeave.addEventListener('click', () => el.modalLeave.classList.add('hidden'));
  el.btnConfirmLeave.addEventListener('click', handleConfirmLeave);

  el.emojiChoices.querySelectorAll('.emoji-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      saveProfile({ emoji: btn.dataset.emoji, photoData: null });
      renderProfilePicker();
    });
  });

  el.btnUploadPhoto.addEventListener('click', () => el.inputAvatarFile.click());
  el.btnClearPhoto.addEventListener('click', () => {
    saveProfile({ ...profile, photoData: null });
    el.inputAvatarFile.value = '';
    renderProfilePicker();
  });

  el.inputAvatarFile.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    clearErrors();
    try {
      const compressed = await compressImageToDataUrl(file);
      saveProfile({ ...profile, photoData: compressed });
      renderProfilePicker();
    } catch (err) {
      showError(el.homeError, err.message);
    }
  });
  el.btnFinishLeave.addEventListener('click', leaveRoom);
  el.btnCreate.addEventListener('click', handleCreate);
  el.btnJoin.addEventListener('click', handleJoin);
  el.btnAddBot.addEventListener('click', () => handleLobbyAction('add_bot'));
  el.btnRemoveBot.addEventListener('click', () => handleLobbyAction('remove_bot'));
  el.btnStart.addEventListener('click', () => handleLobbyAction('start'));
  el.btnRematch.addEventListener('click', () => handleLobbyAction('rematch'));
  el.btnRoll.addEventListener('click', handleRoll);

  el.btnChatToggle.addEventListener('click', () => {
    if (window.innerWidth >= 880) return;
    setMobileChatOpen(el.chatPanel.classList.contains('is-collapsed'));
  });
  el.chatBackdrop.addEventListener('click', () => setMobileChatOpen(false));
  el.chatToast.addEventListener('click', () => setMobileChatOpen(true));

  el.chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pendingVoice) {
      const ok = await uploadVoiceBlob(pendingVoice.blob, pendingVoice.mime, pendingVoice.durationSec);
      if (ok) clearPendingVoice();
      return;
    }
    const val = el.chatInput.value;
    if (!val.trim()) return;
    el.chatInput.value = '';
    await sendChatMessage(val);
  });

  el.btnVoice.addEventListener('click', toggleVoiceRecord);
  el.btnVoicePreview.addEventListener('click', () => playVoiceNote(el.btnVoicePreview));
  el.btnVoiceDiscard.addEventListener('click', clearPendingVoice);

  el.chatPanel.querySelectorAll('.chat-chip').forEach((btn) => {
    btn.addEventListener('click', () => sendChatMessage(btn.dataset.msg));
  });

  el.btnUnafk.addEventListener('click', async () => {
    if (!session || busyAction) return;
    busyAction = true;
    try {
      const data = await api('unafk', { code: session.code, token: session.token });
      renderState(data);
    } catch (err) {
      el.eventBanner.textContent = err.message;
    } finally {
      busyAction = false;
    }
  });

  el.btnCopyLink.addEventListener('click', async () => {
    if (!roomState) return;
    const url = `${location.origin}${location.pathname}?room=${roomState.code}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const tmp = document.createElement('input');
      tmp.value = url;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand('copy');
      tmp.remove();
    }
    el.copyFeedback.classList.remove('hidden');
    setTimeout(() => el.copyFeedback.classList.add('hidden'), 2500);
  });

  function setupSplash() {
    if (!el.splashScreen) return null;
    let timer = null;
    let started = false;
    const hide = () => {
      if (timer) clearInterval(timer);
      el.splashScreen.classList.add('fade-out');
    };

    const startLoading = () => {
      if (started) return;
      started = true;
      Sound.move();
      el.btnSplashGo.classList.add('hidden');
      el.splashProgress.classList.remove('hidden');

      let pct = 0;
      timer = setInterval(() => {
        pct = Math.min(100, pct + 10);
        el.splashBar.style.width = `${pct}%`;
        el.splashText.textContent = `Sedang memuat arena... ${pct}%`;
        if (pct >= 100) {
          clearInterval(timer);
          setTimeout(hide, 180);
        }
      }, 75);
    };

    el.btnSplashGo.addEventListener('click', startLoading);
    return hide;
  }

  (async function init() {
    renderProfilePicker();
    const hideSplash = setupSplash();

    const params = new URLSearchParams(location.search);
    const roomParam = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (roomParam) el.inputCode.value = roomParam;
    if (session && session.name) el.inputName.value = session.name;

    if (session && session.code && session.token && (!roomParam || roomParam === session.code)) {
      try {
        const data = await api('state', { code: session.code, token: session.token });
        if (data.myPlayerId !== null) {
          if (data.phase === 'playing' && hideSplash) hideSplash();
          renderState(data);
          startPolling();
        }
      } catch {
        saveSession(null);
      }
    }
  })();
})();
