/**
 * KeyValue Cell Renderer - un oggetto piatto come «chiave: valore, chiave: valore»
 * (es. le chiavi originali di un record cancellato). Prima non esisteva e la cella mostrava «[Object]».
 */

import React from 'react';
import { CellRendererProps } from '../registry';

import styles from './CellRenderers.module.scss';

export function KeyValueRenderer({ value }: CellRendererProps): React.ReactNode {
  if (!value || typeof value !== 'object') {
    return <span className={styles.empty}>-</span>;
  }
  const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (entries.length === 0) return <span className={styles.empty}>-</span>;
  const text = entries.map(([k, v]) => `${k}: ${String(v)}`).join(', ');
  return <span title={text}>{text}</span>;
}
