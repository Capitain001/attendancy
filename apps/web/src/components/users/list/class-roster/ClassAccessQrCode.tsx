"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode";

export function ClassAccessQrCode({ url, size = 180 }: { url: string; size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    // Noir sur blanc quel que soit le thème : lisible par tous les lecteurs.
    void QRCode.toCanvas(canvasRef.current, url, { width: size, margin: 2 });
  }, [url, size]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="QR code d'accès à la classe"
      className="h-auto max-w-full rounded-xs"
    />
  );
}