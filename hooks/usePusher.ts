'use client';
import { useEffect, useRef } from 'react';
import { getPusherClient } from '@/lib/pusher-client';

export const usePusher = (channelName: string, eventName: string, callback: (data: any) => void) => {
  const callbackRef = useRef(callback);

  // Mantém o ref sempre atualizado sem re-assinar o canal
  useEffect(() => {
    callbackRef.current = callback;
  });

  useEffect(() => {
    const pusher = getPusherClient();
    if (!pusher) return;

    const channel = pusher.subscribe(channelName);

    // Usa sempre a versão mais recente do callback via ref
    const handler = (data: any) => callbackRef.current(data);
    channel.bind(eventName, handler);

    return () => {
      channel.unbind(eventName, handler);
      pusher.unsubscribe(channelName);
    };
  }, [channelName, eventName]); // ← callback saiu daqui
};
