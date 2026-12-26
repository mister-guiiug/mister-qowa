/**
 * Normalisation des réponses libres — fonction UNIQUE partagée client + serveur (D9).
 * On ne hashe JAMAIS une réponse libre « pour la sécurité » (faux sens) : on ne
 * fait que comparer des formes normalisées.
 */

const DIACRITICS = /[̀-ͯ]/g;

export function normalizeFreeText(
  input: string,
  caseSensitive = false
): string {
  let out = input.trim().normalize('NFKD').replace(DIACRITICS, '');
  // Entre deux lettres, trait d'union et apostrophe valent une espace. Devant un
  // chiffre, non : -5 n'est pas 5.
  if (!caseSensitive)
    out = out.toLowerCase().replace(/(?<=\p{L})[-‐‑'’](?=\p{L})/gu, ' ');
  return out.replace(/\s+/g, ' ');
}

/**
 * Nombre de fautes de frappe entre deux textes : lettre en trop, manquante,
 * changée, ou deux voisines inversées (distance de Damerau-Levenshtein).
 */
function typos(a: string, b: string): number {
  let beforeLast: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      let best = Math.min(
        last[j]! + 1,
        row[j - 1]! + 1,
        last[j - 1]! + (same ? 0 : 1)
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        best = Math.min(best, beforeLast[j - 2]! + 1);
      row.push(best);
    }
    beforeLast = last;
    last = row;
  }
  return last[b.length]!;
}

/**
 * Fautes pardonnées. Aucune sur un mot court (Iran / Irak) ni dès qu'il y a un
 * chiffre : 1914 n'est pas une faute de frappe pour 1915.
 */
function allowedTypos(expected: string): number {
  if (/\d/.test(expected) || expected.length < 6) return 0;
  return expected.length < 12 ? 1 : 2;
}

export function freeTextMatches(
  answer: string,
  accepted: readonly string[],
  caseSensitive = false
): boolean {
  const a = normalizeFreeText(answer, caseSensitive);
  return accepted.some(x => {
    const expected = normalizeFreeText(x, caseSensitive);
    if (expected === a) return true;
    // « Sensible à la casse » : l'auteur veut la réponse à la lettre près.
    return !caseSensitive && typos(a, expected) <= allowedTypos(expected);
  });
}
