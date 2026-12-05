import { zodResolver } from '@hookform/resolvers/zod'
import { LoaderCircleIcon, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  createCustomer,
  getApiErrorMessage,
  listCustomers,
  type Customer,
} from '@/services/customerService'
import { CustomerForm } from '@/pages/Customers/CustomerForm'
import {
  toCustomerPayload,
  type CustomerFormValues,
} from '@/pages/Customers/schema'

import {
  dealFormSchema,
  emptyDealFormValues,
  formatCurrencyInput,
  type DealFormValues,
} from './schema'

type DealFormProps = {
  open: boolean
  isSubmitting: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: DealFormValues) => Promise<void>
}

export function DealForm({
  open,
  isSubmitting,
  onOpenChange,
  onSubmit,
}: DealFormProps) {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [isLoadingCustomers, setIsLoadingCustomers] = useState(true)
  const [customersError, setCustomersError] = useState<string | null>(null)
  const [isCustomerFormOpen, setIsCustomerFormOpen] = useState(false)
  const [customerFormSession, setCustomerFormSession] = useState(0)
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false)
  const pendingCustomerId = useRef<string | null>(null)
  const customersRequest = useRef(0)

  const form = useForm<DealFormValues>({
    resolver: zodResolver(dealFormSchema),
    defaultValues: emptyDealFormValues,
  })

  useEffect(() => {
    if (!open) {
      setIsCustomerFormOpen(false)
      return
    }

    form.reset(emptyDealFormValues)
    pendingCustomerId.current = null

    const requestId = ++customersRequest.current
    let ignore = false
    setIsLoadingCustomers(true)

    listCustomers()
      .then((data) => {
        if (ignore || requestId !== customersRequest.current) return
        setCustomers(data.filter((customer) => customer.active))
        setCustomersError(null)
      })
      .catch((error: unknown) => {
        if (ignore || requestId !== customersRequest.current) return

        const message = getApiErrorMessage(
          error,
          'Não foi possível carregar os clientes.',
        )
        setCustomers([])
        setCustomersError(message)
        toast.error(message)
      })
      .finally(() => {
        if (!ignore && requestId === customersRequest.current) {
          setIsLoadingCustomers(false)
        }
      })

    return () => {
      ignore = true
    }
  }, [open, form])

  useEffect(() => {
    const customerId = pendingCustomerId.current
    if (!customerId) return
    if (!customers.some((customer) => customer.id === customerId)) return

    form.setValue('customerId', customerId, {
      shouldDirty: true,
      shouldValidate: true,
    })
    pendingCustomerId.current = null
  }, [customers, form])

  function openCustomerForm() {
    setCustomerFormSession((session) => session + 1)
    setIsCustomerFormOpen(true)
  }

  async function handleCreateCustomer(values: CustomerFormValues) {
    setIsCreatingCustomer(true)

    try {
      const created = await createCustomer(toCustomerPayload(values))
      const requestId = ++customersRequest.current
      const data = await listCustomers()
      if (requestId !== customersRequest.current) return
      const active = data.filter((customer) => customer.active)
      pendingCustomerId.current = created.id
      setCustomers(
        active.some((customer) => customer.id === created.id)
          ? active
          : [created, ...active],
      )
      setCustomersError(null)
      setIsCustomerFormOpen(false)
      toast.success('Cliente criado.')
    } catch (error) {
      toast.error(
        getApiErrorMessage(error, 'Não foi possível salvar o cliente.'),
      )
    } finally {
      setIsCreatingCustomer(false)
    }
  }

  function keepDealDialogOpen(event: { preventDefault: () => void }) {
    if (isCustomerFormOpen || isCreatingCustomer) event.preventDefault()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && (isCustomerFormOpen || isCreatingCustomer)) return
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent
        className="min-w-0 overflow-hidden sm:max-w-lg"
        onPointerDownOutside={keepDealDialogOpen}
        onInteractOutside={keepDealDialogOpen}
        onFocusOutside={keepDealDialogOpen}
      >
        <DialogHeader>
          <DialogTitle>Novo Negócio</DialogTitle>
          <DialogDescription>
            Cadastre uma oportunidade e associe a um cliente.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            className="flex min-w-0 flex-col gap-4"
            onSubmit={form.handleSubmit((values) => void onSubmit(values))}
          >
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Título</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder="Ex.: Venda de peças e instalação"
                      autoComplete="off"
                      disabled={isSubmitting}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="estimatedValue"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Valor estimado</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      inputMode="decimal"
                      placeholder="0,00"
                      autoComplete="off"
                      disabled={isSubmitting}
                      onChange={(event) => {
                        field.onChange(formatCurrencyInput(event.target.value))
                      }}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="customerId"
              render={({ field }) => (
                <FormItem className="min-w-0">
                  <FormLabel>Cliente</FormLabel>
                  <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <Select
                        value={field.value || undefined}
                        onValueChange={field.onChange}
                        disabled={isSubmitting || isLoadingCustomers}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full min-w-0 truncate *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1 *:data-[slot=select-value]:overflow-hidden *:data-[slot=select-value]:text-ellipsis">
                            <SelectValue
                              className="w-full min-w-0 truncate overflow-hidden text-ellipsis whitespace-nowrap"
                              placeholder={
                                isLoadingCustomers
                                  ? 'Carregando clientes...'
                                  : 'Selecione um cliente'
                              }
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent
                          position="popper"
                          className="z-[60] max-w-[var(--radix-select-trigger-width)]"
                        >
                          {customers.map((customer) => (
                            <SelectItem
                              key={customer.id}
                              value={customer.id}
                              className="[&>span:last-child]:block! [&>span:last-child]:min-w-0 [&>span:last-child]:truncate"
                            >
                              {customer.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 shrink-0"
                      disabled={isSubmitting || isCreatingCustomer}
                      onClick={openCustomerForm}
                    >
                      <UserPlus />
                      + Novo Cliente
                    </Button>
                  </div>
                  {customersError ? (
                    <p className="text-sm text-destructive">{customersError}</p>
                  ) : (
                    <FormMessage />
                  )}
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting || isLoadingCustomers}>
                {isSubmitting ? (
                  <>
                    <LoaderCircleIcon className="size-4 animate-spin" />
                    Salvando
                  </>
                ) : (
                  'Criar negócio'
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>

        <CustomerForm
          key={`new-${customerFormSession}`}
          open={isCustomerFormOpen}
          customer={null}
          isSubmitting={isCreatingCustomer}
          onOpenChange={setIsCustomerFormOpen}
          onSubmit={handleCreateCustomer}
        />
      </DialogContent>
    </Dialog>
  )
}
