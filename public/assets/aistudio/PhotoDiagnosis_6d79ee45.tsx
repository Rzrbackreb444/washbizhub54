import { useState, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { getPartsBuyLink } from "@/lib/parts-suppliers";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Camera,
  X,
  Zap,
  Loader2,
  ImageIcon,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Package,
  Settings,
  ShoppingCart,
  Plus,
  Shield,
} from "lucide-react";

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

interface PhotoDiagnosisProps {
  manufacturers: string[];
  onCreateTicket?: (data: { title: string; description: string; priority: string }) => void;
}

export function PhotoDiagnosis({ manufacturers, onCreateTicket }: PhotoDiagnosisProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [result, setResult] = useState<PhotoDiagnosisResult | null>(null);
  const [manufacturer, setManufacturer] = useState<string>("_all");
  const [machineType, setMachineType] = useState<string>("all");
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isUploading, setIsUploading] = useState(false);

  const handlePhotoCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type)) {
      toast({
        title: "Invalid File Type",
        description: "Please upload a JPG, PNG, or WebP image",
        variant: "destructive",
      });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: "File Too Large",
        description: "Please upload an image smaller than 10MB",
        variant: "destructive",
      });
      return;
    }

    setPhotoFile(file);
    setResult(null);
    const reader = new FileReader();
    reader.onloadend = () => {
      setPhotoPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const clearPhoto = () => {
    setPhotoPreview(null);
    setPhotoFile(null);
    setResult(null);
    setUploadProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const analyzeMutation = useMutation({
    mutationFn: async () => {
      if (!photoPreview || !photoFile) throw new Error("No image selected");

      setIsUploading(true);
      setUploadProgress(10);

      const base64Data = photoPreview.split(",")[1];
      const mimeType = photoFile.type;

      setUploadProgress(30);

      const progressInterval = setInterval(() => {
        setUploadProgress((prev) => Math.min(prev + 5, 85));
      }, 300);

      try {
        const response = await apiRequest("POST", "/api/service-guy/scan-image", {
          imageData: base64Data,
          mimeType,
          manufacturer: manufacturer !== "_all" ? manufacturer : undefined,
          machineType: machineType !== "all" ? machineType : undefined,
        });

        clearInterval(progressInterval);
        setUploadProgress(100);

        const data = await response.json();
        if (!data.success) throw new Error(data.error || "Analysis failed");
        return data as PhotoDiagnosisResult;
      } catch (err) {
        clearInterval(progressInterval);
        throw err;
      } finally {
        setIsUploading(false);
      }
    },
    onSuccess: (data) => {
      setResult(data);
      setUploadProgress(100);
      toast({ title: "Analysis Complete", description: "Photo diagnosis ready" });
    },
    onError: (error: any) => {
      setUploadProgress(0);
      toast({
        title: "Analysis Failed",
        description: error.message || "Failed to analyze image. Please try again.",
        variant: "destructive",
      });
    },
  });

  const getConditionBadge = (condition: string) => {
    switch (condition) {
      case "good":
        return <Badge className="bg-[#22C55E] text-white text-xs">Good</Badge>;
      case "worn":
        return <Badge className="bg-[#C8A661] text-[#0A1628] text-xs">Worn</Badge>;
      case "damaged":
        return <Badge variant="destructive" className="text-xs">Damaged</Badge>;
      default:
        return <Badge variant="outline" className="text-xs">Unknown</Badge>;
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case "minor": return "text-[#22C55E]";
      case "moderate": return "text-[#C8A661]";
      case "severe": return "text-red-500";
      default: return "text-muted-foreground";
    }
  };

  const getUrgencyBadge = (urgency: string) => {
    switch (urgency) {
      case "immediate": return <Badge variant="destructive">Immediate Action</Badge>;
      case "soon": return <Badge className="bg-[#C8A661] text-[#0A1628]">Action Soon</Badge>;
      case "routine": return <Badge variant="secondary">Routine</Badge>;
      case "monitor": return <Badge variant="outline">Monitor</Badge>;
      default: return <Badge variant="outline">{urgency}</Badge>;
    }
  };

  const getOverallConditionBadge = (condition: string) => {
    switch (condition) {
      case "excellent": return <Badge className="bg-[#22C55E] text-white">Excellent</Badge>;
      case "good": return <Badge className="bg-[#22C55E]/80 text-white">Good</Badge>;
      case "fair": return <Badge className="bg-[#C8A661] text-[#0A1628]">Fair</Badge>;
      case "poor": return <Badge className="bg-red-500/80 text-white">Poor</Badge>;
      case "critical": return <Badge variant="destructive">Critical</Badge>;
      default: return <Badge variant="outline">Unknown</Badge>;
    }
  };

  const handleCreateTicket = () => {
    if (!result || !onCreateTicket) return;
    const diagnosis = result.diagnosis;
    const title = diagnosis.detectedBrand
      ? `${diagnosis.detectedBrand} ${diagnosis.detectedModel || diagnosis.machineType} - Photo Diagnosis`
      : `Equipment Photo Diagnosis - ${diagnosis.overallCondition} condition`;

    const descriptionParts: string[] = [];
    descriptionParts.push(`Overall Condition: ${diagnosis.overallCondition}`);
    descriptionParts.push(`Urgency: ${diagnosis.estimatedUrgency}`);
    descriptionParts.push(`Confidence: ${Math.round(result.confidence * 100)}%`);
    if (diagnosis.errorCodes.length > 0) {
      descriptionParts.push(`Error Codes: ${diagnosis.errorCodes.map((e) => e.code).join(", ")}`);
    }
    if (diagnosis.recommendations.length > 0) {
      descriptionParts.push(`Recommendations:\n${diagnosis.recommendations.map((r, i) => `${i + 1}. ${r}`).join("\n")}`);
    }
    if (diagnosis.damageAssessment.length > 0) {
      descriptionParts.push(`Damage Found:\n${diagnosis.damageAssessment.map((d) => `- ${d.type} at ${d.location} (${d.severity}): ${d.repairRecommendation}`).join("\n")}`);
    }

    const priority =
      diagnosis.estimatedUrgency === "immediate"
        ? "critical"
        : diagnosis.estimatedUrgency === "soon"
          ? "high"
          : diagnosis.estimatedUrgency === "routine"
            ? "medium"
            : "low";

    onCreateTicket({
      title,
      description: descriptionParts.join("\n\n"),
      priority,
    });
  };

  const detectedBrand = result?.diagnosis?.detectedBrand;
  const partsLink = detectedBrand ? getPartsBuyLink(detectedBrand) : null;

  return (
    <div className="space-y-6">
      <Card className="border-[#C8A661]/30 bg-[#09152B] text-white" data-testid="card-photo-diagnosis-enhanced">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="bg-[#C8A661]/20 p-3 rounded-lg">
              <Camera className="w-8 h-8 text-[#C8A661]" />
            </div>
            <div>
              <CardTitle className="text-white flex items-center gap-2">
                Photo Diagnosis
                <Badge className="bg-[#C8A661] text-[#0A1628]">AI Vision</Badge>
              </CardTitle>
              <CardDescription className="text-gray-400">
                Snap a photo of any equipment issue for instant AI analysis
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-gray-300">Manufacturer (Optional)</Label>
              <Select value={manufacturer} onValueChange={setManufacturer}>
                <SelectTrigger className="bg-white/10 border-white/20 text-white" data-testid="select-photo-manufacturer">
                  <SelectValue placeholder="Select manufacturer" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_all">Not Sure</SelectItem>
                  {manufacturers.map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-gray-300">Machine Type</Label>
              <Select value={machineType} onValueChange={setMachineType}>
                <SelectTrigger className="bg-white/10 border-white/20 text-white" data-testid="select-photo-machine-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Not Sure</SelectItem>
                  <SelectItem value="washer">Washer</SelectItem>
                  <SelectItem value="dryer">Dryer</SelectItem>
                  <SelectItem value="payment">Payment System</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {!photoPreview ? (
            <div className="border-2 border-dashed border-[#C8A661]/40 rounded-lg p-8 text-center">
              <Camera className="w-16 h-16 mx-auto text-[#C8A661]/60 mb-4" />
              <h3 className="font-semibold text-white mb-2">Capture or Upload Equipment Photo</h3>
              <p className="text-sm text-gray-400 mb-4">
                AI will analyze error codes, parts condition, wear patterns, and damage
              </p>
              <Label htmlFor="photo-diagnosis-upload" className="cursor-pointer">
                <div className="inline-flex items-center gap-2 px-6 py-3 bg-[#C8A661] text-[#0A1628] rounded-md font-semibold hover:opacity-90 transition-opacity min-h-[48px]">
                  <Camera className="w-5 h-5" />
                  <span>Take Photo / Upload</span>
                </div>
                <Input
                  ref={fileInputRef}
                  id="photo-diagnosis-upload"
                  type="file"
                  accept="image/jpeg,image/jpg,image/png,image/webp"
                  capture="environment"
                  onChange={handlePhotoCapture}
                  className="hidden"
                  data-testid="input-photo-capture"
                />
              </Label>
              <p className="text-xs text-gray-500 mt-3">
                Supports JPG, PNG, WebP (max 10MB)
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative inline-block w-full">
                <img
                  src={photoPreview}
                  alt="Equipment preview"
                  className="max-h-64 rounded-lg border border-[#C8A661]/30 mx-auto block"
                  data-testid="img-photo-diagnosis-preview"
                />
                <Button
                  size="icon"
                  variant="destructive"
                  className="absolute top-2 right-2"
                  onClick={clearPhoto}
                  data-testid="button-clear-photo"
                 aria-label="Close">
                  <X className="w-4 h-4" />
                </Button>
              </div>

              {isUploading && uploadProgress > 0 && uploadProgress < 100 && (
                <div className="space-y-2" data-testid="progress-upload">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-400">Analyzing image...</span>
                    <span className="text-[#C8A661] font-mono">{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#C8A661] rounded-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Button
                  onClick={() => analyzeMutation.mutate()}
                  disabled={analyzeMutation.isPending}
                  className="flex-1 bg-[#C8A661] text-[#0A1628] hover:opacity-90 border-[#C8A661] min-h-[48px] font-semibold"
                  data-testid="button-analyze-photo-enhanced"
                >
                  {analyzeMutation.isPending ? (
                    <>
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                      Analyzing Image...
                    </>
                  ) : (
                    <>
                      <Zap className="w-5 h-5 mr-2" />
                      Analyze with AI
                    </>
                  )}
                </Button>
                <Label htmlFor="photo-diagnosis-reupload" className="cursor-pointer">
                  <div className="inline-flex items-center justify-center gap-2 px-4 py-3 border border-white/20 rounded-md hover:bg-white/10 transition-colors text-white min-h-[48px] w-full sm:w-auto">
                    <ImageIcon className="w-4 h-4" />
                    <span>Change</span>
                  </div>
                  <Input
                    id="photo-diagnosis-reupload"
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    capture="environment"
                    onChange={handlePhotoCapture}
                    className="hidden"
                    data-testid="input-photo-reupload"
                  />
                </Label>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {result && (
        <Card className="border-[#C8A661]/20" data-testid="card-photo-diagnosis-results">
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-[#22C55E]" />
                  Photo Analysis Results
                </CardTitle>
                <CardDescription>
                  Analyzed at {new Date(result.analyzedAt).toLocaleString()} | Confidence: {Math.round(result.confidence * 100)}%
                </CardDescription>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {getOverallConditionBadge(result.diagnosis.overallCondition)}
                {getUrgencyBadge(result.diagnosis.estimatedUrgency)}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {result.diagnosis.detectedBrand && (
              <div className="flex items-center gap-4 p-3 bg-muted/50 rounded-lg" data-testid="section-detected-equipment">
                <div>
                  <span className="text-sm text-muted-foreground">Detected Equipment:</span>
                  <p className="font-semibold">
                    {result.diagnosis.detectedBrand}
                    {result.diagnosis.detectedModel && ` - ${result.diagnosis.detectedModel}`}
                    <Badge variant="outline" className="ml-2 capitalize">
                      {result.diagnosis.machineType}
                    </Badge>
                  </p>
                </div>
              </div>
            )}

            {result.diagnosis.errorCodes.length > 0 && (
              <div data-testid="section-error-codes">
                <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-500" />
                  Detected Error Codes
                </h4>
                <div className="space-y-2">
                  {result.diagnosis.errorCodes.map((err, i) => (
                    <div key={i} className="flex items-start gap-3 p-3 bg-red-500/5 rounded-lg border border-red-500/20">
                      <div className="bg-red-500/20 text-red-700 dark:text-red-400 font-mono font-bold px-2 py-1 rounded text-sm">
                        {err.code}
                      </div>
                      <div className="flex-1">
                        <p className="text-sm">{err.description}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          Confidence: {Math.round(err.confidence * 100)}%
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result.diagnosis.extractedText && (
              <div data-testid="section-extracted-text">
                <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#C8A661]" />
                  Extracted Text
                </h4>
                <div className="bg-muted/50 rounded-lg p-3">
                  <p className="text-sm font-mono">{result.diagnosis.extractedText}</p>
                </div>
              </div>
            )}

            {result.diagnosis.visibleParts.length > 0 && (
              <div data-testid="section-visible-parts">
                <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#C8A661]" />
                  Visible Parts Assessment
                </h4>
                <div className="grid gap-2">
                  {result.diagnosis.visibleParts.map((part, i) => (
                    <div key={i} className="flex items-start justify-between gap-3 p-3 bg-muted/30 rounded-lg">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm">{part.name}</span>
                          {getConditionBadge(part.condition)}
                        </div>
                        {part.notes && (
                          <p className="text-xs text-muted-foreground mt-1">{part.notes}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result.diagnosis.wearPatterns.length > 0 && (
              <div data-testid="section-wear-patterns">
                <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                  <Settings className="w-4 h-4 text-[#C8A661]" />
                  Wear Patterns
                </h4>
                <div className="space-y-2">
                  {result.diagnosis.wearPatterns.map((wear, i) => (
                    <div key={i} className="flex items-start gap-3 p-3 bg-[#C8A661]/5 rounded-lg">
                      <div className={`font-semibold text-sm capitalize ${getSeverityColor(wear.severity)}`}>
                        {wear.severity}
                      </div>
                      <div className="flex-1">
                        <p className="font-medium text-sm">{wear.area}</p>
                        <p className="text-xs text-muted-foreground">{wear.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result.diagnosis.damageAssessment.length > 0 && (
              <div data-testid="section-damage-assessment">
                <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-500" />
                  Damage Assessment
                </h4>
                <div className="space-y-2">
                  {result.diagnosis.damageAssessment.map((damage, i) => (
                    <div key={i} className="p-3 bg-red-500/5 rounded-lg border border-red-500/20">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="font-medium text-sm">{damage.type}</span>
                        <Badge variant="outline" className={`text-xs ${getSeverityColor(damage.severity)}`}>
                          {damage.severity}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">Location: {damage.location}</p>
                      <p className="text-sm mt-2 p-2 bg-background/50 rounded">
                        <span className="font-medium">Recommendation:</span> {damage.repairRecommendation}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result.diagnosis.recommendations.length > 0 && (
              <div data-testid="section-recommendations">
                <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                  Recommended Actions
                </h4>
                <ul className="space-y-2">
                  {result.diagnosis.recommendations.map((rec, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <span className="font-semibold text-[#C8A661]">{i + 1}.</span>
                      {rec}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(result.diagnosis.estimatedUrgency === "immediate" || result.diagnosis.estimatedUrgency === "soon") && (
              <div className="flex items-start gap-3 p-3 bg-red-500/5 rounded-lg border border-red-500/20" data-testid="section-safety-warning">
                <Shield className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm text-red-600 dark:text-red-400">Safety Warning</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    This issue requires {result.diagnosis.estimatedUrgency === "immediate" ? "immediate" : "prompt"} attention.
                    Follow all safety protocols before attempting repairs. Disconnect power and lock out equipment as needed.
                  </p>
                </div>
              </div>
            )}
          </CardContent>
          <CardFooter className="flex flex-col sm:flex-row gap-3 pt-4 border-t">
            {onCreateTicket && (
              <Button
                onClick={handleCreateTicket}
                className="w-full sm:w-auto min-h-[48px]"
                data-testid="button-create-ticket-from-photo"
              >
                <Plus className="w-4 h-4 mr-2" />
                Create Repair Ticket
              </Button>
            )}
            {partsLink && (
              <a href={partsLink.url} target="_blank" rel="noopener noreferrer" className="w-full sm:w-auto">
                <Button
                  variant="outline"
                  className="w-full min-h-[48px]"
                  data-testid="button-order-parts-from-photo"
                >
                  <ShoppingCart className="w-4 h-4 mr-2" />
                  Order Parts ({partsLink.label})
                </Button>
              </a>
            )}
            <Button
              variant="outline"
              onClick={clearPhoto}
              className="w-full sm:w-auto min-h-[48px]"
              data-testid="button-analyze-another-photo"
            >
              <Camera className="w-4 h-4 mr-2" />
              Analyze Another Photo
            </Button>
          </CardFooter>
        </Card>
      )}
    </div>
  );
}
