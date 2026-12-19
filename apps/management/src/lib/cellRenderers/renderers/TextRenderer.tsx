/**
 * Text Cell Renderer - Simple text display
 */

import React from 'react';
import { CellRendererProps } from '../registry';

import styles from './CellRenderers.module.scss';

export function TextRenderer({ value, column }: CellRendererProps): React.ReactNode {
  if (value === null || value === undefined || value === '') {
    return <span className={styles.empty}>-</span>;
  }

  // Handle arrays: show length (count)
  if (Array.isArray(value)) {
    return <span>{value.length}</span>;
  }

  // Handle objects: show [Object] warning
  if (typeof value === 'object') {
    return <span className={styles.empty}>[Object]</span>;
  }

  // Etichetta leggibile dalla config della colonna (`render.options`), es. «artisti_spettacolo» → «Artisti e Spettacolo».
  const label = column.render?.options?.find((o) => String(o.value) === String(value))?.label;
  return <span>{label ?? String(value)}</span>;
}
