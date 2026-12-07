"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { ChannelStatus } from "@/lib/live/channel";

/** Pair code and QR code for the child device (PRD section 6), plus link health. */
export function PairingPanel({
  pairCode,
  link,
  childSeen,
  delayMs,
}: {
  pairCode: string;
  link: ChannelStatus;
  childSeen: boolean;
  delayMs: number | null;
}) {
  const [qr, setQr] = useState<{ url: string; svg: string } | null>(null);

  useEffect(() => {
    const url = `${window.location.origin}/child/${pairCode}`;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" })
      .then((svg) => setQr({ url, svg }))
      .catch(() => setQr(null));
  }, [pairCode]);

  const linkText =
    link !== "connected"
      ? link === "connecting"
        ? "Connecting…"
        : "Offline: reconnecting"
      : childSeen
        ? `Child device connected${delayMs !== null ? ` · ~${delayMs} ms` : ""}`
        : "Waiting for the child device";

  return (
    <section className="flex flex-col items-center gap-3 rounded-lg border border-zinc-200 bg-white p-4">
      <h2 className="self-start text-sm font-semibold text-zinc-900">Child device</h2>
      <p
        className="font-mono text-3xl font-semibold tracking-[0.2em] text-zinc-900"
        data-testid="pair-code"
      >
        {pairCode}
      </p>
      {qr ? (
        <div
          className="size-40"
          role="img"
          aria-label={`QR code for ${qr.url}`}
          // Generated locally by the qrcode library from our own URL.
          dangerouslySetInnerHTML={{ __html: qr.svg }}
        />
      ) : null}
      <p className="text-center text-xs text-zinc-700">
        Scan the QR code on the child device, or open <span className="font-mono">/child</span> and
        enter the code.
      </p>
      <p
        role="status"
        className="flex items-center gap-2 text-sm text-zinc-900"
        data-testid="link-status"
      >
        <span
          aria-hidden="true"
          className={`size-2.5 rounded-full ${
            link === "connected" && childSeen
              ? "bg-green-600"
              : link === "disconnected"
                ? "bg-red-600"
                : "bg-amber-500"
          }`}
        />
        {linkText}
      </p>
    </section>
  );
}
