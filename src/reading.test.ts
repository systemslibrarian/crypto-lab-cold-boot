import { describe, expect, it } from 'vitest';

import { READING_DATA, readingSectionMarkup, withReading } from './reading';

const EXPECTED_DOIS = [
  '10.6028/nist.fips.197-upd1',
  '10.1109/securware.2010.42',
  '10.48550/arxiv.2106.04876',
  '10.1007/978-3-642-21554-4_4',
];

describe('Further reading data', () => {
  it('pins the four verified DOIs and one official no-DOI source', () => {
    const papers = Object.values(READING_DATA.papers);
    expect(papers.flatMap((paper) => ('doi' in paper ? [paper.doi] : []))).toEqual(EXPECTED_DOIS);
    expect(papers.filter((paper) => 'url' in paper).map((paper) => paper.library)).toEqual(['TP040']);
    expect(papers.every((paper) => paper.checkedUtc === '2026-12-13')).toBe(true);
  });

  it('names only real exhibit ids and gives each source use a specific reading note', () => {
    expect(Object.keys(READING_DATA.exhibits)).toEqual([
      'schedule',
      'decay',
      'naive',
      'slice',
      'recover',
      'trials',
      'defends',
      'challenge',
    ]);
    for (const entries of Object.values(READING_DATA.exhibits)) {
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) expect(entry.why.length).toBeGreaterThan(45);
    }
  });

  it('renders visible DOI text that exactly matches each DOI href', () => {
    const markup = readingSectionMarkup();
    expect(markup).toContain('<h2 id="lecture-reading-title">Further reading</h2>');
    for (const doi of EXPECTED_DOIS) {
      expect(markup).toContain(`href="https://doi.org/${doi}"`);
      expect(markup).toContain(`>doi:${doi}</a>`);
    }
  });

  it('keeps decimal fractions out of Challenge card-note prose', () => {
    const card = withReading('challenge', { construction: '', game: '', budget: '', predict: '' });
    expect(card.notes?.join(' ')).not.toMatch(/\b\d+\.\d+\b/);
  });
});
