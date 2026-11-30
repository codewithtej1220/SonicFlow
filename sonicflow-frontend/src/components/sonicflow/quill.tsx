import Image from "next/image";

import { quillStages } from "@/lib/quill";

export function Quill({ stage = 4, className = "", alt = "" }: { stage?: number; className?: string; alt?: string }) {
  const { avatar } = quillStages[stage - 1] ?? quillStages[3];

  return (
    <Image
      src={`/sonicflow/quill/${avatar}.webp`}
      alt={alt}
      width={480}
      height={448}
      className={`sf-quill-float block h-auto ${className}`}
      unoptimized
    />
  );
}
