'use client';

import { useState, type KeyboardEvent } from 'react';

import { parseSkillTotal, settleSkillTotal } from '@/lib/utils/skillInput';

interface SkillTotalInputProps {
  /** Totale attuale dell'abilità (dallo store) */
  value: number;
  /** Base + bonus fissi: sotto questo valore non si scende */
  min: number;
  /** Tetto di creazione */
  max: number;
  /** Chiamato a ogni numero valido digitato e, uscendo dal campo, con il valore corretto */
  onCommit: (total: number) => void;
  className?: string;
  disabled?: boolean;
  title?: string;
  ariaLabel: string;
}

/**
 * Campo «totale» di un'abilità.
 *
 * Tiene ciò che si sta scrivendo in uno stato locale: svuotare il campo o digitare
 * «7» per arrivare a «75» non scrive 0 né un totale sotto la base nello store. Un
 * numero valido aggiorna subito il budget; uscendo dal campo (o con Invio) il
 * valore viene portato nei limiti e un testo non numerico torna all'ultimo valore.
 */
export function SkillTotalInput({
  value,
  min,
  max,
  onCommit,
  className,
  disabled,
  title,
  ariaLabel,
}: SkillTotalInputProps): JSX.Element {
  const [draft, setDraft] = useState<string | null>(null);

  const settle = (raw: string) => {
    const next = settleSkillTotal(raw, value, min, max);
    if (next !== value) onCommit(next);
    setDraft(null);
  };

  return (
    <input
      type="number"
      inputMode="numeric"
      value={draft ?? String(value)}
      onChange={(e) => {
        setDraft(e.target.value);
        const parsed = parseSkillTotal(e.target.value);
        if (parsed !== null) onCommit(parsed);
      }}
      onBlur={(e) => settle(e.target.value)}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      min={min}
      max={max}
      className={className}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
    />
  );
}
