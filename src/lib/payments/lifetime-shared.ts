import { z } from 'zod';

export const LIFETIME_CHECKOUT_COOKIE = '__Host-mm-lifetime-purchase';
export const lifetimeReferencePattern = /^MM-LIFE-[a-f0-9]{32}$/;
export const lifetimeBuyerSchema = z.object({
  name: z.string().trim().min(3, 'Escribe tu nombre completo.').max(100),
  email: z.string().trim().toLowerCase().email('Revisa tu correo.').max(254),
  phone: z.string().trim().max(30).transform(value => value.replace(/\D/g, ''))
    .transform(value => value.length === 10 ? '57' + value : value)
    .refine(value => /^[1-9]\d{9,14}$/.test(value), 'Revisa tu número de contacto.'),
  company: z.string().trim().max(160).default(''),
  privacy: z.literal(true, { errorMap: () => ({ message: 'Autoriza el uso de tus datos para gestionar la compra.' }) }),
}).strict();

export type LifetimeBuyer = z.output<typeof lifetimeBuyerSchema>;
export type LifetimeReceipt = {
  reference: string;
  status: 'CREATED' | 'PENDING' | 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED';
  amount: number;
  currency: string;
  transactionId: string | null;
  fulfillment: 'awaiting_payment' | 'awaiting_setup';
};
