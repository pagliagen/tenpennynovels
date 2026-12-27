/**
 * Combat Action Message Component
 *
 * Shows the result of a resolved confrontation (combat or social).
 * Displays opposed roll with attack vs defense, success levels, and outcome.
 *
 * @module components/chat/message-types/CombatActionMessage
 * @since 2.0.0 (TiroContrapposto Phase 1)
 */

'use client';

import { useMessageInteractions } from '@/hooks/useMessageInteractions';
import styles from '@/styles/components/chat/message-types/CombatActionMessage.module.scss';

import { MessageShell, MessageSender, type MessageTypeProps } from './MessageShell';

export function CombatActionMessage({ message, currentCharacterId }: MessageTypeProps): JSX.Element {
  const interactions = useMessageInteractions(message, currentCharacterId);
  const confrontation = message.confrontation;

  // Map success levels to Italian labels
  const degreeLabels: Record<string, string> = {
    critical: 'Critico',
    extreme: 'Estremo',
    hard: 'Difficile',
    normal: 'Normale',
    failure: 'Fallimento',
    fumble: 'Fallimento Critico'
  };

  // Map outcomes to Italian labels
  const outcomeLabels: Record<string, string> = {
    hit: 'Colpito!',
    miss: 'Mancato!',
    parry: 'Parato!',
    dodge: 'Schivato!',
    disarm: 'Disarmato!',
    attacker_wins: 'Attaccante vince!',
    defender_wins: 'Difensore vince!',
    draw: 'Pareggio!'
  };

  return (
    <MessageShell
      message={message}
      interactions={interactions}
      styles={styles}
      withFooter
      left={
        <MessageSender
          message={message}
          interactions={interactions}
          styles={styles}
          afterName={
            <>
              {/* Raggirare: la bugia vera (hiddenContent), il backend la manda solo a
                  master + autore — chiunque altro riceve il campo assente, niente da
                  nascondere lato client (regola 4). */}
              {message.hiddenContent && (
                <span className={styles.hiddenLieIcon} title={message.hiddenContent} aria-label="Bugia (Raggirare)">
                  🎭
                </span>
              )}
            </>
          }
        />
      }
    >
      <>
        {/* Raggirare: rivelazione per il difensore, integrata in questo
            stesso messaggio — il backend la manda solo al difensore
            (e al master), mai all'attaccante. Renderizzata SOPRA
            message.content: il preambolo introduce l'azione RP che
            segue subito sotto (stesso .messageContent già mostrato
            a chiunque, non duplicato). */}
        {confrontation?.messageForDefender && (
          <div className={styles.messageForDefender}>
            <div>{confrontation.messageForDefender}</div>
          </div>
        )}

        {message.content && <div className={styles.messageContent}>{message.content}</div>}

        {/* Confrontation result display */}
        {confrontation && confrontation.phase === 'result' && confrontation.hiddenResultForAttacker && confrontation.attackRoll === undefined && (
          <div className={styles.confrontationResult}>
            Hai effettuato un tiro di Raggirare.
          </div>
        )}
        {confrontation && confrontation.phase === 'result' && !(confrontation.hiddenResultForAttacker && confrontation.attackRoll === undefined) && (
          <div className={styles.confrontationResult}>
            {/* Opposed roll display */}
            <div className={styles.opposedRoll}>
              {/* Attacker side */}
              <div className={styles.rollSide}>
                <div className={styles.skillName}>{confrontation.attackSkill}</div>
                <div className={styles.rollValue}>{confrontation.attackRoll}</div>
                <div className={styles.degree}>
                  {confrontation.attackSuccessLevel && degreeLabels[confrontation.attackSuccessLevel]}
                </div>
              </div>

              {/* VS divider */}
              <div className={styles.versus}>VS</div>

              {/* Defender side */}
              <div className={styles.rollSide}>
                <div className={styles.skillName}>{confrontation.defenseSkill}</div>
                <div className={styles.rollValue}>{confrontation.defenseRoll}</div>
                <div className={styles.degree}>
                  {confrontation.defenseSuccessLevel && degreeLabels[confrontation.defenseSuccessLevel]}
                </div>
              </div>
            </div>

            {/* Outcome */}
            {confrontation.outcome && (
              <div className={`${styles.outcome} ${styles[`outcome_${confrontation.outcome}`]}`}>
                {outcomeLabels[confrontation.outcome] || confrontation.outcome}
              </div>
            )}

            {/* Damage (Phase 2) */}
            {confrontation.damageDealt !== undefined && confrontation.damageDealt > 0 && (
              <div className={styles.damageSection}>
                <div className={styles.damageLabel}>Danno Inflitto:</div>
                <div className={styles.damageValue}>
                  {confrontation.damageDealt} HP
                </div>
                {confrontation.damageFormula && (
                  <div className={styles.damageFormula}>({confrontation.damageFormula})</div>
                )}
              </div>
            )}
          </div>
        )}
      </>
    </MessageShell>
  );
}
