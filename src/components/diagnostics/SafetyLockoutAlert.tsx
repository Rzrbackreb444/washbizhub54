import { Flame, ShieldAlert, Droplets, Zap, Cog } from 'lucide-react';

export type SafetyHazardType = 'electrical' | 'gas' | 'water_scald' | 'mechanical';

interface SafetyLockoutAlertProps {
  hazards?: SafetyHazardType[];
  contextText?: string;
  machineType?: string;
  compact?: boolean;
}

const HAZARD_META: Record<
  SafetyHazardType,
  {
    label: string;
    detail: string;
    Icon: typeof Zap;
  }
> = {
  electrical: {
    label: '208V / 240V / 3-Phase Electrical',
    detail:
      'Disconnect breaker and apply LOTO before opening control panels. Allow VFD/inverter bus capacitors 5+ minutes to discharge and verify 0V with a multimeter.',
    Icon: Zap,
  },
  gas: {
    label: 'Natural Gas / LP Ignition & Vent',
    detail:
      'Shut off the manual gas cock before servicing valves, igniters, or sail switches. Never bypass high-limit thermostats or airflow safety switches.',
    Icon: Flame,
  },
  water_scald: {
    label: 'Hot Water & Pressurized Lines',
    detail:
      'Close hot/cold supply shutoff valves and relieve hose pressure before removing fill valves, sumps, or drain pumps. Verify drum temperature before opening jammed doors.',
    Icon: Droplets,
  },
  mechanical: {
    label: 'High-Spin Drum & Belt Pinch Points',
    detail:
      'Confirm full basket stop before reaching near belts, pulleys, or door interlocks. Support heavy cylinders before loosening bearing housings or trunnion bolts.',
    Icon: Cog,
  },
};

export function inferClientSafetyHazards(
  contextText?: string,
  machineType?: string
): SafetyHazardType[] {
  const lower = `${contextText ?? ''} ${machineType ?? ''}`.toLowerCase();
  const found = new Set<SafetyHazardType>();

  if (
    /208v|240v|3-phase|inverter|vfd|board|pcb|relay|fuse|breaker|power|motor|wiring|short|payment|nayax|payrange/.test(
      lower
    )
  ) {
    found.add('electrical');
  }
  if (/gas|ignit|burner|flame|airflow|sail|high.?limit|overheat|dryer|vent|heat|thermostat/.test(lower)) {
    found.add('gas');
  }
  if (/water|scald|steam|fill|drain|flood|leak|hose|sump|pressure|valve/.test(lower)) {
    found.add('water_scald');
  }
  if (/bearing|trunnion|belt|pulley|drum|spin|door|lock|latch|unbalance|shock|vibrat/.test(lower)) {
    found.add('mechanical');
  }

  if (found.size === 0) {
    found.add('electrical');
  }
  return Array.from(found);
}

export default function SafetyLockoutAlert({
  hazards,
  contextText,
  machineType,
  compact = false,
}: SafetyLockoutAlertProps) {
  const activeHazards =
    hazards && hazards.length > 0 ? hazards : inferClientSafetyHazards(contextText, machineType);

  return (
    <aside
      role="note"
      aria-label="Commercial equipment safety lockout protocol"
      className={`rounded-xl bg-red-950/35 border border-red-500/40 ${compact ? 'p-4 space-y-2.5' : 'p-5 space-y-3'}`}
    >
      <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-red-300 font-bold">
        <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Field Safety &amp; Lockout / Tagout (LOTO) Protocol</span>
      </div>
      <div className={`grid grid-cols-1 ${activeHazards.length > 1 ? 'md:grid-cols-2' : ''} gap-3`}>
        {activeHazards.map((key) => {
          const meta = HAZARD_META[key];
          if (!meta) return null;
          const Icon = meta.Icon;
          return (
            <div
              key={key}
              className="rounded-lg bg-[#07101F]/70 border border-red-500/25 p-3 flex items-start gap-2.5"
            >
              <Icon className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-bold text-red-200">{meta.label}</div>
                <p className="text-xs text-slate-300 leading-relaxed">{meta.detail}</p>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
