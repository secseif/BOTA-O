import { NextResponse } from 'next/server';

export async function GET() {
  const keys = Object.keys(process.env).filter(key => 
    key.includes('WHATSAPP') || 
    key.includes('OPENAI') || 
    key.includes('DATABASE') || 
    key.includes('VERIFY')
  );
  return NextResponse.json({ keys });
}
