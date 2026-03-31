'use client';

import { useState, useEffect } from 'react';

interface FormattedDateProps {
  date: string | Date;
}

export function FormattedDate({ date }: FormattedDateProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  if (!mounted || !date) return <span className="opacity-0">-</span>;

  const d = new Date(date);
  return <span>{d.toLocaleDateString('pt-BR')}</span>;
}
