/**
 * Department colours: on the Dashboard each metric carries its department's colour and name. Always shown with the
 * name (some colours are too light to stand alone on white). Checked as a categorical palette for colour-blind
 * separation; the order here is the fixed order.
 */
export type Department = 'sales' | 'inventory' | 'finance' | 'service' | 'crm' | 'hr';

export const DEPARTMENTS: Record<Department, { label: string; colour: string }> = {
  sales: { label: 'Sales', colour: '#257de0' },
  inventory: { label: 'Inventory', colour: '#f47230' },
  finance: { label: 'Finance', colour: '#00b894' },
  service: { label: 'Service', colour: '#f2a600' },
  crm: { label: 'CRM', colour: '#ee7fac' },
  hr: { label: 'HR', colour: '#7a5af8' },
};

export const DEPARTMENT_ORDER = Object.keys(DEPARTMENTS) as Department[];
