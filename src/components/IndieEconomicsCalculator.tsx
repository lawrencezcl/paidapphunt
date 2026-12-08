import { Calculator } from 'lucide-react';
import { useMemo, useState } from 'react';
import { COPY, type Locale } from '../lib/i18n';
import { computeIndieBreakEven } from '../lib/radar';

interface IndieEconomicsCalculatorProps {
  locale: Locale;
  defaultPriceUsd: number;
  appName: string;
}

const TARGET_PRESETS = [1000, 3000, 5000, 10000] as const;

export function IndieEconomicsCalculator({
  locale,
  defaultPriceUsd,
  appName,
}: IndieEconomicsCalculatorProps) {
  const t = COPY[locale];
  const initialPrice = defaultPriceUsd >= 1.99 ? Number(defaultPriceUsd.toFixed(2)) : 6.99;

  const [priceUsd, setPriceUsd] = useState<number>(initialPrice);
  const [targetMonthlyNet, setTargetMonthlyNet] = useState<number>(3000);
  const [appleFeeRate, setAppleFeeRate] = useState<number>(0.15);

  const metrics = useMemo(
    () =>
      computeIndieBreakEven({
        priceUsd,
        targetMonthlyNetUsd: targetMonthlyNet,
        appleFeeRate,
      }),
    [priceUsd, targetMonthlyNet, appleFeeRate],
  );

  return (
    <section
      aria-label="Indie hijack unit economics calculator"
      className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-sm font-bold text-slate-950 dark:text-white">
            {t.calculatorTitle}
          </h2>
        </div>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t.calculatorSubtitle}
        </p>
      </div>

      {/* Planned Price + Apple Fee Program */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="calc-price-usd"
            className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
          >
            Your Price (USD)
          </label>
          <div className="relative mt-1">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400">
              $
            </span>
            <input
              id="calc-price-usd"
              type="number"
              min={0.99}
              max={199.99}
              step={0.5}
              value={priceUsd}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed)) setPriceUsd(parsed);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-6 pr-2.5 font-mono text-xs font-semibold tabular-nums text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
        </div>

        <div>
          <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
            Apple Fee Tier
          </span>
          <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-950">
            <button
              type="button"
              aria-pressed={appleFeeRate === 0.15}
              onClick={() => setAppleFeeRate(0.15)}
              className={`rounded-md py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                appleFeeRate === 0.15
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              15% SBP
            </button>
            <button
              type="button"
              aria-pressed={appleFeeRate === 0.3}
              onClick={() => setAppleFeeRate(0.3)}
              className={`rounded-md py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                appleFeeRate === 0.3
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              30% Std
            </button>
          </div>
        </div>
      </div>

      {/* Monthly Net Target Presets */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-slate-600 dark:text-slate-400">
            Target Monthly Net
          </span>
          <span className="font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">
            ${targetMonthlyNet.toLocaleString()}/mo
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {TARGET_PRESETS.map((amount) => {
            const active = targetMonthlyNet === amount;
            return (
              <button
                key={amount}
                type="button"
                aria-pressed={active}
                onClick={() => setTargetMonthlyNet(amount)}
                className={`rounded-lg border py-1.5 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                }`}
              >
                ${amount / 1000}k
              </button>
            );
          })}
        </div>
      </div>

      {/* Computed Output Grid */}
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-center dark:border-slate-800 dark:bg-slate-800">
        <div className="bg-slate-50 px-2 py-2.5 dark:bg-slate-950">
          <dt className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Net / Sale
          </dt>
          <dd className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-white">
            ${metrics.netPerSaleUsd.toFixed(2)}
          </dd>
        </div>
        <div className="bg-slate-50 px-2 py-2.5 dark:bg-slate-950">
          <dt className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Buyers / Day
          </dt>
          <dd
            data-testid="calc-daily-buyers"
            className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400"
          >
            {metrics.dailyBuyersNeeded}
          </dd>
        </div>
        <div className="bg-slate-50 px-2 py-2.5 dark:bg-slate-950">
          <dt className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Buyers / Mo
          </dt>
          <dd
            data-testid="calc-monthly-buyers"
            className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-white"
          >
            {metrics.monthlyBuyersNeeded.toLocaleString()}
          </dd>
        </div>
      </dl>

      <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        Shipping a focused rival to <span className="font-medium text-slate-700 dark:text-slate-300">{appName}</span> only requires{' '}
        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
          ~{Math.max(1, Math.ceil(metrics.dailyBuyersNeeded))} paid installs/day
        </span>{' '}
        to clear ${targetMonthlyNet.toLocaleString()}/mo net.
      </p>
    </section>
  );
}
