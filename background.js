import {
  SITE, getState, saveState, swElapsed, timerLeft, phaseMinutes, nextPhase, todayKey, fmtCountdown
} from './lib.js';

// Run state changes one at a time so the popup and alarms never overwrite each other.
let queue = Promise.resolve();
function serial(fn) {
  const p = queue.then(fn, fn);
  queue = p.catch(() => {});
  return p;
}

chrome.runtime.onInstalled.addListener(() => serial(async () => {
  const s = await getState();
  await saveState(s);
  await refresh(s);
}));

chrome.runtime.onStartup.addListener(() => serial(async () => {
  const s = await getState();
  await finishExpired(s);
  await refresh(s);
}));

chrome.alarms.onAlarm.addListener((alarm) => serial(async () => {
  const s = await getState();
  if (alarm.name === 'timer-end' || alarm.name === 'pomo-end' || alarm.name === 'badge') {
    await finishExpired(s);
  }
  await refresh(s);
}));

chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  if (id.startsWith('st-site')) chrome.tabs.create({ url: SITE });
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (!msg || msg.target === 'offscreen') return false;
  serial(() => handle(msg)).then(reply, (e) => reply({ error: String(e) }));
  return true; // async reply
});

async function handle(msg) {
  const s = await getState();
  const now = Date.now();
  const sw = s.stopwatch, t = s.timer, p = s.pomo;

  switch (msg.cmd) {
    // ---------- stopwatch ----------
    case 'sw.start':
      if (!sw.running) { sw.running = true; sw.startedAt = now; }
      break;
    case 'sw.pause':
      if (sw.running) { sw.base = swElapsed(sw, now); sw.running = false; }
      break;
    case 'sw.lap':
      if (sw.running) sw.laps.push(swElapsed(sw, now));
      break;
    case 'sw.reset':
      s.stopwatch = { running: false, startedAt: 0, base: 0, laps: [] };
      break;

    // ---------- countdown timer ----------
    case 'timer.set': {
      const ms = Math.max(1000, Math.min(Number(msg.ms) || 0, 99 * 3600000));
      s.timer = { running: false, endAt: 0, remaining: ms, duration: ms, done: false };
      break;
    }
    case 'timer.start':
      if (!t.running) {
        if (t.remaining <= 0) t.remaining = t.duration;
        t.running = true; t.done = false; t.endAt = now + t.remaining;
      }
      break;
    case 'timer.pause':
      if (t.running) { t.remaining = timerLeft(t, now); t.running = false; }
      break;
    case 'timer.ack':
      t.done = false;
      break;
    case 'timer.reset':
      s.timer = { running: false, endAt: 0, remaining: t.duration, duration: t.duration, done: false };
      break;

    // ---------- pomodoro ----------
    case 'pomo.start':
      if (!p.running) {
        if (p.remaining <= 0) p.remaining = phaseMinutes(p.phase, s.settings) * 60000;
        p.running = true; p.endAt = now + p.remaining;
      }
      break;
    case 'pomo.pause':
      if (p.running) { p.remaining = timerLeft(p, now); p.running = false; }
      break;
    case 'pomo.reset':
      p.running = false; p.remaining = phaseMinutes(p.phase, s.settings) * 60000;
      break;
    case 'pomo.skip':
      advancePomo(s, false);
      break;
    case 'pomo.phase':
      if (['focus', 'short', 'long'].includes(msg.phase)) {
        p.phase = msg.phase; p.running = false;
        p.remaining = phaseMinutes(p.phase, s.settings) * 60000;
      }
      break;

    // ---------- settings / ui ----------
    case 'settings.set': {
      const allowed = ['focus', 'short', 'long', 'longEvery', 'autoStart', 'sound', 'notify'];
      for (const k of allowed) if (k in (msg.patch || {})) s.settings[k] = msg.patch[k];
      for (const k of ['focus', 'short', 'long']) s.settings[k] = clampInt(s.settings[k], 1, 180);
      s.settings.longEvery = clampInt(s.settings.longEvery, 2, 12);
      if (!p.running) p.remaining = phaseMinutes(p.phase, s.settings) * 60000;
      break;
    }
    case 'tab.set':
      s.tab = msg.tab;
      break;
    case 'test.sound':
      await chime();
      break;
    case 'check':
    default:
      break;
  }

  await finishExpired(s);
  await refresh(s);
  return s;
}

function clampInt(v, lo, hi) {
  v = Math.round(Number(v));
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
}

function rollDay(p) {
  const k = todayKey();
  if (p.day !== k) { p.day = k; p.today = 0; }
}

function advancePomo(s, finishedNaturally) {
  const p = s.pomo;
  rollDay(p);
  const wasFocus = p.phase === 'focus';
  const next = nextPhase(p, s.settings);
  if (wasFocus && finishedNaturally) p.today += 1;
  // Skipping a focus session does not count it as completed.
  p.completed = finishedNaturally ? next.completed : p.completed;
  p.phase = next.phase;
  p.remaining = phaseMinutes(p.phase, s.settings) * 60000;
  p.running = false;
  if (finishedNaturally && s.settings.autoStart) {
    p.running = true; p.endAt = Date.now() + p.remaining;
  }
  return wasFocus;
}

// Finish any countdown whose end time has passed (alarms can fire a little late).
async function finishExpired(s) {
  const now = Date.now();
  const t = s.timer, p = s.pomo;
  if (t.running && t.endAt <= now) {
    t.running = false; t.remaining = 0; t.done = true;
    await alertUser('timer', "Time's up!", 'Your ' + fmtCountdown(t.duration) + ' countdown has finished.', s);
  }
  if (p.running && p.endAt <= now) {
    const wasFocus = advancePomo(s, true);
    const title = wasFocus ? 'Focus session complete' : 'Break is over';
    const body = wasFocus
      ? (p.phase === 'long' ? 'Great work! Take a ' + s.settings.long + '-minute long break.' : 'Nice! Take a ' + s.settings.short + '-minute break.')
      : 'Ready for the next ' + s.settings.focus + '-minute focus session?';
    await alertUser('pomo', title, body + (s.settings.autoStart ? ' (started automatically)' : ''), s);
  }
}

async function alertUser(kind, title, message, s) {
  if (s.settings.notify) {
    try {
      await chrome.notifications.create('st-' + kind + '-' + Date.now(), {
        type: 'basic', iconUrl: 'icons/icon128.png', title, message, priority: 2
      });
    } catch (e) { /* notifications may be blocked by the OS */ }
  }
  if (s.settings.sound) await chime();
}

// ---------- alarms + badge ----------

async function refresh(s) {
  await saveState(s);
  const t = s.timer, p = s.pomo, sw = s.stopwatch;

  if (t.running) await chrome.alarms.create('timer-end', { when: t.endAt });
  else await chrome.alarms.clear('timer-end');

  if (p.running) await chrome.alarms.create('pomo-end', { when: p.endAt });
  else await chrome.alarms.clear('pomo-end');

  const anyRunning = t.running || p.running || sw.running;
  const existing = await chrome.alarms.get('badge');
  if (anyRunning && !existing) await chrome.alarms.create('badge', { periodInMinutes: 0.5 });
  if (!anyRunning && existing) await chrome.alarms.clear('badge');

  await updateBadge(s);
}

function badgeMinutes(ms) {
  const m = Math.ceil(ms / 60000);
  return m >= 100 ? Math.floor(m / 60) + 'h' : m + 'm';
}

async function updateBadge(s) {
  const now = Date.now();
  let text = '', color = '#c2410c';
  if (s.timer.running) {
    text = badgeMinutes(timerLeft(s.timer, now));
  } else if (s.pomo.running) {
    text = badgeMinutes(timerLeft(s.pomo, now));
    color = s.pomo.phase === 'focus' ? '#c2410c' : '#15803d';
  } else if (s.timer.done) {
    text = '0:00';
  } else if (s.stopwatch.running) {
    text = Math.floor(swElapsed(s.stopwatch, now) / 60000) + 'm';
    color = '#1d4ed8';
  }
  await chrome.action.setBadgeText({ text });
  if (text) await chrome.action.setBadgeBackgroundColor({ color });
}

// ---------- sound via offscreen document (service workers cannot play audio) ----------

async function chime() {
  try {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
    if (!contexts.length) {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: ['AUDIO_PLAYBACK'],
        justification: 'Play a short chime when a timer or Pomodoro session ends.'
      });
    }
    await chrome.runtime.sendMessage({ target: 'offscreen', type: 'chime' });
  } catch (e) { /* ignore audio failures */ }
}
