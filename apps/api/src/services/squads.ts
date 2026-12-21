export interface TeamSquad {
  code: string;
  batters: readonly string[];
  bowlers: readonly string[];
}

export const TEAM_SQUADS: Record<string, TeamSquad> = {
  IND: {
    code: 'IND',
    batters: [
      'R. Sharma',
      'Y. Jaiswal',
      'V. Kohli',
      'S. Yadav',
      'H. Pandya',
      'R. Pant',
      'R. Jadeja',
      'A. Patel',
      'J. Bumrah',
      'A. Singh',
      'M. Siraj',
    ],
    bowlers: ['J. Bumrah', 'A. Singh', 'M. Siraj', 'H. Pandya', 'A. Patel'],
  },
  AUS: {
    code: 'AUS',
    batters: [
      'T. Head',
      'M. Marsh',
      'G. Maxwell',
      'M. Stoinis',
      'T. David',
      'J. Inglis',
      'M. Wade',
      'P. Cummins',
      'M. Starc',
      'A. Zampa',
      'J. Hazlewood',
    ],
    bowlers: ['M. Starc', 'P. Cummins', 'J. Hazlewood', 'A. Zampa', 'G. Maxwell'],
  },
  ENG: {
    code: 'ENG',
    batters: [
      'P. Salt',
      'J. Buttler',
      'W. Jacks',
      'J. Bairstow',
      'H. Brook',
      'L. Livingstone',
      'S. Curran',
      'M. Ali',
      'J. Archer',
      'A. Rashid',
      'M. Wood',
    ],
    bowlers: ['J. Archer', 'M. Wood', 'S. Curran', 'A. Rashid', 'M. Ali'],
  },
  SA: {
    code: 'SA',
    batters: [
      'Q. de Kock',
      'R. Hendricks',
      'A. Markram',
      'T. Stubbs',
      'H. Klaasen',
      'D. Miller',
      'M. Jansen',
      'K. Maharaj',
      'K. Rabada',
      'A. Nortje',
      'T. Shamsi',
    ],
    bowlers: ['K. Rabada', 'A. Nortje', 'M. Jansen', 'K. Maharaj', 'T. Shamsi'],
  },
  PAK: {
    code: 'PAK',
    batters: [
      'B. Azam',
      'M. Rizwan',
      'F. Zaman',
      'U. Khan',
      'I. Ahmed',
      'S. Khan',
      'I. Wasim',
      'S. Afridi',
      'N. Shah',
      'H. Rauf',
      'M. Amir',
    ],
    bowlers: ['S. Afridi', 'N. Shah', 'H. Rauf', 'S. Khan', 'I. Wasim'],
  },
  NZ: {
    code: 'NZ',
    batters: [
      'F. Allen',
      'D. Conway',
      'K. Williamson',
      'R. Ravindra',
      'D. Mitchell',
      'G. Phillips',
      'M. Santner',
      'T. Southee',
      'T. Boult',
      'L. Ferguson',
      'M. Henry',
    ],
    bowlers: ['T. Boult', 'L. Ferguson', 'T. Southee', 'M. Santner', 'M. Henry'],
  },
};

export function getSquad(teamCode: string): TeamSquad {
  const found = TEAM_SQUADS[teamCode.toUpperCase()];
  if (found) return found;
  return {
    code: teamCode,
    batters: Array.from({ length: 11 }, (_, i) => `${teamCode} Batter ${i + 1}`),
    bowlers: Array.from({ length: 5 }, (_, i) => `${teamCode} Bowler ${i + 1}`),
  };
}
