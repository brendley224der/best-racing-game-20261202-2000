// Every pixel: the circuit, the cars, the HUD and the screens. The canvas is a fixed
// 1280x720 logical area scaled to the window; all drawing happens in that space.
import { CAR, FIELD, LAPS, PALETTE, FONT, TRACK_HALF } from './config.js';
import { SAMPLES, curvatureAt } from './track.js';

export const SCREEN_TITLE = 0;
export const SCREEN_COUNTDOWN = 1;
export const SCREEN_PLAY = 2;
export const SCREEN_PAUSED = 3;
export const SCREEN_RESULTS = 4;

/** Clickable buttons, in logical coordinates; input.js reports clicks against these. */
export const BUTTONS = {
  start: { x: 490, y: 520, w: 300, h: 64 },
  again: { x: 490, y: 560, w: 300, h: 64 },
};

const CHECKS = 8;

function fmtTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const decorations = buildDecorations();

  function buildDecorations() {
    // Trees and tyre stacks, placed once with a fixed seed so the track looks the same
    // every visit: only where they are well clear of the asphalt.
    let seed = 1234567;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const trees = [];
    const stacks = [];
    let guard = 0;
    while (trees.length < 46 && guard < 4000) {
      guard += 1;
      const x = 60 + rnd() * (FIELD.width - 120);
      const y = 60 + rnd() * (FIELD.height - 120);
      let clear = true;
      for (let i = 0; i < SAMPLES.length; i += 6) {
        const s = SAMPLES[i];
        if (Math.hypot(x - s.x, y - s.y) < TRACK_HALF + 42) {
          clear = false;
          break;
        }
      }
      if (clear) trees.push({ x, y, r: 12 + rnd() * 10 });
    }
    // Tyre stacks guard the outside of the two tightest corners.
    const corners = [...SAMPLES.keys()]
      .filter((i) => i % 8 === 0)
      .sort((a, b) => Math.abs(curvatureAt(b, 20)) - Math.abs(curvatureAt(a, 20)))
      .slice(0, 2);
    for (const i of corners) {
      const s = SAMPLES[i];
      for (let k = -1; k <= 1; k += 1) {
        stacks.push({ x: s.x + s.nx * (TRACK_HALF + 26) + s.tx * k * 26, y: s.y + s.ny * (TRACK_HALF + 26) + s.ty * k * 26 });
      }
    }
    return { trees, stacks };
  }

  function fit() {
    const scale = Math.min(canvas.clientWidth / FIELD.width, canvas.clientHeight / FIELD.height);
    canvas.width = Math.round(FIELD.width * scale * (window.devicePixelRatio || 1));
    canvas.height = Math.round(FIELD.height * scale * (window.devicePixelRatio || 1));
    ctx.setTransform(canvas.width / FIELD.width, 0, 0, canvas.height / FIELD.height, 0, 0);
  }

  function pathThrough(offset, close = true) {
    ctx.beginPath();
    for (let i = 0; i < SAMPLES.length; i += 1) {
      const s = SAMPLES[i];
      const x = s.x + s.nx * offset;
      const y = s.y + s.ny * offset;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    if (close) ctx.closePath();
  }

  function drawTrack() {
    // Grass with a mown chequer.
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.grassDark;
    for (let gx = 0; gx < 8; gx += 1) {
      for (let gy = 0; gy < 5; gy += 1) {
        if ((gx + gy) % 2 === 0) ctx.fillRect(gx * 160, gy * 144, 160, 144);
      }
    }
    // Sand runoff outside the two fastest corners.
    ctx.fillStyle = PALETTE.sand;
    for (const s of [SAMPLES[120], SAMPLES[300]]) {
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, 150, 90, Math.atan2(s.ty, s.tx), 0, Math.PI * 2);
      ctx.fill();
    }
    // Trees, tyre stacks, grandstand.
    for (const t of decorations.trees) {
      ctx.fillStyle = PALETTE.treeDark;
      ctx.beginPath();
      ctx.arc(t.x + 3, t.y + 4, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.tree;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const s of decorations.stacks) {
      ctx.fillStyle = '#22252c';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a3f47';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Grandstand beside the main straight.
    const g = SAMPLES[0];
    ctx.save();
    ctx.translate(g.x - g.nx * (TRACK_HALF + 78), g.y - g.ny * (TRACK_HALF + 78));
    ctx.rotate(Math.atan2(g.ty, g.tx));
    ctx.fillStyle = PALETTE.grandstand;
    ctx.fillRect(-90, -26, 180, 52);
    ctx.fillStyle = '#a06a45';
    for (let i = 0; i < 6; i += 1) ctx.fillRect(-84 + i * 30, -20, 24, 40);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 15px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('EMBER GRANDSTAND', 0, 4);
    ctx.restore();
    // Asphalt: pale edge, dark surface, dashed centre line.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = PALETTE.edge;
    ctx.lineWidth = TRACK_HALF * 2 + 8;
    pathThrough(0);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK_HALF * 2;
    pathThrough(0);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.asphaltDark;
    ctx.lineWidth = TRACK_HALF * 2 - 34;
    pathThrough(0);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.centre;
    ctx.lineWidth = 4;
    ctx.setLineDash([26, 30]);
    pathThrough(0);
    ctx.stroke();
    ctx.setLineDash([]);
    // Red/white kerbs on the outside of the sharpest corners.
    const kerbAt = [...SAMPLES.keys()]
      .filter((i) => i % 6 === 0)
      .filter((i) => Math.abs(curvatureAt(i, 18)) > 0.22)
      .slice(0, 60);
    for (const i of kerbAt) {
      const s = SAMPLES[i];
      const side = curvatureAt(i, 18) > 0 ? 1 : -1;
      ctx.fillStyle = (Math.floor(i / 6) % 2 === 0) ? PALETTE.kerbRed : PALETTE.kerbWhite;
      ctx.beginPath();
      ctx.arc(s.x + s.nx * side * (TRACK_HALF + 2), s.y + s.ny * side * (TRACK_HALF + 2), 7, 0, Math.PI * 2);
      ctx.fill();
    }
    drawStartLine();
  }

  function drawStartLine() {
    const s = SAMPLES[0];
    const w = 12;
    const rows = 2;
    const cols = CHECKS;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.atan2(s.ty, s.tx));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? PALETTE.checkLight : PALETTE.checkDark;
        ctx.fillRect(-w / 2 + r * (w / rows), -TRACK_HALF + c * ((TRACK_HALF * 2) / cols), w / rows, (TRACK_HALF * 2) / cols);
      }
    }
    ctx.restore();
  }

  function drawCar(car, isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 4, CAR.length / 2 + 2, CAR.width / 2 + 3, 0, 0, Math.PI * 2);
    ctx.fill();
    // Body.
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 6);
    ctx.fill();
    // Nose + spoiler.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(CAR.length / 2 - 6, -CAR.width / 2, 6, CAR.width);
    ctx.fillRect(-CAR.length / 2 - 3, -CAR.width / 2 - 2, 5, CAR.width + 4);
    // Racing stripe.
    ctx.fillStyle = car.stripe;
    ctx.fillRect(-CAR.length / 2 + 4, -3, CAR.length - 8, 6);
    // Cockpit.
    ctx.fillStyle = '#18202c';
    ctx.beginPath();
    ctx.roundRect(-4, -7, 12, 14, 4);
    ctx.fill();
    ctx.fillStyle = '#9fd8ff';
    ctx.beginPath();
    ctx.roundRect(-2, -6, 8, 12, 3);
    ctx.fill();
    // Player marker.
    if (isPlayer) {
      ctx.fillStyle = PALETTE.accent;
      ctx.beginPath();
      ctx.moveTo(0, -CAR.width / 2 - 16);
      ctx.lineTo(-6, -CAR.width / 2 - 26);
      ctx.lineTo(6, -CAR.width / 2 - 26);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  function drawHud(world, screen, bestMs) {
    const me = world.player();
    const rank = world.rankOf(me);
    const lap = Math.min(me.lap + 1, LAPS);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // Top-left: lap + position.
    panel(14, 12, 250, 64);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 26px ' + FONT;
    ctx.fillText(`LAP ${lap}/${LAPS}`, 28, 40);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 26px ' + FONT;
    ctx.fillText(ordinal(rank), 150, 40);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '15px ' + FONT;
    ctx.fillText('POSITION', 150, 62);
    // Top-centre: race time.
    panel(515, 12, 250, 64);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 26px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(fmtTime(world.state.time), 640, 40);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '15px ' + FONT;
    ctx.fillText('RACE TIME', 640, 62);
    ctx.textAlign = 'left';
    // Top-right: best lap.
    const bestLap = me.lapTimes.length > 0 ? Math.min(...me.lapTimes) : 0;
    panel(1016, 12, 250, 64);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 26px ' + FONT;
    ctx.fillText(bestLap > 0 ? fmtTime(bestLap) : '--:--.---', 1030, 40);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '15px ' + FONT;
    ctx.fillText('BEST LAP', 1030, 62);
    // Bottom-right: speed.
    const kmh = Math.round(Math.abs(me.speed) * CAR.kmh);
    panel(1070, 606, 196, 100);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 44px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText(String(kmh), 1228, 662);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '15px ' + FONT;
    ctx.fillText('km/h', 1228, 688);
    ctx.fillStyle = '#2a2f38';
    ctx.fillRect(1084, 692, 168, 6);
    ctx.fillStyle = PALETTE.accent;
    ctx.fillRect(1084, 692, 168 * Math.min(1, Math.abs(me.speed) / CAR.maxSpeed), 6);
    ctx.textAlign = 'left';
    // Off-track warning.
    if (me.offTrack && screen === SCREEN_PLAY) {
      ctx.fillStyle = '#ffd23e';
      ctx.font = 'bold 20px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — SLOWING DOWN', 640, 700);
      ctx.textAlign = 'left';
    }
    drawMinimap(world);
  }

  function drawMinimap(world) {
    const w = 190;
    const h = 106;
    const x0 = 14;
    const y0 = 600;
    panel(x0, y0, w, h);
    const sx = (w - 16) / FIELD.width;
    const sy = (h - 16) / FIELD.height;
    const s = Math.min(sx, sy);
    const ox = x0 + (w - FIELD.width * s) / 2;
    const oy = y0 + (h - FIELD.height * s) / 2;
    ctx.strokeStyle = '#d8d3c0';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < SAMPLES.length; i += 4) {
      const px = ox + SAMPLES[i].x * s;
      const py = oy + SAMPLES[i].y * s;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    for (const car of world.state.cars) {
      ctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * s, oy + car.y * s, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#e5484d';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function overlay(title, lines, button, buttonLabel) {
    ctx.fillStyle = 'rgba(10, 14, 20, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 64px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(title, 640, 250);
    ctx.font = '22px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    lines.forEach((line, i) => ctx.fillText(line, 640, 300 + i * 34));
    if (button) {
      ctx.fillStyle = PALETTE.accent;
      ctx.beginPath();
      ctx.roundRect(button.x, button.y, button.w, button.h, 12);
      ctx.fill();
      ctx.fillStyle = '#1a1206';
      ctx.font = 'bold 26px ' + FONT;
      ctx.fillText(buttonLabel, 640, button.y + 42);
    }
    ctx.textAlign = 'left';
  }

  function draw(world, screen, bestMs) {
    const state = world.state;
    fit();
    drawTrack();
    for (const car of state.cars) drawCar(car, car.isPlayer);
    if (screen === SCREEN_TITLE) {
      overlay(
        'EMBER CIRCUIT',
        ['Sunset Grand Prix — 3 laps, 4 drivers, one finish line.', 'W / Up — accelerate    S / Down — brake    A D — steer    P — pause', 'Click START RACE or press Space.'],
        BUTTONS.start,
        'START RACE',
      );
      if (bestMs > 0) {
        ctx.fillStyle = PALETTE.accent;
        ctx.font = 'bold 20px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText(`Best race: ${fmtTime(bestMs / 1000)}`, 640, 470);
        ctx.textAlign = 'left';
      }
    } else if (screen === SCREEN_COUNTDOWN) {
      drawHud(world, screen, bestMs);
      const n = Math.ceil(state.countdown);
      ctx.fillStyle = n === 0 ? '#7CFC66' : PALETTE.text;
      ctx.font = 'bold 120px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText(state.countdown > 0.2 ? String(Math.max(1, n)) : 'GO!', 640, 380);
      ctx.textAlign = 'left';
    } else if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawHud(world, screen, bestMs);
      if (screen === SCREEN_PAUSED) {
        overlay('PAUSED', ['Press P or click to keep racing.'], null, '');
      }
    } else if (screen === SCREEN_RESULTS) {
      drawResults(state, bestMs);
    }
  }

  function drawResults(state, bestMs) {
    const me = state.cars[0];
    const rank = state.results.indexOf(me) + 1 || 4;
    const lines = [
      `Total time  ${fmtTime(me.finishTime)}`,
      `Best lap  ${me.lapTimes.length ? fmtTime(Math.min(...me.lapTimes)) : '--:--.---'}`,
      `Best race  ${bestMs > 0 ? fmtTime(bestMs / 1000) : '--:--.---'}`,
    ];
    const title = rank === 1 ? 'YOU WIN!' : `FINISHED ${ordinal(rank).toUpperCase()}`;
    overlay(title, lines, BUTTONS.again, 'RACE AGAIN');
    // Standings.
    ctx.font = '20px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'center';
    state.results.forEach((car, i) => {
      ctx.fillText(`${ordinal(i + 1)}  ${car.name}  —  ${fmtTime(car.finishTime)}`, 640, 420 + i * 30);
    });
    ctx.textAlign = 'left';
  }

  return { draw, fit, fmtTime };
}
