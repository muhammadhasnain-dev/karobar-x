import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Sparkles,
  LayoutDashboard,
  Package,
  BookOpen,
  ReceiptText,
  Store,
  ShieldAlert,
  Menu,
  X,
} from 'lucide-react';
import { api } from '../api/client';

const NAV_ITEMS = [
  { to: '/', label: 'AI Copilot', shortLabel: 'Copilot', icon: Sparkles, end: true },
  { to: '/dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { to: '/inventory', label: 'Inventory', shortLabel: 'Stock', icon: Package },
  { to: '/ledger', label: 'Udhaar Ledger', shortLabel: 'Udhaar', icon: BookOpen },
  { to: '/orders', label: 'Order History', shortLabel: 'Orders', icon: ReceiptText },
];

export default function Layout() {
  const [health, setHealth] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getHealth()
      .then((data) => {
        if (active) setHealth(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isBedrock = health?.ai?.mode === 'bedrock';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F4] text-[#18181B]">
      {/* Persistent Synthetic Data Banner (Frontend Rule 3) */}
      <div className="no-print sticky top-0 z-40 bg-[#FFFBEB] border-b border-[#FDE68A] px-4 py-1.5 text-center text-xs font-medium text-[#92400E] flex items-center justify-center gap-2">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-[#D97706]" />
        <span>Demo Mode - Sample/Synthetic Business Data</span>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Desktop Claude-style Warm Sidebar */}
        <aside className="no-print hidden md:flex md:w-64 lg:w-68 shrink-0 flex-col bg-[#F1EFE9] border-r border-[#E6E4DD] sticky top-[31px] h-[calc(100vh-31px)]">
          <div className="p-5 border-b border-[#E6E4DD]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#0F4C5C] flex items-center justify-center text-[#FAF8F5] font-bold text-sm shadow-xs">
                KX
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-bold tracking-tight text-[#18181B] leading-tight">
                  Karobar X
                </h1>
                <p className="text-[11px] text-[#57534E] truncate">
                  Har Dukaan Ka Apna AI Manager
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#FFFFFF] border border-[#E6E4DD] px-3 py-2 text-xs text-[#44403C]">
              <Store className="w-3.5 h-3.5 text-[#0F4C5C] shrink-0" />
              <span className="font-medium truncate">
                {health?.shop_name || 'Demo General Store'}
              </span>
            </div>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                      isActive
                        ? 'bg-[#18181B] text-[#FAF8F5] shadow-xs'
                        : 'text-[#44403C] hover:bg-[#E7E4DC]/70 hover:text-[#18181B]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Sidebar AI Status Footer */}
          <div className="p-4 border-t border-[#E6E4DD]">
            <div className="rounded-xl bg-[#FFFFFF] border border-[#E6E4DD] p-3 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isBedrock ? 'bg-[#059669]' : 'bg-[#D97706]'
                  }`}
                />
                <span className="font-semibold text-[#18181B]">
                  {isBedrock ? 'Amazon Bedrock' : 'Local Fallback'}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#78716C] truncate">
                {isBedrock
                  ? health?.ai?.model_id || 'Connected'
                  : 'Deterministic local parser active'}
              </p>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile Top Bar */}
          <header className="no-print md:hidden flex items-center justify-between px-4 py-3 bg-[#F1EFE9] border-b border-[#E6E4DD]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0F4C5C] flex items-center justify-center text-[#FAF8F5] font-bold text-xs">
                KX
              </div>
              <div>
                <p className="text-sm font-bold text-[#18181B] leading-none">Karobar X</p>
                <p className="text-[11px] text-[#57534E] mt-0.5">
                  {health?.shop_name || 'Demo General Store'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="p-2 rounded-lg border border-[#E6E4DD] bg-[#FFFFFF] text-[#18181B]"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </header>

          {mobileMenuOpen && (
            <div className="no-print md:hidden bg-[#F1EFE9] border-b border-[#E6E4DD] px-4 py-3 space-y-1 animate-fade-up">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                        isActive
                          ? 'bg-[#18181B] text-[#FAF8F5]'
                          : 'text-[#44403C] hover:bg-[#E7E4DC]'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          )}

          <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10">
            <Outlet />
          </main>
        </div>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFFFFF]/95 backdrop-blur border-t border-[#E6E4DD] grid grid-cols-5"
        aria-label="Mobile bottom navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2.5 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-[#0F4C5C] font-semibold' : 'text-[#78716C]'
                }`
              }
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span>{item.shortLabel}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
