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
  lineIndex: number;
  // Position of this voice among all V: voices, as abcjs numbers its tracks
  trackIndex: number;
  midiLineIndex: number;
  name: string;
  program: number;
  originalProgram: number;
  enabled: boolean;
}

// Voices declared as V: ... nm="Name" followed by a %%MIDI program line
export function parseVoiceDefinitions(abcString: string): Voice[] {
  const voiceList: Voice[] = [];
  const lines = abcString.split("\n");
  const voiceIds: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const voiceId = line.match(/^V:\s*(\S+)/)?.[1];
    if (voiceId && !voiceIds.includes(voiceId)) voiceIds.push(voiceId);
    if (voiceId && line.includes('nm="')) {
      const nameMatch = line.match(/nm="([^"]+)"/);
      const voiceName = nameMatch ? nameMatch[1] : `Voice ${voiceList.length + 1}`;
      const nextLine = i + 1 < lines.length ? lines[i + 1].trim() : "";

      if (nextLine.startsWith("%%MIDI program")) {
        const midiProgram = parseInt(nextLine.split("%%MIDI program")[1].trim(), 10);
        voiceList.push({
          lineIndex: i,
          trackIndex: voiceIds.indexOf(voiceId),
          midiLineIndex: i + 1,
          name: voiceName,
          program: midiProgram,
          originalProgram: midiProgram,
          enabled: true,
        });
      }
    }
  }

  return voiceList;
}

// ABC string with the chosen instrument (muting is done with abcjs voicesOff, not here)
export function applyInstrument(abcString: string, voiceList: Voice[], instrumentProgram: number | null): string {
  const lines = abcString.split("\n");
  voiceList.forEach((voice) => {
    if (voice.midiLineIndex < lines.length) {
      lines[voice.midiLineIndex] = `%%MIDI program ${instrumentProgram ?? voice.originalProgram}`;
    }
  });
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
