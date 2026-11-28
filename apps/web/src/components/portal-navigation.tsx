'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { apiGet } from '../lib/api-client';
import messages from '../messages/en.json';

type PortalKind = 'admin' | 'partner';
type UserAccess = { permissions: string[] };
type NavigationLink = { href: string; label: string; permission: string };
type NavigationGroup = { label: string; links: NavigationLink[] };

const links = {
  admin: [
    {
      label: 'Workspace',
      links: [
        { href: '/admin', label: 'Home', permission: 'identity.me' },
        { href: '/admin/applications', label: 'Applications', permission: 'applications.read' },
        { href: '/admin/partners', label: 'Partners', permission: 'partners.read' },
      ],
    },
    {
      label: 'Catalog',
      links: [
        { href: '/admin/plans', label: 'Plans', permission: 'plans.read' },
        { href: '/admin/services', label: 'Services', permission: 'services.read' },
        { href: '/admin/forms', label: 'Forms', permission: 'forms.read' },
        { href: '/admin/content', label: 'Content', permission: 'content.manage' },
      ],
    },
    {
      label: 'Operations',
      links: [
        { href: '/admin/orders', label: 'Orders', permission: 'orders.read' },
        { href: '/admin/tickets', label: 'Tickets', permission: 'tickets.read' },
        { href: '/admin/reports', label: 'Reports', permission: 'reports.read' },
      ],
    },
    {
      label: 'Finance',
      links: [
        { href: '/admin/commissions', label: 'Commissions', permission: 'commissions.read' },
        { href: '/admin/wallet-requests', label: 'Wallet requests', permission: 'wallet.read' },
        { href: '/admin/ledger', label: 'Ledger', permission: 'wallet.read' },
        { href: '/admin/payouts', label: 'Payouts', permission: 'payouts.read' },
      ],
    },
    {
      label: 'Access',
      links: [
        { href: '/admin/users', label: 'Users', permission: 'admin_users.read' },
        { href: '/admin/roles', label: 'Roles', permission: 'roles.read' },
        { href: '/admin/audit', label: 'Audit log', permission: 'audit.read' },
        { href: '/admin/settings', label: 'Settings', permission: 'settings.read' },
      ],
    },
  ],
  partner: [
    {
      label: 'Workspace',
      links: [
        { href: '/partner', label: 'Home', permission: 'identity.me' },
        { href: '/partner/services', label: 'Services', permission: 'services.read' },
        { href: '/partner/orders', label: 'Orders', permission: 'orders.read' },
        { href: '/partner/customers', label: 'Customers', permission: 'customers.read' },
        { href: '/partner/leads', label: 'Leads', permission: 'leads.read' },
      ],
    },
    {
      label: 'Finance',
      links: [
        { href: '/partner/wallet', label: 'Wallet', permission: 'wallet.read' },
        { href: '/partner/commissions', label: 'Commissions', permission: 'commissions.read' },
        { href: '/partner/payouts', label: 'Payouts', permission: 'payouts.read' },
      ],
    },
    {
      label: 'Growth',
      links: [
        { href: '/partner/learn', label: 'Learning and kit', permission: 'content.read' },
        { href: '/partner/tools/invoice', label: 'Invoice builder', permission: 'identity.me' },
        { href: '/partner/tools/lead-pages', label: 'Lead pages', permission: 'leads.manage' },
        { href: '/partner/network', label: 'Partner network', permission: 'team.read' },
      ],
    },
    {
      label: 'Support',
      links: [
        { href: '/partner/support', label: messages.shell.support, permission: 'tickets.read' },
        { href: '/partner/notices', label: 'Notices', permission: 'content.read' },
        { href: '/partner/team', label: 'Team', permission: 'team.read' },
        { href: '/partner/profile', label: 'Profile and KYC', permission: 'identity.me' },
      ],
    },
  ],
} satisfies Record<PortalKind, NavigationGroup[]>;

export function PortalNavigation({ kind }: { kind: PortalKind }) {
  const [permissions, setPermissions] = useState<string[] | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const pathname = usePathname();
  useEffect(() => {
    apiGet<{ user: UserAccess }>('/v1/auth/me')
      .then(({ user }) => setPermissions(user.permissions ?? []))
      .catch(() => setPermissions([]));
  }, []);
  useEffect(() => setOpenGroup(null), [pathname]);
  const activeGroup =
    permissions === null
      ? null
      : (links[kind].find((group) =>
          group.links.some(
            (item) =>
              permissions.includes(item.permission) &&
              (pathname === item.href ||
                (item.href !== `/${kind}` && pathname.startsWith(`${item.href}/`))),
          ),
        )?.label ?? null);
  if (permissions === null) return <nav className="nav" aria-label="Main navigation" />;
  return (
    <nav
      className="nav portal-nav"
      aria-label={`${kind === 'admin' ? 'Admin' : 'Partner'} navigation`}
    >
      {links[kind].map((group) => {
        const visibleLinks = group.links.filter((item) => permissions.includes(item.permission));
        if (!visibleLinks.length) return null;
        const active = activeGroup === group.label;
        const expanded = openGroup === group.label;
        return (
          <div
            key={group.label}
            className={`portal-nav-group${expanded ? ' is-open' : ''}`}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setOpenGroup(null);
            }}
          >
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={`portal-menu-${kind}-${group.label.toLowerCase()}`}
              aria-current={active ? 'location' : undefined}
              onClick={() => {
                setOpenGroup((current) => (current === group.label ? null : group.label));
              }}
            >
              {group.label}
            </button>
            {expanded ? (
              <div
                className="portal-nav-menu"
                id={`portal-menu-${kind}-${group.label.toLowerCase()}`}
              >
                {visibleLinks.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={pathname === item.href ? 'page' : undefined}
                    onClick={() => setOpenGroup(null)}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
