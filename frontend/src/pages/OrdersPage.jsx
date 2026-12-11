import { useEffect, useState } from 'react';
import { Printer, ReceiptText, CheckCircle2, Clock } from 'lucide-react';
import { api } from '../api/client';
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
      if (data.length > 0 && !selectedOrder) {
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
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#18181B]">
            Order History
          </h2>
          <p className="mt-1 text-sm text-[#57534E]">
            Review approved and pending orders, payment status, and printable invoices.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[#EFECE6] p-1 text-xs font-semibold">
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
                  ? 'bg-[#FFFFFF] text-[#18181B] shadow-2xs'
                  : 'text-[#57534E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : orders.length === 0 ? (
        <EmptyState
          title="No orders found"
          description="Approve an order from the AI Order Copilot to see it listed here."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Orders List */}
          <div className="no-print lg:col-span-5 rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-[#EFECE6] bg-[#FAF9F6] text-xs font-bold uppercase tracking-wide text-[#57534E]">
              Orders ({orders.length})
            </div>
            <div className="divide-y divide-[#EFECE6] max-h-[620px] overflow-y-auto">
              {orders.map((order) => {
                const isSelected = selectedOrder?.id === order.id;
                const isApproved = order.status === 'approved';
                const isVerifiedPaid = order.payment_status === 'verified';
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => openInvoice(order.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      isSelected ? 'bg-[#F1EFE9]' : 'hover:bg-[#FAF9F6]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#18181B]">
                        Order #{order.id} · {order.customer_name}
                      </span>
                      <span className="text-sm font-bold tabular-nums text-[#18181B]">
                        {formatPkr(order.total_paisa)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                          isApproved
                            ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                            : 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]'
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
                            ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                            : 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]'
                        }`}
                      >
                        {isVerifiedPaid ? 'Verified Paid' : 'Promised (Unverified)'}
                      </span>
                    </div>

                    <p className="mt-1.5 text-[11px] text-[#78716C]">
                      {formatDateTime(order.created_at)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Printable Invoice View */}
          <div className="lg:col-span-7">
            {loadingInvoice || !selectedOrder ? (
              <LoadingSkeleton rows={4} />
            ) : (
              <article className="print-surface rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-6 shadow-xs space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#EFECE6]">
                  <div>
                    <div className="flex items-center gap-2 text-[#0F4C5C]">
                      <ReceiptText className="w-5 h-5" />
                      <span className="text-xs font-bold uppercase tracking-wider">
                        Invoice · Demo General Store
                      </span>
                    </div>
                    <h3 className="mt-1 text-xl font-bold text-[#18181B]">
                      Order #{selectedOrder.id}
                    </h3>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Customer: <strong className="text-[#18181B]">{selectedOrder.customer_name}</strong>
                    </p>
                    <p className="text-xs text-[#78716C]">
                      Date: {formatDateTime(selectedOrder.approved_at || selectedOrder.created_at)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="no-print inline-flex items-center gap-1.5 rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] hover:bg-[#F1EFE9] px-3.5 py-2 text-xs font-semibold text-[#18181B] transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Invoice</span>
                  </button>
                </div>

                {/* Line Items Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#EFECE6] text-[11px] font-semibold uppercase tracking-wide text-[#78716C]">
                        <th className="py-2">Item</th>
                        <th className="py-2">Qty</th>
                        <th className="py-2 text-right">Rate</th>
                        <th className="py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE6]">
                      {selectedOrder.items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-3">
                            <p className="font-semibold text-[#18181B]">{item.product_name}</p>
                            {item.variant && (
                              <p className="text-xs text-[#78716C]">{item.variant}</p>
                            )}
                          </td>
                          <td className="py-3 tabular-nums text-[#44403C]">
                            {formatMilli(item.quantity_milli)} {item.unit}
                          </td>
                          <td className="py-3 text-right tabular-nums text-[#44403C]">
                            {formatPkr(item.unit_price_paisa)}
                          </td>
                          <td className="py-3 text-right tabular-nums font-semibold text-[#18181B]">
                            {formatPkr(item.line_total_paisa)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Totals Breakdown */}
                <div className="pt-4 border-t border-[#EFECE6] space-y-2 text-sm tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#57534E]">Order Total</span>
                    <span className="font-bold text-[#18181B]">
                      {formatPkr(selectedOrder.total_paisa)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#57534E]">Verified Paid</span>
                    <span className="font-semibold text-[#059669]">
                      {formatPkr(selectedOrder.verified_paid_paisa)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#57534E]">Unpaid / Added to Udhaar</span>
                    <span className="font-semibold text-[#92400E]">
                      {formatPkr(selectedOrder.unpaid_paisa)}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] text-[#78716C] pt-2 border-t border-[#EFECE6]">
                  Generated by Karobar X · Sample/Synthetic Business Data
                </p>
              </article>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
