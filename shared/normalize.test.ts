import { describe, it, expect } from 'vitest';
import { normalizeFreeText, freeTextMatches } from './normalize';

describe('normalizeFreeText', () => {
  it('retire accents, casse et espaces superflus', () => {
    expect(normalizeFreeText('  Café  Crème ')).toBe('cafe creme');
  });

  it('respecte caseSensitive', () => {
    expect(normalizeFreeText('Paris', true)).toBe('Paris');
    expect(normalizeFreeText('Paris', false)).toBe('paris');
  });
});

describe('freeTextMatches', () => {
  it('matche malgré accents/casse', () => {
    expect(freeTextMatches('ELEPHANT', ['éléphant'])).toBe(true);
  });
  it('respecte caseSensitive', () => {
    expect(freeTextMatches('paris', ['Paris'], true)).toBe(false);
    expect(freeTextMatches('Paris', ['Paris'], true)).toBe(true);
  });
  it('rejette une mauvaise réponse', () => {
    expect(freeTextMatches('Lyon', ['Paris', 'paname'])).toBe(false);
  });

  it.each([
    ['Shakespear', 'Shakespeare'],
    ['Napolèon', 'Napoléon'],
    ['Camberra', 'Canberra'],
    ['Pyhtagore', 'Pythagore'], // deux lettres inversées
    ['Belgiqe', 'Belgique'],
    ['pays bsa', 'Pays-Bas'], // le trait d'union n'est pas une faute
    ['Cote d’Ivoire', "Côte d'Ivoire"],
  ])('pardonne la faute de frappe : %s pour %s', (tape, attendu) => {
    expect(freeTextMatches(tape, [attendu])).toBe(true);
  });

  it.each([
    ['Irak', 'Iran'], // mot court : une lettre en change le sens
    ['1914', '1915'],
    ['5', '-5'],
    ['Louis XIV en 1643', 'Louis XIV en 1654'],
    ['Niger', 'Nigeria'],
    ['Slovénie', 'Slovaquie'],
    ['Autriche', 'Australie'],
  ])('ne confond pas %s et %s', (tape, attendu) => {
    expect(freeTextMatches(tape, [attendu])).toBe(false);
  });

  it('exige la réponse exacte quand la casse compte', () => {
    expect(freeTextMatches('Shakespear', ['Shakespeare'], true)).toBe(false);
  });
});
