import { useEffect, useRef, useState, useCallback } from "react";
import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.mjs?url";
import { PDFDocument } from "pdf-lib";
import { Loader2, Check, Move, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

const MIN_W = 80;
const MIN_H = 30;
const MAX_W = 300;
const MAX_H = 120;
const DEFAULT_W = 200;
const DEFAULT_H = 60;
const BOTTOM_MARGIN = 40;
const RENDER_SCALE = 1.5;

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

interface Rect {
  x: number; // CSS px = PDF points (left)
  y: number; // CSS px from top of page
  w: number;
  h: number;
}

interface SignaturePlacerProps {
  pdfUrl: string;
  signatureDataUrl: string;
  documentId: string;
  onConfirmed: (filledUrl: string, filledPath: string) => void;
  onReposition?: () => void;
  onCancel?: () => void;
}

export function SignaturePlacer({
  pdfUrl,
  signatureDataUrl,
  documentId,
  onConfirmed,
  onReposition,
  onCancel,
}: SignaturePlacerProps) {
  const { user } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [pageSize, setPageSize] = useState<{ w: number; h: number } | null>(null);
  const [lastPageIndex, setLastPageIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const dragRef = useRef<{
    type: "move" | Handle;
    startX: number;
    startY: number;
    orig: Rect;
  } | null>(null);

  // Load + render last page
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch(pdfUrl);
        const buf = await res.arrayBuffer();
        const doc = await pdfjsLib.getDocument({ data: buf.slice(0) }).promise;
        const pageIdx = doc.numPages - 1;
        if (cancelled) return;
        setLastPageIndex(pageIdx);
        const page = await doc.getPage(pageIdx + 1);
        const viewport = page.getViewport({ scale: RENDER_SCALE });
        const canvas = canvasRef.current!;
        const ctx = canvas.getContext("2d")!;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const dispW = viewport.width / RENDER_SCALE;
        const dispH = viewport.height / RENDER_SCALE;
        canvas.style.width = `${dispW}px`;
        canvas.style.height = `${dispH}px`;
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        if (cancelled) return;
        setPageSize({ w: dispW, h: dispH });
        setRect({
          x: (dispW - DEFAULT_W) / 2,
          y: dispH - BOTTOM_MARGIN - DEFAULT_H,
          w: DEFAULT_W,
          h: DEFAULT_H,
        });
      } catch (e) {
        toast.error("Échec du chargement du PDF");
        console.error(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [pdfUrl]);

  const onPointerDown = (e: React.PointerEvent, type: "move" | Handle) => {
    e.stopPropagation();
    if (!rect) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...rect },
    };
  };

  const onPointerMove = useCallback((e: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !pageSize) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const o = drag.orig;
    let { x, y, w, h } = o;

    if (drag.type === "move") {
      x = Math.min(Math.max(0, o.x + dx), pageSize.w - o.w);
      y = Math.min(Math.max(0, o.y + dy), pageSize.h - o.h);
    } else {
      const t = drag.type;
      if (t.includes("e")) w = Math.min(MAX_W, Math.max(MIN_W, o.w + dx));
      if (t.includes("s")) h = Math.min(MAX_H, Math.max(MIN_H, o.h + dy));
      if (t.includes("w")) {
        const newW = Math.min(MAX_W, Math.max(MIN_W, o.w - dx));
        x = o.x + (o.w - newW);
        w = newW;
      }
      if (t.includes("n")) {
        const newH = Math.min(MAX_H, Math.max(MIN_H, o.h - dy));
        y = o.y + (o.h - newH);
        h = newH;
      }
      // clamp inside page
      if (x < 0) { w += x; x = 0; }
      if (y < 0) { h += y; y = 0; }
      if (x + w > pageSize.w) w = pageSize.w - x;
      if (y + h > pageSize.h) h = pageSize.h - y;
    }
    setRect({ x, y, w, h });
  }, [pageSize]);

  const onPointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [onPointerMove, onPointerUp]);

  async function confirm() {
    if (!rect || !pageSize || !user) return;
    setSaving(true);
    try {
      const res = await fetch(pdfUrl);
      const pdfBytes = new Uint8Array(await res.arrayBuffer());
      const pdf = await PDFDocument.load(pdfBytes);
      const page = pdf.getPages()[lastPageIndex];
      const { width: pw, height: ph } = page.getSize();
      // displayed size matches PDF points only when both are equal; rescale just in case.
      const sx = pw / pageSize.w;
      const sy = ph / pageSize.h;
      const drawW = rect.w * sx;
      const drawH = rect.h * sy;
      const drawX = rect.x * sx;
      // pdf-lib origin is bottom-left
      const drawY = ph - rect.y * sy - drawH;

      // Embed image
      let image;
      if (signatureDataUrl.startsWith("data:image/jpeg")) {
        image = await pdf.embedJpg(signatureDataUrl);
      } else {
        image = await pdf.embedPng(signatureDataUrl);
      }
      page.drawImage(image, { x: drawX, y: drawY, width: drawW, height: drawH });

      const out = await pdf.save();
      const path = `${user.id}/filled/${documentId}-signed-${Date.now()}.pdf`;
      const { error: upErr } = await supabase.storage
        .from("documents")
        .upload(path, out, { contentType: "application/pdf", upsert: true });
      if (upErr) throw upErr;
      const { data: signed } = await supabase.storage
        .from("documents")
        .createSignedUrl(path, 3600);
      if (!signed?.signedUrl) throw new Error("Impossible de créer l'URL signée");
      onConfirmed(signed.signedUrl, path);
      toast.success("Signature intégrée");
    } catch (e: any) {
      toast.error(e.message ?? "Échec de l'intégration de la signature");
    } finally {
      setSaving(false);
    }
  }

  const handleStyle = "absolute z-20 h-3 w-3 rounded-sm border border-primary bg-background";

  return (
    <div className="space-y-3">
      <div
        ref={surfaceRef}
        className="relative mx-auto w-fit overflow-auto rounded border bg-muted/30 p-2"
      >
        {loading && (
          <div className="flex h-[400px] w-[300px] items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}
        <div className="relative" style={pageSize ? { width: pageSize.w, height: pageSize.h } : undefined}>
          <canvas ref={canvasRef} className="block" />
          {rect && pageSize && (
            <div
              className="absolute z-10 cursor-move border-2 border-primary/80 bg-primary/5"
              style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
              onPointerDown={(e) => onPointerDown(e, "move")}
            >
              <img
                src={signatureDataUrl}
                alt="Signature"
                className="pointer-events-none h-full w-full object-contain"
                draggable={false}
              />
              {/* 8 resize handles */}
              {([
                ["nw", "-top-1.5 -left-1.5 cursor-nwse-resize"],
                ["n",  "-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize"],
                ["ne", "-top-1.5 -right-1.5 cursor-nesw-resize"],
                ["e",  "top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize"],
                ["se", "-bottom-1.5 -right-1.5 cursor-nwse-resize"],
                ["s",  "-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize"],
                ["sw", "-bottom-1.5 -left-1.5 cursor-nesw-resize"],
                ["w",  "top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize"],
              ] as [Handle, string][]).map(([h, cls]) => (
                <div
                  key={h}
                  className={`${handleStyle} ${cls}`}
                  onPointerDown={(e) => onPointerDown(e, h)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Glisse pour repositionner · utilise les poignées pour redimensionner
          {rect && ` · ${Math.round(rect.w)}×${Math.round(rect.h)} px`}
        </p>
        <div className="flex gap-2">
          {onCancel && (
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
              <X className="mr-1 h-4 w-4" /> Annuler
            </Button>
          )}
          {onReposition && (
            <Button variant="outline" size="sm" onClick={onReposition} disabled={saving}>
              <Move className="mr-1 h-4 w-4" /> Repositionner
            </Button>
          )}
          <Button size="sm" onClick={confirm} disabled={saving || !rect}>
            {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Check className="mr-1 h-4 w-4" />}
            Confirmer
          </Button>
        </div>
      </div>
    </div>
  );
}
