"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import type { ReactNode } from "react";
import { Image as ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { isValidUrl } from "@/lib/utils/url";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type StaffImageHoverPreviewProps = {
  src?: string | null;
  alt: string;
  thumbClassName: string;
  previewClassName: string;
  sizes: string;
  previewSizes: string;
  fallback?: ReactNode;
};

export function StaffImageHoverPreview({
  src,
  alt,
  thumbClassName,
  previewClassName,
  sizes,
  previewSizes,
  fallback,
}: StaffImageHoverPreviewProps) {
  const hasImage = isValidUrl(src);

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            className={cn("relative shrink-0 overflow-hidden bg-card-light-border border-card-light-border", thumbClassName)}
          >
            {hasImage ? (
              <Image
                src={src!}
                alt={alt}
                fill
                className="object-cover"
                sizes={sizes}
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            ) : (
              <div
                className="flex h-full w-full items-center justify-center text-content-subtle"
                title="Chưa có ảnh"
              >
                {fallback ?? <ImageIcon className="h-5 w-5" />}
              </div>
            )}
          </div>
        </TooltipTrigger>
        {hasImage && (
          <TooltipContent
            side="right"
            sideOffset={10}
            className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-soft)]"
          >
            <div className={cn("relative overflow-hidden rounded-sm", previewClassName)}>
              <Image
                src={src!}
                alt={alt}
                fill
                className="object-cover"
                sizes={previewSizes}
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            </div>
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  );
}

type StaffCharacterMediaPreviewProps = {
  imageUrl?: string | null;
  alt: string;
};

export function StaffCharacterMediaPreview({
  imageUrl,
  alt,
}: StaffCharacterMediaPreviewProps) {
  const [imageBroken, setImageBroken] = useState(false);

  useEffect(() => {
    setImageBroken(false);
  }, [imageUrl]);

  return (
    <div
      className="w-fit rounded-sm border border-card-light-border bg-[var(--bg-elevated)] p-3"
    >
      <div
        className="relative h-44 w-[160px] overflow-hidden rounded-sm border border-card-light-border bg-card-light-border"
      >
        {isValidUrl(imageUrl) && !imageBroken ? (
          <Image
            src={imageUrl!}
            alt={alt}
            fill
            className="object-cover"
            sizes="160px"
            onError={() => setImageBroken(true)}
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <ImageIcon className="h-8 w-8 text-content-subtle" />
          </div>
        )}
      </div>
    </div>
  );
}
