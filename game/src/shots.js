// The screenshot scenes behind ?shot=start|play|duel|end. Each one plays the real rules
// forward from a fresh grid for a fixed number of steps, steered by the same racing-line
// driver the rivals use, so the frame is what a real race looks like and the same seed
// always gives the same frame.
import { STEP } from './config.js';
import { EVENT_FINISH } from './world.js';
import { SCREEN_COUNTDOWN, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';

const START_SECONDS = 2;
const PLAY_SECONDS = 16;
const DUEL_SECONDS = 30;
const END_LIMIT_SECONDS = 600;
const SAMPLE = STEP;

/** Run the world forward with the player on autopilot until `seconds` pass or it finishes. */
function driveForward(world, seconds) {
  const steps = Math.floor(seconds / SAMPLE);
  for (let index = 0; index < steps; index += 1) {
    const events = world.step(SAMPLE, { steer: 0, throttle: 0, brake: 0 }, true);
    if (events & EVENT_FINISH) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * Any name other than play/duel/end is the title scene.
 */
export function stageShot(name, world) {
  world.reset(1);
  if (name !== 'play' && name !== 'duel' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / SAMPLE; index += 1) world.step(SAMPLE, { steer: 0, throttle: 0, brake: 0 }, false);
    return { screen: SCREEN_TITLE };
  }
  // Skip the countdown: the race is already running in every action scene.
  world.state.racing = true;
  world.state.time = 0;
  for (const car of world.state.cars) car.lapStart = 0;
  if (name === 'play') {
    driveForward(world, PLAY_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'duel') {
    world.reset(11);
    world.state.racing = true;
    world.state.time = 0;
    for (const car of world.state.cars) car.lapStart = 0;
    driveForward(world, DUEL_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  driveForward(world, END_LIMIT_SECONDS);
  return { screen: world.state.over || world.player().finished ? SCREEN_RESULTS : SCREEN_PLAY };
}
