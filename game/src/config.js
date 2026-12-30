// World geometry, physics tuning, weight zones, and team palettes for Granite & Broom.

export const SHEET = Object.freeze({
  length: 28.0,
  width: 9.0,
  centerY: 4.5,
  hackX: 1.6,
  releaseX: 2.2,
  nearHogX: 6.0,
  farHogX: 14.2,
  teeX: 22.4,
  backX: 25.85,
  boardPad: 0.22,
  house12R: 3.25,
  house8R: 2.18,
  house4R: 1.15,
  buttonR: 0.36,
  stoneR: 0.36,
});

export const PHYSICS = Object.freeze({
  fixedDt: 1 / 120,
  baseFriction: 1.06,        // ice deceleration (units/s^2)
  sweepFrictionFactor: 0.76, // sweeping lowers friction by 24%
  curlStrength: 0.22,        // lateral curl coefficient
  sweepCurlFactor: 0.38,     // sweeping straightens curl by 40%
  stopSpeed: 0.045,          // speed below which stone halts
  restitution: 0.90,         // granite-on-granite elasticity
  minSpeed: 3.8,             // light guard weight
  maxSpeed: 10.6,            // heavy peel/takeout weight
  defaultSpeed: 6.65,        // draw to tee weight
  maxAimAngle: 0.26,         // radians (~15 deg)
  fgzStones: 5,              // WCF 5-rock Free Guard Zone rule
  stonesPerTeam: 6,          // 6 stones per team per end (12 total, brisk & tactical)
});

export const WEIGHT_ZONES = Object.freeze([
  { id: "guard", label: "GUARD", minSpeed: 3.8, maxSpeed: 5.95, color: "#58b7ff" },
  { id: "draw",  label: "DRAW",  minSpeed: 5.95, maxSpeed: 6.95, color: "#3ddc97" },
  { id: "tee",   label: "BACK",  minSpeed: 6.95, maxSpeed: 7.75, color: "#f6c453" },
  { id: "hack",  label: "HIT",   minSpeed: 7.75, maxSpeed: 9.1,  color: "#ff8c42" },
  { id: "peel",  label: "PEEL",  minSpeed: 9.1, maxSpeed: 10.6,  color: "#ff5c77" },
]);

export const TEAMS = Object.freeze({
  red: {
    id: "red",
    name: "CRIMSON",
    short: "RED",
    primary: "#d9384a",
    highlight: "#ff6b7a",
    dark: "#8e1b29",
    badgeBg: "rgba(217, 56, 74, 0.22)",
  },
  yellow: {
    id: "yellow",
    name: "AMBER",
    short: "YEL",
    primary: "#e8a825",
    highlight: "#ffd666",
    dark: "#9c6b08",
    badgeBg: "rgba(232, 168, 37, 0.22)",
  },
});

export const AI_DIFFICULTY = Object.freeze({
  club:  { id: "club",  label: "Club",  angleNoise: 0.015, speedNoise: 0.28, sweepSkill: 0.45 },
  pro:   { id: "pro",   label: "Pro",   angleNoise: 0.008, speedNoise: 0.14, sweepSkill: 0.78 },
  champ: { id: "champ", label: "Champ", angleNoise: 0.0035, speedNoise: 0.065, sweepSkill: 0.94 },
});

export function getWeightZone(speed) {
  for (const z of WEIGHT_ZONES) {
    if (speed <= z.maxSpeed) return z;
  }
  return WEIGHT_ZONES[WEIGHT_ZONES.length - 1];
}
