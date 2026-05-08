import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.mjs?url";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  ZoomIn, ZoomOut, Maximize2, ChevronLeft, ChevronRight,
  Undo2, Redo2, Plus, Trash2, MousePointer2, Download, Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SignaturePad } from "@/components/SignaturePad";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export type FieldType = "text" | "checkbox" | "date" | "number" | "signature";
export type FieldOrigin = "auto" | "manual";

export interface EditorField {
  id: string;
  page: number;
  type: FieldType;
  origin: FieldOrigin;
  // Normalized 0..1 coordinates relative to page
  x: number;
  y: number;
  width: number;
  height: number;
  value?: string;
  ragKey?: string;
  required?: boolean;
  confidence?: number; // for auto fields
  label?: string;
}

interface PDFEditorProps {
  fileUrl: string;
  initialFields?: EditorField[];
  ragOptions?: { key: string; label: string }[];
  onApply?: (pdfBytes: Uint8Array, fields: EditorField[]) => void;
}

type Mode = "select" | "add";
type Snapshot = EditorField[];

const TYPE_COLORS: Record<FieldType, string> = {
  text: "rgba(0, 112, 232, 0.18)",
  checkbox: "rgba(34, 197, 94, 0.22)",
  date: "rgba(0, 112, 232, 0.18)",
  number: "rgba(0, 112, 232, 0.18)",
  signature: "rgba(168, 85, 247, 0.22)",
};

const TYPE_BORDER: Record<FieldType, string> = {
  text: "hsl(212 100% 45%)",
  checkbox: "rgb(34, 197, 94)",
  date: "hsl(212 100% 45%)",
  number: "hsl(212 100% 45%)",
  signature: "rgb(168, 85, 247)",
};

const newId = () =>
  (typeof crypto !== "undefined" && "randomUUID" in crypto)
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

export function PDFEditor({
  fileUrl,
  initialFields = [],
  ragOptions = [],
  onApply,
}: PDFEditorProps) {
  const [pdf, setPdf] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [renderedSize, setRenderedSize] = useState({ w: 0, h: 0 });
  const [mode, setMode] = useState<Mode>("select");
  const [showAuto, setShowAuto] = useState(true);
  const [showManual, setShowManual] = useState(true);
  const [fields, setFields] = useState<EditorField[]>(initialFields);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingField, setPendingField] = useState<EditorField | null>(null);
  const [generating, setGenerating] = useState(false);
  const [signingFieldId, setSigningFieldId] = useState<string | null>(null);

  const undoStack = useRef<Snapshot[]>([]);
  const redoStack = useRef<Snapshot[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const [dragRect, setDragRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const moveState = useRef<{ id: string; mode: "move" | "resize"; startX: number; startY: number; orig: EditorField } | null>(null);

  /* ----------- Load PDF ----------- */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const doc = await pdfjsLib.getDocument(fileUrl).promise;
        if (!cancelled) setPdf(doc);
      } catch (e) {
        toast.error("Échec du chargement du PDF");
        console.error(e);
      }
    })();
    return () => { cancelled = true; };
  }, [fileUrl]);

  /* ----------- Render page ----------- */
  useEffect(() => {
    if (!pdf || !canvasRef.current) return;
    let cancelled = false;
    (async () => {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: zoom * 1.5 });
      const canvas = canvasRef.current!;
      const ctx = canvas.getContext("2d")!;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = `${viewport.width / 1.5}px`;
      canvas.style.height = `${viewport.height / 1.5}px`;
      if (cancelled) return;
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      if (!cancelled) {
        setRenderedSize({ w: viewport.width / 1.5, h: viewport.height / 1.5 });
      }
    })();
    return () => { cancelled = true; };
  }, [pdf, pageNum, zoom]);

  /* ----------- History ----------- */
  const pushHistory = useCallback((next: EditorField[]) => {
    undoStack.current.push(fields);
    if (undoStack.current.length > 50) undoStack.current.shift();
    redoStack.current = [];
    setFields(next);
  }, [fields]);

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (prev) {
      redoStack.current.push(fields);
      setFields(prev);
    }
  }, [fields]);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (next) {
      undoStack.current.push(fields);
      setFields(next);
    }
  }, [fields]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.ctrlKey || e.metaKey;
      if (meta && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault(); undo();
      } else if (meta && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
        e.preventDefault(); redo();
      } else if (e.key === "Delete" && selectedId) {
        e.preventDefault();
        pushHistory(fields.filter((f) => f.id !== selectedId));
        setSelectedId(null);
      } else if (e.key === "Escape") {
        setMode("select"); setPendingField(null); setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, selectedId, fields, pushHistory]);

  /* ----------- Coords ----------- */
  const surfacePoint = (e: React.MouseEvent | MouseEvent) => {
    const rect = surfaceRef.current!.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
  };

  /* ----------- Drawing new field ----------- */
  const onSurfaceMouseDown = (e: React.MouseEvent) => {
    if (mode !== "add") return;
    const p = surfacePoint(e);
    dragStart.current = p;
    setDragRect({ x: p.x, y: p.y, w: 0, h: 0 });
  };

  const onSurfaceMouseMove = (e: React.MouseEvent) => {
    if (mode !== "add" || !dragStart.current) return;
    const p = surfacePoint(e);
    setDragRect({
      x: Math.min(p.x, dragStart.current.x),
      y: Math.min(p.y, dragStart.current.y),
      w: Math.abs(p.x - dragStart.current.x),
      h: Math.abs(p.y - dragStart.current.y),
    });
  };

  const onSurfaceMouseUp = () => {
    if (mode !== "add" || !dragRect) return;
    if (dragRect.w < 0.01 || dragRect.h < 0.01) {
      setDragRect(null); dragStart.current = null; return;
    }
    setPendingField({
      id: newId(),
      page: pageNum,
      type: "text",
      origin: "manual",
      x: dragRect.x, y: dragRect.y,
      width: dragRect.w, height: dragRect.h,
      required: false,
    });
    setDragRect(null); dragStart.current = null;
  };

  const confirmPending = () => {
    if (!pendingField) return;
    pushHistory([...fields, pendingField]);
    setSelectedId(pendingField.id);
    setPendingField(null);
    setMode("select");
  };

  /* ----------- Move / resize ----------- */
  const onFieldMouseDown = (e: React.MouseEvent, f: EditorField, kind: "move" | "resize") => {
    if (mode !== "select") return;
    e.stopPropagation();
    setSelectedId(f.id);
    moveState.current = { id: f.id, mode: kind, startX: e.clientX, startY: e.clientY, orig: { ...f } };
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const ms = moveState.current;
      if (!ms || !surfaceRef.current) return;
      const rect = surfaceRef.current.getBoundingClientRect();
      const dx = (e.clientX - ms.startX) / rect.width;
      const dy = (e.clientY - ms.startY) / rect.height;
      setFields((curr) => curr.map((f) => {
        if (f.id !== ms.id) return f;
        if (ms.mode === "move") {
          return {
            ...f,
            x: Math.min(Math.max(0, ms.orig.x + dx), 1 - f.width),
            y: Math.min(Math.max(0, ms.orig.y + dy), 1 - f.height),
          };
        }
        return {
          ...f,
          width: Math.min(Math.max(0.01, ms.orig.width + dx), 1 - f.x),
          height: Math.min(Math.max(0.01, ms.orig.height + dy), 1 - f.y),
        };
      }));
    };
    const onUp = () => {
      if (moveState.current) {
        undoStack.current.push(fields);
        moveState.current = null;
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [fields]);

  /* ----------- Field updates ----------- */
  const updateField = (id: string, patch: Partial<EditorField>) => {
    setFields((curr) => curr.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const commitField = (id: string, patch: Partial<EditorField>) => {
    pushHistory(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const deleteField = (id: string) => {
    pushHistory(fields.filter((f) => f.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  /* ----------- Visibility ----------- */
  const visiblePageFields = useMemo(
    () => fields.filter((f) =>
      f.page === pageNum &&
      ((f.origin === "auto" && showAuto) || (f.origin === "manual" && showManual))
    ),
    [fields, pageNum, showAuto, showManual],
  );

  const selectedField = fields.find((f) => f.id === selectedId) ?? null;

  /* ----------- Export ----------- */
  const handleApply = async () => {
    if (!pdf) return;
    setGenerating(true);
    try {
      const bytes = await fetch(fileUrl).then((r) => r.arrayBuffer());
      const doc = await PDFDocument.load(bytes);
      const font = await doc.embedFont(StandardFonts.Helvetica);

      for (const f of fields) {
        if (!f.value && f.type !== "checkbox" && f.type !== "signature") continue;
        const page = doc.getPage(f.page - 1);
        const { width, height } = page.getSize();
        const x = f.x * width;
        const y = height - (f.y + f.height) * height;
        const w = f.width * width;
        const h = f.height * height;

        if (f.type === "checkbox") {
          const checked = f.value === "true" || f.value === "1" || f.value === "on";
          page.drawRectangle({ x, y, width: w, height: h, borderColor: rgb(0, 0, 0), borderWidth: 1 });
          if (checked) {
            page.drawText("X", {
              x: x + w * 0.2, y: y + h * 0.2,
              size: Math.min(w, h) * 0.7, font, color: rgb(0, 0, 0),
            });
          }
        } else if (f.type === "signature") {
          if (f.value?.startsWith("data:image/")) {
            try {
              const isJpg = f.value.startsWith("data:image/jpeg");
              const b64 = f.value.split(",")[1];
              const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
              const img = isJpg ? await doc.embedJpg(bin) : await doc.embedPng(bin);
              page.drawImage(img, { x, y, width: w, height: h });
            } catch (err) { console.error("Signature embed failed", err); }
          } else if (f.value) {
            page.drawText(f.value, {
              x: x + 4, y: y + h * 0.3,
              size: Math.min(h * 0.6, 18), font, color: rgb(0.3, 0, 0.6),
            });
          }
        } else if (f.value) {
          page.drawText(String(f.value), {
            x: x + 2, y: y + h * 0.3,
            size: Math.min(h * 0.6, 12), font, color: rgb(0, 0, 0),
            maxWidth: w - 4,
          });
        }
      }

      const out = await doc.save();
      onApply?.(out, fields);

      const blob = new Blob([out as BlobPart], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "filled.pdf"; a.click();
      URL.revokeObjectURL(url);
      toast.success("PDF généré");
    } catch (e) {
      console.error(e);
      toast.error("Échec de la génération du PDF");
    } finally {
      setGenerating(false);
    }
  };

  const totalPages = pdf?.numPages ?? 0;

  /* ----------- Render ----------- */
  return (
    <div className="flex h-[calc(100vh-12rem)] flex-col gap-3">
      {/* Toolbar */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-3">
          <Button
            size="sm"
            variant={mode === "select" ? "secondary" : "ghost"}
            onClick={() => setMode("select")}
          >
            <MousePointer2 className="mr-1 h-4 w-4" />Sélectionner
          </Button>
          <Button
            size="sm"
            variant={mode === "add" ? "default" : "outline"}
            onClick={() => setMode("add")}
          >
            <Plus className="mr-1 h-4 w-4" />Ajouter un champ
          </Button>

          <div className="mx-2 h-5 w-px bg-border" />

          <Button size="icon" variant="ghost" onClick={() => setZoom((z) => Math.max(0.4, z - 0.1))}>
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button size="icon" variant="ghost" onClick={() => setZoom((z) => Math.min(3, z + 0.1))}>
            <ZoomIn className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" onClick={() => setZoom(1)}>
            <Maximize2 className="h-4 w-4" />
          </Button>

          <div className="mx-2 h-5 w-px bg-border" />

          <Button size="icon" variant="ghost" disabled={pageNum <= 1} onClick={() => setPageNum((p) => p - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xs tabular-nums">{pageNum} / {totalPages || "—"}</span>
          <Button size="icon" variant="ghost" disabled={pageNum >= totalPages} onClick={() => setPageNum((p) => p + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>

          <div className="mx-2 h-5 w-px bg-border" />

          <div className="flex items-center gap-2 text-xs">
            <Switch checked={showAuto} onCheckedChange={setShowAuto} id="auto-toggle" />
            <Label htmlFor="auto-toggle" className="text-xs">Champs auto</Label>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Switch checked={showManual} onCheckedChange={setShowManual} id="man-toggle" />
            <Label htmlFor="man-toggle" className="text-xs">Champs manuels</Label>
          </div>

          <div className="mx-2 h-5 w-px bg-border" />

          <Button size="icon" variant="ghost" onClick={undo} disabled={!undoStack.current.length}>
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" onClick={redo} disabled={!redoStack.current.length}>
            <Redo2 className="h-4 w-4" />
          </Button>

          <div className="ml-auto">
            <Button onClick={handleApply} disabled={generating || !pdf}>
              {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              Appliquer et générer le PDF
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Workspace */}
      <div className="grid flex-1 grid-cols-[1fr_320px] gap-3 overflow-hidden">
        {/* Canvas + overlay */}
        <ScrollArea className="rounded-xl border bg-muted/30">
          <div className="flex justify-center p-6">
            <div
              ref={surfaceRef}
              className={cn(
                "relative shadow-glow",
                mode === "add" && "cursor-crosshair",
              )}
              style={{ width: renderedSize.w, height: renderedSize.h }}
              onMouseDown={onSurfaceMouseDown}
              onMouseMove={onSurfaceMouseMove}
              onMouseUp={onSurfaceMouseUp}
              onClick={() => mode === "select" && setSelectedId(null)}
            >
              <canvas ref={canvasRef} className="block" />

              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
              >
                {visiblePageFields.map((f) => {
                  const isSelected = f.id === selectedId;
                  const fill = f.origin === "auto" && (f.confidence ?? 0) >= 0.85
                    ? "rgba(34, 197, 94, 0.22)"
                    : f.origin === "manual" && f.value
                      ? "rgba(0, 112, 232, 0.22)"
                      : !f.value
                        ? "rgba(255, 165, 0, 0.18)"
                        : TYPE_COLORS[f.type];
                  const stroke = f.type === "signature"
                    ? TYPE_BORDER.signature
                    : !f.value
                      ? "rgb(255, 165, 0)"
                      : TYPE_BORDER[f.type];
                  return (
                    <rect
                      key={f.id}
                      x={f.x} y={f.y} width={f.width} height={f.height}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected ? 0.004 : 0.002}
                      strokeDasharray={!f.value ? "0.01,0.005" : undefined}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                })}
                {dragRect && (
                  <rect
                    x={dragRect.x} y={dragRect.y} width={dragRect.w} height={dragRect.h}
                    fill="rgba(0,112,232,0.12)" stroke="hsl(212 100% 45%)"
                    strokeWidth={0.003} strokeDasharray="0.01,0.005"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>

              {/* Field interaction layer */}
              {visiblePageFields.map((f) => (
                <div
                  key={f.id}
                  className={cn(
                    "absolute",
                    mode === "select" ? "cursor-move" : "pointer-events-none",
                    f.id === selectedId && "ring-2 ring-primary",
                  )}
                  style={{
                    left: `${f.x * 100}%`,
                    top: `${f.y * 100}%`,
                    width: `${f.width * 100}%`,
                    height: `${f.height * 100}%`,
                  }}
                  onMouseDown={(e) => onFieldMouseDown(e, f, "move")}
                  onClick={(e) => { e.stopPropagation(); setSelectedId(f.id); }}
                >
                  {f.id === selectedId && mode === "select" && (
                    <div
                      className="absolute -bottom-1 -right-1 h-3 w-3 cursor-se-resize rounded-sm border border-primary bg-background"
                      onMouseDown={(e) => onFieldMouseDown(e, f, "resize")}
                    />
                  )}
                </div>
              ))}

              {/* Pending field popover */}
              {pendingField && pendingField.page === pageNum && (
                <Popover open onOpenChange={(o) => { if (!o) setPendingField(null); }}>
                  <PopoverTrigger asChild>
                    <span
                      className="absolute"
                      style={{
                        left: `${(pendingField.x + pendingField.width) * 100}%`,
                        top: `${pendingField.y * 100}%`,
                      }}
                    />
                  </PopoverTrigger>
                  <PopoverContent side="right" className="w-72 space-y-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Type de champ</Label>
                      <Select
                        value={pendingField.type}
                        onValueChange={(v) => setPendingField({ ...pendingField, type: v as FieldType })}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="text">Texte</SelectItem>
                          <SelectItem value="checkbox">Case à cocher</SelectItem>
                          <SelectItem value="date">Date</SelectItem>
                          <SelectItem value="number">Nombre</SelectItem>
                          <SelectItem value="signature">Signature</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Lier à un champ RAG</Label>
                      <Select
                        value={pendingField.ragKey ?? "__custom"}
                        onValueChange={(v) => setPendingField({ ...pendingField, ragKey: v === "__custom" ? undefined : v })}
                      >
                        <SelectTrigger><SelectValue placeholder="Personnalisé" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__custom">Personnalisé</SelectItem>
                          {ragOptions.map((o) => (
                            <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Libellé</Label>
                      <Input
                        value={pendingField.label ?? ""}
                        onChange={(e) => setPendingField({ ...pendingField, label: e.target.value })}
                        placeholder="Libellé du champ"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label htmlFor="req" className="text-xs">Obligatoire</Label>
                      <Switch
                        id="req"
                        checked={!!pendingField.required}
                        onCheckedChange={(v) => setPendingField({ ...pendingField, required: v })}
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <Button size="sm" variant="ghost" onClick={() => setPendingField(null)}>Annuler</Button>
                      <Button size="sm" onClick={confirmPending}>Ajouter le champ</Button>
                    </div>
                  </PopoverContent>
                </Popover>
              )}
            </div>
          </div>
        </ScrollArea>

        {/* Right panel */}
        <Card className="flex flex-col overflow-hidden">
          <CardContent className="flex h-full flex-col gap-3 p-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Champs</h3>
              <Badge variant="secondary">{fields.length}</Badge>
            </div>

            <ScrollArea className="flex-1 -mx-1">
              <div className="space-y-2 px-1">
                {fields.map((f) => (
                  <div
                    key={f.id}
                    className={cn(
                      "rounded-lg border bg-card p-2 transition",
                      selectedId === f.id && "border-primary ring-1 ring-primary",
                    )}
                    onClick={() => { setSelectedId(f.id); setPageNum(f.page); }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ background: TYPE_BORDER[f.type] }}
                        />
                        <span className="truncate text-xs font-medium">
                          {f.label ?? f.ragKey ?? `Champ ${f.type}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Badge variant="outline" className="h-5 px-1 text-[10px]">p{f.page}</Badge>
                        <Badge variant="outline" className="h-5 px-1 text-[10px] capitalize">{f.origin}</Badge>
                        <Button
                          size="icon" variant="ghost" className="h-6 w-6"
                          onClick={(e) => { e.stopPropagation(); deleteField(f.id); }}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>

                    {selectedId === f.id && (
                      <div className="mt-2 space-y-2" onClick={(e) => e.stopPropagation()}>
                        <Select value={f.type} onValueChange={(v) => commitField(f.id, { type: v as FieldType })}>
                          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="text">Texte</SelectItem>
                            <SelectItem value="checkbox">Case à cocher</SelectItem>
                            <SelectItem value="date">Date</SelectItem>
                            <SelectItem value="number">Nombre</SelectItem>
                            <SelectItem value="signature">Signature</SelectItem>
                          </SelectContent>
                        </Select>

                        {f.type === "checkbox" ? (
                          <div className="flex items-center justify-between text-xs">
                            <Label>Cochée</Label>
                            <Switch
                              checked={f.value === "true"}
                              onCheckedChange={(v) => commitField(f.id, { value: v ? "true" : "false" })}
                            />
                          </div>
                        ) : f.type === "signature" ? (
                          <div className="space-y-2">
                            {f.value?.startsWith("data:image/") ? (
                              <img src={f.value} alt="Signature" className="max-h-16 rounded border bg-background p-1" />
                            ) : null}
                            <Button size="sm" variant="outline" className="w-full" onClick={() => setSigningFieldId(f.id)}>
                              {f.value ? "Modifier la signature" : "Signer ici"}
                            </Button>
                          </div>
                        ) : (
                          <Input
                            className="h-8 text-xs"
                            type={f.type === "date" ? "date" : f.type === "number" ? "number" : "text"}
                            value={f.value ?? ""}
                            onChange={(e) => updateField(f.id, { value: e.target.value })}
                            onBlur={(e) => commitField(f.id, { value: e.target.value })}
                            placeholder="Valeur"
                          />
                        )}

                        <div className="flex items-center justify-between text-xs">
                          <Label>Obligatoire</Label>
                          <Switch
                            checked={!!f.required}
                            onCheckedChange={(v) => commitField(f.id, { required: v })}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {fields.length === 0 && (
                  <p className="px-2 py-8 text-center text-xs text-muted-foreground">
                    Aucun champ pour le moment. Clique sur « Ajouter un champ » puis trace une zone sur la page.
                  </p>
                )}
              </div>
            </ScrollArea>

            {/* Legend */}
            <div className="space-y-1.5 rounded-lg border bg-muted/30 p-2 text-[10px]">
              <p className="font-semibold uppercase text-muted-foreground">Légende</p>
              <Legend color="rgb(34,197,94)" label="Rempli auto (haute confiance)" />
              <Legend color="hsl(212 100% 45%)" label="Rempli manuellement" />
              <Legend color="rgb(255,165,0)" dashed label="En attente de saisie" />
              <Legend color="rgb(168,85,247)" label="Zone de signature" />
            </div>

            {selectedField && (
              <p className="text-[10px] text-muted-foreground">
                Glisse pour déplacer • Glisse le coin pour redimensionner • Touche Suppr pour retirer
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <SignaturePad
        open={!!signingFieldId}
        onOpenChange={(o) => { if (!o) setSigningFieldId(null); }}
        onAdopt={(url) => {
          if (signingFieldId) commitField(signingFieldId, { value: url });
          setSigningFieldId(null);
        }}
      />
    </div>
  );
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className="inline-block h-3 w-5 rounded-sm border"
        style={{
          background: `${color}33`,
          borderColor: color,
          borderStyle: dashed ? "dashed" : "solid",
        }}
      />
      <span>{label}</span>
    </div>
  );
}

export default PDFEditor;
