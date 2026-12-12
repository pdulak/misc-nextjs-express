"use client";

import { Button } from "@/components/ui/button";
import { Music, RotateCcw } from "lucide-react";
import { INSTRUMENTS, maxBpm, minBpm, type Voice } from "@/lib/music-playback";

interface VoiceControlsProps {
  voices: Voice[];
  instrument: number | null;
  onInstrumentChange: (value: string) => void;
  onVoiceToggle: (index: number) => void;
  // Plays the starting note of each voice
  onGivePitches: () => void;
}

// Two blocks for a wrapping flex row: [starting notes + instrument] and the
// per-voice mute checkboxes, so the voices move to a new line together
export function VoiceControls({ voices, instrument, onInstrumentChange, onVoiceToggle, onGivePitches }: VoiceControlsProps) {
  if (voices.length === 0) return null;
  return (
    <>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8"
          onClick={onGivePitches}
          aria-label="Play the starting note of each voice"
          title="Starting notes"
        >
          <Music className="h-4 w-4" />
        </Button>
        <select
          value={instrument ?? ""}
          onChange={(e) => onInstrumentChange(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2 text-sm cursor-pointer"
          aria-label="Instrument"
        >
          <option value="">As in score</option>
          {INSTRUMENTS.map((i) => (
            <option key={i.program} value={i.program}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
      {/* Muting the only voice would just be silence */}
      {voices.length > 1 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {voices.map((voice, idx) => (
            <label key={idx} className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={voice.enabled}
                onChange={() => onVoiceToggle(idx)}
                className="w-4 h-4 cursor-pointer"
              />
              <span>{voice.name}</span>
            </label>
          ))}
        </div>
      )}
    </>
  );
}

interface TempoControlsProps {
  baseBpm: number;
  bpm: number;
  step: number;
  onChange: (bpm: number) => void;
  className?: string;
  sliderClassName?: string;
}

// Tempo slider with −/+ and reset to the score tempo
export function TempoControls({ baseBpm, bpm, step, onChange, className = "", sliderClassName = "w-32 sm:w-40" }: TempoControlsProps) {
  // −/+ move about 2 BPM, in whole slider steps
  const buttonStep = step * Math.max(1, Math.round(2 / step));
  return (
    <div className={`flex items-center gap-2 text-sm ${className}`}>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-8 w-8"
        onClick={() => onChange(bpm - buttonStep)}
        aria-label="Slower"
      >
        −
      </Button>
      <input
        type="range"
        min={minBpm(baseBpm, step)}
        max={maxBpm(baseBpm, step)}
        step={step}
        value={bpm}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`${sliderClassName} cursor-pointer accent-primary`}
        aria-label="Tempo"
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-8 w-8"
        onClick={() => onChange(bpm + buttonStep)}
        aria-label="Faster"
      >
        +
      </Button>
      <span className="w-16 tabular-nums">{bpm} BPM</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        disabled={bpm === baseBpm}
        onClick={() => onChange(baseBpm)}
        aria-label="Reset tempo"
        title={`Reset to score tempo (${baseBpm} BPM)`}
      >
        <RotateCcw className="h-4 w-4" />
      </Button>
    </div>
  );
}
