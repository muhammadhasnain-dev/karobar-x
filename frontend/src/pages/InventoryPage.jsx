import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Plus, Pencil, X, Filter } from 'lucide-react';
import { api } from '../api/client';
import PageHeader from '../components/PageHeader';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/UIPrimitives';
import {
  formatMilli,
  formatPkr,
  quantityToMilli,
  rupeesInputToPaisa,
} from '../utils/format';

const STATUS_BADGE = {
  in_stock: {
    label: 'In Stock',
    cls: 'bg-ok-soft text-ok border-ok-line',
    bar: 'bg-ok',
  },
  low_stock: {
    label: 'Low Stock',
    cls: 'bg-warn-soft text-warn border-warn-line',
    bar: 'bg-warn',
  },
  out_of_stock: {
    label: 'Out of Stock',
    cls: 'bg-danger-soft text-danger border-danger-line',
    bar: 'bg-danger',
  },
};

const EMPTY_FORM = {
  name: '',
  variant: '',
  unit: 'kg',
  priceRupees: '',
  stockQty: '',
  lowStockQty: '5',
  aliasesText: '',
};

export default function InventoryPage() {
  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(
    () => searchParams.get('low_stock') === 'true'
  );

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  async function loadProducts(currentSearch = search, currentLowOnly = lowStockOnly) {
    setLoading(true);
    setError('');
    try {
      const data = await api.getProducts({
        search: currentSearch.trim() || undefined,
        low_stock_only: currentLowOnly ? 'true' : undefined,
      });
      setProducts(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      loadProducts(search, lowStockOnly);
    }, 180);
    return () => clearTimeout(timer);
  }, [search, lowStockOnly]);

  function openAddModal() {
    setEditingProduct(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEditModal(product) {
    setEditingProduct(product);
    setForm({
      name: product.name,
      variant: product.variant || '',
      unit: product.unit,
      priceRupees: String(product.price_paisa / 100),
      stockQty: formatMilli(product.stock_milli),
      lowStockQty: formatMilli(product.low_stock_threshold_milli),
      aliasesText: (product.aliases || []).join(', '),
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const aliases = form.aliasesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      name: form.name.trim(),
      variant: form.variant.trim() || null,
      unit: form.unit.trim(),
      price_paisa: rupeesInputToPaisa(form.priceRupees),
      stock_milli: quantityToMilli(form.stockQty || 0),
      low_stock_threshold_milli: quantityToMilli(form.lowStockQty || 0),
      aliases,
    };

    try {
      if (editingProduct) {
        await api.updateProduct(editingProduct.id, payload);
      } else {
        await api.createProduct(payload);
      }
      setModalOpen(false);
      await loadProducts(search, lowStockOnly);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function stockBarPct(product) {
    const denom = Math.max(1, (product.low_stock_threshold_milli || 5000) * 3);
    return Math.max(0, Math.min(100, Math.round((product.stock_milli / denom) * 100)));
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <PageHeader
        title="Inventory"
        urdu="اسٹاک"
        description="Authoritative PKR prices, stock levels, and Roman Urdu aliases for AI matching."
        actions={
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand hover:bg-brand-dark text-white px-4 py-2.5 text-xs font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Product</span>
          </button>
        }
      />

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name, variant, or Roman Urdu alias (e.g. cheeni, atta)..."
            className="w-full rounded-xl border border-line bg-card pl-10 pr-4 py-2.5 text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:border-brand"
          />
        </div>
        <button
          type="button"
          onClick={() => setLowStockOnly((v) => !v)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors ${
            lowStockOnly
              ? 'border-warn-line bg-warn-soft text-warn'
              : 'border-line bg-card text-ink-2 hover:bg-paper-2'
          }`}
        >
          <Filter className="w-3.5 h-3.5" />
          <span>Low & Out of Stock Only</span>
        </button>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : products.length === 0 ? (
        <EmptyState
          title="No products matched"
          urdu="کوئی سامان نہیں ملا"
          description="Try clearing your search filter or add a new product to the catalog."
        />
      ) : (
        <>
          {/* Mobile Card List (below md) */}
          <div className="md:hidden space-y-3">
            {products.map((p) => {
              const badge = STATUS_BADGE[p.stock_status] || STATUS_BADGE.in_stock;
              return (
                <div
                  key={p.id}
                  className="rounded-2xl bg-card border border-line p-4 space-y-3 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink">{p.name}</p>
                      {p.variant && <p className="text-xs text-ink-3">{p.variant}</p>}
                    </div>
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-sm font-mono tabular-nums">
                    <span className="font-bold text-ink">
                      {formatPkr(p.price_paisa)}/{p.unit}
                    </span>
                    <span className="text-ink-2">
                      Stock: {formatMilli(p.stock_milli)} {p.unit}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="flex-1 h-1.5 rounded-full bg-paper-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${badge.bar}`}
                        style={{ width: `${stockBarPct(p)}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper hover:bg-paper-2 px-3 py-1.5 text-xs font-semibold text-ink"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (md and up) */}
          <div className="hidden md:block rounded-3xl bg-card border border-line overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-paper-2 text-[11px] font-semibold uppercase tracking-wide text-ink-2">
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Stock</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 hidden lg:table-cell">Aliases</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {products.map((p) => {
                    const badge = STATUS_BADGE[p.stock_status] || STATUS_BADGE.in_stock;
                    return (
                      <tr key={p.id} className="hover:bg-paper/60 transition-colors">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-ink">{p.name}</p>
                          {p.variant && <p className="text-xs text-ink-3">{p.variant}</p>}
                        </td>
                        <td className="px-4 py-3.5 font-mono tabular-nums font-semibold text-ink">
                          {formatPkr(p.price_paisa)}
                          <span className="text-xs font-normal text-ink-3">/{p.unit}</span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="w-32 space-y-1">
                            <p className="font-mono text-xs tabular-nums font-semibold text-ink">
                              {formatMilli(p.stock_milli)} {p.unit}
                            </p>
                            <div className="h-1.5 rounded-full bg-paper-2 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${badge.bar}`}
                                style={{ width: `${stockBarPct(p)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 hidden lg:table-cell text-xs text-ink-3 max-w-xs truncate">
                          {(p.aliases || []).join(', ') || '-'}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper hover:bg-paper-2 px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Add / Edit Product Dialog */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-walnut/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-card border border-line p-5 shadow-xl animate-fade-up">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <h3 className="font-display text-lg font-semibold text-ink">
                {editingProduct ? `Edit ${editingProduct.name}` : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-paper-2 text-ink-2"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-2 mb-1">
                    Product Name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-2 mb-1">
                    Variant (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.variant}
                    onChange={(e) => setForm({ ...form, variant: e.target.value })}
                    className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-2 mb-1">Unit</label>
                  <input
                    type="text"
                    required
                    placeholder="kg, pack, liter"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-2 mb-1">
                    Price (Rs)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.5"
                    value={form.priceRupees}
                    onChange={(e) => setForm({ ...form, priceRupees: e.target.value })}
                    className="w-full rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-2 mb-1">Stock</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.25"
                    value={form.stockQty}
                    onChange={(e) => setForm({ ...form, stockQty: e.target.value })}
                    className="w-full rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-2 mb-1">
                    Low Alert
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.25"
                    value={form.lowStockQty}
                    onChange={(e) => setForm({ ...form, lowStockQty: e.target.value })}
                    className="w-full rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-2 mb-1">
                  Aliases (comma-separated, e.g. cheeni, chini)
                </label>
                <input
                  type="text"
                  value={form.aliasesText}
                  onChange={(e) => setForm({ ...form, aliasesText: e.target.value })}
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-2"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-brand hover:bg-brand-dark text-white px-5 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
