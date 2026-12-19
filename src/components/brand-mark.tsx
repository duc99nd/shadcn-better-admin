import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

interface BrandMarkProps {
  compact?: boolean;
  className?: string;
}

export function BrandMark({ compact = false, className }: BrandMarkProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <ShieldCheck className="h-4 w-4 stroke-[2.25]" />
      </span>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-[13.5px] font-semibold tracking-[-0.02em] text-foreground">
            shadcn-better-admin
          </span>
          <span className="mt-0.5 font-mono text-[10px] tracking-[0.06em] text-muted-foreground uppercase">
            Control Plane
          </span>
        </div>
      )}
    </div>
  );
}
