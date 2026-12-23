import {
  renderReadingSection,
  withReadingNotes,
  type ReadingData,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';

/** Relevant sections were read from the catalog copies before these notes were
 * written. DOI metadata was verified with Crossref, or DataCite for the arXiv
 * DOI, on 13 December 2026. */
export const READING_DATA = {
  papers: {
    original: {
      url: 'https://www.usenix.org/conference/17th-usenix-security-symposium/lest-we-remember-cold-boot-attacks-encryption-keys',
      cite: 'J. Alex Halderman, Seth D. Schoen, Nadia Heninger, William Clarkson, William Paul, Joseph A. Calandrino, Ariel J. Feldman, Jacob Appelbaum and Edward W. Felten, “Lest We Remember: Cold Boot Attacks on Encryption Keys,” 17th USENIX Security Symposium, 2008, pp. 45–60',
      short: 'Halderman et al. (2008)',
      library: 'TP040',
      checkedUtc: '2026-12-13',
    },
    fips197: {
      doi: '10.6028/nist.fips.197-upd1',
      cite: 'National Institute of Standards and Technology (US), “Advanced Encryption Standard (AES),” Federal Information Processing Standards Publication 197, update 1, 2023',
      short: 'NIST FIPS 197 update 1 (2023)',
      library: 'CL11485',
      checkedUtc: '2026-12-13',
    },
    sat: {
      doi: '10.1109/securware.2010.42',
      cite: 'Abdel Alim Kamal and Amr M. Youssef, “Applications of SAT Solvers to AES Key Recovery from Decayed Key Schedule Images,” 2010 Fourth International Conference on Emerging Security Information, Systems and Technologies, 2010, pp. 216–220',
      short: 'Kamal and Youssef (2010)',
      library: 'CL4300',
      checkedUtc: '2026-12-13',
    },
    deep: {
      doi: '10.48550/arxiv.2106.04876',
      cite: 'Itamar Zimerman, Eliya Nachmani and Lior Wolf, “Recovering AES Keys with a Deep Cold Boot Attack,” arXiv, 2021',
      short: 'Zimerman, Nachmani and Wolf (2021)',
      library: 'ARX-2106.04876v1',
      checkedUtc: '2026-12-13',
    },
    polynomial: {
      doi: '10.1007/978-3-642-21554-4_4',
      cite: 'Martin Albrecht and Carlos Cid, “Cold Boot Key Recovery by Solving Polynomial Systems with Noise,” Lecture Notes in Computer Science, 2011, pp. 57–72',
      short: 'Albrecht and Cid (2011)',
      library: 'EP2011-0038',
      checkedUtc: '2026-12-13',
    },
  },
  exhibits: {
    schedule: [
      {
        paper: 'fips197',
        why: 'Sections 5.1–5.2 and Appendix A.1 define and exemplify the AES-128 key expansion used byte for byte by the first exhibit.',
      },
    ],
    decay: [
      {
        paper: 'original',
        why: 'Sections 3 and 5.1 give the remanence observations, asymmetric error model and mixed-ground-state limits that bound the decay dial.',
      },
    ],
    naive: [
      {
        paper: 'original',
        why: 'Section 5.1 gives the combinatorial key-search example that the exact naive-search counter reproduces.',
      },
    ],
    slice: [
      {
        paper: 'original',
        why: 'Section 5.2 develops the AES key-schedule redundancy that lets the slice search reject inconsistent byte candidates.',
      },
      {
        paper: 'sat',
        why: 'Sections III–IV encode the same decayed-schedule constraints for a SAT solver and report a distinct 10,000-trial recovery boundary.',
      },
    ],
    recover: [
      {
        paper: 'polynomial',
        why: 'Sections 2–4 formulate noisy AES-128 schedule recovery as weighted polynomial and mixed-integer optimization problems.',
      },
      {
        paper: 'deep',
        why: 'Sections 3–5 combine learned error correction with constraint solving for AES-256 and test reverse-flip noise omitted by this one-way toy.',
      },
    ],
    trials: [
      {
        paper: 'sat',
        why: 'The experimental section reports recovery rates over 10,000 trials, useful context for interpreting this browser’s much smaller measured sample.',
      },
    ],
    defends: [
      {
        paper: 'original',
        why: 'Section 8 separates screen lock, sleep, hibernation, full power-off and key-schedule caching countermeasures with their stated limits.',
      },
    ],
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
  },
  labels: {
    schedule: 'Exhibit 1 · The expanded key',
    decay: 'Exhibit 2 · Decay',
    naive: 'Exhibit 3 · Naive search',
    slice: 'Exhibit 4 · One slice',
    recover: 'Exhibit 5 · Full recovery',
    trials: 'Exhibit 6 · Many keys',
    defends: 'Exhibit 7 · What defends',
    challenge: 'Challenge',
  },
} as const satisfies ReadingData;

export function withReading(id: string, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(READING_DATA, id, card);
}

export function readingSectionMarkup(): string {
  return renderReadingSection(READING_DATA, {
    exhibitOrder: ['schedule', 'decay', 'naive', 'slice', 'recover', 'trials', 'defends', 'challenge'],
  });
}
