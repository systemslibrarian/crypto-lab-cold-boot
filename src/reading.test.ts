import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { EXHIBIT_NOTES, READING_LIST, withReading } from './reading';

const indexHtml = readFileSync(resolve('index.html'), 'utf8');
const readme = readFileSync(resolve('README.md'), 'utf8');

/** In rendered order: the order in which the exhibits first use each source. */
const EXPECTED_DOIS = [
  '10.6028/nist.fips.197-upd1',
  '10.1109/ares.2013.52',
  '10.1109/securware.2010.42',
  '10.1007/978-3-642-05445-7_14',
  '10.1007/978-3-642-21554-4_4',
  '10.48550/arxiv.2106.04876',
  '10.1109/hpca.2017.10',
];

/** The exhibit names a Further reading label may use, in page order, and the tab each stands for. */
const EXHIBIT_TABS: Readonly<Record<string, string>> = {
  'Exhibit 1 · The expanded key': 'tab-schedule',
  'Exhibit 2 · Decay': 'tab-decay',
  'Exhibit 3 · Naive search': 'tab-naive',
  'Exhibit 4 · One slice': 'tab-slice',
  'Exhibit 5 · Full recovery': 'tab-recover',
  'Exhibit 6 · Many keys': 'tab-trials',
  'Exhibit 7 · What defends': 'tab-defends',
  Challenge: 'tab-challenge',
};

/** The generated Further reading block of a file, between its two markers. */
function generatedBlock(text: string): string {
  const start = text.indexOf('<!-- BEGIN GENERATED FURTHER READING -->');
  const end = text.indexOf('<!-- END GENERATED FURTHER READING -->');
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return text.slice(start, end);
}

describe('Further reading data', () => {
  it('pins the seven verified DOIs and one official no-DOI source', () => {
    expect(READING_LIST.flatMap((paper) => (paper.doi ? [paper.doi] : []))).toEqual(EXPECTED_DOIS);
    expect(READING_LIST.filter((paper) => paper.officialSource).map((paper) => paper.catalogId)).toEqual(['TP040']);
    expect(READING_LIST.map((paper) => paper.checkedUtc)).toEqual([
      '2026-12-13',
      '2026-12-13',
      '2026-12-23',
      '2026-12-13',
      '2026-12-23',
      '2026-12-13',
      '2026-12-13',
      '2026-12-23',
    ]);
  });

  it('names only real exhibits, covers every one, and gives each source use a specific reading note', () => {
    const names = Object.keys(EXHIBIT_TABS);
    const used = new Set<string>();
    for (const paper of READING_LIST) {
      const cited = paper.label.split(', ');
      let rest = paper.note;
      for (const [index, name] of cited.entries()) {
        expect(names).toContain(name);
        expect(indexHtml).toContain(`id="${EXHIBIT_TABS[name]}"`);
        used.add(name);
        // The note holds one "Name: sentence" part for each name, in the label's order.
        expect(rest.startsWith(`${name}: `)).toBe(true);
        const next = index + 1 < cited.length ? rest.indexOf(` ${cited[index + 1]}: `) : rest.length;
        expect(next - `${name}: `.length).toBeGreaterThan(45);
        rest = rest.slice(next + 1);
      }
    }
    expect(names.filter((name) => used.has(name))).toEqual(names);
  });

  it('renders visible DOI text that exactly matches each DOI href', () => {
    const markup = generatedBlock(indexHtml);
    expect(markup).toContain('<h2 id="further-reading-title">Further reading</h2>');
    for (const doi of EXPECTED_DOIS) {
      expect(markup).toContain(`href="https://doi.org/${doi}"`);
      expect(markup).toContain(`>doi:${doi}</a>`);
      expect(generatedBlock(readme)).toContain(`[doi:${doi}](https://doi.org/${doi})`);
    }
  });

  it('keeps the Challenge card notes in step with the list and free of decimal fractions', () => {
    const card = withReading('challenge', { construction: '', game: '', budget: '', predict: '' });
    expect(card.notes?.join(' ')).not.toMatch(/\b\d+\.\d+\b/);
    const [original, fips197] = ['TP040', 'CL11485'].map((id) => READING_LIST.find((paper) => paper.catalogId === id)!);
    const [first, second] = EXHIBIT_NOTES.challenge;
    expect(original.note.endsWith(`Challenge: ${first.why}`)).toBe(true);
    expect(fips197.note.endsWith(`Challenge: ${second.why}`)).toBe(true);
    expect(card.notes).toEqual([
      `Read: ${original.citation} ${first.why}`,
      `Read: ${fips197.citation} ${second.why}`,
    ]);
    expect(card.links).toEqual([
      { href: original.officialSource, label: 'Halderman et al. (2008), official source (no DOI)' },
      { href: `https://doi.org/${fips197.doi}`, label: 'NIST FIPS 197 update 1 (2023), via its DOI' },
    ]);
  });
});
