'use client';

import { useEffect } from 'react';
import { getPusherClient } from '@/lib/pusher-client';

export const usePusher = (channelName: string, eventName: string, callback: (data: any) => void) => {
  useEffect(() => {
    const pusher = getPusherClient();
    if (!pusher) return;

    const channel = pusher.subscribe(channelName);
    channel.bind(eventName, callback);

    return () => {
      channel.unbind(eventName, callback);
      pusher.unsubscribe(channelName);
    };
  }, [channelName, eventName, callback]);
};
