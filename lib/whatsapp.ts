import axios from 'axios';

const WHATSAPP_ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;

export async function sendWhatsAppMessage(to: string, text: string) {
  if (!WHATSAPP_ACCESS_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    console.error('WhatsApp credentials missing. Check WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in Settings.');
    return { error: 'Credentials missing' };
  }

  // Clean phone number (remove +, spaces, etc.)
  const cleanTo = to.replace(/\D/g, '');

  try {
    const response = await axios.post(
      `https://graph.facebook.com/v18.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: 'whatsapp',
        to: cleanTo,
        type: 'text',
        text: { body: text },
      },
      {
        headers: {
          Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
        },
      }
    );
    console.log('WhatsApp message sent successfully to:', cleanTo);
    return { success: true, data: response.data };
  } catch (error: any) {
    const errorData = error.response?.data?.error;
    const errorMessage = errorData?.message || error.message;
    const errorCode = errorData?.code;
    
    console.error('Error sending WhatsApp message:', {
      to: cleanTo,
      message: errorMessage,
      code: errorCode,
      details: errorData?.error_data?.details || 'No details'
    });

    // Handle specific Meta errors
    if (errorCode === 100) {
      throw new Error(`ID do Número de Telefone Inválido ou Token sem permissão. Verifique o WHATSAPP_PHONE_NUMBER_ID.`);
    } else if (errorCode === 190) {
      throw new Error(`Token de Acesso expirado ou inválido. Gere um novo WHATSAPP_ACCESS_TOKEN.`);
    } else if (errorCode === 131030) {
      throw new Error(`Número de destino não cadastrado na lista de teste da Meta.`);
    }

    throw new Error(`Erro Meta Graph API: ${errorMessage}`);
  }
}
