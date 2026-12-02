/** Mattoni condivisi dalle pagine del fascicolo */
'use client';

import classNames from 'classnames';
import { useEffect, useState, type ReactNode } from 'react';

import styles from '@/styles/components/character/sheet/Pages.module.scss';

export function errorText(error: unknown): string {
  const e = error as { response?: { data?: { error?: string } }; message?: string } | null;
  return e?.response?.data?.error || e?.message || 'Operazione non riuscita. Riprova.';
}

export function ErrorNote({ error }: { error: unknown }): JSX.Element | null {
  return error ? <p className={styles.error} role="alert">{errorText(error)}</p> : null;
}

export function SubTabs<T extends string>({ tabs, value, onChange }: {
  tabs: Array<[T, string]>;
  value: T;
  onChange: (next: T) => void;
}): JSX.Element {
  return (
    <div className={styles.subTabs}>
      {tabs.map(([key, label]) => (
        <button key={key} type="button" aria-pressed={value === key} className={classNames(value === key && styles.active)} onClick={() => onChange(key)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Button({ children, onClick, disabled, type = 'button', quiet, danger }: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
  quiet?: boolean;
  danger?: boolean;
}): JSX.Element {
  return (
    <button type={type} className={classNames(styles.button, quiet && styles.quiet, danger && styles.danger)} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

/** Azione irreversibile: il primo click chiede conferma, il secondo esegue */
export function ConfirmButton({ label, confirmLabel = 'Confermi?', onConfirm, disabled, danger }: {
  label: string;
  confirmLabel?: string;
  onConfirm: () => void;
  disabled?: boolean;
  danger?: boolean;
}): JSX.Element {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);

  return (
    <Button
      quiet
      danger={danger}
      disabled={disabled}
      onClick={() => {
        if (armed) onConfirm();
        setArmed(!armed);
      }}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}

export function Empty({ children }: { children: ReactNode }): JSX.Element {
  return <p className={styles.empty}>{children}</p>;
}

/** Nell'elenco pubblico `name` a volte contiene già il cognome */
export function displayName({ name, surname }: { name: string; surname?: string }): string {
  return !surname || name.endsWith(surname) ? name : `${name} ${surname}`;
}

/** Nome con cui il personaggio compare nella scheda (`name` è il nome utente) */
export function sheetName(character: { name: string; firstName?: string; surname?: string }): string {
  return [character.firstName, character.surname].filter(Boolean).join(' ') || character.name;
}

export const formatDay = (value: string | Date): string => new Date(value).toLocaleDateString('it-IT');
