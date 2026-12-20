/**
 * Editor di testo ricco delle location (TipTap): grassetto, corsivo, sottolineato, colore, dimensione,
 * allineamento, link e immagine. Insieme stretto, a valori fissi (`lib/tiptap/curiosityStyles.ts`), lo stesso
 * delle citazioni delle curiosità: il backend (`locationRichText.ts` / `curiosityHtml.ts`) sanifica comunque
 * tutto e ricava di nuovo il testo semplice, quindi ciò che emette qui è solo un'anteprima per il conteggio.
 *
 * - `maxChars`: limite sul testo visibile (non sull'HTML).
 * - `allowColor`: false dove il colore non si vede (popup scuro del gioco).
 * - senza `locationId` (location non ancora creata) l'immagine è disattivata: la CDN la salva per location.
 */
import React, { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import { NodeSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Color from '@tiptap/extension-color';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import { FontSize, TextStyle } from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import { AlignCenter, AlignLeft, AlignRight, Bold, ImagePlus, Italic, Link2, Underline as UnderlineIcon } from 'lucide-react';

import { ToolbarButton } from '@/components/documents/editor/ToolbarButton';
import { uploadImage } from '@/lib/api/cdn';
import { CURIOSITY_COLORS, CURIOSITY_FONT_SIZES, NORMAL_FONT_SIZE, normalizeColor } from '@/lib/tiptap/curiosityStyles';
import { useNotificationStore } from '@/store/notificationStore';
import toolbarStyles from '@/components/documents/editor/editorUi.module.scss';
import styles from '@/styles/pages/LocationDescriptive.module.scss';

export interface RichTextValue {
  /** Testo visibile, senza stili né immagini. */
  text: string;
  html: string;
}

interface LocationRichTextEditorProps {
  /** Location a cui appartiene il testo: le immagini si caricano nella sua cartella della CDN. Assente = niente immagini. */
  locationId?: string | undefined;
  /** HTML da mostrare (un testo semplice va già avvolto in paragrafi: `plainToHtml`). */
  html: string;
  onChange: (value: RichTextValue) => void;
  maxChars: number;
  allowColor?: boolean;
  /** `false` = questo testo non ha immagini (oggetti, occupazioni, categorie): niente suggerimento sulle immagini. */
  imagesSupported?: boolean;
  /** Fra un paragrafo e l'altro nel testo semplice: `' '` per una riga sola, `'\n'` per conservare i paragrafi. */
  blockSeparator?: ' ' | '\n';
  ariaLabel?: string;
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Testo semplice → HTML per l'editor: riga vuota = nuovo paragrafo, a capo singolo = `<br>`. */
export function plainToHtml(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return trimmed
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

const ALIGNMENTS = [
  { value: 'left', label: 'Allinea a sinistra', icon: AlignLeft },
  { value: 'center', label: 'Centra', icon: AlignCenter },
  { value: 'right', label: 'Allinea a destra', icon: AlignRight }
] as const;

/** Larghezze rapide (px): il riquadro della mappa rapida è stretto, una citazione ne usa poche centinaia. */
const WIDTH_PRESETS = [
  { label: 'Piccola', width: 80 },
  { label: 'Media', width: 160 },
  { label: 'Grande', width: 300 }
] as const;
const WIDTH_LIMITS = { min: 20, max: 1200 } as const;

/**
 * Barra con l'immagine selezionata: larghezza precisa. Trascinare un angolo su un'immagine larga e bassa
 * (un filetto, un divisore) cambia la misura di pochissimo, quindi serve anche questo comando.
 * Il NodeView del ridimensionamento non rilegge width/height da `updateAttributes`: si sostituisce il nodo.
 */
function ImageBar({ editor }: { editor: Editor }): React.ReactElement | null {
  const [draft, setDraft] = useState('');
  const { selection } = editor.state;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'image') return null;
  const { from, to } = selection;
  const attrs = selection.node.attrs as { width?: number | null };
  const keepSelection = (event: React.MouseEvent): void => event.preventDefault();

  const setWidth = (raw: number | null): void => {
    const dom = editor.view.nodeDOM(from);
    const img = dom instanceof HTMLElement ? (dom.tagName === 'IMG' ? dom : dom.querySelector('img')) : null;
    const ratio = img && img instanceof HTMLImageElement && img.naturalWidth > 0 ? img.naturalHeight / img.naturalWidth : null;
    const width = raw === null ? null : Math.min(WIDTH_LIMITS.max, Math.max(WIDTH_LIMITS.min, Math.round(raw)));
    const height = width !== null && ratio !== null ? Math.max(1, Math.round(width * ratio)) : null;
    // Due passaggi distinti: sostituire il nodo in un colpo solo fa riusare lo stesso NodeView, che non ridisegna
    // la misura. Prima si toglie (il NodeView viene distrutto), poi si reinserisce (ne nasce uno nuovo).
    const nodeAttrs = { ...selection.node.attrs, width, height };
    editor.chain().focus().deleteRange({ from, to }).run();
    editor.chain().insertContentAt(from, { type: 'image', attrs: nodeAttrs }).setNodeSelection(from).run();
  };

  const applyDraft = (): void => {
    const n = Number(draft);
    if (Number.isFinite(n) && draft.trim() !== '') setWidth(n);
  };

  return (
    <div className={toolbarStyles.tableBar} role="toolbar" aria-label="Strumenti immagine">
      <span className={toolbarStyles.tableBarTitle}>Immagine</span>
      {WIDTH_PRESETS.map((p) => (
        <button
          key={p.width}
          type="button"
          title={`Larghezza ${p.width} px`}
          className={toolbarStyles.tableButton}
          aria-pressed={attrs.width === p.width}
          onMouseDown={keepSelection}
          onClick={() => setWidth(p.width)}
        >
          {p.label} ({p.width})
        </button>
      ))}
      <input
        className={styles.widthInput}
        type="number"
        min={WIDTH_LIMITS.min}
        max={WIDTH_LIMITS.max}
        placeholder={attrs.width ? String(attrs.width) : 'px'}
        aria-label="Larghezza in pixel"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            applyDraft();
          }
        }}
      />
      <button type="button" className={toolbarStyles.tableButton} onMouseDown={keepSelection} onClick={applyDraft}>
        Applica larghezza
      </button>
      <button
        type="button"
        className={toolbarStyles.tableButton}
        title="Torna alla larghezza originale (nel gioco resta comunque entro il riquadro)"
        disabled={!attrs.width}
        onMouseDown={keepSelection}
        onClick={() => setWidth(null)}
      >
        Dimensione originale
      </button>
      <button
        type="button"
        className={`${toolbarStyles.tableButton} ${toolbarStyles.danger}`}
        onMouseDown={keepSelection}
        onClick={() => editor.chain().focus().deleteSelection().run()}
      >
        Elimina immagine
      </button>
    </div>
  );
}

const isHttps = (value: string): boolean => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

export function LocationRichTextEditor({ locationId, html, onChange, maxChars, allowColor = true, imagesSupported = true, blockSeparator = ' ', ariaLabel }: LocationRichTextEditorProps): React.ReactElement {
  const addNotification = useNotificationStore((s) => s.addNotification);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const editor = useEditor({
    immediatelyRender: false,
    // In TipTap v3 senza questo i pulsanti non seguono il cursore.
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        codeBlock: false,
        code: false,
        strike: false,
        horizontalRule: false,
        link: false,
        underline: false
      }),
      Underline,
      Link.configure({ openOnClick: false, autolink: false, linkOnPaste: false }),
      TextStyle,
      Color,
      FontSize,
      TextAlign.configure({ types: ['paragraph'], alignments: ['left', 'center', 'right'] }),
      // Ridimensionabile con le maniglie agli angoli, proporzioni fisse: sul sito esce solo `width`.
      Image.configure({
        inline: true,
        allowBase64: false,
        resize: {
          enabled: true,
          directions: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
          minWidth: 20,
          minHeight: 20,
          alwaysPreserveAspectRatio: true
        }
      })
    ],
    content: html,
    onUpdate: ({ editor: e }) => {
      const text = e.getText({ blockSeparator }).trim();
      onChange({ text, html: e.isEmpty ? '' : e.getHTML() });
    }
  });

  // La bozza può cambiare da fuori («Annulla modifiche», elimina un'altra curiosità): riallinea l'editor.
  // `emitUpdate: false`, altrimenti la sincronizzazione sembrerebbe una modifica dell'utente (TipTap v3).
  useEffect(() => {
    if (editor && html !== (editor.isEmpty ? '' : editor.getHTML())) {
      editor.commands.setContent(html, { emitUpdate: false });
    }
  }, [editor, html]);

  if (!editor) return <div className={styles.quoteEditor} />;

  const askLink = (): void => {
    const previous = (editor.getAttributes('link').href as string | undefined) ?? 'https://';
    const url = window.prompt('Indirizzo del link (https://…). Lascia vuoto per toglierlo:', previous);
    if (url === null) return;
    if (url.trim() === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    if (!isHttps(url.trim())) {
      addNotification({ type: 'error', message: 'Il link deve iniziare con https://' });
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };

  const onFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setUploading(true);
    try {
      if (!locationId) return;
      const { url } = await uploadImage(file, 'locations', locationId);
      editor.chain().focus().setImage({ src: url }).run();
    } catch (error) {
      addNotification({ type: 'error', message: error instanceof Error ? error.message : 'Caricamento non riuscito' });
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const currentColor = normalizeColor(editor.getAttributes('textStyle').color as string | undefined);
  const currentSize = (editor.getAttributes('textStyle').fontSize as string | undefined) ?? '';
  // Il componente si ridisegna a ogni transazione (shouldRerenderOnTransaction): il conteggio è sempre aggiornato.
  const length = editor.getText({ blockSeparator }).trim().length;
  const tooLong = length > maxChars;

  return (
    <div className={styles.quoteEditor}>
      <div className={toolbarStyles.toolbar}>
        <ToolbarButton icon={Bold} label="Grassetto" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()} />
        <ToolbarButton icon={Italic} label="Corsivo" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()} />
        <ToolbarButton icon={UnderlineIcon} label="Sottolineato" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()} />
        <span className={toolbarStyles.separator} />
        {allowColor && (
          <select
            className={toolbarStyles.select}
            aria-label="Colore del testo"
            value={currentColor}
            onChange={(e) => {
              const value = e.target.value;
              if (value) editor.chain().focus().setColor(value).run();
              else editor.chain().focus().unsetColor().run();
            }}
          >
            <option value="">Colore (predefinito)</option>
            {CURIOSITY_COLORS.map((c) => (
              <option key={c.value} value={c.value}>{`${c.label} ${c.value}`}</option>
            ))}
          </select>
        )}
        <select
          className={toolbarStyles.select}
          aria-label="Dimensione del testo"
          value={currentSize === NORMAL_FONT_SIZE ? '' : currentSize}
          onChange={(e) => {
            const value = e.target.value;
            if (value) editor.chain().focus().setFontSize(value).run();
            else editor.chain().focus().unsetFontSize().run();
          }}
        >
          <option value="">{`Normale (${NORMAL_FONT_SIZE})`}</option>
          {CURIOSITY_FONT_SIZES.filter((s) => s.value !== NORMAL_FONT_SIZE).map((s) => (
            <option key={s.value} value={s.value}>{`${s.label} ${s.value}`}</option>
          ))}
        </select>
        <span className={toolbarStyles.separator} />
        {ALIGNMENTS.map(({ value, label, icon }) => (
          <ToolbarButton
            key={value}
            icon={icon}
            label={label}
            active={editor.isActive({ textAlign: value })}
            onClick={() => editor.chain().focus().setTextAlign(value).run()}
          />
        ))}
        <span className={toolbarStyles.separator} />
        <ToolbarButton icon={Link2} label="Link" active={editor.isActive('link')} onClick={askLink} />
        {locationId && (
          <ToolbarButton icon={ImagePlus} label={uploading ? 'Caricamento…' : 'Inserisci immagine'} disabled={uploading} onClick={() => fileInput.current?.click()} />
        )}
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          hidden
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      </div>
      <ImageBar editor={editor} />
      <EditorContent editor={editor} className={styles.quoteContent} aria-label={ariaLabel} />
      <div className={styles.quoteFooter}>
        <span className={tooLong ? styles.quoteTooLong : undefined}>
          {length}/{maxChars} caratteri di testo{tooLong ? ' — troppo lunga, accorciala' : ''}
        </span>
        <span>{!imagesSupported ? '' : locationId ? 'Clicca un\u2019immagine per ridimensionarla o eliminarla.' : 'Le immagini si aggiungono dopo aver salvato la location.'}</span>
      </div>
    </div>
  );
}
