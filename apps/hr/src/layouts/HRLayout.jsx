import { Suspense, useMemo, useState } from 'react';
import { SkeletonPage } from '../components/kit/Skeleton.jsx';
import { Outlet, useLocation } from 'react-router-dom';
import HRTopNav from '../components/navigation/HRTopNav.jsx';
import HRTopbar from '../components/navigation/HRTopbar.jsx';
import ConnectGoogleBanner from '../components/auth/ConnectGoogleBanner.jsx';
import BrandFooter from '../components/common/BrandFooter.jsx';

export default function HRLayout() {
  const [head, setHead] = useState(null);
  const { pathname } = useLocation();

  const ctx = useMemo(() => ({ setHead }), []);

  return (
    <div className="hr-shell hr-shell--topnav">
      <HRTopNav />

      <div className="hr-main">
        <div className="hr-scroll">
          <HRTopbar head={head} />
          <ConnectGoogleBanner settingsPath="/hr/settings" />
          <div className="hr-page" key={pathname}>
            <Suspense fallback={<SkeletonPage />}><Outlet context={ctx} /></Suspense>
          </div>
        </div>
        <BrandFooter />
      </div>
    </div>
  );
}
