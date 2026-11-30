"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2Icon, PlayIcon, RefreshCwIcon } from "lucide-react";

interface AIImprovementDemoProps {
  transcript: string;
  issues: Array<{
    category: string;
    message: string;
    severity: string;
  }>;
  scores: {
    clarity: number;
    confidence: number;
    engagement: number;
  };
}

interface ImprovementSuggestion {
  category: string;
  original: string;
  improved: string;
  explanation: string;
}

export function AIImprovementDemo({ transcript, issues, scores }: AIImprovementDemoProps) {
  const [suggestions, setSuggestions] = useState<ImprovementSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Generate improvement suggestions based on transcript and issues
  useEffect(() => {
    if (transcript && issues.length > 0) {
      generateSuggestions();
    }
  }, [transcript, issues]);

  const generateSuggestions = () => {
    // Analyze issues and create improvement suggestions
    const improvementMap: ImprovementSuggestion[] = [];

    // Extract key issues
    const fillerWords = issues.filter(i => i.category === "filler_word");
    const paceIssues = issues.filter(i => i.category === "pace");
    const clarityIssues = issues.filter(i => i.category === "clarity");

    // Generate suggestions based on actual issues
    if (fillerWords.length > 0) {
      const sample = transcript.split('.')[0] || transcript.substring(0, 100);
      improvementMap.push({
        category: "Remove Filler Words",
        original: sample,
        improved: sample.replace(/\b(um|uh|like|you know|actually)\b/gi, '').replace(/\s+/g, ' ').trim(),
        explanation: `Eliminate ${fillerWords.length} filler words to sound more confident and professional. Pause briefly instead of saying "um" or "uh".`
      });
    }

    if (scores.confidence < 70) {
      improvementMap.push({
        category: "Increase Confidence",
        original: "I think maybe we could try...",
        improved: "We will implement...",
        explanation: "Use decisive language. Replace tentative phrases like 'I think' or 'maybe' with assertive statements."
      });
    }

    if (scores.clarity < 80) {
      improvementMap.push({
        category: "Improve Clarity",
        original: "So, um, what I'm trying to say is that...",
        improved: "The key point is...",
        explanation: "Get to the point directly. Use clear, concise language without meandering introductions."
      });
    }

    if (paceIssues.length > 0) {
      improvementMap.push({
        category: "Pace & Rhythm",
        original: "Fast speaking without pauses makes it hard to follow",
        improved: "Speaking at a measured pace. [PAUSE] Allows listeners to absorb information.",
        explanation: "Maintain 120-150 words per minute. Use strategic pauses to emphasize key points."
      });
    }

    // Body language suggestions
    improvementMap.push({
      category: "Body Language",
      original: "Looking down or away from audience",
      improved: "Maintain eye contact. Use open gestures. Stand tall with shoulders back.",
      explanation: "Non-verbal communication conveys confidence. Make eye contact 70% of the time, use hand gestures to emphasize points."
    });

    setSuggestions(improvementMap);
  };

  const handlePlayDemo = () => {
    setIsPlaying(true);
    setActiveIndex(0);

    // Auto-advance through suggestions
    const interval = setInterval(() => {
      setActiveIndex(prev => {
        if (prev >= suggestions.length - 1) {
          clearInterval(interval);
          setIsPlaying(false);
          return 0;
        }
        return prev + 1;
      });
    }, 5000); // 5 seconds per suggestion
  };

  if (!transcript || issues.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>AI Improvement Demonstration</CardTitle>
          <p className="text-sm text-slate-dim">
            Complete a session to see AI-generated improvement suggestions
          </p>
        </CardHeader>
        <CardContent>
          <div className="flex h-48 items-center justify-center rounded-lg bg-ink-raised text-slate-dim">
            <p>No data available yet</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>AI Improvement Coach</CardTitle>
            <p className="text-sm text-slate-dim">
              Learn from AI-generated examples showing enhanced delivery
            </p>
          </div>
          <Button
            onClick={handlePlayDemo}
            disabled={loading || isPlaying}
            size="sm"
            className="gap-2"
          >
            {isPlaying ? (
              <>
                <Loader2Icon className="h-4 w-4 animate-spin" />
                Playing...
              </>
            ) : (
              <>
                <PlayIcon className="h-4 w-4" />
                Demo
              </>
            )}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {suggestions.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <Loader2Icon className="h-8 w-8 animate-spin text-signal" />
          </div>
        ) : (
          <>
            {/* Avatar presentation area */}
            <div className="relative overflow-hidden rounded-lg border border-ink-line bg-gradient-to-br from-ink-raised to-ink p-8">
              {/* Animated avatar placeholder */}
              <div className="mb-6 flex justify-center">
                <div className={`relative h-32 w-32 rounded-full bg-gradient-to-br from-signal/20 to-pulse/20 p-1 transition-transform duration-500 ${isPlaying && activeIndex >= 0 ? 'scale-110' : 'scale-100'}`}>
                  <div className="flex h-full w-full items-center justify-center rounded-full bg-ink">
                    <div className="text-6xl">
                      {isPlaying ? '🎯' : '🤖'}
                    </div>
                  </div>
                  {/* Pulse effect when speaking */}
                  {isPlaying && (
                    <div className="absolute inset-0 animate-ping rounded-full bg-signal/30" />
                  )}
                </div>
              </div>

              {/* Active suggestion display */}
              {suggestions[activeIndex] && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4">
                  <div className="text-center">
                    <h3 className="font-semibold text-signal mb-2">
                      {suggestions[activeIndex].category}
                    </h3>
                    <p className="text-sm text-slate-dim">
                      {suggestions[activeIndex].explanation}
                    </p>
                  </div>

                  {/* Before & After comparison */}
                  <div className="grid gap-4 md:grid-cols-2">
                    {/* Original */}
                    <div className="rounded-lg border border-flag/30 bg-flag/5 p-4">
                      <p className="mb-2 text-xs font-medium text-flag uppercase tracking-wider">
                        ❌ Before
                      </p>
                      <p className="text-sm text-paper/80 line-through">
                        {suggestions[activeIndex].original}
                      </p>
                    </div>

                    {/* Improved */}
                    <div className="rounded-lg border border-signal/30 bg-signal/5 p-4">
                      <p className="mb-2 text-xs font-medium text-signal uppercase tracking-wider">
                        ✓ Improved
                      </p>
                      <p className="text-sm font-medium text-paper">
                        {suggestions[activeIndex].improved}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Progress dots */}
            <div className="flex justify-center gap-2">
              {suggestions.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveIndex(idx)}
                  className={`h-2 w-2 rounded-full transition-all ${
                    idx === activeIndex
                      ? 'w-8 bg-signal'
                      : idx < activeIndex
                      ? 'bg-signal/50'
                      : 'bg-slate-dim/30'
                  }`}
                  aria-label={`Go to suggestion ${idx + 1}`}
                />
              ))}
            </div>

            {/* All suggestions list */}
            <div className="space-y-2">
              <h4 className="text-sm font-medium text-paper">All Improvements:</h4>
              {suggestions.map((suggestion, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveIndex(idx)}
                  className={`w-full text-left rounded-lg border p-3 transition-colors ${
                    idx === activeIndex
                      ? 'border-signal bg-signal/10'
                      : 'border-ink-line bg-ink-raised hover:bg-ink-line'
                  }`}
                >
                  <p className="text-sm font-medium text-paper">
                    {idx + 1}. {suggestion.category}
                  </p>
                  <p className="text-xs text-slate-dim line-clamp-1">
                    {suggestion.explanation}
                  </p>
                </button>
              ))}
            </div>

            {/* Action buttons */}
            <div className="flex gap-3 pt-4">
              <Button
                variant="outline"
                size="sm"
                className="flex-1 gap-2"
                onClick={() => setActiveIndex(0)}
              >
                <RefreshCwIcon className="h-4 w-4" />
                Restart
              </Button>
              <Button
                size="sm"
                className="flex-1"
                onClick={handlePlayDemo}
                disabled={isPlaying}
              >
                {isPlaying ? 'Playing...' : 'Play Full Demo'}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
