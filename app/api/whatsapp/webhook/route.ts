import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  console.log('WhatsApp Webhook Verification Request');
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  // Browser test mode
  if (!mode && !token && !challenge) {
    return new NextResponse('Webhook endpoint is active. Use Meta dashboard to verify.', { status: 200 });
  }

  // Verification logic
  if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    console.log('WEBHOOK_VERIFIED');
    // Meta requires the challenge to be returned as plain text
    return new Response(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
  
  console.log('WEBHOOK_VERIFICATION_FAILED', { mode, token, expected: process.env.WHATSAPP_VERIFY_TOKEN });
  return new NextResponse('Verification failed', { status: 403 });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    console.log('WhatsApp Webhook Received:', JSON.stringify(body, null, 2));

    // Check if it's a WhatsApp message
    if (body.object === 'whatsapp_business_account') {
      const entry = body.entry?.[0];
      const changes = entry?.changes?.[0];
      const value = changes?.value;
      const message = value?.messages?.[0];

      if (message) {
        const from = message.from; // User's WhatsApp number
        const text = message.text?.body;

        if (text) {
          console.log(`Processing message from ${from}: ${text}`);
          // Use dynamic import to avoid crashing the route if Prisma fails on startup
          const { handleBotMessage } = await import('@/lib/bot');
          await handleBotMessage(from, text);
        }
      }
      return new NextResponse('EVENT_RECEIVED', { status: 200 });
    } else {
      console.log('Webhook received unknown object type:', body.object);
      return new NextResponse(null, { status: 404 });
    }
  } catch (error: any) {
    console.error('Error in WhatsApp webhook:', error.message);
    return new NextResponse(JSON.stringify({ error: error.message }), { 
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
