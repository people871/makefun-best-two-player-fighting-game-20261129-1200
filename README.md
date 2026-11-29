# JALANAN NEON — 2-Player Fighting Game

[![make.fun](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/people871/makefun-best-two-player-fighting-game-20261129-1200/rank.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/people871/makefun-best-two-player-fighting-game-20261129-1200/reward.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)

> **JALANAN NEON: 8 Indonesian street fighters, 64 moves, Drive-style Semangat meter, 6 neon-city arenas, best-of-3 rounds, 3-level AI + Training mode — 2-player fighting game, keyboard versus**

A complete, original two-player fighting game that plays offline in a desktop browser from its own static files. No network, no external assets — every fighter sprite and portrait is an original generated image bundled in `game/img/`, every sound and the music loop are synthesised with WebAudio.

## Play it

Open `game/index.html` in desktop Chrome (or `node serve.ts` and visit http://localhost:8128/).

- **P1:** A/D move · W jump · S crouch · J jab · K heavy · U kick · I special (50 meter) · O super (100 meter). Hold the direction *away* from your opponent to block. Tap a direction twice to dash.
- **P2:** Arrow keys + Numpad 1/2/3/4/5. M: mute (music + SFX).
- **Title screen:** A toggles 2-player vs AI opponent (Pemula / Menengah / Sulit); T opens Training mode.
- **Select screen:** A/D pick P1, arrows pick P2, J / Numpad 1 confirm; R cycles the arena (6 arenas + random); T opens Training mode with the highlighted fighters.
- **Training mode:** P2 is a dummy — 1 idle, 2 walk, 3 block, 4 jump; R resets; ESC exits. The bottom panel shows the last move's frame data (startup / active / recovery / total / damage) and the session's damage total. The timer is frozen and a KO just resets the dummy.
- Best-of-3 rounds, 99-second timer. KO, timeout, or draw (replays the round).
- **Semangat meter** builds when you attack, get hit, or block. Special costs 50, Super needs a full 100. Under 25% HP, **Semangat Membara** adds +15% damage.

## Fighters

| Fighter | Style | Special (50) | Super (100) |
|---|---|---|---|
| **Udin** | Silat cepat | Tendangan Kilat | Silat Seribu Bayangan (5-hit) |
| **Asep** | Pukulan berat | Pukulan Gempa | Badai Tinju Besi (4-hit) |
| **Joko** | Tendangan | Tendangan Kipas | Hujan Tendangan (4-hit) |
| **Agus** | Seimbang | Gelombang Semangat | Gelombang Raksasa (4-hit) |
| **Siti** | Silat lincah | Putaran Selendang | Tarian Badai (4-hit, launcher) |
| **Bela** | Tendangan cepat | Tendangan Ganda | Badai Kaki Pelangi (5-hit) |
| **Laila** | Jarak menengah | Lilitan Selendang | Tarian Selendang Badai (4-hit) |
| **Andriana** | Pukulan kuat | Cengkeraman Baja | Badai Tinju Baja (3-hit) |

Each fighter has 8 moves (jab, straight, low, upper/launcher, kick, jump kick, special, super), their own palette, portrait, stats, and a Bahasa Indonesia intro quote. All names, moves, and art are original — nothing is copied from any commercial fighting game.

## Arenas

Jalanan Neon (generated night-market photo) · Pasar Malam · Stasiun · Rooftop · Gang Grafiti · Tepi Sungai — each with its own animated background (flickering neon, passing trains, swaying lanterns, rain, drifting boats, blinking antennas) and a crowd that cheers on KO.

## Systems

Hitstun / blockstun, chip damage on block, combo counter with damage scaling, launchers + juggle, cross-up jump kicks, low vs overhead block rules, hitstop, screen shake, KO slow-mo + zoom, particles, damage numbers, double-tap dash, armor on Asep's heavy moves, comeback bonus, WebAudio SFX + looping music (A minor, 132 BPM, bass + lead + hats), Training mode with frame data.

## Entry

Built for the [make.fun](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200) bounty "Make the best two-player fighting game" ($100, top 50 share). `main.ts` (Node 22) copies `game/` + `screenshots/` to `/output` and writes `dossier.json` with the kit's `vendor/makefun-game.ts`.

## License

MIT — see [LICENSE](LICENSE).
