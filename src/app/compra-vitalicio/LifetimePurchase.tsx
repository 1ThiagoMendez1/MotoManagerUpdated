'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock3, Code2, Loader2, ShieldCheck } from 'lucide-react';
import { LIFETIME_SOURCE_PLAN, LIFETIME_SOURCE_PRICE } from '@/lib/constants/lifetime-source-plan';
import { lifetimeBuyerSchema, type LifetimeReceipt } from '@/lib/payments/lifetime-shared';
import { openWompiCheckout, type WompiCheckout } from '@/lib/payments/wompi-checkout';
import { getWhatsAppLink } from '@/lib/utils';

export default function LifetimePurchase({ checkoutReady, reference, transactionId }: { checkoutReady: boolean; reference: string; transactionId: string }) {
  const [buyer, setBuyer] = useState({ name: '', email: '', phone: '', company: '', privacy: false });
  const [receipt, setReceipt] = useState<LifetimeReceipt | null>(null), [resume, setResume] = useState<WompiCheckout | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [retry, setRetry] = useState(false);
  const refresh = useCallback(async () => {
    if (!reference) return;
    setBusy(true); setError('');
    try {
      const params = new URLSearchParams({ reference, ...(transactionId ? { id: transactionId } : {}) });
      const response = await fetch('/api/lifetime/checkout?' + params, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'No pudimos confirmar el pago.');
      setReceipt(result.receipt); setResume(result.checkout || null);
    } catch (e) { setError(e instanceof Error ? e.message : 'No pudimos confirmar el pago.'); }
    finally { setBusy(false); }
  }, [reference, transactionId]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!reference || !receipt || !['CREATED', 'PENDING'].includes(receipt.status)) return;
    const timer = window.setInterval(() => { void refresh(); }, 30000);
    return () => window.clearInterval(timer);
  }, [reference, receipt?.status, refresh]);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    const parsed = lifetimeBuyerSchema.safeParse(buyer);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message || 'Revisa tus datos.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/lifetime/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(buyer) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'No pudimos preparar el pago.');
      if (result.checkout) { openWompiCheckout(result.checkout); return; }
      window.location.assign('/compra-vitalicio?reference=' + encodeURIComponent(result.receipt.reference));
    } catch (e) { setError(e instanceof Error ? e.message : 'No pudimos preparar el pago.'); setBusy(false); }
  };
  const receiptPrice = receipt ? new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(receipt.amount) : LIFETIME_SOURCE_PRICE;
  const priceChanged = receipt?.status === 'CREATED' && receipt.amount !== LIFETIME_SOURCE_PLAN.price && !transactionId;
  const paid = receipt?.status === 'APPROVED';
  const pending = receipt?.status === 'PENDING' || receipt?.status === 'CREATED';
  const supportUrl = getWhatsAppLink('573232663710', `Hola, equipo MotoManager. Quiero coordinar mi compra del plan Vitalicio de ${LIFETIME_SOURCE_PRICE} COP.${receipt ? ` Mi referencia es ${receipt.reference}.` : ''}`);
  const showReceipt = Boolean(reference && !retry);
  const fieldClass = 'mt-2 w-full min-w-0 rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-base text-white outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-400/20';
  return <div className="min-h-screen bg-[#080e1a] px-5 py-7 text-white sm:py-10">
    <div className="mx-auto max-w-5xl">
      <nav className="mb-10 flex flex-wrap items-center justify-between gap-4"><Link href="/" className="flex items-center gap-3 font-semibold"><Image src="/logo.png" width={38} height={30} alt="" />MotoManager</Link><Link href="/#plan-vitalicio" className="flex items-center gap-2 text-sm text-slate-300"><ArrowLeft size={16} />Volver a los planes</Link></nav>
      <div className="grid items-start gap-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14">
        <section className="min-w-0"><Code2 className="h-10 w-10 text-blue-400" /><p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-blue-200">Código fuente + montaje</p><h1 className="mt-3 text-4xl font-semibold tracking-tight">MotoManager Vitalicio</h1><p className="mt-5 text-[clamp(1.9rem,7vw,2.8rem)] font-semibold tracking-tight">{LIFETIME_SOURCE_PRICE}<span className="ml-2 text-sm font-normal text-slate-400">COP</span></p><p className="mt-2 text-sm font-semibold text-orange-300">Pago único</p>
          <ul className="mt-7 space-y-3 text-sm leading-6 text-slate-200">{LIFETIME_SOURCE_PLAN.benefits.map(text => <li key={text} className="flex gap-3"><Check size={18} className="mt-1 shrink-0 text-blue-300" />{text}</li>)}</ul>
          <p className="mt-7 text-sm leading-7 text-slate-400">Después de confirmar el pago, coordinamos contigo la entrega del código fuente y el montaje de tu instalación desde cero.</p>
          <p className="mt-5 flex gap-2 text-xs leading-6 text-slate-400"><ShieldCheck className="mt-1 h-4 w-4 shrink-0" />El pago se realiza en Wompi. MotoManager recibe la confirmación y registra tu compra.</p>
        </section>
        <section aria-label={showReceipt ? 'Estado de la compra Vitalicio' : 'Datos para comprar Vitalicio'} className="min-w-0 rounded-3xl border border-white/15 bg-white/[0.035] p-5 sm:p-8">
          {error && <p role="alert" className="mb-5 rounded-xl border border-amber-300/30 bg-amber-300/5 p-4 text-sm leading-6 text-amber-100">{error}</p>}
          {showReceipt ? <div className="space-y-5">
            {paid ? <><CheckCircle2 className="h-11 w-11 text-emerald-400" /><h2 className="text-2xl font-semibold">Pago confirmado</h2><p className="text-sm leading-7 text-slate-300">Tu compra de MotoManager Vitalicio quedó registrada. El siguiente paso es coordinar la entrega del código y el montaje de tu instalación.</p><p className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4 text-sm text-emerald-200">Montaje por coordinar con el equipo de MotoManager.</p></> : <><Clock3 className="h-10 w-10 text-orange-300" /><h2 className="text-2xl font-semibold">{pending || !receipt ? 'Verifiquemos tu pago' : 'El pago no fue aprobado'}</h2><p className="text-sm leading-7 text-slate-300">{pending || !receipt ? 'Consultamos la confirmación directamente con Wompi. Si ya pagaste o tu transacción está pendiente, verifica el estado antes de intentar otro pago.' : 'Puedes revisar el comprobante de Wompi o iniciar un nuevo intento de compra.'}</p></>}
            <div className="rounded-xl border border-white/10 bg-black/15 p-4 text-sm"><p className="text-slate-400">Referencia de compra</p><p className="mt-1 break-all font-mono text-xs">{receipt?.reference || reference}</p>{receipt?.transactionId && <><p className="mt-3 text-slate-400">Transacción de Wompi</p><p className="mt-1 break-all font-mono text-xs">{receipt.transactionId}</p></>}<p className="mt-4 font-semibold">{receiptPrice} COP · pago único</p></div>
            {!paid && <button onClick={() => void refresh()} disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-3 text-sm font-semibold disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Volver a verificar</button>}
            {priceChanged && <Link href="/compra-vitalicio" className="block rounded-xl bg-blue-600 px-4 py-3 text-center text-sm font-semibold hover:bg-blue-500">Comprar al precio actual de {LIFETIME_SOURCE_PRICE} COP</Link>}
            {receipt?.status === 'CREATED' && !transactionId && resume && <button onClick={() => openWompiCheckout(resume)} className="min-h-12 w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold hover:bg-blue-500">Continuar en Wompi</button>}
            {receipt && !paid && !pending && <button onClick={() => { setRetry(true); setError(''); }} className="min-h-12 w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold hover:bg-blue-500">Intentar el pago de nuevo</button>}
            <a href={supportUrl} target="_blank" rel="noopener noreferrer" className="inline-flex text-sm font-semibold text-blue-300 underline underline-offset-4">{paid ? 'Coordinar mi montaje por WhatsApp' : 'Consultar mi compra con MotoManager'}</a>
          </div> : <form onSubmit={submit} className="space-y-5">
            <div><h2 className="text-2xl font-semibold">Completa tu compra</h2><p className="mt-3 text-sm leading-6 text-slate-400">Déjanos tus datos para registrar la compra y coordinar la entrega. No necesitas crear una cuenta.</p></div>
            <label className="block text-sm font-medium" htmlFor="lifetime-name">Nombre completo<input id="lifetime-name" name="name" required minLength={3} maxLength={100} autoComplete="name" value={buyer.name} onChange={e => setBuyer({ ...buyer, name: e.target.value })} className={fieldClass} /></label>
            <label className="block text-sm font-medium" htmlFor="lifetime-email">Correo de la compra<input id="lifetime-email" name="email" type="email" required maxLength={254} autoComplete="email" value={buyer.email} onChange={e => setBuyer({ ...buyer, email: e.target.value })} className={fieldClass} /><span className="mt-2 block text-xs font-normal leading-5 text-slate-400">Usa este mismo correo al pagar en Wompi.</span></label>
            <label className="block text-sm font-medium" htmlFor="lifetime-phone">Número de contacto<input id="lifetime-phone" name="phone" type="tel" required maxLength={30} autoComplete="tel" value={buyer.phone} onChange={e => setBuyer({ ...buyer, phone: e.target.value })} className={fieldClass} /></label>
            <label className="block text-sm font-medium" htmlFor="lifetime-company">Taller o empresa <span className="font-normal text-slate-400">(opcional)</span><input id="lifetime-company" name="organization" maxLength={160} autoComplete="organization" value={buyer.company} onChange={e => setBuyer({ ...buyer, company: e.target.value })} className={fieldClass} /></label>
            <label className="flex items-start gap-3 text-xs leading-6 text-slate-300"><input type="checkbox" required checked={buyer.privacy} onChange={e => setBuyer({ ...buyer, privacy: e.target.checked })} className="mt-1.5 h-4 w-4 shrink-0 accent-blue-500" /><span>Autorizo el uso de mis datos para gestionar esta compra y su montaje, según la <Link href="/privacidad" target="_blank" className="text-blue-300 underline">política de privacidad</Link>.</span></label>
            {!checkoutReady && <p role="status" className="text-sm leading-6 text-amber-200">El pago en línea no está disponible temporalmente. Intenta nuevamente en unos minutos.</p>}
            <button disabled={busy || !checkoutReady} type="submit" className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5 text-sm font-bold hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}{busy ? 'Preparando pago…' : `Pagar ${LIFETIME_SOURCE_PRICE} COP en Wompi`}</button>
          </form>}
        </section>
      </div>
    </div>
  </div>;
}
