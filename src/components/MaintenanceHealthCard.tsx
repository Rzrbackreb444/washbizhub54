import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Printer,
  Wrench,
  X,
} from 'lucide-react';
import { LOGO_ASSETS } from '../config/brand-constants';
import {
  buildMaintenanceChecklistPdfBytes,
  buildMaintenanceHealthReport,
} from '../engines/portfolio-analytics';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';

interface MaintenanceHealthCardProps {
  locations: LocationRecord[];
  equipment: EquipmentRecord[];
  selectedStoreId: string;
  onSelectStoreId: (locationId: string) => void;
  onChecklistGenerated?: (message: string) => void;
}

export default function MaintenanceHealthCard({
  locations,
  equipment,
  selectedStoreId,
  onSelectStoreId,
  onChecklistGenerated,
}: MaintenanceHealthCardProps) {
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  const report = useMemo(
    () => buildMaintenanceHealthReport(locations, equipment, selectedStoreId),
    [locations, equipment, selectedStoreId]
  );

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

  return (
    <>
      <section
        data-testid="maintenance-health-card"
        aria-label="Maintenance Health Summary"
        className="border border-slate-200 rounded-lg bg-white overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
              <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Maintenance Health</span>
            </div>
            <h2 className="text-base font-semibold text-[#0A1628] mt-0.5">
              Service Due &amp; Out-of-Service Fleet Summary
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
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

            <button
              type="button"
              onClick={handleDownloadChecklistPdf}
              className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>Generate Checklist PDF</span>
            </button>

            <button
              type="button"
              onClick={() => setPrintPreviewOpen(true)}
              className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              <span>Print Preview</span>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50">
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
                {report.healthPercent}%
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                {report.operationalCount} / {report.totalMachines} operational
              </div>
            </div>

            <div className="p-3.5 rounded-md border border-amber-200 bg-amber-50/70">
              <div className="text-[11px] font-medium text-amber-800">Service Due</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-900">
                {report.serviceDueCount}
              </div>
              <div className="text-[11px] text-amber-700 mt-0.5">Preventive queue</div>
            </div>

            <div className="p-3.5 rounded-md border border-red-200 bg-red-50/70">
              <div className="text-[11px] font-medium text-red-800">Out of Service</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-red-900">
                {report.outOfServiceCount}
              </div>
              <div className="text-[11px] text-red-700 mt-0.5">Immediate dispatch</div>
            </div>

            <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50">
              <div className="text-[11px] font-medium text-slate-500">Active Scope</div>
              <div className="mt-1 text-sm font-semibold text-[#0A1628] truncate">
                {report.scopeLabel}
              </div>
              <div className="text-[11px] text-slate-500 truncate mt-0.5">
                {report.flaggedCount} machine{report.flaggedCount === 1 ? '' : 's'} flagged
              </div>
            </div>
          </div>

          {report.flaggedItems.length === 0 ? (
            <div className="flex items-center gap-3 p-4 rounded-md border border-emerald-200 bg-emerald-50/60 text-xs text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>
                No machines are flagged as Service Due or Out of Service for{' '}
                <strong>{report.scopeLabel}</strong>. You can still generate a preventive walkthrough checklist PDF above.
              </span>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                    <th className="py-2.5 px-3">Unit</th>
                    <th className="py-2.5 px-3">Store</th>
                    <th className="py-2.5 px-3">Spec</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Recommended Checklist Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.flaggedItems.map((item) => (
                    <tr key={item.equipmentId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-semibold text-[#0A1628]">{item.label}</td>
                      <td className="py-2.5 px-3 text-slate-600">{item.storeName}</td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {item.category} · {item.capacity}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${
                            item.status === 'out_of_service'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-800'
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
              </div>

              <div className="space-y-2.5">
                {report.flaggedItems.length === 0 ? (
                  <p className="text-xs text-slate-700 border border-slate-200 rounded p-4">
                    All units operational. Complete standard preventive walkthrough: washer drain screens, dryer lint traps, payment terminal sync, and 140°F hot-water loop check.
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
