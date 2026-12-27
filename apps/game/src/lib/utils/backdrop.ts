import type { MouseEvent } from 'react';

/**
 * Click sullo sfondo di un modale: chiude solo se il click è sullo sfondo stesso.
 * I click nati dentro il modale si fermano qui, così il contenuto non ha bisogno di un onClick proprio.
 */
export const backdropClose = (onClose: () => void) => (event: MouseEvent) => {
  if (event.target === event.currentTarget) onClose();
  else event.stopPropagation();
};
