import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { type AppRole, useAuth } from '../providers/AuthProvider';

type SidebarChildLink = {
  to: string;
  label: string;
  adminOnly?: boolean;
  appRoles?: AppRole[];
};

type SidebarLink = {
  to: string;
  label: string;
  end?: boolean;
  adminOnly?: boolean;
  appRoles?: AppRole[];
  children?: SidebarChildLink[];
};

const linksInOrder: SidebarLink[] = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/products', label: 'Product' },
  { to: '/production/lots', label: 'Lots' },
  { to: '/production/serial-pools', label: 'SN Management' },
  { to: '/production/work-orders', label: 'Work Orders' },
  { to: '/quality/release', label: 'QA Release', appRoles: ['QA', 'ADMIN'] },
  { to: '/shipping/shipments', label: 'Shipments' },
  { to: '/returns', label: 'Returns' },
  { to: '/investigations', label: 'Investigations' },
  { to: '/audit', label: 'Audit Trail' },
  {
    to: '/config',
    label: 'Configuration',
    children: [
      { to: '/locations', label: 'Locations (GLN)' },
      { to: '/config/printers', label: 'Printers & Devices' },
      { to: '/config/label-mappings', label: 'Label Templates (Mapping)' },
      { to: '/config/packaging-lines', label: 'Packaging Lines', adminOnly: true },
    ],
  },
  {
    to: '/settings',
    label: 'Settings',
    children: [
      // QA signs the approval of submitted L4 configurations (NF-01).
      { to: '/settings/external-systems', label: 'L4 External', appRoles: ['ADMIN', 'QA'] },
      // QA needs the page to authorize trading partners (DSCSA §582 / EU GDP §5).
      { to: '/settings/company-settings', label: 'Company', appRoles: ['ADMIN', 'QA'] },
      { to: '/settings/role-management', label: 'Role Management', adminOnly: true },
      { to: '/settings/user-management', label: 'User Management', adminOnly: true },
    ],
  },
  {
    to: '/ai',
    label: 'AI Modules',
    adminOnly: true,
    children: [
      { to: '/ai/reporting-exception-triage-routing', label: 'Reporting Exception Triage & Routing', adminOnly: true },
      { to: '/ai/gs1-label-quality-preflight-copilot', label: 'GS1 / Label Quality Preflight Copilot', adminOnly: true },
      { to: '/ai/sop-assistant-approved-documents-only', label: 'SOP Assistant (approved documents only)', adminOnly: true },
      { to: '/ai/kpi-oee-narrative-layer', label: 'KPI / OEE narrative layer', adminOnly: true },
      { to: '/ai/predictive-maintenance-printer-camera-assets', label: 'Predictive Maintenance for printer/camera assets', adminOnly: true },
    ],
  },
];

function matchesPath(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

function hasActiveChild(pathname: string, children: SidebarChildLink[] | undefined) {
  return children?.some((child) => matchesPath(pathname, child.to)) ?? false;
}

function isAllowedForRole(appRole: AppRole | undefined, allowedRoles?: AppRole[]) {
  if (!allowedRoles || allowedRoles.length === 0) {
    return true;
  }

  return Boolean(appRole && allowedRoles.includes(appRole));
}

export function Sidebar() {
  const { user } = useAuth();
  const location = useLocation();
  const isAdmin = user?.appRole === 'ADMIN';
  const appRole = user?.appRole;

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      linksInOrder
        .filter((link) => link.children)
        .map((link) => [link.to, matchesPath(location.pathname, link.to) || hasActiveChild(location.pathname, link.children)]),
    ),
  );

  useEffect(() => {
    setExpandedGroups((current) => {
      let hasChange = false;
      const nextState = { ...current };

      for (const link of linksInOrder) {
        if (!link.children) {
          continue;
        }

        const shouldOpen = matchesPath(location.pathname, link.to) || hasActiveChild(location.pathname, link.children);
        if (shouldOpen && !nextState[link.to]) {
          nextState[link.to] = true;
          hasChange = true;
        }
      }

      return hasChange ? nextState : current;
    });
  }, [location.pathname]);

  function toggleGroup(groupKey: string) {
    setExpandedGroups((current) => ({
      ...current,
      [groupKey]: !current[groupKey],
    }));
  }

  return (
    <aside className="row-span-2 bg-white border-r p-4 space-y-2 hidden lg:block">
      <div className="text-lg font-semibold mb-2">Serialization Console</div>
      <nav className="space-y-2 text-sm">
        <div className="space-y-1">
          {linksInOrder.map((link) => {
            if (link.adminOnly && !isAdmin) {
              return null;
            }
            if (!isAllowedForRole(appRole, link.appRoles)) {
              return null;
            }

            const groupIsActive = matchesPath(location.pathname, link.to) || hasActiveChild(location.pathname, link.children);
            const groupIsExpanded = link.children ? expandedGroups[link.to] ?? false : false;

            return (
              <div key={link.to} className="space-y-1">
                {link.children ? (
                  <>
                    <button
                      type="button"
                      aria-expanded={groupIsExpanded}
                      aria-controls={`sidebar-group-${link.label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`}
                      onClick={() => toggleGroup(link.to)}
                      className={`flex w-full items-center justify-between px-3 py-2 rounded-md text-left hover:bg-slate-100 ${groupIsActive ? 'bg-slate-200 font-semibold' : ''}`}
                    >
                      <span>{link.label}</span>
                      <span className="text-xs text-slate-500" aria-hidden="true">
                        {groupIsExpanded ? '-' : '+'}
                      </span>
                    </button>
                    {groupIsExpanded ? (
                      <div id={`sidebar-group-${link.label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`} className="space-y-1">
                        {link.children.map((child) => {
                          if (child.adminOnly && !isAdmin) {
                            return (
                              <div
                                key={child.to}
                                className="block ml-4 px-3 py-2 rounded-md text-xs text-slate-400"
                                title="Admin only"
                              >
                                {child.label}
                              </div>
                            );
                          }
                          if (!isAllowedForRole(appRole, child.appRoles)) {
                            return null;
                          }
                          return (
                            <NavLink
                              key={child.to}
                              to={child.to}
                              className={({ isActive }) =>
                                `block ml-4 px-3 py-2 rounded-md hover:bg-slate-100 text-xs ${isActive ? 'bg-slate-200 font-semibold' : ''}`
                              }
                            >
                              {child.label}
                            </NavLink>
                          );
                        })}
                      </div>
                    ) : null}
                  </>
                ) : (
                  <NavLink
                    to={link.to}
                    end={link.end}
                    className={({ isActive }) =>
                      `block px-3 py-2 rounded-md hover:bg-slate-100 ${isActive ? 'bg-slate-200 font-semibold' : ''}`
                    }
                  >
                    {link.label}
                  </NavLink>
                )}
              </div>
            );
          })}
        </div>
      </nav>
    </aside>
  );
}
