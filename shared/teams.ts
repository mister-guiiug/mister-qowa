/** Mode équipe : équipes prédéfinies (couleurs du jeu) + classement agrégé. */

import type { Score } from './contracts';

export interface Team {
  id: string;
  name: string;
  color: string;
}

export interface TeamStanding {
  teamId: string;
  name: string;
  color: string;
  total: number;
  /** Mode élimination : plus aucun joueur en lice. */
  eliminated?: boolean;
}

export const TEAM_PRESETS: Team[] = [
  { id: 'red', name: 'Rouge', color: '#e21b3c' },
  { id: 'blue', name: 'Bleu', color: '#1368ce' },
  { id: 'yellow', name: 'Jaune', color: '#d89e00' },
  { id: 'green', name: 'Vert', color: '#26890c' },
];

/** Renvoie les `count` premières équipes (borné 2..4). */
export function makeTeams(count: number): Team[] {
  return TEAM_PRESETS.slice(0, Math.min(4, Math.max(2, count)));
}

/**
 * Agrège les scores individuels par équipe (mode équipe). En mode élimination,
 * une équipe qui a encore un joueur en lice passe devant les autres ; les points
 * départagent, ceux des joueurs éliminés compris.
 */
export function teamStandings(
  teams: Team[],
  scores: Record<string, Score>,
  players: Record<string, { teamId?: string }>
): TeamStanding[] {
  const totals: Record<string, number> = {};
  for (const [pid, s] of Object.entries(scores)) {
    const tid = players[pid]?.teamId;
    if (tid) totals[tid] = (totals[tid] ?? 0) + s.total;
  }
  const elimination = Object.values(scores).some(s => s.eliminated);
  const alive = new Set(
    Object.entries(players)
      .filter(([pid]) => !scores[pid]?.eliminated)
      .map(([, p]) => p.teamId)
  );
  return teams
    .map(t => ({
      teamId: t.id,
      name: t.name,
      color: t.color,
      total: totals[t.id] ?? 0,
      ...(elimination && !alive.has(t.id) ? { eliminated: true } : {}),
    }))
    .sort(
      (a, b) =>
        Number(a.eliminated ?? false) - Number(b.eliminated ?? false) ||
        b.total - a.total
    );
}
