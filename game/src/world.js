// The race: four cars on the circuit, arcade physics, lap counting by centreline progress,
// and rival drivers who follow the racing line with a little rubber-banding.
import { CAR, LAPS, PLAYER, RIVALS, STEP, TRACK_HALF } from './config.js';
import { SAMPLES, centreDistance, curvatureAt, lateralOffset, nearestSample } from './track.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_OFFTRACK = 4;

/** Grid slots: samples behind the start line, staggered left/right. */
const GRID = [
  { back: 26, lat: -26 },
  { back: 26, lat: 26 },
  { back: 62, lat: -26 },
  { back: 62, lat: 26 },
];

function makeCar(def, isPlayer) {
  return {
    name: def.name,
    color: def.color,
    stripe: def.stripe,
    pace: def.pace,
    isPlayer,
    x: 0,
    y: 0,
    angle: 0,
    speed: 0,
    sample: 0,
    lap: 0,
    lapStart: 0,
    lapTimes: [],
    finished: false,
    finishTime: 0,
    offTrack: false,
    checkpoint: false,
    aiOffset: 0,
    aiOffsetTarget: 0,
  };
}

export function createWorld(random) {
  const cars = [makeCar(PLAYER, true), ...RIVALS.map((r) => makeCar(r, false))];
  const state = {
    cars,
    time: 0,
    countdown: 0,
    racing: false,
    over: false,
    winner: null,
    results: [],
    seed: 0,
  };

  function placeOnGrid() {
    const n = SAMPLES.length;
    cars.forEach((car, index) => {
      const slot = GRID[index];
      const s = SAMPLES[(n - slot.back) % n];
      car.x = s.x + s.nx * slot.lat;
      car.y = s.y + s.ny * slot.lat;
      car.angle = Math.atan2(s.ty, s.tx);
      car.speed = 0;
      car.sample = (n - slot.back) % n;
      car.lap = 0;
      car.lapStart = 0;
      car.lapTimes = [];
      car.finished = false;
      car.finishTime = 0;
      car.offTrack = false;
      car.checkpoint = false;
      car.aiOffset = RIVALS[index - 1] ? RIVALS[index - 1].offset : 0;
      car.aiOffsetTarget = car.aiOffset;
    });
  }

  function reset(seed) {
    state.seed = seed;
    state.time = 0;
    state.countdown = 0;
    state.racing = false;
    state.over = false;
    state.winner = null;
    state.results = [];
    placeOnGrid();
  }

  /** Total distance covered, for ranking: lap * loop + sample. */
  function progress(car) {
    return car.lap * SAMPLES.length + car.sample;
  }

  function rankOf(car) {
    let rank = 1;
    for (const other of cars) {
      if (other === car) continue;
      if (other.finished && !car.finished) rank += 1;
      else if (!other.finished && !car.finished && progress(other) > progress(car)) rank += 1;
      else if (other.finished && car.finished && other.finishTime < car.finishTime) rank += 1;
    }
    return rank;
  }

  function player() {
    return cars[0];
  }

  function stepCar(car, dt, steer, throttle, brake) {
    const onTrack = centreDistance(car.x, car.y, car.sample) <= TRACK_HALF + 6;
    car.offTrack = !onTrack;
    const maxSpeed = onTrack ? CAR.maxSpeed * car.pace : CAR.offTrackMax;
    if (throttle > 0) car.speed += CAR.accel * throttle * dt;
    if (brake > 0) {
      if (car.speed > 5) car.speed -= CAR.brake * brake * dt;
      else car.speed -= CAR.accel * 0.5 * brake * dt; // reverse
    }
    // Rolling drag, heavier off the asphalt.
    car.speed -= car.speed * (onTrack ? 0.28 : 1.15) * dt;
    if (car.speed > maxSpeed) car.speed = maxSpeed;
    if (car.speed < -CAR.reverseMax) car.speed = -CAR.reverseMax;
    // Steering bites harder at low speed, less at full tilt.
    const grip = Math.min(1, Math.abs(car.speed) / 200 + 0.25);
    const damp = 1 - Math.min(0.45, Math.abs(car.speed) / CAR.maxSpeed) * 0.45;
    car.angle += steer * CAR.steerRate * grip * damp * dt * Math.sign(car.speed || 1);
    car.x += Math.cos(car.angle) * car.speed * dt;
    car.y += Math.sin(car.angle) * car.speed * dt;
    // Soft wall: the verge pushes the car back and scrubs speed, never a dead stop.
    const d = centreDistance(car.x, car.y, nearestSample(car.x, car.y, car.sample));
    if (d > TRACK_HALF + 10) {
      const s = SAMPLES[nearestSample(car.x, car.y, car.sample)];
      const lat = lateralOffset(car.x, car.y, nearestSample(car.x, car.y, car.sample));
      const push = d - (TRACK_HALF + 10);
      const sign = lat >= 0 ? 1 : -1;
      car.x -= s.nx * sign * push;
      car.y -= s.ny * sign * push;
      car.speed *= 0.72;
    }
    car.sample = nearestSample(car.x, car.y, car.sample);
  }

  /** Lap counting: a lap counts only after the mid-circuit checkpoint, then the line. */
  function updateLap(car, events) {
    const n = SAMPLES.length;
    if (!car.checkpoint && car.sample > n / 2 && car.sample < (n * 3) / 4) car.checkpoint = true;
    if (car.checkpoint && car.sample < n / 8 && state.time > 0.5) {
      // Crossed the line after the checkpoint: lap done.
      const lapTime = state.time - car.lapStart;
      car.lapTimes.push(lapTime);
      car.lap += 1;
      car.lapStart = state.time;
      car.checkpoint = false;
      if (car.isPlayer) events |= EVENT_LAP;
      if (car.lap >= LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = state.time;
        state.results.push(car);
        if (car.isPlayer) events |= EVENT_FINISH;
        if (state.results.length === cars.length) state.over = true;
      }
    }
    return events;
  }

  /** Rival steering: chase a point ahead on the racing line, ease off for tight corners. */
  function aiDrive(car, dt) {
    const n = SAMPLES.length;
    // Drift the lateral offset slowly so rivals don't sit on one line.
    if (Math.abs(car.aiOffset - car.aiOffsetTarget) < 1) {
      car.aiOffsetTarget = (Math.sin(state.time * 0.13 + car.name.length * 2.1) * 26) | 0;
    }
    car.aiOffset += (car.aiOffsetTarget - car.aiOffset) * Math.min(1, dt * 0.5);
    const look = SAMPLES[(car.sample + 22) % n];
    const tx = look.x + look.nx * car.aiOffset;
    const ty = look.y + look.ny * car.aiOffset;
    const want = Math.atan2(ty - car.y, tx - car.x);
    let diff = want - car.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, diff * 2.4));
    const curve = Math.abs(curvatureAt(car.sample, 30));
    let target = CAR.maxSpeed * car.pace * (curve > 0.35 ? 0.62 : curve > 0.18 ? 0.82 : 1);
    // Rubber band: a rival far behind the player finds a little pace, one far ahead loses some.
    const gap = progress(player()) - progress(car);
    if (gap > 500) target *= 1.06;
    else if (gap < -500) target *= 0.95;
    const throttle = car.speed < target ? 1 : 0;
    const brake = car.speed > target * 1.08 || Math.abs(diff) > 1.1 ? 1 : 0;
    return { steer, throttle, brake };
  }

  function resolveCollisions() {
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = CAR.radius * 2 - 4;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          a.speed *= 0.94;
          b.speed *= 0.94;
        }
      }
    }
  }

  /**
   * Advance the world one fixed step. `drive` is the player's {steer, throttle, brake};
   * during the countdown cars hold still. Returns an event bitmask.
   */
  function step(dt, drive, autopilot) {
    let events = 0;
    if (!state.racing) return events;
    state.time += dt;
    for (const car of cars) {
      if (car.finished) continue;
      if (car.isPlayer) {
        if (autopilot) {
          const d = aiDrive({ ...car, pace: 1, name: 'You' }, dt);
          // aiDrive reads state.time; drive the real car with its answer.
          stepCar(car, dt, d.steer, d.throttle, d.brake);
        } else {
          stepCar(car, dt, drive.steer, drive.throttle, drive.brake);
        }
      } else {
        const d = aiDrive(car, dt);
        stepCar(car, dt, d.steer, d.throttle, d.brake);
      }
      events = updateLap(car, events);
    }
    resolveCollisions();
    // Everyone home: the race is over once the player finishes, even if a rival is still out.
    if (player().finished && !state.over) state.over = true;
    return events;
  }

  /** Start the 3-2-1 countdown; cars go on GO. */
  function startCountdown() {
    state.countdown = 3.2;
    state.racing = false;
    state.time = 0;
    for (const car of cars) car.lapStart = 0;
  }

  /** Tick the countdown; returns true on the frame it hits GO. */
  function tickCountdown(dt) {
    if (state.racing) return false;
    state.countdown -= dt;
    if (state.countdown <= 0) {
      state.racing = true;
      state.time = 0;
      for (const car of cars) car.lapStart = 0;
      return true;
    }
    return false;
  }

  return {
    state,
    reset,
    step,
    stepCar,
    aiDrive,
    startCountdown,
    tickCountdown,
    progress,
    rankOf,
    player,
    placeOnGrid,
  };
}
