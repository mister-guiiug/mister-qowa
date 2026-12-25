import { describe, it, expect } from 'vitest';
import { makeTeams, teamStandings } from './teams';
import type { Score } from './contracts';

const enLice = (total: number): Score => ({ total, streak: 0 });
const hors = (total: number): Score => ({ ...enLice(total), eliminated: true });

/** Classement de trois équipes ; chaque joueur porte le nom de la sienne. */
const classer = (scores: Record<string, Score>, sansScore: string[] = []) =>
  teamStandings(
    makeTeams(3),
    scores,
    Object.fromEntries(
      [...Object.keys(scores), ...sansScore].map(id => [
        id,
        { teamId: id.replace(/\d/, '') },
      ])
    )
  );
const ordre = (...args: Parameters<typeof classer>) =>
  classer(...args).map(t => t.teamId);

describe('teamStandings', () => {
  it('additionne les points des joueurs et classe les équipes', () => {
    expect(
      classer({ red1: enLice(10), red2: enLice(20), blue1: enLice(50) }).map(
        t => [t.teamId, t.total]
      )
    ).toEqual([
      ['blue', 50],
      ['red', 30],
      ['yellow', 0],
    ]);
  });

  it('place une équipe qui a un survivant devant une équipe décimée', () => {
    expect(
      ordre({ red1: hors(900), blue1: enLice(100), yellow1: hors(500) })
    ).toEqual(['blue', 'red', 'yellow']);
  });

  it('un seul survivant suffit, et les points de ses éliminés comptent', () => {
    expect(
      classer({
        red1: hors(900),
        red2: enLice(10),
        blue1: enLice(100),
        yellow1: hors(2000),
      }).map(t => [t.teamId, t.total])
    ).toEqual([
      ['red', 910],
      ['blue', 100],
      ['yellow', 2000],
    ]);
  });

  it('un joueur en lice sans score fait survivre son équipe', () => {
    expect(ordre({ red1: hors(900) }, ['blue1']).slice(0, 2)).toEqual([
      'blue',
      'red',
    ]);
  });

  it('signale les équipes sans survivant, et elles seules', () => {
    const equipes = classer({
      red1: hors(900),
      blue1: enLice(100),
      yellow1: enLice(50),
    });
    expect(equipes.filter(t => 'eliminated' in t)).toEqual([
      expect.objectContaining({ teamId: 'red', eliminated: true }),
    ]);
  });

  it('hors élimination, une équipe vide n’est pas signalée', () => {
    expect(classer({ red1: enLice(0) }).filter(t => 'eliminated' in t)).toEqual(
      []
    );
  });
});
