import React from 'react';
import type { Editor } from '@tiptap/react';

import { findColumn, findLayoutBlock, isFixedLayout } from '@/lib/tiptap/layoutBlock';

import styles from './editorUi.module.scss';

/** Barra contestuale: compare solo con il cursore dentro un blocco di layout. */
export const LayoutBar: React.FC<{ editor: Editor }> = ({ editor }) => {
  const block = findLayoutBlock(editor.state);
  const column = findColumn(editor.state);
  const total = block?.node.childCount ?? 0;

  let position = 0;
  if (block && column) {
    block.node.forEach((_child, offset, index) => {
      if (block.pos + 1 + offset === column.pos) position = index + 1;
    });
  }

  const fixed = isFixedLayout(block?.node.attrs.variant);
  const actions: Array<{ label: string; danger?: boolean; run: () => void }> = [
    ...(fixed
      ? []
      : [
          { label: '+ Colonna', run: () => editor.chain().focus().addLayoutColumn().run() },
          { label: '− Colonna', danger: true, run: () => editor.chain().focus().removeLayoutColumn().run() }
        ]),
    { label: 'Togli layout', danger: true, run: () => editor.chain().focus().unsetLayoutBlock().run() }
  ];

  return (
    <div className={styles.tableBar} role="toolbar" aria-label="Strumenti layout">
      <span className={styles.tableBarTitle}>
        Layout{column ? ` · colonna ${position} di ${total}` : ''}
      </span>
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          className={`${styles.tableButton} ${action.danger ? styles.danger : ''}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={action.run}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
};
