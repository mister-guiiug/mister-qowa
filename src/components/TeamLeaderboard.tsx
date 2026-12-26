import { m } from 'framer-motion';
import type { TeamStanding } from '@shared/teams';
import { useT } from '../i18n';
import { teamName } from '../lib/labels';
import { EliminatedMark } from './EliminatedMark';

export function TeamLeaderboard({ standings }: { standings: TeamStanding[] }) {
  const t = useT();
  return (
    <ol className="flex flex-col gap-2">
      {standings.map((team, i) => (
        <m.li
          key={team.teamId}
          layout
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
          style={{ background: `${team.color}33` }}
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="w-5 shrink-0 text-right font-display text-white/70">
              {i + 1}
            </span>
            <span
              className="size-3 shrink-0 rounded-full"
              style={{ background: team.color }}
            />
            <span className="truncate font-semibold">
              {teamName(team.teamId, team.name, t)}
            </span>
            {team.eliminated ? <EliminatedMark /> : null}
          </span>
          <span className="shrink-0 font-display tabular-nums">
            {team.total}
          </span>
        </m.li>
      ))}
    </ol>
  );
}
