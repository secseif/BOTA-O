import { Resend } from 'resend'

let resendInstance: Resend | null = null

export function getResend(): Resend {
  if (!resendInstance) {
    const apiKey = process.env.RESEND_API_KEY || 're_BNdG5RVw_EwYBB64bWUCkhinNNTMnEKs3'
    if (!apiKey) {
      throw new Error('RESEND_API_KEY is not defined')
    }
    resendInstance = new Resend(apiKey)
  }
  return resendInstance
}

export interface EmailParams {
  to: string
  subject: string
  html: string
}

export async function sendEmail({ to, subject, html }: EmailParams) {
  try {
    const resend = getResend()
    const response = await resend.emails.send({
      from: 'Plano de Ação 5W2H <onboarding@resend.dev>',
      to,
      subject,
      html,
    })
    console.log('[EMAIL] Disparado com sucesso via Resend:', response)
    return { success: true, response }
  } catch (error) {
    console.error('[EMAIL] Falha ao enviar e-mail:', error)
    return { success: false, error }
  }
}
