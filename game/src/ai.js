// Strategic AI Skip: evaluates house state, FGZ, hammer, and remaining stones,
// then runs physics rollouts to select optimal draw, guard, freeze, or takeout shots.

import { SHEET, PHYSICS, AI_DIFFICULTY } from "./config.js";
import { simulateShot, isInFreeGuardZone, isInHouse, distanceToButton, resolveShotRules, cloneStones } from "./physics.js";
import { evaluateHouse } from "./scoring.js";

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Generate candidate shot plans (draw, guard, freeze, takeout) and pick the highest-scoring one
 * via fast physics simulation rollouts.
 */
export function chooseAiShot({
  stones,
  aiTeam,
  hammerTeam,
  stoneIndexInEnd,
  difficultyId = "pro",
  rng = Math.random,
}) {
  const oppTeam = aiTeam === "red" ? "yellow" : "red";
  const diff = AI_DIFFICULTY[difficultyId] || AI_DIFFICULTY.pro;
  const fgzActive = stoneIndexInEnd < PHYSICS.fgzStones;
  const houseNow = evaluateHouse(stones);
  const candidates = [];

  // 1. Draw to the button (both turns)
  candidates.push(
    { call: "DRAW TO BUTTON", targetX: SHEET.teeX - 0.15, targetY: SHEET.centerY, spin: 1, weightHint: 6.62 },
    { call: "DRAW TO BUTTON", targetX: SHEET.teeX - 0.15, targetY: SHEET.centerY, spin: -1, weightHint: 6.62 },
    { call: "TOP 4-FOOT DRAW", targetX: SHEET.teeX - 0.75, targetY: SHEET.centerY - 0.35, spin: 1, weightHint: 6.45 },
    { call: "TOP 4-FOOT DRAW", targetX: SHEET.teeX - 0.75, targetY: SHEET.centerY + 0.35, spin: -1, weightHint: 6.45 },
  );

  // 2. Strategic Center Guard (early end when without hammer or protecting shot rock)
  if (stoneIndexInEnd <= 4 || (houseNow.scoringTeam === aiTeam && stoneIndexInEnd < 8)) {
    candidates.push(
      { call: "CENTER GUARD", targetX: SHEET.teeX - 4.7, targetY: SHEET.centerY, spin: 1, weightHint: 5.72 },
      { call: "CORNER GUARD", targetX: SHEET.teeX - 4.4, targetY: SHEET.centerY - 1.5, spin: 1, weightHint: 5.80 },
      { call: "CORNER GUARD", targetX: SHEET.teeX - 4.4, targetY: SHEET.centerY + 1.5, spin: -1, weightHint: 5.80 },
    );
  }

  // 3. Takeout / Hit & Roll against opponent stones in the house (or non-FGZ guards)
  const oppTargets = stones
    .filter((s) => s.active && s.team === oppTeam && (isInHouse(s) || !fgzActive))
    .sort((a, b) => distanceToButton(a) - distanceToButton(b))
    .slice(0, 3);

  for (const t of oppTargets) {
    for (const spin of [1, -1]) {
      for (const w of [8.2, 9.3]) {
        candidates.push({
          call: w > 8.8 ? "PEEL TAKEOUT" : "HIT & ROLL",
          targetX: t.x,
          targetY: t.y,
          spin,
          weightHint: w,
          isTakeout: true,
        });
      }
    }
    // Freeze right in front of opponent's shot rock
    candidates.push({
      call: "FREEZE",
      targetX: t.x - SHEET.stoneR * 2.1,
      targetY: t.y,
      spin: t.y >= SHEET.centerY ? -1 : 1,
      weightHint: 6.52,
    });
  }

  let best = null;
  let bestScore = -Infinity;
  const preShot = cloneStones(stones);

  for (const c of candidates) {
    // Estimate aim angle compensating for curl over travel distance
    const dx = c.targetX - SHEET.releaseX;
    const dy = c.targetY - SHEET.centerY;
    const baseAngle = Math.atan2(dy, dx);
    // Curl bends +y when spin = +1, so aim slightly negative to bend into target
    const curlComp = c.isTakeout ? -c.spin * 0.028 : -c.spin * 0.068;
    const aimAngle = clamp(baseAngle + curlComp, -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle);
    const speed = clamp(c.weightHint, PHYSICS.minSpeed, PHYSICS.maxSpeed);

    // Quick 2-step angle refinement for accurate aiming
    let tunedAngle = aimAngle;
    let tunedSpeed = speed;
    let sim = simulateShot(stones, { team: aiTeam, aimAngle: tunedAngle, speed: tunedSpeed, spin: c.spin });

    if (!c.isTakeout && sim.shotStone.active && sim.totalCollisions === 0) {
      const errY = sim.shotStone.y - c.targetY;
      const errX = sim.shotStone.x - c.targetX;
      tunedAngle = clamp(tunedAngle - errY * 0.042, -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle);
      tunedSpeed = clamp(tunedSpeed - errX * 0.145, PHYSICS.minSpeed, PHYSICS.maxSpeed);
      sim = simulateShot(stones, { team: aiTeam, aimAngle: tunedAngle, speed: tunedSpeed, spin: c.spin });
    }

    const ruled = resolveShotRules({
      stones: sim.stones,
      preShotStones: preShot,
      deliveredStoneId: sim.shotStone.id,
      deliveredTeam: aiTeam,
      stoneIndexInEnd,
    });

    const evalScore = scoreBoardState({
      stones: ruled.stones,
      aiTeam,
      oppTeam,
      hammerTeam,
      stoneIndexInEnd,
      fgzViolated: ruled.fgzViolated,
      call: c.call,
    });

    if (evalScore > bestScore) {
      bestScore = evalScore;
      best = {
        call: c.call,
        aimAngle: tunedAngle,
        speed: tunedSpeed,
        spin: c.spin,
        expectedX: c.targetX,
        expectedY: c.targetY,
      };
    }
  }

  // Add subtle difficulty-scaled human execution variance
  const angleJitter = (rng() - 0.5) * 2 * diff.angleNoise;
  const speedJitter = (rng() - 0.5) * 2 * diff.speedNoise;

  return {
    call: best.call,
    aimAngle: clamp(best.aimAngle + angleJitter, -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle),
    speed: clamp(best.speed + speedJitter, PHYSICS.minSpeed, PHYSICS.maxSpeed),
    spin: best.spin,
    sweepSkill: diff.sweepSkill,
    targetX: best.expectedX,
  };
}

function scoreBoardState({ stones, aiTeam, oppTeam, hammerTeam, stoneIndexInEnd, fgzViolated, call }) {
  if (fgzViolated) return -100;

  const house = evaluateHouse(stones);
  let score = 0;

  // Points currently lying in the house
  if (house.scoringTeam === aiTeam) {
    score += house.points * 24;
  } else if (house.scoringTeam === oppTeam) {
    score -= house.points * 26;
  }

  // Reward proximity to the button for AI stones, penalize opponent proximity
  for (const s of stones) {
    if (!s.active) continue;
    const d = distanceToButton(s);
    if (isInHouse(s)) {
      const bonus = Math.max(0, 4.2 - d) * 3.5;
      score += s.team === aiTeam ? bonus : -bonus * 1.1;
    } else if (isInFreeGuardZone(s)) {
      // Center guard is valuable early when leading or without hammer
      const centerBonus = Math.max(0, 1.8 - Math.abs(s.y - SHEET.centerY)) * 2.2;
      if (s.team === aiTeam && stoneIndexInEnd <= 6) {
        score += centerBonus + (hammerTeam !== aiTeam ? 2.5 : 0.8);
      }
    }
  }

  // Prefer keeping the house active if AI has hammer late
  if (hammerTeam === aiTeam && stoneIndexInEnd >= 8 && house.scoringTeam === aiTeam) {
    score += 4;
  }
  if (call === "CENTER GUARD" && stoneIndexInEnd <= 2 && hammerTeam !== aiTeam) {
    score += 3.5;
  }

  return score;
}
