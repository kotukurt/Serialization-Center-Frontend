import { BrowserRouter } from 'react-router-dom';
import { AppRouter } from './router';
import { AuthProvider } from './providers/AuthProvider';
import { TenantProvider } from './providers/TenantProvider';
import { FeatureFlagProvider } from './providers/FeatureFlagProvider';
import { RbacProvider } from './providers/RbacProvider';
import { AuditGuardProvider } from './providers/AuditGuardProvider';
import { Layout } from './layout/Layout';
import { NotificationProvider } from './providers/NotificationProvider';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <TenantProvider>
          <FeatureFlagProvider>
            <RbacProvider>
              <AuditGuardProvider>
                <NotificationProvider>
                  <Layout>
                    <AppRouter />
                  </Layout>
                </NotificationProvider>
              </AuditGuardProvider>
            </RbacProvider>
          </FeatureFlagProvider>
        </TenantProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
