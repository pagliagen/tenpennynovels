/**
 * Compositore del prototipo: barra B/I/U + link, textarea, invio, download.
 * Nel modo ON in alto ci sono tipologia e oggetto (`fields`).
 */

'use client';

import { useRef, useState, type ReactNode } from 'react';

import { toSafeHttpUrl } from '@/lib/utils/safeUrl';

import { Icon } from './icons';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onDownload?: (() => void) | undefined;
  disabled?: boolean;
  placeholder?: string;
  /** Presente solo nel modo ON */
  fields?: ReactNode;
  maxLength?: number;
  onError: (message: string) => void;
}

export function Composer({
  value,
  onChange,
  onSend,
  onDownload,
  disabled = false,
  placeholder = 'Scrivi un messaggio…',
  fields,
  maxLength = 10000,
  onError
}: ComposerProps): JSX.Element {
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [url, setUrl] = useState('');
  const on = fields !== undefined;

  const insert = (open: string, close: string) => {
    const area = areaRef.current;
    if (!area) return;
    const start = area.selectionStart ?? value.length;
    const end = area.selectionEnd ?? start;
    const next = value.slice(0, start) + open + value.slice(start, end) + close + value.slice(end);
    if (next.length > maxLength) return;
    onChange(next);
    const caret = start === end ? start + open.length : end + open.length + close.length;
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(caret, caret);
    });
  };

  const insertLink = () => {
    const safe = toSafeHttpUrl(url);
    const area = areaRef.current;
    if (!safe || !area) {
      onError('Inserisci un URL http o https valido.');
      return;
    }
    const start = area.selectionStart ?? value.length;
    const end = area.selectionEnd ?? start;
    const next = value.slice(0, start) + safe + value.slice(end);
    if (next.length > maxLength) return;
    onChange(next);
    setUrl('');
    setLinkOpen(false);
    requestAnimationFrame(() => area.focus());
  };

  return (
    <div className={`composer ${on ? 'on-composer' : ''}`}>
      <div className="compose-toolbar">
        {on && <div id="onfields">{fields}</div>}
        <div className="compose-tools">
          {onDownload && (
            <button type="button" className="iconbtn" onClick={onDownload} aria-label="Scarica cronologia" title="Scarica cronologia">
              <Icon name="download" />
            </button>
          )}
        </div>
      </div>
      <div className="compose-editor">
        <div className="bbcode-toolbar" aria-label="Formattazione messaggio">
          <button type="button" className="bbcode-btn" onClick={() => insert('[b]', '[/b]')} aria-label="Grassetto" title="Grassetto">
            <strong>B</strong>
          </button>
          <button type="button" className="bbcode-btn" onClick={() => insert('[i]', '[/i]')} aria-label="Corsivo" title="Corsivo">
            <em>I</em>
          </button>
          <button type="button" className="bbcode-btn" onClick={() => insert('[u]', '[/u]')} aria-label="Sottolineato" title="Sottolineato">
            <u>U</u>
          </button>
          <button type="button" className="iconbtn" onClick={() => setLinkOpen((v) => !v)} aria-label="Inserisci un link" title="Inserisci un link">
            <Icon name="link" />
          </button>
        </div>
        <textarea
          ref={areaRef}
          className="field"
          id="message-input"
          placeholder={placeholder}
          aria-label="Testo del messaggio"
          value={value}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              onSend();
            }
          }}
        />
        <div className="compose-bottom">
          <button type="button" className="btn primary" onClick={onSend} disabled={disabled} title="Invia" aria-label="Invia">
            <Icon name="send" />
          </button>
        </div>
      </div>
      {linkOpen && (
        <div className="link-editor">
          <input
            className="field"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
            aria-label="URL del link"
          />
          <button type="button" className="btn" onClick={insertLink}>
            Inserisci
          </button>
        </div>
      )}
    </div>
  );
}
