import { zodResolver } from '@hookform/resolvers/zod'
import axios from 'axios'
import {
  FileCheckIcon,
  FileTextIcon,
  LoaderCircleIcon,
  MailIcon,
  MessageCircleIcon,
  PlusIcon,
  Trash2Icon,
  UserIcon,
  WrenchIcon,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatCurrency } from '@/lib/formatters'
import { cn } from '@/lib/utils'
import { api } from '@/services/api'
import { updateDealStatus, type Deal } from '@/services/crmService'
import { type Equipment } from '@/services/equipmentService'
import {
  createEquipmentModel,
  listEquipmentModels,
  type EquipmentModel,
} from '@/services/equipmentModelService'
import {
  getAvailableStock,
  listParts,
  type Part,
} from '@/services/partService'
import {
  addQuoteItem,
  convertQuoteToServiceOrder,
  createQuote,
  deleteQuote,
  deleteQuoteItem,
  getApiErrorMessage,
  listQuotesByDeal,
  updateQuote,
  updateQuoteItem,
  updateQuoteStatus,
  type ConvertQuoteToServiceOrderPayload,
  type Quote,
  type QuoteItem,
  type QuoteItemType,
  type QuoteStatus,
} from '@/services/quoteService'

import { LostDealDialog } from './LostDealDialog'

type DealDetailsSheetProps = {
  deal: Deal
  onClose: () => void
}

const quoteItemFormSchema = z
  .object({
    type: z.enum(['PRODUCT', 'SERVICE']),
    partId: z.string().optional(),
    description: z.string().trim().min(1, 'Informe a descrição'),
    quantity: z.string().trim().min(1, 'Informe a quantidade'),
    unitPrice: z.string().trim().min(1, 'Informe o preço unitário'),
  })
  .superRefine((values, ctx) => {
    if (values.type === 'PRODUCT' && !values.partId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Selecione uma peça do estoque',
        path: ['partId'],
      })
    }
  })

type QuoteItemFormValues = z.infer<typeof quoteItemFormSchema>

const emptyItemFormValues: QuoteItemFormValues = {
  type: 'SERVICE',
  partId: undefined,
  description: '',
  quantity: '1',
  unitPrice: '0',
}

const QUOTE_STATUS_OPTIONS: Array<{ value: QuoteStatus; label: string }> = [
  { value: 'DRAFT', label: 'Rascunho' },
  { value: 'SENT', label: 'Enviado' },
  { value: 'APPROVED', label: 'Aprovado' },
  { value: 'REJECTED', label: 'Recusado' },
]

const TYPE_LABELS: Record<QuoteItemType, string> = {
  PRODUCT: 'Produto',
  SERVICE: 'Serviço',
}

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

function formatQuoteDate(value: string | null | undefined) {
  if (!value) return '—'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return dateFormatter.format(date)
}

function formatQuoteSequence(quote: Quote) {
  return `Orçamento #${String(quote.number || 0).padStart(4, '0')}`
}

function quoteLabel(quote: Quote) {
  const notes = quote.notes?.trim()
  const sequence = formatQuoteSequence(quote)
  return notes ? `${sequence} · ${notes}` : sequence
}

function formatItemQuantity(quantity: number) {
  const value = Number(quantity)
  if (!Number.isFinite(value)) return String(quantity)

  return new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 2,
  }).format(value)
}

function buildQuoteShareMessage(deal: Deal, quote: Quote) {
  const customerName = deal.customer?.name?.trim() || 'cliente'
  const notes = quote.notes?.trim()
  const itemLines =
    quote.items.length > 0
      ? quote.items.map(
          (item) =>
            `• ${formatItemQuantity(item.quantity)}x ${item.description} - ${formatCurrency(item.totalPrice)}`,
        )
      : ['• Nenhum item informado']

  const lines = [
    `Olá, ${customerName}!`,
    '',
    `Segue o ${formatQuoteSequence(quote)} referente ao negócio "${deal.title}":`,
    ...(notes ? [`Proposta: ${notes}`] : []),
    '',
    ...itemLines,
    '',
    `Total: ${formatCurrency(quote.totalAmount)}`,
  ]

  if (quote.validUntil) {
    const validity = formatQuoteDate(quote.validUntil)
    if (validity !== '—') lines.push(`Validade: ${validity}`)
  }

  return lines.join('\n')
}

function toWhatsAppPhone(value: string) {
  const digits = value.replace(/\D/g, '')
  if (digits.length === 10 || digits.length === 11) return `55${digits}`
  return digits
}

function isQuoteStatus(value: string): value is QuoteStatus {
  return QUOTE_STATUS_OPTIONS.some((option) => option.value === value)
}

const COMPLETE_VALID_UNTIL = /^(\d{4})-(\d{2})-(\d{2})$/

function savedValidUntil(quote: Quote) {
  return quote.validUntil ? quote.validUntil.slice(0, 10) : ''
}

function isCompleteValidUntil(value: string) {
  if (value === '') return true

  const match = COMPLETE_VALID_UNTIL.exec(value)
  if (!match) return false

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  if (year < 2000 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false
  }

  const date = new Date(Date.UTC(year, month - 1, day))

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

function readEstimatedValue(quote: Quote) {
  const estimatedValue = (
    quote as Quote & { deal?: { estimatedValue?: number | string | null } }
  ).deal?.estimatedValue

  if (estimatedValue == null || estimatedValue === '') return null

  const number = Number(estimatedValue)
  return Number.isFinite(number) ? number : null
}

function isNestedOverlayTarget(target: EventTarget | null) {
  const element =
    target instanceof Element
      ? target
      : target instanceof Text
        ? target.parentElement
        : null

  if (!element) return false

  return Boolean(
    element.closest(
      '[data-slot="select-content"], [data-slot="dialog-content"], [data-slot="dialog-overlay"], [data-slot="alert-dialog-content"], [data-slot="alert-dialog-overlay"]',
    ),
  )
}

function parsePositiveNumber(value: string, label: string) {
  const number = Number(value.replace(',', '.'))

  if (!Number.isFinite(number) || number <= 0) {
    return { ok: false as const, message: `${label} deve ser maior que zero.` }
  }

  return { ok: true as const, value: number }
}

function parseNonNegativeNumber(value: string, label: string) {
  const number = Number(value.replace(',', '.'))

  if (!Number.isFinite(number) || number < 0) {
    return {
      ok: false as const,
      message: `${label} não pode ser negativo.`,
    }
  }

  return { ok: true as const, value: number }
}

const GENERAL_EQUIPMENT = '__none__'

type EquipmentMode = 'existing' | 'quick'

function equipmentOptionLabel(
  equipment: Equipment,
  customerId?: string | null,
) {
  const brand = equipment.model?.brand?.trim()
  const name = equipment.model?.name?.trim() || 'Equipamento'
  const serial = equipment.serial_number?.trim() || 'Não informado'
  const label = `${brand ? `${brand} ` : ''}${name} - S/N: ${serial}`

  if (customerId && equipment.customerId === customerId) {
    return `${label} (Cliente)`
  }

  return label
}

function readEquipmentList(payload: unknown): Equipment[] | null {
  if (Array.isArray(payload)) return payload as Equipment[]

  if (!payload || typeof payload !== 'object') return null

  const data = (payload as { data?: unknown }).data
  if (Array.isArray(data)) return data as Equipment[]

  if (data && typeof data === 'object') {
    const nested = (data as { data?: unknown }).data
    if (Array.isArray(nested)) return nested as Equipment[]
  }

  return null
}

async function fetchTenantEquipments() {
  try {
    const response = await api.get<unknown>('/equipments')
    const list = readEquipmentList(response.data)

    if (list) return list
  } catch (error) {
    const missingRoute =
      axios.isAxiosError(error) && error.response?.status === 404

    if (!missingRoute) throw error
  }

  const response = await api.get<unknown>('/equipment')
  const list = readEquipmentList(response.data)

  if (!list) {
    throw new Error('Resposta de equipamentos inválida.')
  }

  return list
}

function sortEquipments(items: Equipment[], customerId: string | null) {
  return items
    .filter((item) => item?.active !== false && item?.id)
    .sort((left, right) => {
      const leftOwned = Boolean(customerId && left.customerId === customerId)
      const rightOwned = Boolean(customerId && right.customerId === customerId)

      if (leftOwned !== rightOwned) return leftOwned ? -1 : 1

      return equipmentOptionLabel(left, customerId).localeCompare(
        equipmentOptionLabel(right, customerId),
        'pt-BR',
      )
    })
}

function readModelConflictMessage(error: unknown) {
  if (!axios.isAxiosError(error)) return null

  const status = error.response?.status
  if (status !== 400 && status !== 409) return null

  const data: unknown = error.response?.data
  if (typeof data === 'string' && data.trim()) return data.trim()

  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>
    const candidates = [record.message, record.error, record.detail]

    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim()
      }

      if (Array.isArray(candidate)) {
        const text = candidate
          .filter(
            (item): item is string =>
              typeof item === 'string' && item.trim().length > 0,
          )
          .join(' ')

        if (text) return text
      }
    }
  }

  return 'Já existe um modelo com este nome e marca.'
}

function equipmentModelLabel(model: Pick<EquipmentModel, 'brand' | 'name'>) {
  return `${model.brand ? model.brand + ' - ' : ''}${model.name}`
}

function ConvertQuoteDialog({
  open,
  customerId,
  isSubmitting,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  customerId: string | null
  isSubmitting: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (payload: ConvertQuoteToServiceOrderPayload) => void
}) {
  const [mode, setMode] = useState<EquipmentMode>('existing')
  const [equipments, setEquipments] = useState<Equipment[]>([])
  const [isLoadingEquipments, setIsLoadingEquipments] = useState(true)
  const [selectedEquipmentId, setSelectedEquipmentId] = useState(GENERAL_EQUIPMENT)
  const [models, setModels] = useState<EquipmentModel[]>([])
  const [isLoadingModels, setIsLoadingModels] = useState(true)
  const [modelQuery, setModelQuery] = useState('')
  const [selectedModelId, setSelectedModelId] = useState('')
  const [serialNumber, setSerialNumber] = useState('')
  const [isModelDialogOpen, setIsModelDialogOpen] = useState(false)
  const [newModelName, setNewModelName] = useState('')
  const [newModelBrand, setNewModelBrand] = useState('')
  const [isCreatingModel, setIsCreatingModel] = useState(false)

  useEffect(() => {
    if (!open) return

    let ignore = false

    fetchTenantEquipments()
      .then((data) => {
        if (ignore) return
        setEquipments(sortEquipments(data, customerId))
      })
      .catch((error: unknown) => {
        if (ignore) return
        setEquipments([])
        toast.error(
          getApiErrorMessage(
            error,
            'Não foi possível carregar os equipamentos.',
          ),
        )
      })
      .finally(() => {
        if (!ignore) setIsLoadingEquipments(false)
      })

    return () => {
      ignore = true
    }
  }, [open, customerId])

  useEffect(() => {
    if (!open) return

    let ignore = false

    listEquipmentModels()
      .then((data) => {
        if (ignore) return
        setModels(
          data
            .filter((model) => model.active !== false)
            .sort((left, right) =>
              equipmentModelLabel(left).localeCompare(
                equipmentModelLabel(right),
                'pt-BR',
              ),
            ),
        )
      })
      .catch((error: unknown) => {
        if (ignore) return
        setModels([])
        toast.error(
          getApiErrorMessage(
            error,
            'Não foi possível carregar os modelos de equipamento.',
          ),
        )
      })
      .finally(() => {
        if (!ignore) setIsLoadingModels(false)
      })

    return () => {
      ignore = true
    }
  }, [open])

  const visibleModels = models.filter((model) => {
    if (model.id === selectedModelId) return true

    const query = modelQuery.trim().toLocaleLowerCase('pt-BR')
    if (!query) return true

    return equipmentModelLabel(model)
      .toLocaleLowerCase('pt-BR')
      .includes(query)
  })

  function handleSubmit() {
    if (mode === 'existing') {
      onConfirm({
        equipmentId:
          selectedEquipmentId && selectedEquipmentId !== GENERAL_EQUIPMENT
            ? selectedEquipmentId
            : undefined,
        newEquipment: undefined,
      })
      return
    }

    const trimmedSerial = serialNumber.trim()
    const selectedModel = models.find((model) => model.id === selectedModelId)

    if (!selectedModel && !trimmedSerial) {
      onConfirm({ equipmentId: undefined, newEquipment: undefined })
      return
    }

    if (!selectedModel) {
      toast.error('Selecione o modelo do equipamento.')
      return
    }

    if (trimmedSerial && trimmedSerial.length < 2) {
      toast.error('O número de série precisa ter pelo menos 2 caracteres.')
      return
    }

    const brand = selectedModel.brand?.trim()

    onConfirm({
      equipmentId: undefined,
      newEquipment: {
        name: selectedModel.name,
        ...(brand ? { brand } : {}),
        ...(trimmedSerial ? { serialNumber: trimmedSerial } : {}),
      },
    })
  }

  function openModelDialog() {
    setNewModelName('')
    setNewModelBrand('')
    setIsModelDialogOpen(true)
  }

  async function handleCreateModel() {
    const name = newModelName.trim()
    const brand = newModelBrand.trim()

    if (name.length < 2) {
      toast.error('O nome precisa ter pelo menos 2 caracteres.')
      return
    }

    const existing = models.find((model) => {
      const sameName =
        model.name.trim().toLocaleLowerCase('pt-BR') ===
        name.toLocaleLowerCase('pt-BR')
      const sameBrand =
        (model.brand?.trim().toLocaleLowerCase('pt-BR') || '') ===
        brand.toLocaleLowerCase('pt-BR')

      return sameName && sameBrand
    })

    if (existing) {
      setSelectedModelId(existing.id)
      setModelQuery('')
      setIsModelDialogOpen(false)
      toast.success('Este modelo já existe e foi selecionado.')
      return
    }

    setIsCreatingModel(true)

    try {
      const created = await createEquipmentModel({ name, brand })
      setModels((current) =>
        [...current.filter((model) => model.id !== created.id), created]
          .filter((model) => model.active !== false)
          .sort((left, right) =>
            equipmentModelLabel(left).localeCompare(
              equipmentModelLabel(right),
              'pt-BR',
            ),
          ),
      )
      setSelectedModelId(created.id)
      setModelQuery('')
      setNewModelName('')
      setNewModelBrand('')
      setIsModelDialogOpen(false)
      toast.success('Modelo criado.')
    } catch (error) {
      const conflict = readModelConflictMessage(error)
      toast.error(
        conflict ?? getApiErrorMessage(error, 'Não foi possível criar o modelo.'),
      )
    } finally {
      setIsCreatingModel(false)
    }
  }

  return (
    <Dialog
      open={open}
      modal={false}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && (isSubmitting || isModelDialogOpen || isCreatingModel)) {
          return
        }
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent
        overlayClassName="z-[70]"
        className="z-[70] sm:max-w-md"
        onPointerDownOutside={(event) => {
          if (isNestedOverlayTarget(event.target)) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (isNestedOverlayTarget(event.target)) event.preventDefault()
        }}
        onFocusOutside={(event) => {
          if (isNestedOverlayTarget(event.target)) event.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>Gerar ordem de serviço</DialogTitle>
          <DialogDescription>
            Escolha um equipamento do cliente ou cadastre o aparelho agora.
            Deixe em branco para um atendimento geral.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button
            type="button"
            size="sm"
            variant={mode === 'existing' ? 'default' : 'outline'}
            className="h-auto whitespace-normal px-2 py-2 text-xs"
            disabled={isSubmitting}
            onClick={() => setMode('existing')}
          >
            Selecionar Equipamento Existente
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === 'quick' ? 'default' : 'outline'}
            className="h-auto whitespace-normal px-2 py-2 text-xs"
            disabled={isSubmitting}
            onClick={() => setMode('quick')}
          >
            Cadastrar Rápido
          </Button>
        </div>

        {mode === 'existing' ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="convert-equipment">Equipamento do cliente</Label>
            <Select
              value={selectedEquipmentId}
              onValueChange={setSelectedEquipmentId}
              disabled={isSubmitting || isLoadingEquipments}
            >
              <SelectTrigger id="convert-equipment" className="w-full">
                <SelectValue
                  placeholder={
                    isLoadingEquipments
                      ? 'Carregando equipamentos...'
                      : 'Selecione um equipamento'
                  }
                />
              </SelectTrigger>
              <SelectContent align="start" position="popper" className="z-[100] pointer-events-auto">
                <SelectItem value={GENERAL_EQUIPMENT}>
                  Sem equipamento (atendimento geral)
                </SelectItem>
                {equipments.map((equipment) => (
                  <SelectItem key={equipment.id} value={equipment.id}>
                    {equipmentOptionLabel(equipment, customerId)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isLoadingEquipments ? null : equipments.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nenhum equipamento ativo neste tenant. Use o cadastro rápido ou
                deixe em branco.
              </p>
            ) : customerId ? (
              <p className="text-xs text-muted-foreground">
                Equipamentos deste cliente aparecem primeiro, marcados com
                (Cliente).
              </p>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="equipment-model">Modelo</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={isSubmitting || isCreatingModel}
                  onClick={openModelDialog}
                >
                  <PlusIcon />
                  + Novo Modelo
                </Button>
              </div>
              <Input
                value={modelQuery}
                placeholder="Buscar por marca ou nome"
                aria-label="Buscar modelo"
                disabled={isSubmitting || isLoadingModels}
                onChange={(event) => setModelQuery(event.target.value)}
              />
              <Select
                value={selectedModelId || undefined}
                onValueChange={setSelectedModelId}
                disabled={isSubmitting || isLoadingModels}
              >
                <SelectTrigger id="equipment-model" className="w-full">
                  <SelectValue
                    placeholder={
                      isLoadingModels
                        ? 'Carregando modelos...'
                        : 'Selecione um modelo'
                    }
                  />
                </SelectTrigger>
                <SelectContent align="start" position="popper" className="z-[100] pointer-events-auto">
                  {visibleModels.map((model) => (
                    <SelectItem key={model.id} value={model.id}>
                      {equipmentModelLabel(model)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!isLoadingModels && models.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nenhum modelo ativo. Cadastre um com + Novo Modelo.
                </p>
              ) : !isLoadingModels && visibleModels.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nenhum modelo encontrado para esta busca.
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="equipment-serial">Número de Série (S/N)</Label>
              <Input
                id="equipment-serial"
                value={serialNumber}
                placeholder="Ex.: SN-10492"
                disabled={isSubmitting}
                onChange={(event) => setSerialNumber(event.target.value)}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Sem modelo e sem série, a O.S. segue como atendimento geral. O
              modelo escolhido reutiliza o cadastro do catálogo.
            </p>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={isSubmitting}
            onClick={handleSubmit}
          >
            {isSubmitting ? (
              <>
                <LoaderCircleIcon className="size-4 animate-spin" />
                Gerando
              </>
            ) : (
              <>
                <WrenchIcon />
                Gerar O.S.
              </>
            )}
          </Button>
        </DialogFooter>

        <Dialog
          open={isModelDialogOpen}
          onOpenChange={(nextOpen) => {
            if (!nextOpen && isCreatingModel) return
            setIsModelDialogOpen(nextOpen)
          }}
        >
          <DialogContent
            overlayClassName="z-[120]"
            className="z-[120] sm:max-w-sm"
          >
            <DialogHeader>
              <DialogTitle>Novo modelo</DialogTitle>
              <DialogDescription>
                Cadastre somente se o modelo ainda não aparecer na lista. Um
                nome já existente será selecionado, sem criar outro.
              </DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                void handleCreateModel()
              }}
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="new-model-name">Nome do Modelo</Label>
                <Input
                  id="new-model-name"
                  value={newModelName}
                  placeholder="Ex.: Logiq"
                  required
                  disabled={isCreatingModel}
                  onChange={(event) => setNewModelName(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="new-model-brand">
                  Marca{' '}
                  <span className="font-normal text-muted-foreground">
                    (opcional)
                  </span>
                </Label>
                <Input
                  id="new-model-brand"
                  value={newModelBrand}
                  placeholder="Ex.: GE"
                  disabled={isCreatingModel}
                  onChange={(event) => setNewModelBrand(event.target.value)}
                />
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isCreatingModel}
                  onClick={() => setIsModelDialogOpen(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={isCreatingModel}>
                  {isCreatingModel ? (
                    <>
                      <LoaderCircleIcon className="size-4 animate-spin" />
                      Salvando
                    </>
                  ) : (
                    'Criar modelo'
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  )
}

function ApprovedQuoteAction({
  quote,
  isConverting,
  onConvert,
}: {
  quote: Quote
  isConverting: boolean
  onConvert: (quote: Quote) => void
}) {
  if (quote.status !== 'APPROVED') return null

  if (quote.serviceOrder) {
    const label = (
      <>
        <FileCheckIcon />
        O.S. Gerada
      </>
    )

    if (!quote.serviceOrder.id) {
      return <Badge variant="secondary">{label}</Badge>
    }

    return (
      <Badge variant="secondary" asChild>
        <Link
          to={`/ordens-de-servico/${quote.serviceOrder.id}`}
          onClick={(event) => event.stopPropagation()}
        >
          {label}
        </Link>
      </Badge>
    )
  }

  return (
    <Button
      type="button"
      size="sm"
      disabled={isConverting}
      onClick={(event) => {
        event.stopPropagation()
        onConvert(quote)
      }}
    >
      {isConverting ? (
        <LoaderCircleIcon className="size-4 animate-spin" />
      ) : (
        <WrenchIcon />
      )}
      Gerar O.S.
    </Button>
  )
}

function QuoteItemRow({
  item,
  disabled,
  onSave,
  onDelete,
}: {
  item: QuoteItem
  disabled: boolean
  onSave: (quantity: number, unitPrice: number) => Promise<void>
  onDelete: () => Promise<void>
}) {
  const quantityRef = useRef<HTMLInputElement>(null)
  const unitPriceRef = useRef<HTMLInputElement>(null)
  const requestLock = useRef(false)

  function resetInputs() {
    if (quantityRef.current) {
      quantityRef.current.value = String(Number(item.quantity))
    }
    if (unitPriceRef.current) {
      unitPriceRef.current.value = String(Number(item.unitPrice))
    }
  }

  async function handleBlur() {
    if (requestLock.current || disabled) return

    const quantity = Number(quantityRef.current?.value)
    const unitPrice = Number(unitPriceRef.current?.value)
    const quantityChanged = quantity !== Number(item.quantity)
    const unitPriceChanged = unitPrice !== Number(item.unitPrice)

    if (!quantityChanged && !unitPriceChanged) return

    if (!Number.isFinite(quantity) || quantity <= 0) {
      toast.error('A quantidade deve ser maior que zero.')
      resetInputs()
      return
    }

    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      toast.error('O preço unitário não pode ser negativo.')
      resetInputs()
      return
    }

    requestLock.current = true

    try {
      await onSave(quantity, unitPrice)
    } catch {
      resetInputs()
    } finally {
      requestLock.current = false
    }
  }

  async function handleDelete() {
    if (requestLock.current || disabled) return

    requestLock.current = true

    try {
      await onDelete()
    } finally {
      requestLock.current = false
    }
  }

  return (
    <TableRow className="hover:bg-transparent">
      <TableCell className="px-3 py-2.5 text-xs">
        {TYPE_LABELS[item.type as QuoteItemType] ?? item.type}
      </TableCell>
      <TableCell className="max-w-40 px-3 py-2.5 text-sm">
        <span className="line-clamp-2">{item.description}</span>
      </TableCell>
      <TableCell className="px-3 py-2.5 text-right">
        <div className="flex justify-end">
          <Input
            ref={quantityRef}
            type="number"
            min={0}
            step="any"
            defaultValue={Number(item.quantity)}
            aria-label={`Quantidade de ${item.description}`}
            disabled={disabled}
            className="h-8 w-24 px-2 text-right text-sm tabular-nums"
            onBlur={() => void handleBlur()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget.blur()
              }
            }}
          />
        </div>
      </TableCell>
      <TableCell className="px-3 py-2.5 text-right">
        <div className="flex justify-end">
          <Input
            ref={unitPriceRef}
            type="number"
            min={0}
            step="any"
            defaultValue={Number(item.unitPrice)}
            aria-label={`Preço unitário de ${item.description}`}
            disabled={disabled}
            className="h-8 w-28 px-2 text-right text-sm tabular-nums"
            onBlur={() => void handleBlur()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget.blur()
              }
            }}
          />
        </div>
      </TableCell>
      <TableCell className="px-3 py-2.5 text-right text-sm font-medium tabular-nums">
        {formatCurrency(item.totalPrice)}
      </TableCell>
      <TableCell className="px-3 py-2.5 text-right">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          aria-label={`Excluir ${item.description}`}
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => void handleDelete()}
        >
          <Trash2Icon />
        </Button>
      </TableCell>
    </TableRow>
  )
}

export function DealDetailsSheet({ deal, onClose }: DealDetailsSheetProps) {
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isCreatingQuote, setIsCreatingQuote] = useState(false)
  const [selectedQuoteId, setSelectedQuoteId] = useState<string | null>(null)
  const [isAddingItem, setIsAddingItem] = useState(false)
  const [estimatedValue, setEstimatedValue] = useState(
    Number(deal.estimatedValue) || 0,
  )
  const [isLostDialogOpen, setIsLostDialogOpen] = useState(false)
  const [isMarkingLost, setIsMarkingLost] = useState(false)
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null)
  const [convertingQuoteId, setConvertingQuoteId] = useState<string | null>(
    null,
  )
  const [quoteToConvert, setQuoteToConvert] = useState<Quote | null>(null)
  const [quoteToDelete, setQuoteToDelete] = useState<Quote | null>(null)
  const [isDeletingQuote, setIsDeletingQuote] = useState(false)
  const [pendingItemId, setPendingItemId] = useState<string | null>(null)
  const [pdfQuoteId, setPdfQuoteId] = useState<string | null>(null)
  const [updatingValidityId, setUpdatingValidityId] = useState<string | null>(
    null,
  )
  const [validUntilDrafts, setValidUntilDrafts] = useState<
    Record<string, string>
  >({})
  const savingValidityIds = useRef(new Set<string>())
  const committedValidity = useRef<Record<string, string>>({})
  const [parts, setParts] = useState<Part[]>([])
  const [isLoadingParts, setIsLoadingParts] = useState(true)
  const [partQuery, setPartQuery] = useState('')

  const form = useForm<QuoteItemFormValues>({
    resolver: zodResolver(quoteItemFormSchema),
    defaultValues: emptyItemFormValues,
  })

  const itemType = useWatch({ control: form.control, name: 'type' })
  const selectedPartId = useWatch({ control: form.control, name: 'partId' })
  const quantityValue = useWatch({ control: form.control, name: 'quantity' })
  const unitPriceValue = useWatch({ control: form.control, name: 'unitPrice' })

  const previewTotal = useMemo(() => {
    const quantity = Number(String(quantityValue ?? '').replace(',', '.'))
    const unitPrice = Number(String(unitPriceValue ?? '').replace(',', '.'))

    if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice)) return 0

    return Math.max(0, quantity) * Math.max(0, unitPrice)
  }, [quantityValue, unitPriceValue])

  const selectedQuote =
    quotes.find((quote) => quote.id === selectedQuoteId) ?? null

  const selectedItemsTotal = useMemo(() => {
    if (!selectedQuote) return 0
    return selectedQuote.items.reduce(
      (sum, item) => sum + Number(item.totalPrice || 0),
      0,
    )
  }, [selectedQuote])

  const visibleParts = useMemo(() => {
    const query = partQuery.trim().toLocaleLowerCase('pt-BR')

    return parts.filter((part) => {
      if (part.id === selectedPartId) return true
      if (!query) return true

      const haystack = `${part.name} ${part.sku ?? ''}`.toLocaleLowerCase(
        'pt-BR',
      )
      return haystack.includes(query)
    })
  }, [partQuery, parts, selectedPartId])

  async function refreshParts() {
    try {
      const data = await listParts()
      setParts(data)
    } catch (error) {
      toast.error(
        getApiErrorMessage(error, 'Não foi possível carregar as peças.'),
      )
    }
  }

  useEffect(() => {
    let ignore = false

    listQuotesByDeal(deal.id)
      .then((data) => {
        if (ignore) return
        setQuotes(data)
        setValidUntilDrafts((current) => {
          const next: Record<string, string> = {}

          for (const quote of data) {
            next[quote.id] =
              quote.id in current ? current[quote.id] : savedValidUntil(quote)
          }

          return next
        })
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

    listParts()
      .then((data) => {
        if (!ignore) setParts(data)
      })
      .catch((error: unknown) => {
        if (ignore) return
        toast.error(
          getApiErrorMessage(error, 'Não foi possível carregar as peças.'),
        )
      })
      .finally(() => {
        if (!ignore) setIsLoadingParts(false)
      })

    return () => {
      ignore = true
    }
  }, [deal.id])

  function seedValidUntilDrafts(nextQuotes: Quote[]) {
    setValidUntilDrafts((current) => {
      const next: Record<string, string> = {}

      for (const quote of nextQuotes) {
        next[quote.id] =
          quote.id in current ? current[quote.id] : savedValidUntil(quote)
      }

      return next
    })
  }

  async function handleCreateQuote() {
    if (!deal.customerId) {
      toast.error('Associe um cliente ao negócio antes de criar orçamentos.')
      return
    }

    setIsCreatingQuote(true)

    try {
      const quote = await createQuote({
        dealId: deal.id,
        customerId: deal.customerId,
        status: 'DRAFT',
        items: [],
      })

      setQuotes((current) => [quote, ...current])
      setValidUntilDrafts((current) => ({
        ...current,
        [quote.id]: current[quote.id] ?? savedValidUntil(quote),
      }))
      setSelectedQuoteId(quote.id)
      form.reset(emptyItemFormValues)
      setPartQuery('')
      toast.success('Orçamento criado.')
    } catch (error) {
      toast.error(
        getApiErrorMessage(error, 'Não foi possível criar o orçamento.'),
      )
    } finally {
      setIsCreatingQuote(false)
    }
  }

  function handleItemTypeChange(type: QuoteItemType) {
    form.setValue('type', type)
    form.setValue('partId', undefined)
    form.setValue('description', '')
    form.setValue('unitPrice', '0')
    form.clearErrors(['partId', 'description', 'unitPrice'])
    setPartQuery('')
  }

  function handlePartSelect(partId: string) {
    const part = parts.find((item) => item.id === partId)
    if (!part) return

    form.setValue('partId', part.id, { shouldValidate: true })
    form.setValue('description', part.name, { shouldValidate: true })
    form.setValue('unitPrice', String(Number(part.sale_price)), {
      shouldValidate: true,
    })
  }

  async function handleAddItem(values: QuoteItemFormValues) {
    if (!selectedQuote) {
      toast.error('Selecione um orçamento para adicionar itens.')
      return
    }

    if (values.type === 'PRODUCT' && !values.partId) {
      form.setError('partId', { message: 'Selecione uma peça do estoque' })
      return
    }

    const quantity = parsePositiveNumber(values.quantity, 'A quantidade')
    if (!quantity.ok) {
      form.setError('quantity', { message: quantity.message })
      return
    }

    if (values.type === 'PRODUCT' && !Number.isInteger(quantity.value)) {
      form.setError('quantity', {
        message: 'A quantidade de produto deve ser um número inteiro.',
      })
      return
    }

    if (values.type === 'PRODUCT' && values.partId) {
      const part = parts.find((item) => item.id === values.partId)
      if (part && getAvailableStock(part) < quantity.value) {
        form.setError('quantity', {
          message: `Estoque disponível insuficiente (Disp: ${getAvailableStock(part)}).`,
        })
        return
      }
    }

    const unitPrice = parseNonNegativeNumber(
      values.unitPrice,
      'O preço unitário',
    )
    if (!unitPrice.ok) {
      form.setError('unitPrice', { message: unitPrice.message })
      return
    }

    setIsAddingItem(true)

    try {
      const updated = await addQuoteItem(selectedQuote.id, {
        type: values.type,
        description: values.description.trim(),
        quantity: quantity.value,
        unitPrice: unitPrice.value,
        partId: values.type === 'PRODUCT' ? values.partId : null,
      })

      setQuotes((current) =>
        current.map((quote) => (quote.id === updated.id ? updated : quote)),
      )
      form.reset(emptyItemFormValues)
      setPartQuery('')
      toast.success('Item adicionado.')
      void refreshParts()
    } catch (error) {
      toast.error(
        getApiErrorMessage(error, 'Não foi possível adicionar o item.'),
      )
    } finally {
      setIsAddingItem(false)
    }
  }

  function replaceQuote(updated: Quote) {
    setQuotes((current) =>
      current.map((quote) =>
        quote.id === updated.id
          ? {
              ...quote,
              ...updated,
              items: updated.items ?? quote.items,
            }
          : quote,
      ),
    )

    const nextEstimate = readEstimatedValue(updated)
    if (nextEstimate != null) setEstimatedValue(nextEstimate)
  }

  async function handleMarkLost(lostReason: string) {
    setIsMarkingLost(true)

    try {
      await updateDealStatus(deal.id, { status: 'LOST', lostReason })
      toast.success('Negócio marcado como perdido.')
      setIsLostDialogOpen(false)
      onClose()
    } catch (error) {
      toast.error(
        getApiErrorMessage(
          error,
          'Não foi possível marcar o negócio como perdido.',
        ),
      )
    } finally {
      setIsMarkingLost(false)
    }
  }

  function openConvertDialog(quote: Quote) {
    if (convertingQuoteId || quote.serviceOrder) return
    setQuoteToConvert(quote)
  }

  async function handleConvertToOs(payload: ConvertQuoteToServiceOrderPayload) {
    if (!quoteToConvert || convertingQuoteId || quoteToConvert.serviceOrder) {
      return
    }

    setConvertingQuoteId(quoteToConvert.id)

    try {
      await convertQuoteToServiceOrder(quoteToConvert.id, {
        equipmentId: payload.equipmentId,
        newEquipment: payload.newEquipment,
      })
      toast.success('Ordem de Serviço gerada com sucesso!')
      setQuoteToConvert(null)
      onClose()
    } catch (error) {
      toast.error(
        getApiErrorMessage(
          error,
          'Não foi possível gerar a ordem de serviço.',
        ),
      )
    } finally {
      setConvertingQuoteId(null)
    }
  }

  async function handleStatusChange(quoteId: string, status: QuoteStatus) {
    const current = quotes.find((quote) => quote.id === quoteId)
    if (!current || current.status === status) return

    setQuotes((list) =>
      list.map((quote) => (quote.id === quoteId ? { ...quote, status } : quote)),
    )
    setUpdatingStatusId(quoteId)

    try {
      const updated = await updateQuoteStatus(quoteId, status)
      replaceQuote(updated)
      toast.success('Status atualizado.')
      void refreshParts()
    } catch (error) {
      setQuotes((list) =>
        list.map((quote) =>
          quote.id === quoteId ? { ...quote, status: current.status } : quote,
        ),
      )
      toast.error(
        getApiErrorMessage(error, 'Não foi possível atualizar o status.'),
      )
    } finally {
      setUpdatingStatusId(null)
    }
  }

  async function handleDeleteQuote() {
    if (!quoteToDelete) return

    const quoteId = quoteToDelete.id
    setIsDeletingQuote(true)

    try {
      await deleteQuote(quoteId)
      setQuotes((current) => current.filter((quote) => quote.id !== quoteId))
      setSelectedQuoteId((current) => (current === quoteId ? null : current))
      setQuoteToDelete(null)
      toast.success('Orçamento excluído.')
      void refreshParts()
    } catch (error) {
      toast.error(
        getApiErrorMessage(error, 'Não foi possível excluir o orçamento.'),
      )
    } finally {
      setIsDeletingQuote(false)
    }
  }

  async function refreshQuotes(updated?: Quote) {
    if (updated) {
      const nextEstimate = readEstimatedValue(updated)
      if (nextEstimate != null) setEstimatedValue(nextEstimate)
    }

    const data = await listQuotesByDeal(deal.id)
    setQuotes(data)
    seedValidUntilDrafts(data)
  }

  async function handleSaveItem(
    quoteId: string,
    itemId: string,
    quantity: number,
    unitPrice: number,
  ) {
    setPendingItemId(itemId)

    try {
      const updated = await updateQuoteItem(quoteId, itemId, {
        quantity,
        unitPrice,
      })

      try {
        await refreshQuotes(updated)
      } catch (error) {
        replaceQuote(updated)
        toast.error(
          getApiErrorMessage(error, 'Não foi possível atualizar os totais.'),
        )
      }

      void refreshParts()
    } catch (error) {
      toast.error(
        getApiErrorMessage(error, 'Não foi possível atualizar o item.'),
      )
      throw error
    } finally {
      setPendingItemId(null)
    }
  }

  async function handleDeleteItem(quoteId: string, itemId: string) {
    setPendingItemId(itemId)

    try {
      const updated = await deleteQuoteItem(quoteId, itemId)

      try {
        await refreshQuotes(updated)
      } catch (error) {
        replaceQuote(updated)
        toast.error(
          getApiErrorMessage(error, 'Não foi possível atualizar os totais.'),
        )
      }

      toast.success('Item excluído.')
      void refreshParts()
    } catch (error) {
      toast.error(
        getApiErrorMessage(error, 'Não foi possível excluir o item.'),
      )
    } finally {
      setPendingItemId(null)
    }
  }

  async function handleOpenQuotePdf(quote: Quote) {
    if (pdfQuoteId) return

    setPdfQuoteId(quote.id)

    try {
      const response = await api.get<Blob>(`/quotes/${quote.id}/pdf`, {
        responseType: 'blob',
      })
      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: 'application/pdf' }),
      )
      window.open(url, '_blank')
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

  async function handleSaveValidUntil(quoteId: string) {
    if (savingValidityIds.current.has(quoteId)) return

    const quote = quotes.find((item) => item.id === quoteId)
    if (!quote) return

    const saved =
      committedValidity.current[quoteId] ?? savedValidUntil(quote)
    const draft = validUntilDrafts[quoteId] ?? saved

    if (!isCompleteValidUntil(draft)) {
      setValidUntilDrafts((current) => ({ ...current, [quoteId]: saved }))
      return
    }

    if (draft === saved) return

    const nextValidUntil = draft
      ? new Date(`${draft}T12:00:00.000Z`).toISOString()
      : null

    committedValidity.current[quoteId] = draft
    savingValidityIds.current.add(quoteId)
    setUpdatingValidityId(quoteId)

    try {
      const updated = await updateQuote(quoteId, {
        validUntil: nextValidUntil,
      })
      toast.success('Validade atualizada')

      try {
        await refreshQuotes(updated)
      } catch (error) {
        replaceQuote(updated)
        toast.error(
          getApiErrorMessage(error, 'Não foi possível atualizar os orçamentos.'),
        )
      }

      const confirmed = updated.validUntil
        ? updated.validUntil.slice(0, 10)
        : draft
      committedValidity.current[quoteId] = confirmed
      setValidUntilDrafts((current) => ({ ...current, [quoteId]: confirmed }))
    } catch (error) {
      committedValidity.current[quoteId] = saved
      setValidUntilDrafts((current) => ({ ...current, [quoteId]: saved }))
      toast.error(
        getApiErrorMessage(error, 'Não foi possível atualizar a validade.'),
      )
    } finally {
      savingValidityIds.current.delete(quoteId)
      setUpdatingValidityId(null)
    }
  }

  function handleShareWhatsApp(quote: Quote) {
    const phone =
      deal.customer?.mobilePhone ||
      deal.customer?.phone ||
      quote.customer?.mobilePhone ||
      quote.customer?.phone
    const cleanPhone = phone ? toWhatsAppPhone(phone) : ''

    if (!cleanPhone) {
      toast.warning('Cliente sem telefone/WhatsApp cadastrado')
      return
    }

    const message = buildQuoteShareMessage(deal, quote)
    window.open(
      `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`,
      '_blank',
      'noopener,noreferrer',
    )
  }

  function handleShareEmail(quote: Quote) {
    const email = deal.customer?.email?.trim() || quote.customer?.email?.trim()

    if (!email) {
      toast.warning('Cliente sem e-mail cadastrado')
      return
    }

    const message = buildQuoteShareMessage(deal, quote)
    window.location.href = `mailto:${email}?subject=${encodeURIComponent(`${formatQuoteSequence(quote)}: ${deal.title}`)}&body=${encodeURIComponent(message)}`
  }

  function keepSheetOpen(event: { target: EventTarget | null; preventDefault: () => void }) {
    if (isNestedOverlayTarget(event.target)) event.preventDefault()
  }

  return (
    <>
    <Sheet
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      <SheetContent
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        onPointerDownOutside={keepSheetOpen}
        onInteractOutside={keepSheetOpen}
        onFocusOutside={keepSheetOpen}
      >
        <SheetHeader className="min-w-0 border-b px-6 py-5 pr-12">
          <SheetTitle className="truncate tracking-tight">
            {deal.title}
          </SheetTitle>
          <SheetDescription asChild>
            <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
              <p className="font-semibold tabular-nums text-foreground">
                {formatCurrency(estimatedValue)}
              </p>
              {deal.customer?.name ? (
                <p className="flex min-w-0 items-center gap-1.5">
                  <UserIcon className="size-3.5 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{deal.customer.name}</span>
                </p>
              ) : (
                <p>Cliente não associado</p>
              )}
            </div>
          </SheetDescription>
          {deal.status !== 'LOST' ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="mt-2 w-fit"
              onClick={() => setIsLostDialogOpen(true)}
            >
              Marcar como Perdido
            </Button>
          ) : null}
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-5">
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold tracking-tight">
                  Orçamentos
                </h2>
                <p className="text-xs text-muted-foreground">
                  Gerencie propostas vinculadas a este negócio.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={isCreatingQuote || isLoading}
                onClick={() => void handleCreateQuote()}
              >
                {isCreatingQuote ? (
                  <LoaderCircleIcon className="size-4 animate-spin" />
                ) : (
                  <PlusIcon />
                )}
                Novo Orçamento
              </Button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="px-3 text-xs">Orçamento</TableHead>
                    <TableHead className="px-3 text-xs">Status</TableHead>
                    <TableHead className="px-3 text-xs">Total</TableHead>
                    <TableHead className="px-3 text-xs">Validade</TableHead>
                    <TableHead className="px-3 text-right text-xs">
                      Ações
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={5} className="px-3 py-10">
                        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                          <LoaderCircleIcon className="size-4 animate-spin" />
                          Carregando orçamentos
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : loadError ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell
                        colSpan={5}
                        className="px-3 py-10 text-center text-sm text-muted-foreground"
                      >
                        {loadError}
                      </TableCell>
                    </TableRow>
                  ) : quotes.length === 0 ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={5} className="px-3 py-10">
                        <div className="mx-auto flex max-w-xs flex-col items-center gap-2 text-center">
                          <FileTextIcon
                            className="size-6 text-muted-foreground/50"
                            strokeWidth={1.5}
                          />
                          <p className="text-sm text-muted-foreground">
                            Nenhum orçamento ainda. Crie o primeiro para este
                            negócio.
                          </p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    quotes.map((quote) => {
                      const isSelected = quote.id === selectedQuoteId

                      return (
                        <TableRow
                          key={quote.id}
                          className={cn(
                            'cursor-pointer',
                            isSelected && 'bg-muted/60',
                          )}
                          onClick={() => {
                            if (selectedQuoteId !== quote.id) {
                              form.reset(emptyItemFormValues)
                              setPartQuery('')
                            }
                            setSelectedQuoteId(quote.id)
                          }}
                        >
                          <TableCell className="px-3 py-3">
                            <div className="flex min-w-44 flex-col gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">
                                  {formatQuoteSequence(quote)}
                                </p>
                                {quote.notes?.trim() ? (
                                  <p className="truncate text-xs text-muted-foreground">
                                    {quote.notes.trim()}
                                  </p>
                                ) : null}
                              </div>
                              <div
                                className="flex flex-col gap-1"
                                onClick={(event) => event.stopPropagation()}
                              >
                                <Label
                                  htmlFor={`quote-valid-until-${quote.id}`}
                                  className="text-[11px] text-muted-foreground"
                                >
                                  Validade
                                </Label>
                                <Input
                                  id={`quote-valid-until-${quote.id}`}
                                  type="date"
                                  min="2000-01-01"
                                  className="h-8 w-[9.5rem] px-2 text-xs"
                                  value={
                                    validUntilDrafts[quote.id] ??
                                    savedValidUntil(quote)
                                  }
                                  onChange={(event) => {
                                    const value = event.target.value
                                    setValidUntilDrafts((current) => ({
                                      ...current,
                                      [quote.id]: value,
                                    }))
                                  }}
                                  onBlur={() => {
                                    void handleSaveValidUntil(quote.id)
                                  }}
                                  onKeyDown={(event) => {
                                    if (event.key !== 'Enter') return
                                    event.preventDefault()
                                    void handleSaveValidUntil(quote.id)
                                  }}
                                />
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  disabled={pdfQuoteId === quote.id}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    void handleOpenQuotePdf(quote)
                                  }}
                                >
                                  {pdfQuoteId === quote.id ? (
                                    <LoaderCircleIcon className="size-3 animate-spin" />
                                  ) : (
                                    <FileTextIcon />
                                  )}
                                  PDF
                                </Button>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  className="border-emerald-600/30 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    handleShareWhatsApp(quote)
                                  }}
                                >
                                  <MessageCircleIcon />
                                  WhatsApp
                                </Button>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    handleShareEmail(quote)
                                  }}
                                >
                                  <MailIcon />
                                  E-mail
                                </Button>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell
                            className="px-3 py-3"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <Select
                              value={
                                isQuoteStatus(quote.status)
                                  ? quote.status
                                  : undefined
                              }
                              onValueChange={(value) => {
                                if (!isQuoteStatus(value)) return
                                void handleStatusChange(quote.id, value)
                              }}
                              disabled={updatingStatusId === quote.id}
                            >
                              <SelectTrigger
                                size="sm"
                                className="w-[7.75rem] px-2 text-xs"
                                aria-label={`Status de ${quoteLabel(quote)}`}
                              >
                                <SelectValue placeholder="Status" />
                              </SelectTrigger>
                              <SelectContent>
                                {QUOTE_STATUS_OPTIONS.map((option) => (
                                  <SelectItem
                                    key={option.value}
                                    value={option.value}
                                  >
                                    {option.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell className="px-3 py-3 text-sm font-medium tabular-nums">
                            {formatCurrency(quote.totalAmount)}
                          </TableCell>
                          <TableCell className="px-3 py-3 text-sm text-muted-foreground">
                            {updatingValidityId === quote.id
                              ? 'Salvando...'
                              : formatQuoteDate(quote.validUntil)}
                          </TableCell>
                          <TableCell className="px-3 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <ApprovedQuoteAction
                                quote={quote}
                                isConverting={convertingQuoteId === quote.id}
                                onConvert={openConvertDialog}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="text-muted-foreground hover:text-destructive"
                                aria-label={`Excluir ${quoteLabel(quote)}`}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  setQuoteToDelete(quote)
                                }}
                              >
                                <Trash2Icon />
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
          </section>

          {selectedQuote ? (
            <section className="flex flex-col gap-4 rounded-xl border border-border bg-muted/20 p-4">
              <div>
                <h3 className="text-sm font-semibold tracking-tight">
                  Itens · {quoteLabel(selectedQuote)}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Adicione produtos ou serviços a este orçamento.
                </p>
              </div>

              {selectedQuote.items.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-border bg-card">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="px-3 text-xs">Tipo</TableHead>
                        <TableHead className="px-3 text-xs">Descrição</TableHead>
                        <TableHead className="px-3 text-xs text-right">
                          Quantidade
                        </TableHead>
                        <TableHead className="px-3 text-xs text-right">
                          Preço unitário
                        </TableHead>
                        <TableHead className="px-3 text-xs text-right">
                          Total
                        </TableHead>
                        <TableHead className="px-3 text-right text-xs">
                          Ações
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedQuote.items.map((item) => (
                        <QuoteItemRow
                          key={`${item.id}-${item.quantity}-${item.unitPrice}`}
                          item={item}
                          disabled={pendingItemId !== null}
                          onSave={(quantity, unitPrice) =>
                            handleSaveItem(
                              selectedQuote.id,
                              item.id,
                              quantity,
                              unitPrice,
                            )
                          }
                          onDelete={() =>
                            handleDeleteItem(selectedQuote.id, item.id)
                          }
                        />
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
                  Nenhum item neste orçamento.
                </p>
              )}

              <Form {...form}>
                <form
                  className="grid gap-3 sm:grid-cols-2"
                  onSubmit={form.handleSubmit((values) =>
                    void handleAddItem(values),
                  )}
                >
                  <FormField
                    control={form.control}
                    name="type"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Tipo</FormLabel>
                        <Select
                          value={field.value}
                          onValueChange={(value) => {
                            if (value === 'PRODUCT' || value === 'SERVICE') {
                              handleItemTypeChange(value)
                            }
                          }}
                          disabled={isAddingItem || pendingItemId !== null}
                        >
                          <FormControl>
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="SERVICE">Serviço</SelectItem>
                            <SelectItem value="PRODUCT">Produto</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {itemType === 'PRODUCT' ? (
                    <FormField
                      control={form.control}
                      name="partId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Peça do estoque</FormLabel>
                          <div className="flex flex-col gap-2">
                            <Input
                              value={partQuery}
                              onChange={(event) =>
                                setPartQuery(event.target.value)
                              }
                              placeholder="Buscar por nome ou SKU"
                              disabled={
                                isAddingItem ||
                                pendingItemId !== null ||
                                isLoadingParts
                              }
                            />
                            <Select
                              value={field.value || undefined}
                              onValueChange={handlePartSelect}
                              disabled={
                                isAddingItem ||
                                pendingItemId !== null ||
                                isLoadingParts
                              }
                            >
                              <FormControl>
                                <SelectTrigger className="w-full">
                                  <SelectValue
                                    placeholder={
                                      isLoadingParts
                                        ? 'Carregando peças...'
                                        : 'Selecione uma peça'
                                    }
                                  />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent
                                align="start"
                                className="z-[60]"
                              >
                                {visibleParts.length === 0 ? (
                                  <SelectItem value="__empty" disabled>
                                    Nenhuma peça encontrada
                                  </SelectItem>
                                ) : (
                                  visibleParts.map((part) => {
                                    const available = getAvailableStock(part)
                                    const outOfStock = available <= 0

                                    return (
                                      <SelectItem
                                        key={part.id}
                                        value={part.id}
                                        disabled={outOfStock}
                                        className={cn(
                                          outOfStock && 'opacity-60',
                                        )}
                                      >
                                        {part.name} (Disp: {available}) ·{' '}
                                        {formatCurrency(part.sale_price)}
                                        {outOfStock ? ' · sem estoque' : ''}
                                      </SelectItem>
                                    )
                                  })
                                )}
                              </SelectContent>
                            </Select>
                          </div>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ) : (
                    <FormField
                      control={form.control}
                      name="description"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Descrição</FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              placeholder="Ex.: Manutenção preventiva"
                              disabled={
                                isAddingItem || pendingItemId !== null
                              }
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}

                  <FormField
                    control={form.control}
                    name="quantity"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Quantidade</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            inputMode="decimal"
                            disabled={isAddingItem || pendingItemId !== null}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="unitPrice"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Preço unitário</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            inputMode="decimal"
                            disabled={isAddingItem || pendingItemId !== null}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="flex items-end justify-between gap-3 sm:col-span-2">
                    <p className="text-sm text-muted-foreground">
                      Total do item:{' '}
                      <span className="font-semibold tabular-nums text-foreground">
                        {formatCurrency(previewTotal)}
                      </span>
                    </p>
                    <Button type="submit" size="sm" disabled={isAddingItem || pendingItemId !== null}>
                      {isAddingItem ? (
                        <>
                          <LoaderCircleIcon className="size-4 animate-spin" />
                          Adicionando
                        </>
                      ) : (
                        <>
                          <PlusIcon />
                          Adicionar item
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              </Form>

              <div className="flex items-center justify-between border-t border-border pt-3">
                <p className="text-sm font-medium">Total do orçamento</p>
                <p className="text-base font-semibold tabular-nums">
                  {formatCurrency(
                    selectedQuote.totalAmount || selectedItemsTotal,
                  )}
                </p>
              </div>
            </section>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>

    <LostDealDialog
      open={isLostDialogOpen}
      isSubmitting={isMarkingLost}
      onOpenChange={setIsLostDialogOpen}
      onConfirm={handleMarkLost}
    />

    {quoteToConvert ? (
      <ConvertQuoteDialog
        key={quoteToConvert.id}
        open
        customerId={deal.customerId}
        isSubmitting={convertingQuoteId !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setQuoteToConvert(null)
        }}
        onConfirm={(payload) => void handleConvertToOs(payload)}
      />
    ) : null}

    <AlertDialog
      open={quoteToDelete !== null}
      onOpenChange={(open) => {
        if (!open && !isDeletingQuote) setQuoteToDelete(null)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir orçamento</AlertDialogTitle>
          <AlertDialogDescription>
            {quoteToDelete
              ? `${quoteLabel(quoteToDelete)} e os itens dele serão removidos.`
              : 'O orçamento e os itens dele serão removidos.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeletingQuote}>
            Cancelar
          </AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            disabled={isDeletingQuote}
            onClick={() => void handleDeleteQuote()}
          >
            {isDeletingQuote ? (
              <>
                <LoaderCircleIcon className="animate-spin" />
                Excluindo
              </>
            ) : (
              'Excluir'
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  )
}
