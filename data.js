/*
  MPL Season 03 — results
  ───────────────────────
  Coordinators: update the numbers below after each match, then commit and push.
  The leaderboard on the site rebuilds itself from this file.

  updated   Shown next to the live dot, e.g. 'Mon 14 Dec, 6:30 pm'. Leave '' until the first result.

  houses    House points earned in each game.

  players   Stats for each entry, keyed by the player's name exactly as it appears on the site.
            Carrom and table tennis pairs: use either partner's name.
            Players with no entry show zeros.

              carrom, tt, chess   { played: 0, won: 0, points: 0 }
              cricket             { runs: 0, wickets: 0 }
            How pools rank:
              carrom   wins, then points (points = net coin points)
              tt       wins, then points (points = point difference, +/-)
              chess    points, then wins

  pools     Group-stage pools. A game listed here shows its pools on the leaderboard
            instead of one long list. Name each entry the way it appears on the site.

  Example:
    carrom: {
      'Vanshika Jain': { played: 2, won: 1, points: 2 },
    },
    cricket: {
      'Alok Chaturvedi': { runs: 24, wickets: 1 },
    },
*/
window.MPL_RESULTS = {
  updated: '',

  houses: {
    wanda:   { carrom: 0, tt: 0, chess: 0, cricket: 0 },
    thor:    { carrom: 0, tt: 0, chess: 0, cricket: 0 },
    ironman: { carrom: 0, tt: 0, chess: 0, cricket: 0 },
    loki:    { carrom: 0, tt: 0, chess: 0, cricket: 0 },
  },

  pools: {
    carrom: {
      'Pool A': [
        { pair: 'Anusha Yadav & Pankaj Patel', level: 'Strong' },
        { pair: 'Suraj Kharsodiya & Ishita Jain', level: 'Strong' },
        { pair: 'Chetan Mandloi & Ansh Agrawal', level: 'Intermediate' },
      ],
      'Pool B': [
        { pair: 'Ajit Sharan & Himanshu Chandrol', level: 'Strong' },
        { pair: 'Harshita Vaishnav & Ojaswa Dubey', level: 'Strong' },
        { pair: 'Vinay Panwar & Amit Rai', level: 'Intermediate' },
      ],
      'Pool C': [
        { pair: 'Kirtiraj Chouhan & Shivani Soni', level: 'Strong' },
        { pair: 'Vikas Patidar & Shubham Bansod', level: 'Strong' },
        { pair: 'Aman Tomar & Priti Vishwakarma', level: 'Intermediate' },
      ],
      'Pool D': [
        { pair: 'Kratika Gupta & Prayag Bhawsar', level: 'Strong' },
        { pair: 'Vanshika Jain & Raj Yadav', level: 'Strong' },
        { pair: 'Anjali Rathore & Adesh Kumar Vishwakarma', level: 'Intermediate' },
      ],
    },
    tt: {
      'Pool A': [
        { pair: 'Vikash Kushwaha & Suyash Tripathi' },
        { pair: 'Gurusharan Singh Rajput & Suraj Choudhary' },
        { pair: 'Nikhil Pathade & Divya Singhal' },
        { pair: 'Mohit Patidar & Gopal Kharsodiya' },
      ],
      'Pool B': [
        { pair: 'Trashika Mukati & Vishal Parmar' },
        { pair: 'Sagar Sain & Rohan Sohani' },
        { pair: 'Mayank Tamrkar & Karishma Saklecha' },
        { pair: 'Aman Patel & Harshwardhan Songirkar' },
      ],
    },
    chess: {
      'Pool A': [{ pair: 'Vikash Kushwaha' }, { pair: 'Aman Tomar' }, { pair: 'Adesh Kumar Vishwakarma' }, { pair: 'Mohit Patidar' }],
      'Pool B': [{ pair: 'Alok Chaturvedi' }, { pair: 'Suraj Choudhary' }, { pair: 'Nikhil Pathade' }, { pair: 'Aman Patel' }],
      'Pool C': [{ pair: 'Ojaswa Dubey' }, { pair: 'Sagar Sain' }, { pair: 'Mayank Tamrkar' }, { pair: 'Ashish Sharma' }],
      'Pool D': [{ pair: 'Raj Yadav' }, { pair: 'Vivek Patidar' }, { pair: 'Lavish Dani' }, { pair: 'Harshwardhan Songirkar' }],
    },
  },

  players: {
    carrom: {},
    tt: {},
    chess: {},
    cricket: {},
  },
};
