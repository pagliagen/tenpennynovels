/**
 * Riferimento di una curiosità («Westminster | Parliament Square | Gli occhi della regina»).
 * Se la curiosità ha un link esterno valido il testo è un collegamento (nuova scheda, senza
 * `opener` né `referrer`); altrimenti resta testo semplice, mai un link morto.
 */

import { toSafeHttpUrl } from '@/lib/utils/safeUrl';

interface CuriosityReferenceProps {
  reference: string;
  source?: string | undefined;
  className?: string | undefined;
}

export function CuriosityReference({ reference, source, className }: CuriosityReferenceProps): JSX.Element {
  const href = toSafeHttpUrl(source);
  if (!href) return <span className={className}>{reference}</span>;
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer" title="Apri fonte storica">
      {reference}
    </a>
  );
}
