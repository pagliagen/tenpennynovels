'use client';

import { useState } from 'react';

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

import { GiveItem } from './GiveItem';
import { Button, ConfirmButton, displayName, Empty, ErrorNote, sheetName, SubTabs } from './ui';

type Tab = 'equipped' | 'stored';

interface InventoryPageProps {
  character: CharacterSheetData['character'];
  capabilities: SheetCapabilities;
}

export function InventoryPage({ character, capabilities }: InventoryPageProps): JSX.Element {
  const viewerId = useAuthStore((s) => s.selectedCharacter?._id);

  if (capabilities.viewPrivate) {
    return <OwnInventory characterId={character._id} canManage={capabilities.manageInventory} />;
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Passa oggetto</h1>
      {capabilities.giveItem && viewerId ? (
        <GiveItem viewerId={viewerId} recipientId={character._id} recipientName={sheetName(character)} />
      ) : (
        <Empty>L’inventario di questo personaggio è riservato.</Empty>
      )}
    </div>
  );
}

function OwnInventory({ characterId, canManage }: { characterId: string; canManage: boolean }): JSX.Element {
  const { data, isLoading, error } = useCharacterInventory(characterId);
  const [tab, setTab] = useState<Tab>('equipped');
  const items = (tab === 'equipped' ? data?.equipped : data?.unequipped) ?? [];

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Inventario</h1>
      <SubTabs<Tab>
        tabs={[['equipped', `Equipaggiati (${data?.equipped.length ?? 0})`], ['stored', `Inventario (${data?.unequipped.length ?? 0})`]]}
        value={tab}
        onChange={setTab}
      />
      {isLoading && <Empty>Caricamento…</Empty>}
      <ErrorNote error={error} />
      {data && items.length === 0 && <Empty>{tab === 'equipped' ? 'Nulla di equipaggiato.' : 'Nessun oggetto riposto.'}</Empty>}
      {items.map((item) => (
        <ItemRow key={item.inventoryItemId} characterId={characterId} item={item} canManage={canManage} />
      ))}
    </div>
  );
}

function ItemRow({ characterId, item, canManage }: { characterId: string; item: InventoryItemView; canManage: boolean }): JSX.Element {
  const equip = useSetEquipped(characterId);
  const discard = useDiscardItem(characterId);
  const [chosen, setChosen] = useState(item.quantity);
  const [giving, setGiving] = useState(false);
  const quantity = Math.min(chosen, item.quantity);
  const pending = equip.isPending || discard.isPending;

  return (
    <article className={styles.item}>
      <ItemImage url={item.imageUrl} />
      <div>
        <header className={styles.cardHead}>
          <h2>{item.name}</h2>
          <strong>×{item.quantity}</strong>
        </header>
        {item.description && <p className={styles.cardText}>{item.description}</p>}
        {canManage && (
          <div className={styles.row}>
            {item.quantity > 1 && (
              <label className={styles.quantity}>
                Unità
                <input
                  type="number"
                  min={1}
                  max={item.quantity}
                  value={quantity}
                  onChange={(e) => setChosen(Math.max(1, Math.min(item.quantity, Math.floor(Number(e.target.value)) || 1)))}
                />
              </label>
            )}
            <Button disabled={pending} onClick={() => equip.mutate({ inventoryItemId: item.inventoryItemId, equip: !item.isEquipped, quantity })}>
              {item.isEquipped ? 'Riponi' : 'Equipaggia'}
            </Button>
            <Button quiet onClick={() => setGiving(!giving)}>{giving ? 'Annulla' : 'Cedi'}</Button>
            <ConfirmButton label="Butta" confirmLabel={`Butti ×${quantity}?`} disabled={pending} onConfirm={() => discard.mutate({ inventoryItemId: item.inventoryItemId, quantity })} />
          </div>
        )}
        {giving && <RecipientPicker characterId={characterId} item={item} quantity={quantity} onDone={() => setGiving(false)} />}
        <ErrorNote error={equip.error ?? discard.error} />
      </div>
    </article>
  );
}

/** Molte immagini del catalogo non esistono: al posto del riquadro rotto, il simbolo */
function ItemImage({ url }: { url?: string }): JSX.Element {
  const [broken, setBroken] = useState(false);
  return url && !broken
    ? <img src={url} alt="" onError={() => setBroken(true)} />
    : <span className={styles.itemIcon} aria-hidden="true">❖</span>;
}

function RecipientPicker({ characterId, item, quantity, onDone }: {
  characterId: string;
  item: InventoryItemView;
  quantity: number;
  onDone: () => void;
}): JSX.Element {
  const { data } = usePublicCharacterList();
  const transfer = useTransferItem(characterId);
  const [recipientId, setRecipientId] = useState('');
  const candidates = (data?.characters ?? []).filter((c) => c.id !== characterId && c.status === 'approved');

  return (
    <div className={styles.row}>
      <select className={styles.select} value={recipientId} aria-label="Destinatario" onChange={(e) => setRecipientId(e.target.value)}>
        <option value="">Destinatario…</option>
        {candidates.map((c) => (
          <option key={c.id} value={c.id}>{displayName(c)}</option>
        ))}
      </select>
      <ConfirmButton
        label={`Cedi ×${quantity}`}
        disabled={!recipientId || transfer.isPending}
        onConfirm={() => transfer.mutate({ inventoryItemId: item.inventoryItemId, toCharacterId: recipientId, quantity }, { onSuccess: onDone })}
      />
      <ErrorNote error={transfer.error} />
    </div>
  );
}
