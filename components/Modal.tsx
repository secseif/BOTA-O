'use client';

import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEffect } from 'react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

export function Modal({ isOpen, onClose, title, children }: ModalProps) {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-[100] flex justify-center items-start overflow-y-auto p-4 md:p-10 bg-black/80 backdrop-blur-sm custom-scrollbar"
      onClick={onClose}
    >
      <div 
        className="relative w-full max-w-2xl bg-[#0f1115] rounded-2xl shadow-2xl overflow-hidden border border-white/5 animate-in fade-in zoom-in duration-300 flex flex-col my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-8 py-6 flex items-center justify-between shrink-0">
          <h3 className="text-2xl font-bold text-white">{title}</h3>
          <button 
            onClick={onClose}
            className="text-white/40 hover:text-white transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
        <div className="px-8 pb-8">
          {children}
        </div>
      </div>
    </div>
  );
}
