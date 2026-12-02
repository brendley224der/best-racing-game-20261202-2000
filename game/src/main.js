// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between five screens: title, countdown, play, paused and results.
//
// ?seed=N fixes the rival behaviour. ?shot=start|play|duel|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot. window.__race exposes live state for automated play-tests.
import { BEST_KEY, CAR, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FINISH, EVENT_LAP } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { BUTTONS, createRenderer, SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function inButton(click, button) {
  return click.x >= button.x && click.x <= button.x + button.w && click.y >= button.y && click.y <= button.y + button.h;
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, readBest());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastCount = 4;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.reset(seed);
    world.startCountdown();
    accumulator = 0;
    lastCount = 4;
    screen = SCREEN_COUNTDOWN;
    announce('Get ready. 3, 2, 1, go.');
  }

  function finishRace() {
    screen = SCREEN_RESULTS;
    const me = world.player();
    if (me.finishTime > 0 && (best === 0 || me.finishTime * 1000 < best)) {
      best = Math.round(me.finishTime * 1000);
      saveBest(best);
    }
    audio.engineOff();
    audio.finishFanfare();
    const rank = world.state.results.indexOf(me) + 1;
    announce(`Finished ${rank === 1 ? 'first' : `in place ${rank}`}. Time ${renderer.fmtTime(me.finishTime)}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    const clicks = input.takeClicks();
    if (actions & ACTION_CONFIRM) audio.unlock();
    if (screen === SCREEN_TITLE) {
      const clickedStart = clicks.some((c) => inButton(c, BUTTONS.start));
      if ((actions & ACTION_CONFIRM) || clickedStart) startRace();
    } else if (screen === SCREEN_RESULTS) {
      const clickedAgain = clicks.some((c) => inButton(c, BUTTONS.again));
      if ((actions & ACTION_CONFIRM) || clickedAgain) startRace();
    } else if (screen === SCREEN_COUNTDOWN) {
      // Nothing to press; the lights do the talking.
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.engineOff();
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    if (screen === SCREEN_COUNTDOWN) {
      const count = Math.ceil(world.state.countdown);
      if (count !== lastCount && count >= 1 && count <= 3) {
        audio.countBeep();
        lastCount = count;
      }
      if (world.tickCountdown(STEP)) {
        screen = SCREEN_PLAY;
        audio.goBeep();
        announce('Go!');
      }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const events = world.step(STEP, input.drive(), false);
    if (events & EVENT_LAP) {
      audio.lapChime();
      const me = world.player();
      announce(`Lap ${me.lap + 1}.`);
    }
    if (events & EVENT_FINISH) finishRace();
    else if (world.state.over) finishRace();
    audio.engine(Math.min(1, Math.abs(world.player().speed) / CAR.maxSpeed));
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best);
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.engineOff();
      announce('Paused.');
    }
  });

  // Live state for automated play-tests (and nothing else reads it).
  window.__race = {
    screen: () => screen,
    state: () => world.state,
    player: () => {
      const me = world.player();
      return { x: me.x, y: me.y, angle: me.angle, speed: me.speed, lap: me.lap, finished: me.finished, sample: me.sample };
    },
    rank: () => world.rankOf(world.player()),
  };

  announce('Ember Circuit. Press Space or click Start Race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
