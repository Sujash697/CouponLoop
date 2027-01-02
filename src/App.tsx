import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { CouponDetailsPage } from './pages/CouponDetailsPage';
import { HomePage } from './pages/HomePage';
import { MyCouponsPage } from './pages/MyCouponsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SharePage } from './pages/SharePage';
import { ContactPage, NotFoundPage, PrivacyPage, TermsPage } from './pages/StaticPages';
import { DeleteAccountPage } from './pages/DeleteAccountPage';
import { FaqPage, HowItWorksPage } from './pages/PublicInfoPages';
import { AdminPage } from './pages/AdminPage';
import { WalletPage } from './pages/WalletPage';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/coupon/:id" element={<CouponDetailsPage />} />
          <Route path="/share" element={<SharePage />} />
          <Route path="/my-coupons" element={<MyCouponsPage />} />
          <Route path="/wallet" element={<WalletPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/delete-account" element={<DeleteAccountPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
