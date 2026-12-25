import { useT } from '../i18n';

/**
 * Explique qu'un joueur ou une équipe soit classé derrière d'autres qui ont
 * moins de points.
 */
export function EliminatedMark() {
  const t = useT();
  const label = t('leaderboard.eliminated');
  return (
    <span role="img" aria-label={label} title={label} className="shrink-0">
      💀
    </span>
  );
}
