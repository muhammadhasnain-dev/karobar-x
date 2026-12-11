import { useEffect, useState } from 'react';
import { Printer, CheckCircle2, Clock } from 'lucide-react';
import { api } from '../api/client';
import PageHeader from '../components/PageHeader';
import Receipt from '../components/Receipt';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/UIPrimitives';
import { formatDateTime, formatMilli, formatPkr } from '../utils/format';

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingInvoice, setLoadingInvoice] = useState(false);
  const [error, setError] = useState('');

  async function loadOrders(status = statusFilter) {
    setLoading(true);
    setError('');
    try {
      const data = await api.getOrders({ status: status || undefined });
      setOrders(data);
      if (data.length === 0) {
        setSelectedOrder(null);
      } else if (!selectedOrder || !data.some((o) => o.id === selectedOrder.id)) {
        await openInvoice(data[0].id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function openInvoice(orderId) {
    setLoadingInvoice(true);
    setError('');
    try {
      const detail = await api.getOrder(orderId);
      setSelectedOrder(detail);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingInvoice(false);
    }
  }

  useEffect(() => {
    loadOrders(statusFilter);
  }, [statusFilter]);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="no-print">
        <PageHeader
          title="Order History"
          urdu="آرڈرز"
          description="Review approved and pending orders, payment status, and printable invoices."
          actions={
            <div className="inline-flex rounded-xl bg-paper-2 border border-line p-1 text-xs font-semibold">
              {[
                { value: '', label: 'All' },
                { value: 'approved', label: 'Approved' },
                { value: 'pending_approval', label: 'Pending Approval' },
              ].map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setStatusFilter(tab.value)}
                  className={`px-3 py-1.5 rounded-lg transition-colors ${
                    statusFilter === tab.value
                      ? 'bg-card text-ink shadow-2xs'
                      : 'text-ink-2'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          }
        />
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : orders.length === 0 ? (
        <EmptyState
          title="No orders found"
          urdu="کوئی آرڈر نہیں"
          description="Approve an order from OrderPilot to see it listed here."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Orders List */}
          <div className="no-print lg:col-span-5 rounded-3xl bg-card border border-line overflow-hidden shadow-2xs">
            <div className="px-4 py-3 border-b border-line bg-paper-2 text-xs font-bold uppercase tracking-wide text-ink-2">
              Orders ({orders.length})
            </div>
            <div className="divide-y divide-line max-h-[620px] overflow-y-auto">
              {orders.map((order) => {
                const isSelected = selectedOrder?.id === order.id;
                const isApproved = order.status === 'approved';
                const isVerifiedPaid = order.payment_status === 'verified';
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => openInvoice(order.id)}
                    className={`relative w-full text-left px-4 py-3.5 transition-colors ${
                      isSelected
                        ? 'bg-paper before:content-[""] before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r before:bg-gold'
                        : 'hover:bg-paper/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink">
                        Order #{order.id} · {order.customer_name}
                      </span>
                      <span className="font-mono text-sm font-bold tabular-nums text-ink">
                        {formatPkr(order.total_paisa)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                          isApproved
                            ? 'bg-ok-soft text-ok border-ok-line'
                            : 'bg-warn-soft text-warn border-warn-line'
                        }`}
                      >
                        {isApproved ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {isApproved ? 'Approved' : 'Pending Approval'}
                      </span>

                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                          isVerifiedPaid
                            ? 'bg-ok-soft text-ok border-ok-line'
                            : 'bg-warn-soft text-warn border-warn-line'
                        }`}
                      >
                        {isVerifiedPaid ? 'Verified Paid' : 'Promised (Unverified)'}
                      </span>
                    </div>

                    <p className="mt-1.5 font-mono text-[11px] text-ink-3">
                      {formatDateTime(order.created_at)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Printable Parchi Invoice View */}
          <div className="lg:col-span-7 print-surface space-y-3">
            {loadingInvoice || !selectedOrder ? (
              <LoadingSkeleton rows={4} />
            ) : (
              <>
                <div className="no-print flex justify-end">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-card hover:bg-paper-2 px-4 py-2 text-xs font-semibold text-ink transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5 text-brand" />
                    <span>Print Invoice</span>
                  </button>
                </div>

                <Receipt
                  title="Invoice"
                  subtitle={`Order #${selectedOrder.id} · ${formatDateTime(
                    selectedOrder.approved_at || selectedOrder.created_at
                  )}`}
                  customerName={selectedOrder.customer_name}
                  stamp={selectedOrder.status === 'approved'}
                  footer={
                    <div className="space-y-2 font-mono text-xs tabular-nums">
                      <div className="flex justify-between">
                        <span className="text-ink-2">Order Total</span>
                        <span className="font-bold text-ink">
                          {formatPkr(selectedOrder.total_paisa)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-ink-2">Verified Paid</span>
                        <span className="font-bold text-ok">
                          {formatPkr(selectedOrder.verified_paid_paisa)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-ink-2">Unpaid / Added to Udhaar</span>
                        <span className="font-bold text-warn">
                          {formatPkr(selectedOrder.unpaid_paisa)}
                        </span>
                      </div>
                      <p className="font-sans text-[11px] text-ink-3 pt-2 border-t border-dashed border-line">
                        Generated by Karobar X · Madina General Store
                      </p>
                    </div>
                  }
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-dashed border-line text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                          <th className="py-2">Item</th>
                          <th className="py-2">Qty</th>
                          <th className="py-2 text-right">Rate</th>
                          <th className="py-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-dashed divide-line">
                        {selectedOrder.items.map((item) => (
                          <tr key={item.id}>
                            <td className="py-3">
                              <p className="font-semibold text-ink">{item.product_name}</p>
                              {item.variant && (
                                <p className="text-xs text-ink-3">{item.variant}</p>
                              )}
                            </td>
                            <td className="py-3 font-mono text-xs tabular-nums text-ink-2">
                              {formatMilli(item.quantity_milli)} {item.unit}
                            </td>
                            <td className="py-3 text-right font-mono text-xs tabular-nums text-ink-2">
                              {formatPkr(item.unit_price_paisa)}
                            </td>
                            <td className="py-3 text-right font-mono font-bold tabular-nums text-ink">
                              {formatPkr(item.line_total_paisa)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Receipt>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
