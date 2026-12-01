import Image from "next/image";
import { cn } from "@/lib/utils";

interface BrandMarkProps {
  className?: string;
}

/**
 * TechSphere platform logo mark.
 */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <Image
      src="/images/techsphere-logo.jpg"
      alt=""
      width={72}
      height={72}
      aria-hidden="true"
      className={cn("size-8 shrink-0 rounded-md object-cover", className)}
    />
  );
}
