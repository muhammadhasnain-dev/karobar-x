import { useEffect, useState } from 'react';
import { Search, Plus, Pencil, X, Filter } from 'lucide-react';
import { api } from '../api/client';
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
    cls: 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]',
  },
  low_stock: {
    label: 'Low Stock',
    cls: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
  },
  out_of_stock: {
    label: 'Out of Stock',
    cls: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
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
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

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

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#18181B]">Inventory</h2>
          <p className="mt-1 text-sm text-[#57534E]">
            Authoritative PKR prices, stock levels, and Roman Urdu aliases for AI matching.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] px-4 py-2.5 text-xs font-semibold transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name, variant, or Roman Urdu alias (e.g. cheeni, atta)..."
            className="w-full rounded-xl border border-[#E6E4DD] bg-[#FFFFFF] pl-10 pr-4 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#0F4C5C]"
          />
        </div>
        <button
          type="button"
          onClick={() => setLowStockOnly((v) => !v)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors ${
            lowStockOnly
              ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
              : 'border-[#E6E4DD] bg-[#FFFFFF] text-[#44403C] hover:bg-[#F1EFE9]'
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
          description="Try clearing your search filter or add a new product to the catalog."
        />
      ) : (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EFECE6] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wide text-[#78716C]">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 hidden lg:table-cell">Aliases</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] text-sm">
                {products.map((p) => {
                  const badge = STATUS_BADGE[p.stock_status] || STATUS_BADGE.in_stock;
                  return (
                    <tr key={p.id} className="hover:bg-[#FAF9F6] transition-colors">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[#18181B]">{p.name}</p>
                        {p.variant && (
                          <p className="text-xs text-[#78716C]">{p.variant}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 tabular-nums font-semibold text-[#18181B]">
                        {formatPkr(p.price_paisa)}
                        <span className="text-xs font-normal text-[#78716C]">/{p.unit}</span>
                      </td>
                      <td className="px-4 py-3.5 tabular-nums font-medium text-[#18181B]">
                        {formatMilli(p.stock_milli)} {p.unit}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 hidden lg:table-cell text-xs text-[#78716C] max-w-xs truncate">
                        {(p.aliases || []).join(', ') || '-'}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E6E4DD] bg-[#FAF9F6] hover:bg-[#F1EFE9] px-2.5 py-1.5 text-xs font-semibold text-[#18181B] transition-colors"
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
      )}

      {/* Add / Edit Product Dialog */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#18181B]/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-5 shadow-xl animate-fade-up">
            <div className="flex items-center justify-between pb-3 border-b border-[#EFECE6]">
              <h3 className="text-base font-bold text-[#18181B]">
                {editingProduct ? `Edit ${editingProduct.name}` : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#F1EFE9] text-[#57534E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">
                    Product Name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">
                    Variant (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.variant}
                    onChange={(e) => setForm({ ...form, variant: e.target.value })}
                    className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">Unit</label>
                  <input
                    type="text"
                    required
                    placeholder="kg, pack, liter"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">
                    Price (Rs)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.5"
                    value={form.priceRupees}
                    onChange={(e) => setForm({ ...form, priceRupees: e.target.value })}
                    className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">Stock</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.25"
                    value={form.stockQty}
                    onChange={(e) => setForm({ ...form, stockQty: e.target.value })}
                    className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">
                    Low Alert
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.25"
                    value={form.lowStockQty}
                    onChange={(e) => setForm({ ...form, lowStockQty: e.target.value })}
                    className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">
                  Aliases (comma-separated, e.g. cheeni, chini)
                </label>
                <input
                  type="text"
                  value={form.aliasesText}
                  onChange={(e) => setForm({ ...form, aliasesText: e.target.value })}
                  className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[#E6E4DD] px-4 py-2 text-xs font-semibold text-[#44403C]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#0F4C5C] hover:bg-[#0B3B47] text-white px-5 py-2 text-xs font-semibold disabled:opacity-50"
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
