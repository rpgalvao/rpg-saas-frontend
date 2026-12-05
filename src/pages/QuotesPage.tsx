import axios from 'axios'
import {
  FileTextIcon,
  LoaderCircleIcon,
  MessageCircleIcon,
  SearchIcon,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatCurrency, formatDocument, formatPhone } from '@/lib/formatters'
import { cn } from '@/lib/utils'
import { api } from '@/services/api'
import {
  getApiErrorMessage,
  listQuotes,
  type Quote,
  type QuoteItem,
} from '@/services/quoteService'

const STATUS_FILTERS = [
  { value: 'ALL', label: 'Todos' },
  { value: 'DRAFT', label: 'Rascunho' },
  { value: 'SENT', label: 'Enviado' },
  { value: 'APPROVED', label: 'Aprovado' },
  { value: 'CONVERTED', label: 'Convertido em O.S.' },
  { value: 'REJECTED', label: 'Recusado' },
] as const

type StatusFilter = (typeof STATUS_FILTERS)[number]['value']

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  DRAFT: {
    label: 'Rascunho',
    className: 'border-border bg-muted text-muted-foreground',
  },
  SENT: {
    label: 'Enviado',
    className:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300',
  },
  APPROVED: {
    label: 'Aprovado',
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  REJECTED: {
    label: 'Recusado',
    className:
      'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300',
  },
  CONVERTED: {
    label: 'Convertido',
    className:
      'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300',
  },
}

function quoteItems(quote: Quote): QuoteItem[] {
  return Array.isArray(quote.items) ? quote.items : []
}

function formatQuoteNumber(number: number | null | undefined) {
  return `#${String(number ?? 0).padStart(4, '0')}`
}

function formatValidity(value: string | null | undefined) {
  if (!value) return '-'

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return '-'

  return `${match[3]}/${match[2]}/${match[1]}`
}

function customerSubtitle(quote: Quote) {
  const document = formatDocument(quote.customer?.document)
  const phone = formatPhone(
    quote.customer?.mobilePhone || quote.customer?.phone,
  )

  return [document, phone].filter(Boolean).join(' · ')
}

function isConverted(quote: Quote) {
  return quote.status === 'CONVERTED' || Boolean(quote.serviceOrder)
}

function matchesStatus(quote: Quote, status: StatusFilter) {
  if (status === 'ALL') return true
  if (status === 'CONVERTED') return isConverted(quote)
  if (isConverted(quote)) return false
  return quote.status === status
}

function matchesSearch(quote: Quote, term: string) {
  if (!term) return true

  const padded = String(quote.number ?? 0).padStart(4, '0')
  const haystack = [
    String(quote.number ?? ''),
    padded,
    `#${padded}`,
    quote.customer?.name ?? '',
    quote.deal?.title ?? '',
  ]
    .join(' ')
    .toLocaleLowerCase('pt-BR')

  return haystack.includes(term)
}

function formatItemQuantity(quantity: number) {
  const value = Number(quantity)
  if (!Number.isFinite(value)) return String(quantity)

  return new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 2,
  }).format(value)
}

function toWhatsAppPhone(value: string) {
  const digits = value.replace(/\D/g, '')
  if (digits.length === 10 || digits.length === 11) return `55${digits}`
  return digits
}

function buildShareMessage(quote: Quote) {
  const customerName = quote.customer?.name?.trim() || 'cliente'
  const dealTitle = quote.deal?.title?.trim()
  const notes = quote.notes?.trim()
  const items = quoteItems(quote)
  const itemLines =
    items.length > 0
      ? items.map(
          (item) =>
            `• ${formatItemQuantity(item.quantity)}x ${item.description} - ${formatCurrency(item.totalPrice)}`,
        )
      : ['• Nenhum item informado']

  const lines = [
    `Olá, ${customerName}!`,
    '',
    `Segue o Orçamento ${formatQuoteNumber(quote.number)}${dealTitle ? ` referente ao negócio "${dealTitle}"` : ''}:`,
    ...(notes ? [`Proposta: ${notes}`] : []),
    '',
    ...itemLines,
    '',
    `Total: ${formatCurrency(quote.totalAmount)}`,
  ]

  const validity = formatValidity(quote.validUntil)
  if (validity !== '-') lines.push(`Validade: ${validity}`)

  return lines.join('\n')
}

function QuoteStatusBadge({ quote }: { quote: Quote }) {
  if (quote.serviceOrder?.id) {
    const label = `O.S. ${formatQuoteNumber(quote.serviceOrder.number)}`

    return (
      <Badge
        variant="outline"
        className="border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
        asChild
      >
        <Link to={`/ordens-de-servico/${quote.serviceOrder.id}`}>{label}</Link>
      </Badge>
    )
  }

  const status = STATUS_BADGE[quote.status] ?? {
    label: quote.status || '—',
    className: 'border-border bg-muted text-muted-foreground',
  }

  return (
    <Badge variant="outline" className={status.className}>
      {status.label}
    </Badge>
  )
}

export function QuotesPage() {
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [pdfQuoteId, setPdfQuoteId] = useState<string | null>(null)

  async function loadQuotes() {
    setIsLoading(true)
    setLoadError(null)

    try {
      const data = await listQuotes()
      setQuotes(data)
      setLoadError(null)
    } catch (error) {
      const message = getApiErrorMessage(
        error,
        'Não foi possível carregar os orçamentos.',
      )
      setQuotes([])
      setLoadError(message)
      toast.error(message)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let ignore = false

    listQuotes()
      .then((data) => {
        if (!ignore) setQuotes(data)
      })
      .catch((error: unknown) => {
        if (ignore) return
        const message = getApiErrorMessage(
          error,
          'Não foi possível carregar os orçamentos.',
        )
        setQuotes([])
        setLoadError(message)
        toast.error(message)
      })
      .finally(() => {
        if (!ignore) setIsLoading(false)
      })

    return () => {
      ignore = true
    }
  }, [])

  const filteredQuotes = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR')

    return quotes.filter(
      (quote) => matchesSearch(quote, term) && matchesStatus(quote, statusFilter),
    )
  }, [quotes, search, statusFilter])

  async function handleOpenPdf(quote: Quote) {
    if (pdfQuoteId) return

    setPdfQuoteId(quote.id)

    try {
      const response = await api.get<Blob>(`/quotes/${quote.id}/pdf`, {
        responseType: 'blob',
      })
      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: 'application/pdf' }),
      )
      window.open(url, '_blank', 'noopener,noreferrer')
      window.setTimeout(() => window.URL.revokeObjectURL(url), 60_000)
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined

      if (status != null && status >= 400) {
        toast.error(
          getApiErrorMessage(error, 'Não foi possível gerar o PDF do orçamento.'),
        )
      }
    } finally {
      setPdfQuoteId(null)
    }
  }

  function handleShareWhatsApp(quote: Quote) {
    const phone = quote.customer?.mobilePhone || quote.customer?.phone
    const cleanPhone = phone ? toWhatsAppPhone(phone) : ''

    if (!cleanPhone) {
      toast.warning('Cliente sem telefone/WhatsApp cadastrado')
      return
    }

    window.open(
      `https://wa.me/${cleanPhone}?text=${encodeURIComponent(buildShareMessage(quote))}`,
      '_blank',
      'noopener,noreferrer',
    )
  }

  const countLabel = isLoading
    ? 'Carregando orçamentos...'
    : filteredQuotes.length === quotes.length
      ? quotes.length === 1
        ? '1 orçamento'
        : `${quotes.length} orçamentos`
      : `${filteredQuotes.length} de ${quotes.length}`

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Orçamentos</h1>
        <p className="text-sm text-muted-foreground">
          Histórico completo de propostas comerciais e conversões em O.S.
        </p>
      </header>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-col gap-3 border-b border-border p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-sm">
              <SearchIcon
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                strokeWidth={1.75}
              />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                type="search"
                placeholder="Buscar por número, cliente ou negócio"
                aria-label="Buscar orçamentos"
                className="pl-9"
              />
            </div>
            <p className="text-xs text-muted-foreground">{countLabel}</p>
          </div>

          <div
            className="flex flex-wrap gap-1.5"
            role="tablist"
            aria-label="Filtrar por status"
          >
            {STATUS_FILTERS.map((option) => {
              const selected = statusFilter === option.value

              return (
                <Button
                  key={option.value}
                  type="button"
                  size="sm"
                  variant={selected ? 'default' : 'outline'}
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setStatusFilter(option.value)}
                >
                  {option.label}
                </Button>
              )
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4 text-xs font-medium tracking-wide text-muted-foreground">
                  Nº
                </TableHead>
                <TableHead className="px-4 text-xs font-medium tracking-wide text-muted-foreground">
                  Cliente
                </TableHead>
                <TableHead className="px-4 text-xs font-medium tracking-wide text-muted-foreground">
                  Negócio
                </TableHead>
                <TableHead className="px-4 text-xs font-medium tracking-wide text-muted-foreground">
                  Validade
                </TableHead>
                <TableHead className="px-4 text-xs font-medium tracking-wide text-muted-foreground">
                  Valor Total
                </TableHead>
                <TableHead className="px-4 text-xs font-medium tracking-wide text-muted-foreground">
                  Status / O.S.
                </TableHead>
                <TableHead className="px-4 text-right text-xs font-medium tracking-wide text-muted-foreground">
                  Ações
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={7} className="px-4 py-16">
                    <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                      <LoaderCircleIcon className="size-4 animate-spin" />
                      Carregando orçamentos
                    </div>
                  </TableCell>
                </TableRow>
              ) : loadError ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={7} className="px-4 py-16">
                    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 text-center">
                      <p className="text-sm text-muted-foreground">{loadError}</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadQuotes()}
                      >
                        Tentar de novo
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : filteredQuotes.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={7} className="px-4 py-16">
                    <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-center">
                      <FileTextIcon
                        className="size-6 text-muted-foreground/50"
                        strokeWidth={1.5}
                      />
                      <p className="text-sm font-medium tracking-tight">
                        {quotes.length === 0
                          ? 'Nenhum orçamento encontrado'
                          : 'Nenhum orçamento corresponde aos filtros'}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {quotes.length === 0
                          ? 'As propostas criadas no CRM aparecem neste histórico.'
                          : 'Tente outro número, cliente, negócio ou status.'}
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredQuotes.map((quote) => {
                  const subtitle = customerSubtitle(quote)
                  const phone =
                    quote.customer?.mobilePhone || quote.customer?.phone

                  return (
                    <TableRow key={quote.id}>
                      <TableCell className="px-4 font-mono text-sm font-semibold tabular-nums">
                        {formatQuoteNumber(quote.number)}
                      </TableCell>
                      <TableCell className="px-4">
                        <p className="max-w-56 truncate text-sm font-medium">
                          {quote.customer?.name || '-'}
                        </p>
                        {subtitle ? (
                          <p className="max-w-56 truncate text-xs text-muted-foreground">
                            {subtitle}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="px-4 text-sm text-muted-foreground">
                        <span className="block max-w-56 truncate">
                          {quote.deal?.title?.trim() || '-'}
                        </span>
                      </TableCell>
                      <TableCell className="px-4 text-sm whitespace-nowrap text-muted-foreground tabular-nums">
                        {formatValidity(quote.validUntil)}
                      </TableCell>
                      <TableCell className="px-4 text-sm font-medium whitespace-nowrap tabular-nums">
                        {formatCurrency(quote.totalAmount)}
                      </TableCell>
                      <TableCell className="px-4">
                        <QuoteStatusBadge quote={quote} />
                      </TableCell>
                      <TableCell className="px-4">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Abrir PDF do orçamento ${formatQuoteNumber(quote.number)}`}
                            disabled={pdfQuoteId === quote.id}
                            onClick={() => void handleOpenPdf(quote)}
                          >
                            {pdfQuoteId === quote.id ? (
                              <LoaderCircleIcon className="size-4 animate-spin" />
                            ) : (
                              <FileTextIcon />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className={cn(
                              'text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/40',
                              !phone && 'opacity-40',
                            )}
                            aria-label={`Enviar orçamento ${formatQuoteNumber(quote.number)} no WhatsApp`}
                            onClick={() => handleShareWhatsApp(quote)}
                          >
                            <MessageCircleIcon />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}
