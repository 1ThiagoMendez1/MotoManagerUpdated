import { ArrowUpRight, Check, Code2, Infinity as InfinityIcon } from 'lucide-react';
import Link from 'next/link';
import { LIFETIME_SOURCE_PLAN, LIFETIME_SOURCE_PRICE } from '@/lib/constants/lifetime-source-plan';

export function LifetimeSourcePlan() {
  return (
    <article id="plan-vitalicio" data-plan={LIFETIME_SOURCE_PLAN.id} aria-labelledby="lifetime-plan-title" className="mt-12 grid min-w-0 gap-8 rounded-[26px] border border-blue-300/35 bg-gradient-to-br from-blue-500/10 via-white/[0.04] to-transparent p-6 sm:p-9 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-12">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-blue-300/25 bg-blue-400/10 text-blue-300"><Code2 className="h-6 w-6" aria-hidden="true" /></span>
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-blue-200">Código fuente + montaje</span>
        </div>
        <h3 id="lifetime-plan-title" className="mt-5 flex flex-wrap items-center gap-3 text-3xl font-semibold tracking-tight text-white">{LIFETIME_SOURCE_PLAN.name}<InfinityIcon className="h-8 w-8 text-[#ffb45a]" aria-hidden="true" /></h3>
        <p className="mt-4 max-w-xl text-base leading-7 text-slate-300">Tu propia instalación de MotoManager, con el código fuente completo y un montaje independiente desde cero.</p>
        <ul className="mt-6 grid gap-3 text-sm leading-6 text-slate-200 sm:grid-cols-2 lg:grid-cols-1">
          {LIFETIME_SOURCE_PLAN.benefits.map(benefit => <li key={benefit} className="flex items-start gap-2.5"><Check className="mt-1 h-4 w-4 shrink-0 text-blue-300" aria-hidden="true" /><span>{benefit}</span></li>)}
        </ul>
      </div>
      <div className="flex min-w-0 flex-col justify-center rounded-2xl border border-white/10 bg-white/[0.035] p-5 sm:p-7">
        <p className="text-sm font-semibold text-[#ffbd81]">Pago único</p>
        <p className="mt-3 text-[clamp(1.8rem,7vw,2.85rem)] font-semibold leading-tight tracking-tight text-white">{LIFETIME_SOURCE_PRICE}</p>
        <p className="mt-2 text-sm text-slate-400">Pesos colombianos · COP</p>
        <p className="mt-5 text-sm leading-6 text-slate-300">Compra del código fuente y montaje de tu plataforma. Coordinamos contigo la entrega y los detalles de la instalación.</p>
        <Link href="/compra-vitalicio" data-analytics-id="plan_lifetime_source" className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5 text-center text-sm font-bold text-white transition hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-300">Comprar plan Vitalicio<ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" /></Link>
        <p className="mt-3 text-center text-xs leading-5 text-slate-400">Pago único y seguro a través de Wompi.</p>
      </div>
    </article>
  );
}
