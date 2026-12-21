export type WorkspaceSection =
  | 'broker-desk'
  | 'deal-scout'
  | 'buyer-mandates'
  | 'analytics'
  | 'buyers-crm'
  | 'funding-leads'
  | 'deal-dossier'
  | 'underwriting'
  | 'email-automation'
  | 'content-seo'
  | 'partner-menu'
  | 'cleanbi'
  | 'calculators'
  | 'google-workspace'
  | 'diagnostics'
  | 'catalog'
  | 'markets'
  | 'overview';

export type LocationStatus = 'active' | 'setup' | 'maintenance';

export type EquipmentCategory = 'Washer' | 'Dryer' | 'Payment Terminal' | 'Water Heater' | 'Other';

export type EquipmentStatus = 'operational' | 'service_due' | 'out_of_service';

export interface LocationRecord {
  id: string;
  name: string;
  address: string;
  status: LocationStatus;
  monthlyRent: number;
  leaseExpirationDate?: string;
  leaseNotes?: string;
  createdAt: string;
  tags?: string[];
  cleanbiScore?: number;
  monthlyRevenue?: number;
  estimatedValue?: number;
  previousPerformanceScore?: number;
  previousMonthlyRevenue?: number;
}

export interface EquipmentRecord {
  id: string;
  locationId: string;
  label: string;
  category: EquipmentCategory;
  capacity: string;
  status: EquipmentStatus;
  vendPrice: number;
  operatingHours?: number;
  serviceIntervalHours?: number;
  createdAt: string;
}

export interface WashBizState {
  locations: LocationRecord[];
  equipment: EquipmentRecord[];
}
