const SESSION_KEY = 'chat_familia_session_v1';
const HISTORY_KEY = 'chat_familia_history_v1';
const THEME_KEY = 'pombo_theme_v1';
const ACCENT_KEY = 'pombo_accent_v1';
const POLL_FAST_MS = 3000;
const POLL_MEDIUM_MS = 10000;
const POLL_SLOW_MS = 30000;

const ACCENTS = [
  { id: 'indigo', name: 'Índigo', hex: '#6366f1', dark: '#4f46e5', soft: 'rgba(99, 102, 241, 0.16)', glow: 'rgba(99, 102, 241, 0.28)' },
  { id: 'emerald', name: 'Esmeralda', hex: '#10b981', dark: '#059669', soft: 'rgba(16, 185, 129, 0.16)', glow: 'rgba(16, 185, 129, 0.28)' },
  { id: 'rose', name: 'Coral', hex: '#f43f5e', dark: '#e11d48', soft: 'rgba(244, 63, 94, 0.16)', glow: 'rgba(244, 63, 94, 0.28)' },
  { id: 'sky', name: 'Oceano', hex: '#0ea5e9', dark: '#0284c7', soft: 'rgba(14, 165, 233, 0.16)', glow: 'rgba(14, 165, 233, 0.28)' },
  { id: 'amber', name: 'Âmbar', hex: '#f59e0b', dark: '#d97706', soft: 'rgba(245, 158, 11, 0.16)', glow: 'rgba(245, 158, 11, 0.28)' },
  { id: 'violet', name: 'Violeta', hex: '#8b5cf6', dark: '#7c3aed', soft: 'rgba(139, 92, 246, 0.16)', glow: 'rgba(139, 92, 246, 0.28)' },
];

const appearancePopover = document.getElementById('appearance-popover');
const loginAppearanceBtn = document.getElementById('login-appearance-btn');
const chatAppearanceBtn = document.getElementById('chat-appearance-btn');
const themeOpts = document.querySelectorAll('.theme-opt');
const colorSwatches = document.getElementById('color-swatches');
const metaThemeColor = document.getElementById('meta-theme-color');
const faviconLink = document.getElementById('favicon-link');
const installBanner = document.getElementById('install-banner');
const installSubtitle = document.getElementById('install-subtitle');
const installBtn = document.getElementById('install-btn');
const installClose = document.getElementById('install-close');

let deferredInstallPrompt = null;

const loginScreen = document.getElementById('login-screen');
const chatScreen = document.getElementById('chat-screen');
const roleCards = document.querySelectorAll('.role-card');
const loginForm = document.getElementById('login-form');
const pinInput = document.getElementById('pin-input');
const loginError = document.getElementById('login-error');
const loginBtn = document.getElementById('login-btn');

const chatStatus = document.getElementById('chat-status');
const currentUserBadge = document.getElementById('current-user-badge');
const logoutBtn = document.getElementById('logout-btn');
const messagesContainer = document.getElementById('messages-container');

const composer = document.getElementById('composer');
const messageInput = document.getElementById('message-input');
const sendBtn = document.getElementById('send-btn');
const emojiBtn = document.getElementById('emoji-btn');
const emojiPicker = document.getElementById('emoji-picker');

const QUICK_EMOJIS = [
  '😊', '❤️', '👍', '😂', '😍', '🙏', '😘', '🥰',
  '😢', '😅', '👏', '🎉', '🤗', '😴', '☀️', '🌹',
];

let selectedRole = 'Mãe';
let session = null; // { role, pin }
let messages = [];
let otherLastReadAt = 0;
let renderedIds = new Set();
let lastDateLabel = '';
let pollTimer = null;
let lastActivityAt = Date.now();
let unreadCount = 0;
let currentAccentHex = '#8b5cf6';
let audioCtx = null;

function unlockAudio() {
  try {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  } catch {
    // Ignora se navegador bloquear
  }
}

document.addEventListener('pointerdown', unlockAudio, { once: true });
document.addEventListener('keydown', unlockAudio, { once: true });

function playPopSound() {
  try {
    unlockAudio();
    if (!audioCtx || audioCtx.state !== 'running') return;

    const now = audioCtx.currentTime;
    const notes = [
      { freq: 660, start: 0, dur: 0.09 },
      { freq: 880, start: 0.09, dur: 0.14 },
    ];

    for (const note of notes) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.11, now + note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur);
    }
  } catch {
    // Ignora bloqueio de autoplay
  }
}

function updateTitle() {
  document.title = unreadCount > 0 ? `(${unreadCount}) Pombo` : 'Pombo • Chat da Família';
  updateFavicon(currentAccentHex, unreadCount);
}

function showBrowserNotification(msg) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(`Pombo • ${msg.sender}`, {
      body: msg.text,
      tag: 'pombo-msg',
      renotify: true,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Ignora em navegadores sem suporte a Notification constructor
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    unreadCount = 0;
    updateTitle();
    if (session) {
      markActiveAndPollNow();
    }
  }
});

window.addEventListener('focus', () => {
  if (unreadCount > 0) {
    unreadCount = 0;
    updateTitle();
  }
});

function formatTime(ms) {
  return new Date(ms).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateLabel(ms) {
  const date = new Date(ms);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(date, today)) return 'Hoje';
  if (sameDay(date, yesterday)) return 'Ontem';
  return date.toLocaleDateString('pt-BR');
}

function saveLocalHistory() {
  try {
    const trimmed = messages.slice(-150);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignora quota cheia
  }
}

function loadLocalHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function appendMessage(msg, shouldScroll = true) {
  if (!msg || !msg.id || renderedIds.has(msg.id)) return false;
  renderedIds.add(msg.id);

  const emptyEl = messagesContainer.querySelector('.empty-state');
  if (emptyEl) emptyEl.remove();

  const dateLabel = formatDateLabel(msg.createdAt);
  if (dateLabel !== lastDateLabel) {
    lastDateLabel = dateLabel;
    const divider = document.createElement('div');
    divider.className = 'date-divider';
    divider.textContent = dateLabel;
    messagesContainer.appendChild(divider);
  }

  const isMine = msg.sender === session?.role;
  const row = document.createElement('div');
  row.className = `message-row ${isMine ? 'sent' : 'received'}`;

  const bubble = document.createElement('div');
  bubble.className = 'bubble';

  if (!isMine) {
    const senderEl = document.createElement('div');
    senderEl.className = 'sender-name';
    senderEl.textContent = msg.sender;
    bubble.appendChild(senderEl);
  }

  const textEl = document.createElement('div');
  textEl.className = 'message-text';
  textEl.textContent = msg.text;
  bubble.appendChild(textEl);

  const meta = document.createElement('div');
  meta.className = 'message-meta';
  const timeEl = document.createElement('span');
  timeEl.className = 'message-time';
  timeEl.textContent = formatTime(msg.createdAt);
  meta.appendChild(timeEl);

  if (isMine) {
    const ticksEl = document.createElement('span');
    const isRead = otherLastReadAt >= msg.createdAt;
    ticksEl.className = `msg-ticks${isRead ? ' read' : ''}`;
    ticksEl.dataset.createdAt = String(msg.createdAt);
    ticksEl.textContent = isRead ? '✓✓' : '✓';
    ticksEl.title = isRead ? 'Visualizado' : 'Enviado';
    meta.appendChild(ticksEl);
  }

  bubble.appendChild(meta);

  row.appendChild(bubble);
  messagesContainer.appendChild(row);

  if (shouldScroll) {
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }
  return true;
}

function renderAllMessages() {
  messagesContainer.innerHTML = '';
  renderedIds = new Set();
  lastDateLabel = '';

  if (messages.length === 0) {
    messagesContainer.innerHTML =
      '<div class="empty-state">Nenhuma mensagem ainda. Mande um oi! 👋</div>';
    return;
  }

  for (const msg of messages) {
    appendMessage(msg, false);
  }
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function mergeMessages(incoming, notify = false) {
  let added = 0;
  let receivedFromOther = false;
  const existingIds = new Set(messages.map((m) => m.id));

  for (const msg of incoming) {
    if (!existingIds.has(msg.id)) {
      messages.push(msg);
      existingIds.add(msg.id);
      added += 1;
      if (msg.sender !== session?.role) {
        receivedFromOther = true;
      }
    }
  }

  if (added === 0) return;

  lastActivityAt = Date.now();
  messages.sort((a, b) => a.createdAt - b.createdAt);
  saveLocalHistory();

  // Se chegaram fora de ordem, re-renderiza; caso contrário, apenas anexa
  const lastRendered = messages[messages.length - 1 - added];
  const needsFullRender =
    !lastRendered || incoming.some((m) => m.createdAt < lastRendered.createdAt);

  if (needsFullRender) {
    renderAllMessages();
  } else {
    for (const msg of messages.slice(-added)) {
      appendMessage(msg, true);
    }
  }

  if (notify && receivedFromOther) {
    playPopSound();
    if (document.hidden || !document.hasFocus()) {
      unreadCount += 1;
      updateTitle();
      const latestOther = [...incoming].reverse().find((m) => m.sender !== session?.role);
      if (latestOther) showBrowserNotification(latestOther);
    }
  }
}

function showLogin(errorMsg = '') {
  session = null;
  localStorage.removeItem(SESSION_KEY);
  clearTimeout(pollTimer);
  pollTimer = null;
  chatScreen.hidden = true;
  loginScreen.hidden = false;

  if (errorMsg) {
    loginError.textContent = errorMsg;
    loginError.hidden = false;
  } else {
    loginError.hidden = true;
  }
}

function updateReadTicks(newOtherLastReadAt) {
  if (typeof newOtherLastReadAt !== 'number' || newOtherLastReadAt <= otherLastReadAt) return;
  otherLastReadAt = newOtherLastReadAt;
  const ticks = messagesContainer.querySelectorAll('.msg-ticks:not(.read)');
  ticks.forEach((el) => {
    const ts = Number(el.dataset.createdAt || 0);
    if (ts > 0 && otherLastReadAt >= ts) {
      el.classList.add('read');
      el.textContent = '✓✓';
      el.title = 'Visualizado';
    }
  });
}

async function fetchNewMessages(notify = true) {
  if (!session) return;
  const lastTs = messages.length > 0 ? messages[messages.length - 1].createdAt : 0;
  const seenParam = document.hidden ? '' : '&seen=1';

  try {
    const res = await fetch(`/api/messages?since=${lastTs}${seenParam}`, {
      headers: {
        'x-chat-role': encodeURIComponent(session.role),
        'x-chat-pin': session.pin,
      },
    });

    if (res.status === 401) {
      showLogin('Senha inválida ou alterada.');
      return;
    }

    if (!res.ok) {
      chatStatus.textContent = 'Reconectando...';
      return;
    }

    const data = await res.json();
    chatStatus.textContent = 'Conectado';
    if (typeof data.otherLastReadAt === 'number') {
      updateReadTicks(data.otherLastReadAt);
    }
    if (Array.isArray(data.messages) && data.messages.length > 0) {
      mergeMessages(data.messages, notify);
    }
  } catch {
    chatStatus.textContent = 'Sem conexão...';
  }
}

function getNextPollDelay() {
  const idleMs = Date.now() - lastActivityAt;
  if (idleMs < 60 * 1000) return POLL_FAST_MS;
  if (idleMs < 5 * 60 * 1000) return POLL_MEDIUM_MS;
  return POLL_SLOW_MS;
}

function scheduleNextPoll() {
  clearTimeout(pollTimer);
  if (!session) return;
  pollTimer = setTimeout(async () => {
    if (!document.hidden) {
      await fetchNewMessages(true);
    }
    scheduleNextPoll();
  }, getNextPollDelay());
}

function markActiveAndPollNow() {
  lastActivityAt = Date.now();
  fetchNewMessages(true).finally(() => scheduleNextPoll());
}

async function enterChat(savedSession) {
  session = savedSession;
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));

  loginScreen.hidden = true;
  chatScreen.hidden = false;
  currentUserBadge.textContent = session.role;
  chatStatus.textContent = 'Sincronizando...';

  messages = loadLocalHistory();
  renderAllMessages();

  lastActivityAt = Date.now();
  await fetchNewMessages(false);
  scheduleNextPoll();

  messageInput.focus();
}

roleCards.forEach((card) => {
  card.addEventListener('click', () => {
    selectedRole = card.dataset.role;
    roleCards.forEach((c) => {
      const isSelected = c === card;
      c.classList.toggle('selected', isSelected);
      c.setAttribute('aria-pressed', String(isSelected));
    });
    pinInput.focus();
  });
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.hidden = true;
  loginBtn.disabled = true;

  const pin = pinInput.value.trim();
  try {
    const res = await fetch('/api/messages?verify=1', {
      headers: {
        'x-chat-role': encodeURIComponent(selectedRole),
        'x-chat-pin': pin,
      },
    });

    if (res.status === 401) {
      loginError.textContent = 'Senha incorreta.';
      loginError.hidden = false;
      return;
    }

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      loginError.textContent = data.error || 'Erro ao conectar no servidor.';
      loginError.hidden = false;
      return;
    }

    pinInput.value = '';
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    await enterChat({ role: selectedRole, pin });
  } catch {
    loginError.textContent = 'Erro de conexão. Tente de novo.';
    loginError.hidden = false;
  } finally {
    loginBtn.disabled = false;
  }
});

logoutBtn.addEventListener('click', () => {
  showLogin();
});

function autoResizeInput() {
  messageInput.style.height = 'auto';
  messageInput.style.height = `${Math.min(messageInput.scrollHeight, 120)}px`;
}

messageInput.addEventListener('input', autoResizeInput);

messageInput.addEventListener('keydown', (e) => {
  const isMobile = window.matchMedia('(pointer: coarse)').matches;
  if (!isMobile && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    composer.requestSubmit();
  }
});

function toggleEmojiPicker(forceState) {
  const shouldOpen = typeof forceState === 'boolean' ? forceState : emojiPicker.hidden;
  emojiPicker.hidden = !shouldOpen;
  emojiBtn.setAttribute('aria-expanded', String(shouldOpen));
}

function insertEmoji(emoji) {
  const start = messageInput.selectionStart ?? messageInput.value.length;
  const end = messageInput.selectionEnd ?? messageInput.value.length;
  const before = messageInput.value.slice(0, start);
  const after = messageInput.value.slice(end);
  messageInput.value = `${before}${emoji}${after}`;
  const cursor = start + emoji.length;
  messageInput.setSelectionRange(cursor, cursor);
  autoResizeInput();
  messageInput.focus();
}

QUICK_EMOJIS.forEach((emoji) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'emoji-item';
  btn.textContent = emoji;
  btn.addEventListener('click', () => insertEmoji(emoji));
  emojiPicker.appendChild(btn);
});

emojiBtn.addEventListener('click', () => toggleEmojiPicker());

document.addEventListener('click', (e) => {
  if (!emojiPicker.hidden && !emojiPicker.contains(e.target) && e.target !== emojiBtn) {
    toggleEmojiPicker(false);
  }
});

composer.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = messageInput.value.trim();
  if (!text || !session) return;

  sendBtn.disabled = true;
  try {
    const res = await fetch('/api/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-chat-role': encodeURIComponent(session.role),
        'x-chat-pin': session.pin,
      },
      body: JSON.stringify({
        sender: session.role,
        text,
      }),
    });

    if (res.status === 401) {
      showLogin('Senha inválida.');
      return;
    }

    if (!res.ok) {
      chatStatus.textContent = 'Erro ao enviar. Tente de novo.';
      return;
    }

    const data = await res.json();
    messageInput.value = '';
    autoResizeInput();
    toggleEmojiPicker(false);
    lastActivityAt = Date.now();
    if (data.message) {
      mergeMessages([data.message], false);
    }
    scheduleNextPoll();
    chatStatus.textContent = 'Conectado';
  } catch {
    chatStatus.textContent = 'Sem conexão ao enviar.';
  } finally {
    sendBtn.disabled = false;
    messageInput.focus();
  }
});

function applyTheme(theme) {
  const resolved = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', resolved);
  localStorage.setItem(THEME_KEY, resolved);
  themeOpts.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === resolved);
  });
}

function updateFavicon(hex, badgeCount = 0) {
  if (!faviconLink) return;
  const label = badgeCount > 9 ? '9+' : String(badgeCount);
  const badgeSvg =
    badgeCount > 0
      ? `<circle cx="50" cy="14" r="13" fill="#ef4444" stroke="#ffffff" stroke-width="2.5"/><text x="50" y="18.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="${badgeCount > 9 ? '11' : '14'}" font-weight="700" fill="#ffffff">${label}</text>`
      : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="18" fill="${hex}"/><path d="M17 36c0-9.5 7.5-17 17-17 4.2 0 7.5 1.8 9.8 4.4l5.2-1.4-2.2 4.8c1.4 2.4 2.2 5.2 2.2 8.2 0 9.4-7.6 17-17 17-4.5 0-8.6-1.7-11.6-4.5L14 50l2.2-6.2C16.7 41.4 17 38.8 17 36Z" fill="#fff"/><path d="M25 34c3.5-5.5 9.5-7 14-5.5-2.5 2.5-3.5 5.5-3.5 8.5-3.5 0-7.2-1-10.5-3Z" fill="${hex}" opacity="0.22"/><circle cx="40.5" cy="27.5" r="2" fill="${hex}"/><path d="M47 25.5l4 1.2-3.2 2.3" fill="#f59e0b"/>${badgeSvg}</svg>`;
  faviconLink.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function applyAccent(accentId) {
  const accent = ACCENTS.find((a) => a.id === accentId) || ACCENTS[0];
  currentAccentHex = accent.hex;
  const root = document.documentElement.style;
  root.setProperty('--accent', accent.hex);
  root.setProperty('--accent-dark', accent.dark);
  root.setProperty('--accent-soft', accent.soft);
  root.setProperty('--accent-glow', accent.glow);
  if (metaThemeColor) metaThemeColor.setAttribute('content', accent.hex);
  updateFavicon(accent.hex, unreadCount);
  localStorage.setItem(ACCENT_KEY, accent.id);

  for (const el of colorSwatches.children) {
    el.classList.toggle('active', el.dataset.accent === accent.id);
  }
}

function toggleAppearancePopover(forceState) {
  const shouldOpen = typeof forceState === 'boolean' ? forceState : appearancePopover.hidden;
  appearancePopover.hidden = !shouldOpen;
}

ACCENTS.forEach((accent) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'swatch';
  btn.dataset.accent = accent.id;
  btn.style.background = accent.hex;
  btn.title = accent.name;
  btn.setAttribute('aria-label', `Cor ${accent.name}`);
  btn.addEventListener('click', () => applyAccent(accent.id));
  colorSwatches.appendChild(btn);
});

themeOpts.forEach((btn) => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.theme));
});

loginAppearanceBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleAppearancePopover();
});

chatAppearanceBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleAppearancePopover();
});

document.addEventListener('click', (e) => {
  if (
    !appearancePopover.hidden &&
    !appearancePopover.contains(e.target) &&
    e.target !== loginAppearanceBtn &&
    e.target !== chatAppearanceBtn
  ) {
    toggleAppearancePopover(false);
  }
});

// PWA: Service Worker + Prompt de instalação
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

const isStandalone =
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  if (isStandalone || sessionStorage.getItem('pombo_install_dismissed')) return;
  deferredInstallPrompt = e;
  installBtn.hidden = false;
  installSubtitle.textContent = 'Instale na tela inicial como app';
  installBanner.hidden = false;
});

if (isIos && !isStandalone && !sessionStorage.getItem('pombo_install_dismissed')) {
  installBtn.hidden = true;
  installSubtitle.textContent = 'No iPhone: Compartilhar (⬆️) → Adicionar à Tela de Início';
  installBanner.hidden = false;
}

installBtn.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice.catch(() => {});
  deferredInstallPrompt = null;
  installBanner.hidden = true;
});

installClose.addEventListener('click', () => {
  installBanner.hidden = true;
  sessionStorage.setItem('pombo_install_dismissed', '1');
});

window.addEventListener('appinstalled', () => {
  installBanner.hidden = true;
  deferredInstallPrompt = null;
});

(function init() {
  const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
  applyTheme(savedTheme);
  applyAccent(localStorage.getItem(ACCENT_KEY) || 'violet');

  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved?.pin && (saved.role === 'Mãe' || saved.role === 'Filho')) {
        enterChat(saved);
        return;
      }
    }
  } catch {
    // Segue para tela de login
  }
  showLogin();
})();
