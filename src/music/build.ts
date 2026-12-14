import { drums, line } from "./notation";
import type { NoteEvent, Song, TrackId } from "./types";

/** 마디 단위로 적은 줄들을 이어 붙여 곡을 만든다. 마디마다 길이가 4박인지 검사한다(편곡 실수 방지). */
export interface SongSpec {
  id: string;
  title: string;
  composer: string;
  bpm: number;
  metersPerBeat?: number;
  /** 트랙별 마디 목록(각 마디 4박) */
  bars: Partial<Record<Exclude<TrackId, "drums">, string[]>>;
  /** 드럼 줄 목록. 줄마다 마디 목록(16분음표 16칸) */
  drums: string[][];
}

export function buildSong(spec: SongSpec): Song {
  const notes: NoteEvent[] = [];
  let loopBeats = 0;
  for (const [track, bars] of Object.entries(spec.bars) as [TrackId, string[]][]) {
    bars.forEach((text, i) => {
      const r = line(track, text, i * 4);
      if (Math.abs(r.end - (i + 1) * 4) > 1e-9) throw new Error(`${spec.id} ${track} ${i + 1}마디가 4박이 아님(${r.end - i * 4}박)`);
      notes.push(...r.notes);
    });
    loopBeats = Math.max(loopBeats, bars.length * 4);
  }
  for (const lane of spec.drums) {
    lane.forEach((text, i) => {
      if (text.replace(/[|\s]/g, "").length !== 16) throw new Error(`${spec.id} 드럼 ${i + 1}마디가 16칸이 아님`);
      notes.push(...drums(text, i * 4));
    });
  }
  notes.sort((a, b) => a.beat - b.beat);
  return { id: spec.id, title: spec.title, composer: spec.composer, bpm: spec.bpm, metersPerBeat: spec.metersPerBeat, loopBeats, notes };
}

/** 같은 마디를 n번 */
export const rep = (bar: string, n: number) => Array<string>(n).fill(bar);
