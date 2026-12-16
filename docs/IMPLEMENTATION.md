# Fixture source and preview status

- The homepage follows the design and fixture content published by [MPL Season 3](https://mpl.mindpath.tech/#fixtures).
- The schedule contains 48 fixtures, 10 pools and 36 pool entries. It includes 15 Carrom, 11 Table Tennis, 19 Chess and 3 Cricket matches.
- The first and second qualifiers from each Table Tennis pool meet in cross-pool semi-finals at lunch on Friday, 18 December. The winners meet at tea.
- Cricket has two semi-finals and a final on Saturday, 19 December. Use **Draw semi-finals** or **Set semi-final teams manually** in the scorer. Publish both semi-final results to advance their winners to the final.
- Every imported match starts Scheduled. Lunch and Tea labels are preserved. The source gives the session labels without clock times.
- Anusha Yadav is paired with Pankaj Patel for Carrom fixtures M01 and M07.
- The admin dashboard uses the homepage CSS and offers fixture filters by date, sport and status, a schedule overview, roster management and result previews.
- The homepage fixtures, team totals and pool standings refresh from published Supabase data. The roster layout follows the source homepage.
- Carrom and Table Tennis player standings show wins and cumulative signed margins in coins and game points, respectively.
- The branch contains the preview implementation. Deployment and a hosted Season 3 import are separate steps.
