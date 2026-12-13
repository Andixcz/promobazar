"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ChangeEvent } from "react";
import {
  CalendarPlus,
  Check,
  FileText,
  Loader2,
  Paperclip,
  RotateCcw,
  Send,
  X,
} from "lucide-react";

import {
  acceptMarketplaceOrder,
  approveMarketplaceOrder,
  deliverMarketplaceOrder,
  extendMarketplaceOrderDeadline,
  payPendingOrder,
  rejectMarketplaceOrder,
  requestMarketplaceRevision,
} from "@/app/dashboard/order-actions";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import type { DashboardOrderListItem } from "@/lib/dashboard/orders-server";
import { formatDeadline } from "@/lib/dashboard/order-view";
import type { OrderDeliverableAttachment } from "@/lib/db/schema";

const NOTE_MAX_LENGTH = 2500;
const MAX_DELIVERABLE_FILES = 10;

const DELIVERY_QUICK_RESPONSES = [
  {
    label: "Výstup je hotový",
    text: "Ahoj! Posílám hotový výstup podle zadání. Dej vědět, jestli je všechno v pořádku nebo chceš něco doladit.",
  },
  {
    label: "Úpravy zapracovány",
    text: "Ahoj! Zapracoval jsem všechny požadované úpravy a posílám novou verzi ke kontrole.",
  },
  {
    label: "Díky za spolupráci",
    text: "Díky moc za objednávku! Níže najdeš kompletní výstup ke schválení.",
  },
];

const REVISION_QUICK_CHIPS = [
  "Upravit střih / tempo",
  "Změnit text / titulky",
  "Doladit barvy / zvuk",
  "Přidat / změnit záběr",
];

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type ActiveDialog =
  | "deliver"
  | "approve"
  | "revision"
  | "reject"
  | "extend"
  | null;

export function OrderControls({
  order,
  layout = "inline",
}: {
  order: DashboardOrderListItem;
  layout?: "inline" | "stacked";
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<ActiveDialog>(null);
  const [deliverableUrl, setDeliverableUrl] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [attachments, setAttachments] = useState<OrderDeliverableAttachment[]>(
    [],
  );
  const [revisionFeedback, setRevisionFeedback] = useState("");

  function openDialog(next: ActiveDialog) {
    setError(null);
    if (next === "deliver") {
      setDeliverableUrl("");
      setAttachments([]);
      setDeliveryNote("");
    }
    if (next === "revision") {
      setRevisionFeedback("");
    }
    setDialog(next);
  }

  function run(
    action: () => Promise<{ ok: boolean; error?: string; url?: string }>,
    closeOnSuccess = true,
  ) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? "Akce se nepovedla.");
        router.refresh();
        return;
      }
      if (closeOnSuccess) {
        setDialog(null);
      }
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      router.refresh();
    });
  }

  async function onFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    if (attachments.length + files.length > MAX_DELIVERABLE_FILES) {
      setError(`Můžeš přiložit nejvýš ${MAX_DELIVERABLE_FILES} souborů.`);
      return;
    }

    setError(null);
    setUploading(true);
    try {
      const uploaded: OrderDeliverableAttachment[] = [];
      for (const file of files) {
        const form = new FormData();
        form.set("file", file);
        const res = await fetch(
          `/api/orders/${encodeURIComponent(order.id)}/deliverables`,
          { method: "POST", body: form },
        );
        const data = (await res.json().catch(() => null)) as {
          attachment?: OrderDeliverableAttachment;
          error?: string;
        } | null;
        if (!res.ok || !data?.attachment) {
          setError(data?.error ?? `Soubor ${file.name} se nepodařilo nahrát.`);
          break;
        }
        uploaded.push(data.attachment);
      }
      if (uploaded.length > 0) {
        setAttachments((prev) => [...prev, ...uploaded]);
      }
    } catch {
      setError("Nahrání souboru selhalo.");
    } finally {
      setUploading(false);
    }
  }

  const creator = order.viewerRole === "creator";
  const canRevise = order.revisionCount < order.revisionsAllowed;
  const remainingRevisions = Math.max(
    0,
    order.revisionsAllowed - order.revisionCount,
  );
  const isRevision = order.status === "revision_requested";

  const canDeliver =
    creator && (order.status === "in_progress" || isRevision);
  const canExtendDay =
    canDeliver && !order.extraDayUsed && Boolean(order.deliveryDueAt);
  const extendedDeadlineLabel = order.deliveryDueAt
    ? formatDeadline(new Date(order.deliveryDueAt.getTime() + 24 * 60 * 60 * 1000))
    : null;

  const hasAction =
    canDeliver ||
    (creator && order.status === "awaiting_acceptance") ||
    (!creator &&
      (order.status === "pending_payment" || order.status === "delivered"));
  if (!hasAction && !error) return null;

  const stacked = layout === "stacked";
  const canSubmitDelivery =
    !pending &&
    !uploading &&
    (deliverableUrl.trim().length > 0 || attachments.length > 0);

  return (
    <>
      <div
        className={
          stacked
            ? "flex flex-col items-stretch gap-2"
            : "flex flex-wrap items-center gap-2"
        }
      >
        {canDeliver ? (
          <div className={stacked ? "flex flex-col gap-2" : "flex flex-wrap gap-2"}>
            <Button
              type="button"
              size="sm"
              disabled={pending}
              className={stacked ? "w-full" : undefined}
              onClick={() => openDialog("deliver")}
            >
              <Send className="size-3.5" aria-hidden />
              {isRevision ? "Odevzdat upravenou verzi" : "Odevzdat výstup"}
            </Button>
            {canExtendDay ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                className={stacked ? "w-full" : undefined}
                onClick={() => openDialog("extend")}
              >
                <CalendarPlus className="size-3.5" aria-hidden />
                Potřebuji extra den
              </Button>
            ) : null}
          </div>
        ) : null}

        {creator && order.status === "awaiting_acceptance" ? (
          <div className={stacked ? "flex flex-col gap-2" : "flex gap-2"}>
            <Button
              type="button"
              size="sm"
              disabled={pending}
              className={stacked ? "w-full" : undefined}
              onClick={() => run(() => acceptMarketplaceOrder(order.id))}
            >
              Přijmout
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              className={stacked ? "w-full" : undefined}
              onClick={() => openDialog("reject")}
            >
              Odmítnout
            </Button>
          </div>
        ) : null}

        {!creator && order.status === "pending_payment" ? (
          <Button
            type="button"
            size="sm"
            disabled={pending}
            className={stacked ? "w-full" : undefined}
            onClick={() => run(() => payPendingOrder(order.id))}
          >
            Zaplatit
          </Button>
        ) : null}

        {!creator && order.status === "delivered" ? (
          <div
            className={
              stacked ? "flex flex-col gap-2" : "flex flex-wrap gap-2"
            }
          >
            <Button
              type="button"
              size="sm"
              disabled={pending}
              className={stacked ? "w-full" : undefined}
              onClick={() => openDialog("approve")}
            >
              <Check className="size-3.5" aria-hidden />
              Ano, schválit výstup
            </Button>
            {canRevise ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                className={stacked ? "w-full" : undefined}
                onClick={() => openDialog("revision")}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Požádat o úpravu
              </Button>
            ) : null}
          </div>
        ) : null}

        {error && dialog === null ? (
          <p className="text-xs text-error-soft" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <Modal
        open={dialog === "deliver"}
        onOpenChange={(open) => {
          if (!open && !pending && !uploading) setDialog(null);
        }}
        title={isRevision ? "Odevzdat upravenou verzi" : "Odevzdat výstup"}
        description={`Výstup #${order.revisionCount + 1} pro ${order.clientName}`}
        contentClassName="sm:max-w-2xl sm:p-7"
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(() =>
              deliverMarketplaceOrder(
                order.id,
                deliverableUrl,
                deliveryNote,
                attachments,
              ),
            );
          }}
        >
          <div className="space-y-2">
            <p className="text-xs font-medium text-mist">Rychlé odpovědi</p>
            <div className="flex flex-wrap gap-1.5">
              {DELIVERY_QUICK_RESPONSES.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={pending}
                  onClick={() => setDeliveryNote(chip.text)}
                  className="rounded-lg border border-white/[0.1] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-cyan/35 hover:bg-cyan/10 hover:text-white"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.09] bg-void/60 p-3 focus-within:border-cyan/40">
            <Textarea
              id={`deliver-note-${order.id}`}
              aria-label="Popis odevzdání"
              rows={5}
              maxLength={NOTE_MAX_LENGTH}
              disabled={pending}
              value={deliveryNote}
              onChange={(event) => setDeliveryNote(event.target.value)}
              placeholder="Popiš detailně svůj výstup nebo zapracované změny…"
              className="min-h-[120px] border-0 bg-transparent p-0 shadow-none focus:border-0 focus:bg-transparent focus:shadow-none focus-visible:border-0 focus-visible:bg-transparent focus-visible:shadow-none"
            />
            <div className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-2 text-[11px] text-mist tabular-nums">
              <span>
                {attachments.length > 0
                  ? `${attachments.length} ${
                      attachments.length === 1
                        ? "příloha"
                        : attachments.length < 5
                          ? "přílohy"
                          : "příloh"
                    }`
                  : "Bez přiložených souborů"}
              </span>
              <span>
                {deliveryNote.length} / {NOTE_MAX_LENGTH}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,application/pdf,application/zip"
              onChange={onFilesSelected}
              className="sr-only"
              aria-hidden
              tabIndex={-1}
            />
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={
                  pending ||
                  uploading ||
                  attachments.length >= MAX_DELIVERABLE_FILES
                }
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Paperclip className="size-3.5" aria-hidden />
                )}
                {uploading ? "Nahrávám…" : "Nahrát soubory"}
              </Button>
              <span className="text-xs text-mist">
                JPG, PNG, MP4, MOV, PDF, ZIP (max 100 MB)
              </span>
            </div>

            {attachments.length > 0 ? (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {attachments.map((file) => {
                  const isImg = file.contentType.startsWith("image/");
                  return (
                    <li
                      key={file.url}
                      className="flex items-center gap-2.5 rounded-lg border border-white/[0.08] bg-white/[0.03] p-2"
                    >
                      {isImg ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={file.url}
                          alt={file.name}
                          className="size-10 shrink-0 rounded-md object-cover"
                        />
                      ) : (
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-void text-cyan">
                          <FileText className="size-4" aria-hidden />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-white">
                          {file.name}
                        </p>
                        <p className="text-[11px] text-mist tabular-nums">
                          {formatBytes(file.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={pending}
                        aria-label={`Odebrat ${file.name}`}
                        onClick={() =>
                          setAttachments((prev) =>
                            prev.filter((item) => item.url !== file.url),
                          )
                        }
                        className="rounded-md p-1 text-mist transition-colors hover:bg-white/[0.08] hover:text-white"
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>

          <FormField
            label="Externí odkaz (volitelné)"
            htmlFor={`deliver-url-${order.id}`}
          >
            <Input
              id={`deliver-url-${order.id}`}
              type="url"
              disabled={pending}
              value={deliverableUrl}
              onChange={(event) => setDeliverableUrl(event.target.value)}
              placeholder="https://drive.google.com/…"
            />
          </FormField>

          {error ? (
            <p className="text-xs text-error-soft" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2.5 border-t border-white/[0.06] pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              disabled={pending || uploading}
              onClick={() => setDialog(null)}
            >
              Zrušit
            </Button>
            <Button
              type="submit"
              disabled={!canSubmitDelivery}
              className="px-5"
            >
              {pending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Send className="size-4" aria-hidden />
              )}
              {pending ? "Odevzdávám…" : "Odevzdat výstup"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={dialog === "approve"}
        onOpenChange={(open) => {
          if (!open && !pending) setDialog(null);
        }}
        title="Schválit finální výstup"
        description="Po schválení se zakázka označí jako dokončená a platba se uvolní tvůrci. Další úpravy v rámci této objednávky už nepůjdou zadat."
        contentClassName="max-w-md"
        footer={
          <div className="flex w-full flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => setDialog(null)}
            >
              Zrušit
            </Button>
            <Button
              type="button"
              disabled={pending}
              className="px-5"
              onClick={() => run(() => approveMarketplaceOrder(order.id))}
            >
              {pending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Check className="size-4" aria-hidden />
              )}
              {pending ? "Schvaluji…" : "Schválit finální výstup"}
            </Button>
          </div>
        }
      >
        {error ? (
          <p className="text-xs text-error-soft" role="alert">
            {error}
          </p>
        ) : null}
      </Modal>

      <Modal
        open={dialog === "revision"}
        onOpenChange={(open) => {
          if (!open && !pending) setDialog(null);
        }}
        title="Požádat o úpravu"
        description={`Úprava ${order.revisionCount + 1} z ${order.revisionsAllowed} (zbývá ${remainingRevisions}).`}
        contentClassName="sm:max-w-xl sm:p-7"
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => requestMarketplaceRevision(order.id, revisionFeedback));
          }}
        >
          <div className="flex flex-wrap gap-1.5">
            {REVISION_QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={pending}
                onClick={() =>
                  setRevisionFeedback((prev) =>
                    prev.trim() ? `${prev.trim()}\n- ${chip}: ` : `- ${chip}: `,
                  )
                }
                className="rounded-lg border border-white/[0.1] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-cyan/35 hover:bg-cyan/10 hover:text-white"
              >
                + {chip}
              </button>
            ))}
          </div>

          <FormField
            label="Co potřebuješ upravit"
            htmlFor={`revision-note-${order.id}`}
            required
            hint={`${revisionFeedback.length} / ${NOTE_MAX_LENGTH}`}
          >
            <Textarea
              id={`revision-note-${order.id}`}
              rows={4}
              required
              maxLength={NOTE_MAX_LENGTH}
              disabled={pending}
              value={revisionFeedback}
              onChange={(event) => setRevisionFeedback(event.target.value)}
              placeholder="Popiš konkrétně, co má tvůrce změnit…"
            />
          </FormField>

          {error ? (
            <p className="text-xs text-error-soft" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2.5 border-t border-white/[0.06] pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => setDialog(null)}
            >
              Zrušit
            </Button>
            <Button
              type="submit"
              disabled={pending || revisionFeedback.trim().length === 0}
              className="px-5"
            >
              {pending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <RotateCcw className="size-4" aria-hidden />
              )}
              {pending ? "Odesílám…" : "Odeslat požadavek na úpravu"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={dialog === "extend"}
        onOpenChange={(open) => {
          if (!open && !pending) setDialog(null);
        }}
        title="Prodloužit termín o 24 hodin"
        description={
          extendedDeadlineLabel
            ? `Nový termín odevzdání bude ${extendedDeadlineLabel}. Tuto možnost můžeš u každé zakázky využít jen jednou.`
            : "Termín odevzdání se posune o 24 hodin. Tuto možnost můžeš u každé zakázky využít jen jednou."
        }
        contentClassName="max-w-md"
        footer={
          <div className="flex w-full flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => setDialog(null)}
            >
              Zrušit
            </Button>
            <Button
              type="button"
              disabled={pending}
              className="px-5"
              onClick={() => run(() => extendMarketplaceOrderDeadline(order.id))}
            >
              {pending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <CalendarPlus className="size-4" aria-hidden />
              )}
              {pending ? "Prodlužuji…" : "Prodloužit o 24 hodin"}
            </Button>
          </div>
        }
      >
        {error ? (
          <p className="text-xs text-error-soft" role="alert">
            {error}
          </p>
        ) : null}
      </Modal>

      <Modal
        open={dialog === "reject"}
        onOpenChange={(open) => {
          if (!open && !pending) setDialog(null);
        }}
        title="Odmítnout zakázku"
        description="Objednávka se zruší a zaplacená částka se vrátí zákazníkovi."
        contentClassName="max-w-md"
        footer={
          <div className="flex w-full flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => setDialog(null)}
            >
              Zrušit
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              className="px-5"
              onClick={() => run(() => rejectMarketplaceOrder(order.id))}
            >
              {pending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : null}
              {pending ? "Odmítám…" : "Odmítnout a vrátit platbu"}
            </Button>
          </div>
        }
      >
        {error ? (
          <p className="text-xs text-error-soft" role="alert">
            {error}
          </p>
        ) : null}
      </Modal>
    </>
  );
}
