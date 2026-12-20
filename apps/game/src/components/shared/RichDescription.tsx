import styles from '@/styles/components/RichDescription.module.scss';

interface RichDescriptionProps {
  /** Testo semplice: ripiego quando non c'è l'HTML (e per tutto ciò che è stato scritto prima dell'editor). */
  text: string | undefined;
  /** HTML già sanificato dal backend (lista di permessi in `curiosityHtml.ts`). */
  html?: string | undefined;
  className?: string | undefined;
  id?: string | undefined;
}

/**
 * Descrizione di un oggetto o di un'occupazione. L'HTML arriva sanificato dal backend, come per le location;
 * i colori inline si ignorano perché i popup del gioco hanno fondi diversi.
 */
export function RichDescription({ text, html, className, id }: RichDescriptionProps) {
  if (html) {
    return <div id={id} className={`${className ?? ''} ${styles.rich}`} dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return <p id={id} className={className}>{text}</p>;
}
