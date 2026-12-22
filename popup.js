import { SITE, getState, swElapsed, timerLeft, phaseMinutes, fmt, fmtCountdown, lapsToCsv } from './lib.js';

const $ = (id) => document.getElementById(id);
const RING = 2 * Math.PI * 52;
let S = null;              // latest state
let settingsOpen = false;
let checking = false;

const send = (cmd, extra = {}) => chrome.runtime.sendMessage({ cmd, ...extra }).then((s) => {
  if (s && !s.error) { S = s; render(); }
  return s;
});

// Site link with campaign tags so visits from the extension are visible in analytics.
const siteUrl = SITE + '?utm_source=chrome_extension&utm_medium=popup';
document.querySelectorAll('a[href^="https://stopwatchtimer.org"]').forEach((a) => { a.href = siteUrl; });

// ---------------- tabs ----------------
document.querySelectorAll('.tabs button').forEach((b) =>
  b.addEventListener('click', () => { settingsOpen = false; send('tab.set', { tab: b.dataset.tab }); }));
$('openSettings').addEventListener('click', () => { settingsOpen = !settingsOpen; fillSettings(); render(); });
$('closeSettings').addEventListener('click', () => { settingsOpen = false; render(); });

// ---------------- stopwatch ----------------
$('swStart').addEventListener('click', () => send(S.stopwatch.running ? 'sw.pause' : 'sw.start'));
$('swLap').addEventListener('click', () => send('sw.lap'));
$('swReset').addEventListener('click', () => send('sw.reset'));
$('exportLaps').addEventListener('click', () => {
  const blob = new Blob([lapsToCsv(S.stopwatch.laps)], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'stopwatch-laps-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
$('copyLaps').addEventListener('click', async () => {
  const laps = S.stopwatch.laps;
  const text = laps.map((t, i) => `Lap ${i + 1}\t${fmt(t - (i ? laps[i - 1] : 0), true)}\t${fmt(t, true)}`).join('\n');
  try { await navigator.clipboard.writeText(text); flash($('copyLaps'), 'Copied!'); } catch { flash($('copyLaps'), 'Failed'); }
});

// ---------------- timer ----------------
function setFromInputs() {
  const h = +$('tH').value || 0, m = +$('tM').value || 0, s = +$('tS').value || 0;
  const ms = ((h * 60 + m) * 60 + s) * 1000;
  if (ms > 0) send('timer.set', { ms });
}
$('tSet').addEventListener('click', setFromInputs);
['tH', 'tM', 'tS'].forEach((id) => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') setFromInputs(); }));
document.querySelectorAll('#presets button').forEach((b) =>
  b.addEventListener('click', () => send('timer.set', { ms: +b.dataset.min * 60000 }).then(() => send('timer.start'))));
$('tStart').addEventListener('click', () => send(S.timer.running ? 'timer.pause' : 'timer.start'));
$('tReset').addEventListener('click', () => send('timer.reset'));

// ---------------- pomodoro ----------------
document.querySelectorAll('.phases button').forEach((b) =>
  b.addEventListener('click', () => send('pomo.phase', { phase: b.dataset.phase })));
$('pStart').addEventListener('click', () => send(S.pomo.running ? 'pomo.pause' : 'pomo.start'));
$('pReset').addEventListener('click', () => send('pomo.reset'));
$('pSkip').addEventListener('click', () => send('pomo.skip'));

// ---------------- settings ----------------
function fillSettings() {
  const st = S.settings;
  $('sFocus').value = st.focus; $('sShort').value = st.short; $('sLong').value = st.long; $('sEvery').value = st.longEvery;
  $('sAuto').checked = st.autoStart; $('sNotify').checked = st.notify; $('sSound').checked = st.sound;
}
const saveSettings = () => send('settings.set', { patch: {
  focus: +$('sFocus').value, short: +$('sShort').value, long: +$('sLong').value, longEvery: +$('sEvery').value,
  autoStart: $('sAuto').checked, notify: $('sNotify').checked, sound: $('sSound').checked
} }).then(fillSettings);
['sFocus', 'sShort', 'sLong', 'sEvery'].forEach((id) => $(id).addEventListener('change', saveSettings));
['sAuto', 'sNotify', 'sSound'].forEach((id) => $(id).addEventListener('change', saveSettings));
$('testSound').addEventListener('click', () => send('test.sound'));

// ---------------- keyboard ----------------
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || settingsOpen || !S) return;
  const k = e.key.toLowerCase();
  const tab = S.tab;
  if (k === ' ') {
    e.preventDefault();
    ({ stopwatch: $('swStart'), timer: $('tStart'), pomo: $('pStart') })[tab]?.click();
  } else if (k === 'l' && tab === 'stopwatch') $('swLap').click();
  else if (k === 'r') ({ stopwatch: $('swReset'), timer: $('tReset'), pomo: $('pReset') })[tab]?.click();
  else if (k === '1') send('tab.set', { tab: 'stopwatch' });
  else if (k === '2') send('tab.set', { tab: 'timer' });
  else if (k === '3') send('tab.set', { tab: 'pomo' });
});

function flash(el, text) {
  const old = el.textContent; el.textContent = text; setTimeout(() => { el.textContent = old; }, 1200);
}

// ---------------- rendering ----------------
let lastLapCount = -1;

function render() {
  if (!S) return;
  const now = Date.now();
  const tab = S.tab;

  document.querySelectorAll('.tabs button').forEach((b) =>
    b.setAttribute('aria-selected', String(!settingsOpen && b.dataset.tab === tab)));
  ['stopwatch', 'timer', 'pomo'].forEach((t) => { $('panel-' + t).hidden = settingsOpen || t !== tab; });
  $('panel-settings').hidden = !settingsOpen;

  $('dot-stopwatch').classList.toggle('on', S.stopwatch.running);
  $('dot-timer').classList.toggle('on', S.timer.running);
  $('dot-pomo').classList.toggle('on', S.pomo.running);

  // stopwatch
  const sw = S.stopwatch;
  const el = swElapsed(sw, now);
  $('swDisplay').textContent = fmt(el, true);
  $('swStart').textContent = sw.running ? 'Pause' : (el > 0 ? 'Resume' : 'Start');
  $('swStart').classList.toggle('pause', sw.running);
  $('swLap').disabled = !sw.running;
  $('swReset').disabled = sw.running || (el === 0 && !sw.laps.length);
  $('swSub').textContent = sw.laps.length
    ? 'Current lap ' + fmt(el - sw.laps[sw.laps.length - 1], true)
    : (el ? (sw.running ? 'Running · L for lap' : 'Paused') : 'Press Space to start · L for lap');
  if (sw.laps.length !== lastLapCount) renderLaps(sw.laps);

  // timer
  const t = S.timer;
  const left = timerLeft(t, now);
  const finished = !t.running && left === 0;
  $('timerDisplay').textContent = fmtCountdown(left);
  $('panel-timer').classList.toggle('done', finished);
  $('timerSub').textContent = finished ? "Time's up!" : t.running ? 'of ' + fmtCountdown(t.duration)
    : left < t.duration ? 'Paused' : 'Ready';
  $('tStart').textContent = t.running ? 'Pause' : finished ? 'Restart' : left < t.duration ? 'Resume' : 'Start';
  $('tStart').classList.toggle('pause', t.running);
  $('timerRing').style.strokeDashoffset = String(RING * (1 - (t.duration ? left / t.duration : 0)));
  $('timerInputs').style.visibility = t.running ? 'hidden' : 'visible';
  if (finished && t.done && tab === 'timer' && !settingsOpen) send('timer.ack');

  // pomodoro
  const p = S.pomo;
  const pLeft = timerLeft(p, now);
  const total = phaseMinutes(p.phase, S.settings) * 60000;
  const isBreak = p.phase !== 'focus';
  $('panel-pomo').classList.toggle('break', isBreak);
  document.querySelectorAll('.phases button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.phase === p.phase)));
  $('pomoDisplay').textContent = fmtCountdown(pLeft);
  $('pomoSub').textContent = p.running ? (isBreak ? 'Break — relax' : 'Stay on one task')
    : pLeft < total ? 'Paused' : (isBreak ? 'Ready for a break' : 'Time to focus');
  $('pStart').textContent = p.running ? 'Pause' : pLeft < total ? 'Resume' : 'Start';
  $('pStart').classList.toggle('pause', p.running);
  $('pomoRing').style.strokeDashoffset = String(RING * (1 - pLeft / total));
  const every = S.settings.longEvery;
  const inCycle = p.completed % every;
  $('cycleDots').innerHTML = Array.from({ length: every }, (_, i) => `<i class="${i < inCycle ? 'on' : ''}"></i>`).join('');
  const today = p.day === todayStr() ? p.today : 0;
  $('pomoStat').textContent = today + ' focus session' + (today === 1 ? '' : 's') + ' today' +
    (today ? ' · ' + Math.round(today * S.settings.focus) + ' min focused' : '');

  // a countdown reached zero while the popup is open: ask the service worker to finish it now
  if (!checking && ((t.running && left === 0) || (p.running && pLeft === 0))) {
    checking = true;
    send('check').finally(() => { checking = false; });
  }
}

function todayStr(d = new Date()) {
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

function renderLaps(laps) {
  lastLapCount = laps.length;
  $('lapsBox').hidden = laps.length === 0;
  $('lapCount').textContent = laps.length + (laps.length === 1 ? ' lap' : ' laps');
  const splits = laps.map((t, i) => t - (i ? laps[i - 1] : 0));
  const min = Math.min(...splits), max = Math.max(...splits);
  const rows = splits.map((d, i) => {
    const cls = laps.length > 2 && d === min ? 'fast' : laps.length > 2 && d === max ? 'slow' : '';
    return `<tr class="${cls}"><td>${i + 1}</td><td>${fmt(d, true)}</td><td>${fmt(laps[i], true)}</td></tr>`;
  });
  $('lapRows').innerHTML = rows.reverse().join('');
}

// live updates: animation frame while the stopwatch is visible and running, otherwise 4x a second
function loop() {
  render();
  const fast = S && S.tab === 'stopwatch' && S.stopwatch.running && !settingsOpen;
  if (fast) requestAnimationFrame(loop); else setTimeout(loop, 250);
}

chrome.storage.onChanged.addListener((changes) => {
  if (changes.st) { S = changes.st.newValue; render(); }
});

(async () => {
  S = await getState();
  render();
  send('check');
  loop();
})();
