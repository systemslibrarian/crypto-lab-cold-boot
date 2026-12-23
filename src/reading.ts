import {
  withReadingNotes,
  type ReadingData,
  type ReadingPaper,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';
import readingList from './reading.json';

/** One record of src/reading.json, the page's Further reading list. That list is written into
 * index.html and README.md by scripts/reading-sync.mjs (npm run reading:write).
 *
 * Relevant sections were read from the catalog copies before the notes were written. DOI
 * metadata was verified with Crossref, or DataCite for the arXiv DOI, on 13 December 2026
 * (docs/doi-verification.json). */
export interface ReadingRecord {
  readonly label: string;
  readonly citation: string;
  readonly doi: string | null;
  readonly catalogId: string;
  readonly checkedUtc: string;
  readonly officialSource?: string;
  readonly linkLabel?: string;
  readonly noDoiReason?: string;
  readonly note: string;
}

export const READING_LIST: readonly ReadingRecord[] = readingList;

/** The Further reading entries the Challenge card also cites, by catalog id, and the short name
 * each card link shows. */
const SOURCES = {
  original: { catalogId: 'TP040', short: 'Halderman et al. (2008)' },
  fips197: { catalogId: 'CL11485', short: 'NIST FIPS 197 update 1 (2023)' },
} as const;

function paperFromList(name: keyof typeof SOURCES): ReadingPaper {
  const { catalogId, short } = SOURCES[name];
  const record = READING_LIST.find((entry) => entry.catalogId === catalogId);
  if (!record) throw new Error(`The Challenge cites ${catalogId}, which is not in src/reading.json.`);
  return {
    ...(record.doi ? { doi: record.doi } : { url: record.officialSource }),
    cite: record.citation.replace(/\.$/, ''),
    short,
    library: record.catalogId,
    checkedUtc: record.checkedUtc,
  };
}

/** What the Challenge card says about each source. Each sentence is also the "Challenge:" part
 * of that entry's note in src/reading.json. */
export const EXHIBIT_NOTES = {
  challenge: [
    {
      paper: 'original',
      why: 'The paper recovers AES keys from a decayed image of the expanded key, with no plaintext or ciphertext. This game asks you to do the same on a toy image.',
    },
    {
      paper: 'fips197',
      why: 'The standard defines the AES-128 key expansion. The page uses it to expand your key and check it against all 176 image bytes.',
    },
  ],
} as const;

const EXHIBIT_READING: ReadingData = {
  papers: { original: paperFromList('original'), fips197: paperFromList('fips197') },
  exhibits: EXHIBIT_NOTES,
  labels: {},
};

export function withReading(id: keyof typeof EXHIBIT_NOTES, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(EXHIBIT_READING, id, card);
}
