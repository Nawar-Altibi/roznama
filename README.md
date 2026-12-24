<div align="center">

<img src="docs/readme/cover.webp" alt="Roznama on a laptop, where today’s page hangs on a tiled wall, and on two phones" width="100%" />

# روزنامة — Roznama

### The tear-off wall calendar, grown into a planner.

[![Live](https://img.shields.io/badge/Open_the_app-roznama--planner.web.app-b3213f?style=for-the-badge)](https://roznama-planner.web.app)

![React](https://img.shields.io/badge/React-149ECA?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-sync-DD2C00?style=flat-square&logo=firebase&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-Android-119EFF?style=flat-square&logo=capacitor&logoColor=white)

</div>

---

Every home here once had a paper calendar on the wall: one page a day, torn off each morning. Roznama keeps that page and puts the rest of your life behind it: today’s tasks and appointments, the week, the habits you are building, and the goals of the year. It is in Arabic, with the Hijri date under the Gregorian one.

<img src="docs/readme/tour.webp" alt="A short film of the laptop: the page swings, a task lights a star, the page turns to the next day, a task is dragged to Friday, the year fills in, and the day’s page tears off" width="100%" />

## A page on the wall

On a laptop a tiled wall runs down the side and along the top, and today’s page hangs on it from a nail.

- **Brush past the page and it swings.** Go to another day, week, month or year and the paper lifts over its binding.
- **Every task and habit of the day is a star from the tiles.** Finish one and it lights up. Finish them all and a light crosses the whole wall.
- **The light follows the clock.** A window’s light moves over the tiles from sunrise to sunset, and a lamp takes over at night.
- **An empty hour offers itself.** Point at it and write the appointment there.
- **Close the day and its page tears off**, with tomorrow under it.

If your device asks for less motion, everything stays where it is.

<table>
<tr>
<td align="center" width="50%"><img src="docs/readme/laptop-year.webp" alt="The year on a laptop: a tile for each day, darker the more was done" /><br /><b>The year</b><br />A tile for each day, darker the more you finished</td>
<td align="center" width="50%"><img src="docs/readme/laptop-counts.webp" alt="Four countdown pads hanging on the wall, one of them under a photo" /><br /><b>Countdowns</b><br />Each on its own nail, with a photo if you like</td>
</tr>
</table>

## Made for the thumb

The phone has a layout of its own, not a squeezed laptop page.

<table>
<tr>
<td align="center" width="33%"><img src="docs/readme/today.webp" alt="Today on a phone: the calendar page, the week under it, the most important task and the appointments" /><br /><b>Today</b><br />The page of the day, then what is on it</td>
<td align="center" width="33%"><img src="docs/readme/add.webp" alt="The add box over the keyboard, with day and time chips" /><br /><b>Add</b><br />Write it the way you say it: “coffee with Samer tomorrow at 5”</td>
<td align="center" width="33%"><img src="docs/readme/week.webp" alt="The week, day by day" /><br /><b>The week</b><br />Its focus on top, and a review at the end</td>
</tr>
<tr>
<td align="center"><img src="docs/readme/habits.webp" alt="Habit cards with a circle for each day" /><br /><b>Habits</b><br />Once a day, or eight glasses of water</td>
<td align="center"><img src="docs/readme/counts.webp" alt="Countdown pads that get thinner as the day comes" /><br /><b>Countdowns</b><br />Pads that get thinner as the day comes</td>
<td align="center"><img src="docs/readme/today-dark.webp" alt="Today in dark mode" /><br /><b>Dark mode</b><br />The same page at night</td>
</tr>
</table>

- **Pull the calendar page down to tear it off.** The day closes, and tomorrow is under it.
- **Swipe the page sideways** for the day before or after; the week strip under it does the same by weeks.
- **Slide a task right** to throw it away, **left** to leave it for tomorrow. Both can be taken back.
- **One + in the corner of every screen.** The box opens over the keyboard, already set to the day or project you are looking at, and stays open for the next line.
- Four tabs in a floating dock, a header that stays put while you scroll, and small taps you can feel.

## What it does

- **Day, week, month and year**, each with room to plan and to look back.
- **Tasks, projects and goals that know each other.** A goal can count a habit, so ticking the day moves the year.
- **Works offline.** Everything is saved on the device first, then synced through your Google account.
- **Reminders that ring with the app closed**, through a small Android app around the site.
- **Several reminders for one item**, any stretch before it.
- **Google Calendar, one way:** the Android app reads the phone’s calendar, and the laptop shows it too.
- **Goals of the year** with their progress, and whether you are on pace.
- **Photos** on tasks, events, projects and the day’s note.
- **Subtasks**, ticked in place, and a bin beside every task with a few seconds to change your mind.

<img src="docs/readme/laptop.webp" alt="The week on a laptop, seven days side by side" width="100%" />

On a laptop the week opens to seven columns and tasks are dragged between days. The keys work in the Arabic layout too: <kbd>N</kbd> adds, <kbd>/</kbd> searches, and <kbd>T</kbd> <kbd>W</kbd> <kbd>M</kbd> <kbd>Y</kbd> open today, the week, the month and the year.

## Run it

```bash
npm install
npm run dev          # against the real project (Google sign-in does not work from localhost)
npm run emulators    # Firebase on your machine
npm run dev:account  # the app against that local Firebase
npm test
```

## Publish it

```bash
npm run build
npx firebase-tools@16 deploy --only hosting,firestore:rules --project roznama-planner
```

## The Android app

A thin Capacitor shell opens the published site and adds the reminders, which survive a restart. Publishing the site therefore updates the phone too. The APK only needs rebuilding when `android/` or `capacitor.config.json` changes.

```bash
npx cap sync android
cd android
./gradlew :app:assembleRelease   # needs JDK 21
```

- Google sign-in needs the signing key’s fingerprint registered in the Firebase project, so a build from another machine must register its own.
- The debug build opens `http://localhost:5398` (`npx vite --mode emulator --port 5398 --host 127.0.0.1`, with `adb reverse` for ports 5398, 9199 and 8185). `RemindersTest` and `CalendarFeedTest` run on it.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/lib/remind.ts` | What rings, and when |
| `src/lib/sync.ts`, `src/cloud.ts` | Merging two devices, and talking to Firebase |
| `src/styles/base.css` | The colours: Qishani tile, petrol, apricot and pomegranate |
| `src/styles/desk.css`, `src/styles/phone.css` | What the laptop and the phone each do their own way |
| `src/leaf.tsx` | The paper: how a page tears, turns and hangs |
| `src/views/today-phone.tsx` | The phone’s first screen: the pad, the week strip, the day |
| `src/photos.ts` | Photos: shrunk on the device, then saved to the account |
| `src/lib/google.ts` | Google’s events, shown beside your own |
| `android/…/Reminders.java` | The phone’s saved list, and the ringing |
| `android/…/RefreshWorker.java` | Every quarter of an hour, reads what another device wrote |
| `firestore.rules` | Each account reads and writes its own data only |

The screenshots use sample data.
