export interface ClusterVisualSpec {
  tier: 'small' | 'medium' | 'large';
  diameterPx: number;
  background: string;
  borderColor: string;
  textColor: string;
  label: string;
  title: string;
}

/**
 * Computes consistent WashBizHub cluster badge styling and sizing
 * based on the number of grouped laundromat locations.
 */
export function getClusterVisualSpec(count: number): ClusterVisualSpec {
  const safeCount = Math.max(2, Math.floor(Number.isFinite(count) ? count : 2));

  if (safeCount >= 50) {
    return {
      tier: 'large',
      diameterPx: 48,
      background: '#0A1628',
      borderColor: '#C8A661',
      textColor: '#FFFFFF',
      label: safeCount >= 1000 ? `${Math.floor(safeCount / 100) / 10}k` : String(safeCount),
      title: `${safeCount} laundromat locations in this region — click to zoom in`,
    };
  }

  if (safeCount >= 10) {
    return {
      tier: 'medium',
      diameterPx: 42,
      background: '#132542',
      borderColor: '#C8A661',
      textColor: '#FFFFFF',
      label: String(safeCount),
      title: `${safeCount} laundromat locations in this area — click to zoom in`,
    };
  }

  return {
    tier: 'small',
    diameterPx: 36,
    background: '#0A1628',
    borderColor: '#2BB5B2',
    textColor: '#FFFFFF',
    label: String(safeCount),
    title: `${safeCount} laundromat locations grouped — click to zoom in`,
  };
}
