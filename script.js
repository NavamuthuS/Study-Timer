// ============================================
// POMODORO TIMER — app logic (full feature set)
//
// Features:
//  1. Custom duration settings
//  2. Task name input
//  3. Browser notifications
//  4. Dark / Light mode toggle
//  5. Weekly stats (localStorage)
//  6. Auto-start next session toggle
//  7. Keyboard shortcuts (Space, R, M, T)
//  8. Volume / mute toggle
//  9. Tab title countdown
// 10. Motivational quotes
// ============================================

// ---------- defaults + state ----------
let DURATIONS = {
  focus: 25 * 60,
  short: 5 * 60,
  long: 15 * 60,
};

const MODE_LABELS = {
  focus: 'Focus session',
  short: 'Short break',
  long: 'Long break',
};

const RING_CIRCUMFERENCE = 666; // 2 * PI * 106

const QUOTES = [
  "The secret of getting ahead is getting started.",
  "One session at a time. You've got this.",
  "Deep work is the superpower of our age.",
  "Focus is a muscle — train it daily.",
  "Small steps, consistent effort.",
  "Eliminate the noise. Just this task.",
  "Clarity comes from action, not thinking.",
  "Do the hard thing first.",
  "Progress over perfection.",
  "Your future self will thank you.",
  "Distraction is the enemy of depth.",
  "Show up. Start. The rest follows.",
];

// ---------- DOM refs ----------
const dialProgress    = document.getElementById('dialProgress');
const timeDisplay     = document.getElementById('timeDisplay');
const statusLabel     = document.getElementById('statusLabel');
const modeSwitch      = document.getElementById('modeSwitch');
const startPauseBtn   = document.getElementById('startPauseBtn');
const resetBtn        = document.getElementById('resetBtn');
const skipBtn         = document.getElementById('skipBtn');
const sessionDots     = document.getElementById('sessionDots');
const taskInput       = document.getElementById('taskInput');
const quoteText       = document.getElementById('quoteText');
const autoStartToggle = document.getElementById('autoStartToggle');
const themeToggle     = document.getElementById('themeToggle');
const soundToggle     = document.getElementById('soundToggle');
const soundIcon       = document.getElementById('soundIcon');
const statsToggle     = document.getElementById('statsToggle');
const settingsToggle  = document.getElementById('settingsToggle');

const settingsOverlay = document.getElementById('settingsOverlay');
const saveSettings    = document.getElementById('saveSettings');
const cancelSettings  = document.getElementById('cancelSettings');
const setFocus        = document.getElementById('setFocus');
const setShort        = document.getElementById('setShort');
const setLong         = document.getElementById('setLong');

const statsOverlay    = document.getElementById('statsOverlay');
const statsGrid       = document.getElementById('statsGrid');
const statsTotal      = document.getElementById('statsTotal');
const closeStats      = document.getElementById('closeStats');
const clearStats      = document.getElementById('clearStats');

// ---------- runtime state ----------
let currentMode      = 'focus';
let secondsLeft      = DURATIONS.focus;
let timerId          = null;
let isRunning        = false;
let isMuted          = false;
let isLightMode      = false;
let completedFocusSessions = 0;

// ---------- localStorage helpers ----------
const TODAY_KEY = () => new Date().toDateString();

function loadTodayCount() {
  try {
    const saved = JSON.parse(localStorage.getItem('pomodoro.today') || 'null');
    if (saved && saved.date === TODAY_KEY()) return saved.count;
    return 0;
  } catch { return 0; }
}

function saveTodayCount() {
  try {
    localStorage.setItem(
      'pomodoro.today',
      JSON.stringify({ date: TODAY_KEY(), count: completedFocusSessions })
    );
  } catch (err) { console.error('Could not save session count:', err); }
}

// Weekly stats: stored as { "Mon Jun 24 2026": 3, ... }
function loadWeeklyStats() {
  try {
    return JSON.parse(localStorage.getItem('pomodoro.weekly') || '{}');
  } catch { return {}; }
}

function saveWeeklyStats() {
  try {
    const stats = loadWeeklyStats();
    stats[TODAY_KEY()] = completedFocusSessions;
    localStorage.setItem('pomodoro.weekly', JSON.stringify(stats));
  } catch (err) { console.error('Could not save weekly stats:', err); }
}

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem('pomodoro.prefs') || '{}');
    if (p.durations) DURATIONS = { ...DURATIONS, ...p.durations };
    if (p.muted  !== undefined) isMuted    = p.muted;
    if (p.light  !== undefined) isLightMode = p.light;
    if (p.autoStart !== undefined) autoStartToggle.checked = p.autoStart;
  } catch {}
}

function savePrefs() {
  try {
    localStorage.setItem('pomodoro.prefs', JSON.stringify({
      durations: DURATIONS,
      muted: isMuted,
      light: isLightMode,
      autoStart: autoStartToggle.checked,
    }));
  } catch {}
}

// ---------- sound ----------
function playChime() {
  if (isMuted) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [[880, 0, 0.05, 0.6], [1108, 0.15, 0.18, 0.55]].forEach(([freq, start, peak, end]) => {
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + peak);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + end);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + end + 0.01);
    });
  } catch (err) { console.error('Could not play chime:', err); }
}

// ---------- browser notification ----------
function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}

function sendNotification(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: '' });
    } catch {}
  }
}

// ---------- tab title ----------
function updateTabTitle() {
  const task = taskInput.value.trim();
  const timeStr = formatTime(secondsLeft);
  const modeLabel = currentMode === 'focus' ? '🍅' : '☕';
  if (task) {
    document.title = `${timeStr} ${modeLabel} ${task}`;
  } else {
    document.title = `${timeStr} ${modeLabel} Focus Timer`;
  }
}

function resetTabTitle() {
  document.title = 'Focus — Pomodoro Timer';
}

// ---------- render ----------
function formatTime(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const secs = (totalSeconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

function renderTime() {
  timeDisplay.textContent = formatTime(secondsLeft);
  const total    = DURATIONS[currentMode];
  const fraction = secondsLeft / total;
  dialProgress.style.strokeDashoffset = RING_CIRCUMFERENCE * (1 - fraction);
}

function renderStatusLabel() {
  const task = taskInput.value.trim();
  if (isRunning) {
    statusLabel.textContent = task
      ? `${MODE_LABELS[currentMode]} · ${task}`
      : MODE_LABELS[currentMode];
  } else {
    statusLabel.textContent = currentMode === 'focus' ? 'Ready to focus' : 'Ready for a break';
  }
}

function renderSessionDots() {
  sessionDots.innerHTML = '';
  const dotsToShow = Math.max(4, completedFocusSessions);
  for (let i = 0; i < dotsToShow; i++) {
    const dot = document.createElement('span');
    dot.className = `sessions__dot${i < completedFocusSessions ? ' is-filled' : ''}`;
    dot.setAttribute('role', 'listitem');
    dot.setAttribute('aria-label', i < completedFocusSessions ? 'Completed session' : 'Upcoming session');
    sessionDots.appendChild(dot);
  }
}

function applyModeTheme() {
  document.documentElement.style.setProperty(
    '--accent', currentMode === 'focus' ? 'var(--amber)' : 'var(--blue)'
  );
  document.documentElement.style.setProperty(
    '--accent-soft', currentMode === 'focus' ? 'var(--amber-soft)' : 'var(--blue-soft)'
  );
}

function renderQuote(show = true) {
  if (!show) { quoteText.textContent = ''; return; }
  const q = QUOTES[Math.floor(Math.random() * QUOTES.length)];
  quoteText.style.opacity = '0';
  setTimeout(() => {
    quoteText.textContent = `"${q}"`;
    quoteText.style.opacity = '1';
  }, 200);
}

function applySoundIcon() {
  if (isMuted) {
    soundIcon.innerHTML = `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>`;
    soundToggle.classList.add('is-active');
  } else {
    soundIcon.innerHTML = `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>`;
    soundToggle.classList.remove('is-active');
  }
}

function applyTheme() {
  document.body.classList.toggle('light-mode', isLightMode);
  // swap sun/moon icon
  const themeIcon = document.getElementById('themeIcon');
  if (isLightMode) {
    themeIcon.innerHTML = `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>`;
    themeToggle.classList.add('is-active');
  } else {
    themeIcon.innerHTML = `<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>`;
    themeToggle.classList.remove('is-active');
  }
}

// ---------- mode + timer control ----------
function switchMode(mode, autoStart) {
  currentMode = mode;
  secondsLeft = DURATIONS[mode];
  isRunning   = false;
  clearInterval(timerId);

  modeSwitch.querySelectorAll('.mode-switch__btn').forEach((btn) =>
    btn.classList.toggle('is-active', btn.dataset.mode === mode)
  );

  applyModeTheme();
  renderTime();
  renderStatusLabel();
  updateTabTitle();
  startPauseBtn.textContent = 'Start';

  if (autoStart) startTimer();
}

function startTimer() {
  isRunning = true;
  startPauseBtn.textContent = 'Pause';
  renderStatusLabel();
  renderQuote(false); // hide quote while running
  requestNotificationPermission();

  timerId = setInterval(() => {
    secondsLeft--;
    renderTime();
    updateTabTitle();

    if (secondsLeft <= 0) {
      clearInterval(timerId);
      handleSessionComplete();
    }
  }, 1000);
}

function pauseTimer() {
  isRunning = false;
  clearInterval(timerId);
  startPauseBtn.textContent = 'Start';
  renderStatusLabel();
}

function resetTimer() {
  pauseTimer();
  secondsLeft = DURATIONS[currentMode];
  renderTime();
  renderStatusLabel();
  updateTabTitle();
  renderQuote(false);
}

function handleSessionComplete() {
  playChime();
  isRunning = false;
  startPauseBtn.textContent = 'Start';
  resetTabTitle();

  if (currentMode === 'focus') {
    completedFocusSessions++;
    saveTodayCount();
    saveWeeklyStats();
    renderSessionDots();

    const nextMode = completedFocusSessions % 4 === 0 ? 'long' : 'short';
    const task     = taskInput.value.trim();

    sendNotification(
      task ? `✅ "${task}" — session done!` : '✅ Focus session complete!',
      nextMode === 'long' ? 'Take a long break — you earned it.' : 'Time for a short break.'
    );

    switchMode(nextMode, autoStartToggle.checked);
    statusLabel.textContent = 'Nice work — time for a break';
    renderQuote(true);
  } else {
    sendNotification('☕ Break over!', 'Ready to focus again?');
    switchMode('focus', autoStartToggle.checked);
    statusLabel.textContent = 'Break over — ready to focus';
    renderQuote(true);
  }
}

// ---------- stats panel ----------
function renderStats() {
  const stats = loadWeeklyStats();
  const days  = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const now   = new Date();

  statsGrid.innerHTML = '';
  let totalSessions = 0;

  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key   = d.toDateString();
    const count = stats[key] || 0;
    totalSessions += count;

    const barHeight = Math.min(count * 10, 60);

    const cell = document.createElement('div');
    cell.className = 'stats-day';
    cell.innerHTML = `
      <div class="stats-day__label">${days[d.getDay()]}</div>
      <div class="stats-day__bar ${count > 0 ? 'has-sessions' : ''}" style="height:${Math.max(barHeight, 4)}px" title="${count} sessions"></div>
      <div class="stats-day__count">${count > 0 ? count : ''}</div>
    `;
    statsGrid.appendChild(cell);
  }

  statsTotal.textContent = `${totalSessions} sessions this week · ${totalSessions * 25} min of deep work`;
}

// ---------- settings ----------
function openSettings() {
  setFocus.value = Math.round(DURATIONS.focus / 60);
  setShort.value = Math.round(DURATIONS.short / 60);
  setLong.value  = Math.round(DURATIONS.long  / 60);
  settingsOverlay.hidden = false;
}

function closeSettingsPanel() {
  settingsOverlay.hidden = true;
}

function applySettings() {
  const f = parseInt(setFocus.value, 10);
  const s = parseInt(setShort.value, 10);
  const l = parseInt(setLong.value,  10);
  if (f >= 1 && s >= 1 && l >= 1) {
    DURATIONS.focus = f * 60;
    DURATIONS.short = s * 60;
    DURATIONS.long  = l * 60;
    resetTimer();
    savePrefs();
  }
  closeSettingsPanel();
}

// ---------- events ----------
modeSwitch.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-switch__btn');
  if (!btn) return;
  switchMode(btn.dataset.mode, false);
});

startPauseBtn.addEventListener('click', () => {
  if (isRunning) { pauseTimer(); } else { startTimer(); }
});

resetBtn.addEventListener('click', resetTimer);

skipBtn.addEventListener('click', () => {
  clearInterval(timerId);
  handleSessionComplete();
});

taskInput.addEventListener('input', renderStatusLabel);

themeToggle.addEventListener('click', () => {
  isLightMode = !isLightMode;
  applyTheme();
  savePrefs();
});

soundToggle.addEventListener('click', () => {
  isMuted = !isMuted;
  applySoundIcon();
  savePrefs();
});

autoStartToggle.addEventListener('change', savePrefs);

statsToggle.addEventListener('click', () => {
  renderStats();
  statsOverlay.hidden = false;
});

closeStats.addEventListener('click', () => { statsOverlay.hidden = true; });

clearStats.addEventListener('click', () => {
  if (confirm('Clear all session history?')) {
    localStorage.removeItem('pomodoro.weekly');
    localStorage.removeItem('pomodoro.today');
    completedFocusSessions = 0;
    renderSessionDots();
    renderStats();
  }
});

settingsToggle.addEventListener('click', openSettings);
saveSettings.addEventListener('click', applySettings);
cancelSettings.addEventListener('click', closeSettingsPanel);

// Close panels on overlay click
[settingsOverlay, statsOverlay].forEach(overlay => {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.hidden = true;
  });
});

// ---------- keyboard shortcuts ----------
document.addEventListener('keydown', (e) => {
  // Don't fire shortcuts when typing in inputs
  if (e.target.tagName === 'INPUT') return;

  switch (e.key) {
    case ' ':
    case 'Spacebar':
      e.preventDefault();
      if (isRunning) { pauseTimer(); } else { startTimer(); }
      break;
    case 'r':
    case 'R':
      resetTimer();
      break;
    case 'm':
    case 'M':
      isMuted = !isMuted;
      applySoundIcon();
      savePrefs();
      break;
    case 't':
    case 'T':
      isLightMode = !isLightMode;
      applyTheme();
      savePrefs();
      break;
    case 'Escape':
      settingsOverlay.hidden = true;
      statsOverlay.hidden    = true;
      break;
  }
});

// ---------- init ----------
loadPrefs();
completedFocusSessions = loadTodayCount();
applyModeTheme();
applyTheme();
applySoundIcon();
renderTime();
renderStatusLabel();
renderSessionDots();
renderQuote(true);
updateTabTitle();