import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';

export const DEAL_PACKET_SESSION_KEY = 'wbh_deal_packet_v1';

export function saveDealPacketSession(packet: ParsedDealPacket | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!packet) {
      window.sessionStorage.removeItem(DEAL_PACKET_SESSION_KEY);
      return;
    }
    window.sessionStorage.setItem(DEAL_PACKET_SESSION_KEY, JSON.stringify(packet));
  } catch {
    // Non-blocking storage fallback
  }
}

export function readDealPacketSession(): ParsedDealPacket | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(DEAL_PACKET_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ParsedDealPacket;
    return parsed && parsed.ok === true && parsed.storeProfile ? parsed : null;
  } catch {
    return null;
  }
}
