# StopwatchTimer – Stopwatch, Timer & Pomodoro (Chrome extension)

A fast, free stopwatch, countdown timer and Pomodoro focus timer in your Chrome toolbar. Timers keep running in the background, even after you close the popup.

**Website:** [stopwatchtimer.org](https://stopwatchtimer.org/), which has full-screen online timers, a classroom timer, an alarm clock and a world clock.

> Install it from source below. The Chrome Web Store listing is coming soon.

## Features

### ⏱ Stopwatch with laps
- Hundredth-of-a-second precision
- Lap with one click or the `L` key
- Fastest lap in green, slowest in red
- Copy laps or export them as CSV (opens in Excel or Google Sheets)

### ⏳ Countdown timer
- Set hours, minutes and seconds, or use one-click presets (1 min to 1 hour)
- Progress ring, plus the minutes left on the toolbar badge
- Desktop notification and a chime when time is up

### 🍅 Pomodoro timer
- Focus, short break and long break (25 / 5 / 15 min by default, all adjustable)
- Optional auto-start of the next phase
- Cycle dots and a daily count of focus sessions

### ⌨️ Keyboard shortcuts
| Key | Action |
|---|---|
| `Alt` + `Shift` + `S` | Open the popup |
| `Space` | Start / pause |
| `L` | Lap (stopwatch) |
| `R` | Reset |
| `1` `2` `3` | Switch between Stopwatch, Timer and Pomodoro |

## Install

**From source (developer mode):**
1. Download this repository (Code → Download ZIP) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.

## Privacy

No data is collected or sent anywhere. Laps, timers and settings are stored only on your device with `chrome.storage.local`. See the [privacy policy](https://stopwatchtimerorg-cpu.github.io/privacy.html).

## How it works

- Manifest V3 service worker (`background.js`) owns all timer state and schedules `chrome.alarms`, so timers finish even when the popup is closed.
- Times are stored as timestamps, not ticking counters, so they stay accurate after the browser sleeps or restarts.
- The chime is generated with the Web Audio API in an offscreen document, so the extension ships no audio files.

| Permission | Why |
|---|---|
| `storage` | Save timer state, laps and settings on your device |
| `alarms` | End timers on time while the popup is closed and update the badge |
| `notifications` | Show a notification when time is up |
| `offscreen` | Play the end-of-timer chime |

---

Made by [StopwatchTimer.org](https://stopwatchtimer.org/): free online stopwatch, countdown, Pomodoro and classroom timers, alarm clock and world clock.
