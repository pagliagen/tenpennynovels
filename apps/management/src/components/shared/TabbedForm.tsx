/**
 * TabbedForm — form diviso in tab con pannelli scorrevoli (stesso aspetto dell'editor degli oggetti).
 *
 * Tutti i pannelli restano montati: i campi di un tab non visibile conservano il valore e non si
 * perdono cambiando scheda. Quelli non visibili sono `inert` (né focus da tastiera né lettori di schermo).
 * Il tab attivo lo tiene il componente: il `Modal` smonta il contenuto alla chiusura, quindi si riparte dal primo.
 */
import React, { useState } from 'react';
import classNames from 'classnames';
import styles from '@/styles/components/TabbedForm.module.scss';

export interface FormTab {
  key: string;
  label: string;
  content: React.ReactNode;
}

interface TabbedFormProps {
  tabs: FormTab[];
  /** Per ripartire da un tab diverso dal primo. */
  initialTab?: string;
}

// `inert` non è ancora nei tipi di React 18: va passato come attributo.
const INERT = { inert: '' } as Record<string, string>;

export function TabbedForm({ tabs, initialTab }: TabbedFormProps): React.ReactElement {
  const [active, setActive] = useState<string>(initialTab ?? tabs[0]?.key ?? '');
  const activeIndex = Math.max(0, tabs.findIndex((t) => t.key === active));

  return (
    <>
      <div className={styles.tabs} role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active === tab.key}
            className={classNames(styles.tab, active === tab.key && styles.tabActive)}
            onClick={() => setActive(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className={styles.slideViewport}>
        <div
          className={styles.slideTrack}
          style={{ '--slide-index': activeIndex } as React.CSSProperties}
        >
          {tabs.map((tab, index) => (
            <div
              key={tab.key}
              role="tabpanel"
              className={styles.slidePanel}
              aria-hidden={index !== activeIndex}
              {...(index !== activeIndex ? INERT : {})}
            >
              <div className={styles.tabContent}>{tab.content}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
