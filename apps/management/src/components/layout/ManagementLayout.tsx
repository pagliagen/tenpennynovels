/**
 * ManagementLayout - Main layout wrapper
 *
 * Features:
 * - Auth check (redirect se cookie mancante)
 * - Header con user dropdown
 * - Sidebar navigation
 * - Main content area
 *
 * CRITICAL: NO pagina login, redirect a apps/landing
 */

import React, { useEffect } from 'react';
import { useAuthStore } from '@/store/authStore';
import { usePermissionsStore } from '@/store/permissionsStore';
import { useFeatureFlagsStore } from '@/store/featureFlagsStore';
import { Sidebar } from './Sidebar';
import { UserMenu } from './UserMenu';
import { NotificationBell } from '@/components/shared/NotificationBell';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { ToastContainer } from '@/components/shared/ToastContainer';
import { useAdminNotifications } from '@/hooks/useAdminNotifications';
import { logoutEverywhere } from '@/lib/auth/logout';
import styles from '@/styles/components/ManagementLayout.module.scss';

/** Intervallo del polling dei flag: lungo di proposito (quota di richieste del tunnel ngrok). */
const FEATURE_FLAGS_REFRESH_MS = 120_000;

export interface ManagementLayoutProps {
  children: React.ReactNode;
}

export function ManagementLayout({ children }: ManagementLayoutProps): React.ReactElement {
  const { user, isAuthenticated, isLoading } = useAuthStore();
  const { loadPermissions, clearPermissions } = usePermissionsStore();
  const { loadFeatureFlags, refreshFeatureFlags, clearFeatureFlags } = useFeatureFlagsStore();

  useAdminNotifications();

  // Auth check - redirect to landing if not authenticated
  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      // CRITICAL: Login gestito da apps/landing
      const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL || 'http://localhost:4000';
      window.location.href = `${landingUrl}`;
    }
  }, [isLoading, isAuthenticated]);

  // Load permissions when authenticated
  useEffect(() => {
    if (isAuthenticated && user?.canAccessAdminPanel) {
      loadPermissions();
      loadFeatureFlags();
    } else {
      clearPermissions();
      clearFeatureFlags();
    }
  }, [isAuthenticated, user?.canAccessAdminPanel, loadPermissions, clearPermissions, loadFeatureFlags, clearFeatureFlags]);

  // Le funzioni AI dipendono da un gateway esterno che può accendersi o spegnersi: si rilegge ogni 2 minuti,
  // solo a scheda visibile (la sonda del backend passa da un tunnel con quota di richieste).
  useEffect(() => {
    if (!isAuthenticated || !user?.canAccessAdminPanel) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshFeatureFlags();
    }, FEATURE_FLAGS_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [isAuthenticated, user?.canAccessAdminPanel, refreshFeatureFlags]);

  // Loading state
  if (isLoading) {
    return (
      <div className={styles.loadingContainer}>
        <LoadingSpinner size="large" />
        <p className={styles.loadingText}>Caricamento...</p>
      </div>
    );
  }

  // Not authenticated - will redirect
  if (!isAuthenticated) {
    return (
      <div className={styles.loadingContainer}>
        <LoadingSpinner size="large" />
        <p className={styles.loadingText}>Reindirizzamento...</p>
      </div>
    );
  }

  // Autenticato ma senza accesso al pannello: si dice perché, invece di rimbalzare in silenzio sulla landing
  // (con un personaggio in bozza sembrava che il sito «non funzionasse»).
  if (user && !user.canAccessAdminPanel) {
    const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL || 'http://localhost:4000';
    return (
      <div className={styles.loadingContainer} role="alert">
        <h2>Nessun accesso al pannello</h2>
        <p className={styles.loadingText}>
          Il personaggio con cui sei entrato non può usare il pannello di gestione. Serve un personaggio approvato
          con questo permesso: scegline un altro dalla landing, oppure chiedi a un gestore.
        </p>
        <p>
          <a href={landingUrl}>Torna alla landing</a>{' · '}
          <button type="button" onClick={() => { void logoutEverywhere(); }}>Esci da tutti i siti</button>
        </p>
      </div>
    );
  }

  return (
    <div className={styles.layout}>
      {/* Sidebar */}
      <Sidebar />

      {/* Main content */}
      <div className={styles.mainWrapper}>
        {/* Header */}
        <header className={styles.header}>
          <div className={styles.headerContent}>
            <h1 className={styles.logo}>Ten Penny Novels</h1>
            <div className={styles.headerActions}>
              <NotificationBell />
              <UserMenu name={user?.displayName || user?.username || 'Utente'} />
            </div>
          </div>
        </header>

        {/* Main content area */}
        <main className={styles.main}>
          {children}
        </main>

        {/* Footer */}
        <footer className={styles.footer}>
          <p>Ten Penny Novels · Pannello di gestione</p>
        </footer>
      </div>

      {/* Toast notifications */}
      <ToastContainer />
    </div>
  );
}
