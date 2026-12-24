import { Link } from 'react-router-dom';
import { Mail, MapPin, Phone } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-[#d6e6e3] bg-[#eaf7f4]/60 text-[#172b2a]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <p className="font-display text-xl font-bold tracking-tight text-[#172b2a]">
              Alankar Travels
            </p>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-[#526867]">
              Private intercity coach operator based in Bhavnagar, Gujarat, serving Saurashtra,
              South Gujarat, and Mumbai corridors with direct online seat reservations.
            </p>
            <div className="mt-5 flex flex-col gap-2 text-sm text-[#526867]">
              <span className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#0e9683] shrink-0" aria-hidden="true" />
                Bhavnagar, Gujarat (Primary Operating Hub)
              </span>
              <span className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-[#0e9683] shrink-0" aria-hidden="true" />
                Support desk configured upon company onboarding
              </span>
              <span className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#0e9683] shrink-0" aria-hidden="true" />
                Official website: alankartravels.com
              </span>
            </div>
          </div>

          <div>
            <p className="font-display text-sm font-semibold text-[#172b2a]">Navigation</p>
            <ul className="mt-4 space-y-2.5 text-sm text-[#526867]">
              <li>
                <Link to="/" className="hover:text-[#172b2a] transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/routes" className="hover:text-[#172b2a] transition-colors">
                  Our Routes
                </Link>
              </li>
              <li>
                <a href="/#fleet" className="hover:text-[#172b2a] transition-colors">
                  Our Fleet
                </a>
              </li>
              <li>
                <Link to="/my-bookings" className="hover:text-[#172b2a] transition-colors">
                  My Bookings & PNR
                </Link>
              </li>
              <li>
                <a href="/#contact" className="hover:text-[#172b2a] transition-colors">
                  Contact Desk
                </a>
              </li>
            </ul>
          </div>

          <div>
            <p className="font-display text-sm font-semibold text-[#172b2a]">Policies & Operations</p>
            <ul className="mt-4 space-y-2.5 text-sm text-[#526867]">
              <li>
                <Link to="/policies" className="hover:text-[#172b2a] transition-colors">
                  Cancellation Policy
                </Link>
              </li>
              <li>
                <Link to="/policies#terms" className="hover:text-[#172b2a] transition-colors">
                  Terms & Conditions
                </Link>
              </li>
              <li>
                <Link to="/policies#privacy" className="hover:text-[#172b2a] transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/admin" className="hover:text-[#172b2a] transition-colors">
                  Admin Console
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-[#d6e6e3] pt-6 text-xs text-[#526867] sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Alankar Travels, Bhavnagar. All rights reserved.</p>
          <p>Demonstration schedules, fares, and sandbox payments shown prior to live deployment.</p>
        </div>
      </div>
    </footer>
  );
}
