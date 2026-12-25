import { Triangle, Diamond, Circle, Square } from 'lucide-react';
import type { ComponentType } from 'react';

// Couleur ET forme (a11y : ne pas distinguer par la seule couleur).
// Le jaune exige un texte SOMBRE (blanc sur #d89e00 = contraste 2,4:1 < 4,5).
const STYLES: {
  bg: string;
  fg: string;
  Icon: ComponentType<{ className?: string }>;
}[] = [
  { bg: 'bg-answer-red', fg: 'text-white', Icon: Triangle },
  { bg: 'bg-answer-blue', fg: 'text-white', Icon: Diamond },
  { bg: 'bg-answer-yellow', fg: 'text-[#1a1230]', Icon: Circle },
  { bg: 'bg-answer-green', fg: 'text-white', Icon: Square },
];

/** Apparence de la n-ième réponse, la même chez l'hôte et chez les joueurs. */
export const answerStyle = (index: number) => STYLES[index % STYLES.length]!;
