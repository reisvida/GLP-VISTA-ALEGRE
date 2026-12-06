import { NavSectionId, UserRole } from '../types/erp';

export const ROLE_LABELS: Record<UserRole, string> = {
  OWNER: 'Proprietário',
  MANAGER: 'Gerente',
  CASHIER: 'Operador de Caixa',
  STOCK: 'Estoquista',
  SALESPERSON: 'Vendedor',
  DRIVER: 'Entregador',
  PENDING: 'Aguardando Aprovação',
};

const ALL_NAV_SECTIONS: NavSectionId[] = [
  'dashboard',
  'daily_sheet',
  'pos',
  'orders',
  'deliveries',
  'fleet',
  'customers',
  'products',
  'stock',
  'purchases',
  'suppliers',
  'financial',
  'cash_register',
  'fiscal',
  'marketing',
  'reports',
  'staff',
  'audit',
  'settings',
];

export const ROLE_ALLOWED_SECTIONS: Record<UserRole, NavSectionId[]> = {
  OWNER: ALL_NAV_SECTIONS,
  MANAGER: [
    'dashboard',
    'daily_sheet',
    'pos',
    'orders',
    'deliveries',
    'fleet',
    'customers',
    'products',
    'stock',
    'purchases',
    'suppliers',
    'financial',
    'cash_register',
    'fiscal',
    'marketing',
    'reports',
    'staff',
    'audit',
  ],
  CASHIER: [
    'dashboard',
    'daily_sheet',
    'pos',
    'orders',
    'deliveries',
    'fleet',
    'customers',
    'products',
    'financial',
    'cash_register',
    'fiscal',
    'reports',
  ],
  STOCK: [
    'dashboard',
    'products',
    'stock',
    'purchases',
    'suppliers',
    'reports',
  ],
  SALESPERSON: [
    'dashboard',
    'pos',
    'orders',
    'deliveries',
    'fleet',
    'customers',
    'products',
    'marketing',
  ],
  DRIVER: ['deliveries', 'fleet'],
  PENDING: [],
};

export function canAccessSection(role: UserRole, section: NavSectionId): boolean {
  return ROLE_ALLOWED_SECTIONS[role]?.includes(section) ?? false;
}

export function getDefaultSectionForRole(role: UserRole): NavSectionId {
  if (role === 'DRIVER') return 'deliveries';
  if (role === 'STOCK') return 'stock';
  if (role === 'CASHIER' || role === 'SALESPERSON') return 'pos';
  return 'dashboard';
}

export function canCancelSale(role: UserRole): boolean {
  return role === 'OWNER' || role === 'MANAGER' || role === 'CASHIER';
}

export function canAdjustStock(role: UserRole): boolean {
  return role === 'OWNER' || role === 'MANAGER' || role === 'STOCK';
}

export function canManageUsers(role: UserRole): boolean {
  return role === 'OWNER';
}

export function canManageFiscal(role: UserRole): boolean {
  return role === 'OWNER' || role === 'MANAGER';
}

export function canManageFinancial(role: UserRole): boolean {
  return role === 'OWNER' || role === 'MANAGER' || role === 'CASHIER';
}

export function canManageFleet(role: UserRole): boolean {
  return role === 'OWNER' || role === 'MANAGER';
}

export function canLogFleet(role: UserRole): boolean {
  return role === 'OWNER' || role === 'MANAGER' || role === 'CASHIER' || role === 'DRIVER';
}

