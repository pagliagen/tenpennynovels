/**
 * Sidebar a rail: sezioni filtrate per permesso, pannello laterale, voce corrente, conteggi e «Sistema» in fondo.
 */
import React from 'react';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { Sidebar } from './Sidebar';

let allowed: Set<string> | 'all' = 'all';
let pathname = '/';
let counts: Record<string, number> = {};

jest.mock('next/router', () => ({ useRouter: () => ({ pathname }) }));
jest.mock('@/store/permissionsStore', () => ({
  usePermissionsStore: () => ({ hasPermission: (p: string) => allowed === 'all' || allowed.has(p), isLoading: false })
}));
jest.mock('@/hooks/api/usePendingCounts', () => ({ usePendingCounts: () => counts }));

const rail = () => screen.getByRole('navigation', { name: 'Navigazione principale' });
const section = (name: RegExp) => within(rail()).getByRole('button', { name });
const queryPanel = (name: string) => screen.queryByRole('region', { name });

beforeEach(() => {
  allowed = 'all';
  pathname = '/';
  counts = {};
});

describe('Sidebar a rail', () => {
  it('mostra solo le sezioni che hanno almeno una pagina permessa', () => {
    allowed = new Set(['users.read']);
    render(<Sidebar />);
    expect(within(rail()).getByRole('button', { name: /Utenti/ })).toBeTruthy();
    expect(within(rail()).queryByRole('button', { name: /Personaggi/ })).toBeNull();
    expect(within(rail()).queryByRole('button', { name: /Sistema/ })).toBeNull();
  });

  it('un clic apre il pannello con le sole pagine permesse; la sezione dichiara aria-expanded', () => {
    allowed = new Set(['users.read']); // senza users.ban: «Ban List» non c'è
    render(<Sidebar />);
    const users = section(/Utenti/);
    expect(users.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(users);

    expect(users.getAttribute('aria-expanded')).toBe('true');
    const panel = queryPanel('Utenti')!;
    expect(panel).toBeTruthy();
    expect(within(panel).getByRole('link', { name: 'Lista Utenti' }).getAttribute('href')).toBe('/users/user-list');
    expect(within(panel).queryByRole('link', { name: 'Ban List' })).toBeNull();
  });

  it('il focus passa alla prima pagina del pannello', () => {
    render(<Sidebar />);
    fireEvent.click(section(/Utenti/));
    expect(document.activeElement?.textContent).toBe('Lista Utenti');
  });

  it('Esc chiude il pannello e riporta il focus sulla sezione', () => {
    render(<Sidebar />);
    const users = section(/Utenti/);
    fireEvent.click(users);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(queryPanel('Utenti')).toBeNull();
    expect(document.activeElement).toBe(users);
  });

  it('un clic fuori dal pannello lo chiude', () => {
    const { container } = render(<Sidebar />);
    fireEvent.click(section(/Utenti/));
    const backdrop = container.ownerDocument.querySelector('[aria-hidden="true"][class*="backdrop"]')!;
    fireEvent.mouseDown(backdrop);
    expect(queryPanel('Utenti')).toBeNull();
  });

  it('un secondo clic sulla stessa sezione chiude; con un pannello aperto il mouse cambia sezione', () => {
    render(<Sidebar />);
    const users = section(/Utenti/);
    fireEvent.click(users);
    fireEvent.click(users);
    expect(queryPanel('Utenti')).toBeNull();

    fireEvent.click(users);
    fireEvent.mouseEnter(section(/Personaggi/));
    expect(queryPanel('Utenti')).toBeNull();
    expect(queryPanel('Personaggi')).toBeTruthy();
  });

  it('senza pannello aperto il solo passaggio del mouse non apre nulla', () => {
    render(<Sidebar />);
    fireEvent.mouseEnter(section(/Utenti/));
    expect(queryPanel('Utenti')).toBeNull();
  });

  it('la sezione e la pagina correnti sono segnate senza usare solo il colore', () => {
    pathname = '/game-data/item-list';
    render(<Sidebar />);
    const gameData = section(/Dati di Gioco/);
    expect(gameData.getAttribute('data-active')).toBe('true');
    expect(section(/Utenti/).getAttribute('data-active')).toBeNull();

    fireEvent.click(gameData);
    const panel = queryPanel('Dati di Gioco')!;
    expect(within(panel).getByRole('link', { name: 'Mercato' }).getAttribute('aria-current')).toBe('page');
    expect(within(panel).getByRole('link', { name: 'Skills' }).getAttribute('aria-current')).toBeNull();
  });

  it('la Dashboard è un link diretto, senza pannello', () => {
    pathname = '/';
    render(<Sidebar />);
    const dashboard = within(rail()).getByRole('link', { name: 'Dashboard' });
    expect(dashboard.getAttribute('href')).toBe('/');
    expect(dashboard.getAttribute('aria-current')).toBe('page');
  });

  it('i conteggi in attesa sono numeri: somma sulla sezione, valore sulla pagina, 99+ oltre i 99', () => {
    counts = { 'characters-pending': 3, 'tickets-list': 120 };
    render(<Sidebar />);
    expect(within(section(/Personaggi/)).getByLabelText('3 in attesa').textContent).toBe('3');
    expect(within(section(/Supporto/)).getByLabelText('120 in attesa').textContent).toBe('99+');

    fireEvent.click(section(/Personaggi/));
    const link = within(queryPanel('Personaggi')!).getByRole('link', { name: /In Attesa Approvazione/ });
    expect(within(link).getByLabelText('3 in attesa').textContent).toBe('3');
  });

  it('«Sistema» sta nel piè della colonna, separato dalle altre sezioni', () => {
    render(<Sidebar />);
    const system = section(/Sistema/);
    const footer = system.closest('[class*="railFooter"]');
    expect(footer).toBeTruthy();
    expect(within(footer as HTMLElement).queryByRole('button', { name: /Utenti/ })).toBeNull();
    // Le altre non sono nel piè.
    expect(section(/Utenti/).closest('[class*="railFooter"]')).toBeNull();
  });

  it('cambiando pagina il pannello si chiude', () => {
    const { rerender } = render(<Sidebar />);
    fireEvent.click(section(/Utenti/));
    expect(queryPanel('Utenti')).toBeTruthy();
    act(() => { pathname = '/users/user-list'; });
    rerender(<Sidebar />);
    expect(queryPanel('Utenti')).toBeNull();
  });
});
