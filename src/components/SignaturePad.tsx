import { useEffect, useRef, useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { Pen, Type, Upload, Trash2, Undo2, Loader2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

const SIGNATURE_FONTS = [
  { id: "dancing", label: "Dancing", family: "'Dancing Script', cursive" },
  { id: "satisfy", label: "Satisfy", family: "'Satisfy', cursive" },
  { id: "caveat", label: "Caveat", family: "'Caveat', cursive" },
  { id: "kaushan", label: "Kaushan", family: "'Kaushan Script', cursive" },
  { id: "sacramento", label: "Sacramento", family: "'Sacramento', cursive" },
];

interface SignaturePadProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdopt: (dataUrl: string) => void;
  defaultName?: string;
  saveToProfile?: boolean;
  lang?: "fr" | "ar";
}

const PAD_TEXTS = {
  fr: {
    title: "Adopte ta signature", draw: "Dessiner", type: "Saisir", upload: "Téléverser",
    thickness: "Épaisseur", undo: "Annuler", clear: "Effacer", yourName: "Ton nom", style: "Style",
    drop: "Dépose un PNG ou JPG", dropHint: "Un PNG transparent fonctionne le mieux", remove: "Retirer",
    cancel: "Annuler", adopt: "Adopter la signature", tooBig: "Image trop volumineuse (max 5 Mo)",
    needDraw: "Dessine ta signature", needName: "Saisis ton nom", needUpload: "Téléverse une image",
    adopted: "Signature adoptée", previewAlt: "Aperçu de la signature",
  },
  ar: {
    title: "اعتمد توقيعك", draw: "رسم", type: "كتابة", upload: "رفع صورة",
    thickness: "السُّمك", undo: "تراجع", clear: "مسح", yourName: "اسمك", style: "النمط",
    drop: "أسقط صورة PNG أو JPG", dropHint: "صورة PNG بخلفية شفافة تعطي أفضل نتيجة", remove: "إزالة",
    cancel: "إلغاء", adopt: "اعتماد التوقيع", tooBig: "الصورة كبيرة جدًا (5 ميغابايت كحد أقصى)",
    needDraw: "ارسم توقيعك", needName: "اكتب اسمك", needUpload: "ارفع صورة",
    adopted: "تم اعتماد التوقيع", previewAlt: "معاينة التوقيع",
  },
};

// Inject signature fonts once
let fontsInjected = false;
function injectFonts() {
  if (fontsInjected || typeof document === "undefined") return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Caveat&family=Dancing+Script&family=Kaushan+Script&family=Sacramento&family=Satisfy&display=swap";
  document.head.appendChild(link);
  fontsInjected = true;
}

export function SignaturePad({
  open, onOpenChange, onAdopt, defaultName = "", saveToProfile = true, lang = "fr",
}: SignaturePadProps) {
  const P = PAD_TEXTS[lang] ?? PAD_TEXTS.fr;
  const { user } = useAuth();
  const [tab, setTab] = useState("draw");
  const [saving, setSaving] = useState(false);

  // Draw state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const lastPt = useRef<{ x: number; y: number } | null>(null);
  const strokesRef = useRef<ImageData[]>([]);
  const [thickness, setThickness] = useState(2.5);
  const [hasDrawing, setHasDrawing] = useState(false);

  // Type state
  const [typedName, setTypedName] = useState(defaultName);
  const [fontId, setFontId] = useState(SIGNATURE_FONTS[0].id);

  // Upload state
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);

  useEffect(() => { injectFonts(); }, []);
  useEffect(() => { setTypedName(defaultName); }, [defaultName, open]);

  /* ---- Canvas setup ---- */
  useEffect(() => {
    if (tab !== "draw" || !open) return;
    const c = canvasRef.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = rect.width * dpr;
    c.height = rect.height * dpr;
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0F1A23";
    strokesRef.current = [];
    setHasDrawing(false);
  }, [tab, open]);

  const getPos = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const c = canvasRef.current!;
    c.setPointerCapture(e.pointerId);
    const ctx = c.getContext("2d")!;
    // Snapshot before stroke for undo
    strokesRef.current.push(ctx.getImageData(0, 0, c.width, c.height));
    drawing.current = true;
    lastPt.current = getPos(e);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current!.getContext("2d")!;
    const p = getPos(e);
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(lastPt.current!.x, lastPt.current!.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    lastPt.current = p;
    setHasDrawing(true);
  };
  const onPointerUp = () => { drawing.current = false; lastPt.current = null; };

  const clearCanvas = () => {
    const c = canvasRef.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    strokesRef.current = [];
    setHasDrawing(false);
  };
  const undoStroke = () => {
    const snap = strokesRef.current.pop();
    const c = canvasRef.current!;
    const ctx = c.getContext("2d")!;
    if (snap) ctx.putImageData(snap, 0, 0);
    else { ctx.clearRect(0, 0, c.width, c.height); setHasDrawing(false); }
  };

  /* ---- Type to PNG ---- */
  const renderTypedSignature = (): string => {
    const font = SIGNATURE_FONTS.find((f) => f.id === fontId)!;
    const canvas = document.createElement("canvas");
    canvas.width = 600; canvas.height = 200;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#0F1A23";
    ctx.font = `64px ${font.family}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(typedName || P.yourName, 300, 100);
    return canvas.toDataURL("image/png");
  };

  /* ---- Upload ---- */
  const onDrop = useCallback((files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast.error(P.tooBig);
    const reader = new FileReader();
    reader.onload = () => setUploadedUrl(reader.result as string);
    reader.readAsDataURL(f);
  }, []);
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop, accept: { "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"] },
    maxFiles: 1, multiple: false,
  });

  /* ---- Adopt ---- */
  const adopt = async () => {
    let dataUrl: string | null = null;
    if (tab === "draw") {
      if (!hasDrawing) return toast.error(P.needDraw);
      dataUrl = canvasRef.current!.toDataURL("image/png");
    } else if (tab === "type") {
      if (!typedName.trim()) return toast.error(P.needName);
      dataUrl = renderTypedSignature();
    } else if (tab === "upload") {
      if (!uploadedUrl) return toast.error(P.needUpload);
      dataUrl = uploadedUrl;
    }
    if (!dataUrl) return;

    setSaving(true);
    try {
      if (saveToProfile && user) {
        const { saveDefaultSignature } = await import("@/hooks/useDefaultSignature");
        await saveDefaultSignature(user.id, tab, dataUrl);
      }
      onAdopt(dataUrl);
      onOpenChange(false);
      toast.success(P.adopted);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" dir={lang === "ar" ? "rtl" : "ltr"}>
        <DialogHeader>
          <DialogTitle>{P.title}</DialogTitle>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="draw"><Pen className="me-1 h-4 w-4" />{P.draw}</TabsTrigger>
            <TabsTrigger value="type"><Type className="me-1 h-4 w-4" />{P.type}</TabsTrigger>
            <TabsTrigger value="upload"><Upload className="me-1 h-4 w-4" />{P.upload}</TabsTrigger>
          </TabsList>

          <TabsContent value="draw" className="space-y-3">
            <div className="rounded-xl border bg-background">
              <canvas
                ref={canvasRef}
                className="block h-[200px] w-full touch-none rounded-xl"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerLeave={onPointerUp}
              />
            </div>
            <div className="flex items-center gap-3">
              <Label className="text-xs">{P.thickness}</Label>
              <div className="flex-1 max-w-40">
                <Slider
                  min={1} max={6} step={0.5}
                  value={[thickness]}
                  onValueChange={(v) => setThickness(v[0])}
                />
              </div>
              <div className="ms-auto flex gap-2">
                <Button size="sm" variant="ghost" onClick={undoStroke}>
                  <Undo2 className="me-1 h-3.5 w-3.5" />{P.undo}
                </Button>
                <Button size="sm" variant="ghost" onClick={clearCanvas}>
                  <Trash2 className="me-1 h-3.5 w-3.5" />{P.clear}
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="type" className="space-y-3">
            <div className="space-y-1">
              <Label>{P.yourName}</Label>
              <Input value={typedName} onChange={(e) => setTypedName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">{P.style}</Label>
              <div className="grid grid-cols-1 gap-2">
                {SIGNATURE_FONTS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFontId(f.id)}
                    className={cn(
                      "flex items-center justify-between rounded-lg border px-4 py-3 text-left transition",
                      fontId === f.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/50",
                    )}
                  >
                    <span style={{ fontFamily: f.family, fontSize: 28 }}>
                      {typedName || P.yourName}
                    </span>
                    <span className="text-xs text-muted-foreground">{f.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="upload" className="space-y-3">
            <div
              {...getRootProps()}
              className={cn(
                "flex h-44 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed text-center transition",
                isDragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary/50",
              )}
            >
              <input {...getInputProps()} />
              {uploadedUrl ? (
                <img src={uploadedUrl} alt={P.previewAlt} className="max-h-32 object-contain" />
              ) : (
                <>
                  <Upload className="mb-2 h-7 w-7 text-muted-foreground" />
                  <p className="text-sm font-medium">{P.drop}</p>
                  <p className="text-xs text-muted-foreground">{P.dropHint}</p>
                </>
              )}
            </div>
            {uploadedUrl && (
              <Button size="sm" variant="ghost" onClick={() => setUploadedUrl(null)}>
                <Trash2 className="me-1 h-3.5 w-3.5" />{P.remove}
              </Button>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{P.cancel}</Button>
          <Button onClick={adopt} disabled={saving}>
            {saving ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
            {P.adopt}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default SignaturePad;
