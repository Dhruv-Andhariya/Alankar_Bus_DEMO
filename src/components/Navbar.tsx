import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, User as UserIcon, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export function Navbar() {
  const { firebaseUser, profile, signIn } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { label: 'Routes', to: '/routes' },
    { label: 'Fleet', to: '/#fleet' },
    { label: 'About', to: '/#about' },
    { label: 'Contact', to: '/#contact' },
    { label: 'My Bookings', to: '/my-bookings' },
  ];

  const isActive = (to: string) =>
    to === '/routes'
      ? location.pathname.startsWith('/routes')
      : to === '/my-bookings'
        ? location.pathname.startsWith('/my-bookings')
        : false;

  return (
    <header className="sticky top-0 z-40 border-b border-[#d6e6e3] bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <Link
          to="/"
          className="font-display text-lg font-bold tracking-tight text-[#172b2a] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#13bda6] rounded"
        >
          Alankar Travels
        </Link>

        {/* Zone 2: 5 concise single-line text links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#526867]"
        >
          {navLinks.map((item) =>
            item.to.includes('#') ? (
              <a
                key={item.label}
                href={item.to}
                className="whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#172b2a] hover:underline underline-offset-4 decoration-[#13bda6]"
              >
                {item.label}
              </a>
            ) : (
              <Link
                key={item.label}
                to={item.to}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#172b2a] hover:underline underline-offset-4 decoration-[#13bda6] ${
                  isActive(item.to)
                    ? 'text-[#172b2a] underline decoration-[#13bda6] decoration-2'
                    : ''
                }`}
              >
                {item.label}
              </Link>
            ),
          )}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {firebaseUser ? (
            <Link
              to="/my-bookings"
              className="hidden sm:inline-flex items-center gap-2 rounded-lg bg-[#172b2a] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#0e9683] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#13bda6]"
            >
              <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="max-w-[120px] truncate">
                {profile?.fullName?.split(' ')[0] || 'Account'}
              </span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => void signIn()}
              className="hidden sm:inline-flex items-center rounded-lg bg-[#13bda6] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#0e9683] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#172b2a] cursor-pointer"
            >
              Sign in
            </button>
          )}

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex md:hidden items-center justify-center rounded-lg p-2 text-[#172b2a] hover:bg-[#eaf7f4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#13bda6] cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#d6e6e3] bg-white px-4 pb-5 pt-3">
          <div className="flex flex-col gap-1">
            {navLinks.map((item) =>
              item.to.includes('#') ? (
                <a
                  key={item.label}
                  href={item.to}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#172b2a] hover:bg-[#eaf7f4]"
                >
                  {item.label}
                </a>
              ) : (
                <Link
                  key={item.label}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#172b2a] hover:bg-[#eaf7f4]"
                >
                  {item.label}
                </Link>
              ),
            )}
            <div className="pt-2">
              {firebaseUser ? (
                <Link
                  to="/my-bookings"
                  onClick={() => setMobileOpen(false)}
                  className="block w-full rounded-lg bg-[#172b2a] px-4 py-2.5 text-center text-sm font-semibold text-white"
                >
                  My Account
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void signIn();
                  }}
                  className="w-full rounded-lg bg-[#13bda6] px-4 py-2.5 text-center text-sm font-semibold text-white cursor-pointer"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
