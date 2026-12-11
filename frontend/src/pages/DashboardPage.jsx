import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  TrendingUp,
  Clock,
  Wallet,
  AlertTriangle,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import ProofOfAIStrip from '../components/ProofOfAIStrip';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/UIPrimitives';
import { formatPkr } from '../utils/format';

export default function DashboardPage() {
  const [dashboard, setDashboard] = useState(null);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api.getDashboard(), api.getHealth()])
      .then(([dash, h]) => {
        if (!active) return;
        setDashboard(dash);
        setHealth(h);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-44 rounded-lg bg-[#EAE7DF] animate-pulse" />
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#18181B]">
            Shop Dashboard
          </h2>
          <p className="mt-1 text-sm text-[#57534E]">
            Live overview for {health?.shop_name || 'Demo General Store'} ({dashboard?.today_date_karachi || 'Today'}, Asia/Karachi).
          </p>
        </div>

        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] px-4 py-2.5 text-xs font-semibold transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Open AI Copilot</span>
        </Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {/* Proof-of-AI Strip from /health */}
      {health?.ai && <ProofOfAIStrip healthAi={health.ai} />}

      {dashboard && (
        <>
          {/* Stat Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-[#57534E]">
                <span>Today Approved Sales</span>
                <TrendingUp className="w-4 h-4 text-[#059669]" />
              </div>
              <p className="mt-2.5 text-2xl font-bold tabular-nums text-[#18181B]">
                {formatPkr(dashboard.today_sales_paisa)}
              </p>
              <p className="mt-1 text-xs text-[#78716C]">
                {dashboard.today_approved_orders} approved order
                {dashboard.today_approved_orders === 1 ? '' : 's'} today
              </p>
            </div>

            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-[#57534E]">
                <span>Pending Approvals</span>
                <Clock className="w-4 h-4 text-[#D97706]" />
              </div>
              <p className="mt-2.5 text-2xl font-bold tabular-nums text-[#18181B]">
                {dashboard.pending_approvals}
              </p>
              <p className="mt-1 text-xs text-[#78716C]">
                Awaiting owner verification
              </p>
            </div>

            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-[#57534E]">
                <span>Total Udhaar</span>
                <Wallet className="w-4 h-4 text-[#0F4C5C]" />
              </div>
              <p className="mt-2.5 text-2xl font-bold tabular-nums text-[#18181B]">
                {formatPkr(dashboard.total_udhaar_paisa)}
              </p>
              <p className="mt-1 text-xs text-[#78716C]">
                Across active credit accounts
              </p>
            </div>

            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-[#57534E]">
                <span>Stock Alerts</span>
                <AlertTriangle className="w-4 h-4 text-[#DC2626]" />
              </div>
              <p className="mt-2.5 text-2xl font-bold tabular-nums text-[#18181B]">
                {dashboard.low_stock_count} low · {dashboard.out_of_stock_count} out
              </p>
              <Link
                to="/inventory"
                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C5C] hover:underline"
              >
                <span>Check inventory</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </section>

          {/* Top Debtors List */}
          <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-[#EFECE6] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#18181B]">Top Udhaar Accounts</h3>
                <p className="text-xs text-[#78716C]">
                  Customers with the highest outstanding credit balances
                </p>
              </div>
              <Link
                to="/ledger"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C5C] hover:underline"
              >
                <span>Open Ledger</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {dashboard.top_debtors.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No outstanding udhaar"
                  description="All customer accounts are currently settled."
                />
              </div>
            ) : (
              <div className="divide-y divide-[#EFECE6]">
                {dashboard.top_debtors.map((d) => {
                  const pct = Math.min(100, d.utilization_pct);
                  const barColor =
                    d.utilization_pct > 100
                      ? 'bg-[#DC2626]'
                      : d.utilization_pct >= 80
                      ? 'bg-[#D97706]'
                      : 'bg-[#059669]';
                  return (
                    <div
                      key={d.customer_id}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF9F6] transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#18181B]">{d.customer_name}</p>
                        <p className="text-xs text-[#78716C]">{d.phone || 'No phone on file'}</p>
                      </div>

                      <div className="sm:w-64 space-y-1.5">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-bold text-[#18181B]">
                            {formatPkr(d.balance_paisa)}
                          </span>
                          <span className="text-[#78716C]">
                            {d.utilization_pct}% of {formatPkr(d.credit_limit_paisa)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#EFECE6] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
