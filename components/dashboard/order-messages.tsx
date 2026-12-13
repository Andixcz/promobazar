"use client";

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  Download,
  ImagePlus,
  Loader2,
  MessageSquare,
  SendHorizontal,
  X,
} from "lucide-react";

import { sendOrderMessage } from "@/app/dashboard/order-actions";
import { useChatTabActive } from "@/components/dashboard/order-workspace-tabs";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/ui/user-avatar";
import type { OrderMessageView } from "@/lib/orders/messages-server";
import { cn } from "@/lib/utils";

const GROUP_WINDOW_MS = 10 * 60 * 1000;
const MIN_INPUT_HEIGHT = 36;
const MAX_INPUT_HEIGHT = 144;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const POLL_ACTIVE_MS = 4000;
const POLL_IDLE_MS = 12000;
const POLL_IDLE_AFTER_MISSES = 5;

const optimisticTimeFormatter = new Intl.DateTimeFormat("cs-CZ", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

type LocalMessage = OrderMessageView & { pending?: boolean };

function authorInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function isGroupedWithPrevious(
  prev: LocalMessage | undefined,
  current: LocalMessage,
) {
  if (!prev) return false;
  if (prev.own !== current.own || prev.authorName !== current.authorName) {
    return false;
  }
  const delta = current.createdAtMs - prev.createdAtMs;
  return delta >= 0 && delta <= GROUP_WINDOW_MS;
}

const MessageRow = memo(function MessageRow({
  message,
  grouped,
  isFirst,
  initials,
  onPreviewImage,
}: {
  message: LocalMessage;
  grouped: boolean;
  isFirst: boolean;
  initials: string;
  onPreviewImage: (url: string) => void;
}) {
  const imageNode = message.imageUrl ? (
    <button
      type="button"
      onClick={() => onPreviewImage(message.imageUrl!)}
      aria-label="Zvětšit fotku"
      className="block overflow-hidden rounded-2xl border border-white/[0.08] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/50"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={message.imageUrl}
        alt="Příloha ve zprávě"
        loading="lazy"
        className="max-h-72 max-w-[min(100%,20rem)] object-cover"
      />
    </button>
  ) : null;

  if (message.own) {
    return (
      <article
        className={cn(
          "flex flex-col items-end",
          grouped ? "mt-1" : !isFirst && "mt-3.5",
          message.pending && "opacity-70",
        )}
      >
        {!grouped ? (
          <time
            dateTime={message.createdAtIso}
            className="mb-1 px-1 text-[11px] text-mist tabular-nums"
          >
            {message.createdAtLabel}
          </time>
        ) : null}
        <div className="flex min-w-0 max-w-[78%] flex-col items-end gap-1">
          {imageNode}
          {message.body ? (
            <p className="max-w-full whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl rounded-br-sm bg-cyan px-3.5 py-2 text-sm leading-relaxed font-medium text-void">
              {message.body}
            </p>
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <article
      className={cn(
        "flex items-end gap-2.5",
        grouped ? "mt-1" : !isFirst && "mt-3.5",
      )}
    >
      {grouped ? (
        <span className="w-7 shrink-0" aria-hidden />
      ) : (
        <UserAvatar
          initials={initials}
          className="mb-0.5 size-7 bg-none bg-white/[0.12] text-[10px] text-white"
        />
      )}
      <div className="flex min-w-0 max-w-[78%] flex-col items-start gap-1">
        {!grouped ? (
          <div className="flex max-w-full flex-wrap items-baseline gap-x-2 px-1">
            <span className="max-w-full truncate text-xs font-medium text-white">
              {message.authorName}
            </span>
            <time
              dateTime={message.createdAtIso}
              className="text-[11px] text-mist tabular-nums"
            >
              {message.createdAtLabel}
            </time>
          </div>
        ) : null}
        {imageNode}
        {message.body ? (
          <p className="max-w-full whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl rounded-bl-sm border border-white/[0.08] bg-panel px-3.5 py-2 text-sm leading-relaxed text-zinc-100">
            {message.body}
          </p>
        ) : null}
      </div>
    </article>
  );
});

const MessageList = memo(function MessageList({
  messages,
  onPreviewImage,
}: {
  messages: LocalMessage[];
  onPreviewImage: (url: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  const items = useMemo(
    () =>
      messages.map((message, index) => ({
        message,
        grouped: isGroupedWithPrevious(messages[index - 1], message),
        initials: authorInitials(message.authorName),
      })),
    [messages],
  );

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  return (
    <div
      ref={listRef}
      className="flex flex-1 flex-col overflow-y-auto py-2"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
    >
      {items.length === 0 ? (
        <div className="m-auto flex flex-col items-center px-4 text-center">
          <MessageSquare
            className="mb-3 size-9 shrink-0 text-cyan"
            strokeWidth={1.5}
            aria-hidden
          />
          <p className="font-display text-base font-semibold text-white">
            Zatím žádné zprávy
          </p>
        </div>
      ) : (
        <div className="space-y-0.5">
          {items.map((item, index) => (
            <MessageRow
              key={item.message.id}
              message={item.message}
              grouped={item.grouped}
              isFirst={index === 0}
              initials={item.initials}
              onPreviewImage={onPreviewImage}
            />
          ))}
        </div>
      )}
    </div>
  );
});

type PendingImage = {
  file: File;
  previewUrl: string;
};

const MessageComposer = memo(function MessageComposer({
  maxLength,
  onSend,
}: {
  maxLength: number;
  onSend: (text: string, image: PendingImage | null) => Promise<string | null>;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sendingRef = useRef(false);
  const [hasText, setHasText] = useState(false);
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncHeight = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    el.style.height = `${Math.min(
      Math.max(el.scrollHeight, MIN_INPUT_HEIGHT),
      MAX_INPUT_HEIGHT,
    )}px`;
  };

  const clearPendingImage = useCallback((revoke = true) => {
    setPendingImage((prev) => {
      if (prev && revoke) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const attachFile = useCallback((file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Vyber obrázek (JPG, PNG, WebP, GIF, AVIF nebo HEIC).");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Obrázek může mít nejvýš 8 MB.");
      return;
    }
    setError(null);
    const previewUrl = URL.createObjectURL(file);
    setPendingImage((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return { file, previewUrl };
    });
  }, []);

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    attachFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const imageItem = Array.from(event.clipboardData.items).find((item) =>
      item.type.startsWith("image/"),
    );
    if (!imageItem) return;
    const file = imageItem.getAsFile();
    if (file) {
      event.preventDefault();
      attachFile(file);
    }
  };

  const triggerSend = useCallback(async () => {
    const el = inputRef.current;
    if (!el || sendingRef.current) return;
    const raw = el.value.trim();
    const imageToSend = pendingImage;
    if (!raw && !imageToSend) return;

    sendingRef.current = true;
    setSending(true);
    setError(null);
    el.value = "";
    el.style.height = `${MIN_INPUT_HEIGHT}px`;
    setHasText(false);
    setPendingImage(null);
    if (fileInputRef.current) fileInputRef.current.value = "";

    const err = await onSend(raw, imageToSend);
    sendingRef.current = false;
    setSending(false);

    if (err) {
      setError(err);
      if (raw && inputRef.current && !inputRef.current.value) {
        inputRef.current.value = raw;
        syncHeight(inputRef.current);
        setHasText(true);
      }
      if (imageToSend) {
        setPendingImage(imageToSend);
      }
    } else if (imageToSend) {
      URL.revokeObjectURL(imageToSend.previewUrl);
    }
  }, [onSend, pendingImage]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void triggerSend();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void triggerSend();
    }
  };

  const canSend = !sending && (hasText || pendingImage !== null);

  return (
    <form className="shrink-0 pt-3" onSubmit={onSubmit}>
      {pendingImage ? (
        <div className="mb-2 flex items-center gap-2.5">
          <div className="relative inline-block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pendingImage.previewUrl}
              alt="Náhled fotky"
              className="size-16 rounded-lg border border-white/[0.1] object-cover"
            />
            <button
              type="button"
              onClick={() => clearPendingImage(true)}
              disabled={sending}
              aria-label="Odebrat fotku"
              className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border border-white/[0.16] bg-void text-white transition-colors hover:bg-danger"
            >
              <X className="size-3" aria-hidden />
            </button>
          </div>
          <span className="min-w-0 flex-1 truncate text-xs text-mist">
            {pendingImage.file.name}
          </span>
        </div>
      ) : null}

      <div className="flex items-end gap-2 rounded-xl border border-white/[0.09] bg-panel py-2 pr-2 pl-2 transition-colors focus-within:border-cyan/40">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif"
          onChange={onFileChange}
          className="sr-only"
          aria-hidden
          tabIndex={-1}
        />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          disabled={sending}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Přiložit fotku"
          className="shrink-0 text-mist hover:text-white"
        >
          <ImagePlus className="size-4" aria-hidden />
        </Button>

        <Textarea
          ref={inputRef}
          id="order-message-body"
          name="body"
          aria-label="Nová zpráva"
          maxLength={maxLength}
          rows={1}
          disabled={sending}
          placeholder="Napiš zprávu…"
          aria-invalid={error ? true : undefined}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onInput={(event) => {
            const el = event.currentTarget;
            syncHeight(el);
            const nextHasText = el.value.trim().length > 0;
            setHasText((prev) => (prev === nextHasText ? prev : nextHasText));
            if (error) setError(null);
          }}
          className="min-h-9 flex-1 border-0 bg-transparent px-0 py-2 leading-5 shadow-none focus:border-0 focus:bg-transparent focus:shadow-none focus-visible:border-0 focus-visible:bg-transparent focus-visible:shadow-none"
        />
        <Button
          type="submit"
          size="icon"
          disabled={!canSend}
          aria-label={sending ? "Odesílám zprávu" : "Odeslat zprávu"}
          className="shrink-0"
        >
          {sending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <SendHorizontal className="size-4" aria-hidden />
          )}
        </Button>
      </div>
      {error ? (
        <p className="mt-2 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
});

export function OrderMessages({
  orderId,
  messages: initialMessages,
  currentUserName,
  maxLength,
}: {
  orderId: string;
  messages: OrderMessageView[];
  currentUserName: string;
  maxLength: number;
}) {
  const isTabActive = useChatTabActive();
  const [messages, setMessages] = useState<LocalMessage[]>(initialMessages);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const lastServerIdRef = useRef<string | null>(
    initialMessages.length > 0
      ? initialMessages[initialMessages.length - 1].id
      : null,
  );
  const missesRef = useRef(0);

  useEffect(() => {
    if (!isTabActive) return;

    let timerId: ReturnType<typeof setTimeout> | null = null;
    let controller: AbortController | null = null;
    let disposed = false;

    const schedule = () => {
      if (disposed || document.visibilityState !== "visible") return;
      const delay =
        missesRef.current >= POLL_IDLE_AFTER_MISSES
          ? POLL_IDLE_MS
          : POLL_ACTIVE_MS;
      timerId = setTimeout(() => void poll(), delay);
    };

    const poll = async () => {
      if (disposed || document.visibilityState !== "visible") return;
      controller?.abort();
      controller = new AbortController();

      try {
        const query = lastServerIdRef.current
          ? `?afterId=${encodeURIComponent(lastServerIdRef.current)}`
          : "";
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderId)}/messages${query}`,
          { signal: controller.signal, cache: "no-store" },
        );

        if (res.status === 204) {
          missesRef.current += 1;
        } else if (res.ok) {
          const data = (await res.json()) as { messages?: OrderMessageView[] };
          const incoming = data.messages;
          if (incoming && incoming.length > 0) {
            missesRef.current = 0;
            lastServerIdRef.current = incoming[incoming.length - 1].id;
            setMessages((prev) => {
              const seen = new Set(prev.map((m) => m.id));
              const fresh = incoming.filter((m) => !seen.has(m.id));
              return fresh.length > 0 ? [...prev, ...fresh] : prev;
            });
          } else {
            missesRef.current += 1;
          }
        }
      } catch {
        // Ignoruj zrušený request nebo dočasný výpadek sítě; další tick to zkusí znovu.
      } finally {
        schedule();
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (timerId) clearTimeout(timerId);
        missesRef.current = 0;
        void poll();
      } else {
        if (timerId) clearTimeout(timerId);
        controller?.abort();
      }
    };

    missesRef.current = 0;
    void poll();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      disposed = true;
      if (timerId) clearTimeout(timerId);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [orderId, isTabActive]);

  const handleSend = useCallback(
    async (text: string, image: PendingImage | null): Promise<string | null> => {
      const now = new Date();
      const tempId = `optimistic-${now.getTime()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      const optimistic: LocalMessage = {
        id: tempId,
        body: text,
        imageUrl: image?.previewUrl ?? null,
        authorName: currentUserName,
        createdAtLabel: optimisticTimeFormatter.format(now),
        createdAtIso: now.toISOString(),
        createdAtMs: now.getTime(),
        own: true,
        pending: true,
      };

      missesRef.current = 0;
      setMessages((prev) => [...prev, optimistic]);

      let uploadedImageUrl: string | null = null;
      if (image) {
        try {
          const form = new FormData();
          form.set("file", image.file);
          const res = await fetch(
            `/api/orders/${encodeURIComponent(orderId)}/messages/image`,
            { method: "POST", body: form },
          );
          const data = (await res.json().catch(() => null)) as {
            imageUrl?: string;
            error?: string;
          } | null;
          if (!res.ok || !data?.imageUrl) {
            setMessages((prev) => prev.filter((item) => item.id !== tempId));
            return data?.error ?? "Nahrání obrázku selhalo.";
          }
          uploadedImageUrl = data.imageUrl;
        } catch {
          setMessages((prev) => prev.filter((item) => item.id !== tempId));
          return "Nahrání obrázku selhalo.";
        }
      }

      const result = await sendOrderMessage(orderId, text, uploadedImageUrl);
      if (!result.ok) {
        setMessages((prev) => prev.filter((item) => item.id !== tempId));
        return result.error;
      }

      lastServerIdRef.current = result.message.id;

      setMessages((prev) => {
        const replaced = prev.map((item) =>
          item.id === tempId ? result.message : item,
        );
        const seen = new Set<string>();
        return replaced.filter((item) => {
          if (seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        });
      });
      return null;
    },
    [orderId, currentUserName],
  );

  return (
    <div className="flex h-[calc(100dvh-16.5rem)] min-h-[22rem] flex-col">
      <MessageList messages={messages} onPreviewImage={setPreviewImageUrl} />
      <MessageComposer maxLength={maxLength} onSend={handleSend} />

      <Dialog
        open={previewImageUrl !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewImageUrl(null);
        }}
      >
        <DialogContent className="sm:max-w-4xl border-white/[0.09] bg-void/95 p-3 sm:p-4">
          <DialogTitle className="sr-only">Náhled fotky</DialogTitle>
          {previewImageUrl ? (
            <div className="flex flex-col items-center gap-3 pt-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewImageUrl}
                alt="Náhled fotky"
                className="max-h-[78dvh] w-auto max-w-full rounded-xl object-contain"
              />
              <a
                href={previewImageUrl}
                download
                className="inline-flex items-center gap-1.5 text-xs font-medium text-mist transition-colors hover:text-cyan"
              >
                Stáhnout fotku
                <Download className="size-3.5" aria-hidden />
              </a>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
