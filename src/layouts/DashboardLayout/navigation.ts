import type { LucideIcon } from 'lucide-react'
import {
  BriefcaseIcon,
  ClipboardListIcon,
  FileSpreadsheetIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  MonitorSmartphoneIcon,
  PackageIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UserCogIcon,
  UsersIcon,
} from 'lucide-react'

export type NavItem = {
  label: string
  to: string
  icon: LucideIcon
  end?: boolean
}

export const navItems: NavItem[] = [
  {
    label: 'Dashboard',
    to: '/',
    icon: LayoutDashboardIcon,
    end: true,
  },
  {
    label: 'Clientes',
    to: '/clientes',
    icon: UsersIcon,
  },
  {
    label: 'CRM / Negócios',
    to: '/crm',
    icon: BriefcaseIcon,
  },
  {
    label: 'Orçamentos',
    to: '/quotes',
    icon: FileSpreadsheetIcon,
  },
  {
    label: 'Usuários',
    to: '/usuarios',
    icon: UserCogIcon,
  },
  {
    label: 'Equipamentos',
    to: '/equipamentos',
    icon: MonitorSmartphoneIcon,
  },
  {
    label: 'Checklists',
    to: '/checklists',
    icon: ListChecksIcon,
  },
  {
    label: 'Ordens de Serviço',
    to: '/ordens-de-servico',
    icon: ClipboardListIcon,
  },
  {
    label: 'Estoque',
    to: '/estoque',
    icon: PackageIcon,
  },
  {
    label: 'Configurações',
    to: '/configuracoes',
    icon: SettingsIcon,
  },
]

export const masterNavItem: NavItem = {
  label: 'Painel RPG',
  to: '/rpg-admin',
  icon: ShieldCheckIcon,
}

export function isNavItemActive(pathname: string, item: NavItem) {
  if (item.end || item.to === '/') {
    return pathname === item.to
  }

  return pathname === item.to || pathname.startsWith(`${item.to}/`)
}
