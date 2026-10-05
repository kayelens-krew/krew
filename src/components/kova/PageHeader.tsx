import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

interface Props {
  eyebrow: string;
  /** Title without the trailing period; the blue period is added. */
  title: string;
  description?: string;
  actions?: ReactNode;
  /** Show the ghost "← Back" button. Omit on Home. */
  back?: boolean | string;
}

export function PageHeader({ eyebrow, title, description, actions, back }: Props) {
  const navigate = useNavigate();
  return (
    <header className="k-page-header">
      <div>
        {back && (
          <button
            type="button"
            className="k-btn k-btn-ghost k-back"
            onClick={() => (typeof back === "string" ? navigate(back) : navigate(-1))}
          >
            ← Back
          </button>
        )}
        <p className="k-eyebrow">{eyebrow}</p>
        <h1 className="k-h1">
          {title}
          <span className="title-dot" aria-hidden="true">.</span>
        </h1>
        {description && <p className="k-description">{description}</p>}
      </div>
      {actions && <div className="k-page-actions">{actions}</div>}
    </header>
  );
}
