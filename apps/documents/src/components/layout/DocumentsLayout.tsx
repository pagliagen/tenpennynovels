'use client';

import { ReactNode } from 'react';

import { SearchProvider } from '@/contexts/SearchContext';
import { useIsDesktop } from '@/hooks/useIsDesktop';

import { DocumentsLayoutDesktop } from './DocumentsLayoutDesktop';
import { DocumentsLayoutMobile } from './DocumentsLayoutMobile';

interface DocumentsLayoutProps {
  children: ReactNode;
}

export function DocumentsLayout({ children }: DocumentsLayoutProps): JSX.Element {
  const isDesktop = useIsDesktop(1024);

  const Layout = isDesktop ? DocumentsLayoutDesktop : DocumentsLayoutMobile;

  // Il provider sta sopra la scelta del layout: la ricerca sopravvive al ridimensionamento.
  return (
    <SearchProvider>
      <Layout>{children}</Layout>
    </SearchProvider>
  );
}
