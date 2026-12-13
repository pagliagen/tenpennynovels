'use client';

import { createContext, useContext, useState, useLayoutEffect, type ReactNode } from 'react';

interface WizardSlotsContextValue {
  footerActionsContent: ReactNode;
  setFooterActionsContent: (content: ReactNode) => void;
}

const WizardSlotsContext = createContext<WizardSlotsContextValue | null>(null);

export function WizardSlotsProvider({ children }: { children: ReactNode }) {
  const [footerActionsContent, setFooterActionsContent] = useState<ReactNode>(null);

  return (
    <WizardSlotsContext.Provider value={{ footerActionsContent, setFooterActionsContent }}>
      {children}
    </WizardSlotsContext.Provider>
  );
}

function useWizardSlotsContext() {
  const ctx = useContext(WizardSlotsContext);
  if (!ctx) throw new Error('useWizardSlots must be used within WizardSlotsProvider');
  return ctx;
}

/**
 * Hook for reading slot content (used by WizardContainer/WizardFooter).
 */
export function useWizardSlots() {
  const { footerActionsContent } = useWizardSlotsContext();
  return { footerActionsContent };
}

/**
 * Hook for steps to register footer actions content.
 * Content is set on mount/deps change and cleared on unmount.
 *
 * @param contentFactory - Render function returning the footer actions JSX
 * @param deps - Dependency array (data values that trigger re-render of footer actions)
 */
 
export function useWizardFooterActions(contentFactory: () => ReactNode, deps: unknown[]) {
  const { setFooterActionsContent } = useWizardSlotsContext();
   
  useLayoutEffect(() => {
    setFooterActionsContent(contentFactory());
    return () => setFooterActionsContent(null);
  }, deps);
}
