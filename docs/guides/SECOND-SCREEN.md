# The second screen

A student with two monitors can keep the talk on one while they work through the lab on the other. On a lab, a talk, a
note or a video, **Open on second screen** opens a second reader window; from then on it follows the lab the first
window is on. The button is hidden on phones and small tablets, which have nowhere to put a second window.

## What it shows

For a lab, the second window shows the first of these there is:

1. what the lecturer paired with the lab step the student is on;
2. what the lecturer paired with the lab;
3. the only talk in the lab's own folder;
4. what the student last picked for that lab;
5. a list of the topic's talks, notes and videos to pick from.

Moving to another step of the same lab changes it only when that step is paired. **Keep this page** holds the window
where it is until the student presses it again. Nothing locked or hidden is ever shown or listed.

## Pairing a lab

Most labs need nothing: a lab beside one talk already goes with it. To choose, put `secondScreen:` in the front matter
of the lab's **first** step, with the name of the folder to show:

```md
---
secondScreen: talk-1
---
# Setup
```

Or say what goes with each step. `#12` opens a talk on slide 12:

```md
---
secondScreen:
  show: talk-1
  steps:
    Setup: talk-1#3
    Deploy: talk-2#12
---
# Setup
```

- A folder is a talk, panel talk, note or video in the same topic. The one beside the lab wins; if two others share a
  name, write the folder above it too, like `unit-2/talk-1`.
- A step is named as its file is: `Setup` for `01.Setup.md` (`01.Setup` works too).
- `tutors validate` reports a folder, step or slide that is not there as rule V024. The reader ignores one it cannot
  find.

Any link to a talk can open it on a slide: add `#slide-12` to the address. A PDF then opens in the browser reader,
because Adobe's viewer cannot be told which slide to start on.

## Placing the window

Chrome and Edge ask once whether Tutors may manage windows on every display. If the student allows it, the second
window fills the monitor the first one is not on. In Firefox and Safari, or if the student says no, they drag it there
themselves. If the browser blocks the new window, the reader says so and gives a link; a page opened from that link is
an ordinary tab and does not follow.

## What is recorded

With both windows in view, time is recorded from the first window alone, so an hour with two windows is an hour. While
the first window is minimised or closed, the second records instead. Tutors Live shows where the first window is, and a
page the second window followed to is not counted as one the student opened.

## How it works

`secondScreen` in `src/services/community/src/services/second-screen.svelte.ts` holds the pair: the two windows talk
over a `BroadcastChannel`, so nothing goes to a server and it works signed out. The second window is told apart by its
`window.name`, which survives a reload; it is not in the address, because a video page reads its whole query string as
the video's id. What goes beside a lab is worked out in `src/course/model/src/services/second-screen.ts`.
