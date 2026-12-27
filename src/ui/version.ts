import pkg from '../../package.json';

/** Versione dell'app sincronizzata con package.json. */
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : pkg.version;
export const VERSION_TAG = `v${APP_VERSION}`;

export interface VersionEntry {
  version: string;
  items: string[];
}

export const CHANGELOG: VersionEntry[] = [
  {
    version: 'v0.12.0',
    items: [
      '11 CONTRO 11 OVUNQUE: in Opzioni, alla voce GIOCATORI, scegli 5 contro 5 o 11 contro 11 per tutte le modalità sul campo',
      'Ogni campo ha la sua versione grande, con ostacoli e regole speciali; moduli 4-4-2, 4-3-3 e 3-5-2',
      'PERSONALIZZA: il file delle squadre può avere anche i sei giocatori in più, con giocatori11',
    ],
  },
  {
    version: 'v0.11.0',
    items: [
      '3D REALISTICO: terza grafica oltre a 2D e 3D, con calciatori dalle proporzioni vere, visi, pieghe della maglia, nome e numero',
      'Erba, sabbia, neve, asfalto e parquet veri, cielo con nuvole, luci e ombre naturali, tribune piene',
      'Si sceglie in CALCIO 3D alla voce STILE, oppure in Opzioni col tasto GRAFICA per tutte le partite e i rigori',
      'Se il telefono rallenta, dettagli e pubblico si riducono da soli',
    ],
  },
  {
    version: 'v0.10.2',
    items: [
      'SCRITTE NITIDE: menu, tabellone e dialoghi usano tutti i punti dello schermo, anche accenti e testi piccoli',
      'Se il telefono rallenta, il gioco torna da solo alla grafica più leggera',
    ],
  },
  {
    version: 'v0.10.1',
    items: [
      'SALVATAGGIO: dal menu scarichi o condividi una copia di tutti i tuoi progressi',
      'La copia si ricarica quando vuoi, anche su un altro telefono, e puoi tornare indietro',
    ],
  },
  {
    version: 'v0.10.0',
    items: [
      'CALCIO 3D: dal menu la partita diventa in 3D, con stadio, pubblico, calciatori e porte veri da ogni lato',
      'Tre visuali: TV, DIETRO (alle spalle della tua squadra) e DALL\'ALTO. Si cambiano anche in partita col tasto VISTA',
      'Tutti i 22 campi in 3D, con pioggia, neve, nebbia, notte e replay da tre angoli',
      'Anche i rigori sono in 3D: mira dalle spalle di chi tira, tuffi, palo e palla in rete',
      'In Opzioni, GRAFICA: 3D porta il 3D in tornei, missioni, carriera e nelle altre partite',
    ],
  },
  {
    version: 'v0.9.10',
    items: [
      'VITA DA PORTIERE: tutta la partita in porta con tuffi, uscite, lanci e ordini alla difesa',
      'Storia in 8 capitoli con Zeno Manolunga e il bomber Rocco Saetta, 24 guanti da vincere e 4 specialità da far crescere',
      'AVVERSARI CHE IMPARANO: se segni sempre allo stesso modo la CPU se ne accorge e ti chiude quella giocata. Cambia e la spiazzi',
      'Le squadre si ricordano di te anche nella partita dopo (si spegne in Opzioni)',
    ],
  },
  {
    version: 'v0.9.9',
    items: [
      'CALCIO DI STRADA: 7 campetti del rione (cortile, parcheggio, mercato, sottopasso, oratorio, lungomare, Gabbia di Mezzanotte)',
      'Muri, auto, bancarelle e pilastri in campo: la palla ci rimbalza e vale come sponda',
      'Regole di strada: sponda doppia, niente portiere, gol solo da vicino o dalla metà, chi perde esce, niente scivolate',
      'Bande con capo e storia, tre stelle per campetto, rispetto, talenti da ingaggiare e rivincite con regola a sorpresa',
    ],
  },
  {
    version: 'v0.9.8',
    items: [
      'MONDIALE: 40 nazionali, qualificazioni di zona, gironi, ottavi, finale e finale per il 3° posto',
      'COPPA DEI CAMPIONI: gironi da 4 e scontri diretti tra i grandi club, a 5 o a 11',
      'Classifiche, tabellone, corsa alla Scarpa d\'oro, Gazzetta e "ti basta un pareggio"',
      'Albo d\'oro, nuovi trofei in bacheca e nazionali modificabili in PERSONALIZZA',
    ],
  },
  {
    version: 'v0.9.7',
    items: [
      'PERSONALIZZA: nel file anche l\'aspetto dei calciatori (pelle, capelli, taglio, barba, scarpe)',
      'Leggenda: cambia volto dei personaggi (occhi, occhiali, fascia) nel ritratto e in campo',
      'Colori liberi "#RRGGBB" o nomi semplici come "biondo" o "olivastra"',
    ],
  },
  {
    version: 'v0.9.6',
    items: [
      'PERSONALIZZA: cambia nomi di squadre e calciatori, sigle, colori, stelle e statistiche con un file',
      'Importa il file dal telefono, scarica il modello o modificalo dentro il gioco',
      'Vale anche per Manager e Leggenda del Pallone; tasto ORIGINALI per tornare indietro',
    ],
  },
  {
    version: 'v0.9.5',
    items: [
      'Leggenda del Pallone: nuova scheda STELLE con 76 carte dei personaggi',
      'I rivali battuti nella storia si uniscono alla tua Squadra delle Stelle',
      'Buste, doppioni che fanno salire di livello e sbloccano le tecniche',
      'Intesa tra le coppie della storia e Torneo delle Stelle in 9 turni',
    ],
  },
  {
    version: 'v0.9.4',
    items: [
      'Carriera Allenatore Avanzata: scelta sponsor strategici e bonus',
      'Calciomercato avanzato con mercato prestiti e riscatto',
      'Fiducia della dirigenza (Board Confidence) e rinnovi contrattuali',
    ],
  },
  {
    version: 'v0.9.3',
    items: [
      'Campionato Nazionale Giovanile con gironi all italiana e fase finale',
      'Classifica marcatori e Trofeo Nazionale Giovanile in Leggenda del Pallone',
      'Nuovi premi in monete e Punti Leggenda per il trionfo in campionato',
    ],
  },
  {
    version: 'v0.9.2',
    items: [
      'Torneo evoluto: Coppa Lampo (4) o Pixel (8), Modulo & Capocannoniere',
      '6 nuove Missioni su Flipper, Fango e Vulcano (Al Volo) con premi monete',
      'Nuovo 4° esercizio in Allenamento: Tiro al Volo su cross laterale',
    ],
  },
  {
    version: 'v0.9.1',
    items: [
      'Portiere reattivo nei duelli 1v1 e difesa anti-autogol',
      'Moduli tattici 5v5 (1-2-1, 1-1-2, 2-1-1) in preparazione',
      'Anello visivo quando il pallone è pronto al volo / rovesciata',
    ],
  },
  {
    version: 'v0.9.0',
    items: [
      'Tiro al Volo e Rovesciata acrobatica su palle alte',
      'Moviola Replay gol in stile TV anni \'90 con marcatori',
      'Badge versione sincronizzato in Home',
    ],
  },
  {
    version: 'v0.8.0',
    items: [
      'Street World Tour in 6 tappe internazionali',
      'Campi Flipper, Campo Fangoso e Cratere Vulcano',
      'Power-up Ghiaccio, Calamita e Pallone Gigante',
    ],
  },
];
