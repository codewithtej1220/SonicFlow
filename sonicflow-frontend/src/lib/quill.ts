export const quillStages = [
  { name: "Curled up", runs: 0, avatar: "curled-up" },
  { name: "Hatchling", runs: 1, avatar: "hatchling" },
  { name: "Explorer", runs: 3, avatar: "explorer" },
  { name: "Speaker", runs: 5, avatar: "speaker" },
  { name: "Stage-ready", runs: 10, avatar: "stage-ready" },
] as const;

export function quillGrowth(runs: number) {
  const index = Math.max(0, quillStages.findLastIndex((entry) => entry.runs <= runs));
  return { stage: index + 1, current: quillStages[index], next: quillStages[index + 1] };
}
