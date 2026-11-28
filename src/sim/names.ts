import { SeededRng } from './rng';
import { LanguageStyle } from './types';

const FIRST_NAMES: Record<LanguageStyle, string[]> = {
  nordic: ['Bram', 'Freya', 'Torin', 'Astrid', 'Soren', 'Hilda', 'Eirik', 'Signe', 'Ulf', 'Runa', 'Knut', 'Ylva'],
  solar: ['Solon', 'Lyra', 'Aurelio', 'Caelia', 'Dario', 'Sera', 'Tiber', 'Elara', 'Cassio', 'Vesper', 'Liora', 'Orin'],
  sylvan: ['Linden', 'Faye', 'Rowan', 'Sylva', 'Bramble', 'Nym', 'Oakhart', 'Thalia', 'Moss', 'Wren', 'Alder', 'Fern'],
  desert: ['Zahir', 'Amara', 'Tariq', 'Layla', 'Samir', 'Nadia', 'Malik', 'Soraya', 'Kamil', 'Farah', 'Idris', 'Yara'],
  astral: ['Kael', 'Nova', 'Veyra', 'Orion', 'Zel', 'Cira', 'Theron', 'Asha', 'Nyx', 'Vael', 'Eris', 'Talen'],
};

const SURNAME_PREFIX: Record<LanguageStyle, string[]> = {
  nordic: ['Nord', 'Eis', 'Frost', 'Steil', 'Fjord', 'Eichen', 'Bär', 'Sturm'],
  solar: ['Sonn', 'Gold', 'Glanz', 'Klar', 'Morgen', 'Licht', 'Kron', 'Warm'],
  sylvan: ['Blatt', 'Moos', 'Wurz', 'Hain', 'Bach', 'Farns', 'Ast', 'Blüten'],
  desert: ['Dünen', 'Oasen', 'Sand', 'Glut', 'Karawan', 'Palmen', 'Stern', 'Wind'],
  astral: ['Sternen', 'Äther', 'Nebel', 'Komet', 'Funken', 'Himmel', 'Mond', 'Kristall'],
};

const SURNAME_SUFFIX = ['bach', 'fels', 'gard', 'hain', 'tal', 'wind', 'herz', 'licht', 'pfad', 'wacht'];

const CITY_PREFIX: Record<LanguageStyle, string[]> = {
  nordic: ['Nord', 'Skal', 'Eis', 'Fjord', 'Drak', 'Val', 'Björn', 'Thul'],
  solar: ['Sol', 'Aurel', 'Heli', 'Clar', 'Mar', 'Ver', 'Cor', 'Dor'],
  sylvan: ['Auen', 'Silv', 'Lind', 'Moos', 'Hain', 'Wurz', 'Elb', 'Farn'],
  desert: ['Qar', 'Zahr', 'Mir', 'Sah', 'Khar', 'Oas', 'Dün', 'Shams'],
  astral: ['Astr', 'Nov', 'Cel', 'Vey', 'Lum', 'Orbi', 'Kosm', 'Aeth'],
};

const CITY_SUFFIX = ['heim', 'furt', 'haven', 'stadt', 'wacht', 'quell', 'ruh', 'kliff', 'mark', 'brück'];

const CIV_NAMES: Record<LanguageStyle, string[]> = {
  nordic: ['Nordmark', 'Fjordbund', 'Eiswacht', 'Skaldenreich'],
  solar: ['Solari', 'Aurelia', 'Sonnenbund', 'Helios-Liga'],
  sylvan: ['Sylvaner', 'Hainvolk', 'Auenbund', 'Wurzelkinder'],
  desert: ['Dünenvolk', 'Oasenbund', 'Shamsi', 'Karawanen-Rat'],
  astral: ['Ätherkinder', 'Sternenbund', 'Lumini', 'Orbis-Sucher'],
};

export const CIV_PALETTES: { color: string; accent: string; style: LanguageStyle }[] = [
  { color: '#f59e0b', accent: '#fef3c7', style: 'solar' },
  { color: '#38bdf8', accent: '#e0f2fe', style: 'nordic' },
  { color: '#34d399', accent: '#d1fae5', style: 'sylvan' },
  { color: '#f43f5e', accent: '#ffe4e6', style: 'desert' },
  { color: '#a78bfa', accent: '#ede9fe', style: 'astral' },
  { color: '#fb7185', accent: '#fff1f2', style: 'solar' },
  { color: '#2dd4bf', accent: '#ccfbf1', style: 'sylvan' },
  { color: '#facc15', accent: '#fef9c3', style: 'desert' },
];

export const PLANET_NAMES = [
  'Aethel',
  'Terra Viva',
  'Orbis Minor',
  'Solara',
  'Veridia',
  'Caelum',
  'Novera',
  'Elysia',
  'Aurelia',
  'Borealis',
  'Celestine',
  'Demetra',
  'Eos Prima',
  'Fennara',
  'Gaiara',
  'Halcyon',
  'Ilyria',
  'Junora',
  'Kalliope',
  'Lumina',
  'Maris Alba',
  'Nimbara',
  'Oceana',
  'Pallas Nova',
  'Quirina',
  'Rhea Viridis',
  'Sylvara',
  'Thalassa',
  'Umbriel Vita',
  'Valoria',
  'Westara',
  'Xanthe',
  'Ysolde',
  'Zephyria',
  'Arcadia',
  'Brisara',
  'Cyrene',
  'Dalmora',
  'Esperia',
  'Florentis',
  'Gloria Mundi',
  'Hesperia',
  'Isara',
  'Kaldera',
  'Liora',
  'Meridia',
  'Neris',
  'Ophira',
];

export function generateCitizenName(rng: SeededRng, style: LanguageStyle, dynastyName?: string): {
  fullName: string;
  dynastyName: string;
} {
  const first = rng.pick(FIRST_NAMES[style]);
  const surname = dynastyName ?? `${rng.pick(SURNAME_PREFIX[style])}${rng.pick(SURNAME_SUFFIX)}`;
  return { fullName: `${first} ${surname}`, dynastyName: surname };
}

export function generateSettlementName(rng: SeededRng, style: LanguageStyle, used: Set<string>): string {
  for (let i = 0; i < 20; i++) {
    const candidate = `${rng.pick(CITY_PREFIX[style])}${rng.pick(CITY_SUFFIX)}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${rng.pick(CITY_PREFIX[style])}${rng.pick(CITY_SUFFIX)} ${rng.int(2, 9)}`;
}

export function generateCivName(rng: SeededRng, style: LanguageStyle, used: Set<string>): string {
  for (const name of CIV_NAMES[style]) {
    if (!used.has(name)) return name;
  }
  return `${rng.pick(CITY_PREFIX[style])}er Bund`;
}
