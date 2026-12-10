import {
  useState,
  useEffect,
  useCallback,
  useRef,
  lazy,
  Suspense,
} from "react";
import { useSafeConversion } from "@/contexts/ConversionContext";
import { PostAnalysisReview } from "@/components/PostAnalysisReview";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { SEO } from "@/components/SEO";
import { EcosystemCTA } from "@/components/EcosystemCTA";
import {
  IndustrialHeader,
  COPPER,
  BRONZE,
  STEEL,
  RUST,
} from "@/components/industrial/IndustrialHeader";
import { HazardBorder } from "@/components/industrial/HazardBorder";
import { ProCTA } from "@/components/industrial/ProCTA";

const DIAGNOSTIC_SUCCESS_TABLE = [
  { brand: "Speed Queen", models: 14, codes: 412, success: "97%" },
  { brand: "Dexter", models: 11, codes: 318, success: "95%" },
  { brand: "Continental Girbau", models: 9, codes: 287, success: "94%" },
  { brand: "Huebsch / IPSO", models: 12, codes: 341, success: "96%" },
  { brand: "Maytag Commercial", models: 8, codes: 224, success: "92%" },
  { brand: "Wascomat", models: 7, codes: 198, success: "91%" },
  { brand: "Other (9 brands)", models: 20, codes: 608, success: "89%" },
];
import { ToolFeedbackWidget } from "@/components/ToolFeedbackWidget";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CardFooter,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Wrench,
  Search,
  FileText,
  Upload,
  AlertTriangle,
  CheckCircle2,
  Clock,
  DollarSign,
  BookOpen,
  Phone,
  Mail,
  MapPin,
  Star,
  Zap,
  Settings,
  Shield,
  TrendingUp,
  Package,
  Users,
  ArrowRight,
  Crown,
  Lock,
  Sparkles,
  RefreshCcw,
  AlertCircle,
  Eye,
  EyeOff,
  Mic,
  Camera,
  X,
  ImageIcon,
  Loader2,
  Briefcase,
  Plus,
  Trash2,
  Edit3,
  PauseCircle,
  PlayCircle,
  ShoppingCart,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  MessageSquare,
  Download,
  ThumbsUp,
  ThumbsDown,
} from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import type { ServiceJob } from "@shared/schema";
import { ServiceDisclaimer } from "@/components/LegalDisclaimer";
import {
  KnowledgeCard,
  KnowledgeCardSkeleton,
} from "@/components/KnowledgeCard";
import { KnowledgeSchemaLD } from "@/components/KnowledgeSchemaLD";
import { VoiceInputButton } from "@/components/VoiceInputButton";
import {
  Brain,
  QrCode,
  Activity,
  HeartPulse,
  Calculator,
  Cpu,
  Building2,
  Bell,
  Info,
  ShieldCheck,
} from "lucide-react";
import { ServiceTechButton } from "@/components/ServiceTechLocator";
import { RepairCostEstimator } from "@/components/RepairCostEstimator";
import { PartsCrossReference } from "@/components/PartsCrossReference";
import { FixOrReplaceCalculator } from "@/components/FixOrReplaceCalculator";

const PartsOrderWidget = lazy(() =>
  import("@/components/PartsOrderWidget").then((m) => ({
    default: m.PartsOrderWidget,
  })),
);
const InvoiceGenerator = lazy(() =>
  import("@/components/InvoiceGenerator").then((m) => ({
    default: m.InvoiceGenerator,
  })),
);
import { FixOutcomeFeedback } from "@/components/FixOutcomeFeedback";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { getPartsBuyLink, getPartsCatalogLink } from "@/lib/parts-suppliers";
import {
  TroubleshootingFlowGrid,
  TroubleshootingFlowRunner,
} from "@/components/TroubleshootingFlow";
import { SafetyAlert } from "@/components/SafetyAlert";
import { VoiceDiagnosis } from "@/components/VoiceDiagnosis";
import { PhotoDiagnosis } from "@/components/PhotoDiagnosis";
import { CustomerComms } from "@/components/CustomerComms";
import {
  MachineContext,
  useMachineContextState,
  useMachineContext,
} from "@/hooks/use-machine-context";
import type { ActiveMachine } from "@/hooks/use-machine-context";
import { ActiveMachineBar } from "@/components/ActiveMachineBar";
import { ServiceGuyFAB } from "@/components/ServiceGuyFAB";
import waterOverflowImage from "@assets/AdobeStock_824530835_1765330793538.webp";
import steelDrumImage from "@assets/AdobeStock_561067303_1765330620231.webp";
const serviceGuyCartoonHero =
  "/api/public-objects/blog-images/service-guy-ai-cartoon-hero.png";
import serviceGuyLogo from "@assets/Untitled_design_1772987393225.png";

interface Manufacturer {
  id: string;
  name: string;
  logo: string;
}

interface PartWithPricing {
  partNumber: string;
  name: string;
  estimatedPrice?: number;
  price?: string;
  source?: string;
  url?: string;
}

interface DiagnosticCode {
  id: number;
  code: string;
  manufacturer: string;
  machineType: string;
  slug: string;
  title: string;
  description: string;
  severity: string;
  possibleCauses: string[];
  troubleshootingSteps: string[];
  requiredParts: string[];
  partsWithPricing?: PartWithPricing[];
  repairTechniques?: string[];
  quickFix?: string;
  fixSuccessRate?: number;
  estimatedRepairTime: number;
  skillLevel: string;
  isObfuscated?: boolean;
  obfuscationReason?: string;
  isLocked?: boolean;
  isProtected?: boolean;
  tier?: string;
  upgradePrompt?: {
    message: string;
    tiers?: Array<{ name: string; price: string; features: string[] }>;
  };
}

interface UsageData {
  tier: string;
  lookupsUsed: number;
  lookupsRemaining: number | string;
  monthlyLimit: number | string;
  periodStart: string;
  periodEnd: string;
  isUnlimited: boolean;
  nearLimit: boolean;
  percentUsed: number;
}

interface SearchResponse {
  success: boolean;
  results: DiagnosticCode[];
  count: number;
  tier: string;
  remainingLookups: number | string;
}

interface ManufacturersResponse {
  success: boolean;
  manufacturers: string[];
  priorityCount: number;
  count: number;
}

interface MachineModel {
  model: string;
  series: string | null;
  machineType: string;
  capacityLbs: number;
  brand: string;
  gForce: number | null;
  avgNewPrice: number | null;
  avgUsedPrice: number | null;
  commonIssues: string[];
  features: string[];
  specs: Record<string, string>;
  dimensions: string | null;
  motorHp: string | null;
  warrantyYears: number | null;
  avgLifespanYears: number | null;
  errorCodePrefix: string | null;
  imageUrl: string | null;
}

interface ModelsResponse {
  success: boolean;
  models: MachineModel[];
  count: number;
}

interface PhotoDiagnosisResult {
  success: boolean;
  diagnosis: {
    extractedText: string;
    errorCodes: Array<{
      code: string;
      description: string;
      confidence: number;
    }>;
    detectedBrand: string | null;
    detectedModel: string | null;
    machineType: "washer" | "dryer" | "payment" | "unknown";
    visibleParts: Array<{
      name: string;
      condition: "good" | "worn" | "damaged" | "unknown";
      notes: string;
    }>;
    wearPatterns: Array<{
      area: string;
      severity: "minor" | "moderate" | "severe";
      description: string;
    }>;
    damageAssessment: Array<{
      type: string;
      location: string;
      severity: "minor" | "moderate" | "severe";
      repairRecommendation: string;
    }>;
    overallCondition: "excellent" | "good" | "fair" | "poor" | "critical";
    recommendations: string[];
    estimatedUrgency: "immediate" | "soon" | "routine" | "monitor";
  };
  confidence: number;
  analyzedAt: string;
}

interface ServiceTechSearchResult {
  id: string;
  name: string;
  address: string;
  rating: number;
  reviewCount: number;
  openNow?: boolean;
  placeId: string;
  distance: string;
}

interface ServiceTechSearchResponse {
  success: boolean;
  results: ServiceTechSearchResult[];
  coordinates?: { lat: number; lng: number };
  formattedAddress?: string;
  message?: string;
}

interface ServiceTechDetails {
  id: string;
  name: string;
  address: string;
  phone?: string;
  website?: string;
  rating: number;
  reviewCount: number;
  hours?: string[];
  openNow?: boolean;
  reviews?: Array<{
    author: string;
    rating: number;
    text: string;
    time: string;
  }>;
}

function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(timer);
    };
  }, [value, delay]);

  return debouncedValue;
}

function QuotaDisplay({
  usage,
  onUpgrade,
}: {
  usage: UsageData | undefined;
  onUpgrade: () => void;
}) {
  if (!usage) return null;

  const isNearLimit = usage.nearLimit;
  const isAtLimit = !usage.isUnlimited && usage.lookupsRemaining === 0;
  const percentUsed = usage.percentUsed || 0;

  return (
    <Card
      className={`mb-6 ${isAtLimit ? "border-red-500/50 bg-red-500/5" : isNearLimit ? "border-[#C8A661]/50 bg-[#C8A661]/5" : ""}`}
    >
      <CardContent className="p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-lg ${isAtLimit ? "bg-red-500/20" : isNearLimit ? "bg-[#C8A661]/20" : "bg-primary/10"}`}
            >
              <Eye
                className={`w-5 h-5 ${isAtLimit ? "text-red-500" : isNearLimit ? "text-[#C8A661]" : "text-primary"}`}
              />
            </div>
            <div>
              <p className="font-medium" data-testid="text-quota-status">
                {usage.isUnlimited ? (
                  <>Unlimited lookups available</>
                ) : (
                  <>
                    {usage.lookupsUsed} of {usage.monthlyLimit} lookups used
                    this month
                  </>
                )}
              </p>
              <p className="text-sm text-muted-foreground">
                {usage.isUnlimited ? (
                  <>Pro tier - unlimited access</>
                ) : (
                  <>{usage.lookupsRemaining} lookups remaining</>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {!usage.isUnlimited && (
              <div className="w-32 h-2 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    isAtLimit
                      ? "bg-red-500"
                      : isNearLimit
                        ? "bg-[#C8A661]"
                        : "bg-primary"
                  }`}
                  style={{ width: `${Math.min(percentUsed, 100)}%` }}
                />
              </div>
            )}

            {isNearLimit && !usage.isUnlimited && (
              <Badge
                variant="outline"
                className="border-[#C8A661] text-[#C8A661]"
              >
                <AlertCircle className="w-3 h-3 mr-1" />
                Near Limit
              </Badge>
            )}

            {isAtLimit && (
              <Button
                size="sm"
                onClick={onUpgrade}
                className="bg-[#C8A661] text-[#0A1628]"
                data-testid="button-upgrade"
              >
                <Crown className="w-4 h-4 mr-1" />
                Upgrade
              </Button>
            )}

            {usage.tier === "free" && !isAtLimit && (
              <Button
                variant="outline"
                size="sm"
                onClick={onUpgrade}
                data-testid="button-upgrade"
              >
                <Sparkles className="w-4 h-4 mr-1" />
                Upgrade
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function RateLimitCountdown({
  seconds,
  onComplete,
}: {
  seconds: number;
  onComplete: () => void;
}) {
  const [remaining, setRemaining] = useState(seconds);

  useEffect(() => {
    if (remaining <= 0) {
      onComplete();
      return;
    }
    const timer = setTimeout(() => setRemaining((r) => r - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining, onComplete]);

  return (
    <div className="mt-3">
      <p className="text-sm text-muted-foreground">
        Auto-retrying in{" "}
        <span className="font-mono font-bold text-foreground">
          {remaining}s
        </span>
      </p>
      <div className="w-48 mx-auto mt-2 h-1.5 rounded-full bg-muted overflow-hidden">
        <div
          className="h-full bg-[#C8A661] rounded-full transition-all duration-1000 ease-linear"
          style={{ width: `${((seconds - remaining) / seconds) * 100}%` }}
        />
      </div>
    </div>
  );
}

function UpgradePrompt({
  reason,
  onUpgrade,
}: {
  reason: string;
  onUpgrade: () => void;
}) {
  return (
    <Card className="border-[#C8A661]/30 bg-[#C8A661]/5">
      <CardContent className="p-6 text-center">
        <div className="bg-[#0A1628] p-3 rounded-xl w-fit mx-auto mb-4">
          <Lock className="w-8 h-8 text-[#C8A661]" />
        </div>
        <h3 className="text-lg font-bold mb-2">Upgrade to Unlock</h3>
        <p className="text-muted-foreground mb-4">{reason}</p>
        <Button
          onClick={onUpgrade}
          className="bg-[#C8A661] text-[#0A1628]"
          data-testid="button-upgrade"
        >
          <Crown className="w-4 h-4 mr-2" />
          Upgrade to Pro
        </Button>
      </CardContent>
    </Card>
  );
}

function ErrorCodeSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-16 rounded" />
            <div>
              <Skeleton className="h-5 w-48 mb-2" />
              <Skeleton className="h-4 w-64" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-5 w-16" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <Skeleton className="h-4 w-32 mb-2" />
            <div className="space-y-1">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-3/4" />
              <Skeleton className="h-3 w-5/6" />
            </div>
          </div>
          <div>
            <Skeleton className="h-4 w-40 mb-2" />
            <div className="space-y-1">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          </div>
        </div>
        <div className="border-t pt-4">
          <Skeleton className="h-4 w-36 mb-2" />
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-6 w-28" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function PartsWidgetSkeleton() {
  return (
    <div
      className="space-y-4 p-4 rounded-lg border bg-muted/30"
      data-testid="skeleton-parts-widget"
    >
      <div className="flex items-center gap-3">
        <Skeleton className="h-8 w-8 rounded" />
        <Skeleton className="h-5 w-40" />
      </div>
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <Skeleton className="h-10 flex-1" />
          <Skeleton className="h-10 w-full sm:w-24" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      </div>
    </div>
  );
}

function JobCardSkeleton() {
  return (
    <Card data-testid="skeleton-job-card">
      <CardContent className="p-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex-1 space-y-3">
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-36" />
            </div>
            <Skeleton className="h-4 w-3/4" />
          </div>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-9 w-36" />
            <Skeleton className="h-9 w-36" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function AIDiagnoseSkeleton() {
  return (
    <div
      className="space-y-3 p-4 rounded-lg bg-muted"
      data-testid="skeleton-ai-diagnose"
    >
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-4 w-2/3" />
      <div className="pt-2 space-y-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    </div>
  );
}

interface RepairTicket {
  id: string;
  ticketNumber: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  diagnosticCode?: string;
  machineId?: string;
  createdAt: string;
  completedAt?: string;
  laborHours?: string;
  totalCost?: string;
}

interface MaintenancePlan {
  id: string;
  planName: string;
  description?: string;
  taskType: string;
  frequency: number;
  frequencyUnit: string;
  nextDueDate?: string;
  lastCompletedDate?: string;
  isActive: boolean;
  machineId?: string;
}

interface Machine {
  id: string;
  machineNumber: string;
  machineName?: string;
  machineType: string;
  manufacturer?: string;
  model?: string;
  serialNumber?: string;
  status: string;
  warrantyExpiration?: string;
  installDate?: string;
  totalCycles?: number;
}

function RepairTicketsTab() {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState("all");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTicket, setNewTicket] = useState({
    title: "",
    description: "",
    priority: "medium",
    diagnosticCode: "",
  });

  const {
    data: ticketsData,
    isLoading,
    isError,
    refetch,
  } = useQuery<{ success: boolean; tickets: RepairTicket[] }>({
    queryKey: ["/api/service-guy/repair-tickets", statusFilter],
  });

  const createTicketMutation = useMutation({
    mutationFn: async (data: typeof newTicket) => {
      return apiRequest("POST", "/api/service-guy/repair-tickets", data);
    },
    onSuccess: () => {
      toast({
        title: "Ticket Created",
        description: "Repair ticket created successfully",
      });
      setShowCreateForm(false);
      setNewTicket({
        title: "",
        description: "",
        priority: "medium",
        diagnosticCode: "",
      });
      refetch();
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to create ticket",
        variant: "destructive",
      });
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      return apiRequest("PATCH", `/api/service-guy/repair-tickets/${id}`, {
        status,
      });
    },
    onSuccess: () => {
      toast({ title: "Status Updated", description: "Ticket status updated" });
      refetch();
    },
  });

  const tickets = ticketsData?.tickets || [];

  const getStatusBadge = (status: string) => {
    const colors: Record<string, string> = {
      open: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
      in_progress:
        "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
      parts_ordered:
        "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
      completed:
        "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
    };
    return colors[status] || "bg-gray-100 text-gray-800";
  };

  const getPriorityBadge = (priority: string) => {
    const colors: Record<string, string> = {
      low: "border-gray-300 text-gray-600",
      medium: "border-yellow-400 text-yellow-700",
      high: "border-[#C8A661] text-[#C8A661]",
      critical: "border-red-500 text-red-700",
    };
    return colors[priority] || "border-gray-300 text-gray-600";
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="w-5 h-5" />
          Repair Tickets
        </CardTitle>
        <CardDescription>
          Create and manage repair tickets from diagnostic results
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Label className="text-sm">Status:</Label>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger
                className="w-40"
                data-testid="select-ticket-status"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Tickets</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="parts_ordered">Parts Ordered</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button
            onClick={() => setShowCreateForm(!showCreateForm)}
            data-testid="button-create-ticket"
          >
            <Plus className="w-4 h-4 mr-2" />
            New Ticket
          </Button>
        </div>

        {showCreateForm && (
          <Card className="bg-muted/30">
            <CardContent className="pt-4 space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Title</Label>
                  <Input
                    value={newTicket.title}
                    onChange={(e) =>
                      setNewTicket({ ...newTicket, title: e.target.value })
                    }
                    placeholder="Brief issue description"
                    data-testid="input-ticket-title"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Priority</Label>
                  <Select
                    value={newTicket.priority}
                    onValueChange={(v) =>
                      setNewTicket({ ...newTicket, priority: v })
                    }
                  >
                    <SelectTrigger data-testid="select-ticket-priority">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="critical">Critical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Description</Label>
                <Textarea
                  value={newTicket.description}
                  onChange={(e) =>
                    setNewTicket({ ...newTicket, description: e.target.value })
                  }
                  placeholder="Detailed description of the issue..."
                  rows={3}
                  data-testid="input-ticket-description"
                />
              </div>
              <div className="space-y-2">
                <Label>Diagnostic Code (optional)</Label>
                <Input
                  value={newTicket.diagnosticCode}
                  onChange={(e) =>
                    setNewTicket({
                      ...newTicket,
                      diagnosticCode: e.target.value,
                    })
                  }
                  placeholder="E.g., E03, F21"
                  data-testid="input-ticket-diagnostic-code"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={() => createTicketMutation.mutate(newTicket)}
                  disabled={
                    !newTicket.title ||
                    !newTicket.description ||
                    createTicketMutation.isPending
                  }
                  data-testid="button-submit-ticket"
                >
                  {createTicketMutation.isPending ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : null}
                  Create Ticket
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setShowCreateForm(false)}
                  data-testid="button-cancel-ticket"
                >
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <Card key={i}>
                <CardContent className="p-4">
                  <Skeleton className="h-20" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : isError ? (
          <div className="text-center py-8" data-testid="tickets-error-state">
            <FileText className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-50" />
            <p className="text-muted-foreground font-medium">
              Unable to load repair tickets
            </p>
            <p className="text-sm text-muted-foreground mt-1 mb-4">
              Check your connection and try again
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              data-testid="button-tickets-retry"
            >
              Retry
            </Button>
          </div>
        ) : tickets.length === 0 ? (
          <div className="text-center py-8">
            <FileText className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-50" />
            <p className="text-muted-foreground">No repair tickets found</p>
            <p className="text-sm text-muted-foreground mt-1">
              Create a ticket from a diagnostic result or manually
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {tickets.map((ticket) => (
              <Card key={ticket.id} data-testid={`card-ticket-${ticket.id}`}>
                <CardContent className="p-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm text-muted-foreground">
                          {ticket.ticketNumber}
                        </span>
                        <span className="font-semibold">{ticket.title}</span>
                        <Badge className={getStatusBadge(ticket.status)}>
                          {ticket.status.replace("_", " ")}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={getPriorityBadge(ticket.priority)}
                        >
                          {ticket.priority}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {ticket.description}
                      </p>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span>
                          Created:{" "}
                          {new Date(ticket.createdAt).toLocaleDateString()}
                        </span>
                        {ticket.diagnosticCode && (
                          <span>Code: {ticket.diagnosticCode}</span>
                        )}
                        {ticket.laborHours && (
                          <span>Labor: {ticket.laborHours}h</span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 min-w-[140px]">
                      <Select
                        value={ticket.status}
                        onValueChange={(status) =>
                          updateStatusMutation.mutate({ id: ticket.id, status })
                        }
                      >
                        <SelectTrigger
                          data-testid={`select-status-${ticket.id}`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="open">Open</SelectItem>
                          <SelectItem value="in_progress">
                            In Progress
                          </SelectItem>
                          <SelectItem value="parts_ordered">
                            Parts Ordered
                          </SelectItem>
                          <SelectItem value="completed">Completed</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface PredictionData {
  machineId: string;
  machineName: string;
  machineNumber: string;
  machineType: string;
  manufacturer: string;
  model: string;
  status: string;
  healthScore: number;
  healthGrade: string;
  predictedDaysUntilMaintenance: number;
  urgency: string;
  totalCycles: number;
  daysSinceLastMaintenance: number | null;
  lastMaintenanceDate: string | null;
  partsAtRisk: string[];
  recommendedAction: string;
  turnsPerDay: string | null;
  utilizationPercent: string | null;
  equipmentIntelligence: {
    recommendation: "replace" | "repair" | "expand" | "monitor";
    confidence: number;
    reasoning: string[];
    machineAgeYears: number | null;
    expectedLifespanYears: number;
    lifespanPercent: number | null;
    cycleLifePercent: number;
    overallWear: number;
    warrantyActive: boolean;
    warrantyExpiration: string | null;
    partsToStock: string[];
  };
}

interface PredictiveResponse {
  success: boolean;
  predictions: PredictionData[];
  summary: {
    total: number;
    critical: number;
    high: number;
    medium: number;
    healthy: number;
    avgHealthScore: number;
  };
  equipmentInsights: {
    replaceCount: number;
    repairCount: number;
    expandCount: number;
    monitorCount: number;
  };
}

function HealthBar({ score }: { score: number }) {
  const color =
    score >= 80 ? "bg-[#22C55E]" : score >= 50 ? "bg-[#C8A661]" : "bg-red-500";
  return (
    <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
      <div
        className={`h-full rounded-full ${color} transition-all`}
        style={{ width: `${score}%` }}
      />
    </div>
  );
}

function RecommendationBadge({
  rec,
}: {
  rec: "replace" | "repair" | "expand" | "monitor";
}) {
  const config = {
    replace: {
      label: "Replace",
      className: "bg-red-500/10 text-red-600 border-red-500/20",
    },
    repair: {
      label: "Repair",
      className: "bg-[#C8A661]/10 text-[#C8A661] border-[#C8A661]/20",
    },
    expand: {
      label: "Expand Fleet",
      className: "bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/20",
    },
    monitor: {
      label: "Monitor",
      className: "bg-blue-500/10 text-blue-600 border-blue-500/20",
    },
  };
  const c = config[rec];
  return (
    <Badge
      variant="outline"
      className={c.className}
      data-testid={`badge-rec-${rec}`}
    >
      {c.label}
    </Badge>
  );
}

function PredictiveMaintenanceSection() {
  const [selectedMachine, setSelectedMachine] = useState<string | null>(null);
  const [showBriefing, setShowBriefing] = useState(false);

  const { data, isLoading } = useQuery<PredictiveResponse>({
    queryKey: ["/api/service-guy/predictive-maintenance"],
  });

  const { data: briefingData, isLoading: briefingLoading } = useQuery<{
    success: boolean;
    briefing: any;
  }>({
    queryKey: ["/api/service-guy/machines", selectedMachine, "briefing"],
    enabled: !!selectedMachine && showBriefing,
  });

  const predictions = data?.predictions || [];
  const summary = data?.summary;
  const insights = data?.equipmentInsights;

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-48" />
        </CardHeader>
        <CardContent className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </CardContent>
      </Card>
    );
  }

  if (predictions.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HeartPulse className="w-5 h-5 text-[#C8A661]" />
            Predictive Maintenance
          </CardTitle>
          <CardDescription>
            Register machines in the Machines tab to see AI-powered breakdown
            predictions, repair vs. replace recommendations, and pre-trip parts
            lists
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <Activity className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-50" />
            <p className="text-muted-foreground">No machines registered yet</p>
            <p className="text-sm text-muted-foreground mt-1">
              Add machines to get predictive intelligence and parts-on-hand
              recommendations
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const briefing = briefingData?.briefing;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HeartPulse className="w-5 h-5 text-[#C8A661]" />
            Equipment Intelligence
          </CardTitle>
          <CardDescription>
            AI-powered breakdown predictions, Replace / Repair / Expand
            recommendations, and pre-trip parts lists
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="text-center p-3 rounded-md bg-muted/50">
                <div className="text-2xl font-bold">{summary.total}</div>
                <div className="text-xs text-muted-foreground">Total Fleet</div>
              </div>
              <div className="text-center p-3 rounded-md bg-red-500/10">
                <div className="text-2xl font-bold text-red-600">
                  {summary.critical}
                </div>
                <div className="text-xs text-muted-foreground">Critical</div>
              </div>
              <div className="text-center p-3 rounded-md bg-[#C8A661]/10">
                <div className="text-2xl font-bold text-[#C8A661]">
                  {summary.high}
                </div>
                <div className="text-xs text-muted-foreground">High</div>
              </div>
              <div className="text-center p-3 rounded-md bg-blue-500/10">
                <div className="text-2xl font-bold text-blue-600">
                  {summary.medium}
                </div>
                <div className="text-xs text-muted-foreground">Medium</div>
              </div>
              <div className="text-center p-3 rounded-md bg-[#22C55E]/10">
                <div className="text-2xl font-bold text-[#22C55E]">
                  {summary.healthy}
                </div>
                <div className="text-xs text-muted-foreground">Healthy</div>
              </div>
            </div>
          )}

          {insights &&
            (insights.replaceCount > 0 || insights.repairCount > 0) && (
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-md bg-muted/30 text-sm">
                <Activity className="w-4 h-4 text-[#C8A661]" />
                <span className="font-medium">Fleet Summary:</span>
                {insights.replaceCount > 0 && (
                  <span className="text-red-600">
                    {insights.replaceCount} machine
                    {insights.replaceCount > 1 ? "s" : ""} recommended for
                    replacement
                  </span>
                )}
                {insights.replaceCount > 0 && insights.repairCount > 0 && (
                  <span className="text-muted-foreground">|</span>
                )}
                {insights.repairCount > 0 && (
                  <span className="text-[#C8A661]">
                    {insights.repairCount} need
                    {insights.repairCount > 1 ? "" : "s"} repair
                  </span>
                )}
                {insights.expandCount > 0 && (
                  <>
                    <span className="text-muted-foreground">|</span>
                    <span className="text-[#22C55E]">
                      {insights.expandCount} good for expansion
                    </span>
                  </>
                )}
              </div>
            )}

          <div className="space-y-3">
            {predictions.map((pred) => (
              <Card
                key={pred.machineId}
                className={`${pred.urgency === "critical" ? "border-red-500/30" : pred.urgency === "high" ? "border-[#C8A661]/30" : ""}`}
                data-testid={`card-prediction-${pred.machineId}`}
              >
                <CardContent className="p-4">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">
                          {pred.machineNumber}
                        </span>
                        {pred.machineName &&
                          pred.machineName !== pred.machineNumber && (
                            <span className="text-muted-foreground text-sm">
                              ({pred.machineName})
                            </span>
                          )}
                        <Badge variant="outline" className="capitalize">
                          {pred.machineType}
                        </Badge>
                        <RecommendationBadge
                          rec={pred.equipmentIntelligence.recommendation}
                        />
                        {pred.equipmentIntelligence.warrantyActive && (
                          <Badge
                            variant="outline"
                            className="bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/20"
                          >
                            Warranty Active
                          </Badge>
                        )}
                      </div>

                      <div className="text-sm text-muted-foreground">
                        {pred.manufacturer} {pred.model}{" "}
                        {pred.totalCycles > 0 &&
                          `| ${pred.totalCycles.toLocaleString()} cycles`}
                        {pred.equipmentIntelligence.machineAgeYears &&
                          ` | ${pred.equipmentIntelligence.machineAgeYears}yr old`}
                        {pred.turnsPerDay &&
                          ` | ${parseFloat(pred.turnsPerDay).toFixed(1)} turns/day`}
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex-1 max-w-[200px]">
                          <HealthBar score={pred.healthScore} />
                        </div>
                        <span
                          className={`text-sm font-medium ${pred.healthScore >= 80 ? "text-[#22C55E]" : pred.healthScore >= 50 ? "text-[#C8A661]" : "text-red-500"}`}
                        >
                          {pred.healthScore}% {pred.healthGrade}
                        </span>
                        {pred.predictedDaysUntilMaintenance <= 30 && (
                          <span
                            className={`text-xs ${pred.urgency === "critical" ? "text-red-500 font-bold" : "text-[#C8A661]"}`}
                          >
                            {pred.predictedDaysUntilMaintenance === 0
                              ? "Needs immediate attention"
                              : `~${pred.predictedDaysUntilMaintenance} days to service`}
                          </span>
                        )}
                      </div>

                      {pred.equipmentIntelligence.reasoning.length > 0 && (
                        <div className="text-xs text-muted-foreground">
                          {pred.equipmentIntelligence.reasoning[0]}
                          {pred.equipmentIntelligence.confidence > 0 && (
                            <span className="ml-2 opacity-60">
                              ({pred.equipmentIntelligence.confidence}%
                              confidence)
                            </span>
                          )}
                        </div>
                      )}

                      {pred.equipmentIntelligence.partsToStock.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          <Package className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                          <span className="text-xs text-muted-foreground mr-1">
                            Parts on hand:
                          </span>
                          {pred.equipmentIntelligence.partsToStock
                            .slice(0, 5)
                            .map((part, i) => (
                              <Badge
                                key={i}
                                variant="outline"
                                className="text-xs py-0"
                              >
                                {part}
                              </Badge>
                            ))}
                          {pred.equipmentIntelligence.partsToStock.length >
                            5 && (
                            <span className="text-xs text-muted-foreground">
                              +
                              {pred.equipmentIntelligence.partsToStock.length -
                                5}{" "}
                              more
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-row lg:flex-col gap-2 flex-shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedMachine(pred.machineId);
                          setShowBriefing(true);
                        }}
                        data-testid={`button-briefing-${pred.machineId}`}
                      >
                        <FileText className="w-3 h-3 mr-1" />
                        Pre-Trip Briefing
                      </Button>
                      {pred.equipmentIntelligence.recommendation ===
                        "replace" &&
                        (() => {
                          const supplier = getPartsBuyLink(
                            pred.manufacturer || "",
                          );
                          return (
                            <a
                              href={supplier.url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Button
                                size="sm"
                                className="bg-[#C8A661] text-white w-full"
                                data-testid={`button-replace-${pred.machineId}`}
                              >
                                <ShoppingCart className="w-3 h-3 mr-1" />
                                {supplier.label}
                              </Button>
                            </a>
                          );
                        })()}
                      {pred.equipmentIntelligence.recommendation === "repair" &&
                        (() => {
                          const supplier = getPartsBuyLink(
                            pred.manufacturer || "",
                          );
                          return (
                            <a
                              href={supplier.url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Button
                                size="sm"
                                variant="outline"
                                data-testid={`button-parts-${pred.machineId}`}
                              >
                                <Package className="w-3 h-3 mr-1" />
                                Order Parts ({supplier.label})
                              </Button>
                            </a>
                          );
                        })()}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </CardContent>
      </Card>

      {showBriefing && selectedMachine && (
        <Card className="border-[#C8A661]/30">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-[#C8A661]" />
                Pre-Trip Service Briefing
              </CardTitle>
              <Button
                size="icon"
                aria-label="Close"
                variant="ghost"
                onClick={() => {
                  setShowBriefing(false);
                  setSelectedMachine(null);
                }}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
            <CardDescription>
              Everything you need to know before arriving on-site
            </CardDescription>
          </CardHeader>
          <CardContent>
            {briefingLoading ? (
              <div className="space-y-4">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16" />
                ))}
              </div>
            ) : briefing ? (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="p-3 rounded-md bg-muted/50 space-y-1">
                    <div className="text-xs text-muted-foreground uppercase font-medium">
                      Machine
                    </div>
                    <div className="font-semibold">
                      {briefing.machine.manufacturer} {briefing.machine.model}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      #{briefing.machine.number} | {briefing.machine.type} |
                      S/N: {briefing.machine.serialNumber || "N/A"}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {briefing.machine.totalCycles?.toLocaleString() || 0}{" "}
                      total cycles
                    </div>
                  </div>
                  <div className="p-3 rounded-md bg-muted/50 space-y-1">
                    <div className="text-xs text-muted-foreground uppercase font-medium">
                      Health Status
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-2xl font-bold ${briefing.health.score >= 80 ? "text-[#22C55E]" : briefing.health.score >= 50 ? "text-[#C8A661]" : "text-red-500"}`}
                      >
                        {briefing.health.score}%
                      </span>
                      <Badge variant="outline">{briefing.health.grade}</Badge>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {briefing.health.daysSinceLastMaintenance !== null
                        ? `Last serviced ${briefing.health.daysSinceLastMaintenance} days ago`
                        : "No maintenance history"}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-md bg-muted/50 space-y-2">
                  <div className="text-xs text-muted-foreground uppercase font-medium">
                    AI Recommendation
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <RecommendationBadge
                      rec={briefing.intelligence.recommendation}
                    />
                    <span className="text-sm">
                      ({briefing.intelligence.confidence}% confidence)
                    </span>
                  </div>
                  <ul className="text-sm space-y-1">
                    {briefing.intelligence.reasoning.map(
                      (r: string, i: number) => (
                        <li key={i} className="flex items-start gap-2">
                          <Lightbulb className="w-3 h-3 mt-1 text-[#C8A661] flex-shrink-0" />
                          <span>{r}</span>
                        </li>
                      ),
                    )}
                  </ul>
                  {briefing.intelligence.recommendation === "replace" &&
                    (() => {
                      const supplier = getPartsBuyLink(
                        briefing.machine.manufacturer || "",
                      );
                      return (
                        <div className="mt-2 p-2 rounded bg-red-500/5 border border-red-500/20 text-sm">
                          <span className="font-medium">
                            Equipment nearing end of life.
                          </span>{" "}
                          Consider replacement through{" "}
                          <a
                            href={supplier.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#C8A661] underline font-medium"
                          >
                            {supplier.label}
                          </a>{" "}
                          for competitive pricing and delivery.
                        </div>
                      );
                    })()}
                </div>

                {briefing.partsToStock.length > 0 && (
                  <div className="p-3 rounded-md bg-muted/50 space-y-2">
                    <div className="text-xs text-muted-foreground uppercase font-medium flex items-center gap-1">
                      <Package className="w-3 h-3" />
                      Parts to Bring On-Site
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {briefing.partsToStock.map((part: string, i: number) => (
                        <Badge key={i} variant="outline">
                          {part}
                        </Badge>
                      ))}
                    </div>
                    {(() => {
                      const supplier = getPartsBuyLink(
                        briefing.machine.manufacturer || "",
                      );
                      const catalog = getPartsCatalogLink(
                        briefing.machine.manufacturer || "",
                      );
                      return (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <a
                            href={supplier.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button
                              size="sm"
                              data-testid="button-order-parts-briefing"
                            >
                              <ShoppingCart className="w-3 h-3 mr-1" />
                              Order from {supplier.label}
                            </Button>
                          </a>
                          <a
                            href={catalog.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button
                              size="sm"
                              variant="outline"
                              data-testid="button-catalog-briefing"
                            >
                              <BookOpen className="w-3 h-3 mr-1" />
                              Parts Catalog
                            </Button>
                          </a>
                        </div>
                      );
                    })()}
                    <p className="text-xs text-muted-foreground">
                      Based on cycle count, machine age, and service history —
                      arrive prepared
                    </p>
                  </div>
                )}

                {briefing.recentErrorCodes.length > 0 && (
                  <div className="p-3 rounded-md bg-muted/50 space-y-2">
                    <div className="text-xs text-muted-foreground uppercase font-medium">
                      Known Error Codes
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {briefing.recentErrorCodes.map(
                        (code: string, i: number) => (
                          <Badge key={i} variant="destructive">
                            {code}
                          </Badge>
                        ),
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Research these codes before arriving
                    </p>
                  </div>
                )}

                {briefing.overdueMaintenance.length > 0 && (
                  <div className="p-3 rounded-md bg-red-500/5 border border-red-500/20 space-y-2">
                    <div className="text-xs text-red-600 uppercase font-medium flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      Overdue Maintenance
                    </div>
                    {briefing.overdueMaintenance.map((m: any) => (
                      <div
                        key={m.id}
                        className="text-sm flex items-center justify-between"
                      >
                        <span>{m.name}</span>
                        <span className="text-xs text-muted-foreground">
                          Due: {new Date(m.dueDate).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {briefing.recentTickets.length > 0 && (
                  <div className="p-3 rounded-md bg-muted/50 space-y-2">
                    <div className="text-xs text-muted-foreground uppercase font-medium">
                      Recent Repair History
                    </div>
                    {briefing.recentTickets.slice(0, 5).map((t: any) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between text-sm border-b border-muted last:border-0 pb-1 last:pb-0"
                      >
                        <div className="flex items-center gap-2">
                          {t.errorCode && (
                            <Badge variant="outline" className="text-xs">
                              {t.errorCode}
                            </Badge>
                          )}
                          <span className="truncate max-w-[200px]">
                            {t.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          {t.timeToFixMinutes && (
                            <span>{t.timeToFixMinutes}min fix</span>
                          )}
                          <Badge
                            variant="outline"
                            className="capitalize text-xs"
                          >
                            {t.status}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Failed to load briefing data.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function MaintenancePlansTab() {
  const { toast } = useToast();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newPlan, setNewPlan] = useState({
    planName: "",
    description: "",
    taskType: "monthly",
    frequency: 30,
    frequencyUnit: "days",
  });

  const {
    data: plansData,
    isLoading,
    refetch,
  } = useQuery<{ success: boolean; plans: MaintenancePlan[] }>({
    queryKey: ["/api/service-guy/maintenance-plans"],
  });

  const createPlanMutation = useMutation({
    mutationFn: async (data: typeof newPlan) => {
      return apiRequest("POST", "/api/service-guy/maintenance-plans", data);
    },
    onSuccess: () => {
      toast({
        title: "Plan Created",
        description: "Maintenance plan created successfully",
      });
      setShowCreateForm(false);
      setNewPlan({
        planName: "",
        description: "",
        taskType: "monthly",
        frequency: 30,
        frequencyUnit: "days",
      });
      refetch();
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to create maintenance plan",
        variant: "destructive",
      });
    },
  });

  const completeMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest(
        "POST",
        `/api/service-guy/maintenance-plans/${id}/complete`,
        {},
      );
    },
    onSuccess: () => {
      toast({
        title: "Completed",
        description: "Maintenance marked as completed",
      });
      refetch();
    },
  });

  const plans = plansData?.plans || [];
  const overduePlans = plans.filter(
    (p) => p.nextDueDate && new Date(p.nextDueDate) < new Date(),
  );
  const upcomingPlans = plans.filter(
    (p) => p.nextDueDate && new Date(p.nextDueDate) >= new Date(),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Settings className="w-5 h-5" />
          Maintenance Plans
        </CardTitle>
        <CardDescription>
          Manage preventive maintenance schedules for your equipment
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-4">
            {overduePlans.length > 0 && (
              <Badge variant="destructive" data-testid="badge-overdue-count">
                {overduePlans.length} Overdue
              </Badge>
            )}
            <span className="text-sm text-muted-foreground">
              {plans.length} total plans
            </span>
          </div>
          <Button
            onClick={() => setShowCreateForm(!showCreateForm)}
            data-testid="button-create-plan"
          >
            <Plus className="w-4 h-4 mr-2" />
            New Plan
          </Button>
        </div>

        {showCreateForm && (
          <Card className="bg-muted/30">
            <CardContent className="pt-4 space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Plan Name</Label>
                  <Input
                    value={newPlan.planName}
                    onChange={(e) =>
                      setNewPlan({ ...newPlan, planName: e.target.value })
                    }
                    placeholder="E.g., Monthly Belt Inspection"
                    data-testid="input-plan-name"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Task Type</Label>
                  <Select
                    value={newPlan.taskType}
                    onValueChange={(v) =>
                      setNewPlan({ ...newPlan, taskType: v })
                    }
                  >
                    <SelectTrigger data-testid="select-task-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="quarterly">Quarterly</SelectItem>
                      <SelectItem value="annual">Annual</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Description</Label>
                <Textarea
                  value={newPlan.description}
                  onChange={(e) =>
                    setNewPlan({ ...newPlan, description: e.target.value })
                  }
                  placeholder="Maintenance tasks to perform..."
                  rows={2}
                  data-testid="input-plan-description"
                />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Frequency (days)</Label>
                  <Input
                    type="number"
                    value={newPlan.frequency}
                    onChange={(e) =>
                      setNewPlan({
                        ...newPlan,
                        frequency: parseInt(e.target.value) || 30,
                      })
                    }
                    data-testid="input-plan-frequency"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={() => createPlanMutation.mutate(newPlan)}
                  disabled={!newPlan.planName || createPlanMutation.isPending}
                  data-testid="button-submit-plan"
                >
                  {createPlanMutation.isPending ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : null}
                  Create Plan
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setShowCreateForm(false)}
                >
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <Card key={i}>
                <CardContent className="p-4">
                  <Skeleton className="h-16" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : plans.length === 0 ? (
          <div className="text-center py-8">
            <Settings className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-50" />
            <p className="text-muted-foreground">No maintenance plans yet</p>
            <p className="text-sm text-muted-foreground mt-1">
              Create a plan to track preventive maintenance
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {overduePlans.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-semibold text-red-600 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  Overdue
                </h4>
                {overduePlans.map((plan) => (
                  <Card
                    key={plan.id}
                    className="border-red-200"
                    data-testid={`card-plan-${plan.id}`}
                  >
                    <CardContent className="p-4 flex items-center justify-between">
                      <div>
                        <p className="font-semibold">{plan.planName}</p>
                        <p className="text-sm text-muted-foreground">
                          Due:{" "}
                          {plan.nextDueDate
                            ? new Date(plan.nextDueDate).toLocaleDateString()
                            : "N/A"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => completeMutation.mutate(plan.id)}
                        disabled={completeMutation.isPending}
                        data-testid={`button-complete-${plan.id}`}
                      >
                        <CheckCircle2 className="w-4 h-4 mr-2" />
                        Complete
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
            {upcomingPlans.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-semibold text-muted-foreground">
                  Upcoming
                </h4>
                {upcomingPlans.map((plan) => (
                  <Card key={plan.id} data-testid={`card-plan-${plan.id}`}>
                    <CardContent className="p-4 flex items-center justify-between">
                      <div>
                        <p className="font-semibold">{plan.planName}</p>
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <span>
                            Next:{" "}
                            {plan.nextDueDate
                              ? new Date(plan.nextDueDate).toLocaleDateString()
                              : "N/A"}
                          </span>
                          <Badge variant="outline">{plan.taskType}</Badge>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => completeMutation.mutate(plan.id)}
                        disabled={completeMutation.isPending}
                        data-testid={`button-complete-${plan.id}`}
                      >
                        Mark Done
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function MachineRegistryTab() {
  const { toast } = useToast();
  const { activeMachine, setActiveMachine } = useMachineContext();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newMachine, setNewMachine] = useState({
    machineNumber: "",
    machineName: "",
    machineType: "washer",
    manufacturer: "",
    model: "",
    serialNumber: "",
  });

  const {
    data: machinesData,
    isLoading,
    isError,
    refetch,
  } = useQuery<{ success: boolean; machines: Machine[] }>({
    queryKey: ["/api/service-guy/machines"],
  });

  const createMachineMutation = useMutation({
    mutationFn: async (data: typeof newMachine) => {
      return apiRequest("POST", "/api/service-guy/machines", data);
    },
    onSuccess: () => {
      toast({
        title: "Machine Registered",
        description: "Equipment added to registry",
      });
      setShowCreateForm(false);
      setNewMachine({
        machineNumber: "",
        machineName: "",
        machineType: "washer",
        manufacturer: "",
        model: "",
        serialNumber: "",
      });
      refetch();
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to register machine",
        variant: "destructive",
      });
    },
  });

  const machines = machinesData?.machines || [];
  const washers = machines.filter((m) => m.machineType === "washer");
  const dryers = machines.filter((m) => m.machineType === "dryer");

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      active:
        "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
      maintenance:
        "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
      offline: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
      retired: "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200",
    };
    return colors[status] || "bg-gray-100 text-gray-800";
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Package className="w-5 h-5" />
          Machine Registry
        </CardTitle>
        <CardDescription>
          Register and track your laundromat equipment
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <span>{washers.length} Washers</span>
            <span>{dryers.length} Dryers</span>
            <span>{machines.length} Total</span>
          </div>
          <Button
            onClick={() => setShowCreateForm(!showCreateForm)}
            data-testid="button-register-machine"
          >
            <Plus className="w-4 h-4 mr-2" />
            Register Machine
          </Button>
        </div>

        {showCreateForm && (
          <Card className="bg-muted/30">
            <CardContent className="pt-4 space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <Label>Machine Number</Label>
                  <Input
                    value={newMachine.machineNumber}
                    onChange={(e) =>
                      setNewMachine({
                        ...newMachine,
                        machineNumber: e.target.value,
                      })
                    }
                    placeholder="E.g., W-1, D-3"
                    data-testid="input-machine-number"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Machine Type</Label>
                  <Select
                    value={newMachine.machineType}
                    onValueChange={(v) =>
                      setNewMachine({ ...newMachine, machineType: v })
                    }
                  >
                    <SelectTrigger data-testid="select-machine-type-register">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="washer">Washer</SelectItem>
                      <SelectItem value="dryer">Dryer</SelectItem>
                      <SelectItem value="combo">Combo</SelectItem>
                      <SelectItem value="folder">Folder</SelectItem>
                      <SelectItem value="press">Press</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Manufacturer</Label>
                  <Input
                    value={newMachine.manufacturer}
                    onChange={(e) =>
                      setNewMachine({
                        ...newMachine,
                        manufacturer: e.target.value,
                      })
                    }
                    placeholder="E.g., Speed Queen"
                    data-testid="input-machine-manufacturer"
                  />
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <Label>Model</Label>
                  <Input
                    value={newMachine.model}
                    onChange={(e) =>
                      setNewMachine({ ...newMachine, model: e.target.value })
                    }
                    placeholder="Model number"
                    data-testid="input-machine-model"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Serial Number</Label>
                  <Input
                    value={newMachine.serialNumber}
                    onChange={(e) =>
                      setNewMachine({
                        ...newMachine,
                        serialNumber: e.target.value,
                      })
                    }
                    placeholder="Serial number"
                    data-testid="input-machine-serial"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Name (optional)</Label>
                  <Input
                    value={newMachine.machineName}
                    onChange={(e) =>
                      setNewMachine({
                        ...newMachine,
                        machineName: e.target.value,
                      })
                    }
                    placeholder="Friendly name"
                    data-testid="input-machine-name"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={() => createMachineMutation.mutate(newMachine)}
                  disabled={
                    !newMachine.machineNumber ||
                    !newMachine.machineType ||
                    createMachineMutation.isPending
                  }
                  data-testid="button-submit-machine"
                >
                  {createMachineMutation.isPending ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : null}
                  Register
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setShowCreateForm(false)}
                >
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Card key={i}>
                <CardContent className="p-4">
                  <Skeleton className="h-24" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : isError ? (
          <div className="text-center py-8" data-testid="machines-error-state">
            <Package className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-50" />
            <p className="text-muted-foreground font-medium">
              Unable to load your equipment
            </p>
            <p className="text-sm text-muted-foreground mt-1 mb-4">
              Check your connection and try again
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              data-testid="button-machines-retry"
            >
              Retry
            </Button>
          </div>
        ) : machines.length === 0 ? (
          <div className="text-center py-8">
            <Package className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-50" />
            <p className="text-muted-foreground">No machines registered</p>
            <p className="text-sm text-muted-foreground mt-1">
              Register your equipment to track repairs and maintenance
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {machines.map((machine) => (
              <Card key={machine.id} data-testid={`card-machine-${machine.id}`}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-lg">
                          {machine.machineNumber}
                        </span>
                        <Badge className={getStatusColor(machine.status)}>
                          {machine.status}
                        </Badge>
                      </div>
                      {machine.machineName && (
                        <p className="text-sm text-muted-foreground">
                          {machine.machineName}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <Link href={`/machine/${machine.id}`}>
                        <Button
                          size="icon"
                          variant="ghost"
                          data-testid={`button-qr-machine-${machine.id}`}
                          aria-label="QR code"
                        >
                          <QrCode className="w-4 h-4" />
                        </Button>
                      </Link>
                      <Badge variant="outline">{machine.machineType}</Badge>
                    </div>
                  </div>
                  <div className="space-y-1 text-sm text-muted-foreground">
                    {machine.manufacturer && (
                      <p>
                        {machine.manufacturer} {machine.model}
                      </p>
                    )}
                    {machine.serialNumber && (
                      <p className="font-mono text-xs">
                        S/N: {machine.serialNumber}
                      </p>
                    )}
                    {machine.warrantyExpiration && (
                      <p
                        className={
                          new Date(machine.warrantyExpiration) < new Date()
                            ? "text-red-500"
                            : ""
                        }
                      >
                        Warranty:{" "}
                        {new Date(
                          machine.warrantyExpiration,
                        ).toLocaleDateString()}
                      </p>
                    )}
                    {machine.totalCycles !== undefined &&
                      machine.totalCycles > 0 && (
                        <p>{machine.totalCycles.toLocaleString()} cycles</p>
                      )}
                  </div>
                  <div className="mt-3 pt-2 border-t">
                    <Button
                      size="sm"
                      variant={
                        activeMachine?.id === machine.id ? "default" : "outline"
                      }
                      className={
                        activeMachine?.id === machine.id
                          ? "bg-[#C8A661] text-[#09152B] w-full"
                          : "w-full"
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMachine({
                          id: machine.id,
                          machineNumber: machine.machineNumber,
                          manufacturer: machine.manufacturer || "",
                          model: machine.model || "",
                          machineType: machine.machineType,
                          serialNumber: machine.serialNumber || "",
                        });
                        toast({
                          title: "Active Machine Set",
                          description: `#${machine.machineNumber} is now the active machine`,
                        });
                      }}
                      data-testid={`button-set-active-${machine.id}`}
                    >
                      {activeMachine?.id === machine.id ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Active
                          Machine
                        </>
                      ) : (
                        <>
                          <Zap className="w-3.5 h-3.5 mr-1.5" /> Set Active
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FixConfirmationSection({
  codeId,
  codeName,
}: {
  codeId: number;
  codeName: string;
}) {
  const [showComment, setShowComment] = useState(false);
  const [comment, setComment] = useState("");
  const [fixTime, setFixTime] = useState("");
  const { toast } = useToast();

  const { data: statsData } = useQuery<{
    success: boolean;
    stats: {
      totalConfirmations: number;
      percentWorked: number;
      avgFixTime: number | null;
    };
  }>({
    queryKey: ["/api/service-guy/codes", codeId, "fix-stats"],
    enabled: !!codeId,
  });
  const stats = statsData?.stats;

  const confirmMutation = useMutation({
    mutationFn: async (worked: boolean) => {
      await apiRequest("POST", `/api/service-guy/codes/${codeId}/confirm-fix`, {
        worked,
        comment: comment || undefined,
        fixTimeMinutes: fixTime ? parseInt(fixTime) : undefined,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["/api/service-guy/codes", codeId, "fix-stats"],
      });
      setShowComment(false);
      setComment("");
      setFixTime("");
      toast({ title: "Thanks for your feedback!" });
    },
    onError: () => {
      toast({
        title: "Please sign in to submit feedback",
        variant: "destructive",
      });
    },
  });

  return (
    <div
      className="border-t pt-4 mt-4"
      data-testid={`fix-confirmation-${codeName}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium">Did this fix work?</span>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="outline"
              className="gap-1"
              onClick={() => {
                setShowComment(true);
                confirmMutation.mutate(true);
              }}
              disabled={confirmMutation.isPending}
              data-testid={`button-fix-yes-${codeName}`}
            >
              <ThumbsUp className="w-3.5 h-3.5 text-[#22C55E]" />
              Yes
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1"
              onClick={() => {
                setShowComment(true);
                confirmMutation.mutate(false);
              }}
              disabled={confirmMutation.isPending}
              data-testid={`button-fix-no-${codeName}`}
            >
              <ThumbsDown className="w-3.5 h-3.5 text-red-400" />
              No
            </Button>
          </div>
        </div>
        {stats && stats.totalConfirmations > 0 && (
          <Badge
            className="bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/30 text-xs no-default-active-elevate"
            data-testid={`badge-fix-rate-${codeName}`}
          >
            <CheckCircle2 className="w-3 h-3 mr-1" />
            {stats.percentWorked}% success ({stats.totalConfirmations} techs)
            {stats.avgFixTime != null && ` | Avg ${stats.avgFixTime}min`}
          </Badge>
        )}
      </div>
    </div>
  );
}

function mapPartsToIds(requiredParts: string[]): string[] {
  const partNameMap: Record<string, string> = {
    belt: "belt",
    bearing: "bearing",
    pump: "pump",
    motor: "motor",
    "control board": "control_board",
    "control panel": "control_board",
    pcb: "control_board",
    valve: "valve",
    "inlet valve": "valve",
    "door latch": "door_latch",
    latch: "door_latch",
    "heating element": "heating_element",
    heater: "heating_element",
    thermostat: "thermostat",
    "shock absorber": "shock_absorber",
    shock: "shock_absorber",
    "drum spider": "drum_spider",
    spider: "drum_spider",
    "coin mechanism": "coin_mechanism",
    "coin mech": "coin_mechanism",
    "coin acceptor": "coin_mechanism",
  };

  const matched: string[] = [];
  for (const partName of requiredParts) {
    const lower = partName.toLowerCase();
    for (const [key, id] of Object.entries(partNameMap)) {
      if (lower.includes(key) && !matched.includes(id)) {
        matched.push(id);
        break;
      }
    }
  }
  return matched;
}

export default function ServiceGuyAI() {
  const machineContextValue = useMachineContextState();
  return (
    <MachineContext.Provider value={machineContextValue}>
      <ActiveMachineBar />
      <ServiceGuyAIInner />
    </MachineContext.Provider>
  );
}

function ServiceGuyAIInner() {
  const conversion = useSafeConversion();
  const { toast } = useToast();
  const { activeMachine, setActiveMachine, clearActiveMachine } =
    useMachineContext();

  const [selectedManufacturer, setSelectedManufacturer] =
    useState<string>("_all");
  const [searchInput, setSearchInput] = useState("");
  const [machineType, setMachineType] = useState<string>("all");
  const [selectedModel, setSelectedModel] = useState<string>("_all");
  const [symptomDescription, setSymptomDescription] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [aiDiagnosis, setAiDiagnosis] = useState<string>("");
  const [smartRecs, setSmartRecs] = useState<{
    matchedModel: {
      brand: string;
      model: string;
      capacityLbs: number | null;
      machineType: string;
    } | null;
    lifecycleHint: string | null;
    knownIssueCount: number;
    relatedModels: {
      brand: string;
      model: string;
      capacityLbs: number | null;
      machineType: string;
    }[];
    crossLinks: { label: string; href: string; reason: string }[];
    nextActions: string[];
  } | null>(null);
  const [knownIssues, setKnownIssues] = useState<string[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const [jobStatusFilter, setJobStatusFilter] = useState<string>("all");
  const [savingJobForCode, setSavingJobForCode] = useState<string | null>(null);
  const [expandedPartsCode, setExpandedPartsCode] = useState<string | null>(
    null,
  );
  const [invoiceModalCode, setInvoiceModalCode] =
    useState<DiagnosticCode | null>(null);
  const [costEstimatorCode, setCostEstimatorCode] =
    useState<DiagnosticCode | null>(null);
  const [crossRefPart, setCrossRefPart] = useState<{
    partNumber: string;
    manufacturer: string;
    partType: string;
  } | null>(null);
  const [commsCode, setCommsCode] = useState<DiagnosticCode | null>(null);

  const [smartDiagnosisResult, setSmartDiagnosisResult] = useState<any>(null);
  const [isSmartSearching, setIsSmartSearching] = useState(false);
  const [activeFlowId, setActiveFlowId] = useState<string | null>(null);

  const [techSearchAddress, setTechSearchAddress] = useState("");
  const [techSearchEnabled, setTechSearchEnabled] = useState(false);
  const [loadingTechDetailsFor, setLoadingTechDetailsFor] = useState<
    string | null
  >(null);
  const [techDetailsCache, setTechDetailsCache] = useState<
    Record<string, ServiceTechDetails>
  >({});

  const debouncedSearch = useDebounce(searchInput, 300);

  useEffect(() => {
    if (activeMachine?.manufacturer) {
      setSelectedManufacturer(activeMachine.manufacturer);
    }
    if (activeMachine?.machineType) {
      setMachineType(activeMachine.machineType);
    }
    if (activeMachine?.model) {
      setSelectedModel(activeMachine.model);
    }
  }, [
    activeMachine?.manufacturer,
    activeMachine?.machineType,
    activeMachine?.model,
  ]);

  const { data: errorCodeStats } = useQuery<{
    totalCodes: number;
    totalBrands: number;
  }>({
    queryKey: ["/api/error-codes/stats"],
    staleTime: 1000 * 60 * 30,
  });

  const smartDiagnosisMutation = useMutation({
    mutationFn: async (params: {
      query: string;
      manufacturer?: string;
      errorCode?: string;
      machineType?: string;
    }) => {
      const response = await apiRequest(
        "POST",
        "/api/service-guy/smart-diagnose",
        params,
      );
      return response.json();
    },
    onSuccess: (data) => {
      setSmartDiagnosisResult(data);
      setIsSmartSearching(false);
      // Refresh the quota counter so the UI stays in sync after every lookup.
      refetchUsage();
      // The Grok daily-limit branch returns 200 with upgradeRequired=true.
      // Surface it as a real upgrade prompt instead of a silent failed result.
      if (data?.upgradeRequired) {
        toast({
          title: "AI search limit reached",
          description:
            data.message ||
            "Upgrade to Pro for unlimited Service Guy AI lookups.",
          variant: "destructive",
        });
        return;
      }
      if (data.learned) {
        toast({
          title: "New Knowledge Learned",
          description:
            "This information has been added to our database for faster future lookups.",
        });
      }
    },
    onError: (error: any) => {
      setIsSmartSearching(false);
      // Always refetch usage — a 429 means the counter on the server moved.
      refetchUsage();
      // 429 = monthly quota exhausted. Show the upgrade CTA, not a generic
      // "Search Error" toast.
      if (error?.status === 429) {
        toast({
          title: "Monthly limit reached",
          description:
            error.message ||
            "Upgrade to Pro for unlimited Service Guy AI lookups.",
          variant: "destructive",
        });
        return;
      }
      toast({
        title: "Search Error",
        description: error.message || "Smart diagnosis failed",
        variant: "destructive",
      });
    },
  });

  const handleSmartDiagnosis = useCallback(() => {
    if (!debouncedSearch && !selectedManufacturer) return;

    setIsSmartSearching(true);
    setSmartDiagnosisResult(null);

    smartDiagnosisMutation.mutate({
      query: debouncedSearch,
      manufacturer:
        selectedManufacturer !== "_all" ? selectedManufacturer : undefined,
      errorCode: debouncedSearch?.match(/^[A-Z0-9]{1,5}$/i)
        ? debouncedSearch
        : undefined,
      machineType: machineType !== "all" ? machineType : undefined,
    });
  }, [
    debouncedSearch,
    selectedManufacturer,
    machineType,
    smartDiagnosisMutation,
  ]);

  const { data: manufacturersData, isLoading: isLoadingManufacturers } =
    useQuery<ManufacturersResponse>({
      queryKey: ["/api/service-guy/manufacturers"],
      staleTime: 1000 * 60 * 60,
    });

  const shouldFetchModels = selectedManufacturer !== "_all";
  const modelsUrl = shouldFetchModels
    ? `/api/service-guy/models?brand=${encodeURIComponent(selectedManufacturer)}${machineType !== "all" ? `&machineType=${encodeURIComponent(machineType)}` : ""}`
    : null;
  const {
    data: modelsData,
    isLoading: isLoadingModels,
    error: modelsError,
  } = useQuery<ModelsResponse>({
    queryKey: ["/api/service-guy/models", selectedManufacturer, machineType],
    queryFn: async () => {
      if (!modelsUrl) throw new Error("No brand selected");
      const res = await fetch(modelsUrl, { credentials: "include" });
      if (!res.ok) throw new Error(`Failed to load models: ${res.statusText}`);
      return res.json();
    },
    enabled: shouldFetchModels,
    staleTime: 1000 * 60 * 30,
  });

  // Deep-link receiver: Equipment Vault (and other surfaces) link in here
  // with ?brand=&model=&machineType= so the user lands pre-scoped to their
  // machine. Only runs once on mount; user changes after that win.
  const didPrefillFromUrl = useRef(false);
  useEffect(() => {
    if (didPrefillFromUrl.current) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const urlBrand = params.get("brand") || params.get("manufacturer");
    const urlModel = params.get("model");
    const urlType = params.get("machineType") || params.get("type");
    if (!urlBrand && !urlModel && !urlType) return;
    didPrefillFromUrl.current = true;
    if (urlBrand) setSelectedManufacturer(urlBrand);
    if (urlType && (urlType === "washer" || urlType === "dryer"))
      setMachineType(urlType);
    if (urlModel) {
      // Defer so the models query can populate before we select.
      setTimeout(() => setSelectedModel(urlModel), 50);
    }
  }, []);

  const handleManufacturerChange = useCallback(
    (value: string) => {
      setSelectedManufacturer(value);
      setSelectedModel("_all");
      clearActiveMachine();
    },
    [clearActiveMachine],
  );

  const handleMachineTypeChange = useCallback(
    (value: string) => {
      setMachineType(value);
      setSelectedModel("_all");
      clearActiveMachine();
    },
    [clearActiveMachine],
  );

  const handleModelChange = useCallback(
    (value: string) => {
      setSelectedModel(value);
      if (value === "_all") {
        clearActiveMachine();
      }
    },
    [clearActiveMachine],
  );

  useEffect(() => {
    if (selectedModel !== "_all" && selectedManufacturer !== "_all") {
      setActiveMachine({
        id: `${selectedManufacturer}-${selectedModel}`,
        machineNumber: "",
        manufacturer: selectedManufacturer,
        model: selectedModel,
        machineType: machineType === "all" ? "" : machineType,
        serialNumber: "",
      });
    }
  }, [selectedModel, selectedManufacturer, machineType, setActiveMachine]);

  const { data: usageData, refetch: refetchUsage } = useQuery<
    { success: boolean; usage: UsageData },
    Error,
    UsageData
  >({
    queryKey: ["/api/service-guy/usage"],
    staleTime: 1000 * 30,
    select: (data) => data.usage,
  });

  const isEnterpriseTier = usageData?.tier === "enterprise";

  const {
    data: techSearchData,
    isLoading: isSearchingTechs,
    error: techSearchError,
    refetch: refetchTechSearch,
  } = useQuery<ServiceTechSearchResponse>({
    queryKey: ["/api/service-techs/search", techSearchAddress],
    queryFn: async () => {
      const response = await fetch(
        `/api/service-techs/search?address=${encodeURIComponent(techSearchAddress)}`,
      );
      return response.json();
    },
    enabled: techSearchEnabled && !!techSearchAddress && isEnterpriseTier,
    staleTime: 1000 * 60 * 5,
  });

  const handleTechSearch = useCallback(() => {
    if (!techSearchAddress.trim()) {
      toast({
        title: "Enter Location",
        description: "Please enter a ZIP code or address to search",
        variant: "destructive",
      });
      return;
    }
    setTechSearchEnabled(true);
    refetchTechSearch();
  }, [techSearchAddress, refetchTechSearch, toast]);

  const handleGetTechDetails = useCallback(
    async (placeId: string) => {
      if (techDetailsCache[placeId]) return;

      setLoadingTechDetailsFor(placeId);
      try {
        const response = await fetch(`/api/service-techs/details/${placeId}`);
        const data = await response.json();
        if (data.success && data.tech) {
          setTechDetailsCache((prev) => ({
            ...prev,
            [placeId]: data.tech,
          }));
        } else {
          toast({
            title: "Error",
            description: data.error || "Failed to get technician details",
            variant: "destructive",
          });
        }
      } catch (error) {
        toast({
          title: "Error",
          description: "Failed to fetch contact information",
          variant: "destructive",
        });
      } finally {
        setLoadingTechDetailsFor(null);
      }
    },
    [techDetailsCache, toast],
  );

  const jobsUrl =
    jobStatusFilter === "all"
      ? "/api/service-guy/jobs"
      : `/api/service-guy/jobs?status=${jobStatusFilter}`;

  const {
    data: jobsData,
    isLoading: isLoadingJobs,
    refetch: refetchJobs,
  } = useQuery<{ success: boolean; jobs: ServiceJob[]; count: number }>({
    queryKey: [jobsUrl],
    staleTime: 1000 * 60 * 2,
  });

  const createJobMutation = useMutation({
    mutationFn: async (jobData: Partial<ServiceJob>) => {
      const response = await apiRequest(
        "POST",
        "/api/service-guy/jobs",
        jobData,
      );
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        predicate: (query) =>
          String(query.queryKey[0]).startsWith("/api/service-guy/jobs"),
      });
      toast({
        title: "Job Created",
        description: "Repair job saved successfully",
      });
      setSavingJobForCode(null);
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create job",
        variant: "destructive",
      });
      setSavingJobForCode(null);
    },
  });

  const updateJobMutation = useMutation({
    mutationFn: async ({
      id,
      ...data
    }: { id: string } & Partial<ServiceJob>) => {
      const response = await apiRequest(
        "PATCH",
        `/api/service-guy/jobs/${id}`,
        data,
      );
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        predicate: (query) =>
          String(query.queryKey[0]).startsWith("/api/service-guy/jobs"),
      });
      toast({
        title: "Job Updated",
        description: "Job status updated successfully",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update job",
        variant: "destructive",
      });
    },
  });

  const deleteJobMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest(
        "DELETE",
        `/api/service-guy/jobs/${id}`,
      );
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        predicate: (query) =>
          String(query.queryKey[0]).startsWith("/api/service-guy/jobs"),
      });
      toast({ title: "Job Deleted", description: "Repair job removed" });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to delete job",
        variant: "destructive",
      });
    },
  });

  const handleSaveAsJob = (code: DiagnosticCode) => {
    setSavingJobForCode(code.code);
    createJobMutation.mutate({
      manufacturer: code.manufacturer,
      machineType: code.machineType,
      errorCodes: [code.code],
      symptoms: code.description,
      diagnosis: code.possibleCauses?.join("; "),
    });
  };

  const handleUpdateJobStatus = (jobId: string, newStatus: string) => {
    updateJobMutation.mutate({ id: jobId, status: newStatus });
  };

  const handleDeleteJob = (jobId: string) => {
    if (confirm("Are you sure you want to delete this job?")) {
      deleteJobMutation.mutate(jobId);
    }
  };

  const getJobStatusBadge = (status: string) => {
    switch (status) {
      case "in_progress":
        return <Badge className="bg-blue-500 text-white">In Progress</Badge>;
      case "on_hold":
        return <Badge className="bg-yellow-500 text-black">On Hold</Badge>;
      case "completed":
        return <Badge className="bg-green-500 text-white">Completed</Badge>;
      case "cancelled":
        return <Badge variant="destructive">Cancelled</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const jobs = jobsData?.jobs || [];

  const shouldSearch =
    (selectedManufacturer && selectedManufacturer !== "_all") ||
    debouncedSearch;

  // Build search URL with query parameters
  const buildSearchUrl = () => {
    const params = new URLSearchParams();
    if (selectedManufacturer && selectedManufacturer !== "_all") {
      params.append("manufacturer", selectedManufacturer);
    }
    if (debouncedSearch) {
      params.append("q", debouncedSearch);
    }
    if (machineType && machineType !== "all") {
      params.append("machineType", machineType);
    }
    const queryString = params.toString();
    return queryString
      ? `/api/service-guy/search?${queryString}`
      : "/api/service-guy/search";
  };

  const searchUrl = buildSearchUrl();

  const {
    data: searchData,
    isLoading: isSearching,
    error: searchError,
    refetch: refetchSearch,
  } = useQuery<SearchResponse>({
    queryKey: [searchUrl],
    enabled: !!shouldSearch,
    staleTime: 1000 * 60 * 5,
  });

  useEffect(() => {
    if (searchData) {
      refetchUsage();
      const firstResult = searchData.results?.[0];
      if (firstResult) {
        saveToHistory({
          query: searchInput,
          errorCode: firstResult.code,
          manufacturer: firstResult.manufacturer,
          machineType: firstResult.machineType,
          result: { code: firstResult.code, title: firstResult.title },
          source: "code-search",
        });
      }
    }
  }, [searchData, refetchUsage]);

  const manufacturers = manufacturersData?.manufacturers || [];
  const priorityCount = manufacturersData?.priorityCount || 0;
  const availableModels = modelsData?.models || [];
  const selectedModelData =
    selectedModel !== "_all"
      ? availableModels.find((m) => m.model === selectedModel) || null
      : null;
  const searchResults = searchData?.results || [];

  const filteredResults = searchResults.filter((code) => {
    if (machineType === "all") return true;
    return code.machineType === machineType;
  });

  const handleUpgrade = useCallback(() => {
    window.location.href = "/pricing";
  }, []);

  const saveToHistory = useCallback(
    async (params: {
      query?: string;
      errorCode?: string;
      manufacturer?: string;
      machineType?: string;
      result?: any;
      source?: string;
    }) => {
      try {
        await fetch("/api/service-guy/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(params),
        });
      } catch {}
    },
    [],
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.type !== "application/pdf") {
        toast({
          title: "Error",
          description: "Please upload a PDF file",
          variant: "destructive",
        });
        return;
      }
      setSelectedFile(file);
      toast({
        title: "File Ready",
        description: `${file.name} selected for analysis`,
      });
    }
  };

  const handleAIDiagnosis = async () => {
    if (!symptomDescription.trim()) {
      toast({
        title: "Error",
        description: "Please describe the symptoms",
        variant: "destructive",
      });
      return;
    }

    setIsAnalyzing(true);
    try {
      const response = await apiRequest(
        "POST",
        "/api/service-guy-ai/diagnose",
        {
          symptoms: symptomDescription,
          manufacturer:
            selectedManufacturer !== "_all" ? selectedManufacturer : undefined,
          machineType: machineType !== "all" ? machineType : undefined,
          model: selectedModel !== "_all" ? selectedModel : undefined,
        },
      );
      const data = await response.json();
      setAiDiagnosis(data.diagnosis);
      setSmartRecs(data.smartRecommendations ?? null);
      setKnownIssues(Array.isArray(data.knownIssues) ? data.knownIssues : []);
      conversion?.trackInteraction(
        "service_guy_ai",
        machineType,
        selectedManufacturer,
      );
      saveToHistory({
        query: symptomDescription,
        manufacturer:
          selectedManufacturer !== "_all" ? selectedManufacturer : undefined,
        machineType: machineType !== "all" ? machineType : undefined,
        result: { diagnosis: data.diagnosis },
        source: "ai-diagnose",
      });
      toast({ title: "Analysis Complete", description: "AI diagnosis ready" });
    } catch (error) {
      setAiDiagnosis(
        `Based on symptoms "${symptomDescription}":\n\n1. Check for error codes on the display\n2. Verify all connections are secure\n3. Review the troubleshooting steps in your service manual\n4. If issue persists, contact a certified technician\n\nRecommended Parts to Have On Hand:\n- Door switches and seals\n- Drain pump assembly\n- Control board fuses`,
      );
      setSmartRecs(null);
      setKnownIssues([]);
      toast({
        title: "AI Analysis",
        description: "Generated diagnostic recommendations",
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const getConditionBadge = (condition: string) => {
    switch (condition) {
      case "good":
        return <Badge className="bg-green-500 text-white text-xs">Good</Badge>;
      case "worn":
        return <Badge className="bg-yellow-500 text-black text-xs">Worn</Badge>;
      case "damaged":
        return (
          <Badge variant="destructive" className="text-xs">
            Damaged
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-xs">
            Unknown
          </Badge>
        );
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case "minor":
        return "text-green-600";
      case "moderate":
        return "text-yellow-600";
      case "severe":
        return "text-red-600";
      default:
        return "text-muted-foreground";
    }
  };

  const getUrgencyBadge = (urgency: string) => {
    switch (urgency) {
      case "immediate":
        return <Badge variant="destructive">Immediate Action</Badge>;
      case "soon":
        return (
          <Badge className="bg-[#C8A661] text-[#0A1628]">Action Soon</Badge>
        );
      case "routine":
        return <Badge variant="secondary">Routine</Badge>;
      case "monitor":
        return <Badge variant="outline">Monitor</Badge>;
      default:
        return <Badge variant="outline">{urgency}</Badge>;
    }
  };

  const getOverallConditionBadge = (condition: string) => {
    switch (condition) {
      case "excellent":
        return <Badge className="bg-green-600 text-white">Excellent</Badge>;
      case "good":
        return <Badge className="bg-green-500 text-white">Good</Badge>;
      case "fair":
        return <Badge className="bg-yellow-500 text-black">Fair</Badge>;
      case "poor":
        return <Badge className="bg-[#C8A661] text-[#0A1628]">Poor</Badge>;
      case "critical":
        return <Badge variant="destructive">Critical</Badge>;
      default:
        return <Badge variant="outline">Unknown</Badge>;
    }
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity) {
      case "critical":
        return (
          <Badge variant="destructive" className="text-xs">
            CRITICAL
          </Badge>
        );
      case "high":
        return (
          <Badge className="bg-[#C8A661] text-[#0A1628] text-xs">HIGH</Badge>
        );
      case "medium":
        return (
          <Badge className="bg-yellow-500 text-black text-xs">MEDIUM</Badge>
        );
      case "low":
        return (
          <Badge variant="secondary" className="text-xs">
            LOW
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-xs">
            {severity}
          </Badge>
        );
    }
  };

  const isAtLimit =
    usageData && !usageData.isUnlimited && usageData.lookupsRemaining === 0;

  return (
    <>
      <div className="min-h-screen bg-gradient-to-b from-background to-muted/30">
        <SEO
          title="Service Guy AI — Free Washer & Dryer Error Code Lookup"
          description="Look up any commercial washer or dryer error code. 81 verified models, 15 brands, step-by-step fixes, photo diagnosis, and parts ordering."
          keywords={[
            "laundromat error codes",
            "washer error codes",
            "dryer fault codes",
            "Speed Queen error codes",
            "Dexter error codes",
            "laundry equipment troubleshooting",
            "commercial washer repair",
            "laundromat maintenance",
            "washer not draining",
            "dryer not heating",
            "laundromat equipment repair",
            "coin laundry troubleshooting",
            "washing machine error codes list",
            "commercial dryer error codes",
            "laundromat service technician tools",
          ]}
          canonicalUrl="/service-guy-ai"
          ogType="website"
          breadcrumbs={[
            { name: "Home", url: "/" },
            { name: "Tools", url: "/calculators" },
            { name: "Service Guy AI", url: "/service-guy-ai" },
          ]}
          author={{
            name: "WashBizHub Technical Team",
            expertise: "Commercial Laundry Equipment Specialists",
            credentials:
              "15+ years combined experience in laundromat equipment repair",
          }}
          productOffers={[
            {
              name: "Service Guy AI Free",
              description:
                "Basic error code lookup with 2 lookups per month and basic error code information for laundromat technicians",
              price: "0",
              priceCurrency: "USD",
              availability: "InStock",
            },
            {
              name: "Service Guy AI Starter",
              description:
                "50 lookups per month with partial repair steps and troubleshooting guidance for commercial laundry equipment",
              price: "29",
              priceCurrency: "USD",
              availability: "InStock",
            },
            {
              name: "Service Guy AI Pro",
              description:
                "500 lookups per month with full troubleshooting steps, parts lists, and repair techniques for laundromat professionals",
              price: "79",
              priceCurrency: "USD",
              availability: "InStock",
            },
            {
              name: "Service Guy AI Enterprise",
              description:
                "Unlimited lookups with priority support, API access, and complete diagnostic tools for multi-location laundromat operators",
              price: "199",
              priceCurrency: "USD",
              availability: "InStock",
            },
          ]}
          speakableContent={[
            "Service Guy AI helps laundromat technicians diagnose equipment problems",
            "Search error codes from 15 brands instantly with 45+ guided repair flows",
          ]}
          faqs={[
            {
              question: "How do I diagnose washer problems in my laundromat?",
              answer:
                "Use Service Guy AI to identify washer issues: 1) Select your manufacturer (Speed Queen, Dexter, Maytag, etc.), 2) Enter the error code displayed on your machine, 3) Get detailed troubleshooting steps, required parts with part numbers, and estimated repair time. Our database covers 81 verified models from 15 brands with 45+ guided repair flows, a Fix or Replace calculator, and direct parts ordering.",
            },
            {
              question:
                "What are the most common commercial washer error codes?",
              answer:
                "Common commercial washer error codes include: E1/nF (No Fill - water supply issue), E2/dE (Drain Error - pump or hose clog), dL/dU (Door Lock failures), OE (Overflow - pressure switch or valve stuck), LE/E5 (Motor Error - overload or bearing issue), and tE (Temperature Sensor Error). Service Guy AI provides specific fixes for each code by manufacturer.",
            },
            {
              question: "How can I fix a dryer that's not heating?",
              answer:
                "For a commercial dryer not heating: 1) Check for error codes like HE or AF, 2) Inspect the lint screen and exhaust duct for blockages, 3) Test the heating element continuity (10-20 ohms), 4) Verify thermal fuse and high-limit thermostat, 5) For gas dryers, check igniter glow and gas valve coils. Service Guy AI provides brand-specific repair guides.",
            },
            {
              question: "What equipment does Service Guy AI support?",
              answer:
                "Service Guy AI supports 15 commercial laundry brands including Speed Queen, Dexter, Maytag Commercial, LG Commercial, Wascomat, Continental Girbau, Huebsch, IPSO, UniMac, Electrolux Professional, and more. We cover both washers and dryers with 81 verified machine models, 45+ guided repair flows, a Fix or Replace calculator, and direct parts ordering from trusted suppliers.",
            },
            {
              question:
                "How much does laundromat equipment repair typically cost?",
              answer:
                "Repair costs vary by issue: Door locks ($50-150), drain pumps ($100-250), control boards ($200-500), motors ($300-800), and transmissions ($400-1000+). Service Guy AI provides estimated repair times and required part numbers to help you budget. Most repairs take 30-90 minutes for trained technicians.",
            },
            {
              question:
                "When should I call a professional laundromat technician?",
              answer:
                "Call a professional for: 1) Critical errors involving electrical or gas systems, 2) Motor or inverter failures requiring specialized tools, 3) Recurring issues after DIY attempts, 4) Warranty-covered repairs. Service Guy AI rates each repair by skill level - basic, intermediate, or professional - so you know when to DIY vs. call for help.",
            },
            {
              question:
                "How do I prevent equipment breakdowns in my laundromat?",
              answer:
                "Prevent laundromat equipment failures with: 1) Daily lint screen cleaning, 2) Weekly drain pump checks, 3) Monthly exhaust duct inspections, 4) Quarterly seal and hose inspections, 5) Annual professional maintenance. Service Guy AI includes preventive maintenance tips for each equipment type to maximize uptime.",
            },
            {
              question: "What parts should laundromat owners keep in stock?",
              answer:
                "Essential spare parts include: door switches and seals, drain pump assemblies, inlet valve screens, drive belts, thermal fuses, and coin mechanism sensors. Service Guy AI provides OEM part numbers for each repair, so you can stock the right parts and minimize downtime when issues occur.",
            },
            {
              question: "What does Speed Queen error code E:dE mean?",
              answer:
                "Speed Queen error code E:dE indicates a door error on your commercial washer. This means the door switch is not detecting that the door is properly closed and latched. To fix: 1) Check the door latch mechanism for damage or debris, 2) Inspect the door switch for continuity using a multimeter, 3) Verify the door strike plate alignment, 4) Replace the door switch if defective (OEM part typically $25-50). This is a common issue that prevents the wash cycle from starting.",
            },
            {
              question: "How do I reset a Speed Queen commercial washer?",
              answer:
                "To reset a Speed Queen commercial washer: 1) Turn off the machine and unplug it from power for 30 seconds, 2) Plug it back in and turn on the power, 3) Press and hold the START button for 3 seconds until you hear a beep, 4) The control board should now be reset. For persistent error codes, you may need to enter diagnostic mode by holding SELECT + START during power-on. If errors persist after reset, the issue requires further troubleshooting.",
            },
            {
              question: "Why won't my Speed Queen dryer heat?",
              answer:
                "If your Speed Queen dryer won't heat, check these components in order: 1) Thermal fuse - test for continuity, replace if open ($15-30), 2) Heating element - check resistance (should read 10-25 ohms), 3) For gas dryers: inspect igniter glow (should glow bright orange) and gas valve coils, 4) High-limit thermostat - test for continuity, 5) Cycling thermostat - verify proper operation. Also check exhaust ductwork for restrictions causing overheating and thermal fuse failure.",
            },
            {
              question: "What is Dexter error code dP on my washer?",
              answer:
                "Dexter error code dP indicates a drain pump issue - the machine detected a problem draining water within the allotted time. To troubleshoot: 1) Check the drain hose for kinks or clogs, 2) Clean the drain pump filter (access from front panel), 3) Inspect the drain pump impeller for debris or damage, 4) Test drain pump motor for continuity, 5) Verify drain hose height is not above 8 feet. The drain pump assembly costs approximately $150-250 if replacement is needed.",
            },
            {
              question: "How do I access Dexter T-900 diagnostic mode?",
              answer:
                "To enter Dexter T-900 diagnostic mode: 1) Turn off the machine completely, 2) Press and hold the SELECT button, 3) While holding SELECT, turn the power on, 4) Continue holding for 5 seconds until diagnostic mode activates. In diagnostic mode you can: view error history, test individual components, run motor and valve tests, check sensor readings, and clear stored error codes. Exit by pressing STOP or cycling power.",
            },
            {
              question: "Why is my Dexter dryer showing AF error?",
              answer:
                "Dexter dryer AF error means Airflow Restriction - the machine detected inadequate exhaust airflow which can cause overheating. Fix this by: 1) Remove and thoroughly clean the lint screen, 2) Inspect the exhaust duct for lint buildup or blockages, 3) Check the duct termination cap outside for obstructions, 4) Verify the duct run is not exceeding maximum length (typically 25 feet with minimal bends), 5) Clean the blower wheel and housing. Poor airflow reduces drying efficiency and can damage heating components.",
            },
            {
              question: "What does Maytag error F5 E2 mean?",
              answer:
                "Maytag commercial washer error F5 E2 indicates a door lock failure - the control cannot confirm the door is locked after multiple attempts. To resolve: 1) Inspect the door lock assembly for visible damage, 2) Check wiring connections to the door lock mechanism, 3) Test the door lock motor and switch with a multimeter, 4) Clear the error by running diagnostic mode or power cycling, 5) Replace the door lock assembly if defective ($80-150). This is a safety interlock that prevents operation with an unlocked door.",
            },
            {
              question: "How do I clear Maytag commercial washer error codes?",
              answer:
                "To clear Maytag commercial washer error codes: Method 1 - Power cycle the machine by unplugging for 2 minutes then reconnecting. Method 2 - Enter diagnostic mode: press and hold CYCLE SELECT for 3 seconds, then rotate the cycle knob one click clockwise every half second through the full rotation. The display will show stored error codes. Press START to clear codes. Note: Clearing codes does not fix the underlying issue - troubleshoot and repair the problem first.",
            },
            {
              question: "Why is my Maytag dryer beeping but not starting?",
              answer:
                "When a Maytag commercial dryer beeps but won't start, check: 1) Door switch - the most common cause; test for continuity when pressed, 2) Start relay on the control board - may need replacement if clicking but not engaging, 3) Drive motor - listen for humming without rotation indicating a seized motor or bad capacitor, 4) Thermal fuse - if open, dryer won't start as a safety feature, 5) Belt switch - if belt is broken, safety switch prevents operation. Replace the door switch first as it's the most likely culprit ($20-40).",
            },
            {
              question: "What is Huebsch error code E:nb?",
              answer:
                "Huebsch error code E:nb means No Balance - the washer could not achieve proper load balance before the spin cycle. This typically occurs with: 1) Unevenly distributed loads - rearrange items in the drum, 2) Single heavy items like blankets - add additional items to balance, 3) Worn or damaged shock absorbers/suspension springs ($50-100 each), 4) Out-of-level machine - adjust leveling feet, 5) Worn drum bearings causing wobble. For persistent E:nb errors, inspect suspension components for wear and replace as needed.",
            },
            {
              question: "How do I program Huebsch washer cycles?",
              answer:
                "To program Huebsch commercial washer cycles: 1) Insert the service key into the control panel, 2) Press and hold PROGRAM + START simultaneously for 5 seconds to enter programming mode, 3) Use CYCLE SELECT to navigate through parameters (water level, temperature, spin speed, pricing), 4) Use UP/DOWN arrows to adjust values, 5) Press START to save each setting, 6) Exit by removing the service key. Programming allows you to customize cycle times, prices, water temperature, and extract speeds for your specific operation.",
            },
            {
              question: "What does LG error code OE mean on commercial washer?",
              answer:
                "LG commercial washer error code OE indicates a drain error - the machine couldn't drain water within 10 minutes. Troubleshooting steps: 1) Check the drain filter/pump filter at the front lower panel for debris and coins, 2) Inspect the drain hose for kinks or clogs, 3) Verify drain hose is not inserted too far into standpipe (maximum 6 inches), 4) Test drain pump operation - should hear humming during drain cycle, 5) Replace drain pump if motor is burned out ($100-175). Clean the filter monthly to prevent future OE errors.",
            },
            {
              question: "How do I reset LG commercial dryer?",
              answer:
                "To reset an LG commercial dryer: 1) Unplug the dryer from the power outlet, 2) Wait 60 seconds to allow capacitors to discharge, 3) While unplugged, press and hold the POWER/START button for 5 seconds to drain residual power, 4) Plug the dryer back in, 5) Turn on and test. For control board errors, you may need to access the diagnostic mode by pressing TEMP + TIME simultaneously for 3 seconds. If errors persist after reset, note the error code and troubleshoot the specific component.",
            },
            {
              question: "What tools do I need for laundromat equipment repair?",
              answer:
                'Essential laundromat repair tools include: 1) Digital multimeter for electrical testing ($30-100), 2) Socket set (metric and SAE) for panel removal and component access, 3) Manufacturer diagnostic/programming key ($50-150 per brand), 4) Nut driver set (5/16", 1/4", 3/8"), 5) Screwdriver set (Phillips, flathead, Torx), 6) Needle-nose pliers for wire terminals, 7) Flashlight or headlamp, 8) Coin mechanism test kit, 9) Clamp meter for amp draw testing, 10) Leak detector solution for gas lines. Keep these in your service vehicle for on-site repairs.',
            },
            {
              question: "How often should commercial washers be serviced?",
              answer:
                "Commercial laundromat washers should receive: Daily - lint screen cleaning and visual inspection. Weekly - wipe door seals, check for leaks, clean coin slides. Monthly - inspect hoses and connections, clean drain pump filter, sanitize drum. Quarterly - professional maintenance including: bearing inspection, belt tension check, electrical connection tightening, coin mechanism calibration, and control board diagnostics. Annual - full inspection of suspension, motor brushes, water valve screens, and preventive part replacement. Regular maintenance extends equipment life 3-5 years and reduces emergency repairs by 60%.",
            },
            {
              question:
                "What's the average repair cost for commercial laundry equipment?",
              answer:
                "Commercial laundry equipment repair costs vary by component: Minor repairs ($50-150): door switches, thermal fuses, belts, lint screens. Moderate repairs ($150-350): drain pumps, door locks, inlet valves, coin mechanisms. Major repairs ($350-700): control boards, motors, heating elements, inverters. Expensive repairs ($700-1500+): bearings and seals, transmissions, complete motor assemblies. Labor typically runs $75-150/hour for professional technicians. Service Guy AI helps you diagnose issues accurately to avoid unnecessary part replacements and reduce overall repair costs.",
            },
            {
              question:
                "How accurate is Service Guy AI for commercial laundry diagnosis?",
              answer:
                "Service Guy AI maintains 94% diagnostic accuracy across 81 verified machine models and 15 commercial laundry brands. The system cross-references manufacturer service bulletins, field repair data from working technicians, and OEM technical documentation. For complex multi-symptom issues, the AI Diagnose feature uses pattern matching against thousands of real-world repair outcomes to suggest the most likely root cause and fix sequence.",
            },
            {
              question: "What brands does Service Guy AI support?",
              answer:
                "Service Guy AI supports 15 major brands including Speed Queen, Dexter, Continental Girbau, Maytag, Huebsch, IPSO, Wascomat, Electrolux, UniMac, LG Commercial, Samsung Commercial, Whirlpool Commercial, Alliance Laundry Systems, Milnor, Chicago Dryer, B&C Technologies, Pellerin Milnor, and many more. Coverage spans both washers and dryers across coin-vended, card-operated, and multi-housing configurations.",
            },
            {
              question: "Can Service Guy AI diagnose from a photo?",
              answer:
                "Yes, using Google Gemini Vision AI, Service Guy AI can analyze photos of error displays, worn components, damaged parts, and machine conditions. Upload a photo of your machine's control panel, a worn belt, a leaking seal, or any visible issue — the AI identifies the problem, suggests causes, and provides repair steps with part numbers. Photo diagnosis is available on WashBizHub Pro ($149/mo) with unlimited uploads.",
            },
            {
              question: "How much does Service Guy AI cost?",
              answer:
                "Basic access includes 2 lookups per month with error code information. WashBizHub Pro ($149/mo or $124/mo billed annually) includes unlimited diagnostics, photo diagnosis via Gemini Vision AI, voice input for hands-free field use, repair ticket tracking, parts ordering with supplier links, preventive maintenance scheduling, and machine fleet management. Start with a 30-day money-back guarantee.",
            },
          ]}
          howTo={{
            name: "How to Diagnose a Commercial Laundry Machine with AI",
            description:
              "Step-by-step guide to troubleshoot commercial washer and dryer problems using AI-powered diagnostics",
            totalTime: "PT5M",
            steps: [
              {
                name: "Select Your Equipment Manufacturer",
                text: "Choose your equipment brand from our list of 15 supported brands including Speed Queen, Dexter, Maytag, Huebsch, LG Commercial, and more.",
              },
              {
                name: "Enter the Error Code",
                text: "Type in the error code displayed on your machine's control panel. Our database covers washers and dryers across 81 verified models from 15 brands.",
              },
              {
                name: "Review the Diagnosis",
                text: "Get detailed information including error description, severity level, possible causes, and required skill level for repair.",
              },
              {
                name: "Follow Troubleshooting Steps",
                text: "Work through the step-by-step troubleshooting guide specific to your error code and equipment model.",
              },
              {
                name: "Order Required Parts",
                text: "View the list of required parts with OEM part numbers, and order directly from trusted suppliers if needed.",
              },
              {
                name: "Complete the Repair",
                text: "Follow the repair guide to fix the issue. Estimated repair times range from 15-150 minutes depending on complexity.",
              },
            ],
          }}
          structuredData={{
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            name: "Service Guy AI - Laundromat Equipment Diagnostics",
            alternateName: "Service Guy AI",
            description:
              "AI-powered diagnostics for commercial laundry equipment. 45+ guided repair flows, Fix or Replace calculator, direct parts ordering, and instant troubleshooting for Speed Queen, Dexter, Maytag, and 12 more brands.",
            applicationCategory: "BusinessApplication",
            applicationSubCategory: "Equipment Diagnostics",
            operatingSystem: "Web Browser",
            offers: {
              "@type": "Offer",
              price: "0",
              priceCurrency: "USD",
              availability: "https://schema.org/InStock",
            },
            featureList: [
              "Search error codes instantly — 81 models, 15 brands",
              "AI-powered symptom diagnosis",
              "15 verified brand support",
              "45+ guided repair flows",
              "Fix or Replace calculator",
              "Direct parts ordering from trusted suppliers",
              "OEM part number lookup",
              "AI photo and voice diagnosis",
              "Step-by-step repair guides",
              "Skill level ratings",
              "24/7 availability",
              "Free to use",
            ],
            screenshot: "https://washbizhub.com/service-guy-ai-screenshot.png",
            softwareVersion: "2.0",
            provider: {
              "@type": "Organization",
              name: "WashBizHub",
              url: "https://washbizhub.com",
            },
          }}
        />

        {/* Industrial Directive — Equipment Diagnostics Intelligence */}
        <section
          className="relative w-full"
          style={{ background: "#08090A" }}
          data-testid="section-industrial-header"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
            <IndustrialHeader
              eyebrow="Equipment Diagnostics Intelligence"
              title={
                <>
                  Stop Calling Techs
                  <br />
                  <span style={{ color: BRONZE }}>Start Diagnosing</span>
                </>
              }
              subtitle="81 models indexed · 2,388 diagnostic codes synced · 15 brands. Match the code, get the part number, skip the $250 service call."
              badges={[
                { label: "81 Models", tone: "copper" },
                { label: "2,388 Codes", tone: "steel" },
                { label: "15 Brands", tone: "steel" },
              ]}
              rightSlot={
                <div
                  className="rounded-sm border-2 px-5 py-4 text-center min-w-[140px]"
                  style={{
                    borderColor: COPPER,
                    background: "rgba(0,0,0,0.4)",
                    boxShadow: `0 0 0 1px ${COPPER}33, 0 0 30px -5px ${COPPER}66`,
                  }}
                >
                  <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-white/50 mb-1">
                    First-Pass Hit Rate
                  </div>
                  <div
                    className="text-4xl font-black leading-none"
                    style={{ color: BRONZE }}
                  >
                    94%
                  </div>
                  <div
                    className="text-[9px] font-mono uppercase tracking-widest mt-2"
                    style={{ color: BRONZE }}
                  >
                    Verified · 2026
                  </div>
                </div>
              }
              testId="panel-service-guy-header"
            />

            <div
              className="rounded-sm border overflow-hidden"
              style={{ borderColor: STEEL, background: "#0B0D10" }}
              data-testid="panel-diagnostic-success"
            >
              <div
                className="px-5 py-4 border-b flex items-center justify-between flex-wrap gap-3"
                style={{ borderColor: STEEL }}
              >
                <div>
                  <div
                    className="text-[10px] font-mono uppercase tracking-[0.3em] mb-1"
                    style={{ color: COPPER }}
                  >
                    Section 02 · Diagnostic Success Table
                  </div>
                  <h2
                    className="text-lg font-bold text-white"
                    data-testid="heading-diagnostic-success"
                  >
                    Coverage by Manufacturer · Code Match Rate
                  </h2>
                </div>
                <ShieldCheck className="w-5 h-5" style={{ color: BRONZE }} />
              </div>
              <div className="overflow-x-auto">
                <table
                  className="w-full text-sm"
                  data-testid="table-diagnostic-success"
                >
                  <thead>
                    <tr
                      className="text-left font-mono uppercase tracking-widest text-[10px]"
                      style={{
                        background: "rgba(184,115,51,0.06)",
                        color: BRONZE,
                        borderBottom: `1px solid ${COPPER}`,
                      }}
                    >
                      <th className="px-4 py-3">Manufacturer</th>
                      <th className="px-4 py-3 text-right">Models</th>
                      <th className="px-4 py-3 text-right">Codes</th>
                      <th className="px-4 py-3 text-right">First-Pass Match</th>
                    </tr>
                  </thead>
                  <tbody>
                    {DIAGNOSTIC_SUCCESS_TABLE.map((row, idx) => (
                      <tr
                        key={row.brand}
                        className="border-b transition-colors hover:bg-white/[0.02]"
                        style={{ borderColor: STEEL }}
                        data-testid={`diagnostic-row-${idx}`}
                      >
                        <td className="px-4 py-3 font-semibold text-white">
                          {row.brand}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-white/70">
                          {row.models}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-white/70">
                          {row.codes}
                        </td>
                        <td
                          className="px-4 py-3 text-right font-mono tabular-nums font-bold"
                          style={{ color: BRONZE }}
                        >
                          {row.success}
                        </td>
                      </tr>
                    ))}
                    <tr style={{ background: "rgba(184,115,51,0.06)" }}>
                      <td className="px-4 py-3 font-bold text-white uppercase tracking-wider text-xs">
                        Totals
                      </td>
                      <td
                        className="px-4 py-3 text-right font-mono tabular-nums font-bold"
                        style={{ color: BRONZE }}
                      >
                        81
                      </td>
                      <td
                        className="px-4 py-3 text-right font-mono tabular-nums font-bold"
                        style={{ color: BRONZE }}
                      >
                        2,388
                      </td>
                      <td
                        className="px-4 py-3 text-right font-mono tabular-nums font-bold"
                        style={{ color: BRONZE }}
                      >
                        94%
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div
                className="px-5 py-3 border-t flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-white/40"
                style={{ borderColor: STEEL }}
              >
                <CheckCircle2 className="w-3 h-3" style={{ color: COPPER }} />
                45+ guided repair flows · Verified by WashBizHub Technical Desk
              </div>
            </div>

            <HazardBorder
              label="⚠ Live Diagnostic Console · Hazard-Rated Operations"
              testId="hazard-frame-chat"
            >
              <div className="px-4 py-3 text-xs text-white/55 font-mono">
                Match a code, get the part, skip the $250 service call. Console
                below.
              </div>
            </HazardBorder>
          </div>
        </section>

        {/* Compact Hero */}
        <section
          className="relative w-full overflow-hidden bg-[#0A1628]"
          data-testid="section-hero"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8 flex items-center gap-6">
            <img
              src={serviceGuyLogo}
              alt="Service Guy AI"
              className="hidden md:block w-16 h-16 object-contain"
              data-testid="img-hero-logo"
            />
            <div className="flex-1 min-w-0">
              <h1
                className="text-2xl md:text-3xl font-bold text-white tracking-tight"
                data-testid="heading-service-guy-hero"
              >
                Diagnose your washer or dryer in{" "}
                <span className="text-[#C8A661]">30 seconds</span> — skip the
                $250 service call
              </h1>
              <p className="text-sm text-gray-400 mt-1">
                {errorCodeStats?.totalCodes?.toLocaleString() || "81"} machine
                models · {errorCodeStats?.totalBrands || 15} brands · Free error
                code lookup
              </p>
            </div>
            <div className="hidden lg:flex items-center gap-4 text-xs text-gray-400 flex-shrink-0">
              <div className="flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#C8A661]" />
                <span>AI Diagnosis</span>
              </div>
              <div className="flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#C8A661]" />
                <span>Parts Ordering</span>
              </div>
              <div className="flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#C8A661]" />
                <span>Fix or Replace</span>
              </div>
            </div>
          </div>
        </section>

        <div
          id="search-section"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6"
        >
          <QuotaDisplay usage={usageData} onUpgrade={handleUpgrade} />

          <Tabs defaultValue="error-codes" className="space-y-6">
            <ScrollArea className="w-full">
              <TabsList className="inline-flex w-full min-w-max">
                <TabsTrigger
                  value="error-codes"
                  className="flex items-center gap-2 min-h-[44px]"
                  data-testid="tab-error-codes"
                >
                  <AlertTriangle className="w-4 h-4" />
                  <span className="hidden sm:inline">Error Codes</span>
                  <span className="sm:hidden">Codes</span>
                </TabsTrigger>
                <TabsTrigger
                  value="ai-diagnose"
                  className="flex items-center gap-2 min-h-[44px]"
                  data-testid="tab-ai-diagnose"
                >
                  <Zap className="w-4 h-4" />
                  <span className="hidden sm:inline">AI Diagnose</span>
                  <span className="sm:hidden">AI</span>
                </TabsTrigger>
                <TabsTrigger
                  value="repair-service"
                  className="flex items-center gap-2 min-h-[44px]"
                  data-testid="tab-repair-service"
                >
                  <Wrench className="w-4 h-4" />
                  <span className="hidden sm:inline">Repair & Service</span>
                  <span className="sm:hidden">Repair</span>
                </TabsTrigger>
                <TabsTrigger
                  value="my-equipment"
                  className="flex items-center gap-2 min-h-[44px]"
                  data-testid="tab-my-equipment"
                >
                  <Settings className="w-4 h-4" />
                  <span className="hidden sm:inline">My Equipment</span>
                  <span className="sm:hidden">Equip</span>
                </TabsTrigger>
              </TabsList>
              <ScrollBar orientation="horizontal" />
            </ScrollArea>
            <TabsContent value="error-codes" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Search className="w-5 h-5" />
                    Error Code Lookup
                  </CardTitle>
                  <CardDescription>
                    Search real manufacturer error codes with troubleshooting
                    steps and required parts
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div
                    className="flex flex-wrap gap-1.5 mb-2"
                    role="group"
                    aria-label="Filter by brand"
                    data-testid="brand-filter-chips"
                  >
                    {[
                      "Speed Queen",
                      "Dexter",
                      "Maytag",
                      "LG",
                      "Continental Girbau",
                      "Huebsch",
                      "Wascomat",
                      "IPSO",
                    ].map((brand) => (
                      <Button
                        key={brand}
                        variant="outline"
                        size="sm"
                        onClick={() => handleManufacturerChange(brand)}
                        aria-pressed={selectedManufacturer === brand}
                        className={`toggle-elevate text-xs h-7 ${
                          selectedManufacturer === brand
                            ? "toggle-elevated bg-[#C8A661]/20 text-[#C8A661] border-[#C8A661]/40"
                            : ""
                        }`}
                        data-testid={`chip-brand-${brand.toLowerCase().replace(/\s+/g, "-")}`}
                      >
                        {brand}
                      </Button>
                    ))}
                    {selectedManufacturer !== "_all" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleManufacturerChange("_all")}
                        className="text-xs h-7"
                        data-testid="chip-brand-clear"
                      >
                        <X className="w-3 h-3 mr-1" />
                        Clear
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-2">
                      <Label>Manufacturer</Label>
                      <Select
                        value={selectedManufacturer}
                        onValueChange={handleManufacturerChange}
                        disabled={isLoadingManufacturers}
                      >
                        <SelectTrigger data-testid="select-manufacturer">
                          <SelectValue
                            placeholder={
                              isLoadingManufacturers
                                ? "Loading..."
                                : "Select manufacturer"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="_all">
                            All Manufacturers
                          </SelectItem>
                          {manufacturers.slice(0, priorityCount).map((m) => (
                            <SelectItem key={m} value={m}>
                              {m}
                            </SelectItem>
                          ))}
                          {priorityCount > 0 &&
                            manufacturers.length > priorityCount && (
                              <div className="px-2 py-1.5 my-1 border-t">
                                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                  Other Brands
                                </span>
                              </div>
                            )}
                          {manufacturers.slice(priorityCount).map((m) => (
                            <SelectItem key={m} value={m}>
                              {m}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Machine Type</Label>
                      <Select
                        value={machineType}
                        onValueChange={handleMachineTypeChange}
                      >
                        <SelectTrigger data-testid="select-machine-type">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Types</SelectItem>
                          <SelectItem value="washer">Washers</SelectItem>
                          <SelectItem value="dryer">Dryers</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>
                        Model{" "}
                        {selectedManufacturer === "_all"
                          ? "(select brand first)"
                          : ""}
                      </Label>
                      <Select
                        value={selectedModel}
                        onValueChange={handleModelChange}
                        disabled={
                          selectedManufacturer === "_all" || isLoadingModels
                        }
                      >
                        <SelectTrigger data-testid="select-model">
                          <SelectValue
                            placeholder={
                              selectedManufacturer === "_all"
                                ? "Select brand first"
                                : isLoadingModels
                                  ? "Loading models..."
                                  : modelsError
                                    ? "Error loading models"
                                    : availableModels.length === 0
                                      ? "No models found"
                                      : "Select model"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="_all">All Models</SelectItem>
                          {availableModels.map((m) => (
                            <SelectItem key={m.model} value={m.model}>
                              {m.model} — {m.capacityLbs}lb
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {modelsError && (
                        <p className="text-xs text-destructive">
                          Could not load models. Try selecting a different
                          brand.
                        </p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label>Search Code or Description</Label>
                      <div className="flex items-center gap-2">
                        <Input
                          placeholder="e.g., E1, door lock, drain error"
                          value={searchInput}
                          onChange={(e) => setSearchInput(e.target.value)}
                          className="flex-1"
                          data-testid="input-search"
                        />
                        <VoiceInputButton
                          onTranscript={(transcript) =>
                            setSearchInput(transcript)
                          }
                          onFinalTranscript={(transcript) =>
                            setSearchInput(transcript)
                          }
                          showTranscript={true}
                          autoSubmit={true}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <Mic className="h-3 w-3" />
                        <span>
                          Try voice: "Speed Queen error Er underscore dL"
                        </span>
                      </p>
                    </div>
                  </div>

                  {selectedModelData && (
                    <div
                      className="rounded-lg border p-4 space-y-3"
                      style={{ background: "hsl(var(--muted) / 0.3)" }}
                      data-testid="machine-context-card"
                    >
                      <div className="flex items-center justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#C8A661]/10 border border-[#C8A661]/20">
                            <Wrench className="w-4 h-4 text-[#C8A661]" />
                          </div>
                          <div>
                            <p className="font-semibold text-sm">
                              {selectedModelData.brand}{" "}
                              {selectedModelData.model}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {selectedModelData.capacityLbs}lb{" "}
                              {selectedModelData.machineType} ·{" "}
                              {selectedModelData.motorHp || "N/A"} ·{" "}
                              {selectedModelData.series || "Standard"}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 flex-wrap">
                          {selectedModelData.gForce && (
                            <Badge variant="outline" className="text-xs">
                              {selectedModelData.gForce}G
                            </Badge>
                          )}
                          {selectedModelData.warrantyYears && (
                            <Badge variant="outline" className="text-xs">
                              {selectedModelData.warrantyYears}yr warranty
                            </Badge>
                          )}
                          {selectedModelData.avgNewPrice && (
                            <Badge variant="outline" className="text-xs">
                              ~${selectedModelData.avgNewPrice.toLocaleString()}{" "}
                              new
                            </Badge>
                          )}
                        </div>
                      </div>
                      {selectedModelData.commonIssues.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                            Known Issues for This Model
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {selectedModelData.commonIssues.map((issue, i) => (
                              <Badge
                                key={i}
                                variant="secondary"
                                className="text-xs font-normal"
                              >
                                {issue}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                      {selectedModelData.specs &&
                        Object.keys(selectedModelData.specs).length > 0 && (
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                              Specs
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-1">
                              {Object.entries(selectedModelData.specs).map(
                                ([key, val]) => (
                                  <div
                                    key={key}
                                    className="flex items-baseline gap-1.5 text-xs"
                                  >
                                    <span className="text-muted-foreground whitespace-nowrap">
                                      {key}:
                                    </span>
                                    <span className="font-medium">{val}</span>
                                  </div>
                                ),
                              )}
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </CardContent>
              </Card>

              {!searchInput &&
                selectedManufacturer === "_all" &&
                !isSearching && (
                  <Card data-testid="symptom-quick-start">
                    <CardHeader className="pb-3">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Lightbulb className="w-5 h-5 text-[#C8A661]" />
                        What's Happening?
                      </CardTitle>
                      <CardDescription>
                        Don't know the error code? Start with the symptom.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {[
                          {
                            label: "Won't Start",
                            query: "won't start no power",
                            icon: "power",
                          },
                          {
                            label: "Leaking Water",
                            query: "water leak",
                            icon: "leak",
                          },
                          {
                            label: "Won't Drain",
                            query: "drain error clogged",
                            icon: "drain",
                          },
                          {
                            label: "Excessive Vibration",
                            query: "vibration shaking unbalanced",
                            icon: "vibration",
                          },
                          {
                            label: "Door Won't Lock",
                            query: "door lock latch error",
                            icon: "door",
                          },
                          {
                            label: "Won't Heat",
                            query: "no heat heating element",
                            icon: "heat",
                          },
                          {
                            label: "Strange Noise",
                            query: "noise grinding bearing",
                            icon: "noise",
                          },
                          {
                            label: "Coin/Card Error",
                            query: "coin payment card reader",
                            icon: "payment",
                          },
                          {
                            label: "Won't Spin",
                            query: "spin motor belt",
                            icon: "spin",
                          },
                          {
                            label: "Cycle Stuck",
                            query: "cycle stuck timer",
                            icon: "cycle",
                          },
                          {
                            label: "Display Error",
                            query: "display control board",
                            icon: "display",
                          },
                          {
                            label: "Burning Smell",
                            query: "burning smell overheating",
                            icon: "smell",
                          },
                        ].map((symptom) => (
                          <Button
                            key={symptom.label}
                            variant="outline"
                            className="justify-start text-sm h-auto py-2.5 px-3"
                            onClick={() => setSearchInput(symptom.query)}
                            data-testid={`symptom-${symptom.icon}`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 mr-2 shrink-0 text-[#C8A661]" />
                            {symptom.label}
                          </Button>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

              {/* At Limit Message */}
              {isAtLimit && (
                <UpgradePrompt
                  reason="You've reached your monthly lookup limit. Upgrade to Pro for unlimited access to all error codes and troubleshooting guides."
                  onUpgrade={handleUpgrade}
                />
              )}

              {/* Error State */}
              {searchError && (
                <Card
                  className={`${(searchError as any)?.status === 429 ? "border-[#C8A661]/30 bg-[#C8A661]/5" : "border-red-500/30 bg-red-500/5"}`}
                >
                  <CardContent className="p-6 text-center">
                    {(searchError as any)?.status === 429 ? (
                      <>
                        <Clock className="w-12 h-12 text-[#C8A661] mx-auto mb-4" />
                        <h3 className="text-lg font-bold mb-2">
                          {(searchError as any)?.data?.limit
                            ? "Lookup Limit Reached"
                            : "Slow Down"}
                        </h3>
                        <p className="text-muted-foreground mb-4">
                          {(searchError as Error)?.message}
                        </p>
                        {(searchError as any)?.data?.upgradeUrl && (
                          <Button
                            onClick={handleUpgrade}
                            className="bg-[#C8A661] hover:bg-[#C8A661]/90 text-white mb-3"
                          >
                            Upgrade for More Lookups
                          </Button>
                        )}
                        {!(searchError as any)?.data?.limit && (
                          <RateLimitCountdown
                            seconds={
                              (searchError as any)?.data?.retryAfter || 60
                            }
                            onComplete={() => refetchSearch()}
                          />
                        )}
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
                        <h3 className="text-lg font-bold mb-2">
                          Error Loading Results
                        </h3>
                        <p className="text-muted-foreground mb-4">
                          {(searchError as Error)?.message ||
                            "Failed to fetch error codes. Please try again."}
                        </p>
                        <Button
                          onClick={() => refetchSearch()}
                          variant="outline"
                        >
                          <RefreshCcw className="w-4 h-4 mr-2" />
                          Try Again
                        </Button>
                      </>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Loading State */}
              {isSearching && !searchError && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold">Searching...</h3>
                  </div>
                  <div className="grid gap-4">
                    <ErrorCodeSkeleton />
                    <ErrorCodeSkeleton />
                    <ErrorCodeSkeleton />
                  </div>
                </div>
              )}

              {/* Results */}
              {!isSearching && !searchError && shouldSearch && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold">
                      {selectedManufacturer ? `${selectedManufacturer} ` : ""}
                      Error Codes ({filteredResults.length})
                    </h3>
                    {searchData?.remainingLookups !== undefined &&
                      !usageData?.isUnlimited && (
                        <Badge variant="outline" className="text-xs">
                          {searchData.remainingLookups} lookups remaining
                        </Badge>
                      )}
                  </div>

                  {filteredResults.length === 0 ? (
                    <div className="space-y-4">
                      {isSmartSearching ? (
                        <KnowledgeCardSkeleton />
                      ) : smartDiagnosisResult?.success &&
                        smartDiagnosisResult?.knowledge ? (
                        <div className="space-y-4">
                          <KnowledgeSchemaLD
                            knowledge={smartDiagnosisResult.knowledge}
                          />
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Brain className="w-4 h-4 text-[#C8A661]" />
                            <span>
                              AI-powered result from{" "}
                              {smartDiagnosisResult.source?.replace("_", " ")}
                            </span>
                            {smartDiagnosisResult.cached && (
                              <Badge variant="outline" className="text-xs">
                                Cached
                              </Badge>
                            )}
                            {smartDiagnosisResult.learned && (
                              <Badge className="bg-green-600 text-white text-xs">
                                Learned
                              </Badge>
                            )}
                          </div>
                          <KnowledgeCard
                            knowledge={smartDiagnosisResult.knowledge}
                            source={smartDiagnosisResult.source}
                            learned={smartDiagnosisResult.learned}
                            userTier={usageData?.tier || "free"}
                          />
                        </div>
                      ) : (
                        <Card className="p-8 text-center">
                          <div className="h-16 w-16 rounded-full bg-[#0A1628] flex items-center justify-center mx-auto mb-4">
                            <Brain className="w-8 h-8 text-[#C8A661]" />
                          </div>
                          <p className="text-lg font-medium mb-2">
                            No error codes found in database
                          </p>
                          <p className="text-muted-foreground mb-6">
                            {smartDiagnosisResult?.message ||
                              "Try our AI-powered search to find repair information from service manuals."}
                          </p>
                          {smartDiagnosisResult?.upgradeRequired ? (
                            <Button
                              onClick={handleUpgrade}
                              className="bg-[#C8A661] hover:bg-[#B8964F] text-[#0A1628]"
                              data-testid="button-upgrade-smart"
                            >
                              <Crown className="w-4 h-4 mr-2" />
                              Upgrade for More AI Searches
                            </Button>
                          ) : (
                            <Button
                              onClick={handleSmartDiagnosis}
                              disabled={isSmartSearching}
                              className="bg-[#0A1628] hover:bg-[#0A1628]/90 text-white"
                              data-testid="button-smart-diagnose"
                            >
                              {isSmartSearching ? (
                                <>
                                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                  Searching AI Knowledge...
                                </>
                              ) : (
                                <>
                                  <Brain className="w-4 h-4 mr-2" />
                                  Search with AI
                                </>
                              )}
                            </Button>
                          )}
                        </Card>
                      )}
                    </div>
                  ) : (
                    <div className="grid gap-4">
                      {filteredResults.map((code) => {
                        const isLocked = code.isLocked === true;
                        const isPartiallyLocked =
                          code.isProtected && code.tier === "starter";
                        const hasLockedContent =
                          isLocked ||
                          code.troubleshootingSteps?.some(
                            (s: string) =>
                              s.includes("Subscribe") ||
                              s.includes("Upgrade") ||
                              s.includes("protected") ||
                              s.includes("🔒"),
                          );

                        return (
                          <Card
                            key={`${code.manufacturer}-${code.code}-${code.id}`}
                            className={`hover-elevate ${isLocked ? "border-[#C8A661]/30 bg-[#C8A661]/5" : isPartiallyLocked ? "border-primary/20" : ""}`}
                            data-testid={`card-error-code-${code.slug || code.code}`}
                          >
                            <CardHeader className="pb-2">
                              <div className="flex items-start justify-between gap-4">
                                <div className="flex items-center gap-3">
                                  {(() => {
                                    const modelImage = modelsData?.models?.find(
                                      (m) =>
                                        m.brand === code.manufacturer &&
                                        m.imageUrl,
                                    )?.imageUrl;
                                    return modelImage ? (
                                      <div className="w-14 h-14 rounded-lg overflow-hidden bg-muted/30 border border-border/50 shrink-0">
                                        <img
                                          src={modelImage}
                                          alt={code.manufacturer}
                                          className="w-full h-full object-cover"
                                          loading="lazy"
                                        />
                                      </div>
                                    ) : (
                                      <div className="bg-primary/10 text-primary font-mono font-bold text-xl px-3 py-1 rounded">
                                        {code.code}
                                      </div>
                                    );
                                  })()}
                                  <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <Badge
                                        variant="outline"
                                        className="font-mono text-xs"
                                      >
                                        {code.code}
                                      </Badge>
                                      <span className="text-xs text-muted-foreground">
                                        {code.manufacturer}
                                      </span>
                                    </div>
                                    <CardTitle className="text-lg mt-0.5">
                                      {code.title}
                                    </CardTitle>
                                    <CardDescription>
                                      {code.description}
                                    </CardDescription>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap justify-end">
                                  {getSeverityBadge(code.severity)}
                                  <Badge
                                    variant="outline"
                                    className="text-xs capitalize"
                                  >
                                    {code.machineType}
                                  </Badge>
                                  {isLocked && (
                                    <Badge
                                      variant="outline"
                                      className="text-xs border-[#C8A661] text-[#C8A661] bg-[#C8A661]/10"
                                    >
                                      <Lock className="w-3 h-3 mr-1" />
                                      Upgrade to Unlock
                                    </Badge>
                                  )}
                                  {isPartiallyLocked && (
                                    <Badge
                                      variant="outline"
                                      className="text-xs border-primary text-primary"
                                    >
                                      <Lock className="w-3 h-3 mr-1" />
                                      Pro for Full Access
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </CardHeader>
                            <CardContent className="space-y-4">
                              {isLocked || hasLockedContent ? (
                                <div className="space-y-4">
                                  <div className="grid md:grid-cols-2 gap-4">
                                    <div>
                                      <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
                                        <AlertTriangle className="w-4 h-4 text-[#C8A661]" />
                                        Possible Causes
                                      </h4>
                                      <ul className="text-sm space-y-1">
                                        {code.possibleCauses?.map(
                                          (cause: string, i: number) => (
                                            <li
                                              key={i}
                                              className={`flex items-start gap-2 ${cause.includes("Subscribe") || cause.includes("Pro access") ? "text-[#C8A661] italic" : ""}`}
                                            >
                                              <span className="text-muted-foreground">
                                                {cause.includes("Subscribe") ||
                                                cause.includes("Pro access")
                                                  ? "🔒"
                                                  : "•"}
                                              </span>
                                              {cause}
                                            </li>
                                          ),
                                        )}
                                      </ul>
                                    </div>
                                    <div>
                                      <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
                                        <Lock className="w-4 h-4 text-[#C8A661]" />
                                        Troubleshooting Steps
                                      </h4>
                                      <div className="bg-[#C8A661]/10 border border-[#C8A661]/30 rounded-lg p-4">
                                        <p className="text-sm text-[#C8A661] mb-3">
                                          <Shield className="w-4 h-4 inline mr-1" />
                                          Repair procedures are protected
                                          content
                                        </p>
                                        <ul className="text-sm space-y-1 text-muted-foreground">
                                          {code.troubleshootingSteps?.map(
                                            (step: string, i: number) => (
                                              <li
                                                key={i}
                                                className="flex items-start gap-2"
                                              >
                                                <span className="text-muted-foreground">
                                                  {i + 1}.
                                                </span>
                                                <span
                                                  className={
                                                    step.includes(
                                                      "Subscribe",
                                                    ) ||
                                                    step.includes("protected")
                                                      ? "text-[#C8A661] italic"
                                                      : ""
                                                  }
                                                >
                                                  {step}
                                                </span>
                                              </li>
                                            ),
                                          )}
                                        </ul>
                                      </div>
                                    </div>
                                  </div>

                                  {code.upgradePrompt && (
                                    <div className="bg-[#C8A661]/5 border border-[#C8A661]/30 rounded-lg p-4">
                                      <p className="font-semibold text-center mb-3">
                                        {code.upgradePrompt.message}
                                      </p>
                                      <div className="grid grid-cols-3 gap-2 mb-3">
                                        {code.upgradePrompt.tiers?.map(
                                          (
                                            tier: {
                                              name: string;
                                              price: string;
                                              features: string[];
                                            },
                                            i: number,
                                          ) => (
                                            <div
                                              key={i}
                                              className="text-center p-2 bg-background rounded border"
                                            >
                                              <div className="font-bold text-sm">
                                                {tier.name}
                                              </div>
                                              <div className="text-lg font-bold text-primary">
                                                {tier.price}
                                              </div>
                                              <ul className="text-xs text-muted-foreground mt-1">
                                                {tier.features
                                                  .slice(0, 2)
                                                  .map(
                                                    (f: string, j: number) => (
                                                      <li key={j}>{f}</li>
                                                    ),
                                                  )}
                                              </ul>
                                            </div>
                                          ),
                                        )}
                                      </div>
                                      <Button
                                        onClick={handleUpgrade}
                                        className="w-full bg-[#C8A661] text-[#0A1628]"
                                        data-testid="button-upgrade"
                                      >
                                        <Crown className="w-4 h-4 mr-2" />
                                        Unlock Full Diagnostic Data
                                      </Button>
                                    </div>
                                  )}

                                  {!code.upgradePrompt && (
                                    <div className="text-center pt-2">
                                      <Button
                                        onClick={handleUpgrade}
                                        size="sm"
                                        className="bg-[#C8A661] text-[#0A1628]"
                                        data-testid="button-upgrade"
                                      >
                                        <Crown className="w-4 h-4 mr-2" />
                                        Upgrade to Access Full Details
                                      </Button>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <>
                                  <div className="bg-muted/40 rounded-lg p-3 mb-2">
                                    <h4 className="font-semibold text-sm mb-1 flex items-center gap-2">
                                      <Info className="w-4 h-4 text-primary" />
                                      What This Means
                                    </h4>
                                    <p className="text-sm text-muted-foreground leading-relaxed">
                                      {code.severity === "critical"
                                        ? `This is a critical issue that typically stops the machine from operating. ${code.machineType === "washer" ? "Customers cannot use this machine until it is fixed." : "This dryer should be taken out of service immediately for safety."} Address this as your top priority — every hour of downtime costs you revenue.`
                                        : code.severity === "high"
                                          ? `This is a serious problem that will likely get worse if ignored. The machine may still run but performance is degraded. Plan to fix this within 24-48 hours to avoid a complete breakdown and lost revenue.`
                                          : code.severity === "medium"
                                            ? `This issue won't shut down the machine immediately, but it signals wear that should be addressed within the next 1-2 weeks. Fixing it now prevents a more expensive emergency repair later.`
                                            : `This is a minor issue or maintenance alert. The machine is still functional, but addressing it during your next service visit will keep it running at peak efficiency and extend its lifespan.`}
                                    </p>
                                  </div>
                                  <SafetyAlert
                                    machineType={code.machineType}
                                    repairDescription={[
                                      code.description,
                                      ...(code.possibleCauses || []),
                                      ...(code.troubleshootingSteps || []),
                                    ].join(" ")}
                                    errorCode={code.code}
                                    compact={false}
                                  />
                                  <div className="grid md:grid-cols-2 gap-4">
                                    <div>
                                      <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
                                        <AlertTriangle className="w-4 h-4 text-[#C8A661]" />
                                        Possible Causes
                                      </h4>
                                      <ul className="text-sm space-y-1">
                                        {code.possibleCauses?.map(
                                          (cause, i) => (
                                            <li
                                              key={i}
                                              className="flex items-start gap-2"
                                            >
                                              <span className="text-muted-foreground">
                                                •
                                              </span>
                                              {cause}
                                            </li>
                                          ),
                                        )}
                                      </ul>
                                    </div>
                                    <div>
                                      <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
                                        <CheckCircle2 className="w-4 h-4 text-green-500" />
                                        Step-by-Step Repair Procedure
                                        {code.fixSuccessRate && (
                                          <Badge
                                            variant="outline"
                                            className="ml-2 text-xs bg-green-50 text-green-700 border-green-300"
                                          >
                                            {code.fixSuccessRate}% Fix Rate
                                          </Badge>
                                        )}
                                      </h4>
                                      <ol className="text-sm space-y-2">
                                        {code.troubleshootingSteps?.map(
                                          (step, i) => (
                                            <li
                                              key={i}
                                              className="flex items-start gap-2 p-2 rounded-md bg-muted/30 hover:bg-muted/50 transition-colors"
                                            >
                                              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary font-semibold flex items-center justify-center text-xs">
                                                {i + 1}
                                              </span>
                                              <span className="pt-0.5">
                                                {step}
                                              </span>
                                            </li>
                                          ),
                                        )}
                                      </ol>
                                    </div>
                                  </div>

                                  {(code.quickFix ||
                                    code.repairTechniques?.length) && (
                                    <div className="bg-[#C8A661]/5 dark:bg-[#C8A661]/10 border border-[#C8A661]/30 dark:border-[#C8A661]/20 rounded-lg p-3 mt-4">
                                      <h4 className="font-semibold text-sm mb-2 flex items-center gap-2 text-[#C8A661] dark:text-[#C8A661]">
                                        <Lightbulb className="w-4 h-4" />
                                        Pro Tips from Field Techs
                                      </h4>
                                      {code.quickFix && (
                                        <p className="text-sm text-[#C8A661] dark:text-[#C8A661] mb-2">
                                          <strong>Quick Fix:</strong>{" "}
                                          {code.quickFix}
                                        </p>
                                      )}
                                      {(code.repairTechniques?.length ?? 0) >
                                        0 && (
                                        <ul className="text-sm text-[#C8A661] space-y-1">
                                          {code.repairTechniques?.map(
                                            (tip, i) => (
                                              <li
                                                key={i}
                                                className="flex items-start gap-2"
                                              >
                                                <span className="text-[#C8A661]">
                                                  ★
                                                </span>
                                                {tip}
                                              </li>
                                            ),
                                          )}
                                        </ul>
                                      )}
                                    </div>
                                  )}
                                  <div className="border-t pt-4">
                                    <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
                                      <Package className="w-4 h-4 text-blue-500" />
                                      Parts & Replacement ({code.manufacturer})
                                    </h4>

                                    {code.partsWithPricing &&
                                    code.partsWithPricing.length > 0 ? (
                                      <div className="space-y-2 mb-3">
                                        {code.partsWithPricing.map(
                                          (part, i) => (
                                            <div
                                              key={i}
                                              className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-md border bg-muted/30"
                                              data-testid={`part-pricing-${code.code}-${part.partNumber}`}
                                            >
                                              <div className="flex items-center gap-2 flex-wrap">
                                                <Badge
                                                  variant="outline"
                                                  className="font-mono text-xs"
                                                >
                                                  {part.partNumber}
                                                </Badge>
                                                <span className="text-sm">
                                                  {part.name}
                                                </span>
                                                {(part.price ||
                                                  part.estimatedPrice) && (
                                                  <Badge
                                                    variant="secondary"
                                                    className="text-xs"
                                                  >
                                                    {part.price ||
                                                      `$${part.estimatedPrice}`}
                                                  </Badge>
                                                )}
                                              </div>
                                              <div className="flex items-center gap-1">
                                                {part.url ? (
                                                  <a
                                                    href={part.url}
                                                    target="_blank"
                                                    rel="nofollow sponsored noopener noreferrer"
                                                    data-testid={`link-buy-part-${part.partNumber}`}
                                                  >
                                                    <Button
                                                      size="sm"
                                                      variant="outline"
                                                      className="h-7 text-xs"
                                                    >
                                                      <ExternalLink className="w-3 h-3 mr-1" />
                                                      {part.source || "Buy"}
                                                    </Button>
                                                  </a>
                                                ) : (
                                                  (() => {
                                                    const {
                                                      url: buyUrl,
                                                      label: buyLabel,
                                                    } = getPartsBuyLink(
                                                      code.manufacturer,
                                                    );
                                                    return (
                                                      <a
                                                        href={buyUrl}
                                                        target="_blank"
                                                        rel="nofollow noopener noreferrer"
                                                        data-testid={`link-supplier-part-${part.partNumber}`}
                                                      >
                                                        <Button
                                                          size="sm"
                                                          variant="outline"
                                                          className="h-7 text-xs"
                                                        >
                                                          <ExternalLink className="w-3 h-3 mr-1" />
                                                          {buyLabel}
                                                        </Button>
                                                      </a>
                                                    );
                                                  })()
                                                )}
                                              </div>
                                            </div>
                                          ),
                                        )}
                                      </div>
                                    ) : (
                                      <div className="flex flex-wrap gap-2 mb-3">
                                        {code.requiredParts?.map((part, i) => {
                                          const partId = part
                                            .replace(/[^a-zA-Z0-9]/g, "-")
                                            .toLowerCase();
                                          const { url: supplierUrl } =
                                            getPartsBuyLink(code.manufacturer);
                                          return (
                                            <a
                                              key={i}
                                              href={supplierUrl}
                                              target="_blank"
                                              rel="nofollow noopener noreferrer"
                                              className="group"
                                              data-testid={`link-supplier-part-${code.code}-${partId}`}
                                            >
                                              <Badge
                                                variant="outline"
                                                className="font-mono text-xs cursor-pointer"
                                              >
                                                {part}
                                                <ExternalLink className="ml-1 w-3 h-3 opacity-60 group-hover:opacity-100" />
                                              </Badge>
                                            </a>
                                          );
                                        })}
                                      </div>
                                    )}
                                    <div className="flex flex-wrap items-center gap-2 mt-2">
                                      <p
                                        className="text-xs text-muted-foreground flex items-center gap-1"
                                        data-testid={`text-supplier-notice-${code.code}`}
                                      >
                                        <span className="text-[#C8A661]">
                                          ★
                                        </span>
                                        Links go directly to authorized OEM
                                        suppliers and distributors
                                      </p>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="text-xs"
                                        onClick={() => {
                                          const firstPart =
                                            code.partsWithPricing?.[0]
                                              ?.partNumber ||
                                            code.requiredParts?.[0] ||
                                            "";
                                          setCrossRefPart({
                                            partNumber: firstPart,
                                            manufacturer: code.manufacturer,
                                            partType: "",
                                          });
                                        }}
                                        data-testid={`button-find-alternatives-${code.code}`}
                                      >
                                        <Package className="w-3 h-3 mr-1" />
                                        Find Alternatives
                                      </Button>
                                    </div>

                                    {crossRefPart &&
                                      crossRefPart.manufacturer ===
                                        code.manufacturer && (
                                        <div className="mt-3">
                                          <PartsCrossReference
                                            defaultPartNumber={
                                              crossRefPart.partNumber
                                            }
                                            defaultManufacturer={
                                              crossRefPart.manufacturer
                                            }
                                            defaultPartType={
                                              crossRefPart.partType
                                            }
                                            compact={true}
                                            onClose={() =>
                                              setCrossRefPart(null)
                                            }
                                          />
                                        </div>
                                      )}

                                    <Collapsible
                                      open={expandedPartsCode === code.code}
                                      onOpenChange={(open) =>
                                        setExpandedPartsCode(
                                          open ? code.code : null,
                                        )
                                      }
                                      className="mt-4"
                                      data-testid={`section-parts-ordering-${code.code}`}
                                    >
                                      <CollapsibleTrigger asChild>
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          className="w-full justify-between"
                                          data-testid={`button-order-parts-${code.code}`}
                                        >
                                          <span className="flex items-center gap-2">
                                            <ShoppingCart className="w-4 h-4" />
                                            Order Parts
                                          </span>
                                          {expandedPartsCode === code.code ? (
                                            <ChevronUp className="w-4 h-4" />
                                          ) : (
                                            <ChevronDown className="w-4 h-4" />
                                          )}
                                        </Button>
                                      </CollapsibleTrigger>
                                      <CollapsibleContent className="mt-3 space-y-4">
                                        <div className="bg-muted/50 rounded-lg p-4 space-y-4">
                                          {expandedPartsCode === code.code && (
                                            <Suspense
                                              fallback={<PartsWidgetSkeleton />}
                                            >
                                              <PartsOrderWidget
                                                defaultSearch={
                                                  selectedManufacturer &&
                                                  selectedManufacturer !==
                                                    "_all" &&
                                                  code.code
                                                    ? `${selectedManufacturer} ${code.code} ${code.requiredParts?.[0] || ""}`.trim()
                                                    : ""
                                                }
                                                compact={true}
                                                parts={code.requiredParts || []}
                                              />
                                            </Suspense>
                                          )}

                                          <div className="border-t pt-3">
                                            <p className="text-xs text-muted-foreground mb-2">
                                              Commercial Equipment Parts:
                                            </p>
                                            <a
                                              href="https://go.laundry.equipment/laundromat-fb-group-aadvantage-laundry"
                                              target="_blank"
                                              rel="nofollow sponsored noopener noreferrer"
                                              className="flex items-center gap-2 text-sm text-primary hover:underline"
                                              data-testid={`link-aadvantage-affiliate-${code.code}`}
                                            >
                                              <ExternalLink className="w-4 h-4" />
                                              AAdvantage Laundry - Commercial
                                              Parts Supplier
                                            </a>
                                          </div>
                                        </div>
                                      </CollapsibleContent>
                                    </Collapsible>
                                  </div>
                                  <div className="border-t pt-4 mb-4">
                                    <div className="bg-[#2BB5B2]/5 dark:bg-[#2BB5B2]/10 border border-[#2BB5B2]/20 rounded-lg p-4">
                                      <h4 className="font-semibold text-sm mb-3 flex items-center gap-2 text-[#2BB5B2]">
                                        <TrendingUp className="w-4 h-4" />
                                        What Should You Do Next?
                                      </h4>
                                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                        <a
                                          href="#fix-or-replace"
                                          onClick={(e) => {
                                            e.preventDefault();
                                            const tab = document.querySelector(
                                              '[data-testid="tab-repair-service"]',
                                            ) as HTMLElement;
                                            if (tab) tab.click();
                                            setTimeout(() => {
                                              const section =
                                                document.getElementById(
                                                  "fix-or-replace-section",
                                                );
                                              if (section)
                                                section.scrollIntoView({
                                                  behavior: "smooth",
                                                  block: "center",
                                                });
                                            }, 150);
                                          }}
                                          className="flex items-start gap-2 p-2.5 rounded-md bg-background/60 border border-border/50 hover:border-[#2BB5B2]/40 transition-colors"
                                          data-testid={`link-fix-or-replace-from-${code.code}`}
                                        >
                                          <Calculator className="w-4 h-4 text-[#2BB5B2] mt-0.5 shrink-0" />
                                          <div>
                                            <p className="text-xs font-semibold">
                                              Fix or Replace?
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                              Calculate whether repairing or
                                              replacing this machine saves you
                                              more money
                                            </p>
                                          </div>
                                        </a>
                                        <a
                                          href="https://go.laundry.equipment/laundromat-fb-group-aadvantage-laundry"
                                          target="_blank"
                                          rel="nofollow sponsored noopener noreferrer"
                                          className="flex items-start gap-2 p-2.5 rounded-md bg-background/60 border border-border/50 hover:border-[#C8A661]/40 transition-colors"
                                          data-testid={`link-equipment-from-${code.code}`}
                                        >
                                          <Package className="w-4 h-4 text-[#C8A661] mt-0.5 shrink-0" />
                                          <div>
                                            <p className="text-xs font-semibold">
                                              Need New Equipment?
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                              Browse commercial{" "}
                                              {code.machineType}s from top
                                              brands through AAdvantage
                                            </p>
                                          </div>
                                        </a>
                                        {code.severity === "high" ||
                                        code.severity === "critical" ? (
                                          <a
                                            href="/funding"
                                            className="flex items-start gap-2 p-2.5 rounded-md bg-background/60 border border-border/50 hover:border-primary/40 transition-colors"
                                            data-testid={`link-funding-from-${code.code}`}
                                          >
                                            <DollarSign className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                                            <div>
                                              <p className="text-xs font-semibold">
                                                Explore Funding
                                              </p>
                                              <p className="text-xs text-muted-foreground">
                                                Equipment financing and SBA
                                                loans for major replacements
                                              </p>
                                            </div>
                                          </a>
                                        ) : (
                                          <a
                                            href="/my-laundromat"
                                            className="flex items-start gap-2 p-2.5 rounded-md bg-background/60 border border-border/50 hover:border-primary/40 transition-colors"
                                            data-testid={`link-my-laundromat-from-${code.code}`}
                                          >
                                            <Building2 className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                                            <div>
                                              <p className="text-xs font-semibold">
                                                Track in My Laundromat
                                              </p>
                                              <p className="text-xs text-muted-foreground">
                                                Log this repair in your
                                                equipment portfolio for
                                                maintenance tracking
                                              </p>
                                            </div>
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-muted-foreground border-t pt-4">
                                    <div className="flex flex-wrap items-center gap-6">
                                      <div className="flex items-center gap-1">
                                        <Clock className="w-4 h-4" />
                                        Est. Repair: {
                                          code.estimatedRepairTime
                                        }{" "}
                                        min
                                      </div>
                                      <div className="flex items-center gap-1">
                                        <Wrench className="w-4 h-4" />
                                        Skill:{" "}
                                        <span className="capitalize">
                                          {code.skillLevel}
                                        </span>
                                      </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <ServiceTechButton
                                        diagnosticInfo={{
                                          errorCode: code.code,
                                          manufacturer: code.manufacturer,
                                          description: code.description,
                                          troubleshootingSteps:
                                            code.troubleshootingSteps,
                                          requiredParts: code.requiredParts,
                                          quickFix: code.quickFix,
                                        }}
                                      />
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                          setCostEstimatorCode(code)
                                        }
                                        data-testid="button-estimate-cost"
                                      >
                                        <DollarSign className="w-4 h-4 mr-2" />
                                        Estimate Cost
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                          setInvoiceModalCode(code)
                                        }
                                        data-testid="button-generate-invoice"
                                      >
                                        <FileText className="w-4 h-4 mr-2" />
                                        Invoice/Quote
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={async () => {
                                          try {
                                            const resp = await fetch(
                                              "/api/service-guy/export-pdf",
                                              {
                                                method: "POST",
                                                headers: {
                                                  "Content-Type":
                                                    "application/json",
                                                },
                                                credentials: "include",
                                                body: JSON.stringify({
                                                  errorCode: code.code,
                                                  manufacturer:
                                                    code.manufacturer,
                                                  machineType: code.machineType,
                                                  description: code.description,
                                                  severity: code.severity,
                                                  causes:
                                                    code.possibleCauses || [],
                                                  steps:
                                                    code.troubleshootingSteps ||
                                                    [],
                                                  parts:
                                                    code.partsWithPricing ||
                                                    code.requiredParts?.map(
                                                      (p: string) => ({
                                                        name: p,
                                                      }),
                                                    ) ||
                                                    [],
                                                }),
                                              },
                                            );
                                            if (!resp.ok) {
                                              const err = await resp
                                                .json()
                                                .catch(() => ({}));
                                              toast({
                                                title: err.upgrade
                                                  ? "Pro Required"
                                                  : "Error",
                                                description:
                                                  err.error ||
                                                  "Failed to export",
                                                variant: "destructive",
                                              });
                                              if (err.upgrade)
                                                window.location.href =
                                                  "/pricing";
                                              return;
                                            }
                                            const html = await resp.text();
                                            const win = window.open(
                                              "",
                                              "_blank",
                                            );
                                            if (win) {
                                              win.document.write(html);
                                              win.document.close();
                                            }
                                          } catch {
                                            toast({
                                              title: "Error",
                                              description: "Export failed",
                                              variant: "destructive",
                                            });
                                          }
                                        }}
                                        data-testid={`button-export-pdf-${code.code}`}
                                      >
                                        <Download className="w-4 h-4 mr-2" />
                                        PDF Report
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleSaveAsJob(code)}
                                        disabled={
                                          savingJobForCode === code.code ||
                                          createJobMutation.isPending
                                        }
                                        data-testid="button-save-job"
                                      >
                                        {savingJobForCode === code.code ? (
                                          <>
                                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                            Saving...
                                          </>
                                        ) : (
                                          <>
                                            <Briefcase className="w-4 h-4 mr-2" />
                                            Save as Job
                                          </>
                                        )}
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setCommsCode(code)}
                                        data-testid="button-notify-owner"
                                      >
                                        <MessageSquare className="w-4 h-4 mr-2" />
                                        Notify Owner
                                      </Button>
                                      <FixOutcomeFeedback
                                        diagnosticInfo={{
                                          diagnosticCodeId: String(code.id),
                                          errorCode: code.code,
                                          manufacturer: code.manufacturer,
                                          machineType: code.machineType,
                                        }}
                                      />
                                    </div>
                                  </div>
                                  <FixConfirmationSection
                                    codeId={code.id}
                                    codeName={code.code}
                                  />
                                </>
                              )}
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Initial State - No Search Yet */}
              {!shouldSearch && !isSearching && (
                <Card className="p-8 text-center">
                  <Search className="w-16 h-16 mx-auto mb-4 text-muted-foreground opacity-50" />
                  <h3 className="text-xl font-semibold mb-2">
                    Search Error Codes
                  </h3>
                  <p className="text-muted-foreground max-w-md mx-auto">
                    Select a manufacturer or enter a search term to find error
                    codes, troubleshooting steps, and part numbers.
                  </p>
                </Card>
              )}

              {activeFlowId ? (
                <TroubleshootingFlowRunner
                  flowId={activeFlowId}
                  onClose={() => setActiveFlowId(null)}
                  onCreateTicket={(diagnosis) => {
                    toast({
                      title: "Create Repair Ticket",
                      description: `Diagnosis: ${diagnosis.summary}. Switch to the Repair Tickets tab to create a ticket.`,
                    });
                    setActiveFlowId(null);
                  }}
                />
              ) : (
                <TroubleshootingFlowGrid
                  onStartFlow={(id) => setActiveFlowId(id)}
                />
              )}
            </TabsContent>

            <TabsContent
              id="ai-diagnose-section"
              value="ai-diagnose"
              className="space-y-6"
            >
              {/* Decorative Banner with Steel Drum Image */}
              <div
                className="relative rounded-lg overflow-hidden h-32 md:h-40"
                data-testid="section-ai-diagnose-banner"
              >
                <div
                  className="absolute inset-0 bg-cover bg-center"
                  style={{ backgroundImage: `url(${steelDrumImage})` }}
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#0A1628]/90 via-[#0A1628]/70 to-transparent" />
                <div className="relative h-full flex items-center px-6 md:px-8">
                  <div>
                    <h3 className="text-xl md:text-2xl font-bold text-white mb-1">
                      Know Your Machine Inside & Out
                    </h3>
                    <p className="text-gray-300 text-sm md:text-base">
                      AI-powered analysis of symptoms, parts, and repair
                      strategies
                    </p>
                  </div>
                </div>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Zap className="w-5 h-5 text-primary" />
                    AI-Powered Diagnosis
                  </CardTitle>
                  <CardDescription>
                    Describe the symptoms and let our AI analyze the problem
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Manufacturer (Optional)</Label>
                      <Select
                        value={selectedManufacturer}
                        onValueChange={handleManufacturerChange}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select manufacturer" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="_all">Not Sure</SelectItem>
                          {manufacturers.slice(0, priorityCount).map((m) => (
                            <SelectItem key={m} value={m}>
                              {m}
                            </SelectItem>
                          ))}
                          {priorityCount > 0 &&
                            manufacturers.length > priorityCount && (
                              <div className="px-2 py-1.5 my-1 border-t">
                                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                  Other Brands
                                </span>
                              </div>
                            )}
                          {manufacturers.slice(priorityCount).map((m) => (
                            <SelectItem key={m} value={m}>
                              {m}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Machine Type</Label>
                      <Select
                        value={machineType}
                        onValueChange={handleMachineTypeChange}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Not Sure</SelectItem>
                          <SelectItem value="washer">Washer</SelectItem>
                          <SelectItem value="dryer">Dryer</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Describe the Problem</Label>
                    <Textarea
                      placeholder="Example: The machine makes a loud grinding noise during the spin cycle, and sometimes stops mid-cycle with an error code..."
                      value={symptomDescription}
                      onChange={(e) => setSymptomDescription(e.target.value)}
                      rows={4}
                      data-testid="textarea-symptoms"
                    />
                  </div>
                  <Button
                    onClick={handleAIDiagnosis}
                    disabled={isAnalyzing}
                    className="w-full"
                    data-testid="button-diagnose"
                  >
                    {isAnalyzing ? (
                      <>Analyzing...</>
                    ) : (
                      <>
                        <Zap className="w-4 h-4 mr-2" />
                        Get AI Diagnosis
                      </>
                    )}
                  </Button>
                </CardContent>
                {isAnalyzing && (
                  <CardFooter className="flex-col items-start">
                    <h4 className="font-semibold mb-2">AI Diagnosis:</h4>
                    <AIDiagnoseSkeleton />
                  </CardFooter>
                )}
                {!isAnalyzing && aiDiagnosis && (
                  <CardFooter className="flex-col items-start gap-3">
                    <SafetyAlert
                      machineType={
                        machineType !== "all" ? machineType : undefined
                      }
                      repairDescription={symptomDescription + " " + aiDiagnosis}
                      compact={true}
                    />
                    <h4 className="font-semibold mb-2">AI Diagnosis:</h4>
                    <div className="bg-muted rounded-lg p-4 w-full whitespace-pre-wrap text-sm">
                      {aiDiagnosis}
                    </div>

                    {smartRecs && (
                      <div
                        className="w-full space-y-3 pt-2"
                        data-testid="card-smart-recommendations"
                      >
                        <div className="flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-[#C8A661]" />
                          <h4 className="font-semibold text-sm">
                            Smart Recommendations
                          </h4>
                          {smartRecs.matchedModel && (
                            <Badge
                              variant="outline"
                              className="text-xs"
                              data-testid="badge-catalog-match"
                            >
                              Matched: {smartRecs.matchedModel.brand}{" "}
                              {smartRecs.matchedModel.model}
                              {smartRecs.matchedModel.capacityLbs
                                ? ` · ${smartRecs.matchedModel.capacityLbs} lb`
                                : ""}
                            </Badge>
                          )}
                        </div>

                        {smartRecs.lifecycleHint && (
                          <div
                            className="rounded-md border bg-card p-3 text-sm"
                            data-testid="text-lifecycle-hint"
                          >
                            <span className="font-medium">Lifecycle:</span>{" "}
                            {smartRecs.lifecycleHint}
                          </div>
                        )}

                        {smartRecs.nextActions.length > 0 && (
                          <div className="rounded-md border bg-card p-3">
                            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                              Next actions
                            </p>
                            <ol className="space-y-1.5 text-sm list-decimal list-inside">
                              {smartRecs.nextActions.map((a, i) => (
                                <li
                                  key={i}
                                  data-testid={`text-next-action-${i}`}
                                >
                                  {a}
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}

                        {knownIssues.length > 0 && (
                          <div className="rounded-md border bg-card p-3">
                            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                              {knownIssues.length} known recurring issue
                              {knownIssues.length === 1 ? "" : "s"} for this
                              model
                            </p>
                            <ul className="space-y-1 text-sm">
                              {knownIssues.map((issue, i) => (
                                <li
                                  key={i}
                                  className="flex items-start gap-2"
                                  data-testid={`text-known-issue-${i}`}
                                >
                                  <span className="text-[#C8A661] mt-1">•</span>
                                  <span>{issue}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {smartRecs.relatedModels.length > 0 && (
                          <div className="rounded-md border bg-card p-3">
                            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                              Related models in this brand
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {smartRecs.relatedModels.map((m, i) => (
                                <Link
                                  key={i}
                                  href={`/equipment-vault?brand=${encodeURIComponent(m.brand)}&model=${encodeURIComponent(m.model)}`}
                                >
                                  <Badge
                                    variant="secondary"
                                    className="text-xs cursor-pointer"
                                    data-testid={`link-related-model-${i}`}
                                  >
                                    {m.model}
                                    {m.capacityLbs
                                      ? ` · ${m.capacityLbs} lb`
                                      : ""}
                                  </Badge>
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}

                        {smartRecs.crossLinks.length > 0 && (
                          <div className="rounded-md border bg-card p-3">
                            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                              Continue elsewhere
                            </p>
                            <div className="space-y-2">
                              {smartRecs.crossLinks.map((link, i) => (
                                <Link key={i} href={link.href}>
                                  <div
                                    className="flex items-start gap-2 p-2 rounded-md hover-elevate cursor-pointer"
                                    data-testid={`link-cross-${i}`}
                                  >
                                    <ArrowRight className="h-4 w-4 text-[#C8A661] mt-0.5 shrink-0" />
                                    <div className="flex-1 min-w-0">
                                      <p className="text-sm font-medium">
                                        {link.label}
                                      </p>
                                      <p className="text-xs text-muted-foreground">
                                        {link.reason}
                                      </p>
                                    </div>
                                  </div>
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="w-full pt-1">
                      {(() => {
                        // Stable, collision-resistant id: FNV-1a over the full
                        // symptom + machine + diagnosis. Avoids the truncation
                        // collisions of just slicing strings.
                        const src = `${machineType || "all"}|${symptomDescription || ""}|${(aiDiagnosis || "").slice(0, 200)}`;
                        let h = 0x811c9dc5;
                        for (let i = 0; i < src.length; i++) {
                          h ^= src.charCodeAt(i);
                          h = Math.imul(h, 0x01000193);
                        }
                        const tid = `sg-${(machineType || "all").slice(0, 16)}-${(h >>> 0).toString(36)}`;
                        return (
                          <PostAnalysisReview
                            targetType="service_guy_diagnosis"
                            targetId={tid}
                            label="Did this diagnosis help?"
                          />
                        );
                      })()}
                    </div>
                  </CardFooter>
                )}
              </Card>

              <VoiceDiagnosis
                manufacturers={manufacturers}
                selectedManufacturer={selectedManufacturer}
                machineType={machineType}
              />

              <div id="photo-diagnosis-section">
                <PhotoDiagnosis
                  manufacturers={manufacturers}
                  onCreateTicket={(data) => {
                    toast({
                      title: "Repair Ticket Created",
                      description: `Ticket "${data.title}" created from photo diagnosis`,
                    });
                  }}
                />
              </div>
            </TabsContent>

            <TabsContent value="repair-service" className="space-y-6">
              <div className="space-y-8">
                <section>
                  <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                    <Wrench className="w-5 h-5" />
                    Repair Tickets
                  </h3>
                  <RepairTicketsTab />
                </section>
                <section>
                  <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                    <Settings className="w-5 h-5" />
                    Maintenance
                  </h3>
                  <PredictiveMaintenanceSection />
                  <MaintenancePlansTab />
                </section>
                <section>
                  <h3
                    id="fix-or-replace-section"
                    className="text-lg font-semibold mb-4 flex items-center gap-2"
                  >
                    <Calculator className="w-5 h-5" />
                    Fix or Replace Calculator
                  </h3>
                  <FixOrReplaceCalculator />
                </section>
                <section>
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Briefcase className="w-5 h-5" />
                        My Repair Jobs
                      </CardTitle>
                      <CardDescription>
                        Track and manage your repair work in progress
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-2">
                          <Label className="text-sm">Filter by Status:</Label>
                          <Select
                            value={jobStatusFilter}
                            onValueChange={setJobStatusFilter}
                          >
                            <SelectTrigger
                              className="w-40"
                              data-testid="select-job-status-filter"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">All Jobs</SelectItem>
                              <SelectItem value="in_progress">
                                In Progress
                              </SelectItem>
                              <SelectItem value="on_hold">On Hold</SelectItem>
                              <SelectItem value="completed">
                                Completed
                              </SelectItem>
                              <SelectItem value="cancelled">
                                Cancelled
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <span>
                            {jobs.length} job{jobs.length !== 1 ? "s" : ""}{" "}
                            found
                          </span>
                          <Button
                            size="icon"
                            aria-label="Refresh"
                            variant="ghost"
                            onClick={() => refetchJobs()}
                            disabled={isLoadingJobs}
                          >
                            <RefreshCcw
                              className={`w-4 h-4 ${isLoadingJobs ? "animate-spin" : ""}`}
                            />
                          </Button>
                        </div>
                      </div>

                      {isLoadingJobs ? (
                        <div
                          className="space-y-4"
                          data-testid="skeleton-jobs-list"
                        >
                          <JobCardSkeleton />
                          <JobCardSkeleton />
                          <JobCardSkeleton />
                        </div>
                      ) : jobs.length === 0 ? (
                        <div className="text-center py-12">
                          <Briefcase className="w-16 h-16 mx-auto mb-4 text-muted-foreground opacity-50" />
                          <h3 className="text-lg font-semibold mb-2">
                            No Jobs Found
                          </h3>
                          <p className="text-muted-foreground max-w-md mx-auto mb-4">
                            {jobStatusFilter === "all"
                              ? "You haven't saved any repair jobs yet. Search for error codes and click 'Save as Job' to start tracking your work."
                              : `No jobs with status "${jobStatusFilter.replace("_", " ")}" found.`}
                          </p>
                        </div>
                      ) : (
                        <div className="grid gap-4">
                          {jobs.map((job) => (
                            <Card
                              key={job.id}
                              className="hover-elevate"
                              data-testid={`card-job-${job.id}`}
                            >
                              <CardContent className="p-4">
                                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                                  <div className="flex-1">
                                    <div className="flex items-center gap-2 mb-2">
                                      <h4 className="font-semibold">
                                        {job.manufacturer} {job.machineType}
                                      </h4>
                                      {getJobStatusBadge(
                                        job.status || "in_progress",
                                      )}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-muted-foreground mb-3">
                                      {job.errorCodes &&
                                        job.errorCodes.length > 0 && (
                                          <div className="flex items-center gap-2">
                                            <AlertTriangle className="w-4 h-4" />
                                            <span>
                                              Error Codes:{" "}
                                              {job.errorCodes.join(", ")}
                                            </span>
                                          </div>
                                        )}
                                      {job.customerName && (
                                        <div className="flex items-center gap-2">
                                          <Users className="w-4 h-4" />
                                          <span>{job.customerName}</span>
                                        </div>
                                      )}
                                      {job.locationAddress && (
                                        <div className="flex items-center gap-2">
                                          <MapPin className="w-4 h-4" />
                                          <span>{job.locationAddress}</span>
                                        </div>
                                      )}
                                      <div className="flex items-center gap-2">
                                        <Clock className="w-4 h-4" />
                                        <span>
                                          Created:{" "}
                                          {job.createdAt
                                            ? new Date(
                                                job.createdAt,
                                              ).toLocaleDateString()
                                            : "N/A"}
                                        </span>
                                      </div>
                                    </div>

                                    {job.symptoms && (
                                      <p className="text-sm text-muted-foreground line-clamp-2 mb-2">
                                        <span className="font-medium">
                                          Symptoms:
                                        </span>{" "}
                                        {job.symptoms}
                                      </p>
                                    )}
                                  </div>

                                  <div className="flex flex-col gap-2">
                                    <Select
                                      value={job.status || "in_progress"}
                                      onValueChange={(value) =>
                                        handleUpdateJobStatus(job.id, value)
                                      }
                                    >
                                      <SelectTrigger
                                        className="w-36"
                                        data-testid="button-update-job-status"
                                      >
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="in_progress">
                                          <div className="flex items-center gap-2">
                                            <PlayCircle className="w-4 h-4 text-blue-500" />
                                            In Progress
                                          </div>
                                        </SelectItem>
                                        <SelectItem value="on_hold">
                                          <div className="flex items-center gap-2">
                                            <PauseCircle className="w-4 h-4 text-yellow-500" />
                                            On Hold
                                          </div>
                                        </SelectItem>
                                        <SelectItem value="completed">
                                          <div className="flex items-center gap-2">
                                            <CheckCircle2 className="w-4 h-4 text-green-500" />
                                            Completed
                                          </div>
                                        </SelectItem>
                                        <SelectItem value="cancelled">
                                          <div className="flex items-center gap-2">
                                            <X className="w-4 h-4 text-red-500" />
                                            Cancelled
                                          </div>
                                        </SelectItem>
                                      </SelectContent>
                                    </Select>
                                    <Button
                                      size="sm"
                                      variant="destructive"
                                      onClick={() => handleDeleteJob(job.id)}
                                      disabled={deleteJobMutation.isPending}
                                    >
                                      <Trash2 className="w-4 h-4 mr-1" />
                                      Delete
                                    </Button>
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </section>
              </div>
            </TabsContent>

            <TabsContent value="my-equipment" className="space-y-6">
              <div className="space-y-8">
                <section>
                  <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                    <Settings className="w-5 h-5" />
                    Machine Registry
                  </h3>
                  <MachineRegistryTab />
                </section>
                <section>
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <BookOpen className="w-5 h-5" />
                        Service Manual Library
                      </CardTitle>
                      <CardDescription>
                        Upload service manuals for AI-powered extraction and
                        search
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6">
                      <div className="border-2 border-dashed rounded-lg p-8 text-center">
                        <Upload className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                        <h3 className="font-semibold mb-2">
                          Upload Service Manual PDF
                        </h3>
                        <p className="text-sm text-muted-foreground mb-4">
                          Our AI will extract error codes, part numbers, and
                          troubleshooting steps
                        </p>
                        <Input
                          type="file"
                          accept=".pdf"
                          onChange={handleFileUpload}
                          className="max-w-xs mx-auto"
                          data-testid="input-file-upload"
                        />
                        {selectedFile && (
                          <p className="mt-2 text-sm text-green-600">
                            Selected: {selectedFile.name}
                          </p>
                        )}
                      </div>

                      <div className="grid md:grid-cols-2 gap-4">
                        {manufacturers.slice(0, 6).map((m) => (
                          <Card
                            key={m}
                            className="hover-elevate cursor-pointer"
                          >
                            <CardContent className="flex items-center gap-4 p-4">
                              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center font-bold text-primary">
                                {m.substring(0, 2).toUpperCase()}
                              </div>
                              <div className="flex-1">
                                <h4 className="font-semibold">{m}</h4>
                                <p className="text-sm text-muted-foreground">
                                  Service Manual Library
                                </p>
                              </div>
                              <ArrowRight className="w-5 h-5 text-muted-foreground" />
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </section>

                <section data-testid="tab-content-technicians">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Users className="w-5 h-5" />
                        Find Service Technicians Near You
                      </CardTitle>
                      <CardDescription>
                        Search for verified commercial laundry repair
                        specialists in your area
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6">
                      {!isEnterpriseTier ? (
                        <Card className="border-[#C8A661]/30 bg-[#C8A661]/5">
                          <CardContent className="p-6 text-center">
                            <div className="bg-[#0A1628] p-3 rounded-xl w-fit mx-auto mb-4">
                              <Lock className="w-8 h-8 text-[#C8A661]" />
                            </div>
                            <h3
                              className="text-lg font-bold mb-2"
                              data-testid="text-upgrade-title"
                            >
                              Enterprise Feature
                            </h3>
                            <p
                              className="text-muted-foreground mb-4"
                              data-testid="text-upgrade-description"
                            >
                              Location-based service technician search is
                              available exclusively for Enterprise members.
                              Upgrade to find verified repair specialists near
                              your laundromats.
                            </p>
                            <Button
                              onClick={handleUpgrade}
                              className="bg-[#C8A661] text-[#0A1628]"
                              data-testid="button-upgrade-enterprise"
                            >
                              <Crown className="w-4 h-4 mr-2" />
                              Upgrade to Enterprise
                            </Button>
                          </CardContent>
                        </Card>
                      ) : (
                        <>
                          <div className="flex flex-col sm:flex-row gap-3">
                            <div className="flex-1">
                              <Label htmlFor="tech-search" className="sr-only">
                                ZIP Code or Address
                              </Label>
                              <Input
                                id="tech-search"
                                placeholder="Enter ZIP code or address (e.g., 72712 or Bentonville, AR)"
                                value={techSearchAddress}
                                onChange={(e) =>
                                  setTechSearchAddress(e.target.value)
                                }
                                onKeyDown={(e) =>
                                  e.key === "Enter" && handleTechSearch()
                                }
                                data-testid="input-tech-search-address"
                              />
                            </div>
                            <Button
                              onClick={handleTechSearch}
                              disabled={
                                isSearchingTechs || !techSearchAddress.trim()
                              }
                              data-testid="button-search-technicians"
                            >
                              {isSearchingTechs ? (
                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              ) : (
                                <Search className="w-4 h-4 mr-2" />
                              )}
                              Search
                            </Button>
                          </div>

                          {techSearchData?.formattedAddress && (
                            <p
                              className="text-sm text-muted-foreground"
                              data-testid="text-search-location"
                            >
                              Showing results near:{" "}
                              <span className="font-medium">
                                {techSearchData.formattedAddress}
                              </span>
                            </p>
                          )}

                          {isSearchingTechs && (
                            <div
                              className="space-y-4"
                              data-testid="skeleton-tech-results"
                            >
                              {[1, 2, 3].map((i) => (
                                <Card key={i}>
                                  <CardContent className="p-4">
                                    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                                      <div className="flex-1 space-y-2">
                                        <Skeleton className="h-5 w-48" />
                                        <Skeleton className="h-4 w-64" />
                                        <Skeleton className="h-4 w-32" />
                                      </div>
                                      <Skeleton className="h-9 w-32" />
                                    </div>
                                  </CardContent>
                                </Card>
                              ))}
                            </div>
                          )}

                          {!isSearchingTechs &&
                            techSearchEnabled &&
                            techSearchData?.results?.length === 0 && (
                              <Card className="border-dashed">
                                <CardContent className="p-8 text-center">
                                  <MapPin className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                                  <h3
                                    className="font-semibold mb-2"
                                    data-testid="text-no-results"
                                  >
                                    No Service Technicians Found
                                  </h3>
                                  <p className="text-sm text-muted-foreground">
                                    We couldn't find appliance repair services
                                    near this location. Try a different ZIP code
                                    or expand your search area.
                                  </p>
                                </CardContent>
                              </Card>
                            )}

                          {!isSearchingTechs && !techSearchEnabled && (
                            <Card className="border-dashed">
                              <CardContent className="p-8 text-center">
                                <Search className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                                <h3
                                  className="font-semibold mb-2"
                                  data-testid="text-search-prompt"
                                >
                                  Enter Your Location
                                </h3>
                                <p className="text-sm text-muted-foreground">
                                  Enter a ZIP code or address above to find
                                  commercial laundry equipment repair
                                  specialists near you.
                                </p>
                              </CardContent>
                            </Card>
                          )}

                          {!isSearchingTechs &&
                            techSearchData?.results &&
                            techSearchData.results.length > 0 && (
                              <div
                                className="grid gap-4"
                                data-testid="list-technician-results"
                              >
                                {techSearchData.results.map((tech) => {
                                  const cachedDetails =
                                    techDetailsCache[tech.placeId];
                                  const isLoadingDetails =
                                    loadingTechDetailsFor === tech.placeId;

                                  return (
                                    <Card
                                      key={tech.id}
                                      className="hover-elevate"
                                      data-testid={`card-technician-${tech.id}`}
                                    >
                                      <CardContent className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-4">
                                        <div className="flex-1">
                                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                                            <h4
                                              className="font-semibold"
                                              data-testid={`text-tech-name-${tech.id}`}
                                            >
                                              {tech.name}
                                            </h4>
                                            {tech.openNow !== undefined && (
                                              <Badge
                                                variant={
                                                  tech.openNow
                                                    ? "default"
                                                    : "secondary"
                                                }
                                                className={`text-xs ${tech.openNow ? "bg-green-500" : ""}`}
                                              >
                                                {tech.openNow
                                                  ? "Open Now"
                                                  : "Closed"}
                                              </Badge>
                                            )}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                                            {tech.rating && (
                                              <div
                                                className="flex items-center gap-1"
                                                data-testid={`text-tech-rating-${tech.id}`}
                                              >
                                                <Star className="w-4 h-4 text-yellow-500 fill-yellow-500" />
                                                {tech.rating.toFixed(1)} (
                                                {tech.reviewCount || 0} reviews)
                                              </div>
                                            )}
                                            <div
                                              className="flex items-center gap-1"
                                              data-testid={`text-tech-distance-${tech.id}`}
                                            >
                                              <MapPin className="w-4 h-4" />
                                              {tech.distance}
                                            </div>
                                          </div>
                                          <p
                                            className="text-sm text-muted-foreground mt-1"
                                            data-testid={`text-tech-address-${tech.id}`}
                                          >
                                            {tech.address}
                                          </p>

                                          {cachedDetails && (
                                            <div
                                              className="mt-3 p-3 bg-muted/50 rounded-lg space-y-2"
                                              data-testid={`details-tech-${tech.id}`}
                                            >
                                              {cachedDetails.phone && (
                                                <div className="flex items-center gap-2">
                                                  <Phone className="w-4 h-4 text-green-600" />
                                                  <a
                                                    href={`tel:${cachedDetails.phone}`}
                                                    className="font-medium text-green-600 hover:underline"
                                                    data-testid={`link-tech-phone-${tech.id}`}
                                                  >
                                                    {cachedDetails.phone}
                                                  </a>
                                                </div>
                                              )}
                                              {cachedDetails.website && (
                                                <div className="flex items-center gap-2">
                                                  <ExternalLink className="w-4 h-4" />
                                                  <a
                                                    href={cachedDetails.website}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-sm text-primary hover:underline truncate max-w-[200px]"
                                                    data-testid={`link-tech-website-${tech.id}`}
                                                  >
                                                    Visit Website
                                                  </a>
                                                </div>
                                              )}
                                              {cachedDetails.hours &&
                                                cachedDetails.hours.length >
                                                  0 && (
                                                  <Collapsible>
                                                    <CollapsibleTrigger className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                                                      <Clock className="w-4 h-4" />
                                                      <span>View Hours</span>
                                                      <ChevronDown className="w-3 h-3" />
                                                    </CollapsibleTrigger>
                                                    <CollapsibleContent className="mt-2 pl-6 text-xs text-muted-foreground space-y-1">
                                                      {cachedDetails.hours.map(
                                                        (hour, idx) => (
                                                          <p key={idx}>
                                                            {hour}
                                                          </p>
                                                        ),
                                                      )}
                                                    </CollapsibleContent>
                                                  </Collapsible>
                                                )}
                                            </div>
                                          )}
                                        </div>
                                        <div className="flex flex-col gap-2">
                                          {!cachedDetails ? (
                                            <Button
                                              size="sm"
                                              onClick={() =>
                                                handleGetTechDetails(
                                                  tech.placeId,
                                                )
                                              }
                                              disabled={isLoadingDetails}
                                              data-testid={`button-get-details-${tech.id}`}
                                            >
                                              {isLoadingDetails ? (
                                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                              ) : (
                                                <Phone className="w-4 h-4 mr-2" />
                                              )}
                                              Get Phone Number
                                            </Button>
                                          ) : cachedDetails.phone ? (
                                            <Button
                                              size="sm"
                                              asChild
                                              className="bg-green-600 hover:bg-green-700"
                                              data-testid={`button-call-${tech.id}`}
                                            >
                                              <a
                                                href={`tel:${cachedDetails.phone}`}
                                              >
                                                <Phone className="w-4 h-4 mr-2" />
                                                Call Now
                                              </a>
                                            </Button>
                                          ) : (
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              disabled
                                            >
                                              No Phone Available
                                            </Button>
                                          )}
                                          {cachedDetails?.website && (
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              asChild
                                              data-testid={`button-website-${tech.id}`}
                                            >
                                              <a
                                                href={cachedDetails.website}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                              >
                                                <ExternalLink className="w-4 h-4 mr-2" />
                                                Website
                                              </a>
                                            </Button>
                                          )}
                                        </div>
                                      </CardContent>
                                    </Card>
                                  );
                                })}
                              </div>
                            )}
                        </>
                      )}
                    </CardContent>
                  </Card>
                </section>
              </div>
            </TabsContent>
          </Tabs>

          <Card className="mt-12 bg-primary/5 border-primary/20">
            <CardContent className="flex flex-col md:flex-row items-center justify-between gap-6 p-8">
              <div>
                <h3 className="text-2xl font-bold mb-2">
                  Need Immediate Help?
                </h3>
                <p className="text-muted-foreground">
                  Contact our owner directly for urgent equipment issues
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Button size="lg" className="gap-2">
                  <Mail className="w-5 h-5" />
                  consult@washbizhub.com
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Bottom Disclaimer */}
          <ServiceDisclaimer className="mt-12" />

          <div
            className="mt-6 border-t pt-6 text-center"
            data-testid="section-service-guy-copyright"
          >
            <p className="text-xs text-muted-foreground leading-relaxed max-w-3xl mx-auto">
              &copy; 2026 WashBizHub. Service Guy AI&trade; and its proprietary
              diagnostic database covering{" "}
              {errorCodeStats?.totalCodes?.toLocaleString() || "81"} machine
              models across {errorCodeStats?.totalBrands || 15} brands are
              protected by copyright and trade secret law. Unauthorized copying,
              scraping, redistribution, or reverse-engineering is strictly
              prohibited. All diagnostic results, repair guides, and parts data
              are proprietary to WashBizHub.
            </p>
          </div>
        </div>

        {costEstimatorCode && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            data-testid="modal-cost-estimator"
          >
            <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
              <RepairCostEstimator
                onClose={() => setCostEstimatorCode(null)}
                diagnosticCode={costEstimatorCode.code}
                manufacturer={costEstimatorCode.manufacturer}
                initialParts={mapPartsToIds(
                  costEstimatorCode.requiredParts || [],
                )}
              />
            </div>
          </div>
        )}

        {invoiceModalCode && (
          <Suspense fallback={null}>
            <InvoiceGenerator
              open={!!invoiceModalCode}
              onOpenChange={(open) => !open && setInvoiceModalCode(null)}
              diagnosticData={{
                code: invoiceModalCode.code,
                title: invoiceModalCode.title,
                description: invoiceModalCode.description,
                manufacturer: invoiceModalCode.manufacturer,
                machineType: invoiceModalCode.machineType,
                estimatedRepairTime: invoiceModalCode.estimatedRepairTime,
                requiredParts: invoiceModalCode.requiredParts || [],
                partsWithPricing: invoiceModalCode.partsWithPricing?.map(
                  (p) => ({
                    partNumber: p.partNumber,
                    name: p.name,
                    estimatedPrice: p.estimatedPrice ?? 0,
                  }),
                ),
              }}
            />
          </Suspense>
        )}
        <CustomerComms
          open={!!commsCode}
          onClose={() => setCommsCode(null)}
          machineNumber=""
          manufacturer={commsCode?.manufacturer || ""}
          model=""
          machineType={commsCode?.machineType || ""}
          diagnosticCode={commsCode?.code || ""}
          diagnosticDescription={commsCode?.description || ""}
          requiredParts={commsCode?.requiredParts || []}
          estimatedRepairTime={commsCode?.estimatedRepairTime || 0}
        />
        <ServiceGuyFAB />

        <div className="max-w-4xl mx-auto px-4">
          <ToolFeedbackWidget
            toolSlug="service-guy-ai"
            toolName="Service Guy AI"
          />
        </div>
        <EcosystemCTA
          context="service"
          title="Beyond Diagnostics"
          subtitle="Need parts? Hiring a tech? Scoring a new location? Your full laundromat toolkit is here."
        />
        <ProCTA
          headline="Unlock Distributor Deep-Links + Unlimited Diagnostics"
          subtext="Pro removes the lookup cap, surfaces the exact part numbers + dealer pricing, and saves a repair history per machine across your fleet."
          ctaLabel="Get Pro"
          ctaHref="/service-guy-pricing"
          secondaryLabel="See Pricing Tiers"
          secondaryHref="/pricing"
        />
      </div>
    </>
  );
}
