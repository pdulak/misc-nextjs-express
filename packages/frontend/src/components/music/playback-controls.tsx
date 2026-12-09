"use client";

import { Button } from "@/components/ui/button";
import { INSTRUMENTS, maxBpm, minBpm, type Voice } from "@/lib/music-playback";

interface VoiceControlsProps {
  voices: Voice[];
  instrument: number | null;
  onInstrumentChange: (value: string) => void;
  onVoiceToggle: (index: number) => void;
}

// Instrument for all voices plus per-voice mute checkboxes
export function VoiceControls({ voices, instrument, onInstrumentChange, onVoiceToggle }: VoiceControlsProps) {
  if (voices.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm">
        <span>Instrument</span>
        <select
          value={instrument ?? ""}
          onChange={(e) => onInstrumentChange(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2 text-sm cursor-pointer"
        >
          <option value="">As in score</option>
          {INSTRUMENTS.map((i) => (
            <option key={i.program} value={i.program}>
              {i.name}
            </option>
          ))}
        </select>
      </label>
      {/* Muting the only voice would just be silence */}
      {voices.length > 1 && voices.map((voice, idx) => (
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
      <span>Tempo</span>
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
        size="sm"
        className="h-8"
        disabled={bpm === baseBpm}
        onClick={() => onChange(baseBpm)}
        title={`Score tempo: ${baseBpm} BPM`}
      >
        Reset
      </Button>
    </div>
  );
}
