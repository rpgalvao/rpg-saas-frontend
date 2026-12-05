import { api } from '@/services/api'
import { getApiErrorMessage } from '@/services/crmService'

export { getApiErrorMessage }

export type QuoteStatus = 'DRAFT' | 'SENT' | 'APPROVED' | 'REJECTED'
export type QuoteItemType = 'PRODUCT' | 'SERVICE'

export type QuoteItem = {
  id: string
  type: QuoteItemType
  description: string
  quantity: number
  unitPrice: number
  totalPrice: number
  quoteId: string
  partId?: string | null
}

export type QuoteServiceOrder = {
  id: string
  number?: number | null
}

export type Quote = {
  id: string
  number?: number | null
  status: QuoteStatus | string
  validUntil: string | null
  totalAmount: number
  notes: string | null
  tenantId: string
  dealId: string
  customerId: string
  items: QuoteItem[]
  serviceOrder?: QuoteServiceOrder | null
  customer?: {
    id: string
    name: string
    email: string | null
    phone: string | null
    mobilePhone: string | null
    document?: string | null
  } | null
  deal?: {
    id?: string
    title?: string | null
    estimatedValue?: number | string | null
  } | null
}

export type CreateQuotePayload = {
  dealId: string
  customerId: string
  status?: QuoteStatus
  validUntil?: string | null
  notes?: string
  items?: Array<{
    type: QuoteItemType
    description: string
    quantity: number
    unitPrice: number
    partId?: string | null
  }>
}

export type CreateQuoteItemPayload = {
  type: QuoteItemType
  description: string
  quantity: number
  unitPrice: number
  partId?: string | null
}

type ApiSuccess<T> = {
  success: boolean
  data?: T
  message?: string
}

export async function listQuotesByDeal(dealId: string) {
  const { data } = await api.get<ApiSuccess<Quote[]>>(
    `/deals/${dealId}/quotes`,
  )

  if (!data.success || !Array.isArray(data.data)) {
    throw new Error('Resposta de orçamentos inválida.')
  }

  return data.data
}

function readQuoteList(payload: unknown): Quote[] | null {
  if (Array.isArray(payload)) return payload as Quote[]

  if (!payload || typeof payload !== 'object') return null

  const data = (payload as { data?: unknown }).data
  if (Array.isArray(data)) return data as Quote[]

  if (data && typeof data === 'object') {
    const nested = (data as { data?: unknown }).data
    if (Array.isArray(nested)) return nested as Quote[]
  }

  return null
}

export async function listQuotes(params?: { search?: string; status?: string }) {
  const { data } = await api.get<unknown>('/quotes', {
    params: {
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.status ? { status: params.status } : {}),
    },
  })

  const quotes = readQuoteList(data)
  if (!quotes) {
    throw new Error('Resposta de orçamentos inválida.')
  }

  return quotes
}

export async function createQuote(payload: CreateQuotePayload) {
  const { data } = await api.post<ApiSuccess<Quote>>('/quotes', payload)

  if (!data.success || !data.data) {
    throw new Error('Não foi possível criar o orçamento.')
  }

  return data.data
}

export type UpdateQuoteItemPayload = {
  type?: QuoteItemType
  description?: string
  quantity?: number
  unitPrice?: number
}

export type ConvertQuoteEquipmentPayload = {
  name: string
  brand?: string
  model?: string
  serialNumber?: string
}

export type ConvertQuoteToServiceOrderPayload = {
  equipmentId?: string
  newEquipment?: ConvertQuoteEquipmentPayload
}

export async function convertQuoteToServiceOrder(
  quoteId: string,
  payload: ConvertQuoteToServiceOrderPayload = {},
) {
  const body: ConvertQuoteToServiceOrderPayload = {}

  if (payload.equipmentId) body.equipmentId = payload.equipmentId
  if (payload.newEquipment) body.newEquipment = payload.newEquipment

  const { data } = await api.post<ApiSuccess<QuoteServiceOrder | Quote>>(
    `/quotes/${quoteId}/convert-to-os`,
    body,
  )

  if (!data.success) {
    throw new Error(
      data.message || 'Não foi possível gerar a ordem de serviço.',
    )
  }

  return data.data
}

export async function updateQuote(
  quoteId: string,
  payload: { validUntil?: string | null; notes?: string | null },
) {
  const { data } = await api.patch<ApiSuccess<Quote>>(`/quotes/${quoteId}`, payload)

  if (!data.success || !data.data) {
    throw new Error('Não foi possível atualizar o orçamento.')
  }

  return data.data
}

export async function updateQuoteStatus(quoteId: string, status: QuoteStatus) {
  const { data } = await api.patch<ApiSuccess<Quote>>(
    `/quotes/${quoteId}/status`,
    { status },
  )

  if (!data.success || !data.data) {
    throw new Error('Não foi possível atualizar o status do orçamento.')
  }

  return data.data
}

export async function deleteQuote(quoteId: string) {
  const { data } = await api.delete<ApiSuccess<null>>(`/quotes/${quoteId}`)

  if (!data.success) {
    throw new Error(data.message || 'Não foi possível excluir o orçamento.')
  }
}

export async function updateQuoteItem(
  quoteId: string,
  itemId: string,
  payload: UpdateQuoteItemPayload,
) {
  const { data } = await api.patch<ApiSuccess<Quote>>(
    `/quotes/${quoteId}/items/${itemId}`,
    payload,
  )

  if (!data.success || !data.data) {
    throw new Error('Não foi possível atualizar o item.')
  }

  return data.data
}

export async function deleteQuoteItem(quoteId: string, itemId: string) {
  const { data } = await api.delete<ApiSuccess<Quote>>(
    `/quotes/${quoteId}/items/${itemId}`,
  )

  if (!data.success || !data.data) {
    throw new Error('Não foi possível excluir o item.')
  }

  return data.data
}

export async function addQuoteItem(
  quoteId: string,
  payload: CreateQuoteItemPayload,
) {
  const { data } = await api.post<ApiSuccess<Quote>>(
    `/quotes/${quoteId}/items`,
    payload,
  )

  if (!data.success || !data.data) {
    throw new Error('Não foi possível adicionar o item.')
  }

  return data.data
}
