'use client';

import React, { createContext, useContext, useState, useCallback } from 'react';

interface CacheContextProps {
  cache: Record<string, any>;
  setCacheValue: (key: string, value: any) => void;
  getCacheValue: <T>(key: string) => T | null;
}

const CacheContext = createContext<CacheContextProps | undefined>(undefined);

export function CacheProvider({ children }: { children: React.ReactNode }) {
  const [cache, setCache] = useState<Record<string, any>>({});

  const setCacheValue = useCallback((key: string, value: any) => {
    setCache((prev) => ({ ...prev, [key]: value }));
  }, []);

  const getCacheValue = useCallback(<T,>(key: string): T | null => {
    return (cache[key] as T) ?? null;
  }, [cache]);

  return (
    <CacheContext.Provider value={{ cache, setCacheValue, getCacheValue }}>
      {children}
    </CacheContext.Provider>
  );
}

export function useClientCache() {
  const context = useContext(CacheContext);
  if (!context) {
    throw new Error('useClientCache must be used within a CacheProvider');
  }
  return context;
}
