"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode";

export function ClassAccessQrCode({ url }: { url: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    // Noir sur blanc quel que soit le thème : lisible par tous les lecteurs.
    void QRCode.toCanvas(canvasRef.current, url, { width: 280, margin: 2 });
  }, [url]);

  return <canvas ref={canvasRef} role="img" aria-label="QR code d'accès à la classe" className="max-w-full rounded-xs" />;
}
