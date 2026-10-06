import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Blocker } from "react-router-dom";
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Notice } from "@/components/kova/Notice";
import { friendlyError } from "@/lib/errors";

/**
 * Our dialogs are opened from state, not a Radix Trigger, so Radix has nothing to return
 * focus to on close and drops it on <body>. Remember what had focus when the dialog opened
 * (layout effect: before Radix moves focus inside) and put it back on close.
 */
function useReturnFocus(open: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      opener.current = document.activeElement;
    }
  }, [open]);
  return useCallback((e: Event) => {
    const el = opener.current;
    opener.current = null;
    if (el?.isConnected) {
      e.preventDefault();
      el.focus();
    }
  }, []);
}

interface InfoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}

/** KOVA-styled shadcn Dialog. Footer is never sticky. */
export function InfoDialog({ open, onOpenChange, title, description, children, footer, wide }: InfoDialogProps) {
  const returnFocus = useReturnFocus(open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={wide ? "k-dialog k-dialog-wide" : "k-dialog"} showCloseButton={false} onCloseAutoFocus={returnFocus}>
        <DialogHeader className="k-dialog-head">
          <DialogTitle className="k-dialog-title">{title}</DialogTitle>
          {description
            ? <DialogDescription className="k-dialog-desc">{description}</DialogDescription>
            : <DialogDescription className="sr-only">{title}</DialogDescription>}
        </DialogHeader>
        <div className="k-dialog-body">{children}</div>
        {footer && <DialogFooter className="k-dialog-footer">{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  /** Specific wording, e.g. "Keep worker". Becomes "Back" while a reason is being typed. */
  cancelLabel: string;
  confirmLabel: string;
  busyLabel?: string;
  danger?: boolean;
  /** Ask for a reason (required for destructive actions). */
  reasonLabel?: string;
  /** Resolve to finish; throw to show the error and keep the dialog open. */
  onConfirm: (reason: string) => Promise<void>;
}

/** Confirmation dialog: cancel left, confirm right; stacks full-width on phones. */
export function ConfirmDialog({
  open, onOpenChange, title, children, cancelLabel, confirmLabel, busyLabel = "Saving…", danger, reasonLabel, onConfirm,
}: ConfirmProps) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reasonId = useId();
  const returnFocus = useReturnFocus(open);

  useEffect(() => {
    if (open) {
      setReason("");
      setError(null);
    }
  }, [open]);

  const missingReason = Boolean(reasonLabel) && reason.trim().length < 3;

  const confirm = async () => {
    if (busy || missingReason) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
      onOpenChange(false);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <AlertDialogContent className="k-dialog" onCloseAutoFocus={returnFocus}>
        <AlertDialogHeader className="k-dialog-head">
          <AlertDialogTitle className="k-dialog-title">{title}</AlertDialogTitle>
          <AlertDialogDescription asChild className="k-dialog-desc">
            <div>{children}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {reasonLabel && (
          <div className="k-field">
            <label className="k-label" htmlFor={reasonId}>{reasonLabel}</label>
            <textarea id={reasonId} className="k-textarea" value={reason} onChange={(e) => setReason(e.target.value)}
              maxLength={500} style={{ minHeight: 90 }} />
          </div>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <AlertDialogFooter className="k-dialog-footer">
          <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={() => onOpenChange(false)}>
            {reasonLabel && reason ? "Back" : cancelLabel}
          </button>
          <button type="button" className={`k-btn ${danger ? "k-btn-danger" : "k-btn-primary"}`}
            disabled={busy || missingReason} onClick={() => void confirm()}>
            {busy ? busyLabel : confirmLabel}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** "Leave without saving?" for a router blocker from useUnsavedChanges. */
export function LeaveGuard({ blocker }: { blocker: Blocker }) {
  return (
    <ConfirmDialog
      open={blocker.state === "blocked"}
      onOpenChange={(o) => { if (!o && blocker.state === "blocked") blocker.reset(); }}
      title="Leave without saving?"
      cancelLabel="Keep editing"
      confirmLabel="Leave without saving"
      danger
      onConfirm={async () => { blocker.proceed?.(); }}
    >
      Your changes on this page haven’t been saved.
    </ConfirmDialog>
  );
}
