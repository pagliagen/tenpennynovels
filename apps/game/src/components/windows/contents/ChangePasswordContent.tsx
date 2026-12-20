/**
 * Cambio password dell'account. Le regole di robustezza stanno nel server,
 * che risponde con l'elenco di ciò che manca.
 */

'use client';

import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import styles from '@/styles/components/windows/ChangePassword.module.scss';

const FIELDS = [
  { name: 'currentPassword', label: 'Password attuale', autoComplete: 'current-password' },
  { name: 'newPassword', label: 'Nuova password', autoComplete: 'new-password' },
  { name: 'confirmNewPassword', label: 'Ripeti la nuova password', autoComplete: 'new-password' }
] as const;

type Values = Record<(typeof FIELDS)[number]['name'], string>;

const EMPTY: Values = { currentPassword: '', newPassword: '', confirmNewPassword: '' };

function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Cambio password non riuscito';

  const details = error.details as { violations?: string[]; newPassword?: string } | undefined;
  if (details?.violations?.length) return details.violations.join('. ');
  if (details?.newPassword) return details.newPassword;
  if (error.statusCode === 429) return 'Troppi tentativi: riprova più tardi';
  return error.message;
}

export function ChangePasswordContent(): JSX.Element {
  const [values, setValues] = useState<Values>(EMPTY);
  const mutation = useMutation({
    mutationFn: (body: Values) => api.post('/auth/change-password', body),
    onSuccess: () => setValues(EMPTY)
  });

  const mismatch = values.confirmNewPassword !== '' && values.newPassword !== values.confirmNewPassword;
  const incomplete = Object.values(values).some((value) => value === '');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!incomplete && !mismatch) mutation.mutate(values);
  };

  return (
    <div className={styles.root}>
      <form className={styles.form} onSubmit={submit}>
        <h2 className={styles.title}>Cambia password</h2>
        <img src="/images/anagrafe/barra-ouija.png" alt="" aria-hidden="true" className={styles.divider} />

        {FIELDS.map((field) => (
          <label key={field.name} className={styles.field}>
            <span className={styles.label}>{field.label}</span>
            <input
              type="password"
              className={styles.input}
              autoComplete={field.autoComplete}
              value={values[field.name]}
              onChange={(event) => {
                mutation.reset();
                setValues((current) => ({ ...current, [field.name]: event.target.value }));
              }}
            />
          </label>
        ))}

        <div className={styles.notes}>
          {mismatch && (
            <p className={`${styles.note} ${styles.error}`} role="alert">
              ✗ Le due password non coincidono
            </p>
          )}
          {mutation.isError && (
            <p className={`${styles.note} ${styles.error}`} role="alert">
              ✗ {errorMessage(mutation.error)}
            </p>
          )}
          {mutation.isSuccess && (
            <p className={`${styles.note} ${styles.success}`} role="status">
              ✓ Password aggiornata
            </p>
          )}
        </div>

        <button type="submit" className={styles.submit} disabled={incomplete || mismatch || mutation.isPending}>
          {mutation.isPending ? 'Salvataggio…' : 'Cambia password'}
        </button>
      </form>
    </div>
  );
}
