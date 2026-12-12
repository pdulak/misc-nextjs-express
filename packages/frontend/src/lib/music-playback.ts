// Playback helpers shared by the music view player and the editor preview

export const INSTRUMENTS: { program: number; name: string }[] = [
  { program: 0, name: "Grand piano" },
  { program: 5, name: "Electric piano" },
  { program: 52, name: "Choir (aah)" },
  { program: 53, name: "Voice (ooh)" },
  { program: 19, name: "Church organ" },
  { program: 20, name: "Reed organ" },
  { program: 48, name: "Strings" },
  { program: 73, name: "Flute" },
  { program: 71, name: "Clarinet" },
  { program: 89, name: "Warm pad" },
];
const INSTRUMENT_STORAGE_KEY = "music-player-instrument";

export function loadInstrument(): number | null {
  try {
    const stored = localStorage.getItem(INSTRUMENT_STORAGE_KEY);
    const value = Number(stored);
    return stored !== null && INSTRUMENTS.some((i) => i.program === value) ? value : null;
  } catch {
    return null;
  }
}

export function saveInstrument(program: number | null) {
  try {
    if (program === null) localStorage.removeItem(INSTRUMENT_STORAGE_KEY);
    else localStorage.setItem(INSTRUMENT_STORAGE_KEY, String(program));
  } catch {
    // Storage unavailable (private mode etc.): the choice just isn't remembered
  }
}

// Tempo slider range, relative to the tempo written in the score, on the step grid
export const minBpm = (base: number, step: number) => Math.ceil(Math.max(20, base * 0.3) / step) * step;
export const maxBpm = (base: number, step: number) => Math.floor((base * 2) / step) * step;

// abcjs counts its cursor clock in whole beats per minute (it rounds), but plays
// the audio at the exact tempo, so a fractional beat tempo makes the cursor (and
// the fragment loop) drift from the sound. Pick the smallest BPM step, in score
// units, that keeps the abcjs beat tempo whole. Example: Q:1/8=150 in 2/4 counts
// quarters, so 1 score BPM = 0.5 beat BPM and the step is 2.
export function tempoStepFor(beatsPerScoreBpm: number): number {
  for (let step = 1; step <= 12; step++) {
    const beats = step * beatsPerScoreBpm;
    if (Math.abs(beats - Math.round(beats)) < 1e-6) return step;
  }
  return 1;
}

// Tempo as written in Q: (e.g. 1/8=150 shows 150), so it matches the score
export function scoreTempo(visObj: any): { scoreBpm: number; step: number } {
  const scoreBpm = Math.round(visObj.metaText?.tempo?.bpm || visObj.getBpm());
  return { scoreBpm, step: tempoStepFor(visObj.getBpm() / scoreBpm) };
}

// Snap a requested BPM to the slider grid and range
export function clampBpm(value: number, base: number, step: number): number {
  const snapped = Math.round(value / step) * step;
  return Math.min(maxBpm(base, step), Math.max(minBpm(base, step), snapped));
}

export interface Voice {
  // Line of the voice's first V: declaration
  lineIndex: number;
  // Position of this voice among all V: voices, as abcjs numbers its tracks
  trackIndex: number;
  // The %%MIDI program line right after the declaration, if the score has one
  midiLineIndex: number | null;
  name: string;
  // Instrument written in the score (null = none, abcjs plays piano)
  originalProgram: number | null;
  enabled: boolean;
}

const MIDI_PROGRAM = "%%MIDI program";

// One entry per voice, in order of first appearance. A voice is declared by a
// "V:<id> ..." line; its name comes from nm="..." (else the id). A tune without
// V: lines is a single voice; its instrument line goes after the K: header line.
export function parseVoiceDefinitions(abcString: string): Voice[] {
  const lines = abcString.split("\n");
  const voiceList: Voice[] = [];
  const midiAfter = (i: number) => {
    const next = i + 1 < lines.length ? lines[i + 1].trim() : "";
    if (!next.startsWith(MIDI_PROGRAM)) return { midiLineIndex: null, originalProgram: null };
    const program = parseInt(next.slice(MIDI_PROGRAM.length).trim(), 10);
    return { midiLineIndex: i + 1, originalProgram: Number.isNaN(program) ? null : program };
  };

  const seen = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const voiceId = line.match(/^V:\s*(\S+)/)?.[1];
    if (!voiceId || seen.has(voiceId)) continue;
    seen.add(voiceId);
    const name = line.match(/nm="([^"]+)"/)?.[1] ?? voiceId;
    voiceList.push({ lineIndex: i, trackIndex: voiceList.length, name, enabled: true, ...midiAfter(i) });
  }

  if (voiceList.length === 0) {
    const keyLine = lines.findIndex((l) => /^K:/.test(l.trim()));
    if (keyLine >= 0) {
      voiceList.push({ lineIndex: keyLine, trackIndex: 0, name: "Melody", enabled: true, ...midiAfter(keyLine) });
    }
  }

  return voiceList;
}

// abcjs reads an octave clef in a V: line only as "clef=treble-8"; a bare "treble-8"
// silently becomes a plain treble clef (no 8 drawn, played an octave too high).
// Turn bare octave clefs in V: lines into the clef= form. Keeps the line count.
export function normalizeOctaveClefs(abcString: string): string {
  return abcString
    .split("\n")
    .map((line) =>
      /^\s*V:/.test(line)
        ? line.replace(/(^|\s)((?:treble|bass|alto|tenor)[+-]8)(?=\s|$)/g, "$1clef=$2")
        : line
    )
    .join("\n");
}

// ABC string with the chosen instrument (muting is done with abcjs voicesOff, not here).
// Voices without a %%MIDI program line get one inserted when an instrument is chosen.
export function applyInstrument(abcString: string, voiceList: Voice[], instrumentProgram: number | null): string {
  const lines = abcString.split("\n");
  // Bottom-up, so inserted lines don't shift the indexes still to be processed
  const ordered = [...voiceList].sort((a, b) => b.lineIndex - a.lineIndex);
  for (const voice of ordered) {
    const program = instrumentProgram ?? voice.originalProgram;
    if (voice.midiLineIndex !== null && voice.midiLineIndex < lines.length) {
      if (program !== null) lines[voice.midiLineIndex] = `${MIDI_PROGRAM} ${program}`;
    } else if (program !== null && voice.lineIndex < lines.length) {
      lines.splice(voice.lineIndex + 1, 0, `${MIDI_PROGRAM} ${program}`);
    }
  }
  return lines.join("\n");
}

// abcjs plays these tracks at volume 0
export const audioParams = (voiceList: Voice[]) => ({
  voicesOff: voiceList.filter((v) => !v.enabled).map((v) => v.trackIndex),
  chordsOff: false,
});

// Rebuild the audio of a loaded tune and carry on from the same spot.
// Pauses first if playing, applies the change, then resumes where it stopped.
export async function reloadPreservingPosition(ctrl: any, applyChange: () => void) {
  const wasPlaying = ctrl.isStarted;
  const position = ctrl.percent || 0;
  ctrl.pause();
  ctrl.destroy();
  ctrl.isStarted = false;
  ctrl.isLoaded = false;
  applyChange();
  await ctrl.go();
  ctrl.setProgress(position, ctrl.midiBuffer.duration * 1000);
  if (wasPlaying) await ctrl.play();
  ctrl.seek(position);
}
