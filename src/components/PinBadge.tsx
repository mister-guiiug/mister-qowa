import { useT } from '../i18n';

export function PinBadge({ pin }: { pin: string }) {
  const t = useT();
  return (
    <div className="text-center">
      <p className="text-xs uppercase tracking-[0.3em] text-white/50">
        {t('pin.label')}
      </p>
      <p className="pl-[0.2em] font-display text-[clamp(2.25rem,12vw,3rem)] leading-tight tracking-[0.2em] text-brand-soft">
        {pin}
      </p>
    </div>
  );
}
