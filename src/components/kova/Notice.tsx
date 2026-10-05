import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";

type Tone = "info" | "success" | "warning" | "error";

const icons = { info: Info, success: CheckCircle2, warning: TriangleAlert, error: AlertCircle };

/** Success notices auto-dismiss after this delay (paused while hovered or focused). */
export const SUCCESS_DISMISS_MS = 8000;

interface Props {
  tone?: Tone;
  children: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
}

/** Inline notice. No toasts in this product. */
export function Notice({ tone = "info", children, action, onDismiss }: Props) {
  const Icon = icons[tone];
  const [paused, setPaused] = useState(false);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    if (tone !== "success" || paused || !dismissRef.current) return;
    const t = window.setTimeout(() => dismissRef.current?.(), SUCCESS_DISMISS_MS);
    return () => window.clearTimeout(t);
  }, [tone, paused]);

  return (
    <div
      className={`k-notice k-notice-${tone}`}
      role={tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon size={18} aria-hidden="true" />
      <div>{children}</div>
      {action && <div className="k-notice-action">{action}</div>}
    </div>
  );
}
