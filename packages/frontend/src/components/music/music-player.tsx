"use client";

import { useEffect, useRef, useState } from "react";
import { useABCJS } from "@/hooks/use-abcjs";
import type { MusicContents } from "@/lib/types";
import { Button } from "@/components/ui/button";

interface MusicPlayerProps {
  contents: MusicContents;
  title: string;
}

const INSTRUMENTS: { program: number; name: string }[] = [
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

function loadInstrument(): number | null {
  try {
    const stored = localStorage.getItem(INSTRUMENT_STORAGE_KEY);
    const value = Number(stored);
    return stored !== null && INSTRUMENTS.some((i) => i.program === value) ? value : null;
  } catch {
    return null;
  }
}

function saveInstrument(program: number | null) {
  try {
    if (program === null) localStorage.removeItem(INSTRUMENT_STORAGE_KEY);
    else localStorage.setItem(INSTRUMENT_STORAGE_KEY, String(program));
  } catch {
    // Storage unavailable (private mode etc.): the choice just isn't remembered
  }
}

// Tempo slider range, relative to the tempo written in the score
const minBpm = (base: number) => Math.max(20, Math.round(base * 0.3));
const maxBpm = (base: number) => Math.round(base * 2);

interface Voice {
  lineIndex: number;
  // Position of this voice among all V: voices, as abcjs numbers its tracks
  trackIndex: number;
  midiLineIndex: number;
  name: string;
  program: number;
  originalProgram: number;
  enabled: boolean;
}

// CursorController class (ported from source)
class CursorController {
  elementId: string;
  cursor: SVGLineElement | null;
  lastCursorMiddle: number | null;
  followCursor: boolean;

  constructor(elementId: string) {
    this.elementId = elementId;
    this.cursor = null;
    this.lastCursorMiddle = null;
    this.followCursor = true;
  }

  setFollowCursor(state: boolean) {
    this.followCursor = state;
  }

  onReady() {
    console.log(`Cursor for ${this.elementId} is ready`);
  }

  onStart() {
    console.log(`Starting cursor for ${this.elementId}`);
    const svg = document.querySelector(`#${this.elementId} svg`);
    if (!svg) {
      console.error(`No SVG found in ${this.elementId}`);
      return;
    }

    // Remove existing cursor if any
    const oldCursor = svg.querySelector("line.abcjs-cursor");
    if (oldCursor) oldCursor.remove();

    // Create new cursor
    this.cursor = document.createElementNS("http://www.w3.org/2000/svg", "line") as SVGLineElement;
    this.cursor.setAttribute("class", "abcjs-cursor");
    this.cursor.setAttribute("id", `cursor-${this.elementId}`);
    this.cursor.style.stroke = "red";
    this.cursor.style.strokeWidth = "2px";
    this.cursor.setAttributeNS(null, 'x1', '0');
    this.cursor.setAttributeNS(null, 'y1', '0');
    this.cursor.setAttributeNS(null, 'x2', '0');
    this.cursor.setAttributeNS(null, 'y2', '0');
    svg.appendChild(this.cursor);
    console.log(`Created cursor for ${this.elementId}`);
  }

  onEvent(ev: any) {
    if (this.cursor) {
      this.cursor.setAttributeNS(null, 'x1', String(ev.left - 2));
      this.cursor.setAttributeNS(null, 'x2', String(ev.left - 2));
      this.cursor.setAttributeNS(null, 'y1', String(ev.top));
      this.cursor.setAttributeNS(null, 'y2', String(ev.top + ev.height));

      // Keep cursor in the middle of the viewport vertically
      this.scrollToCursor(ev.top, ev.height);
    }
  }

  scrollToCursor(cursorTop: number, cursorHeight: number) {
    // Skip if follow cursor is disabled
    if (!this.followCursor) return;

    const svgElement = document.querySelector(`#${this.elementId} svg`) as SVGSVGElement;
    if (!svgElement) return;

    // Calculate the middle of the cursor in SVG coordinates
    const cursorMiddle = cursorTop + (cursorHeight / 2);

    // Skip if position hasn't changed
    if (this.lastCursorMiddle === cursorMiddle) return;
    this.lastCursorMiddle = cursorMiddle;

    // Get the SVG element's viewport information
    const svgRect = svgElement.getBoundingClientRect();

    // Find the top offset of the SVG element
    const svgTopOffset = svgRect.top + window.scrollY;

    // Get the exact cursor position in page coordinates
    let cursorPagePosition: number;

    try {
      // Convert SVG coordinates to page coordinates
      const pt = svgElement.createSVGPoint();
      pt.x = 0;  // x position doesn't matter for vertical scrolling
      pt.y = cursorMiddle;

      // Get SVG's transformation matrix and apply it to our point
      const svgCTM = svgElement.getScreenCTM();
      if (svgCTM) {
        const transformedPt = pt.matrixTransform(svgCTM);
        cursorPagePosition = transformedPt.y + window.scrollY;
      } else {
        // Fallback if getScreenCTM is not available
        cursorPagePosition = svgTopOffset + cursorMiddle;
      }
    } catch (e) {
      // Fallback if any error occurs with SVG transformations
      cursorPagePosition = svgTopOffset + cursorMiddle;
    }

    // Calculate target scroll position to center cursor in viewport
    const targetScrollY = cursorPagePosition - (window.innerHeight / 2);

    // Perform the scroll if adjustment is significant
    if (Math.abs(targetScrollY - window.scrollY) > 20) {
      // Custom smooth scroll animation with 200ms duration
      this.smoothScrollTo(targetScrollY, 200);
    }
  }

  smoothScrollTo(targetY: number, duration: number) {
    const startY = window.scrollY;
    const difference = targetY - startY;
    const startTime = performance.now();

    // Easing function for smooth animation
    function easeInOutQuad(t: number) {
      return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
    }

    function step(currentTime: number) {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const easeProgress = easeInOutQuad(progress);

      window.scrollTo(0, startY + difference * easeProgress);

      if (elapsed < duration) {
        window.requestAnimationFrame(step);
      }
    }

    window.requestAnimationFrame(step);
  }

  onFinished() {
    if (this.cursor) {
      this.cursor.setAttributeNS(null, 'x1', '0');
      this.cursor.setAttributeNS(null, 'x2', '0');
      this.cursor.setAttributeNS(null, 'y1', '0');
      this.cursor.setAttributeNS(null, 'y2', '0');
      this.lastCursorMiddle = null;
    }
  }
}

export function MusicPlayer({ contents, title }: MusicPlayerProps) {
  const { isLoaded, ABCJS } = useABCJS();
  const containerRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLDivElement>(null);
  // One abcjs SynthController for the life of the page; every change reloads it in place
  const synthControlRef = useRef<any>(null);
  const cursorControlRef = useRef<CursorController | null>(null);
  // Reloads run one after another, so quick clicks can't start a second, unstoppable playback
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const tempoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Score tempo (BPM at 100%) and the tempo the user picked
  const [baseBpm, setBaseBpm] = useState<number | null>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [currentAbcString, setCurrentAbcString] = useState("");
  // null = use the instruments written in the score
  const [instrument, setInstrument] = useState<number | null>(null);
  // Latest voice list for async audio setup (state may lag behind)
  const voicesRef = useRef<Voice[]>([]);

  // Parse voice definitions from ABC string
  const parseVoiceDefinitions = (abcString: string): Voice[] => {
    const voiceList: Voice[] = [];
    const lines = abcString.split('\n');
    const voiceIds: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const voiceId = line.match(/^V:\s*(\S+)/)?.[1];
      if (voiceId && !voiceIds.includes(voiceId)) voiceIds.push(voiceId);
      if (voiceId && line.includes('nm="')) {
        // Extract voice name from nm="Voice Name"
        const nameMatch = line.match(/nm="([^"]+)"/);
        const voiceName = nameMatch ? nameMatch[1] : `Voice ${voiceList.length + 1}`;

        // Check for MIDI program in the next line
        const nextLine = i + 1 < lines.length ? lines[i + 1].trim() : '';

        if (nextLine.startsWith('%%MIDI program')) {
          const midiProgram = parseInt(nextLine.split('%%MIDI program')[1].trim(), 10);

          voiceList.push({
            lineIndex: i,
            trackIndex: voiceIds.indexOf(voiceId),
            midiLineIndex: i + 1,
            name: voiceName,
            program: midiProgram,
            originalProgram: midiProgram,
            enabled: true
          });
        }
      }
    }

    return voiceList;
  };

  // Update ABC string with the chosen instrument (muting is done with abcjs voicesOff, not here)
  const updateVoiceMidiPrograms = (abcString: string, voiceList: Voice[], instrumentProgram: number | null): string => {
    const lines = abcString.split('\n');

    voiceList.forEach(voice => {
      if (voice.midiLineIndex < lines.length) {
        const programValue = instrumentProgram ?? voice.originalProgram;
        lines[voice.midiLineIndex] = `%%MIDI program ${programValue}`;
      }
    });

    return lines.join('\n');
  };

  // Parse voices when contents change
  useEffect(() => {
    const abcString = contents.allVoices || "";
    const parsedVoices = parseVoiceDefinitions(abcString);
    const savedInstrument = loadInstrument();
    setInstrument(savedInstrument);
    setVoices(parsedVoices);
    voicesRef.current = parsedVoices;
    setCurrentAbcString(updateVoiceMidiPrograms(abcString, parsedVoices, savedInstrument));
  }, [contents]);

  // abcjs plays these tracks at volume 0
  const audioParams = (voiceList: Voice[]) => ({
    voicesOff: voiceList.filter((v) => !v.enabled).map((v) => v.trackIndex),
    chordsOff: false,
  });

  const enqueue = (task: () => Promise<void>) => {
    queueRef.current = queueRef.current
      .then(task)
      .catch((error) => console.error("Music player error:", error));
  };

  // Rebuild the audio of a loaded tune and carry on from the same spot.
  // Pauses first if playing, applies the change, then resumes where it stopped.
  const reloadPreservingPosition = async (ctrl: any, applyChange: () => void) => {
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
  };

  // When stopped, clicking a note plays it and moves the player there,
  // so Play starts from that note
  const handleNoteClick = (abcElem: any) => {
    const ctrl = synthControlRef.current;
    if (!ctrl || !ctrl.isLoaded || ctrl.isStarted || !ABCJS) return;

    // Notes inside repeats have one time per pass; take the first
    const times = abcElem.currentTrackMilliseconds;
    const ms = Array.isArray(times) ? times[0] : times;
    if (typeof ms === "number") {
      // abcjs gives the time at score tempo; the player runs at warp %
      ctrl.seek((ms / 1000) * (100 / ctrl.warp), "seconds");
      const position = ctrl.timer.currentTime / ctrl.timer.lastMoment;
      ctrl.setProgress(position, ctrl.midiBuffer.duration * 1000);
    }

    const pitches = abcElem.midiPitches;
    if (pitches?.length) {
      // A muted voice has volume 0; the clicked note should still be heard
      const audible = pitches.map((p: any) => ({ ...p, volume: p.volume || 80 }));
      const msPerMeasure = ctrl.visualObj.millisecondsPerMeasure() * (100 / ctrl.warp);
      ABCJS.synth
        .playEvent(audible, abcElem.midiGraceNotePitches, msPerMeasure)
        .catch((error: unknown) => console.error("Error playing note:", error));
    }
  };

  // Render ABC notation and (re)load audio whenever the tune text changes
  useEffect(() => {
    if (!isLoaded || !ABCJS || !containerRef.current || !audioRef.current) return;

    const abcString = currentAbcString;
    if (!abcString || !abcString.trim()) {
      containerRef.current.innerHTML = "";
      return;
    }

    enqueue(async () => {
      let visObj: any;
      try {
        visObj = ABCJS.renderAbc("music-viewer", abcString, {
          responsive: "resize",
          add_classes: true,
          clickListener: handleNoteClick,
        })[0];
      } catch (error) {
        console.error("Error rendering ABC:", error);
        if (containerRef.current) {
          containerRef.current.innerHTML = '<p class="text-red-500 p-4">Error rendering music notation</p>';
        }
        return;
      }

      if (!ABCJS.synth.supportsAudio()) return;

      // Tempo as written in Q: (e.g. 1/8=150 shows 150), so it matches the score
      const scoreBpm = Math.round(visObj.metaText?.tempo?.bpm || visObj.getBpm());
      setBaseBpm(scoreBpm);
      const shownBpm = (ctrl: any) => Math.round((ctrl.warp / 100) * scoreBpm);

      let ctrl = synthControlRef.current;
      if (!ctrl) {
        if (!cursorControlRef.current) {
          cursorControlRef.current = new CursorController("music-viewer");
        }
        ctrl = new ABCJS.synth.SynthController();
        ctrl.load("#audio-controls", cursorControlRef.current, {
          displayLoop: true,
          displayRestart: true,
          displayPlay: true,
          displayProgress: true,
          displayWarp: false,
        });
        synthControlRef.current = ctrl;
        await ctrl.setTune(visObj, true, audioParams(voicesRef.current));
        setBpm(shownBpm(ctrl));
        return;
      }

      // Instrument change: same notes, new MIDI programs
      await reloadPreservingPosition(ctrl, () => {
        ctrl.visualObj = visObj;
      });
      setBpm(shownBpm(ctrl));
    });
  }, [isLoaded, ABCJS, currentAbcString]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (tempoTimerRef.current) clearTimeout(tempoTimerRef.current);
      try {
        synthControlRef.current?.destroy();
      } catch {
        // Ignore cleanup errors
      }
      synthControlRef.current = null;
    };
  }, []);

  // Tempo: the number updates at once, the audio is rebuilt once the slider settles
  const handleTempoChange = (newBpm: number) => {
    if (!baseBpm) return;
    const clamped = Math.min(maxBpm(baseBpm), Math.max(minBpm(baseBpm), Math.round(newBpm)));
    setBpm(clamped);
    if (tempoTimerRef.current) clearTimeout(tempoTimerRef.current);
    tempoTimerRef.current = setTimeout(() => {
      enqueue(async () => {
        const ctrl = synthControlRef.current;
        if (!ctrl || !ctrl.visualObj) return;
        await reloadPreservingPosition(ctrl, () => {
          ctrl.warp = (clamped / baseBpm) * 100;
        });
      });
    }, 350);
  };

  const handleVoiceToggle = (voiceIndex: number) => {
    const updatedVoices = voices.map((v, idx) =>
      idx === voiceIndex ? { ...v, enabled: !v.enabled } : v
    );
    setVoices(updatedVoices);
    voicesRef.current = updatedVoices;

    // Only the audio changes, the score stays as rendered
    enqueue(async () => {
      const ctrl = synthControlRef.current;
      if (!ctrl || !ctrl.visualObj) return;
      await reloadPreservingPosition(ctrl, () => {
        ctrl.options = audioParams(updatedVoices);
      });
    });
  };

  const handleInstrumentChange = (value: string) => {
    const program = value === "" ? null : Number(value);
    setInstrument(program);
    saveInstrument(program);
    setCurrentAbcString(updateVoiceMidiPrograms(contents.allVoices || "", voices, program));
  };

  if (!isLoaded) {
    return <div className="p-4 text-muted-foreground">Loading music notation library...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="border-b pb-4">
        <h1 className="text-3xl font-bold">{title}</h1>
      </div>

      <div className="sticky top-0 z-10 bg-background space-y-3 border-b pb-4 pt-2">
        <div id="audio-controls" ref={audioRef} />

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-2 border-t">
        {voices.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <span>Instrument</span>
              <select
                value={instrument ?? ""}
                onChange={(e) => handleInstrumentChange(e.target.value)}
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
            {voices.map((voice, idx) => (
              <label key={idx} className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={voice.enabled}
                  onChange={() => handleVoiceToggle(idx)}
                  className="w-4 h-4 cursor-pointer"
                />
                <span>{voice.name}</span>
              </label>
            ))}
          </div>
        )}

        {baseBpm !== null && bpm !== null && (
          <div className="flex items-center gap-2 text-sm ml-auto">
            <span>Tempo</span>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => handleTempoChange(bpm - 2)}
              aria-label="Slower"
            >
              −
            </Button>
            <input
              type="range"
              min={minBpm(baseBpm)}
              max={maxBpm(baseBpm)}
              step={1}
              value={bpm}
              onChange={(e) => handleTempoChange(Number(e.target.value))}
              className="w-40 sm:w-56 cursor-pointer accent-primary"
              aria-label="Tempo"
            />
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => handleTempoChange(bpm + 2)}
              aria-label="Faster"
            >
              +
            </Button>
            <span className="w-16 tabular-nums">{bpm} BPM</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-8"
              disabled={bpm === baseBpm}
              onClick={() => handleTempoChange(baseBpm)}
              title={`Score tempo: ${baseBpm} BPM`}
            >
              Reset
            </Button>
          </div>
        )}
        </div>
      </div>

      <div id="music-viewer" ref={containerRef} className="music-notation" />
    </div>
  );
}
