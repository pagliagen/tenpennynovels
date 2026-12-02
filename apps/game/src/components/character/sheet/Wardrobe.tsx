/**
 * Linguetta col cappello e finestra "Abbigliamento attuale": chi guarda un
 * altro vede solo l'abito indossato, proprietario e master gestiscono il
 * guardaroba.
 */
'use client';

import classNames from 'classnames';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';

import type { CharacterSheetData, Outfit } from '@/hooks/useCharacterSheetData';
import { useRemoveOutfit, useSaveOutfit, useWearOutfit } from '@/hooks/useCharacterWardrobe';
import styles from '@/styles/components/character/sheet/Wardrobe.module.scss';

import { ErrorNote } from './pages/ui';

const MAX_FILE = 10 * 1024 * 1024;

type View = { mode: 'look' } | { mode: 'list' } | { mode: 'form'; outfit?: Outfit };

const TITLES: Record<View['mode'], string> = {
  look: 'Abbigliamento attuale',
  list: 'Guardaroba',
  form: 'Modifica abbigliamento'
};

interface WardrobeProps {
  character: CharacterSheetData['character'];
  canManage: boolean;
  className: string | undefined;
}

export function Wardrobe({ character, canManage, className }: WardrobeProps): JSX.Element | null {
  const [open, setOpen] = useState(false);

  if (!canManage && !character.activeOutfit) return null;

  return (
    <>
      <button
        type="button"
        className={classNames(className)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Abbigliamento attuale"
        title="Abbigliamento attuale"
        onClick={() => setOpen(true)}
      >
        <img src="/images/character-sheet/icon-outfit.png" alt="" width={29} height={29} />
      </button>
      {open && createPortal(
        <WardrobeDialog character={character} canManage={canManage} onClose={() => setOpen(false)} />,
        document.body
      )}
    </>
  );
}

function WardrobeDialog({ character, canManage, onClose }: {
  character: CharacterSheetData['character'];
  canManage: boolean;
  onClose: () => void;
}): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<View>({ mode: 'look' });
  const wear = useWearOutfit(character._id);
  const active = character.activeOutfit;

  // showModal: la finestra sta sopra tutto, trattiene il focus e si chiude con Esc
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="wardrobe-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className={styles.body}>
        <header>
          <h2 id="wardrobe-title">{TITLES[view.mode]}</h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Chiudi abbigliamento">×</button>
        </header>

        {view.mode === 'look' && (
          <>
            {active ? (
              <>
                <Picture outfit={active} />
                {active.description && <p>{active.description}</p>}
              </>
            ) : (
              <p className={styles.empty}>Nessun abbigliamento attivo.</p>
            )}
            {canManage && (
              <footer>
                <button type="button" onClick={() => setView({ mode: 'list' })}>✎ Modifica</button>
              </footer>
            )}
          </>
        )}

        {view.mode === 'list' && (
          <>
            {(character.wardrobe ?? []).length === 0 && <p className={styles.empty}>Il guardaroba è vuoto.</p>}
            <ul className={styles.list}>
              {(character.wardrobe ?? []).map((outfit) => {
                const worn = outfit._id === active?._id;
                return (
                  <li key={outfit._id}>
                    <img src={outfit.imageUrl} alt="" />
                    <span>{outfit.name}</span>
                    <button type="button" disabled={worn || wear.isPending} onClick={() => wear.mutate(outfit._id)}>
                      {worn ? '✓ In uso' : 'Indossa'}
                    </button>
                    <button type="button" aria-label={`Modifica ${outfit.name}`} onClick={() => setView({ mode: 'form', outfit })}>✎</button>
                  </li>
                );
              })}
            </ul>
            <ErrorNote error={wear.error} />
            <footer>
              <button type="button" onClick={() => setView({ mode: 'look' })}>Torna al look</button>
              <button type="button" onClick={() => setView({ mode: 'form' })}>+ Nuovo abito</button>
            </footer>
          </>
        )}

        {view.mode === 'form' && (
          <OutfitForm characterId={character._id} outfit={view.outfit} onDone={() => setView({ mode: 'list' })} />
        )}
      </div>
    </dialog>
  );
}

function Picture({ outfit }: { outfit: Outfit }): JSX.Element {
  const [failed, setFailed] = useState<string | null>(null);
  return failed === outfit.imageUrl ? (
    <p className={styles.empty}>Foto non disponibile.</p>
  ) : (
    <img className={styles.photo} src={outfit.imageUrl} alt={outfit.name} onError={() => setFailed(outfit.imageUrl)} />
  );
}

function OutfitForm({ characterId, outfit, onDone }: { characterId: string; outfit?: Outfit; onDone: () => void }): JSX.Element {
  const save = useSaveOutfit(characterId);
  const remove = useRemoveOutfit(characterId);
  const [name, setName] = useState(outfit?.name ?? '');
  const [description, setDescription] = useState(outfit?.description ?? '');
  const [file, setFile] = useState<File>();
  const [confirming, setConfirming] = useState(false);
  const tooBig = !!file && file.size > MAX_FILE;
  const pending = save.isPending || remove.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ outfitId: outfit?._id, name, description, file }, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit}>
      <label>
        <span>Nome abbigliamento</span>
        <input value={name} maxLength={80} placeholder="Abito da giorno" required onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        <span>{outfit ? 'Sostituisci la foto (facoltativo)' : 'Carica una foto'}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          required={!outfit}
          onChange={(e) => setFile(e.target.files?.[0])}
        />
      </label>
      {tooBig && <p role="alert">La foto supera i 10 MB.</p>}
      <label>
        <span>Descrizione (facoltativa)</span>
        <textarea value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <ErrorNote error={save.error ?? remove.error} />
      <footer>
        {outfit && (
          <button
            type="button"
            disabled={pending}
            onClick={() => (confirming ? remove.mutate(outfit._id, { onSuccess: onDone }) : setConfirming(true))}
          >
            {confirming ? 'Confermi?' : 'Rimuovi'}
          </button>
        )}
        <button type="button" onClick={onDone}>Annulla</button>
        <button type="submit" disabled={pending || tooBig || !name.trim()}>{save.isPending ? 'Salvataggio…' : 'Salva'}</button>
      </footer>
    </form>
  );
}
