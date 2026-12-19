/** Inventario del mockup: due scaffali, un riquadro per oggetto, una vista per azione */
'use client';

import { useState, type FormEvent } from 'react';

import {
  useCharacterInventory,
  useDiscardItem,
  usePublicCharacterList,
  useSetEquipped,
  useTransferItem,
  type InventoryItemView
} from '@/hooks/useCharacterInventoryActions';
import type { CharacterSheetData, SheetCapabilities } from '@/hooks/useCharacterSheetData';
import { useAuthStore } from '@/store/authStore';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { ItemForm } from '../MasterForms';

import { GiveItem } from './GiveItem';
import { ItemIcon } from './ItemIcon';
import { Button, displayName, Empty, ErrorNote, SubTabs } from './ui';
import { RichDescription } from '@/components/shared/RichDescription';

type Tab = 'equipped' | 'stored';
type Action = 'move' | 'give' | 'discard';
type OpenAction = { action: Action | 'edit'; item: InventoryItemView };

interface InventoryPageProps {
  character: CharacterSheetData['character'];
  capabilities: SheetCapabilities;
}

export function InventoryPage({ character, capabilities }: InventoryPageProps): JSX.Element {
  const viewerId = useAuthStore((s) => s.selectedCharacter?._id);

  if (capabilities.viewPrivate) {
    return <OwnInventory characterId={character._id} canManage={capabilities.manageInventory} canEdit={capabilities.editItems} />;
  }

  return (
    <div className={styles.page}>
      <h1 className={`${styles.title} ${styles.sectionTitle}`}>Passa oggetto</h1>
      {capabilities.giveItem && viewerId ? (
        <GiveItem viewerId={viewerId} recipientId={character._id} recipientName={displayName(character)} />
      ) : (
        <Empty>L’inventario di questo personaggio è riservato. Si cedono oggetti solo fra personaggi approvati.</Empty>
      )}
    </div>
  );
}

function OwnInventory({ characterId, canManage, canEdit }: { characterId: string; canManage: boolean; canEdit: boolean }): JSX.Element {
  const { data, isLoading, error } = useCharacterInventory(characterId);
  const [tab, setTab] = useState<Tab>('equipped');
  const [open, setOpen] = useState<OpenAction | null>(null);
  const items = (tab === 'equipped' ? data?.equipped : data?.unequipped) ?? [];
  const units = items.reduce((total, item) => total + item.quantity, 0);

  if (open) {
    const done = () => setOpen(null);
    return open.action === 'edit'
      ? <ItemForm characterId={characterId} item={open.item} onDone={done} />
      : <ActionForm characterId={characterId} action={open.action} item={open.item} onDone={done} />;
  }

  return (
    <div className={styles.page}>
      <h1 className={`${styles.title} ${styles.sectionTitle}`}>Inventario</h1>
      <SubTabs<Tab> tabs={[['equipped', 'Equipaggiati'], ['stored', 'Inventario']]} value={tab} onChange={setTab} />
      <div className={styles.toolbar}>
        <h2>{tab === 'equipped' ? 'Oggetti equipaggiati' : 'Oggetti in inventario'}</h2>
        {data && <span>{units} unità</span>}
      </div>
      {isLoading && <Empty>Caricamento…</Empty>}
      <ErrorNote error={error} />
      {data && items.length === 0 && <p className={styles.meta}>Nessun oggetto in questa sezione.</p>}
      {items.map((item) => (
        <article key={item.inventoryItemId} className={styles.item}>
          <ItemIcon url={item.imageUrl} category={item.category} />
          <div>
            <span className={styles.count}>× {item.quantity}</span>
            <h3>{item.name}</h3>
            {item.description && <RichDescription text={item.description} html={item.descriptionHtml} />}
            {canManage && (
              <div className={styles.itemActions}>
                <Button quiet onClick={() => setOpen({ action: 'move', item })}>{item.isEquipped ? 'Riponi' : 'Equipaggia'}</Button>
                <Button quiet onClick={() => setOpen({ action: 'give', item })}>Cedi</Button>
                <Button quiet danger onClick={() => setOpen({ action: 'discard', item })}>Butta</Button>
                {canEdit && <Button quiet onClick={() => setOpen({ action: 'edit', item })}>Modifica</Button>}
              </div>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

function ActionForm({ characterId, action, item, onDone }: {
  characterId: string;
  action: Action;
  item: InventoryItemView;
  onDone: () => void;
}): JSX.Element {
  const equip = useSetEquipped(characterId);
  const discard = useDiscardItem(characterId);
  const transfer = useTransferItem(characterId);
  const { data } = usePublicCharacterList();
  const [quantity, setQuantity] = useState(1);
  const [recipientId, setRecipientId] = useState('');
  const candidates = (data?.characters ?? []).filter((c) => c.id !== characterId && c.status === 'approved');
  const pending = equip.isPending || discard.isPending || transfer.isPending;
  const valid = quantity >= 1 && quantity <= item.quantity && (action !== 'give' || !!recipientId);
  const title = action === 'give' ? 'Cedi oggetto' : action === 'discard' ? 'Butta oggetto' : item.isEquipped ? 'Riponi in inventario' : 'Equipaggia';
  const confirm = action === 'give' ? 'Cedi' : action === 'discard' ? 'Butta' : item.isEquipped ? 'Riponi' : 'Equipaggia';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const target = { inventoryItemId: item.inventoryItemId, quantity };
    const done = { onSuccess: onDone };
    if (action === 'give') transfer.mutate({ ...target, toCharacterId: recipientId }, done);
    else if (action === 'discard') discard.mutate(target, done);
    else equip.mutate({ ...target, equip: !item.isEquipped }, done);
  };

  return (
    <form className={styles.page} onSubmit={submit}>
      <h2 className={styles.formTitle}>{title}</h2>
      <p className={styles.meta}>{item.name} × {item.quantity}</p>
      <label className={styles.field}>
        <span>Quantità</span>
        <input
          type="number"
          className={styles.short}
          min={1}
          max={item.quantity}
          value={quantity || ''}
          required
          autoFocus
          onChange={(e) => setQuantity(Math.floor(Number(e.target.value)))}
        />
      </label>
      {action === 'give' && (
        <label className={styles.field}>
          <span>Personaggio destinatario</span>
          <select value={recipientId} required onChange={(e) => setRecipientId(e.target.value)}>
            <option value="">Scegli…</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>{displayName(c)}</option>
            ))}
          </select>
        </label>
      )}
      <ErrorNote error={equip.error ?? discard.error ?? transfer.error} />
      <div className={styles.formActions}>
        <Button quiet onClick={onDone}>Annulla</Button>
        <Button type="submit" disabled={!valid || pending}>{confirm}</Button>
      </div>
    </form>
  );
}
