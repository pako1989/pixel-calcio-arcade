/**
 * Testi nitidi: il gioco resta alto 360 pixel, ma il canvas si disegna a 2 o 3 volte tanto
 * quando lo schermo ha abbastanza punti. Pixel art e coordinate non cambiano; le scritte
 * piccole invece usano i punti in più e si leggono bene.
 */
import Phaser from 'phaser';

const MAX = 3;
/** Sotto questi fotogrammi al secondo, per SLOW_SEC secondi di fila, si scende di un livello. */
const SLOW_FPS = 40;
const SLOW_SEC = 4;

let factor = 1;

/** Punti veri del canvas per ogni pixel del gioco: la `resolution` da dare ai testi. */
export function textResolution(): number {
  return factor;
}

/** Il multiplo intero più vicino ai punti veri dello schermo. */
export function pickFactor(cssHeight: number, dpr: number, gameHeight: number, max = MAX): number {
  const f = Math.round((cssHeight * dpr) / gameHeight);
  return Math.max(1, Math.min(max, f || 1));
}

/** Le scritte già sullo schermo passano alla nuova risoluzione (quelle con una loro restano così). */
function refreshTexts(list: Phaser.GameObjects.GameObject[], from: number, to: number) {
  for (const o of list) {
    if (o instanceof Phaser.GameObjects.Text) {
      if (o.style.resolution === from) o.setResolution(to);
    } else if (o instanceof Phaser.GameObjects.Container) refreshTexts(o.list, from, to);
  }
}

/** Da chiamare subito dopo aver creato il gioco. */
export function setupSharpness(game: Phaser.Game) {
  const setup = () => {
    const r = game.renderer;
    if (!(r instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return;
    const { gl } = r;
    const { canvas, scale } = game;

    // Phaser ragiona sempre in pixel del gioco: si moltiplica solo quando disegna sullo schermo
    let onScreen = true;
    const bind = gl.bindFramebuffer.bind(gl);
    const viewport = gl.viewport.bind(gl);
    const scissor = gl.scissor.bind(gl);
    gl.bindFramebuffer = (target, fb) => {
      onScreen = !fb;
      bind(target, fb);
    };
    gl.viewport = (x, y, w, h) => {
      const k = onScreen ? factor : 1;
      viewport(x * k, y * k, w * k, h * k);
    };
    gl.scissor = (x, y, w, h) => {
      const k = onScreen ? factor : 1;
      scissor(x * k, y * k, w * k, h * k);
    };
    Object.defineProperty(gl, 'drawingBufferHeight', { get: () => canvas.height / factor });

    let max = MAX;
    const apply = () => {
      const { width, height } = scale.baseSize;
      const old = factor;
      factor = pickFactor(scale.displaySize.height, window.devicePixelRatio || 1, height, max);
      // l'ultimo piccolo adattamento lo sfuma il browser: a 2-3 volte i pixel restano netti
      canvas.style.imageRendering = factor > 1 ? 'auto' : 'pixelated';
      if (canvas.width === width * factor && canvas.height === height * factor) return;
      canvas.width = width * factor;
      canvas.height = height * factor;
      r.resize(width, height);
      if (factor !== old) for (const s of game.scene.scenes) refreshTexts(s.children?.list ?? [], old, factor);
    };
    apply();
    // prima delle scene, che al cambio di misura rifanno i loro testi
    scale.on(Phaser.Scale.Events.RESIZE, apply);

    // telefono lento: si torna verso la risoluzione di base
    let slow = 0;
    game.events.on(Phaser.Core.Events.STEP, (_t: number, delta: number) => {
      if (factor === 1) return;
      slow = game.loop.actualFps < SLOW_FPS ? slow + delta / 1000 : 0;
      if (slow < SLOW_SEC) return;
      slow = 0;
      max = factor - 1;
      apply();
    });
  };
  // se la pagina è già pronta Phaser parte dentro al costruttore, e l'evento è già passato
  if (game.isBooted) setup();
  else game.events.once(Phaser.Core.Events.BOOT, setup);
}
