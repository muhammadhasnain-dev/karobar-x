import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  Wallet,
  AlertTriangle,
  PackageX,
  ArrowRight,
  ClipboardList,
} from 'lucide-react';
import { api } from '../api/client';
import PageHeader from '../components/PageHeader';
import CountUp from '../components/CountUp';
import StatCard from '../components/StatCard';
import ProofOfAIStrip from '../components/ProofOfAIStrip';
import KhataIntegrityCard from '../components/KhataIntegrityCard';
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
        <div className="h-10 w-56 rounded-xl animate-shimmer border border-line" />
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <PageHeader
        title="Shop Dashboard"
        urdu="آج کا حساب"
        description={`Daily summary for ${health?.shop_name || 'Madina General Store'} in Asia/Karachi time.`}
      />

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {dashboard && (
        <>
          {/* Walnut & Gold Hero Card (clean subtle border treatment) */}
          <section className="rounded-3xl bg-walnut text-gold-soft overflow-hidden border border-gold/25 border-t-2 border-t-gold/60 shadow-sm">
            <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-gold-soft/75">
                  <span className="font-semibold text-gold">
                    Assalam-o-Alaikum, {health?.shop_name || 'Madina General Store'}
                  </span>
                  <span>·</span>
                  <span className="font-mono">{dashboard.today_date_karachi}</span>
                </div>

                <div>
                  <p className="text-xs uppercase tracking-wider font-semibold text-gold-soft/70">
                    Today&apos;s approved sales
                  </p>
                  <div className="mt-1 font-display text-4xl sm:text-5xl font-semibold text-white">
                    <CountUp value={dashboard.today_sales_paisa} />
                  </div>
                  <p className="mt-1.5 text-xs text-gold-soft/75">
                    {dashboard.today_approved_orders} approved order
                    {dashboard.today_approved_orders === 1 ? '' : 's'} today
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-3">
                {health?.ai && <ProofOfAIStrip healthAi={health.ai} />}
                <Link
                  to="/"
                  className="inline-flex items-center gap-2 rounded-xl bg-gold hover:brightness-105 text-walnut px-5 py-3 text-sm font-bold shadow-xs transition-all"
                >
                  <ClipboardList className="w-4 h-4" strokeWidth={2} />
                  <span>Open OrderPilot</span>
                </Link>
              </div>
            </div>
          </section>

          {/* Four Stat Cards with Quick Action Deep-Links */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Link to="/orders" className="block focus:outline-none">
              <StatCard
                label="Pending approvals"
                urdu="منظوری باقی"
                icon={Clock}
                tone="warn"
                value={dashboard.pending_approvals}
                hint="View in Order History →"
              />
            </Link>
            <Link to="/ledger" className="block focus:outline-none">
              <StatCard
                label="Total udhaar outstanding"
                urdu="کل ادھار"
                icon={Wallet}
                tone="brand"
                value={<CountUp value={dashboard.total_udhaar_paisa} />}
                hint="Open Udhaar Ledger →"
              />
            </Link>
            <Link to="/inventory?low_stock=true" className="block focus:outline-none">
              <StatCard
                label="Low stock"
                urdu="کم اسٹاک"
                icon={AlertTriangle}
                tone="warn"
                value={dashboard.low_stock_count}
                hint="Filter low stock items →"
              />
            </Link>
            <Link to="/inventory?low_stock=true" className="block focus:outline-none">
              <StatCard
                label="Out of stock"
                urdu="اسٹاک ختم"
                icon={PackageX}
                tone="danger"
                value={dashboard.out_of_stock_count}
                hint="Restock in Inventory →"
              />
            </Link>
          </section>

          {/* Top Debtors Khata Rows */}
          <section className="rounded-3xl bg-card border border-line overflow-hidden shadow-2xs">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold text-ink">
                  Top Udhaar Accounts
                </h3>
                <p className="text-xs text-ink-3">
                  Customers with the highest outstanding credit balances
                </p>
              </div>
              <Link
                to="/ledger"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
              >
                <span>Open Ledger</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {dashboard.top_debtors.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No outstanding udhaar"
                  urdu="کھاتہ صاف ہے"
                  description="All customer accounts are currently settled."
                />
              </div>
            ) : (
              <div className="divide-y divide-line">
                {dashboard.top_debtors.map((d) => {
                  const pct = Math.min(100, d.utilization_pct);
                  const barColor =
                    d.utilization_pct > 100
                      ? 'bg-danger'
                      : d.utilization_pct >= 80
                      ? 'bg-warn'
                      : 'bg-ok';
                  return (
                    <Link
                      key={d.customer_id}
                      to={`/ledger?customer=${d.customer_id}`}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-paper/60 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink">{d.customer_name}</p>
                        <p className="font-mono text-xs text-ink-3">
                          {d.phone || 'No phone on file'}
                        </p>
                      </div>

                      <div className="sm:w-72 space-y-1.5">
                        <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                          <span className="font-bold text-ink whitespace-nowrap">
                            {formatPkr(d.balance_paisa)}
                          </span>
                          <span className="text-ink-3 whitespace-nowrap">
                            {d.utilization_pct}% of {formatPkr(d.credit_limit_paisa)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-paper-2 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          {/* Sealed Khata Chain & Active AI Guardrails */}
          <KhataIntegrityCard />
        </>
      )}
    </div>
  );
}
