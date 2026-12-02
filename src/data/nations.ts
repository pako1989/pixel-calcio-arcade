import type { PlayerDef, TeamDef } from '../sim/types';
import { Rng } from '../sim/math';
import { makePlayers, type TeamSeed } from './teams';

/**
 * Nazionali del Mondiale: nomi dei paesi e colori delle maglie tradizionali,
 * calciatori inventati con cognomi comuni di ogni paese (nessun giocatore vero).
 */

export type Confed = 'EUROPA' | 'SUDAMERICA' | 'AFRICA' | 'ASIA' | 'NORDAMERICA';

export interface NationSeed extends TeamSeed {
  confed: Confed;
  /** Cognomi comuni del paese, per i calciatori generati. */
  names: string[];
  /** Toni di pelle più frequenti (indici 0..4 della palette). */
  skin: [number, number];
}

const k = (shirt: number, shirt2: number, shorts: number, socks: number, gk: number) => ({ shirt, shirt2, shorts, socks, gk });
const W = 0xf2f2f2;
const B = 0x1a1a1a;

const N = (
  id: string,
  name: string,
  short: string,
  confed: Confed,
  stars: number,
  colors: TeamSeed['colors'],
  pattern: TeamSeed['pattern'],
  skin: [number, number],
  names: string,
): NationSeed => ({ id, name, short, confed, stars, colors, pattern, skin, names: names.split(',').map((x) => x.trim()) });

export const NATIONS: NationSeed[] = [
  // Europa
  N('ita', 'Italia', 'ITA', 'EUROPA', 5, k(0x1f5fbf, W, W, 0x1f5fbf, 0xf5c400), 'plain', [0, 2], 'Rossi, Bianchi, Esposito, Romano, Colombo, Ricci, Marino, Greco, Bruno, Gallo, Conti, De Luca'),
  N('fra', 'Francia', 'FRA', 'EUROPA', 5, k(0x1d2f6f, W, W, 0xc8202a, 0x2fbf5a), 'plain', [0, 4], 'Martin, Bernard, Dubois, Thomas, Robert, Petit, Durand, Leroy, Moreau, Simon, Laurent, Lefebvre'),
  N('ger', 'Germania', 'GER', 'EUROPA', 5, k(W, B, B, W, 0x2fbf5a), 'plain', [0, 1], 'Schmidt, Schneider, Fischer, Weber, Meyer, Wagner, Becker, Schulz, Hoffmann, Koch, Richter, Wolf'),
  N('spa', 'Spagna', 'SPA', 'EUROPA', 5, k(0xc8202a, 0xf5c400, 0x1d2f6f, 0x1d2f6f, 0x2fbf5a), 'plain', [0, 2], 'Garcia, Rodriguez, Gonzalez, Fernandez, Lopez, Martinez, Sanchez, Perez, Gomez, Ruiz, Diaz, Moreno'),
  N('eng', 'Inghilterra', 'ENG', 'EUROPA', 5, k(W, 0x1d2f6f, 0x1d2f6f, W, 0xf5c400), 'plain', [0, 4], 'Smith, Jones, Taylor, Brown, Wilson, Evans, Walker, Wright, Robinson, Thompson, Hughes, Green'),
  N('por', 'Portogallo', 'POR', 'EUROPA', 5, k(0xa81c2a, 0x1f9e4a, 0x1f9e4a, 0xa81c2a, 0xf5c400), 'plain', [0, 3], 'Silva, Santos, Ferreira, Pereira, Oliveira, Costa, Rodrigues, Martins, Sousa, Lopes, Gomes, Carvalho'),
  N('ola', 'Olanda', 'OLA', 'EUROPA', 4, k(0xff7a1a, B, W, 0xff7a1a, 0x7d5cff), 'plain', [0, 3], 'Jansen, De Vries, Bakker, Visser, Smit, Meijer, De Boer, Mulder, Bos, Vos, Peters, Hendriks'),
  N('bel', 'Belgio', 'BEL', 'EUROPA', 4, k(0xc8202a, B, 0xc8202a, 0xc8202a, 0xf5c400), 'plain', [0, 3], 'Peeters, Janssens, Maes, Jacobs, Mertens, Willems, Claes, Goossens, Wouters, De Smet, Dubois, Lambert'),
  N('cro', 'Croazia', 'CRO', 'EUROPA', 4, k(W, 0xc8202a, W, 0x1d3f8f, 0x2fbf5a), 'half', [0, 1], 'Horvat, Kovac, Babic, Maric, Juric, Novak, Kovacic, Knezevic, Vukovic, Markovic, Petrovic, Tomic'),
  N('sui', 'Svizzera', 'SUI', 'EUROPA', 3, k(0xd8202a, W, W, 0xd8202a, 0xf5c400), 'plain', [0, 2], 'Muller, Meier, Schmid, Keller, Weber, Huber, Meyer, Frei, Steiner, Gerber, Brunner, Baumann'),
  N('den', 'Danimarca', 'DEN', 'EUROPA', 3, k(0xc8202a, W, W, 0xc8202a, B), 'sash', [0, 1], 'Jensen, Nielsen, Hansen, Pedersen, Andersen, Christensen, Larsen, Sorensen, Rasmussen, Jorgensen, Madsen, Kristensen'),
  N('pol', 'Polonia', 'POL', 'EUROPA', 3, k(W, 0xc8202a, 0xc8202a, W, 0x2fbf5a), 'half', [0, 1], 'Nowak, Kowalski, Wisniewski, Wojcik, Kaminski, Zielinski, Szymanski, Wozniak, Dabrowski, Kozlowski, Jankowski, Mazur'),
  N('ser', 'Serbia', 'SER', 'EUROPA', 3, k(0xb81c2a, 0x1d3f8f, 0x1d3f8f, W, 0xf5c400), 'plain', [0, 1], 'Jovanovic, Petrovic, Nikolic, Markovic, Djordjevic, Stojanovic, Ilic, Stankovic, Pavlovic, Milosevic, Popovic, Kostic'),
  N('sve', 'Svezia', 'SVE', 'EUROPA', 3, k(0xf5d10a, 0x1d4fae, 0x1d4fae, 0xf5d10a, 0x2fbf5a), 'plain', [0, 2], 'Andersson, Johansson, Karlsson, Nilsson, Eriksson, Larsson, Olsson, Persson, Svensson, Gustafsson, Pettersson, Jonsson'),
  N('aut', 'Austria', 'AUT', 'EUROPA', 3, k(0xc8202a, W, W, 0xc8202a, 0x3a7bff), 'hoops', [0, 1], 'Gruber, Huber, Bauer, Wagner, Pichler, Steiner, Moser, Mayer, Hofer, Leitner, Berger, Fuchs'),
  N('sco', 'Scozia', 'SCO', 'EUROPA', 2, k(0x14204a, W, W, 0x14204a, 0xf5c400), 'plain', [0, 1], 'Smith, Brown, Wilson, Campbell, Stewart, Thomson, Robertson, Anderson, MacDonald, Scott, Reid, Murray'),
  // Sudamerica
  N('bra', 'Brasile', 'BRA', 'SUDAMERICA', 5, k(0xf5d10a, 0x1f9e4a, 0x1d4fae, W, 0x7d5cff), 'plain', [0, 4], 'Silva, Santos, Oliveira, Souza, Lima, Pereira, Costa, Ferreira, Alves, Ribeiro, Carvalho, Gomes'),
  N('arg', 'Argentina', 'ARG', 'SUDAMERICA', 5, k(0x8fd0f5, W, B, W, 0xf5c400), 'stripes', [0, 2], 'Gonzalez, Rodriguez, Gomez, Fernandez, Lopez, Diaz, Martinez, Perez, Romero, Sosa, Alvarez, Benitez'),
  N('uru', 'Uruguay', 'URU', 'SUDAMERICA', 4, k(0x5ab0ea, W, B, B, 0xf5c400), 'plain', [0, 3], 'Rodriguez, Gonzalez, Fernandez, Silva, Pereira, Martinez, Sosa, Cabrera, Nunez, Olivera, Acosta, Castro'),
  N('col', 'Colombia', 'COL', 'SUDAMERICA', 4, k(0xf5d10a, 0x1d3f8f, 0x1d3f8f, 0xc8202a, 0x2fbf5a), 'plain', [1, 4], 'Rodriguez, Gomez, Gonzalez, Martinez, Garcia, Lopez, Hernandez, Sanchez, Ramirez, Perez, Diaz, Moreno'),
  N('cil', 'Cile', 'CIL', 'SUDAMERICA', 3, k(0xc8202a, 0x1d3f8f, 0x1d3f8f, W, 0xf5c400), 'plain', [1, 2], 'Gonzalez, Munoz, Rojas, Diaz, Perez, Soto, Contreras, Silva, Martinez, Sepulveda, Morales, Rodriguez'),
  N('ecu', 'Ecuador', 'ECU', 'SUDAMERICA', 3, k(0xf5d10a, 0x1d3f8f, 0x1d3f8f, 0xf5d10a, 0xc8202a), 'plain', [1, 4], 'Zambrano, Vera, Mendoza, Cedeno, Torres, Castillo, Bravo, Espinoza, Moreira, Reyes, Ortiz, Valencia'),
  N('per', 'Perù', 'PER', 'SUDAMERICA', 2, k(W, 0xc8202a, W, W, 0xf5c400), 'sash', [1, 3], 'Quispe, Flores, Sanchez, Rodriguez, Garcia, Rojas, Chavez, Ramos, Torres, Vargas, Mendoza, Castillo'),
  N('par', 'Paraguay', 'PAR', 'SUDAMERICA', 2, k(W, 0xc8202a, 0x1d3f8f, 0x1d3f8f, 0x2fbf5a), 'stripes', [1, 2], 'Gimenez, Benitez, Gonzalez, Martinez, Ramirez, Villalba, Acosta, Ortiz, Cabanas, Caceres, Ayala, Franco'),
  // Africa
  N('sen', 'Senegal', 'SEN', 'AFRICA', 4, k(W, 0x1f9e4a, W, W, 0xf5c400), 'plain', [3, 4], 'Diop, Ndiaye, Fall, Sow, Diallo, Faye, Gueye, Ba, Sarr, Cisse, Mbaye, Diouf'),
  N('mar', 'Marocco', 'MAR', 'AFRICA', 4, k(0xc8202a, 0x1f9e4a, 0x1f9e4a, 0xc8202a, 0xf5c400), 'plain', [2, 3], 'Alaoui, Benali, El Idrissi, Bennani, Tazi, Amrani, Chraibi, Ziani, Haddad, Mansouri, Berrada, Saidi'),
  N('nga', 'Nigeria', 'NGA', 'AFRICA', 3, k(0x1f9e4a, W, 0x1f9e4a, 0x1f9e4a, 0xf5c400), 'half', [3, 4], 'Okafor, Adeyemi, Okonkwo, Eze, Balogun, Nwosu, Adebayo, Obi, Uche, Ogunleye, Ibekwe, Chukwu'),
  N('cmr', 'Camerun', 'CMR', 'AFRICA', 3, k(0x1f9e4a, 0xc8202a, 0xc8202a, 0xf5d10a, 0x3a7bff), 'plain', [3, 4], 'Mbarga, Ngono, Essomba, Atangana, Fouda, Etoundi, Manga, Tchami, Nkoulou, Abega, Ondoa, Bella'),
  N('gha', 'Ghana', 'GHA', 'AFRICA', 3, k(W, B, W, W, 0xf5c400), 'plain', [3, 4], 'Mensah, Owusu, Boateng, Asante, Osei, Appiah, Agyeman, Ofori, Addo, Badu, Amoah, Darko'),
  N('egy', 'Egitto', 'EGY', 'AFRICA', 3, k(0xc8202a, W, W, B, 0xf5c400), 'plain', [2, 3], 'Hassan, Mohamed, Ibrahim, Ali, Mahmoud, Said, Fathy, Kamal, Hamdy, Adel, Gaber, Ashraf'),
  N('civ', 'Costa d\'Avorio', 'CIV', 'AFRICA', 3, k(0xff7a1a, W, W, 0xff7a1a, 0x1f9e4a), 'plain', [3, 4], 'Kone, Traore, Coulibaly, Ouattara, Yao, Kouassi, Bamba, Kouame, Diabate, Toure, Doumbia, Koffi'),
  // Asia e Oceania
  N('jpn', 'Giappone', 'JPN', 'ASIA', 3, k(0x1d3f8f, W, 0x1d3f8f, 0x1d3f8f, 0xf5c400), 'plain', [0, 1], 'Sato, Suzuki, Takahashi, Tanaka, Watanabe, Ito, Yamamoto, Nakamura, Kobayashi, Kato, Yoshida, Yamada'),
  N('kor', 'Corea del Sud', 'KOR', 'ASIA', 3, k(0xd8202a, B, B, 0xd8202a, 0x2fbf5a), 'plain', [0, 1], 'Kim, Lee, Park, Choi, Jung, Kang, Cho, Yoon, Jang, Lim, Han, Oh'),
  N('aus', 'Australia', 'AUS', 'ASIA', 2, k(0xf5c400, 0x1f9e4a, 0x1f9e4a, 0xf5c400, 0xc8202a), 'plain', [0, 2], 'Smith, Jones, Williams, Brown, Wilson, Taylor, Martin, Anderson, Thompson, Nguyen, White, Kelly'),
  N('irn', 'Iran', 'IRN', 'ASIA', 2, k(W, 0xc8202a, W, W, 0x1f9e4a), 'plain', [1, 2], 'Hosseini, Mohammadi, Rezaei, Ahmadi, Karimi, Moradi, Hashemi, Rahimi, Jafari, Sadeghi, Ebrahimi, Kazemi'),
  N('ksa', 'Arabia Saudita', 'KSA', 'ASIA', 2, k(W, 0x1f9e4a, 0x1f9e4a, W, 0xf5c400), 'plain', [2, 3], 'Al-Harbi, Al-Otaibi, Al-Ghamdi, Al-Qahtani, Al-Zahrani, Al-Shehri, Al-Dosari, Al-Mutairi, Al-Anazi, Al-Shammari, Al-Malki, Al-Faraj'),
  // Nord e Centro America
  N('usa', 'Stati Uniti', 'USA', 'NORDAMERICA', 3, k(W, 0x1d2f6f, 0x1d2f6f, W, 0xc8202a), 'plain', [0, 4], 'Johnson, Williams, Miller, Davis, Moore, Clark, Lewis, Allen, Young, King, Scott, Baker'),
  N('mex', 'Messico', 'MEX', 'NORDAMERICA', 3, k(0x1f7e3a, W, W, 0xc8202a, 0xf5c400), 'plain', [1, 2], 'Hernandez, Garcia, Martinez, Lopez, Gonzalez, Perez, Sanchez, Ramirez, Flores, Cruz, Morales, Reyes'),
  N('can', 'Canada', 'CAN', 'NORDAMERICA', 2, k(0xc8202a, W, 0xc8202a, 0xc8202a, 0x1a1a1a), 'plain', [0, 4], 'Tremblay, Roy, Gagnon, Smith, Brown, Martin, Lee, Wilson, Cote, Bouchard, Campbell, Gauthier'),
  N('crc', 'Costa Rica', 'CRC', 'NORDAMERICA', 2, k(0xc8202a, 0x1d3f8f, 0x1d3f8f, W, 0xf5c400), 'plain', [1, 2], 'Vargas, Jimenez, Mora, Rojas, Solano, Araya, Calvo, Chaves, Quesada, Alvarado, Arias, Campos'),
];

export const CONFEDS: Confed[] = ['EUROPA', 'SUDAMERICA', 'AFRICA', 'ASIA', 'NORDAMERICA'];

const BY_ID = new Map(NATIONS.map((n) => [n.id, n]));

export function isNation(id: string): boolean {
  return BY_ID.has(id);
}

export function nationSeed(id: string): NationSeed {
  return BY_ID.get(id) ?? NATIONS[0];
}

function players(n: NationSeed, idx: number): PlayerDef[] {
  const base = makePlayers(5000 + idx * 131, n.stars);
  const rng = new Rng(9000 + idx * 37);
  const used = new Set<string>();
  return base.map((p) => {
    let name = rng.pick(n.names);
    for (let g = 0; used.has(name) && g < 40; g++) name = rng.pick(n.names);
    used.add(name);
    const skin = n.skin[0] + Math.floor(rng.next() * (n.skin[1] - n.skin[0] + 1));
    return { ...p, name, look: { ...p.look, skin } };
  });
}

/**
 * Squadra in campo di una nazionale. Si ricrea a ogni chiamata dal seme (che
 * PERSONALIZZA può aver rinominato o ricolorato), così le modifiche valgono subito.
 */
export function nationTeam(id: string): TeamDef {
  const n = nationSeed(id);
  const idx = NATIONS.indexOf(n);
  return {
    id: n.id,
    name: n.name,
    short: n.short,
    colors: { ...n.colors },
    pattern: n.pattern,
    stars: n.stars,
    namePool: n.names,
    players: players(n, idx),
  };
}
