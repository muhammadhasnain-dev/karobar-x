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
import TruckArtBand from './TruckArtBand';

const NAV_ITEMS = [
  {
    to: '/',
    label: 'AI Copilot',
    urdu: 'آپ کا AI منشی',
    shortLabel: 'Copilot',
    icon: Sparkles,
    end: true,
  },
  {
    to: '/dashboard',
    label: 'Dashboard',
    urdu: 'آج کا حساب',
    shortLabel: 'Home',
    icon: LayoutDashboard,
  },
  {
    to: '/inventory',
    label: 'Inventory',
    urdu: 'اسٹاک',
    shortLabel: 'Stock',
    icon: Package,
  },
  {
    to: '/ledger',
    label: 'Udhaar Ledger',
    urdu: 'ادھار کھاتہ',
    shortLabel: 'Udhaar',
    icon: BookOpen,
  },
  {
    to: '/orders',
    label: 'Order History',
    urdu: 'آرڈرز',
    shortLabel: 'Orders',
    icon: ReceiptText,
  },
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
    <div className="min-h-screen flex flex-col bg-paper paper-grain text-ink">
      {/* Persistent Synthetic Data Banner */}
      <div className="no-print sticky top-0 z-40 bg-walnut border-b border-gold/20 px-4 py-1.5 text-center text-[11px] font-medium tracking-wide text-gold-soft flex items-center justify-center gap-2">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-gold" />
        <span>Demo Mode - Sample/Synthetic Business Data</span>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Desktop Walnut & Gold Leather Khata Sidebar */}
        <aside className="no-print hidden md:flex md:w-72 shrink-0 flex-col bg-walnut bg-[radial-gradient(circle_at_top_left,rgba(217,164,65,0.08),transparent_55%)] border-r border-gold/20 sticky top-[30px] h-[calc(100vh-30px)]">
          <TruckArtBand />

          <div className="p-5 border-b border-gold/15">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-walnut-2 border border-gold/50 flex items-center justify-center text-gold font-display font-bold text-base shadow-xs">
                KX
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-xl font-semibold tracking-tight text-gold-soft leading-tight">
                  Karobar X
                </h1>
                <p className="text-[11px] text-gold-soft/60 truncate">
                  Har Dukaan Ka Apna AI Manager
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-xl bg-walnut-2 border border-gold/15 px-3 py-2 text-xs text-gold-soft">
              <Store className="w-3.5 h-3.5 text-gold shrink-0" />
              <span className="font-medium truncate">
                {health?.shop_name || 'Demo General Store'}
              </span>
            </div>
          </div>

          <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all duration-150 ${
                      isActive
                        ? 'bg-paper text-ink shadow-xs before:content-[""] before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r before:bg-gold'
                        : 'text-gold-soft/75 hover:bg-walnut-2 hover:text-gold-soft'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-brand' : 'text-gold/80'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold leading-tight">
                          {item.label}
                        </span>
                        <span
                          dir="rtl"
                          className={`block font-nastaliq text-[11px] ${
                            isActive ? 'text-ink-3' : 'text-gold-soft/55'
                          }`}
                        >
                          {item.urdu}
                        </span>
                      </div>
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>

          {/* Sidebar AI Status Footer */}
          <div className="p-4 border-t border-gold/15">
            <div className="rounded-xl bg-walnut-2 border border-gold/15 p-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  {isBedrock && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#22C55E] opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                      isBedrock ? 'bg-[#22C55E]' : 'bg-gold'
                    }`}
                  />
                </span>
                <span className="font-semibold text-gold-soft">
                  {isBedrock ? 'Amazon Bedrock' : 'Local fallback'}
                </span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-gold-soft/60 truncate">
                {health?.ai?.model_id || 'Deterministic parser active'}
              </p>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile Walnut Top Bar */}
          <header className="no-print md:hidden bg-walnut border-b border-gold/20">
            <TruckArtBand />
            <div className="flex items-center justify-between px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-walnut-2 border border-gold/50 flex items-center justify-center text-gold font-display font-bold text-xs">
                  KX
                </div>
                <div>
                  <p className="font-display text-base font-semibold text-gold-soft leading-none">
                    Karobar X
                  </p>
                  <p className="text-[11px] text-gold-soft/65 mt-0.5">
                    {health?.shop_name || 'Demo General Store'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="p-2 rounded-lg border border-gold/25 bg-walnut-2 text-gold-soft"
                aria-label="Toggle menu"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </header>

          {mobileMenuOpen && (
            <div className="no-print md:hidden bg-walnut border-b border-gold/20 px-4 py-3 space-y-1 animate-fade-up">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold ${
                        isActive
                          ? 'bg-paper text-ink'
                          : 'text-gold-soft/80 hover:bg-walnut-2'
                      }`
                    }
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    <span dir="rtl" className="font-nastaliq text-xs opacity-75">
                      {item.urdu}
                    </span>
                  </NavLink>
                );
              })}
            </div>
          )}

          <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10">
            <Outlet />
          </main>
        </div>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 bg-card/95 backdrop-blur border-t border-line grid grid-cols-5"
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
                `relative flex flex-col items-center justify-center py-2.5 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-brand font-semibold' : 'text-ink-3'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 inset-x-3 h-[2px] rounded-b bg-brand"
                    />
                  )}
                  <Icon className="w-5 h-5 mb-0.5" />
                  <span>{item.shortLabel}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
