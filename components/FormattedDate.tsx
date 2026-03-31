'use client';

import { useState, useEffect } from 'react';

interface FormattedDateProps {
  date: string | Date;
}

export function FormattedDate({ date }: FormattedDateProps) {
  const [formattedDate, setFormattedDate] = useState<string>('');

  useEffect(() => {
    if (!date) return;
    const d = new Date(date);
    setFormattedDate(d.toLocaleDateString('pt-BR'));
  }, [date]);

  if (!formattedDate) return <span className="opacity-0">-</span>;

  return <span>{formattedDate}</span>;
}
