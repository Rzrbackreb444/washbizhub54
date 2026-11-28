export type WorkspaceSection =
  | 'broker-desk'
  | 'deal-dossier'
  | 'underwriting'
  | 'email-automation'
  | 'partner-menu'
  | 'cleanbi'
  | 'calculators'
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
  createdAt: string;
}

export interface EquipmentRecord {
  id: string;
  locationId: string;
  label: string;
  category: EquipmentCategory;
  capacity: string;
  status: EquipmentStatus;
  vendPrice: number;
  createdAt: string;
}

export interface WashBizState {
  locations: LocationRecord[];
  equipment: EquipmentRecord[];
}
