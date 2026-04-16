import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'

interface FormattedDateProps {
  date: string | Date | number
  formatString?: string
}

export function FormattedDate({ date, formatString = 'dd MMM yyyy' }: FormattedDateProps) {
  if (!date) return null
  
  let formattedDate = ''
  try {
    const dateObj = new Date(date)
    formattedDate = format(dateObj, formatString, { locale: ptBR })
  } catch (error) {
    console.error('Error formatting date:', error)
    return null
  }
  
  return <>{formattedDate}</>
}
