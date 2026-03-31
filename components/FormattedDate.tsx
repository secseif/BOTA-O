'use client';

import { useState, useEffect } from 'react';

interface FormattedDateProps {
  date: string | Date;
}

export function FormattedDate({ date }: FormattedDateProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  if (!mounted || !date) return <span className="opacity-0">-</span>;

  const d = new Date(date);
  return <span>{d.toLocaleDateString('pt-BR')}</span>;
}
