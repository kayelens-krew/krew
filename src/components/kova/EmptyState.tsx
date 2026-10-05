import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface Props {
  icon: LucideIcon;
  title: string;
  /** One line of guidance. */
  children: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, children, action }: Props) {
  return (
    <div className="k-empty">
      <span className="k-empty-icon" aria-hidden="true"><Icon size={24} /></span>
      <h3 className="k-h3">{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
