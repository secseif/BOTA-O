import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';

export async function GET(req: NextRequest) {
  const WHATSAPP_ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
  const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const WHATSAPP_VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN;

  const diagnostics = {
    accessToken: {
      exists: !!WHATSAPP_ACCESS_TOKEN,
      length: WHATSAPP_ACCESS_TOKEN?.length || 0,
      startsWith: WHATSAPP_ACCESS_TOKEN?.substring(0, 10) + '...',
      isTemporary: WHATSAPP_ACCESS_TOKEN?.length < 200, // Temporary tokens are usually shorter
    },
    phoneNumberId: {
      exists: !!WHATSAPP_PHONE_NUMBER_ID,
      value: WHATSAPP_PHONE_NUMBER_ID,
      isNumeric: /^\d+$/.test(WHATSAPP_PHONE_NUMBER_ID || ''),
    },
    verifyToken: {
      exists: !!WHATSAPP_VERIFY_TOKEN,
      value: WHATSAPP_VERIFY_TOKEN,
    },
    webhookUrl: `${process.env.APP_URL || 'https://' + req.headers.get('host')}/api/whatsapp/webhook`,
  };

  let testResult = null;
  if (WHATSAPP_ACCESS_TOKEN && WHATSAPP_PHONE_NUMBER_ID) {
    try {
      // Test by fetching phone number details
      const response = await axios.get(
        `https://graph.facebook.com/v18.0/${WHATSAPP_PHONE_NUMBER_ID}`,
        {
          headers: {
            Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
          },
        }
      );
      testResult = {
        status: 'success',
        data: response.data,
      };
    } catch (error: any) {
      testResult = {
        status: 'error',
        message: error.response?.data?.error?.message || error.message,
        fullError: error.response?.data || error.message,
      };
    }
  }

  return NextResponse.json({
    diagnostics,
    testResult,
    instructions: [
      "1. Certifique-se de que o WHATSAPP_PHONE_NUMBER_ID é o ID do NÚMERO, não da conta comercial.",
      "2. O WHATSAPP_ACCESS_TOKEN deve ser um 'Permanent Token' gerado via System User no Business Manager.",
      "3. Configure o Webhook no painel da Meta usando a 'webhookUrl' acima e o 'WHATSAPP_VERIFY_TOKEN'.",
      "4. No painel da Meta, em 'Webhooks', você deve 'Subscribe' aos campos 'messages'."
    ]
  });
}
