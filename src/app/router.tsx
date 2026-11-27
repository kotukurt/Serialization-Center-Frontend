import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import { LoginPage } from '../features/auth/LoginPage';
import { ChangePasswordPage } from '../features/auth/ChangePasswordPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { ProductsPage } from '../features/masterData/ProductsPage';
import { ProductDetailPage } from '../features/masterData/ProductDetailPage';
import { ExternalSystemsPage } from '../features/settings/ExternalSystemsPage';
import { ExternalSystemDetailPage } from '../features/settings/ExternalSystemDetailPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { UserManagementPage } from '../features/settings/UserManagementPage';
import { RoleManagementPage } from '../features/settings/RoleManagementPage';
import { AuditTrailPage } from '../features/audit/AuditTrailPage';
import { ConfigurationPage } from '../features/configuration/ConfigurationPage';
import { PrintersPage } from '../features/configuration/PrintersPage';
import { LabelMappingsPage } from '../features/configuration/LabelMappingsPage';
import { PackagingLinesPage } from '../features/configuration/PackagingLinesPage';
import { AdminUsersPage } from '../features/admin/AdminUsersPage';
import { AdminCompaniesPage } from '../features/admin/AdminCompaniesPage';
import { AuditVerifyPage } from '../features/admin/AuditVerifyPage';
import { AiHubPage } from '../features/ai/AiHubPage';
import { AiModulePage } from '../features/ai/AiModulePage';
import { DeferredPage } from './DeferredPage';
import { LocationsPage } from '../features/production/LocationsPage';
import { LotsPage } from '../features/production/LotsPage';
import { LotDetailPage } from '../features/production/LotDetailPage';
import { SerialPoolsPage } from '../features/production/SerialPoolsPage';
import { SerialPoolDetailPage } from '../features/production/SerialPoolDetailPage';
import { ProductionWorkOrdersPage } from '../features/production/ProductionWorkOrdersPage';
import { ProductionWorkOrderDetailPage } from '../features/production/ProductionWorkOrderDetailPage';
import { ShipmentsPage } from '../features/shipping/ShipmentsPage';
import { ShipmentDetailPage } from '../features/shipping/ShipmentDetailPage';
import { QaReleaseQueuePage } from '../features/quality/QaReleaseQueuePage';
import { ReturnsPage } from '../features/compliance/ReturnsPage';
import { ReturnDetailPage } from '../features/compliance/ReturnDetailPage';
import { InvestigationsPage } from '../features/compliance/InvestigationsPage';
import { InvestigationDetailPage } from '../features/compliance/InvestigationDetailPage';
import { ProtectedRoute } from './providers/ProtectedRoute';

function WorkOrderV2Redirect() {
  const { id } = useParams();
  return <Navigate to={`/production/work-orders/${id}`} replace />;
}

/*
 * v1 screens retired 2026-11-25 (owner decision): Operations cockpit, Rework, Warehouse /
 * shipment orders, old SN Management and old work-order pages called v1 APIs that no longer
 * exist. Old links go to the v2 screen that replaces them (shipping: port step 5).
 */

export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/change-password" element={<ChangePasswordPage />} />

      <Route element={<ProtectedRoute appRoles={["OPERATOR","QA","ADMIN"]} />}>
        <Route index element={<DashboardPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="products/:id" element={<ProductDetailPage />} />
        <Route path="sn-management" element={<Navigate to="/production/serial-pools" replace />} />
        <Route path="sn-management/pools/:id" element={<Navigate to="/production/serial-pools" replace />} />
        {/* Data model v2 (service port step 2). The v1 /work-orders API is gone; old links redirect. */}
        <Route path="locations" element={<LocationsPage />} />
        <Route path="production/lots" element={<LotsPage />} />
        <Route path="production/lots/:id" element={<LotDetailPage />} />
        <Route path="production/serial-pools" element={<SerialPoolsPage />} />
        <Route path="production/serial-pools/:id" element={<SerialPoolDetailPage />} />
        <Route path="production/work-orders" element={<ProductionWorkOrdersPage />} />
        <Route path="production/work-orders/:id" element={<ProductionWorkOrderDetailPage />} />
        <Route path="work-orders" element={<Navigate to="/production/work-orders" replace />} />
        <Route path="work-orders/:id" element={<WorkOrderV2Redirect />} />
        <Route path="work-orders/:id/execution" element={<WorkOrderV2Redirect />} />
        <Route path="work-orders/:id/qa-release" element={<WorkOrderV2Redirect />} />
        <Route path="work-orders/:id/finalize-report" element={<WorkOrderV2Redirect />} />
        <Route path="operations" element={<Navigate to="/production/work-orders" replace />} />
        <Route path="rework" element={<Navigate to="/production/work-orders" replace />} />
        <Route path="warehouse/*" element={<Navigate to="/shipping/shipments" replace />} />
        <Route path="shipments" element={<Navigate to="/shipping/shipments" replace />} />
        <Route path="shipments/:id" element={<Navigate to="/shipping/shipments" replace />} />
        {/* Port step 5: shipments, TI/TS, EPCIS to the MAH's L4. */}
        <Route path="shipping/shipments" element={<ShipmentsPage />} />
        <Route path="shipping/shipments/:id" element={<ShipmentDetailPage />} />
        {/* Port step 6: release queue; review / release on the work-order page. */}
        <Route path="quality/release" element={<QaReleaseQueuePage />} />
        {/* Port step 7: returns, VRS, holds, investigations. */}
        <Route path="returns" element={<ReturnsPage />} />
        <Route path="returns/:id" element={<ReturnDetailPage />} />
        <Route path="investigations" element={<InvestigationsPage />} />
        <Route path="investigations/:id" element={<InvestigationDetailPage />} />
        <Route path="audit" element={<AuditTrailPage />} />
        <Route path="audit-trail" element={<Navigate to="/audit" replace />} />
        <Route path="config" element={<ConfigurationPage />} />
        <Route path="config/printers" element={<PrintersPage />} />
        <Route path="config/label-mappings" element={<LabelMappingsPage />} />

        <Route path="configuration" element={<Navigate to="/config" replace />} />
        <Route path="configuration/printers-devices" element={<Navigate to="/config/printers" replace />} />
        <Route path="configuration/label-templates" element={<Navigate to="/config/label-mappings" replace />} />
        <Route path="settings/mapping-profiles" element={<Navigate to="/config/label-mappings" replace />} />
      </Route>

      <Route element={<ProtectedRoute appRoles={["QA","ADMIN"]} />}>
        <Route path="reporting" element={<Navigate to="/reporting/serialization-order-confirmation" replace />} />
        <Route path="reporting/serialization-report" element={<Navigate to="/reporting/serialization-order-confirmation" replace />} />
        {/* Old reporting pages (v1 API) deferred to the backlog, 2026-11-27. */}
        <Route path="reporting/serialization-order-confirmation" element={<DeferredPage title="Serialization Order Confirmation" replacement={{ to: '/quality/release', label: 'QA Release (reconciliation report)' }} />} />
        <Route path="reporting/shipment-order-confirmation" element={<DeferredPage title="Shipment Order Confirmation" replacement={{ to: '/shipping/shipments', label: 'Shipments (EPCIS and TI/TS)' }} />} />
        {/* QA authorizes trading partners here (DSCSA §582 / EU GDP §5); create/edit stays admin-only in the page. */}
        <Route path="settings/company-settings" element={<AdminCompaniesPage />} />
        {/* QA approves / rejects submitted L4 configurations (signed, NF-01); changes stay with the admin roles in the API. */}
        <Route path="settings/external-systems" element={<ExternalSystemsPage />} />
        <Route path="settings/external-systems/:id" element={<ExternalSystemDetailPage />} />
      </Route>

      <Route element={<ProtectedRoute appRoles={["ADMIN"]} />}>
        <Route path="config/packaging-lines" element={<PackagingLinesPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="admin/audit-verify" element={<AuditVerifyPage />} />
        <Route path="settings/user-management" element={<UserManagementPage />} />
        <Route path="settings/role-management" element={<RoleManagementPage />} />
        <Route path="ai" element={<AiHubPage />} />
        <Route path="ai/deviation-copilot" element={<DeferredPage title="Deviation Copilot" replacement={{ to: '/investigations', label: 'Investigations' }} />} />
        <Route path="ai/:moduleKey" element={<AiModulePage />} />
        <Route path="admin/users" element={<Navigate to="/settings/user-management" replace />} />
        <Route path="admin/companies" element={<Navigate to="/settings/company-settings" replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
