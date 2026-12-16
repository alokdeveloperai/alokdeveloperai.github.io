/*
  MPL Season 03 — fixtures
  ────────────────────────
  One line per match. The "Save the week" section shows them for the selected day.

  day       Date in December (14–19)
  session   'Lunch' or 'Tea'
  sport     'carrom', 'tt', 'chess' or 'cricket'
  stage     Pool or round, e.g. 'Pool A', 'Semi-final 1', 'Grand Final'
  a, b      The two sides. For a slot without named sides yet, use text instead.
  tbd       true when the sides are decided by earlier results
  winner    Optional. Set to 'a' or 'b' once the match is played.
  score     Optional, e.g. '29–12'.
*/
window.MPL_FIXTURES = [
  // ── Carrom · 4 pools, 12 pairs, 15 matches · 20-minute slots
  { id: 'M01', day: 14, session: 'Lunch', sport: 'carrom', stage: 'Pool A', a: 'Anusha Yadav & Pankaj', b: 'Chetan & Ansh' },
  { id: 'M02', day: 14, session: 'Lunch', sport: 'carrom', stage: 'Pool B', a: 'Ajit & Himanshu', b: 'Harshita & Ojaswa' },
  { id: 'M03', day: 14, session: 'Tea',   sport: 'carrom', stage: 'Pool C', a: 'Kirtiraj & Shivani', b: 'Aman Tomar & Priti' },
  { id: 'M04', day: 15, session: 'Lunch', sport: 'carrom', stage: 'Pool A', a: 'Suraj K & Ishita', b: 'Chetan & Ansh' },
  { id: 'M05', day: 15, session: 'Lunch', sport: 'carrom', stage: 'Pool B', a: 'Harshita & Ojaswa', b: 'Vinay & Amit' },
  { id: 'M06', day: 15, session: 'Tea',   sport: 'carrom', stage: 'Pool D', a: 'Vanshika & Raj', b: 'Anjali & Adesh' },
  { id: 'M07', day: 16, session: 'Lunch', sport: 'carrom', stage: 'Pool A', a: 'Anusha Yadav & Pankaj', b: 'Suraj K & Ishita' },
  { id: 'M08', day: 16, session: 'Lunch', sport: 'carrom', stage: 'Pool C', a: 'Kirtiraj & Shivani', b: 'Vikas & Shubham' },
  { id: 'M09', day: 16, session: 'Tea',   sport: 'carrom', stage: 'Pool D', a: 'Kratika & Prayag', b: 'Vanshika & Raj' },
  { id: 'M10', day: 17, session: 'Lunch', sport: 'carrom', stage: 'Pool B', a: 'Ajit & Himanshu', b: 'Vinay & Amit' },
  { id: 'M11', day: 17, session: 'Lunch', sport: 'carrom', stage: 'Pool C', a: 'Vikas & Shubham', b: 'Aman Tomar & Priti' },
  { id: 'M12', day: 17, session: 'Tea',   sport: 'carrom', stage: 'Pool D', a: 'Kratika & Prayag', b: 'Anjali & Adesh' },
  { id: 'M13', day: 18, session: 'Lunch', sport: 'carrom', stage: 'Semi-final 1', a: 'Pool A winner', b: 'Pool B winner', tbd: true },
  { id: 'M14', day: 18, session: 'Lunch', sport: 'carrom', stage: 'Semi-final 2', a: 'Pool C winner', b: 'Pool D winner', tbd: true },
  { id: 'M15', day: 18, session: 'Tea',   sport: 'carrom', stage: 'Grand Final', a: 'M13 winner', b: 'M14 winner', tbd: true },

  // ── Table tennis · 8 pairs, 2 pools, 11 matches
  { id: 'TT01', day: 14, session: 'Lunch', sport: 'tt', stage: 'Pool A', a: 'Vikash & Suyash', b: 'Gurusharan & Suraj C' },
  { id: 'TT02', day: 14, session: 'Tea',   sport: 'tt', stage: 'Pool A', a: 'Nikhil & Divya', b: 'Mohit & Gopal' },
  { id: 'TT03', day: 15, session: 'Lunch', sport: 'tt', stage: 'Pool B', a: 'Trashika & Vishal', b: 'Sagar & Rohan' },
  { id: 'TT04', day: 15, session: 'Tea',   sport: 'tt', stage: 'Pool B', a: 'Mayank & Karishma', b: 'Aman Patel & Harshwardhan' },
  { id: 'TT05', day: 16, session: 'Lunch', sport: 'tt', stage: 'Pool A', a: 'TT01 winner', b: 'TT02 winner', tbd: true },
  { id: 'TT06', day: 16, session: 'Tea',   sport: 'tt', stage: 'Pool A', a: 'TT01 loser', b: 'TT02 loser', tbd: true },
  { id: 'TT07', day: 17, session: 'Lunch', sport: 'tt', stage: 'Pool B', a: 'TT03 winner', b: 'TT04 winner', tbd: true },
  { id: 'TT08', day: 17, session: 'Tea',   sport: 'tt', stage: 'Pool B', a: 'TT03 loser', b: 'TT04 loser', tbd: true },
  { id: 'TT-SF1', day: 18, session: 'Lunch', sport: 'tt', stage: 'Semi-final 1', a: 'Pool A qualifier 1', b: 'Pool B qualifier 2', tbd: true },
  { id: 'TT-SF2', day: 18, session: 'Lunch', sport: 'tt', stage: 'Semi-final 2', a: 'Pool B qualifier 1', b: 'Pool A qualifier 2', tbd: true },
  { id: 'TT09', day: 18, session: 'Tea', sport: 'tt', stage: 'Grand Final', a: 'Winner of TT-SF1', b: 'Winner of TT-SF2', tbd: true },

  // ── Chess · 16 players, 4 pools, 19 matches
  { id: 'CH01', day: 14, session: 'Lunch', sport: 'chess', stage: 'Pool A', a: 'Vikash Kushwaha', b: 'Aman Tomar' },
  { id: 'CH02', day: 14, session: 'Lunch', sport: 'chess', stage: 'Pool B', a: 'Alok Chaturvedi', b: 'Suraj Choudhary' },
  { id: 'CH03', day: 14, session: 'Tea',   sport: 'chess', stage: 'Pool C', a: 'Mayank Tamrkar', b: 'Ashish Sharma' },
  { id: 'CH04', day: 14, session: 'Tea',   sport: 'chess', stage: 'Pool D', a: 'Raj Yadav', b: 'Vivek Patidar' },
  { id: 'CH05', day: 15, session: 'Lunch', sport: 'chess', stage: 'Pool A', a: 'Adesh Kumar Vishwakarma', b: 'Mohit Patidar' },
  { id: 'CH06', day: 15, session: 'Lunch', sport: 'chess', stage: 'Pool B', a: 'Nikhil Pathade', b: 'Aman Patel' },
  { id: 'CH07', day: 15, session: 'Tea',   sport: 'chess', stage: 'Pool D', a: 'Lavish Dani', b: 'Harshwardhan Songirkar' },
  { id: 'CH08', day: 15, session: 'Tea',   sport: 'chess', stage: 'Pool C', a: 'Ojaswa Dubey', b: 'Sagar Sain' },
  { id: 'CH09', day: 16, session: 'Lunch', sport: 'chess', stage: 'Pool A', text: 'Top two · Winners bracket', tbd: true },
  { id: 'CH10', day: 16, session: 'Lunch', sport: 'chess', stage: 'Pool B', text: 'Top two · Winners bracket', tbd: true },
  { id: 'CH11', day: 16, session: 'Tea',   sport: 'chess', stage: 'Pool C', text: 'Top two · Winners bracket', tbd: true },
  { id: 'CH12', day: 16, session: 'Tea',   sport: 'chess', stage: 'Pool D', text: 'Top two · Winners bracket', tbd: true },
  { id: 'CH13', day: 17, session: 'Lunch', sport: 'chess', stage: 'Pool C', text: 'Bottom two · Losers bracket', tbd: true },
  { id: 'CH14', day: 17, session: 'Lunch', sport: 'chess', stage: 'Pool D', text: 'Bottom two · Losers bracket', tbd: true },
  { id: 'CH15', day: 17, session: 'Tea',   sport: 'chess', stage: 'Pool B', text: 'Bottom two · Losers bracket', tbd: true },
  { id: 'CH16', day: 17, session: 'Tea',   sport: 'chess', stage: 'Pool A', text: 'Bottom two · Losers bracket', tbd: true },
  { id: 'CH17', day: 18, session: 'Lunch', sport: 'chess', stage: 'Semi-final 1', a: 'Pool A qualifier', b: 'Pool C qualifier', tbd: true },
  { id: 'CH18', day: 18, session: 'Lunch', sport: 'chess', stage: 'Semi-final 2', a: 'Pool B qualifier', b: 'Pool D qualifier', tbd: true },
  { id: 'CH19', day: 18, session: 'Tea',   sport: 'chess', stage: 'Grand Final', a: 'CH17 winner', b: 'CH18 winner', tbd: true },

  // ── Cricket · Saturday playoffs
  { id: 'CR-SF1', day: 19, session: 'Time to be decided', sport: 'cricket', stage: 'Semi-final 1', text: 'Teams to be decided by random draw.', tbd: true },
  { id: 'CR-SF2', day: 19, session: 'Time to be decided', sport: 'cricket', stage: 'Semi-final 2', text: 'Teams to be decided by random draw.', tbd: true },
  { id: 'CR-F', day: 19, session: 'Time to be decided', sport: 'cricket', stage: 'Final', a: 'Winner of CR-SF1', b: 'Winner of CR-SF2', tbd: true },
];

// Full roster names used to retain the published card labels for matching entries.
window.MPL_FIXTURE_ENTRIES = {
  M01: ["Anusha Yadav & Pankaj Patel", "Chetan Mandloi & Ansh Agrawal"],
  M02: ["Ajit Sharan & Himanshu Chandrol", "Harshita Vaishnav & Ojaswa Dubey"],
  M03: ["Kirtiraj Chouhan & Shivani Soni", "Aman Tomar & Priti Vishwakarma"],
  M04: ["Suraj Kharsodiya & Ishita Jain", "Chetan Mandloi & Ansh Agrawal"],
  M05: ["Harshita Vaishnav & Ojaswa Dubey", "Vinay Panwar & Amit Rai"],
  M06: ["Vanshika Jain & Raj Yadav", "Anjali Rathore & Adesh Kumar Vishwakarma"],
  M07: ["Anusha Yadav & Pankaj Patel", "Suraj Kharsodiya & Ishita Jain"],
  M08: ["Kirtiraj Chouhan & Shivani Soni", "Vikas Patidar & Shubham Bansod"],
  M09: ["Kratika Gupta & Prayag Bhawsar", "Vanshika Jain & Raj Yadav"],
  M10: ["Ajit Sharan & Himanshu Chandrol", "Vinay Panwar & Amit Rai"],
  M11: ["Vikas Patidar & Shubham Bansod", "Aman Tomar & Priti Vishwakarma"],
  M12: ["Kratika Gupta & Prayag Bhawsar", "Anjali Rathore & Adesh Kumar Vishwakarma"],
  TT01: ["Vikash Kushwaha & Suyash Tripathi", "Gurusharan Singh Rajput & Suraj Choudhary"],
  TT02: ["Nikhil Pathade & Divya Singhal", "Mohit Patidar & Gopal Kharsodiya"],
  TT03: ["Trashika Mukati & Vishal Parmar", "Sagar Sain & Rohan Sohani"],
  TT04: ["Mayank Tamrkar & Karishma Saklecha", "Aman Patel & Harshwardhan Songirkar"],
  CH01: ["Vikash Kushwaha", "Aman Tomar"],
  CH02: ["Alok Chaturvedi", "Suraj Choudhary"],
  CH03: ["Mayank Tamrkar", "Ashish Sharma"],
  CH04: ["Raj Yadav", "Vivek Patidar"],
  CH05: ["Adesh Kumar Vishwakarma", "Mohit Patidar"],
  CH06: ["Nikhil Pathade", "Aman Patel"],
  CH07: ["Lavish Dani", "Harshwardhan Songirkar"],
  CH08: ["Ojaswa Dubey", "Sagar Sain"],
};
