import Pusher from 'pusher';

let pusherInstance: Pusher | null = null;

export const getPusherServer = () => {
  if (!pusherInstance) {
    const appId = process.env.PUSHER_APP_ID || '2147259';
    const key = process.env.NEXT_PUBLIC_PUSHER_KEY || '3fb20c4bef7f94a0e660';
    const secret = process.env.PUSHER_SECRET || '99a596df398184794cee';
    const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER || 'sa1';

    if (!appId || !key || !secret || !cluster) {
      console.warn('⚠️ Pusher environment variables are missing.');
      return null;
    }

    pusherInstance = new Pusher({
      appId,
      key,
      secret,
      cluster,
      useTLS: true,
    });
  }
  return pusherInstance;
};

export const triggerPusherUpdate = async (channel: string, event: string, data: any) => {
  const pusher = getPusherServer();
  if (pusher) {
    try {
      await pusher.trigger(channel, event, data);
      console.log(`✅ Pusher triggered: ${channel} -> ${event}`);
    } catch (error) {
      console.error('❌ Error triggering Pusher:', error);
    }
  }
};
