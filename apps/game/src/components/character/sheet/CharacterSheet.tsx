/**
 * Scheda personaggio: il fascicolo. Cosa compare e cosa si può fare lo decidono
 * le `capabilities` calcolate dal backend, mai un controllo di ruolo qui.
 */
'use client';

import classNames from 'classnames';
import { useState } from 'react';

import { EditAvatarAudioForm } from '@/components/character/forms/EditAvatarAudioForm';
import { CharacterEditModal } from '@/components/character/modals/CharacterEditModal';
import { AbilitaTab } from '@/components/character/tabs/AbilitaTab';
import { DiarioTab } from '@/components/character/tabs/DiarioTab';
import { InventarioTab } from '@/components/character/tabs/InventarioTab';
import { NoteMasterTab } from '@/components/character/tabs/NoteMasterTab';
import { StatisticheTab } from '@/components/character/tabs/StatisticheTab';
import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import { useWindowManagerStore } from '@/store/windowManagerStore';
import styles from '@/styles/components/character/sheet/CharacterSheet.module.scss';

import { AnagraphicCover } from './AnagraphicCover';
import { FeatherIcon, PencilIcon } from './icons';
import { BackgroundPage } from './pages/BackgroundPage';
import { PrivatePage } from './pages/PrivatePage';
import { SHEET_CANVAS, SHEET_CROP } from './sheetGeometry';
import { SheetPlayer } from './SheetPlayer';
import { useSheetWindow } from './SheetWindowContext';
import { NAV_ITEMS, SIDE_ACTIONS, type SheetPage } from './types';

/** Zone della cornice da cui si trascina la finestra: [x, y, larghezza, altezza] */
const DRAG_GRIPS: Array<[number, number, number, number]> = [
  [83, 93, 525, 15],
  [87, 108, 11, 606],
  [1298, 108, 19, 275],
  [1319, 108, 15, 605],
  [100, 713, 420, 14],
  [1075, 729, 237, 19],
  [91, 82, 500, 18],
  [109, 39, 360, 46]
];

export function CharacterSheet({ data }: { data: CharacterSheetData }): JSX.Element {
  const { character, capabilities } = data;
  const { scale, isMobile, startDrag, minimize, close } = useSheetWindow();
  const openWindow = useWindowManagerStore((s) => s.openWindow);
  const [page, setPage] = useState<SheetPage>('background');
  const [anagraphicShown, setAnagraphicShown] = useState(true);
  const [editing, setEditing] = useState(false);

  const fullName = [character.firstName, character.surname].filter(Boolean).join(' ') || character.name;
  const navItems = NAV_ITEMS.filter((item) => !item.privateOnly || capabilities.viewPrivate);

  const showPage = (next: SheetPage) => {
    setPage(next);
    setAnagraphicShown(false);
  };

  const sendOffGameMessage = () =>
    openWindow('messageOffGame', {
      conversationId: 'offgame-main',
      conversationTitle: `Messaggio OFF-GAME a ${character.name}`,
      initialView: 'new',
      prefilledRecipientId: character._id,
      prefilledRecipientName: character.name
    });

  const tabProps = {
    character,
    permissions: data.permissions,
    visibleSkills: data.visibleSkills,
    visibleEquipment: data.visibleEquipment
  };

  const renderPage = () => {
    // L'estraneo non ha pagine riservate, qualunque sia lo stato locale
    if (!capabilities.viewPrivate) {
      return page === 'inventory' ? (
        <p className={styles.notice}>L’inventario di questo personaggio è riservato.</p>
      ) : (
        <BackgroundPage character={character} />
      );
    }
    switch (page) {
      case 'private':
        return <PrivatePage character={character} canEdit={capabilities.editPrivateBackground} />;
      case 'diary':
        return <div className={styles.legacyPage}><DiarioTab {...tabProps} /></div>;
      case 'skills':
        return <div className={styles.legacyPage}><StatisticheTab {...tabProps} /><AbilitaTab {...tabProps} /></div>;
      case 'inventory':
        return <div className={styles.legacyPage}><InventarioTab {...tabProps} /></div>;
      case 'notes':
        return <div className={styles.legacyPage}><NoteMasterTab {...tabProps} /></div>;
      default:
        return <BackgroundPage character={character} />;
    }
  };

  const canvasStyle = isMobile
    ? undefined
    : {
        width: SHEET_CANVAS.width,
        height: SHEET_CANVAS.height,
        transform: `scale(${scale}) translate(${-SHEET_CROP.x}px, ${-SHEET_CROP.y}px)`
      };

  return (
    <div className={classNames(styles.canvas, isMobile && styles.mobile)} style={canvasStyle}>
      <img className={styles.frame} src="/images/character-sheet/frame.png" alt="" draggable={false} />

      {!isMobile && DRAG_GRIPS.map(([left, top, width, height], index) => (
        <div key={index} className={styles.grip} style={{ left, top, width, height }} onMouseDown={startDrag} />
      ))}

      <div className={styles.windowControls}>
        <button type="button" onClick={minimize} aria-label="Riduci a icona" title="Riduci a icona">−</button>
        <button type="button" onClick={close} aria-label="Chiudi" title="Chiudi">×</button>
      </div>

      <nav className={styles.nav} aria-label="Sezioni della scheda">
        {navItems.map((item) => {
          const selected = item.key === 'anagraphic' ? anagraphicShown : !anagraphicShown && page === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={classNames(selected && styles.selected)}
              aria-current={selected ? 'page' : undefined}
              onClick={() => (item.key === 'anagraphic' ? setAnagraphicShown(true) : showPage(item.key))}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className={styles.portrait}>
        <img src={character.profileImage || character.avatar || '/images/sidebar/miniavatar_default.png'} alt={`Ritratto di ${fullName}`} />
        {capabilities.editImages && (
          <button type="button" className={styles.portraitEdit} onClick={() => setEditing(true)} aria-label="Modifica immagine" title="Modifica immagine">
            <PencilIcon />
          </button>
        )}
      </div>

      <div className={styles.name} title={fullName}>{fullName}</div>

      {capabilities.sendOffGameMessage && (
        <button type="button" className={styles.feather} onClick={sendOffGameMessage} aria-label="Messaggio OFF-GAME" title="MP OFF">
          <FeatherIcon />
        </button>
      )}

      <SheetPlayer characterId={character._id} canEditMusic={capabilities.editMusic} onEditMusic={() => setEditing(true)} />

      <section
        className={styles.panel}
        // Cliccare il testo accanto al foglio lo mette via
        onClick={() => anagraphicShown && setAnagraphicShown(false)}
      >
        <div key={page} className={styles.scroll}>{renderPage()}</div>
      </section>

      {capabilities.viewPrivate && (
        <aside className={styles.actions}>
          {SIDE_ACTIONS.map((action) => (
            <button
              key={action.key}
              type="button"
              className={classNames(!anagraphicShown && page === action.key && styles.selected)}
              onClick={() => showPage(action.key)}
              aria-label={action.label}
              title={action.label}
            >
              <img src={action.icon} alt="" width={action.width} height={action.height} />
            </button>
          ))}
        </aside>
      )}

      <AnagraphicCover
        character={character}
        shown={anagraphicShown}
        canEditImages={capabilities.editImages}
        onEditImages={() => setEditing(true)}
        onClose={() => setAnagraphicShown(false)}
      />

      <CharacterEditModal title="Ritratto e musica" isOpen={editing} onClose={() => setEditing(false)}>
        <EditAvatarAudioForm
          characterId={character._id}
          character={character}
          canEditMusic={capabilities.editMusic}
          onSuccess={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      </CharacterEditModal>
    </div>
  );
}
