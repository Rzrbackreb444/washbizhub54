import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  FileDown,
  Gauge,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import { LOGO_ASSETS } from '../config/brand-constants';
import {
  buildMaintenanceChecklistPdfBytes,
  buildMaintenanceHealthReport,
  resolveEquipmentServiceIntervalHours,
  type ServiceIntervalAlert,
} from '../engines/portfolio-analytics';
import type { EquipmentRecord, EquipmentStatus, LocationRecord } from '../types/washbiz';
import AnimatedCounter from './ui/AnimatedCounter';

const ACK_STORAGE_KEY = 'wbh_service_interval_alert_acks_v1';

interface MaintenanceHealthCardProps {
  locations: LocationRecord[];
  equipment: EquipmentRecord[];
  selectedStoreId: string;
  onSelectStoreId: (locationId: string) => void;
  onChecklistGenerated?: (message: string) => void;
  onUpdateEquipmentHours?: (
    equipmentId: string,
    updates: {
      operatingHours: number;
      serviceIntervalHours: number;
      status?: EquipmentStatus;
    }
  ) => Promise<void>;
  onFlagServiceDue?: (equipmentId: string) => Promise<void>;
  onLogServiceReset?: (equipmentId: string, serviceIntervalHours: number) => Promise<void>;
}

function loadAcknowledgedMap(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ACK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        result[key] = val;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function formatHours(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')} hrs`;
}

export default function MaintenanceHealthCard({
  locations,
  equipment,
  selectedStoreId,
  onSelectStoreId,
  onChecklistGenerated,
  onUpdateEquipmentHours,
  onFlagServiceDue,
  onLogServiceReset,
}: MaintenanceHealthCardProps) {
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [meterDrawerOpen, setMeterDrawerOpen] = useState(false);
  const [showAcknowledged, setShowAcknowledged] = useState(false);
  const [ackHoursByEquipment, setAckHoursByEquipment] = useState<Record<string, number>>(() =>
    loadAcknowledgedMap()
  );
  const [busyEquipmentId, setBusyEquipmentId] = useState<string | null>(null);
  const [editingMeterId, setEditingMeterId] = useState<string | null>(null);
  const [meterHoursDraft, setMeterHoursDraft] = useState<string>('');
  const [meterIntervalDraft, setMeterIntervalDraft] = useState<string>('');
  const [meterFormError, setMeterFormError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const report = useMemo(
    () => buildMaintenanceHealthReport(locations, equipment, selectedStoreId),
    [locations, equipment, selectedStoreId]
  );

  const scopedEquipment = useMemo(
    () =>
      selectedStoreId === 'all'
        ? equipment
        : equipment.filter((eq) => eq.locationId === selectedStoreId),
    [equipment, selectedStoreId]
  );

  const locationById = useMemo(
    () => new globalThis.Map<string, LocationRecord>(locations.map((loc) => [loc.id, loc])),
    [locations]
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(ACK_STORAGE_KEY, JSON.stringify(ackHoursByEquipment));
    } catch {
      // ignore storage write failures in private browsing
    }
  }, [ackHoursByEquipment]);

  // Separate active vs acknowledged alerts: an acknowledgement expires automatically
  // if the machine's logged operating hours advance beyond the acknowledged reading.
  const { activeAlerts, acknowledgedAlerts } = useMemo(() => {
    const active: ServiceIntervalAlert[] = [];
    const acknowledged: ServiceIntervalAlert[] = [];
    for (const alert of report.intervalAlerts) {
      const ackAtHours = ackHoursByEquipment[alert.equipmentId];
      if (typeof ackAtHours === 'number' && alert.operatingHours <= ackAtHours) {
        acknowledged.push(alert);
      } else {
        active.push(alert);
      }
    }
    return { activeAlerts: active, acknowledgedAlerts: acknowledged };
  }, [report.intervalAlerts, ackHoursByEquipment]);

  const displayedAlerts = showAcknowledged ? report.intervalAlerts : activeAlerts;

  function handleAcknowledgeAlert(alert: ServiceIntervalAlert) {
    setAckHoursByEquipment((prev) => ({
      ...prev,
      [alert.equipmentId]: alert.operatingHours,
    }));
    setActionNotice(
      `Acknowledged ${alert.label} at ${formatHours(alert.operatingHours)}. Alert will automatically re-trigger if hours climb higher.`
    );
  }

  function handleRestoreAcknowledged() {
    setAckHoursByEquipment({});
    setShowAcknowledged(false);
  }

  function openInlineMeterEditor(item: EquipmentRecord) {
    setMeterFormError(null);
    setEditingMeterId(item.id);
    setMeterHoursDraft(
      typeof item.operatingHours === 'number' ? String(Math.round(item.operatingHours)) : ''
    );
    setMeterIntervalDraft(String(resolveEquipmentServiceIntervalHours(item)));
  }

  async function handleSaveInlineMeter(item: EquipmentRecord) {
    if (!onUpdateEquipmentHours) return;
    const parsedHours = Number(meterHoursDraft);
    const parsedInterval = Number(meterIntervalDraft);

    if (
      meterHoursDraft.trim() === '' ||
      !Number.isFinite(parsedHours) ||
      parsedHours < 0 ||
      parsedHours > 250000
    ) {
      setMeterFormError('Operating hours must be between 0 and 250,000.');
      return;
    }
    if (!Number.isFinite(parsedInterval) || parsedInterval < 50 || parsedInterval > 50000) {
      setMeterFormError('Service interval must be between 50 and 50,000 hours.');
      return;
    }

    const roundedHours = Math.round(parsedHours);
    const roundedInterval = Math.round(parsedInterval);
    setMeterFormError(null);
    setBusyEquipmentId(item.id);
    try {
      await onUpdateEquipmentHours(item.id, {
        operatingHours: roundedHours,
        serviceIntervalHours: roundedInterval,
      });
      // Clear any previous snooze if new hours exceed it
      setAckHoursByEquipment((prev) => {
        const next = { ...prev };
        if (typeof next[item.id] === 'number' && roundedHours > next[item.id]) {
          delete next[item.id];
        }
        return next;
      });
      setEditingMeterId(null);
      setActionNotice(
        roundedHours >= roundedInterval
          ? `Updated ${item.label} to ${formatHours(roundedHours)} — automated service alert triggered (interval ${formatHours(roundedInterval)}).`
          : `Saved ${item.label} hour meter (${formatHours(roundedHours)} / ${formatHours(roundedInterval)}).`
      );
    } finally {
      setBusyEquipmentId(null);
    }
  }

  async function handleFlagAlertServiceDue(alert: ServiceIntervalAlert) {
    if (!onFlagServiceDue) return;
    setBusyEquipmentId(alert.equipmentId);
    try {
      await onFlagServiceDue(alert.equipmentId);
      setActionNotice(`Flagged ${alert.label} as Service Due in your floor fleet.`);
    } finally {
      setBusyEquipmentId(null);
    }
  }

  async function handleResetAlertService(alert: ServiceIntervalAlert) {
    if (!onLogServiceReset) return;
    setBusyEquipmentId(alert.equipmentId);
    try {
      await onLogServiceReset(alert.equipmentId, alert.serviceIntervalHours);
      setAckHoursByEquipment((prev) => {
        const next = { ...prev };
        delete next[alert.equipmentId];
        return next;
      });
      setActionNotice(
        `Logged PM service for ${alert.label} — operating hours reset to 0 hrs and status set to Operational.`
      );
    } finally {
      setBusyEquipmentId(null);
    }
  }

  function handleDownloadChecklistPdf() {
    const pdfBytes = buildMaintenanceChecklistPdfBytes(report);
    const pdfCopy = new Uint8Array(pdfBytes.byteLength);
    pdfCopy.set(pdfBytes);
    const blob = new Blob([pdfCopy.buffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const slug = report.scopeLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 40);
    const filename = `washbizhub-maintenance-checklist-${slug || 'store'}.pdf`;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    onChecklistGenerated?.(
      `Generated maintenance checklist PDF for ${report.scopeLabel} (${filename}).`
    );
  }

  const hasOverdueAlerts = report.overdueIntervalCount > 0;

  return (
    <>
      <section
        data-testid="maintenance-health-card"
        aria-label="Maintenance Health Summary"
        className="border border-slate-200 rounded-lg bg-white overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1B7A78]">
              <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Maintenance Health</span>
              {report.monitoredHoursCount > 0 && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-500 font-mono tabular-nums font-medium">
                    {report.monitoredHoursCount} hour meter{report.monitoredHoursCount === 1 ? '' : 's'} active
                  </span>
                </>
              )}
            </div>
            <h2 className="text-base font-semibold text-[#0A1628] mt-0.5">
              Service Due, Operating-Hour Alerts &amp; Fleet Readiness
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="maintenance-store-select" className="sr-only">
              Select store for maintenance checklist
            </label>
            <select
              id="maintenance-store-select"
              value={selectedStoreId}
              onChange={(e) => onSelectStoreId(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-md bg-white text-[#0A1628]"
            >
              <option value="all">All Portfolio Stores ({locations.length})</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>

            {onUpdateEquipmentHours && scopedEquipment.length > 0 && (
              <button
                type="button"
                data-testid="maintenance-toggle-hour-meters"
                onClick={() => setMeterDrawerOpen((prev) => !prev)}
                className={`min-h-[38px] px-3 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  meterDrawerOpen
                    ? 'border-[#0A1628] bg-[#0A1628] text-white'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-[#0A1628]'
                }`}
              >
                <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{meterDrawerOpen ? 'Hide Hour Meters' : 'Log Hour Meters'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadChecklistPdf}
              className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>Generate Checklist PDF</span>
            </button>

            <button
              type="button"
              onClick={() => setPrintPreviewOpen(true)}
              className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              <span>Print Preview</span>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {actionNotice && (
            <div
              role="status"
              className="wbh-enter flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 text-xs font-medium text-emerald-900"
            >
              <span className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>{actionNotice}</span>
              </span>
              <button
                type="button"
                onClick={() => setActionNotice(null)}
                aria-label="Dismiss maintenance update"
                className="text-emerald-700 hover:text-emerald-950 p-1 rounded"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Automated Operating-Hours Service Interval Notification Center */}
          {report.intervalAlerts.length > 0 && (
            <div
              data-testid="service-interval-alerts-panel"
              role="alert"
              aria-live="polite"
              className={`wbh-enter rounded-md border overflow-hidden ${
                hasOverdueAlerts
                  ? 'border-red-200 bg-red-50/55'
                  : 'border-amber-200 bg-amber-50/60'
              }`}
            >
              <div
                className={`px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b ${
                  hasOverdueAlerts ? 'border-red-200/80' : 'border-amber-200/80'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <BellRing
                    className={`w-4 h-4 shrink-0 ${
                      hasOverdueAlerts ? 'text-red-700' : 'text-amber-700'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[#0A1628]">
                    Automated Service Interval Alerts
                  </span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {[
                      report.criticalOverdueCount > 0
                        ? `${report.criticalOverdueCount} critical (≥125%)`
                        : null,
                      report.overdueIntervalCount - report.criticalOverdueCount > 0
                        ? `${report.overdueIntervalCount - report.criticalOverdueCount} interval exceeded`
                        : null,
                      report.approachingIntervalCount > 0
                        ? `${report.approachingIntervalCount} approaching (≥90%)`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>

                {acknowledgedAlerts.length > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowAcknowledged((prev) => !prev)}
                      className="text-slate-700 hover:text-[#0A1628] font-medium underline underline-offset-2 whitespace-nowrap"
                    >
                      {showAcknowledged
                        ? `Hide ${acknowledgedAlerts.length} acknowledged`
                        : `Show ${acknowledgedAlerts.length} acknowledged`}
                    </button>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={handleRestoreAcknowledged}
                      className="text-slate-600 hover:text-[#0A1628] font-medium whitespace-nowrap"
                    >
                      Restore all
                    </button>
                  </div>
                )}
              </div>

              {displayedAlerts.length === 0 ? (
                <div className="px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    All {acknowledgedAlerts.length} interval alert
                    {acknowledgedAlerts.length === 1 ? '' : 's'} acknowledged at their current hour
                    readings. Alerts automatically return if hours increase further.
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAcknowledged(true)}
                    className="font-semibold text-[#0A1628] underline underline-offset-2 whitespace-nowrap"
                  >
                    Review acknowledged
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-200/80 bg-white/85">
                  {displayedAlerts.map((alert) => {
                    const isAcknowledged =
                      typeof ackHoursByEquipment[alert.equipmentId] === 'number' &&
                      alert.operatingHours <= ackHoursByEquipment[alert.equipmentId];
                    const isBusy = busyEquipmentId === alert.equipmentId;
                    const barWidth = Math.min(100, Math.max(6, alert.utilizationPercent));
                    const isCritical = alert.severity === 'critical';
                    const isOverdue = alert.severity === 'overdue' || isCritical;
                    const sourceMachine = scopedEquipment.find((eq) => eq.id === alert.equipmentId);
                    const isEditing = editingMeterId === alert.equipmentId;

                    return (
                      <li
                        key={alert.equipmentId}
                        data-testid={`service-interval-alert-${alert.equipmentId}`}
                        className={`px-4 py-3 space-y-2.5 transition-opacity duration-150 ${
                          isAcknowledged ? 'opacity-70' : 'opacity-100'
                        }`}
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="min-w-0 space-y-1 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span
                                className={`inline-flex items-center gap-1 font-semibold ${
                                  isCritical
                                    ? 'text-red-700'
                                    : isOverdue
                                      ? 'text-red-700'
                                      : 'text-amber-800'
                                }`}
                              >
                                {isOverdue ? (
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                )}
                                <span>
                                  {isCritical
                                    ? 'Critical Overdue'
                                    : isOverdue
                                      ? 'Service Interval Exceeded'
                                      : 'Approaching Service Interval'}
                                </span>
                              </span>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-[#0A1628]">{alert.label}</span>
                              <span className="text-slate-500">
                                {alert.storeName} · {alert.category} ({alert.capacity})
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                              <div className="w-36 sm:w-44 h-1.5 bg-slate-200 rounded-full overflow-hidden shrink-0">
                                <div
                                  className={`h-full rounded-full transition-[width] duration-300 ${
                                    isOverdue ? 'bg-red-600' : 'bg-amber-500'
                                  }`}
                                  style={{ width: `${barWidth}%` }}
                                />
                              </div>
                              <span className="text-xs font-mono tabular-nums text-[#0A1628] font-medium">
                                {formatHours(alert.operatingHours)} / {formatHours(alert.serviceIntervalHours)}
                              </span>
                              <span
                                className={`text-xs font-mono tabular-nums font-semibold ${
                                  isOverdue ? 'text-red-700' : 'text-amber-800'
                                }`}
                              >
                                {alert.hoursOverdue > 0
                                  ? `+${alert.hoursOverdue.toLocaleString('en-US')} hrs overdue (${alert.utilizationPercent}%)`
                                  : alert.hoursOverdue === 0
                                    ? `Interval reached (${alert.utilizationPercent}%)`
                                    : `${Math.abs(alert.hoursOverdue).toLocaleString('en-US')} hrs remaining (${alert.utilizationPercent}%)`}
                              </span>
                            </div>

                            <p className="text-xs text-slate-600">{alert.recommendedAction}</p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {onFlagServiceDue &&
                              alert.status === 'operational' &&
                              alert.hoursOverdue >= 0 && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleFlagAlertServiceDue(alert)}
                                  className="min-h-[34px] px-2.5 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                                >
                                  Flag Service Due
                                </button>
                              )}
                            {onLogServiceReset && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleResetAlertService(alert)}
                                className="min-h-[34px] px-2.5 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#132542] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                              >
                                <RotateCcw className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                                <span>Mark Serviced (0h)</span>
                              </button>
                            )}
                            {onUpdateEquipmentHours && sourceMachine && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  isEditing
                                    ? setEditingMeterId(null)
                                    : openInlineMeterEditor(sourceMachine)
                                }
                                className="min-h-[34px] px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-medium whitespace-nowrap shrink-0"
                              >
                                {isEditing ? 'Close' : 'Edit Hours'}
                              </button>
                            )}
                            {!isAcknowledged && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAcknowledgeAlert(alert)}
                                className="min-h-[34px] px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-[#0A1628] text-xs font-medium whitespace-nowrap shrink-0"
                              >
                                Acknowledge
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditing && sourceMachine && (
                          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-end gap-2.5">
                            <div>
                              <label
                                htmlFor={`alert-hours-${sourceMachine.id}`}
                                className="block text-[11px] font-medium text-slate-600 mb-1"
                              >
                                Operating Hours
                              </label>
                              <input
                                id={`alert-hours-${sourceMachine.id}`}
                                type="number"
                                min="0"
                                max="250000"
                                step="10"
                                value={meterHoursDraft}
                                onChange={(e) => setMeterHoursDraft(e.target.value)}
                                className="w-32 min-h-[36px] px-2.5 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md bg-white"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`alert-interval-${sourceMachine.id}`}
                                className="block text-[11px] font-medium text-slate-600 mb-1"
                              >
                                Service Interval (hrs)
                              </label>
                              <input
                                id={`alert-interval-${sourceMachine.id}`}
                                type="number"
                                min="50"
                                max="50000"
                                step="50"
                                value={meterIntervalDraft}
                                onChange={(e) => setMeterIntervalDraft(e.target.value)}
                                className="w-36 min-h-[36px] px-2.5 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md bg-white"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveInlineMeter(sourceMachine)}
                              className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#1B7A78] hover:bg-[#156462] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
                            >
                              Save Meter
                            </button>
                            {meterFormError && (
                              <span className="text-xs text-red-700 font-medium">
                                {meterFormError}
                              </span>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* 4-Card Maintenance Summary Strip with Smooth Counter Transitions */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="wbh-hover-elevate-card p-3.5 rounded-md border border-slate-200 bg-slate-50">
              <div className="text-[11px] font-medium text-slate-500">Fleet Health</div>
              <div
                className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                  report.healthPercent >= 90
                    ? 'text-emerald-700'
                    : report.healthPercent >= 70
                      ? 'text-amber-700'
                      : 'text-red-700'
                }`}
              >
                <AnimatedCounter
                  value={report.healthPercent}
                  formatter={(n) => `${Math.round(n)}%`}
                />
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                {report.operationalCount} / {report.totalMachines} operational
              </div>
            </div>

            <div className="wbh-hover-elevate-card p-3.5 rounded-md border border-amber-200 bg-amber-50/70">
              <div className="text-[11px] font-medium text-amber-800">Service Due</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-900">
                <AnimatedCounter value={report.serviceDueCount} />
              </div>
              <div className="text-[11px] text-amber-700 mt-0.5">Preventive queue</div>
            </div>

            <div className="wbh-hover-elevate-card p-3.5 rounded-md border border-red-200 bg-red-50/70">
              <div className="text-[11px] font-medium text-red-800">Out of Service</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-red-900">
                <AnimatedCounter value={report.outOfServiceCount} />
              </div>
              <div className="text-[11px] text-red-700 mt-0.5">Immediate dispatch</div>
            </div>

            <div
              className={`wbh-hover-elevate-card p-3.5 rounded-md border ${
                report.overdueIntervalCount > 0
                  ? 'border-red-200 bg-red-50/60'
                  : report.approachingIntervalCount > 0
                    ? 'border-amber-200 bg-amber-50/60'
                    : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-600">Interval Alerts</div>
              <div
                className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                  report.overdueIntervalCount > 0
                    ? 'text-red-800'
                    : report.approachingIntervalCount > 0
                      ? 'text-amber-800'
                      : 'text-[#0A1628]'
                }`}
              >
                <AnimatedCounter value={report.overdueIntervalCount} />
              </div>
              <div className="text-[11px] text-slate-500 truncate mt-0.5">
                {report.overdueIntervalCount > 0
                  ? `${report.overdueIntervalCount} past PM hours · ${report.scopeLabel}`
                  : report.approachingIntervalCount > 0
                    ? `${report.approachingIntervalCount} nearing PM interval`
                    : report.monitoredHoursCount > 0
                      ? `All ${report.monitoredHoursCount} metered units within interval`
                      : report.scopeLabel}
              </div>
            </div>
          </div>

          {/* Prompt to log hour meters when machines exist without operating hours */}
          {onUpdateEquipmentHours &&
            scopedEquipment.length > 0 &&
            report.monitoredHoursCount === 0 &&
            !meterDrawerOpen && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-md border border-slate-200 bg-[#F8FAFC] text-xs text-slate-700">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
                  <span>
                    Enable automated operating-hour alerts by logging current hour-meter readings on
                    your tracked machines (OEM defaults: 1,500h washers · 1,000h dryers).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMeterDrawerOpen(true)}
                  className="min-h-[34px] px-3 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] font-semibold whitespace-nowrap shrink-0"
                >
                  Log Hour Meters
                </button>
              </div>
            )}

          {/* Collapsible Machine Operating-Hours & Interval Manager */}
          {meterDrawerOpen && onUpdateEquipmentHours && scopedEquipment.length > 0 && (
            <div
              data-testid="maintenance-hour-meter-drawer"
              className="wbh-enter border border-slate-200 rounded-md overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0A1628]">
                  Machine Operating Hours &amp; Automated PM Thresholds ({scopedEquipment.length})
                </span>
                <span className="text-slate-500">
                  Alerts fire automatically at 90% (approaching), 100% (exceeded), and 125% (critical).
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white text-slate-500 font-medium">
                      <th className="py-2 px-3">Unit</th>
                      <th className="py-2 px-3">Store</th>
                      <th className="py-2 px-3">Logged Hours</th>
                      <th className="py-2 px-3">Service Interval</th>
                      <th className="py-2 px-3 text-right">Update</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {scopedEquipment.map((item) => {
                      const interval = resolveEquipmentServiceIntervalHours(item);
                      const loggedHours =
                        typeof item.operatingHours === 'number' &&
                        Number.isFinite(item.operatingHours)
                          ? Math.round(item.operatingHours)
                          : null;
                      const isOverdue = loggedHours !== null && loggedHours >= interval;
                      const isApproaching =
                        loggedHours !== null &&
                        loggedHours < interval &&
                        loggedHours / interval >= 0.9;
                      const isEditing = editingMeterId === item.id;
                      const isBusy = busyEquipmentId === item.id;

                      return (
                        <tr key={item.id} className="wbh-hover-elevate-row bg-white">
                          <td className="py-2.5 px-3 font-medium text-[#0A1628]">
                            {item.label}
                            <span className="block text-[11px] font-normal text-slate-500">
                              {item.category} · {item.capacity}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {locationById.get(item.locationId)?.name ?? 'Unassigned'}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">
                            {isEditing ? (
                              <input
                                type="number"
                                min="0"
                                max="250000"
                                step="10"
                                aria-label={`Operating hours for ${item.label}`}
                                value={meterHoursDraft}
                                onChange={(e) => setMeterHoursDraft(e.target.value)}
                                placeholder="e.g. 1650"
                                className="w-28 min-h-[34px] px-2 py-1 text-xs border border-slate-300 rounded"
                              />
                            ) : loggedHours !== null ? (
                              <span
                                className={
                                  isOverdue
                                    ? 'font-semibold text-red-700'
                                    : isApproaching
                                      ? 'font-semibold text-amber-800'
                                      : 'text-[#0A1628]'
                                }
                              >
                                {formatHours(loggedHours)}
                              </span>
                            ) : (
                              <span className="text-slate-400">Not logged</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                            {isEditing ? (
                              <input
                                type="number"
                                min="50"
                                max="50000"
                                step="50"
                                aria-label={`Service interval hours for ${item.label}`}
                                value={meterIntervalDraft}
                                onChange={(e) => setMeterIntervalDraft(e.target.value)}
                                className="w-28 min-h-[34px] px-2 py-1 text-xs border border-slate-300 rounded"
                              />
                            ) : (
                              <span>
                                {formatHours(interval)}
                                {typeof item.serviceIntervalHours !== 'number' && (
                                  <span className="text-slate-400"> (default)</span>
                                )}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSaveInlineMeter(item)}
                                  className="min-h-[32px] px-2.5 py-1 rounded bg-[#0A1628] text-white font-semibold hover:bg-[#132542] disabled:opacity-50"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMeterId(null);
                                    setMeterFormError(null);
                                  }}
                                  className="min-h-[32px] px-2 py-1 rounded border border-slate-200 text-slate-600 hover:text-[#0A1628]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openInlineMeterEditor(item)}
                                className="min-h-[32px] px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[#0A1628] font-medium"
                              >
                                {loggedHours !== null ? 'Update' : 'Set Hours'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {meterFormError && (
                <div className="px-4 py-2 bg-red-50 border-t border-red-200 text-xs text-red-700 font-medium">
                  {meterFormError}
                </div>
              )}
            </div>
          )}

          {report.flaggedItems.length === 0 ? (
            <div className="flex items-center gap-3 p-4 rounded-md border border-emerald-200 bg-emerald-50/60 text-xs text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>
                No machines are flagged as Service Due or Out of Service for{' '}
                <strong>{report.scopeLabel}</strong>. You can still generate a preventive walkthrough
                checklist PDF above.
              </span>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-left border-separate border-spacing-0 text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 font-medium [&>th]:border-b [&>th]:border-slate-200">
                    <th className="py-2.5 px-3">Unit</th>
                    <th className="py-2.5 px-3">Store</th>
                    <th className="py-2.5 px-3">Spec</th>
                    <th className="py-2.5 px-3">Hours / Interval</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Recommended Checklist Action</th>
                  </tr>
                </thead>
                <tbody>
                  {report.flaggedItems.map((item) => (
                    <tr key={item.equipmentId} className="wbh-hover-elevate-row bg-white [&>td]:border-b [&>td]:border-slate-200/90">
                      <td className="py-2.5 px-3 font-semibold text-[#0A1628]">{item.label}</td>
                      <td className="py-2.5 px-3 text-slate-600">{item.storeName}</td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {item.category} · {item.capacity}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                        {typeof item.operatingHours === 'number' &&
                        typeof item.serviceIntervalHours === 'number' ? (
                          <span
                            className={
                              (item.hoursOverdue ?? 0) >= 0
                                ? 'font-semibold text-red-700'
                                : 'text-slate-600'
                            }
                          >
                            {item.operatingHours.toLocaleString('en-US')} /{' '}
                            {item.serviceIntervalHours.toLocaleString('en-US')}h
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            item.status === 'out_of_service' ? 'text-red-700' : 'text-amber-800'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                          {item.status === 'out_of_service' ? 'Out of Service' : 'Service Due'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{item.recommendedAction}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {printPreviewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="maintenance-checklist-preview-title"
          className="fixed inset-0 z-50 bg-slate-900/60 overflow-y-auto p-4 sm:p-6 flex items-start justify-center dossier-print-overlay"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-3xl w-full shadow-2xl overflow-hidden my-auto dossier-print-sheet">
            <div className="px-5 py-3.5 bg-[#0A1628] text-white flex flex-wrap items-center justify-between gap-3 no-print">
              <div>
                <h3 id="maintenance-checklist-preview-title" className="text-sm font-bold">
                  Maintenance Checklist PDF Preview
                </h3>
                <p className="text-[11px] text-slate-300">
                  {report.scopeLabel} · Ready for dispatch or print
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadChecklistPdf}
                  className="min-h-[34px] px-3 py-1.5 rounded-md border border-white/25 hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download .PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[34px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#B8964F] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  aria-label="Close maintenance checklist preview"
                  className="p-1.5 rounded hover:bg-white/10 text-white/80 hover:text-white"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-5 bg-white text-[#0A1628]">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A1628] pb-4">
                <div className="h-10 w-44 overflow-hidden flex items-center">
                  <img
                    src={LOGO_ASSETS.horizontal}
                    alt="WashBizHub"
                    className="w-full h-full object-contain object-left scale-125 origin-left"
                  />
                </div>
                <div className="text-right text-xs text-slate-600">
                  <div className="font-bold uppercase tracking-wider text-[#0A1628]">
                    Technician Maintenance Checklist
                  </div>
                  <div className="font-mono mt-0.5">
                    {report.scopeLabel} · {new Date().toLocaleDateString()}
                  </div>
                </div>
              </div>

              <div className="text-xs text-slate-600">
                <strong className="text-[#0A1628]">Location:</strong> {report.scopeAddress} ·{' '}
                <strong className="text-[#0A1628]">Fleet Health:</strong> {report.healthPercent}% (
                {report.operationalCount} of {report.totalMachines} operational)
                {report.overdueIntervalCount > 0 && (
                  <>
                    {' '}
                    · <strong className="text-red-700">Overdue PM Intervals:</strong>{' '}
                    {report.overdueIntervalCount}
                  </>
                )}
              </div>

              <div className="space-y-2.5">
                {report.flaggedItems.length === 0 ? (
                  <p className="text-xs text-slate-700 border border-slate-200 rounded p-4">
                    All units operational. Complete standard preventive walkthrough: washer drain
                    screens, dryer lint traps, payment terminal sync, and 140°F hot-water loop check.
                  </p>
                ) : (
                  report.flaggedItems.map((item, idx) => (
                    <div
                      key={item.equipmentId}
                      className="border border-slate-200 rounded-md p-3 flex items-start gap-3 text-xs"
                    >
                      <span className="w-4 h-4 mt-0.5 border-2 border-slate-400 rounded-sm shrink-0" />
                      <div className="flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#0A1628]">
                            {idx + 1}. {item.label} ({item.category} · {item.capacity})
                          </span>
                          <span className="font-semibold text-amber-800">
                            {item.status === 'out_of_service' ? 'OUT OF SERVICE' : 'SERVICE DUE'} ·{' '}
                            {item.storeName}
                          </span>
                        </div>
                        <div className="text-slate-600">{item.recommendedAction}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {report.intervalAlerts.filter((a) => a.hoursOverdue >= 0).length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-red-700">
                    Operating Hours Exceeding Service Interval
                  </div>
                  {report.intervalAlerts
                    .filter((a) => a.hoursOverdue >= 0)
                    .map((alert, idx) => (
                      <div
                        key={alert.equipmentId}
                        className="border border-red-200 rounded-md p-3 flex items-start gap-3 text-xs"
                      >
                        <span className="w-4 h-4 mt-0.5 border-2 border-red-400 rounded-sm shrink-0" />
                        <div className="flex-1 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-[#0A1628]">
                              {idx + 1}. {alert.label} ({alert.storeName})
                            </span>
                            <span className="font-mono font-semibold text-red-700">
                              {formatHours(alert.operatingHours)} / {formatHours(alert.serviceIntervalHours)}{' '}
                              (+{alert.hoursOverdue}h overdue)
                            </span>
                          </div>
                          <div className="text-slate-600">{alert.recommendedAction}</div>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 flex flex-wrap justify-between gap-4 text-xs text-slate-600">
                <span>Technician Signature: ___________________________</span>
                <span>Date Completed: ________________</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
