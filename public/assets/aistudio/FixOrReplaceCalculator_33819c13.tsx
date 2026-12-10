import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Calculator,
  TrendingUp,
  DollarSign,
  Clock,
  Wrench,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  ExternalLink,
} from "lucide-react";
import { AADVANTAGE_LINK } from "@/lib/parts-suppliers";

interface CalcResult {
  recommendation: "repair" | "replace";
  totalRepairCost: number;
  totalReplaceCost: number;
  savings: number;
  breakEvenMonths: number;
  adjustedLifeYears: number;
  downtimeLossRepair: number;
  downtimeLossReplace: number;
  repairROI: number;
  healthRisk: string;
}

export function FixOrReplaceCalculator() {
  const [machineType, setMachineType] = useState("washer");
  const [healthScore, setHealthScore] = useState(68);
  const [dailyRevenue, setDailyRevenue] = useState(150);
  const [repairCost, setRepairCost] = useState(145);
  const [replaceCost, setReplaceCost] = useState(4800);
  const [remainingMonths, setRemainingMonths] = useState(18);
  const [machineAge, setMachineAge] = useState(8);
  const [result, setResult] = useState<CalcResult | null>(null);

  function calculate() {
    const safeDaily = Math.max(0, dailyRevenue || 0);
    const safeRepair = Math.max(0, repairCost || 0);
    const safeReplace = Math.max(0, replaceCost || 0);
    const safeMonths = Math.max(0, remainingMonths || 0);
    const safeHealth = Math.min(100, Math.max(0, healthScore || 0));

    const downtimeDaysRepair = 1;
    const downtimeDaysReplace = machineType === "combo" ? 21 : 14;
    const daysPerMonth = 30;

    const downtimeLossRepair = safeDaily * downtimeDaysRepair;
    const downtimeLossReplace = safeDaily * downtimeDaysReplace;

    const totalRepairCost = safeRepair + downtimeLossRepair;
    const totalReplaceCost = safeReplace + downtimeLossReplace;

    const costDelta = totalReplaceCost - totalRepairCost;

    const breakEvenMonths = safeDaily > 0
      ? (safeReplace - safeRepair) / (safeDaily * daysPerMonth)
      : 0;
    const adjustedLifeYears = (safeMonths / 12) * (safeHealth / 100);

    const monthlyRevenue = safeDaily * daysPerMonth;
    const projectedRevenueIfRepaired = monthlyRevenue * safeMonths * (safeHealth / 100);
    const repairROI = safeRepair > 0
      ? ((projectedRevenueIfRepaired - safeRepair) / safeRepair) * 100
      : 0;

    let healthRisk = "low";
    if (safeHealth < 40) healthRisk = "high";
    else if (safeHealth < 60) healthRisk = "moderate";

    let shouldReplace = false;
    if (costDelta < 0) {
      shouldReplace = true;
    } else if (safeHealth < 30) {
      shouldReplace = true;
    } else if (machineAge > 15 && safeHealth < 50) {
      shouldReplace = true;
    } else if (adjustedLifeYears < 0.4) {
      shouldReplace = true;
    }

    setResult({
      recommendation: shouldReplace ? "replace" : "repair",
      totalRepairCost,
      totalReplaceCost,
      savings: Math.abs(costDelta),
      breakEvenMonths: Math.max(0, breakEvenMonths),
      adjustedLifeYears,
      downtimeLossRepair,
      downtimeLossReplace,
      repairROI: Math.round(Math.max(0, repairROI)),
      healthRisk,
    });
  }

  function reset() {
    setResult(null);
    setHealthScore(68);
    setDailyRevenue(150);
    setRepairCost(145);
    setReplaceCost(4800);
    setRemainingMonths(18);
    setMachineAge(8);
  }

  return (
    <div className="space-y-6" data-testid="section-fix-or-replace">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-[#C8A661]" />
            Fix or Replace? See the Real Numbers
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Enter your machine details and get a clear recommendation with real dollar figures — including downtime costs most calculators ignore.
          </p>
        </CardHeader>
        <CardContent>
          {!result ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Machine Type</Label>
                  <Select value={machineType} onValueChange={setMachineType}>
                    <SelectTrigger data-testid="select-machine-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="washer">Washer</SelectItem>
                      <SelectItem value="dryer">Dryer</SelectItem>
                      <SelectItem value="combo">Stack (Washer/Dryer)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Machine Age (years)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={30}
                    value={machineAge}
                    onChange={e => setMachineAge(Number(e.target.value))}
                    data-testid="input-machine-age"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Health Score (0-100)</Label>
                  <div className="flex items-center gap-3">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={healthScore}
                      onChange={e => setHealthScore(Number(e.target.value))}
                      className="flex-1"
                      data-testid="input-health-score"
                    />
                    <Badge
                      className={`shrink-0 ${
                        healthScore >= 85
                          ? "bg-[#22C55E]/20 text-[#22C55E] border-[#22C55E]/30"
                          : healthScore >= 60
                          ? "bg-[#FBBF24]/20 text-[#FBBF24] border-[#FBBF24]/30"
                          : "bg-red-500/20 text-red-400 border-red-500/30"
                      }`}
                    >
                      {healthScore >= 85 ? "Good" : healthScore >= 60 ? "Fair" : "Poor"}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Daily Revenue per Machine ($)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={dailyRevenue}
                    onChange={e => setDailyRevenue(Number(e.target.value))}
                    data-testid="input-daily-revenue"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Estimated Repair Cost ($)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={repairCost}
                    onChange={e => setRepairCost(Number(e.target.value))}
                    data-testid="input-repair-cost"
                  />
                  <p className="text-xs text-muted-foreground">Parts + labor</p>
                </div>

                <div className="space-y-2">
                  <Label>Replacement Cost ($)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={replaceCost}
                    onChange={e => setReplaceCost(Number(e.target.value))}
                    data-testid="input-replace-cost"
                  />
                  <p className="text-xs text-muted-foreground">New machine + install</p>
                </div>

                <div className="space-y-2 sm:col-span-2">
                  <Label>Predicted Remaining Life if Repaired (months)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={remainingMonths}
                    onChange={e => setRemainingMonths(Number(e.target.value))}
                    data-testid="input-remaining-months"
                  />
                </div>
              </div>

              <Button onClick={calculate} className="w-full bg-[#C8A661] text-[#09152B] font-bold" data-testid="button-calculate-roi">
                <Calculator className="w-4 h-4 mr-2" />
                Calculate Fix vs Replace
              </Button>
            </div>
          ) : (
            <div className="space-y-5">
              <div
                className={`flex items-start gap-3 p-4 rounded-lg border ${
                  result.recommendation === "repair"
                    ? "bg-[#22C55E]/10 border-[#22C55E]/30"
                    : "bg-[#FBBF24]/10 border-[#FBBF24]/30"
                }`}
                data-testid="section-recommendation"
              >
                {result.recommendation === "repair" ? (
                  <CheckCircle2 className="w-6 h-6 text-[#22C55E] flex-shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-[#FBBF24] flex-shrink-0 mt-0.5" />
                )}
                <div>
                  <p className={`text-lg font-bold ${result.recommendation === "repair" ? "text-[#22C55E]" : "text-[#FBBF24]"}`}>
                    {result.recommendation === "repair"
                      ? "Repair is the smarter choice"
                      : "Consider replacing this machine"}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {result.recommendation === "repair"
                      ? `At ${healthScore}% health with ${result.adjustedLifeYears.toFixed(1)} years adjusted life remaining, repair saves you money.`
                      : `At ${healthScore}% health and ${machineAge} years old, the machine may not justify the repair cost.`}
                  </p>
                </div>
              </div>

              <div className="text-center p-4 rounded-lg bg-muted/50">
                <p className="text-sm text-muted-foreground mb-1">
                  {result.totalRepairCost < result.totalReplaceCost
                    ? "Repairing saves you"
                    : "Replacing saves you"}
                </p>
                <p className="text-3xl font-bold text-[#22C55E]" data-testid="text-savings">
                  ${result.savings.toLocaleString()}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Including downtime revenue loss ({result.totalRepairCost < result.totalReplaceCost ? "1 day repair vs 2 weeks replacement" : "factoring full costs"})
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Card className="bg-muted/30">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Wrench className="w-3 h-3" />
                      Repair (Total)
                    </div>
                    <p className="text-lg font-bold" data-testid="text-total-repair">${result.totalRepairCost.toLocaleString()}</p>
                    <p className="text-xs text-muted-foreground">
                      ${repairCost.toLocaleString()} parts/labor + ${result.downtimeLossRepair.toLocaleString()} downtime
                    </p>
                  </CardContent>
                </Card>
                <Card className="bg-muted/30">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <DollarSign className="w-3 h-3" />
                      Replace (Total)
                    </div>
                    <p className="text-lg font-bold" data-testid="text-total-replace">${result.totalReplaceCost.toLocaleString()}</p>
                    <p className="text-xs text-muted-foreground">
                      ${replaceCost.toLocaleString()} machine + ${result.downtimeLossReplace.toLocaleString()} downtime
                    </p>
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-md bg-muted/50 text-center">
                  <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground mb-1">
                    <Clock className="w-3 h-3" />
                    Break-Even
                  </div>
                  <p className="font-bold text-sm" data-testid="text-break-even">{result.breakEvenMonths.toFixed(1)} mo</p>
                </div>
                <div className="p-3 rounded-md bg-muted/50 text-center">
                  <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground mb-1">
                    <TrendingUp className="w-3 h-3" />
                    Repair ROI
                  </div>
                  <p className="font-bold text-sm" data-testid="text-repair-roi">{result.repairROI.toLocaleString()}%</p>
                </div>
                <div className="p-3 rounded-md bg-muted/50 text-center">
                  <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground mb-1">
                    <Clock className="w-3 h-3" />
                    Adj. Life
                  </div>
                  <p className="font-bold text-sm" data-testid="text-adj-life">{result.adjustedLifeYears.toFixed(1)} yrs</p>
                </div>
              </div>

              {result.healthRisk !== "low" && (
                <div className="flex items-start gap-2 p-3 rounded-md bg-[#FBBF24]/10 border border-[#FBBF24]/20 text-sm">
                  <AlertTriangle className="w-4 h-4 text-[#FBBF24] flex-shrink-0 mt-0.5" />
                  <p className="text-muted-foreground">
                    {result.healthRisk === "high"
                      ? "This machine's health score is critically low. Even if repair is cheaper short-term, expect recurring issues. Budget for replacement within 6 months."
                      : "Moderate health risk. Repair makes sense now, but schedule a follow-up diagnostic in 60 days to track deterioration."}
                  </p>
                </div>
              )}

              <div className="p-4 rounded-lg bg-[#09152B]/50 dark:bg-[#C8A661]/5 border border-[#C8A661]/20 space-y-3">
                <p className="text-sm font-semibold flex items-center gap-2">
                  <ArrowRight className="w-4 h-4 text-[#C8A661]" />
                  {result.recommendation === "repair" ? "Ready to order parts?" : "Ready for a new machine?"}
                </p>
                {result.recommendation === "repair" ? (
                  <a href={AADVANTAGE_LINK} target="_blank" rel="noopener noreferrer">
                    <Button size="sm" className="bg-[#C8A661] text-[#09152B] font-bold" data-testid="button-order-parts-calc">
                      <ExternalLink className="w-3 h-3 mr-1" />
                      Order Parts via AAdvantage
                    </Button>
                  </a>
                ) : (
                  <a href={AADVANTAGE_LINK} target="_blank" rel="noopener noreferrer">
                    <Button size="sm" className="bg-[#C8A661] text-[#09152B] font-bold" data-testid="button-new-equipment-calc">
                      <ExternalLink className="w-3 h-3 mr-1" />
                      Get Equipment Quote via AAdvantage
                    </Button>
                  </a>
                )}
              </div>

              <p className="text-xs text-muted-foreground text-center">
                Estimates based on your inputs and industry benchmarks. Actual results may vary based on machine condition, local labor rates, and parts availability.
              </p>

              <Button variant="outline" onClick={reset} className="w-full" data-testid="button-reset-calculator">
                <RotateCcw className="w-4 h-4 mr-2" />
                Calculate Another Machine
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}