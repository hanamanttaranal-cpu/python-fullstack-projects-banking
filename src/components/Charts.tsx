import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';

interface MonthlyChartProps {
  series: Array<{ month: string; depositsCents: number; spendingCents: number }>;
  darkMode: boolean;
}

export function MonthlyCashflowChart({ series, darkMode }: MonthlyChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
    }

    const labels = series.map((s) => s.month);
    const deposits = series.map((s) => Number((s.depositsCents / 100).toFixed(2)));
    const spending = series.map((s) => Number((s.spendingCents / 100).toFixed(2)));

    const gridColor = darkMode ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';
    const textColor = darkMode ? '#94a3b8' : '#475569';

    chartRef.current = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Deposits ($)',
            data: deposits,
            backgroundColor: darkMode ? '#10b981' : '#0f766e',
            borderRadius: 4,
            barPercentage: 0.68,
          },
          {
            label: 'Withdrawals & Outgoing ($)',
            data: spending,
            backgroundColor: darkMode ? '#64748b' : '#0f172a',
            borderRadius: 4,
            barPercentage: 0.68,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              color: textColor,
              boxWidth: 10,
              boxHeight: 10,
              font: { family: 'DM Sans, sans-serif', size: 12 },
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const val = Number(ctx.raw ?? 0);
                return `${ctx.dataset.label}: $${val.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: textColor, font: { family: 'JetBrains Mono, monospace', size: 11 } },
          },
          y: {
            beginAtZero: true,
            grid: { color: gridColor },
            ticks: {
              color: textColor,
              font: { family: 'JetBrains Mono, monospace', size: 11 },
              callback: (v) => `$${Number(v).toLocaleString()}`,
            },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [series, darkMode]);

  return (
    <div className="h-64 w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}

interface CategoryChartProps {
  categories: Array<{ category: string; amountCents: number }>;
  darkMode: boolean;
}

const CHART_PALETTE = [
  '#0f172a',
  '#0f766e',
  '#334155',
  '#d97706',
  '#0284c7',
  '#64748b',
  '#475569',
];

export function CategorySpendChart({ categories, darkMode }: CategoryChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
    }

    const top = categories.slice(0, 6);
    const labels = top.map((c) => c.category);
    const values = top.map((c) => Number((c.amountCents / 100).toFixed(2)));
    const borderColor = darkMode ? '#0f172a' : '#ffffff';

    chartRef.current = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: darkMode
              ? ['#14b8a6', '#38bdf8', '#f59e0b', '#94a3b8', '#64748b', '#475569']
              : CHART_PALETTE,
            borderColor,
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: {
            display: false,
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const val = Number(ctx.raw ?? 0);
                return `${ctx.label}: $${val.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
              },
            },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [categories, darkMode]);

  if (categories.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No outgoing category activity recorded yet.
      </div>
    );
  }

  return (
    <div className="h-48 w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}
