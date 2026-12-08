import { describe, expect, it } from 'vitest';
import {
  SCALE_IDS,
  TUNINGS,
  TUNING_IDS,
  degreeOf,
  noteAt,
  pentatonicBoxes,
  samePitchClass,
  stringCount,
  type FretPos,
} from '../../theory';
import { JAM_RANGE, JAM_ROOTS, PRESETS, positionsFor, scaleMarkers } from './jam';

const key = (p: FretPos) => `${p.string}:${p.fret}`;

describe('JAM_ROOTS', () => {
  it('has the 12 pitch classes once each', () => {
    expect(JAM_ROOTS).toEqual(['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']);
  });
});

describe('scaleMarkers, whole neck', () => {
  // The generated table: every scale x root x tuning, every cell of frets 0 to 24.
  it('marks exactly the scale notes, with the degree and spelling src/theory gives', () => {
    // Mismatches are collected and asserted once: 60,000 expect calls ran past 5 s on CI.
    const wrong: string[] = [];
    for (const scale of SCALE_IDS) {
      for (const root of JAM_ROOTS) {
        for (const tuningId of TUNING_IDS) {
          const t = TUNINGS[tuningId];
          const markers = new Map(
            scaleMarkers({ root, scale, position: 'all' }, t).map((m) => [key(m), m]),
          );
          let expected = 0;
          for (let string = 1; string <= stringCount(t); string++) {
            for (let fret = JAM_RANGE[0]; fret <= JAM_RANGE[1]; fret++) {
              const d = degreeOf(noteAt(t, { string, fret }), root, scale);
              const m = markers.get(key({ string, fret }));
              if (d) expected++;
              const want = d ? `${d.label} ${d.pc}` : 'none';
              const got = m ? `${m.degree} ${m.name}` : 'none';
              if (got !== want) {
                wrong.push(`${root} ${scale} ${tuningId} s${string}f${fret}: ${got}, want ${want}`);
              }
            }
          }
          if (markers.size !== expected) {
            wrong.push(`${root} ${scale} ${tuningId}: ${markers.size} markers, want ${expected}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('E minor pentatonic in standard: low E roots at 0, 12 and 24, as squares', () => {
    const markers = scaleMarkers(
      { root: 'E', scale: 'minorPent', position: 'all' },
      TUNINGS.standard,
    );
    const low = markers.filter((m) => m.string === 6);
    expect(low.map((m) => m.fret)).toEqual([0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24]);
    expect(low.filter((m) => m.degree === '1').map((m) => m.fret)).toEqual([0, 12, 24]);
  });

  it('D Phrygian in drop D spells Eb, not D#', () => {
    const markers = scaleMarkers({ root: 'D', scale: 'phrygian', position: 'all' }, TUNINGS.dropD);
    expect(markers.find((m) => m.string === 6 && m.fret === 1)).toMatchObject({
      degree: 'b2',
      name: 'Eb',
    });
  });
});

describe('scaleMarkers, one position', () => {
  it('a box is the theory box, every time it fits on the neck', () => {
    for (let box = 1; box <= 5; box++) {
      const markers = scaleMarkers(
        { root: 'A', scale: 'minorPent', position: `box${box}` },
        TUNINGS.standard,
      );
      const expected = pentatonicBoxes('A', 'minorPent', TUNINGS.standard, JAM_RANGE)
        .filter((b) => b.box === box)
        .flatMap((b) => b.positions);
      expect(markers.map(key).sort()).toEqual([...new Set(expected.map(key))].sort());
    }
  });

  it('A minor box 1 starts at fret 5 on low E', () => {
    const markers = scaleMarkers(
      { root: 'A', scale: 'minorPent', position: 'box1' },
      TUNINGS.standard,
    );
    expect(markers.filter((m) => m.string === 6).map((m) => m.fret)).toEqual([5, 8, 17, 20]);
  });

  it('a 3NPS area has three notes on every string, all in the scale', () => {
    for (const tuningId of TUNING_IDS) {
      const t = TUNINGS[tuningId];
      for (let n = 1; n <= 7; n++) {
        const markers = scaleMarkers({ root: 'G', scale: 'major', position: `3nps${n}` }, t);
        const all = new Set(
          scaleMarkers({ root: 'G', scale: 'major', position: 'all' }, t).map(key),
        );
        expect(markers.length).toBeGreaterThan(0);
        for (const m of markers) expect(all.has(key(m))).toBe(true);
        for (let string = 1; string <= 6; string++) {
          const count = markers.filter((m) => m.string === string).length;
          expect(count === 3 || count === 6, `3nps${n} ${tuningId} s${string}: ${count}`).toBe(
            true,
          );
        }
      }
    }
  });

  it('G major 3NPS area 1 starts on G at fret 3 of low E', () => {
    const markers = scaleMarkers(
      { root: 'G', scale: 'major', position: '3nps1' },
      TUNINGS.standard,
    );
    expect(
      markers
        .filter((m) => m.string === 6)
        .map((m) => m.fret)
        .slice(0, 3),
    ).toEqual([3, 5, 7]);
  });

  it('a 3NPS area shows its octave copy only when it fits whole below fret 24', () => {
    const lowE = (n: number) =>
      scaleMarkers({ root: 'G', scale: 'major', position: `3nps${n}` }, TUNINGS.standard)
        .filter((m) => m.string === 6)
        .map((m) => m.fret);
    expect(lowE(1)).toEqual([3, 5, 7, 15, 17, 19]);
    // Area 4 an octave up would reach fret 26 on high e.
    expect(lowE(4)).toEqual([8, 10, 12]);
  });

  it('a position the scale does not offer shows the whole neck', () => {
    const all = scaleMarkers({ root: 'C', scale: 'major', position: 'all' }, TUNINGS.standard);
    expect(scaleMarkers({ root: 'C', scale: 'major', position: 'box2' }, TUNINGS.standard)).toEqual(
      all,
    );
  });
});

describe('positionsFor', () => {
  it('offers boxes for the pentatonics, 3NPS areas for 7-note scales, the neck for blues', () => {
    expect(positionsFor('minorPent')).toEqual(['all', 'box1', 'box2', 'box3', 'box4', 'box5']);
    expect(positionsFor('majorPent')).toEqual(['all', 'box1', 'box2', 'box3', 'box4', 'box5']);
    expect(positionsFor('dorian')).toEqual([
      'all',
      '3nps1',
      '3nps2',
      '3nps3',
      '3nps4',
      '3nps5',
      '3nps6',
      '3nps7',
    ]);
    expect(positionsFor('blues')).toEqual(['all']);
  });
});

describe('PRESETS', () => {
  it('are the four from section 9, on the whole neck', () => {
    expect(PRESETS).toEqual([
      { name: 'E minor pent', root: 'E', scale: 'minorPent', tuning: 'standard', position: 'all' },
      {
        name: 'A natural minor',
        root: 'A',
        scale: 'naturalMinor',
        tuning: 'standard',
        position: 'all',
      },
      {
        name: 'D Phrygian (drop D)',
        root: 'D',
        scale: 'phrygian',
        tuning: 'dropD',
        position: 'all',
      },
      { name: 'F major (FACGCE)', root: 'F', scale: 'major', tuning: 'facgce', position: 'all' },
    ]);
  });
});

describe('scaleMarkers with a chord picked', () => {
  const at = (markers: ReturnType<typeof scaleMarkers>, string: number, fret: number) =>
    markers.find((m) => m.string === string && m.fret === fret);

  it('fills the chord tones, ghosts the rest, and adds tones the pentatonic lacks', () => {
    // E minor pent has no C: picking C (C E G) adds every C, spelled as the parent key's b6.
    const markers = scaleMarkers(
      { root: 'E', scale: 'minorPent', position: 'all' },
      TUNINGS.standard,
      ['C', 'E', 'G'],
    );
    expect(at(markers, 5, 3)).toMatchObject({ degree: 'b6', name: 'C', variant: 'filled' });
    expect(at(markers, 6, 0)).toMatchObject({ degree: '1', variant: 'filled' });
    expect(at(markers, 6, 5)).toMatchObject({ degree: '4', variant: 'ghost' });
    // F# is in neither the scale nor the chord.
    expect(at(markers, 6, 2)).toBeUndefined();
    const plain = scaleMarkers(
      { root: 'E', scale: 'minorPent', position: 'all' },
      TUNINGS.standard,
    );
    let cs = 0;
    for (let string = 1; string <= 6; string++) {
      for (let fret = JAM_RANGE[0]; fret <= JAM_RANGE[1]; fret++) {
        if (samePitchClass(noteAt(TUNINGS.standard, { string, fret }).pc, 'C')) cs++;
      }
    }
    expect(markers.length).toBe(plain.length + cs);
  });

  it('a 7-note scale gets no extra markers: its triads are all inside it', () => {
    const plain = scaleMarkers(
      { root: 'A', scale: 'naturalMinor', position: 'all' },
      TUNINGS.standard,
    );
    const picked = scaleMarkers(
      { root: 'A', scale: 'naturalMinor', position: 'all' },
      TUNINGS.standard,
      ['D', 'F', 'A'],
    );
    expect(picked.map(key)).toEqual(plain.map(key));
  });

  it('in a box, added tones stay inside the box on their string', () => {
    // E minor pent box 1 covers frets 0 to 3 (and 12 to 15). On the B string C (fret 1) sits
    // inside the box; on the A string C (fret 3) is past the box's last note there (fret 2).
    const markers = scaleMarkers(
      { root: 'E', scale: 'minorPent', position: 'box1' },
      TUNINGS.standard,
      ['C', 'E', 'G'],
    );
    expect(at(markers, 2, 1)).toMatchObject({ name: 'C', variant: 'filled' });
    expect(at(markers, 2, 13)).toMatchObject({ name: 'C', variant: 'filled' });
    expect(at(markers, 5, 3)).toBeUndefined();
    expect(at(markers, 5, 15)).toBeUndefined();
    expect(
      markers.every((m) => m.fret <= 3 || (m.fret >= 12 && m.fret <= 15) || m.fret === 24),
    ).toBe(true);
  });
});
