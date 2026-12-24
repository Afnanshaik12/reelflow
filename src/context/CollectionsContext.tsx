import React, { createContext, useContext } from 'react';
import { useCollections, type CollectionsState } from '../hooks/useCollections';

const CollectionsContext = createContext<CollectionsState | null>(null);

export function CollectionsProvider({ children }: { children: React.ReactNode }) {
  const state = useCollections();
  return (
    <CollectionsContext.Provider value={state}>
      {children}
    </CollectionsContext.Provider>
  );
}

export function useCollectionsContext(): CollectionsState {
  const ctx = useContext(CollectionsContext);
  if (!ctx) {
    throw new Error('useCollectionsContext must be used inside CollectionsProvider');
  }
  return ctx;
}
