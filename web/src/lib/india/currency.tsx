"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { SupportedCurrency } from "@/lib/money";

interface IndiaCurrencyContextValue {
  currency: SupportedCurrency;
  setCurrency: (c: SupportedCurrency) => void;
}

const IndiaCurrencyContext = createContext<IndiaCurrencyContextValue | null>(
  null,
);

export function IndiaCurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<SupportedCurrency>("INR");
  const setCurrency = useCallback((c: SupportedCurrency) => {
    setCurrencyState(c);
  }, []);
  const value = useMemo(
    () => ({ currency, setCurrency }),
    [currency, setCurrency],
  );
  return (
    <IndiaCurrencyContext.Provider value={value}>
      {children}
    </IndiaCurrencyContext.Provider>
  );
}

export function useIndiaCurrency(): IndiaCurrencyContextValue {
  const ctx = useContext(IndiaCurrencyContext);
  return ctx ?? { currency: "INR", setCurrency: () => {} };
}
