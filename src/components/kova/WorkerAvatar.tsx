/** A worker's photo, or their initial on a tinted circle when there's none. Decorative next to the name. */
export function WorkerAvatar({ name, url, size = 40, label }: {
  name: string; url?: string | null; size?: number;
  /** Give a label only when the avatar stands alone (not beside the name). */
  label?: string;
}) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
  return url ? (
    <img className="k-avatar" src={url} alt={label ?? ""} style={style} loading="lazy" decoding="async" />
  ) : (
    <span className="k-avatar k-avatar-empty" style={style} role={label ? "img" : undefined}
      aria-label={label} aria-hidden={label ? undefined : true}>
      {initial}
    </span>
  );
}
