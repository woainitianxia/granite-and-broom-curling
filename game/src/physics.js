// Authentic curling ice physics: velocity-dependent curl, interactive sweeping,
// persistent brush trails, elastic granite collisions, hog/back lines, and Free Guard Zone.

import { SHEET, PHYSICS } from "./config.js";

let nextStoneId = 1;

export function resetStoneIds() {
  nextStoneId = 1;
}

export function createStone({ team, x, y, vx = 0, vy = 0, spin = 1, id = null }) {
  return {
    id: id ?? nextStoneId++,
    team, // "red" | "yellow"
    x,
    y,
    vx,
    vy,
    spin, // +1 = CW (In-Turn, curls down/+y), -1 = CCW (Out-Turn, curls up/-y)
    angle: spin > 0 ? -0.35 : 0.35, // handle orientation in radians
    angVel: spin * 2.1,
    active: true,       // still in play on the sheet
    inMotion: Math.hypot(vx, vy) > PHYSICS.stopSpeed,
    crossedFarHog: x >= SHEET.farHogX + SHEET.stoneR,
    touchedOther: false,
    sweptDistance: 0,
    flash: 0,           // impact visual flash timer
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

export function isInHouse(stone) {
  if (!stone.active) return false;
  const dist = Math.hypot(stone.x - SHEET.teeX, stone.y - SHEET.centerY);
  return dist <= SHEET.house12R + SHEET.stoneR;
}

export function isInFreeGuardZone(stone) {
  if (!stone.active) return false;
  // Between far hog line and tee line, and NOT touching the house
  return (
    stone.x >= SHEET.farHogX + SHEET.stoneR &&
    stone.x < SHEET.teeX &&
    !isInHouse(stone)
  );
}

export function distanceToButton(stone) {
  return Math.hypot(stone.x - SHEET.teeX, stone.y - SHEET.centerY);
}

/**
 * Step all active stones forward by dt seconds.
 * Returns { anyMoving, collisions, removed, brushPoints }.
 */
export function stepPhysics(stones, dt, { activeStoneId = null, sweeping = false, recordTrail = true } = {}) {
  const collisions = [];
  const removed = [];
  const brushPoints = [];

  for (const s of stones) {
    if (!s.active) continue;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 3.5);

    const speed = Math.hypot(s.vx, s.vy);
    if (speed <= PHYSICS.stopSpeed) {
      s.vx = 0;
      s.vy = 0;
      s.angVel = 0;
      s.inMotion = false;
      continue;
    }

    s.inMotion = true;
    const isSweptStone = sweeping && s.id === activeStoneId && s.x >= SHEET.nearHogX;

    // Direction unit vector
    const ux = s.vx / speed;
    const uy = s.vy / speed;

    // Longitudinal ice friction (reduced when actively swept)
    const decel = PHYSICS.baseFriction * (isSweptStone ? PHYSICS.sweepFrictionFactor : 1.0);
    const newSpeed = Math.max(0, speed - decel * dt);

    // Late-breaking curling lateral acceleration perpendicular to velocity
    // Real curling stones curl harder as they decelerate into the house.
    const curlFactor = isSweptStone ? PHYSICS.sweepCurlFactor : 1.0;
    const lateralAccel = (s.spin * PHYSICS.curlStrength * curlFactor) / (0.58 + 0.36 * speed);

    // Perpendicular vector to (ux, uy): (-uy, ux) points +y (downward) when moving +x
    const px = -uy;
    const py = ux;

    let nvx = ux * newSpeed + px * lateralAccel * dt;
    let nvy = uy * newSpeed + py * lateralAccel * dt;

    // Prevent curl from injecting energy beyond newSpeed
    const curSpd = Math.hypot(nvx, nvy);
    if (curSpd > newSpeed && curSpd > 0) {
      const scale = newSpeed / curSpd;
      nvx *= scale;
      nvy *= scale;
    }

    s.vx = nvx;
    s.vy = nvy;
    s.x += s.vx * dt;
    s.y += s.vy * dt;

    // Rotate handle smoothly with stone spin
    const spinRate = s.spin * (0.85 + 0.28 * speed);
    s.angVel = spinRate;
    s.angle += spinRate * dt;

    if (s.x >= SHEET.farHogX + SHEET.stoneR) {
      s.crossedFarHog = true;
    }

    if (isSweptStone) {
      s.sweptDistance += speed * dt;
      if (recordTrail) {
        brushPoints.push({
          x: s.x + ux * (SHEET.stoneR + 0.42),
          y: s.y + uy * (SHEET.stoneR + 0.42),
          ux,
          uy,
          intensity: Math.min(1, 0.55 + speed * 0.08),
          age: 0,
        });
      }
    }
  }

  // Resolve pairwise stone-to-stone elastic collisions
  const minDist = SHEET.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.active) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.active) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;

        // Separate overlap symmetrically
        const overlap = (minDist - dist) * 0.505;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        // Relative velocity along normal
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;

        if (velAlongNormal < 0) {
          const impulse = -(1 + PHYSICS.restitution) * velAlongNormal * 0.5;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;

          // Subtle gear-effect spin transfer on glancing hits
          const impactSpeed = Math.abs(velAlongNormal);
          if (impactSpeed > 0.25) {
            b.spin = a.spin === 0 ? 1 : -a.spin;
          }

          a.inMotion = true;
          b.inMotion = true;
          a.touchedOther = true;
          b.touchedOther = true;
          a.flash = Math.min(1, 0.4 + impactSpeed * 0.14);
          b.flash = Math.min(1, 0.4 + impactSpeed * 0.14);

          collisions.push({
            x: (a.x + b.x) * 0.5,
            y: (a.y + b.y) * 0.5,
            impactSpeed,
            aId: a.id,
            bId: b.id,
          });
        }
      }
    }
  }

  // Out-of-bounds checks: sideboards & back line
  for (const s of stones) {
    if (!s.active) continue;
    const hitSide =
      s.y - SHEET.stoneR <= SHEET.boardPad ||
      s.y + SHEET.stoneR >= SHEET.width - SHEET.boardPad;
    const pastBack = s.x - SHEET.stoneR > SHEET.backX;

    if (hitSide || pastBack) {
      s.active = false;
      s.inMotion = false;
      s.vx = 0;
      s.vy = 0;
      removed.push({ id: s.id, team: s.team, reason: hitSide ? "SIDEBOARD" : "BACK_LINE" });
    }
  }

  const anyMoving = stones.some((s) => s.active && s.inMotion);
  return { anyMoving, collisions, removed, brushPoints };
}

/**
 * Apply post-shot regulation checks once all stones stop moving:
 * 1) Hog-line violation: delivered stone didn't cross far hog line (and didn't hit an in-play stone)
 * 2) Free Guard Zone (FGZ): during the first 5 stones of an end, knocking an opponent's FGZ stone
 *    out of play removes the delivered stone and restores displaced stones.
 */
export function resolveShotRules({ stones, preShotStones, deliveredStoneId, deliveredTeam, stoneIndexInEnd }) {
  const notices = [];
  const delivered = stones.find((s) => s.id === deliveredStoneId);

  // 1) Hog line check
  if (delivered && delivered.active && !delivered.crossedFarHog && !delivered.touchedOther) {
    delivered.active = false;
    notices.push({ type: "hog", text: "HOG LINE VIOLATION — Stone removed" });
  }

  // 2) Free Guard Zone (first 5 stones: indices 0..4)
  if (stoneIndexInEnd < PHYSICS.fgzStones) {
    const oppGuardsBefore = preShotStones.filter(
      (s) => s.team !== deliveredTeam && isInFreeGuardZone(s)
    );
    const violated = oppGuardsBefore.some((pre) => {
      const after = stones.find((s) => s.id === pre.id);
      return !after || !after.active;
    });

    if (violated) {
      // Restore all pre-shot stones and remove the delivered stone
      const restored = cloneStones(preShotStones);
      notices.push({
        type: "fgz",
        text: "FREE GUARD ZONE VIOLATION — Guard restored & shot stone removed",
      });
      return { stones: restored, notices, fgzViolated: true };
    }
  }

  return {
    stones: stones.filter((s) => s.active),
    notices,
    fgzViolated: false,
  };
}

/**
 * Simulate a shot forward without mutating live state.
 * Used for both the aiming trajectory preview and AI tactical planning.
 */
export function simulateShot(existingStones, { team, aimAngle, speed, spin, sweepFromX = Infinity, maxTime = 14 }) {
  const simStones = cloneStones(existingStones.filter((s) => s.active));
  const vx = Math.cos(aimAngle) * speed;
  const vy = Math.sin(aimAngle) * speed;
  const shot = createStone({
    id: -999,
    team,
    x: SHEET.releaseX,
    y: SHEET.centerY,
    vx,
    vy,
    spin,
  });
  simStones.push(shot);

  const path = [{ x: shot.x, y: shot.y }];
  const dt = 1 / 60;
  let t = 0;
  let stepCount = 0;
  let totalCollisions = 0;

  while (t < maxTime) {
    const sweeping = shot.active && shot.x >= sweepFromX;
    const res = stepPhysics(simStones, dt, {
      activeStoneId: shot.id,
      sweeping,
      recordTrail: false,
    });
    totalCollisions += res.collisions.length;
    stepCount++;
    if (shot.active && stepCount % 4 === 0) {
      path.push({ x: shot.x, y: shot.y });
    }
    t += dt;
    if (!res.anyMoving) break;
  }

  if (shot.active) {
    path.push({ x: shot.x, y: shot.y });
  }

  return {
    stones: simStones,
    shotStone: shot,
    path,
    totalCollisions,
  };
}
