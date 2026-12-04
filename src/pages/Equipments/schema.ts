import { z } from 'zod';

import type { EquipmentModel } from '@/services/equipmentModelService';
import type { Equipment, EquipmentPayload } from '@/services/equipmentService';

export const modelFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'O nome precisa ter pelo menos 2 caracteres'),
  brand: z.string().trim(),
});

export type ModelFormValues = z.infer<typeof modelFormSchema>;

export const emptyModelFormValues: ModelFormValues = {
  name: '',
  brand: '',
};

export function toModelFormValues(model: EquipmentModel | null): ModelFormValues {
  if (!model) return emptyModelFormValues;
  return { name: model.name, brand: model.brand ?? '' };
}

export function toModelPayload(values: ModelFormValues) {
  return {
    name: values.name.trim(),
    brand: values.brand.trim(),
  };
}

export const equipmentFormSchema = z.object({
  serial_number: z
    .string()
    .trim()
    .min(2, 'O número de série precisa ter pelo menos 2 caracteres'),
  modelId: z.string().uuid('Selecione um modelo'),
  customerId: z.string(),
});

export type EquipmentFormValues = z.infer<typeof equipmentFormSchema>;

export const emptyEquipmentFormValues: EquipmentFormValues = {
  serial_number: '',
  modelId: '',
  customerId: '',
};

export function toEquipmentFormValues(
  equipment: Equipment | null,
): EquipmentFormValues {
  if (!equipment) return emptyEquipmentFormValues;

  return {
    serial_number: equipment.serial_number,
    modelId: equipment.modelId,
    customerId: equipment.customerId ?? '',
  };
}

export function toEquipmentPayload(
  values: EquipmentFormValues,
  mode: 'create' | 'update',
): EquipmentPayload {
  const payload: EquipmentPayload = {
    serial_number: values.serial_number.trim().toUpperCase(),
    modelId: values.modelId,
  };

  if (values.customerId) {
    payload.customerId = values.customerId;
  } else if (mode === 'update') {
    payload.customerId = null;
  }

  return payload;
}
