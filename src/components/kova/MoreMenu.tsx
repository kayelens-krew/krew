import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";

export interface MoreItem { to: string; label: string; icon: LucideIcon; hint?: string }

/**
 * Less-used page actions behind one "More" button, so the main action stands alone.
 * Each item is a link with a short hint of what it does.
 */
export function MoreMenu({ items, label = "More" }: { items: MoreItem[]; label?: ReactNode }) {
  if (items.length === 0) return null;
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="k-btn k-btn-outline">{label}<ChevronDown size={16} aria-hidden="true" /></button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="k-menu" align="end" sideOffset={8}>
          {items.map(({ to, label: text, icon: Icon, hint }) => (
            <DropdownMenu.Item key={to} asChild>
              <Link to={to} className="k-menu-item">
                <Icon size={18} aria-hidden="true" />
                <span>{text}{hint && <span className="k-menu-hint">{hint}</span>}</span>
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
