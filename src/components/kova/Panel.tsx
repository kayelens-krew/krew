import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface Props {
  icon?: LucideIcon;
  title: string;
  count?: number | string;
  tools?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** Wrap children in padded body. Tables usually pass false. */
  padded?: boolean;
}

export function Panel({ icon: Icon, title, count, tools, footer, children, padded = true }: Props) {
  return (
    <section className="k-panel" aria-label={title}>
      <div className="k-panel-toolbar">
        {Icon && <Icon size={20} aria-hidden="true" />}
        <h2 className="k-h2">{title}</h2>
        {count !== undefined && <span className="k-chip">{count}</span>}
        {tools && <div className="k-panel-tools">{tools}</div>}
      </div>
      {padded ? <div className="k-panel-body">{children}</div> : children}
      {footer && <div className="k-panel-footer">{footer}</div>}
    </section>
  );
}
