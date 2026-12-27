/**
 * Character Face Claim Content Component
 *
 * Allows player to view and update their character's face claim (prestavolto).
 * Shows current status, validation, and Wikipedia search.
 *
 * @module components/windows/contents/CharacterFaceClaimContent
 * @since 2.0.0
 */

'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import React from 'react';

import { characterApi } from '@/lib/api/character';
import { useAuthStore } from '@/store/authStore';
import styles from '@/styles/components/windows/CharacterFaceClaim.module.scss';
import { logger } from '@common/logger';

/**
 * Debounce utility
 */
function debounce<T extends (...args: any[]) => any>(func: T, delay: number): (...args: Parameters<T>) => void {
  let timeoutId: NodeJS.Timeout;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => func(...args), delay);
  };
}

/**
 * Character Face Claim Content Component
 */
export function CharacterFaceClaimContent(): JSX.Element {
  const selectedCharacter = useAuthStore((state) => state.selectedCharacter);
  const queryClient = useQueryClient();

  const [prestavolto, setPrestavolto] = React.useState('');
  const [hasChanges, setHasChanges] = React.useState(false);

  // Face claim validation state
  const [faceClaimCheck, setFaceClaimCheck] = React.useState<{
    checking: boolean;
    exactMatch: { characterName: string; status: string } | null;
    allFaceClaims: Array<{
      prestavolto: string;
      characterName: string;
      characterId: string;
      playerStatus: string;
      prestavoltoApprovedAt: Date | null;
    }>;
  }>({
    checking: false,
    exactMatch: null,
    allFaceClaims: []
  });

  // Fetch character data
  const { data: character, isLoading } = useQuery({
    queryKey: ['character', selectedCharacter?._id],
    queryFn: () => characterApi.getById(selectedCharacter!._id),
    enabled: !!selectedCharacter?._id
  });

  // Initialize prestavolto from character data
  React.useEffect(() => {
    if (character && !hasChanges) {
      setPrestavolto(character.prestavolto || '');
    }
  }, [character, hasChanges]);

  // Load all face claims on mount (empty query returns all)
  React.useEffect(() => {
    checkFaceClaim('');
  }, []);

  // Update mutation (uses dedicated prestavolto endpoint)
  const updateMutation = useMutation({
    mutationFn: async (newPrestavolto: string) => {
      if (!selectedCharacter?._id) throw new Error('No character selected');
      return characterApi.updatePrestavolto(selectedCharacter._id, newPrestavolto);
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['character', selectedCharacter?._id] });
      setHasChanges(false);
      // L'anagrafe sotto è stato locale (non una query): va riletta, altrimenti il nuovo prestavolto non compare.
      // Query vuota = elenco completo, senza il confronto «già usato» con se stessi.
      checkFaceClaim('');

      // Show feedback based on approval status
      if (data.requiresApproval) {
        logger.info('⚠️ Cambio prestavolto richiede approvazione staff');
      } else if (data.hasDuplicate) {
        logger.info('⚠️ Prestavolto duplicato rilevato');
      }
    }
  });

  /**
   * Check face claim with backend
   */
  const checkFaceClaim = React.useCallback(
    debounce(async (value: string) => {
      setFaceClaimCheck({ checking: true, exactMatch: null, allFaceClaims: [] });

      try {
        const result = await characterApi.searchFaceClaims(value);
        setFaceClaimCheck({
          checking: false,
          exactMatch: result.exactMatch,
          allFaceClaims: result.allFaceClaims
        });
      } catch (error) {
        logger.error('Face claim check error:', { error });
        setFaceClaimCheck({ checking: false, exactMatch: null, allFaceClaims: [] });
      }
    }, 500),
    []
  );

  /**
   * Handle prestavolto change
   */
  const handleChange = (value: string) => {
    setPrestavolto(value);
    setHasChanges(value !== (character?.prestavolto || ''));
    checkFaceClaim(value);
  };

  /**
   * Handle save
   */
  const handleSave = () => {
    updateMutation.mutate(prestavolto);
  };

  if (isLoading) {
    return <div className={`${styles.root} ${styles.loading}`}>Caricamento...</div>;
  }

  if (!character) {
    return <div className={`${styles.root} ${styles.error}`}>Personaggio non trovato</div>;
  }

  const changed = prestavolto !== character.prestavolto;
  const claims = faceClaimCheck.allFaceClaims || [];

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <label htmlFor="prestavolto" className={styles.label}>
          Il tuo prestavolto
        </label>
        <div className={styles.inputRow}>
          <input
            type="text"
            id="prestavolto"
            value={prestavolto}
            onChange={(e) => handleChange(e.target.value)}
            className={styles.input}
            placeholder="es. Tom Hiddleston, Jane Austen..."
          />
          <button type="button" onClick={handleSave} disabled={!hasChanges || updateMutation.isPending} className={styles.saveButton}>
            {updateMutation.isPending ? 'Salvataggio...' : 'Salva'}
          </button>
        </div>
        <small className={styles.helpText}>Nome del VIP, attore o scrittore che &quot;presta il volto&quot; al tuo personaggio</small>

        <div className={styles.notes} aria-live="polite">
          {character.prestavoltoStatus === 'pending_duplicate' && (
            <p className={`${styles.note} ${styles.noteWarn}`}>⚠ Il tuo prestavolto è in attesa di approvazione staff (duplicato rilevato)</p>
          )}
          {character.prestavoltoStatus === 'approved' && (
            <p className={`${styles.note} ${styles.noteOk}`}>✓ Il tuo prestavolto è stato approvato dallo staff</p>
          )}

          {faceClaimCheck.checking && <p className={styles.note}>Verifica prestavolto...</p>}
          {!faceClaimCheck.checking && faceClaimCheck.exactMatch && changed && (
            <p className={`${styles.note} ${styles.noteWarn}`}>
              ⚠ Prestavolto già usato da <strong>{faceClaimCheck.exactMatch.characterName}</strong>. Richiederà approvazione staff.
            </p>
          )}
          {!faceClaimCheck.checking && !faceClaimCheck.exactMatch && prestavolto.length >= 3 && changed && (
            <p className={`${styles.note} ${styles.noteOk}`}>✓ Prestavolto disponibile</p>
          )}

          {updateMutation.isSuccess && updateMutation.data && (
            <p className={`${styles.note} ${updateMutation.data.requiresApproval ? styles.noteWarn : styles.noteOk}`}>
              {updateMutation.data.requiresApproval
                ? '⚠ Prestavolto aggiornato. Richiede approvazione staff per il cambio.'
                : updateMutation.data.hasDuplicate
                ? '✓ Prestavolto aggiornato. Duplicato rilevato - potrebbe richiedere approvazione staff.'
                : '✓ Prestavolto aggiornato con successo!'}
            </p>
          )}
          {updateMutation.isError && (
            <p className={`${styles.note} ${styles.noteErr}`}>✗ Errore durante il salvataggio: {(updateMutation.error as Error).message}</p>
          )}
        </div>
      </div>

      <div className={styles.divider} aria-hidden="true">
        <img src="/images/anagrafe/barra-ouija.png" alt="" className={styles.dividerImage} />
      </div>

      {/* Anagrafe Prestavolti - sempre visibile */}
      <div className={styles.registry}>
        <div className={styles.registryHead}>
          <h3 className={styles.registryTitle}>Anagrafe Prestavolti</h3>
        </div>

        {faceClaimCheck.checking ? (
          <p className={styles.message}>Caricamento...</p>
        ) : claims.length === 0 ? (
          <p className={styles.message}>Nessun prestavolto assegnato</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Prestavolto</th>
                  <th>Personaggio</th>
                  <th>Assegnato il</th>
                </tr>
              </thead>
              <tbody>
                {claims.slice(0, 100).map((claim, idx) => (
                  <tr key={idx}>
                    <td className={styles.claimCell}>{claim.prestavolto}</td>
                    <td>{claim.characterName}</td>
                    <td className={styles.dateCell}>
                      {claim.prestavoltoApprovedAt ? (
                        new Date(claim.prestavoltoApprovedAt).toLocaleDateString('it-IT', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric'
                        })
                      ) : (
                        <span className={styles.pending}>In attesa</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {claims.length > 100 && <p className={styles.footer}>Mostrati primi 100 risultati di {claims.length} totali</p>}
          </div>
        )}
      </div>
    </div>
  );
}
