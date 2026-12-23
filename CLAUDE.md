# Pixel Calcio Arcade

Le skill in `.claude/skills/` sono generiche. In questo repo valgono prima queste regole:

- Il gioco usa **Phaser 3.90**: non passare a Phaser 4 e non usare le sue API se non viene chiesto.
- Le regole e la fisica della partita stanno in `src/sim/`, senza Phaser. Non usare Arcade Physics.
- Grafica e suoni sono generati dal codice (`src/gfx/`, `src/audio/`): non aggiungere immagini o audio esterni se non viene chiesto.
- Il gioco si usa su telefono con il touch: gli esempi per Godot, Unity o gamepad nelle skill servono solo come idea.
- `index.html`, `assets/`, `icons/`, `sw.js` e `manifest.webmanifest` nella radice sono la build pubblicata: non modificarli a mano. La pagina sorgente è `game.html`.
