// Room codes and names. No accounts: a name is a first name or an animal, and it is gone when the
// room closes.

// No vowels, so a code never spells a word. No I, L, O, N or Y: they are easy to misread or mishear.
const LETTERS = 'BCDFGHJKMPQRSTVWXZ';
const CODE_LENGTH = 5;                                       // 1.9 million codes

export type Random = (max: number) => number;                // a whole number from 0 to max - 1

export const secureRandom: Random = (max) => {
  const box = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;         // drop the uneven tail, so every value is as likely
  do crypto.getRandomValues(box); while (box[0] >= limit);
  return box[0] % max;
};

export const newCode = (random: Random = secureRandom) =>
  Array.from({ length: CODE_LENGTH }, () => LETTERS[random(LETTERS.length)]).join('');

// What a person typed, as a code. null when it cannot be one.
export function readCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : null;
}

export const newKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
export const isKey = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);

export const NAME_LENGTH = 14;

// Letters, digits, spaces and ' - . only. Everything else is dropped, so invisible or reversed text cannot hide.
export function cleanName(text: string) {
  const plain = text.normalize('NFC').slice(0, 200).replace(/[^\p{L}\p{M}\p{N} '’.-]/gu, '').replace(/\s+/g, ' ').trim();
  return [...plain].slice(0, NAME_LENGTH).join('').replace(/\p{M}{3,}/gu, '').trim();
}

export const ANIMALS = {
  en: ['Moose', 'Loon', 'Beaver', 'Lynx', 'Otter', 'Owl', 'Puffin', 'Caribou', 'Raven', 'Fox', 'Wolf', 'Bison',
    'Heron', 'Orca', 'Narwhal', 'Marten', 'Cougar', 'Badger', 'Walrus', 'Falcon', 'Salmon', 'Beluga', 'Seal', 'Goose'],
  fr: ['Orignal', 'Huard', 'Castor', 'Lynx', 'Loutre', 'Hibou', 'Macareux', 'Caribou', 'Corbeau', 'Renard', 'Loup', 'Bison',
    'Héron', 'Orque', 'Narval', 'Martre', 'Couguar', 'Blaireau', 'Morse', 'Faucon', 'Saumon', 'Béluga', 'Phoque', 'Bernache'],
};
export type Lang = keyof typeof ANIMALS;
export const isLang = (value: unknown): value is Lang => value === 'en' || value === 'fr';

const same = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' }) === 0;

// The name to show: what they typed, or an animal. Two people never get the same one.
export function pickName(typed: string, taken: string[], lang: Lang = 'en', random: Random = secureRandom) {
  let name = cleanName(typed);
  if (!name) {
    const free = ANIMALS[lang].filter((animal) => !taken.some((other) => same(other, animal)));
    name = free.length ? free[random(free.length)] : ANIMALS[lang][random(ANIMALS[lang].length)];
  }
  for (let n = 2, base = name; taken.some((other) => same(other, name)); n++) {
    name = `${[...base].slice(0, NAME_LENGTH - 1 - String(n).length).join('').trim()} ${n}`;
  }
  return name;
}
