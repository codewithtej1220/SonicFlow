import Image from "next/image";

import { quillStages } from "@/lib/quill";

export function Quill({ stage = 4, className = "" }: { stage?: number; className?: string }) {
  const { avatar } = quillStages[stage - 1] ?? quillStages[3];

  return (
    <Image
      src={`/sonicflow/quill/${avatar}.webp`}
      alt=""
      width={480}
      height={448}
      className={`block h-auto ${className}`}
      unoptimized
    />
  );
}
