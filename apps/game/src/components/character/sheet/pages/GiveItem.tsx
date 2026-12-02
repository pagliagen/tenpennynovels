/** Chi guarda cede un PROPRIO oggetto: dell'inventario del destinatario non si vede nulla */
'use client';

import { useState } from 'react';

import { useCharacterInventory, useTransferItem } from '@/hooks/useCharacterInventoryActions';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { ConfirmButton, Empty, ErrorNote } from './ui';

export function GiveItem({ viewerId, recipientId, recipientName }: { viewerId: string; recipientId: string; recipientName: string }): JSX.Element {
  const { data, isLoading, error } = useCharacterInventory(viewerId);
  const transfer = useTransferItem(viewerId);
  const [itemId, setItemId] = useState('');
  const [chosen, setChosen] = useState(1);
  const [delivered, setDelivered] = useState<string | null>(null);
  const items = [...(data?.unequipped ?? []), ...(data?.equipped ?? [])];
  const item = items.find((i) => i.inventoryItemId === itemId);
  const quantity = item ? Math.min(chosen, item.quantity) : 1;

  if (isLoading) return <Empty>Caricamento…</Empty>;

  return (
    <>
      <p className={styles.cardText}>Destinatario: <strong>{recipientName}</strong></p>
      <p className={styles.meta}>Seleziona un oggetto in tuo possesso. L’inventario del destinatario è riservato.</p>
      <ErrorNote error={error} />
      {data && items.length === 0 && <Empty>Non hai oggetti da cedere.</Empty>}
      {items.length > 0 && (
        <>
          <label className={styles.field}>
            <span>Oggetto</span>
            <select value={itemId} onChange={(e) => { setItemId(e.target.value); setChosen(1); setDelivered(null); }}>
              <option value="">Scegli…</option>
              {items.map((i) => (
                <option key={i.inventoryItemId} value={i.inventoryItemId}>
                  {i.name} ×{i.quantity}{i.isEquipped ? ' (equipaggiato)' : ''}
                </option>
              ))}
            </select>
          </label>
          {item && (
            <label className={styles.field}>
              <span>Quantità</span>
              <select value={quantity} onChange={(e) => setChosen(Number(e.target.value))}>
                {Array.from({ length: Math.min(item.quantity, 100) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          <div className={styles.row}>
            <ConfirmButton
              label="Cedi oggetto"
              confirmLabel={`Confermi la cessione ×${quantity}?`}
              disabled={!item || transfer.isPending}
              onConfirm={() => item && transfer.mutate(
                { inventoryItemId: item.inventoryItemId, toCharacterId: recipientId, quantity },
                { onSuccess: () => { setDelivered(`${item.name} ×${quantity}`); setItemId(''); } }
              )}
            />
          </div>
        </>
      )}
      <ErrorNote error={transfer.error} />
      {delivered && <p className={styles.meta} role="status">Consegnato: {delivered}.</p>}
    </>
  );
}
