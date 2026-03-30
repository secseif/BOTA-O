import { NextResponse } from 'next/server';
import { handleBotMessage } from '@/lib/bot';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    
    // Telegram sends updates in an array or single object depending on the webhook setup
    // Usually it's a single Update object
    if (body.message) {
      const chatId = body.message.chat.id.toString();
      const text = body.message.text;

      if (text) {
        // Pass the message to the bot logic, specifying 'telegram' as the platform
        await handleBotMessage(chatId, text, 'telegram');
      }
    }

    return NextResponse.json({ status: 'ok' });
  } catch (error) {
    console.error('Error handling Telegram webhook:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// Optional: A simple GET route to check if the webhook endpoint is alive
export async function GET() {
  return NextResponse.json({ status: 'Telegram Webhook is alive' });
}
