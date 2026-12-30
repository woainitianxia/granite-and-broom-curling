// Regulation curling house scoring, shot-rock ranking, and end/hammer progression.

import { isInHouse, distanceToButton } from "./physics.js";

/**
 * Evaluate current stones in the house.
 * Returns ranked house stones, scoring team ("red" | "yellow" | null), and points.
 */
export function evaluateHouse(stones) {
  const inHouse = stones
    .filter((s) => isInHouse(s))
    .map((s) => ({
      id: s.id,
      team: s.team,
      x: s.x,
      y: s.y,
      dist: distanceToButton(s),
    }))
    .sort((a, b) => a.dist - b.dist);

  if (inHouse.length === 0) {
    return {
      ranked: [],
      scoringTeam: null,
      points: 0,
      shotRock: null,
    };
  }

  const leader = inHouse[0].team;
  let points = 0;
  for (const entry of inHouse) {
    if (entry.team === leader) {
      points++;
    } else {
      break;
    }
  }

  return {
    ranked: inHouse,
    scoringTeam: leader,
    points,
    shotRock: inHouse[0],
  };
}

/**
 * Determine next end's hammer team after an end concludes.
 * - Scoring team gives up hammer to opponent.
 * - Blank end (0 points) retains hammer.
 */
export function nextHammerTeam(currentHammer, scoringTeam) {
  if (!scoringTeam) return currentHammer;
  return scoringTeam === "red" ? "yellow" : "red";
}

/**
 * Determine which team throws first in an end (the team WITHOUT hammer).
 */
export function firstThrowTeam(hammerTeam) {
  return hammerTeam === "red" ? "yellow" : "red";
}
