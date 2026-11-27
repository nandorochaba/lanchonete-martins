import { Check, Lock, Star } from 'lucide-react';
import type { PlanFeatureItem } from '../schemas/subscriptionSchema';

interface PlanBenefitsCardProps {
  features: PlanFeatureItem[];
}

export function PlanBenefitsCard({ features }: PlanBenefitsCardProps) {
  return (
    <section
      aria-label="Benefícios do seu plano"
      className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#262626] bg-[#161616] p-5 shadow-lg shadow-black/30 sm:p-6"
    >
      {/* Elementos gráficos amarelos nas extremidades (pinceladas diagonais Martins) */}
      <svg
        viewBox="0 0 180 90"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute -right-2 -top-2 z-[2] h-24 w-44 opacity-95"
      >
        <path
          d="M42 0L180 0L180 42L122 18L165 56L138 64L52 12Z"
          fill="#FFC800"
        />
        <path
          d="M78 0L180 28L180 48L66 8Z"
          fill="#F4B900"
          fillOpacity="0.65"
        />
      </svg>

      <svg
        viewBox="0 0 180 80"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-2 -right-2 z-[2] h-20 w-44 opacity-95"
      >
        <path
          d="M48 80L180 24L180 80H48Z"
          fill="#FFC800"
        />
        <path
          d="M16 80L158 46L180 62L92 80H16Z"
          fill="#F4B900"
          fillOpacity="0.65"
        />
      </svg>

      {/* Imagem oficial do hambúrguer + batatas na lateral direita */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-[1] hidden w-[46%] overflow-hidden sm:block"
      >
        <img
          src="/images/products/hamburguer-duplo.webp"
          alt=""
          loading="lazy"
          className="h-full w-full scale-105 object-cover object-left"
        />
        {/* Gradiente suave mesclando a lateral esquerda da foto ao fundo do card */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#161616] via-[#161616]/55 to-transparent" />
        <div className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-[#161616]/70 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#161616]/70 to-transparent" />
      </div>

      {/* Conteúdo principal à esquerda */}
      <div className="relative z-10 sm:max-w-[60%]">
        <div className="flex items-center gap-2.5">
          <Star className="h-5 w-5 shrink-0 fill-[#FFC800] text-[#FFC800]" />
          <h2 className="font-display text-lg font-extrabold tracking-tight text-white sm:text-xl">
            Benefícios do seu plano
          </h2>
        </div>

        <ul className="mt-5 space-y-3.5">
          {features.map((feat) => (
            <li key={feat.key} className="flex items-start gap-3 text-sm">
              {feat.included ? (
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FFC800] text-[#080808]">
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </span>
              ) : (
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#383838] bg-[#202020] text-[#7A7A7A]">
                  <Lock className="h-3 w-3" />
                </span>
              )}
              <div className="min-w-0">
                <span
                  className={
                    feat.included
                      ? 'font-medium text-[#F0F0F0]'
                      : 'font-medium text-[#7A7A7A] line-through'
                  }
                >
                  {feat.label}
                </span>
                {!feat.included && (
                  <span className="ml-2 inline-block rounded-md bg-[#222222] px-1.5 py-0.5 text-[10px] font-semibold text-[#A5A5A5]">
                    Não incluso
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      {/* Prévia compacta do hambúrguer oficial no mobile */}
      <div className="relative z-10 mt-5 overflow-hidden rounded-xl border border-[#2A2A2A] sm:hidden">
        <img
          src="/images/products/hamburguer-duplo.webp"
          alt="Hambúrguer artesanal Lanchonete Martins"
          loading="lazy"
          className="h-32 w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#161616]/80 via-transparent to-transparent" />
      </div>
    </section>
  );
}
