"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useABCJS } from "@/hooks/use-abcjs";
import type { MusicContents } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Play, Square, X } from "lucide-react";
import {
  applyInstrument,
  audioParams,
  clampBpm,
  loadInstrument,
  normalizeOctaveClefs,
  parseVoiceDefinitions,
  reloadPreservingPosition,
  saveInstrument,
  scoreTempo,
  type Voice,
} from "@/lib/music-playback";
import { TempoControls, VoiceControls } from "@/components/music/playback-controls";

interface MusicPlayerProps {
  contents: MusicContents;
  // Shown as the page heading (view page); the editor preview has none
  title?: string;
  // Controls stop sticking to the top (e.g. while a dialog is open)
  disableSticky?: boolean;
}

// Box in percent of the score wrapper, so it scales with the responsive SVG
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

// A looped fragment; times at score tempo, like abcjs currentTrackMilliseconds
interface Selection {
  startMs: number;
  endMs: number;
  box: Box;
}

const DRAG_THRESHOLD_PX = 6;
// Fragment loop jumps back this long before the fragment's end (see the loop effect)
const LOOP_EARLY_MS = 50;
// Seeks land this much before the target note (see seekToScoreMs)
const SEEK_LEAD_SEC = 0.005;
// "Give the pitches": pause between the starting notes of consecutive voices
const PITCH_GAP_MS = 150;

const boxStyle = (box: Box) => ({
  left: `${box.left}%`,
  top: `${box.top}%`,
  width: `${box.width}%`,
  height: `${box.height}%`,
});

const firstValue = (value: number | number[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

// Nearest ancestor that scrolls vertically (null = the window scrolls)
function scrollParent(el: Element): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflowY = getComputedStyle(node).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }
  return null;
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

    // Cursor position on screen (client coordinates)
    let cursorClientY = svgElement.getBoundingClientRect().top + cursorMiddle;
    try {
      const svgCTM = svgElement.getScreenCTM();
      if (svgCTM) {
        const pt = svgElement.createSVGPoint();
        pt.y = cursorMiddle;
        cursorClientY = pt.matrixTransform(svgCTM).y;
      }
    } catch {
      // Keep the fallback above
    }

    // Centre the cursor in whatever scrolls the score: the editor's preview pane,
    // or the window on the view page
    const container = scrollParent(svgElement);
    if (container) {
      const rect = container.getBoundingClientRect();
      const target = container.scrollTop + (cursorClientY - rect.top) - container.clientHeight / 2;
      if (Math.abs(target - container.scrollTop) > 20) {
        this.smoothScroll(() => container.scrollTop, (y) => (container.scrollTop = y), target, 200);
      }
      return;
    }
    const target = cursorClientY + window.scrollY - window.innerHeight / 2;
    if (Math.abs(target - window.scrollY) > 20) {
      this.smoothScroll(() => window.scrollY, (y) => window.scrollTo(0, y), target, 200);
    }
  }

  smoothScroll(get: () => number, set: (y: number) => void, targetY: number, duration: number) {
    const startY = get();
    const difference = targetY - startY;
    const startTime = performance.now();

    // Easing function for smooth animation
    function easeInOutQuad(t: number) {
      return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
    }

    function step(currentTime: number) {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      set(startY + difference * easeInOutQuad(progress));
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

export function MusicPlayer({ contents, title, disableSticky = false }: MusicPlayerProps) {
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
  const [tempoStep, setTempoStep] = useState(1);
  const [bpm, setBpm] = useState<number | null>(null);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [currentAbcString, setCurrentAbcString] = useState("");
  // null = use the instruments written in the score
  const [instrument, setInstrument] = useState<number | null>(loadInstrument);
  const instrumentRef = useRef<number | null>(instrument);
  // Score tempo of the last render, to notice an edited Q: line
  const baseBpmRef = useRef<number | null>(null);
  // Latest voice list for async audio setup (state may lag behind)
  const voicesRef = useRef<Voice[]>([]);
  // Fragment selection (drag over the score while stopped) and its loop playback
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [dragBox, setDragBox] = useState<Box | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const selectionRef = useRef<Selection | null>(null);
  const [regionPlaying, setRegionPlaying] = useState(false);
  // True while the mouse drags a selection, so the note click handler stays quiet
  const draggingRef = useRef(false);
  // Pending notes of "give the pitches", cancelled by a new press or unmount
  const pitchTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const abcText = useMemo(() => normalizeOctaveClefs(contents.allVoices || ""), [contents.allVoices]);
  const enqueue = (task: () => Promise<void>) => {
    queueRef.current = queueRef.current
      .then(task)
      .catch((error) => console.error("Music player error:", error));
  };

  // Move the player to a time given at score tempo (the player runs at warp %).
  // Also updates ctrl.percent, which Play resumes from.
  // Lands a hair before the note: at a changed tempo the exact time can round to
  // just after the note start, and abcjs would then skip that note's cursor event.
  const seekToScoreMs = (ctrl: any, ms: number) => {
    ctrl.seek(Math.max(0, (ms / 1000) * (100 / ctrl.warp) - SEEK_LEAD_SEC), "seconds");
    const position = ctrl.timer.currentTime / ctrl.timer.lastMoment;
    ctrl.setProgress(position, ctrl.midiBuffer.duration * 1000);
  };

  // When stopped, clicking a note plays it and moves the player there,
  // so Play starts from that note
  const handleNoteClick = (abcElem: any) => {
    const ctrl = synthControlRef.current;
    if (draggingRef.current) return;
    if (!ctrl || !ctrl.isLoaded || ctrl.isStarted || !ABCJS) return;

    // Notes inside repeats have one time per pass; take the first
    const ms = firstValue(abcElem.currentTrackMilliseconds);
    if (typeof ms === "number") seekToScoreMs(ctrl, ms);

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
        // Phones: almost no padding around the score (abcjs defaults: 15 left, 50 right)
        const narrow = window.matchMedia("(max-width: 639px)").matches;
        visObj = ABCJS.renderAbc("music-viewer", abcString, {
          responsive: "resize",
          ...(narrow && { paddingleft: 2, paddingright: 2, paddingtop: 4 }),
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

      const { scoreBpm, step } = scoreTempo(visObj);
      // The score's own tempo was edited: start again from 100%
      const tempoEdited = baseBpmRef.current !== null && baseBpmRef.current !== scoreBpm;
      baseBpmRef.current = scoreBpm;
      setBaseBpm(scoreBpm);
      setTempoStep(step);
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

      // Instrument change or edited text: rebuild the audio, keep the position
      await reloadPreservingPosition(ctrl, () => {
        ctrl.visualObj = visObj;
        ctrl.options = audioParams(voicesRef.current);
        if (tempoEdited) ctrl.warp = 100;
      });
      setBpm(shownBpm(ctrl));
    });
  }, [isLoaded, ABCJS, currentAbcString]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (tempoTimerRef.current) clearTimeout(tempoTimerRef.current);
      pitchTimersRef.current.forEach(clearTimeout);
      try {
        synthControlRef.current?.destroy();
      } catch {
        // Ignore cleanup errors
      }
      synthControlRef.current = null;
    };
  }, []);

  const updateSelection = (next: Selection | null) => {
    selectionRef.current = next;
    setSelection(next);
  };

  // Time span of the notes whose drawing touches the box (client coordinates)
  const findSelectedSpan = (rect: { left: number; top: number; right: number; bottom: number }) => {
    const tune = synthControlRef.current?.visualObj;
    if (!tune) return null;
    const hits: { ms: number; wholeNotes: number }[] = [];
    let msPerWholeNote = 0;

    for (const line of tune.lines ?? []) {
      for (const staff of line.staff ?? []) {
        for (const voice of staff.voices ?? []) {
          for (const el of voice) {
            if (el.el_type !== "note") continue;
            const ms = firstValue(el.currentTrackMilliseconds);
            const wholeNotes = firstValue(el.currentTrackWholeNotes);
            if (typeof ms !== "number") continue;
            if (!msPerWholeNote && wholeNotes) msPerWholeNote = ms / wholeNotes;
            // A note counts when the centre of its notehead is inside the box. The note's
            // SVG group also holds its lyric syllable, which is often wider than the note
            // and would pull in neighbours, so lyrics and other text are left out.
            const inside = (el.abselem?.elemset ?? []).some((group: Element | null) => {
              if (!group) return false;
              const heads = group.querySelectorAll(".abcjs-notehead");
              const parts = heads.length
                ? Array.from(heads)
                : Array.from(group.children).filter((c) => c.tagName.toLowerCase() !== "text");
              return parts.some((part) => {
                const b = part.getBoundingClientRect();
                const cx = b.left + b.width / 2;
                const cy = b.top + b.height / 2;
                return cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= rect.bottom;
              });
            });
            if (inside) hits.push({ ms, wholeNotes: el.duration || 0 });
          }
        }
      }
    }
    if (hits.length === 0) return null;

    if (!msPerWholeNote) {
      const meter = tune.getMeterFraction();
      msPerWholeNote = tune.millisecondsPerMeasure() / (meter.num / meter.den);
    }
    const startMs = Math.min(...hits.map((h) => h.ms));
    const endMs = Math.max(...hits.map((h) => h.ms + h.wholeNotes * msPerWholeNote));
    return endMs > startMs ? { startMs, endMs } : null;
  };

  const toPercentBox = (x1: number, y1: number, x2: number, y2: number): Box | null => {
    const wrapper = wrapperRef.current?.getBoundingClientRect();
    if (!wrapper || !wrapper.width || !wrapper.height) return null;
    return {
      left: ((Math.min(x1, x2) - wrapper.left) / wrapper.width) * 100,
      top: ((Math.min(y1, y2) - wrapper.top) / wrapper.height) * 100,
      width: (Math.abs(x2 - x1) / wrapper.width) * 100,
      height: (Math.abs(y2 - y1) / wrapper.height) * 100,
    };
  };

  // Leave fragment mode. The loop button state decides whole-tune looping again.
  const clearSelection = (stopPlayback: boolean) => {
    const ctrl = synthControlRef.current;
    const hadSelection = selectionRef.current !== null;
    updateSelection(null);
    setRegionPlaying(false);
    if (!ctrl || !hadSelection) return;
    ctrl.isLooping = !!audioRef.current?.querySelector(".abcjs-midi-loop.abcjs-pushed");
    if (stopPlayback && ctrl.isStarted) {
      enqueue(async () => {
        if (ctrl.isStarted) await ctrl.play(); // play() toggles: this pauses
      });
    }
  };

  // Parse voices when the tune text changes (editor: on every edit). Muted voices
  // stay muted; a selected fragment no longer matches the new layout, so it goes.
  useEffect(() => {
    const previous = voicesRef.current;
    const parsedVoices = parseVoiceDefinitions(abcText).map((v) => ({
      ...v,
      enabled: previous.find((p) => p.name === v.name)?.enabled ?? true,
    }));
    setVoices(parsedVoices);
    voicesRef.current = parsedVoices;
    clearSelection(false);
    setCurrentAbcString(applyInstrument(abcText, parsedVoices, instrumentRef.current));
  }, [abcText]);

  // Drag over the score (only while stopped) to select a fragment
  const handleScoreMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const ctrl = synthControlRef.current;
    if (!ctrl || !ctrl.isLoaded || ctrl.isStarted) return;
    e.preventDefault(); // no text selection while dragging
    const startX = e.clientX;
    const startY = e.clientY;

    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD_PX) return;
        draggingRef.current = true;
      }
      setDragBox(toPercentBox(startX, startY, ev.clientX, ev.clientY));
    };

    const onUp = (ev: MouseEvent) => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (!draggingRef.current) {
        // Plain click: abcjs already handled the note; leave fragment mode
        clearSelection(false);
        return;
      }
      draggingRef.current = false;
      setDragBox(null);
      const span = findSelectedSpan({
        left: Math.min(startX, ev.clientX),
        right: Math.max(startX, ev.clientX),
        top: Math.min(startY, ev.clientY),
        bottom: Math.max(startY, ev.clientY),
      });
      const box = toPercentBox(startX, startY, ev.clientX, ev.clientY);
      if (!span || !box) {
        clearSelection(false);
        return;
      }
      updateSelection({ ...span, box });
      setRegionPlaying(false);
      const c = synthControlRef.current;
      if (c?.isLoaded) seekToScoreMs(c, span.startMs);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleRegionPlayStop = () => {
    const sel = selectionRef.current;
    if (!sel) return;
    if (regionPlaying) {
      setRegionPlaying(false);
      enqueue(async () => {
        const ctrl = synthControlRef.current;
        if (!ctrl) return;
        if (ctrl.isStarted) await ctrl.play(); // pauses
        ctrl.isLooping = !!audioRef.current?.querySelector(".abcjs-midi-loop.abcjs-pushed");
        seekToScoreMs(ctrl, sel.startMs);
      });
      return;
    }
    setRegionPlaying(true);
    enqueue(async () => {
      const ctrl = synthControlRef.current;
      if (!ctrl || !ctrl.isLoaded) return;
      // If the fragment runs to the end of the tune, abcjs must not stop there
      ctrl.isLooping = true;
      seekToScoreMs(ctrl, sel.startMs);
      if (!ctrl.isStarted) await ctrl.play();
    });
  };

  // Loop the fragment: when playback reaches its end (or abcjs wrapped to the
  // start of the tune), jump back to the fragment start. Reads the live warp,
  // so tempo changes keep working. abcjs plays one pre-rendered buffer and its
  // clock only updates once per frame, so jump a little early: otherwise the
  // start of the next note is heard before the jump.
  useEffect(() => {
    if (!regionPlaying) return;
    let frame = 0;
    const check = () => {
      const ctrl = synthControlRef.current;
      const sel = selectionRef.current;
      if (ctrl && sel && ctrl.isStarted && ctrl.timer && ctrl.isLoaded) {
        const scale = 100 / ctrl.warp;
        const now = ctrl.timer.currentTime;
        if (now >= sel.endMs * scale - LOOP_EARLY_MS || now < sel.startMs * scale - 100) {
          seekToScoreMs(ctrl, sel.startMs);
        }
      }
      frame = requestAnimationFrame(check);
    };
    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [regionPlaying]);

  // Any click on the main player bar ends fragment mode; the click then does its usual job
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onMainControls = () => {
      if (selectionRef.current) clearSelection(false);
    };
    el.addEventListener("mousedown", onMainControls, true);
    return () => el.removeEventListener("mousedown", onMainControls, true);
  }, [isLoaded]);

  // Tempo: the number updates at once, the audio is rebuilt once the slider settles
  const handleTempoChange = (newBpm: number) => {
    if (!baseBpm) return;
    const clamped = clampBpm(newBpm, baseBpm, tempoStep);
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
    instrumentRef.current = program;
    setInstrument(program);
    saveInstrument(program);
    setCurrentAbcString(applyInstrument(abcText, voicesRef.current, program));
  };

  // "Give the pitches": the first note of each enabled voice, one voice after another,
  // as a quarter note at the current tempo and instrument. Voices that start with a rest are skipped.
  // Voices in bass or treble-8 clef sound an octave below the treble voices; they get
  // their note an octave up, in the same range as the others.
  const handleGivePitches = () => {
    const ctrl = synthControlRef.current;
    if (!ctrl?.visualObj || !ABCJS) return;
    pitchTimersRef.current.forEach(clearTimeout);
    pitchTimersRef.current = [];

    const tune = ctrl.visualObj;
    const tracks: any[][] = (ctrl.midiBuffer?.flattened ?? tune.setUpAudio()).tracks ?? [];
    const notesOf = (track: any[] | undefined) => (track ?? []).filter((e) => e.cmd === "note");
    const tuneStart = Math.min(...tracks.flatMap((t) => notesOf(t).map((n) => n.start)));

    // Clef of each track, numbered like abcjs does: staff by staff, voice by voice (no TAB staves)
    const clefs: string[] = [];
    const firstLine = (tune.lines ?? []).find((l: any) => l.staff);
    for (const staff of firstLine?.staff ?? []) {
      if (staff.clef?.type === "TAB") continue;
      for (let v = 0; v < (staff.voices?.length ?? 0); v++) clefs.push(staff.clef?.type ?? "");
    }
    const octaveUp = (trackIndex: number) => {
      const clef = clefs[trackIndex] ?? "";
      return clef.startsWith("bass") || clef.includes("-8");
    };

    const chords: { notes: any[]; shift: number }[] = [];
    for (const voice of voicesRef.current) {
      if (!voice.enabled) continue;
      const notes = notesOf(tracks[voice.trackIndex]);
      if (notes.length === 0) continue;
      const first = Math.min(...notes.map((n) => n.start));
      if (first > tuneStart + 1e-6) continue; // starts with a rest
      chords.push({
        notes: notes.filter((n) => Math.abs(n.start - first) < 1e-6),
        shift: octaveUp(voice.trackIndex) ? 12 : 0,
      });
    }
    if (chords.length === 0) return;

    // playEvent times durations in whole notes against the value given as "per measure"
    const meter = tune.getMeterFraction();
    const meterSize = meter.den ? meter.num / meter.den : 1;
    const msPerWholeNote = (tune.millisecondsPerMeasure() / meterSize) * (100 / ctrl.warp);
    const quarterMs = msPerWholeNote / 4;

    chords.forEach((chord, i) => {
      const pitches = chord.notes.map((n) => ({
        pitch: n.pitch + chord.shift,
        cents: n.cents,
        instrument: n.instrument,
        duration: 1 / 4,
        volume: n.volume || 80, // muted in the player means volume 0
      }));
      const timer = setTimeout(() => {
        ABCJS.synth
          .playEvent(pitches, undefined, msPerWholeNote)
          .catch((error: unknown) => console.error("Error playing pitches:", error));
      }, i * (quarterMs + PITCH_GAP_MS));
      pitchTimersRef.current.push(timer);
    });
  };

  if (!isLoaded) {
    return <div className="p-4 text-muted-foreground">Loading music notation library...</div>;
  }

  return (
    <div className="space-y-2 sm:space-y-4">
      {title !== undefined && (
        <div className="hidden sm:block border-b pb-4">
          <h1 className="text-3xl font-bold">{title}</h1>
        </div>
      )}

      <div className={`${disableSticky ? "" : "sticky top-0 z-10"} bg-background space-y-2 sm:space-y-3 border-b pb-2 sm:pb-4 pt-1 sm:pt-2`}>
        <div id="audio-controls" ref={audioRef} />

        {/* Each group (instrument, voices, tempo) wraps to a new line as a whole */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 border-t">
          <VoiceControls
            voices={voices}
            instrument={instrument}
            onInstrumentChange={handleInstrumentChange}
            onVoiceToggle={handleVoiceToggle}
            onGivePitches={handleGivePitches}
          />
          {baseBpm !== null && bpm !== null && (
            <TempoControls baseBpm={baseBpm} bpm={bpm} step={tempoStep} onChange={handleTempoChange} className="ml-auto" sliderClassName="w-32 sm:w-56" />
          )}
        </div>
      </div>

      <div ref={wrapperRef} className="relative select-none" onMouseDown={handleScoreMouseDown}>
        <div id="music-viewer" ref={containerRef} className="music-notation" />

        {dragBox && (
          <div
            className="absolute pointer-events-none border-2 border-dashed border-blue-500 bg-blue-500/10 rounded"
            style={boxStyle(dragBox)}
          />
        )}

        {selection && !dragBox && (
          <div
            className="absolute pointer-events-none border-2 border-blue-500 bg-blue-500/10 rounded"
            style={boxStyle(selection.box)}
          >
            <div
              className="pointer-events-auto absolute right-0 bottom-full mb-1 flex gap-1"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <Button
                size="icon"
                className="h-7 w-7"
                onClick={handleRegionPlayStop}
                aria-label={regionPlaying ? "Stop fragment" : "Play fragment in a loop"}
                title={regionPlaying ? "Stop" : "Play in a loop"}
              >
                {regionPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="h-7 w-7 bg-background"
                onClick={() => clearSelection(true)}
                aria-label="Clear selection"
                title="Clear selection"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
