/**
 * Testo di `documenti.tenpennynovels.com/llms.txt`, generato insieme alla sitemap.
 * Funzione pura: riceve solo documenti già filtrati come pubblici dal chiamante.
 */

export interface LlmsSubtype {
  _id: unknown;
  title: string;
  type: string;
  order?: number;
}

export interface LlmsDocument {
  subtypeId: unknown;
  type: string;
  path: string;
  title: string;
  description?: string;
  order?: number;
}

const HEADER = `# Ten Penny Novels — Archivi

> Archivi di ambientazione e regolamento di Ten Penny Novels, gioco di ruolo (GDR) via chat gratuito e in italiano, ambientato nella Londra vittoriana del 1890-1895. Narrazione investigativa in stile Agatha Christie con sistema Basic Role-Playing (Call of Cthulhu). Sito di gioco: https://tenpennynovels.com

Questi documenti descrivono l'ambientazione storica (Londra vittoriana, società, criminalità, vita quotidiana) e le regole del gioco. Tutti i contenuti sono in italiano e liberamente consultabili.
`;

const TYPE_LABELS: Record<string, string> = {
  ambientazione: 'Ambientazione',
  regolamento: 'Regolamento',
};

/** Titoli e descrizioni finiscono in Markdown su una riga sola. */
const inline = (text: string): string => text.replace(/\s+/g, ' ').replace(/[[\]]/g, '').trim();

const byOrder = <T extends { order?: number; title: string }>(a: T, b: T): number =>
  (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title, 'it');

export function buildLlmsTxt(domain: string, subtypes: LlmsSubtype[], documents: LlmsDocument[]): string {
  const sections = [...subtypes]
    // Prima l'ambientazione, poi il regolamento (ordine alfabetico del tipo).
    .sort((a, b) => a.type.localeCompare(b.type) || byOrder(a, b))
    .flatMap((subtype) => {
      const rows = documents
        .filter((doc) => String(doc.subtypeId) === String(subtype._id))
        .sort(byOrder)
        .map((doc) => {
          const description = inline(doc.description ?? '');
          const suffix = description ? `: ${description}` : '';
          return `- [${inline(doc.title)}](${domain}/${doc.type}/${doc.path})${suffix}`;
        });
      if (rows.length === 0) return [];
      const label = TYPE_LABELS[subtype.type] ?? subtype.type;
      return [`## ${label}: ${inline(subtype.title)}\n\n${rows.join('\n')}\n`];
    });

  const optional = `## Optional\n\n- [Sitemap XML](${domain}/sitemap.xml): elenco completo e aggiornato di tutte le pagine\n`;
  return [HEADER, ...sections, optional].join('\n');
}
