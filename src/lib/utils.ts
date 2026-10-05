import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** shadcn/ui helper. Generated components in src/components/ui import this. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
