"use client";

import { useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  Link2,
  Maximize2,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";

import { OrderControls } from "@/components/dashboard/order-controls";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { UserAvatar } from "@/components/ui/user-avatar";
import type { DashboardOrderListItem } from "@/lib/dashboard/orders-server";
import type { OrderDeliverableAttachment } from "@/lib/db/schema";
import { formatDeadline } from "@/lib/dashboard/order-view";
import { surface } from "@/lib/ui-surfaces";
import { cn } from "@/lib/utils";

function displayHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function OrderDeliverableCard({
  order,
  deliveryNumber,
}: {
  order: DashboardOrderListItem;
  deliveryNumber: number;
}) {
  const [previewFile, setPreviewFile] =
    useState<OrderDeliverableAttachment | null>(null);

  const isClientUnapproved =
    order.viewerRole === "client" &&
    order.status !== "completed" &&
    order.status !== "payout_pending";

  const imageSrc = (url: string) =>
    isClientUnapproved ? `${url}?wm=1` : url;

  const hasSingleFile = order.deliverableAttachments.length === 1;

  return (
    <>
      <section className={cn(surface, "overflow-hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-5 py-3.5 md:px-6">
          <div className="flex items-center gap-2.5">
            <UserAvatar
              initials={initialsOf(order.creatorName)}
              className="size-7 bg-none bg-white/[0.1] text-[10px] text-white"
              aria-hidden
            />
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-sm font-semibold text-white">
                {order.creatorName}
              </span>
              <span className="text-xs text-mist">
                Výstup #{deliveryNumber}
              </span>
            </div>
          </div>
          {order.deliveredAt ? (
            <time
              dateTime={order.deliveredAt.toISOString()}
              className="text-xs text-mist tabular-nums"
            >
              {formatDeadline(order.deliveredAt)}
            </time>
          ) : null}
        </div>

        <div className="space-y-4 px-5 py-5 md:px-6">
          {order.deliverableNote ? (
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-zinc-200">
              {order.deliverableNote}
            </p>
          ) : null}

          {order.deliverableAttachments.length > 0 ? (
            <div
              className={cn(
                "grid gap-3",
                hasSingleFile ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2",
              )}
            >
              {order.deliverableAttachments.map((file) => {
                const isImg = file.contentType.startsWith("image/");

                if (isImg) {
                  return (
                    <div
                      key={file.url}
                      className="group overflow-hidden rounded-xl border border-white/[0.08] bg-void/70 transition-colors hover:border-white/[0.16]"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewFile(file)}
                        aria-label={`Zvětšit ${file.name}`}
                        className="relative flex w-full items-center justify-center bg-void/90 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/50"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={imageSrc(file.url)}
                          alt={file.name}
                          loading="lazy"
                          className={cn(
                            "w-full rounded-lg object-contain",
                            hasSingleFile ? "max-h-80" : "h-48",
                          )}
                        />
                        <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-void/85 px-2 py-1 text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                          <Maximize2 className="size-3" aria-hidden />
                          Náhled
                        </span>
                      </button>

                      <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-3.5 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-white">
                            {file.name}
                          </p>
                          <p className="text-[11px] text-mist tabular-nums">
                            {formatBytes(file.size)}
                          </p>
                        </div>
                        {isClientUnapproved ? (
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-mist">
                            <ShieldCheck
                              className="size-3.5 text-cyan"
                              aria-hidden
                            />
                            Vodoznak do schválení
                          </span>
                        ) : (
                          <a
                            href={file.url}
                            download={file.name}
                            aria-label={`Stáhnout ${file.name}`}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-cyan/35 hover:text-cyan"
                          >
                            <Download className="size-3.5" aria-hidden />
                            Stáhnout
                          </a>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <a
                    key={file.url}
                    href={file.url}
                    download={file.name}
                    className="group flex items-center gap-3 rounded-xl border border-white/[0.08] bg-void/70 px-3.5 py-3 transition-colors hover:border-cyan/35"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-cyan">
                      <FileText className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-white group-hover:text-cyan">
                        {file.name}
                      </p>
                      <p className="text-[11px] text-mist tabular-nums">
                        {formatBytes(file.size)}
                      </p>
                    </div>
                    <Download
                      className="size-4 shrink-0 text-mist transition-colors group-hover:text-cyan"
                      aria-hidden
                    />
                  </a>
                );
              })}
            </div>
          ) : null}

          {order.deliverableUrl ? (
            <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-void/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-cyan">
                  <Link2 className="size-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">
                    {displayHost(order.deliverableUrl)}
                  </p>
                  <p className="truncate text-xs text-mist">
                    {order.deliverableUrl}
                  </p>
                </div>
              </div>
              <a
                href={order.deliverableUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-cyan/30 bg-cyan/10 px-3.5 py-2 text-xs font-semibold text-cyan transition-colors hover:bg-cyan/15"
              >
                Otevřít odkaz
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </div>
          ) : null}

          {order.status === "revision_requested" && order.revisionNote ? (
            <div className="space-y-1.5 rounded-xl border border-cyan/25 bg-cyan/[0.06] px-4 py-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan">
                <RotateCcw className="size-3.5 shrink-0" aria-hidden />
                <span>Požadavek na úpravu #{order.revisionCount}</span>
              </div>
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-zinc-100">
                {order.revisionNote}
              </p>
            </div>
          ) : null}
        </div>

        {order.viewerRole === "client" && order.status === "delivered" ? (
          <div className="flex flex-col gap-3 border-t border-white/[0.06] bg-white/[0.02] px-5 py-4 sm:flex-row sm:items-center sm:justify-between md:px-6">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">
                Spokojený s výstupem?
              </p>
              {order.reviewDueAt ? (
                <p className="mt-0.5 text-xs text-mist">
                  Automatické schválení {formatDeadline(order.reviewDueAt)}
                </p>
              ) : null}
            </div>
            <OrderControls order={order} layout="inline" />
          </div>
        ) : null}
      </section>

      <Dialog
        open={previewFile !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewFile(null);
        }}
      >
        <DialogContent className="sm:max-w-4xl border-white/[0.09] bg-void/95 p-3 sm:p-4">
          <DialogTitle className="sr-only">
            {previewFile?.name ?? "Náhled výstupu"}
          </DialogTitle>
          {previewFile ? (
            <div className="flex flex-col items-center gap-3 pt-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageSrc(previewFile.url)}
                alt={previewFile.name}
                className="max-h-[76dvh] w-auto max-w-full rounded-xl object-contain"
              />
              {isClientUnapproved ? (
                <p className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-panel px-3 py-1 text-xs text-mist">
                  <ShieldCheck className="size-3.5 text-cyan" aria-hidden />
                  Vodoznak zmizí po schválení výstupu.
                </p>
              ) : (
                <a
                  href={previewFile.url}
                  download={previewFile.name}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-mist transition-colors hover:text-cyan"
                >
                  Stáhnout originál ({formatBytes(previewFile.size)})
                  <Download className="size-3.5" aria-hidden />
                </a>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
