'use client';

import Pusher from 'pusher-js';

let pusherClient: Pusher | null = null;

export const getPusherClient = () => {
  const key = process.env.NEXT_PUBLIC_PUSHER_KEY || '3fb20c4bef7f94a0e660';
  const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER || 'sa1';

  if (!key || !cluster) {
    console.warn('⚠️ Pusher client variables are missing.');
    return null;
  }

  if (!pusherClient && typeof window !== 'undefined') {
    pusherClient = new Pusher(key, {
      cluster: cluster,
    });
  }
  return pusherClient;
};
