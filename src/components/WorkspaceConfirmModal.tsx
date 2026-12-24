import { AlertTriangle, ShieldCheck, X } from 'lucide-react';
import { useFocusTrap } from '../lib/useFocusTrap';

export interface WorkspaceConfirmPayload {
  title: string;
  actionLabel: string;
  targetDescription: string;
  affectedDetails: string[];
  tone?: 'warning' | 'danger';
  onConfirm: () => Promise<void> | void;
}

interface WorkspaceConfirmModalProps {
  pending: WorkspaceConfirmPayload | null;
  busy?: boolean;
  onCancel: () => void;
}

export default function WorkspaceConfirmModal({
  pending,
  busy = false,
  onCancel,
}: WorkspaceConfirmModalProps) {
  const dialogRef = useFocusTrap<HTMLDivElement>(Boolean(pending), onCancel);

  if (!pending) return null;

  const isDanger = pending.tone === 'danger';

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-confirm-title"
      data-testid="workspace-confirm-modal"
      className="fixed inset-0 z-50 bg-[#0A1628]/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="bg-[#0A1628] px-5 py-4 flex items-start justify-between gap-3 border-b border-[#C8A661]/30">
          <div className="flex items-start gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                isDanger
                  ? 'bg-red-500/20 text-red-300 border border-red-400/40'
                  : 'bg-[#C8A661]/20 text-[#E5C989] border border-[#C8A661]/40'
              }`}
            >
              {isDanger ? (
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#C8A661]">
                Google Workspace Confirmation
              </div>
              <h2 id="workspace-confirm-title" className="text-base font-bold text-white mt-0.5">
                {pending.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Cancel Google Workspace action"
            className="p-1 text-slate-300 hover:text-white disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs text-slate-700">
          <p className="font-medium text-[#0A1628] leading-relaxed">
            {pending.targetDescription}
          </p>

          {pending.affectedDetails.length > 0 && (
            <ul className="rounded-md bg-[#F8FAFC] border border-slate-200 p-3 space-y-1.5 text-[11px] text-slate-600">
              {pending.affectedDetails.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="text-[#C8A661] font-bold">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={busy}
              data-testid="workspace-confirm-cancel"
              onClick={onCancel}
              className="min-h-[38px] px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              data-testid="workspace-confirm-execute"
              onClick={() => void pending.onConfirm()}
              className={`min-h-[38px] px-4 py-2 rounded-md text-xs font-bold disabled:opacity-50 transition-colors ${
                isDanger
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-[#0A1628] hover:bg-[#1B365D] text-[#E5C989]'
              }`}
            >
              {busy ? 'Applying...' : pending.actionLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
