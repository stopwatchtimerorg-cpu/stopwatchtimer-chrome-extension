// Shared state helpers for StopwatchTimer (used by the service worker and the popup).

export const SITE = 'https://stopwatchtimer.org/';

export const DEFAULT_SETTINGS = {
  focus: 25,        // minutes
  short: 5,         // minutes
  long: 15,         // minutes
  longEvery: 4,     // a long break after this many focus sessions
  autoStart: false, // start the next Pomodoro phase automatically
  sound: true,
  notify: true
};

export const DEFAULT_STATE = {
  tab: 'stopwatch',
  settings: { ...DEFAULT_SETTINGS },
  stopwatch: { running: false, startedAt: 0, base: 0, laps: [] },
  timer: { running: false, endAt: 0, remaining: 5 * 60000, duration: 5 * 60000, done: false },
  pomo: { phase: 'focus', running: false, endAt: 0, remaining: 25 * 60000, completed: 0, today: 0, day: '' }
};

export async function getState() {
  const { st } = await chrome.storage.local.get('st');
  const s = st || {};
  return {
    ...DEFAULT_STATE,
    ...s,
    settings: { ...DEFAULT_SETTINGS, ...(s.settings || {}) },
    stopwatch: { ...DEFAULT_STATE.stopwatch, ...(s.stopwatch || {}) },
    timer: { ...DEFAULT_STATE.timer, ...(s.timer || {}) },
    pomo: { ...DEFAULT_STATE.pomo, ...(s.pomo || {}) }
  };
}

export async function saveState(state) {
  await chrome.storage.local.set({ st: state });
  return state;
}

// ---- time maths (pure, testable) ----

export function swElapsed(sw, now = Date.now()) {
  return sw.running ? sw.base + (now - sw.startedAt) : sw.base;
}

export function timerLeft(t, now = Date.now()) {
  return t.running ? Math.max(0, t.endAt - now) : t.remaining;
}

export function phaseMinutes(phase, settings) {
  return phase === 'focus' ? settings.focus : phase === 'short' ? settings.short : settings.long;
}

export function nextPhase(pomo, settings) {
  if (pomo.phase === 'focus') {
    const completed = pomo.completed + 1;
    return { phase: completed % settings.longEvery === 0 ? 'long' : 'short', completed };
  }
  return { phase: 'focus', completed: pomo.completed };
}

export function fmt(ms, withHundredths = false) {
  ms = Math.max(0, ms);
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  let out = (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s);
  if (withHundredths) out += '.' + pad(Math.floor((ms % 1000) / 10));
  return out;
}

// Countdowns show the second that is in progress (5:00 -> 4:59 ...), like a kitchen timer.
export function fmtCountdown(ms) {
  return fmt(Math.ceil(Math.max(0, ms) / 1000) * 1000);
}

export function lapsToCsv(laps) {
  const rows = [['Lap', 'Lap time', 'Total time', 'Lap ms', 'Total ms']];
  laps.forEach((total, i) => {
    const prev = i ? laps[i - 1] : 0;
    rows.push([i + 1, fmt(total - prev, true), fmt(total, true), total - prev, total]);
  });
  return rows.map((r) => r.join(',')).join('\n');
}

export function todayKey(d = new Date()) {
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}
