# Pixel Calcio Arcade

Le skill in `.claude/skills/` sono generiche. In questo repo valgono prima queste regole:

- Il gioco usa **Phaser 3.90**: non passare a Phaser 4 e non usare le sue API se non viene chiesto.
- Le regole e la fisica della partita stanno in `src/sim/`, senza Phaser. Non usare Arcade Physics.
- La vista 3D sta in `src/gfx3d/` e usa **three.js**, caricato solo quando serve (`load.ts`): disegna sotto al canvas trasparente di Phaser e legge la simulazione, senza cambiarla. `poses.ts` e `camera3d.ts` restano senza three.js, così si provano nei test. Lo stile realistico (`settings.real3d`) sta in `src/gfx3d/real/`: stesse pose e stessa scena, cambiano forme, materiali e luce.
- Grafica e suoni sono generati dal codice (`src/gfx/`, `src/gfx3d/`, `src/audio/`): non aggiungere immagini o audio esterni se non viene chiesto.
- Il gioco si usa su telefono con il touch: gli esempi per Godot, Unity o gamepad nelle skill servono solo come idea.
- `index.html`, `assets/`, `icons/`, `sw.js` e `manifest.webmanifest` nella radice sono la build pubblicata: non modificarli a mano. La pagina sorgente è `game.html`.
