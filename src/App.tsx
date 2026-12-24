import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.tsx';
import { Navbar } from './components/Navbar.tsx';
import { Footer } from './components/Footer.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { RoutesPage } from './pages/RoutesPage.tsx';
import { SearchResultsPage } from './pages/SearchResultsPage.tsx';
import { TripBookingPage } from './pages/TripBookingPage.tsx';
import { TicketPage } from './pages/TicketPage.tsx';
import { MyBookingsPage } from './pages/MyBookingsPage.tsx';
import { PoliciesPage } from './pages/PoliciesPage.tsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.tsx';

function AppShell() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');

  if (isAdminRoute) {
    return <AdminDashboardPage />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#172b2a]">
      <Navbar />
      <div className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/routes" element={<RoutesPage />} />
          <Route path="/search" element={<SearchResultsPage />} />
          <Route path="/trips/:tripId" element={<TripBookingPage />} />
          <Route path="/ticket/:pnr" element={<TicketPage />} />
          <Route path="/my-bookings" element={<MyBookingsPage />} />
          <Route path="/policies" element={<PoliciesPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </div>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </BrowserRouter>
  );
}
