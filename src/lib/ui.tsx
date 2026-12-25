/** Primitives UI partagées (Tailwind v4). Mobile-first, contrastées, tactiles. */
import type { ComponentProps, ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

export function Screen({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <main
      // Marges d'au moins l'encoche et la barre d'accueil : `viewport-fit=cover`
      // fait passer la page dessous une fois l'app installée.
      className={`mx-auto flex min-h-dvh w-full max-w-xl flex-col pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] sm:py-6 ${className}`}
    >
      {children}
    </main>
  );
}

/** Lien de retour en tête d'écran : discret à l'œil, 44 px sous le doigt. */
export function BackButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-ml-2 mb-1 inline-flex min-h-11 items-center gap-1 self-start px-2 text-sm text-white/60 hover:text-white"
    >
      <ArrowLeft className="size-4" /> {children}
    </button>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-3xl bg-white/5 p-5 ring-1 ring-white/10 backdrop-blur ${className}`}
    >
      {children}
    </div>
  );
}

// `ComponentProps<'button'>` plutôt que `ButtonHTMLAttributes` : inclut `ref`,
// que React 19 passe comme une prop ordinaire.
type ButtonProps = ComponentProps<'button'> & {
  variant?: 'primary' | 'ghost' | 'danger';
  full?: boolean;
  /** Marges et texte réduits, même hauteur tactile (rangées de boutons). */
  compact?: boolean;
};

export function Button({
  variant = 'primary',
  full = false,
  compact = false,
  className = '',
  ...props
}: ButtonProps) {
  const styles: Record<string, string> = {
    primary: 'bg-brand text-white hover:brightness-110 active:scale-[.98]',
    ghost: 'bg-white/10 text-white hover:bg-white/15',
    danger: 'bg-rose-600 text-white hover:bg-rose-500',
  };
  return (
    <button
      // `aria-disabled` reçoit le MÊME habillage que `disabled` : c'est ce que
      // pose `useActionGuard` du socle, qui refuse `disabled` natif pour garder
      // le bouton focusable — l'utilisateur doit pouvoir DÉCOUVRIR le motif.
      // Sans cette paire de variantes, un bouton gardé resterait plein contraste
      // et donnerait envie de cliquer.
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl py-3 font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${
        styles[variant]
      } ${compact ? 'px-3 text-sm' : 'px-5 text-base'} ${full ? 'w-full' : ''} ${className}`}
      {...props}
    />
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-white/70">
      <div className="size-8 animate-spin rounded-full border-3 border-white/20 border-t-white" />
      {label ? <p className="text-sm">{label}</p> : null}
    </div>
  );
}
