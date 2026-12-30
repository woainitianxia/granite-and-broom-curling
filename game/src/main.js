// Application entry point: wires canvas renderer, input controller, Web Audio,
// broadcast scoreboard HUD, and modal overlays.

import { PHYSICS, TEAMS, getWeightZone } from './config.js';
import { SoundEngine } from './audio.js';
import { RinkRenderer } from './renderer.js';
import { InputController } from './input.js';
import { CurlingGame } from './game.js';

const canvas = document.getElementById('rink-canvas');
const stage = document.getElementById('stage');
const sound = new SoundEngine();
const renderer = new RinkRenderer(canvas);
const game = new CurlingGame(sound);

// DOM references
const el = {
  redScore: document.getElementById('red-score'),
  yellowScore: document.getElementById('yellow-score'),
  redPips: document.getElementById('red-pips'),
  yellowPips: document.getElementById('yellow-pips'),
  redHammer: document.getElementById('red-hammer'),
  yellowHammer: document.getElementById('yellow-hammer'),
  endBadge: document.getElementById('end-badge'),
  fgzBadge: document.getElementById('fgz-badge'),
  turnBadge: document.getElementById('turn-badge'),
  weightFill: document.getElementById('weight-fill'),
  weightSlider: document.getElementById('weight-slider'),
  weightLabel: document.getElementById('weight-label'),
  btnOutTurn: document.getElementById('btn-out-turn'),
  btnInTurn: document.getElementById('btn-in-turn'),
  btnAction: document.getElementById('btn-action'),
  btnMute: document.getElementById('btn-mute'),
  btnHelp: document.getElementById('btn-help'),
  btnRestart: document.getElementById('btn-restart'),
  titleModal: document.getElementById('title-modal'),
  endModal: document.getElementById('end-modal'),
  endTitle: document.getElementById('end-title'),
  endSubtitle: document.getElementById('end-subtitle'),
  endTableBody: document.getElementById('end-table-body'),
  btnNextEnd: document.getElementById('btn-next-end'),
  helpModal: document.getElementById('help-modal'),
  btnCloseHelp: document.getElementById('btn-close-help'),
};

function syncCanvasSize() {
  const rect = stage.getBoundingClientRect();
  renderer.resize(rect.width, rect.height, window.devicePixelRatio || 1);
}
window.addEventListener('resize', syncCanvasSize);
syncCanvasSize();

function renderPips(container, remaining, total, teamId) {
  let html = '';
  for (let i = 0; i < total; i++) {
    const cls = i < remaining ? 'pip filled ' + teamId : 'pip used';
    html += '<span class="' + cls + '"></span>';
  }
  container.innerHTML = html;
}

function updateHUD() {
  el.redScore.textContent = String(game.scores.red);
  el.yellowScore.textContent = String(game.scores.yellow);
  renderPips(el.redPips, game.stonesRemaining.red, PHYSICS.stonesPerTeam, 'red');
  renderPips(el.yellowPips, game.stonesRemaining.yellow, PHYSICS.stonesPerTeam, 'yellow');

  el.redHammer.classList.toggle('active', game.hammerTeam === 'red');
  el.yellowHammer.classList.toggle('active', game.hammerTeam === 'yellow');

  el.endBadge.textContent = game.isExtraEnd
    ? 'EXTRA END'
    : 'END ' + game.endNumber + ' / ' + game.totalEnds;

  el.fgzBadge.classList.toggle('active', game.fgzActive && game.phase !== 'TITLE');
  el.fgzBadge.textContent = game.fgzActive
    ? 'FGZ ACTIVE (' + (PHYSICS.fgzStones - game.stoneIndexInEnd) + ' left)'
    : 'OPEN PLAY';

  const team = TEAMS[game.currentTeam];
  el.turnBadge.textContent = game.phase === 'TITLE'
    ? 'READY TO PLAY'
    : team.name + (game.isHumanTurn ? ' TO THROW' : ' AI TURN');
  el.turnBadge.style.borderColor = team.highlight;

  const pct = ((game.aim.speed - PHYSICS.minSpeed) / (PHYSICS.maxSpeed - PHYSICS.minSpeed)) * 100;
  const zone = getWeightZone(game.aim.speed);
  el.weightFill.style.width = pct.toFixed(1) + '%';
  el.weightFill.style.background = zone.color;
  el.weightSlider.value = game.aim.speed.toFixed(2);
  el.weightLabel.textContent = zone.label + ' (' + Math.round(pct) + '%)';
  el.weightLabel.style.color = zone.color;

  el.btnOutTurn.classList.toggle('active', game.aim.spin < 0);
  el.btnInTurn.classList.toggle('active', game.aim.spin > 0);

  if (game.phase === 'SLIDING' && game.isHumanTurn) {
    el.btnAction.textContent = game.isSweeping ? 'SWEEPING!' : 'HOLD TO SWEEP';
    el.btnAction.classList.toggle('sweeping', game.isSweeping);
    el.btnAction.disabled = false;
  } else if (game.phase === 'AIMING' && game.isHumanTurn) {
    el.btnAction.textContent = 'DELIVER STONE (SPACE)';
    el.btnAction.classList.remove('sweeping');
    el.btnAction.disabled = false;
  } else {
    el.btnAction.textContent = game.phase === 'TITLE' ? 'READY TO PLAY' : (game.phase === 'END_SUMMARY' || game.phase === 'MATCH_OVER' ? 'END COMPLETE' : (game.phase === 'SLIDING' ? 'STONE IN PLAY' : 'AI SKIP THINKING'));
    el.btnAction.classList.remove('sweeping');
    el.btnAction.disabled = true;
  }

  // Modals
  el.titleModal.classList.toggle('hidden', game.phase !== 'TITLE');
  const showEnd = game.phase === 'END_SUMMARY' || game.phase === 'MATCH_OVER';
  el.endModal.classList.toggle('hidden', !showEnd);
  if (showEnd && game.lastEndSummary) {
    const s = game.lastEndSummary;
    if (game.phase === 'MATCH_OVER') {
      const winner = game.scores.red > game.scores.yellow ? TEAMS.red.name : TEAMS.yellow.name;
      el.endTitle.textContent = winner + ' WINS THE MATCH!';
      el.endSubtitle.textContent = 'Final Score: Crimson ' + game.scores.red + ' — Amber ' + game.scores.yellow;
      el.btnNextEnd.textContent = 'PLAY AGAIN';
    } else {
      el.endTitle.textContent = (s.isExtraEnd ? 'EXTRA END' : 'END ' + s.endNumber) + ' COMPLETE';
      if (s.scoringTeam) {
        el.endSubtitle.textContent =
          TEAMS[s.scoringTeam].name + ' scores ' + s.points + (s.points === 1 ? ' point' : ' points') +
          ' · ' + TEAMS[s.nextHammer].name + ' takes the Hammer';
      } else {
        el.endSubtitle.textContent = 'Blank End (0–0) · ' + TEAMS[s.nextHammer].name + ' retains the Hammer';
      }
      el.btnNextEnd.textContent = s.endNumber >= game.totalEnds ? 'START EXTRA END' : 'START END ' + (s.endNumber + 1);
    }

    let rows = '';
    for (const h of game.endHistory) {
      const rPts = h.scoringTeam === 'red' ? h.points : 0;
      const yPts = h.scoringTeam === 'yellow' ? h.points : 0;
      rows += '<tr><td>' + (h.isExtraEnd ? 'EX' : h.endNumber) + '</td><td>' + rPts + '</td><td>' + yPts + '</td><td>' + h.totalRed + ' – ' + h.totalYellow + '</td></tr>';
    }
    el.endTableBody.innerHTML = rows;
  }
}

// Controls binding
const input = new InputController(canvas, renderer, {
  canAim: () => game.phase === 'AIMING' && game.isHumanTurn,
  setAimAngle: (a) => game.setAimAngle(a),
  nudgeAimAngle: (d) => game.nudgeAimAngle(d),
  setSpeed: (s) => game.setSpeed(s),
  nudgeSpeed: (d) => game.nudgeSpeed(d),
  setSpin: (sp) => game.setSpin(sp),
  toggleMute: () => {
    sound.setMuted(!sound.muted);
    el.btnMute.textContent = sound.muted ? 'SOUND: OFF' : 'SOUND: ON';
  },
  toggleHelp: () => el.helpModal.classList.toggle('hidden'),
  restartMatch: () => {
    if (game.phase !== 'TITLE') game.startMatch();
  },
  onActionPress: () => {
    sound.ensureContext();
    if (game.phase === 'AIMING' && game.isHumanTurn) {
      game.deliverCurrentShot();
    } else if (game.phase === 'SLIDING' && game.isHumanTurn) {
      game.setSweeping(true);
    } else if (game.phase === 'END_SUMMARY') {
      game.advanceToNextEnd();
    } else if (game.phase === 'MATCH_OVER') {
      game.startMatch();
    }
  },
  onSweepRelease: () => game.setSweeping(false),
  onPointerDown: () => {
    sound.ensureContext();
    if (game.phase === 'SLIDING' && game.isHumanTurn) {
      game.setSweeping(true);
    }
  },
  onPointerUp: () => {
    if (game.phase === 'SLIDING') {
      game.setSweeping(false);
    } else if (game.phase === 'AIMING' && game.isHumanTurn) {
      game.deliverCurrentShot();
    }
  },
});

el.weightSlider.addEventListener('input', (e) => {
  game.setSpeed(parseFloat(e.target.value));
});
el.btnOutTurn.addEventListener('click', () => game.setSpin(-1));
el.btnInTurn.addEventListener('click', () => game.setSpin(1));
el.btnAction.addEventListener('pointerdown', () => {
  sound.ensureContext();
  if (game.phase === 'AIMING' && game.isHumanTurn) {
    game.deliverCurrentShot();
  } else if (game.phase === 'SLIDING' && game.isHumanTurn) {
    game.setSweeping(true);
  }
});
window.addEventListener('pointerup', () => game.setSweeping(false));
el.btnMute.addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  el.btnMute.textContent = sound.muted ? 'SOUND: OFF' : 'SOUND: ON';
});
el.btnHelp.addEventListener('click', () => el.helpModal.classList.toggle('hidden'));
el.btnCloseHelp.addEventListener('click', () => el.helpModal.classList.add('hidden'));
el.btnRestart.addEventListener('click', () => game.resetToTitle());
el.btnNextEnd.addEventListener('click', () => {
  if (game.phase === 'MATCH_OVER') game.startMatch();
  else game.advanceToNextEnd();
});

// Title screen option pills
let chosenMode = '1p';
let chosenDiff = 'pro';
let chosenEnds = 4;
document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    chosenMode = btn.dataset.mode;
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});
document.querySelectorAll('[data-diff]').forEach((btn) => {
  btn.addEventListener('click', () => {
    chosenDiff = btn.dataset.diff;
    document.querySelectorAll('[data-diff]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});
document.querySelectorAll('[data-ends]').forEach((btn) => {
  btn.addEventListener('click', () => {
    chosenEnds = parseInt(btn.dataset.ends, 10);
    document.querySelectorAll('[data-ends]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});
document.getElementById('btn-start-match').addEventListener('click', () => {
  sound.ensureContext();
  game.startMatch({ mode: chosenMode, difficulty: chosenDiff, totalEnds: chosenEnds });
});

// Optional URL query showcase preset for reproducible play-testing & capture
const params = new URLSearchParams(window.location.search);
const preset = params.get('showcase');
if (preset) {
  game.loadShowcaseState(preset);
}
window.__curling = { game, renderer };

// Main loop
let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  if (!preset) {
    input.update(dt);
    game.update(dt);
  }
  renderer.render(game);
  updateHUD();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
