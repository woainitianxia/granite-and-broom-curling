# Granite & Broom — Championship Curling

An offline browser curling game built for the make.fun bounty `best-curling-game-20261228-2125`.

- `game/` — the game (plain HTML/CSS/JS, no network requests)
- `main.ts` — builds the dossier the judge reads
- `serve.ts` — local server: `node serve.ts`, then open http://localhost:8080
- `screenshots/` — 1280x720 gameplay screenshots

Local check: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
