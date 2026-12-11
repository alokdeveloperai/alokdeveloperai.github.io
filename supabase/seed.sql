-- Roster transcribed from the original public Season 3 page. Review before publication.
-- Import once. If the season already exists this script exits without overwriting edits.
begin;
do $seed$
declare v_season uuid;
begin
insert into public.seasons(slug,name,starts_on,ends_on,time_zone)
  values ('season-3','Season 03','2026-12-14','2026-12-19','Asia/Kolkata')
  on conflict (slug) do nothing returning id into v_season;
if v_season is null then return; end if;

insert into public.sports(season_id,code,name,format_label,rules)
select v_season,code,name,format_label,case code
  when 'carrom' then 'Doubles. Maximum match duration is 15 minutes.'
  when 'tt' then 'Doubles. 21-point games. Best-of-three final.'
  when 'chess' then 'Individual. Pool scoring: 1 win, 0.5 draw, 0 loss. Draws are allowed in pool and league matches. Only league draws award team points.'
  else 'Team cricket. Record runs, wickets and overs.' end from (values
  ('carrom','Carrom','Doubles'),
  ('tt','Table tennis','Doubles'),
  ('chess','Chess','Individual'),
  ('cricket','Cricket','T10')
) data(code,name,format_label);

insert into public.scoring_rules(season_id,sport_id,stage,pool_win,pool_draw,pool_loss)
select v_season,id,'all',1,0.5,0 from public.sports where season_id = v_season and code = 'chess';

insert into public.teams(season_id,slug,name,color_label,color,display_order)
select v_season,slug,name,color_label,color,display_order from (values
  ('wanda','Wanda','Red','#d93f2c',1),
  ('thor','Thor','Blue','#426a93',2),
  ('ironman','Ironman','Yellow','#e2b83f',3),
  ('loki','Loki','Green','#477656',4)
) data(slug,name,color_label,color,display_order);

create temporary table mpl_seed_players(name text,slug text) on commit drop;
insert into mpl_seed_players values
  ('Vanshika Jain','wanda'),
  ('Raj Yadav','wanda'),
  ('Rohit','wanda'),
  ('Pankaj Patel','wanda'),
  ('Harshita Vaishnav','wanda'),
  ('Ojaswa Dubey','wanda'),
  ('Ajit Sharan','thor'),
  ('Himanshu Chandrol','thor'),
  ('Aman Tomar','thor'),
  ('Priti Vishwakarma','thor'),
  ('Kratika Gupta','thor'),
  ('Prayag Bhawsar','thor'),
  ('Vikas Patidar','ironman'),
  ('Shubham Bansod','ironman'),
  ('Chetan Mandloi','ironman'),
  ('Ansh Agrawal','ironman'),
  ('Anjali Rathore','ironman'),
  ('Adesh K. Vishwakarma','ironman'),
  ('Kirtiraj Chouhan','loki'),
  ('Shivani Soni','loki'),
  ('Vinay Panwar','loki'),
  ('Amit Rai','loki'),
  ('Suraj Kharsodiya','loki'),
  ('Ishita Jain','loki'),
  ('Trashika Mukati','wanda'),
  ('Vishal Parmar','wanda'),
  ('Vikash Kushwaha','wanda'),
  ('Suyash Tripathi','wanda'),
  ('Sagar Sain','thor'),
  ('Rohan Sohani','thor'),
  ('Gurusharan S. Rajput','thor'),
  ('Suraj Choudhary','thor'),
  ('Mayank Tamrkar','ironman'),
  ('Karishma Saklecha','ironman'),
  ('Nikhil Pathade','ironman'),
  ('Divya','ironman'),
  ('Mohit Patidar','loki'),
  ('Gopal Kharsodiya','loki'),
  ('Aman Patel','loki'),
  ('Harshwardhan Songirkar','loki'),
  ('Alok Chaturvedi','wanda'),
  ('Vivek Patidar','thor'),
  ('Lavish Dani','ironman'),
  ('Ashish Sharma','loki'),
  ('Krishan','wanda');

insert into public.players(season_id,name) select v_season,name from mpl_seed_players;
insert into public.team_members(season_id,player_id,team_id)
select v_season,p.id,t.id from mpl_seed_players d
join public.players p on p.season_id = v_season and p.name = d.name
join public.teams t on t.season_id = v_season and t.slug = d.slug;

create temporary table mpl_seed_entries(code text,slug text,number int,id uuid default gen_random_uuid()) on commit drop;
insert into mpl_seed_entries(code,slug,number) values
  ('carrom','wanda',1),
  ('carrom','wanda',2),
  ('carrom','wanda',3),
  ('carrom','thor',1),
  ('carrom','thor',2),
  ('carrom','thor',3),
  ('carrom','ironman',1),
  ('carrom','ironman',2),
  ('carrom','ironman',3),
  ('carrom','loki',1),
  ('carrom','loki',2),
  ('carrom','loki',3),
  ('tt','wanda',1),
  ('tt','wanda',2),
  ('tt','thor',1),
  ('tt','thor',2),
  ('tt','ironman',1),
  ('tt','ironman',2),
  ('tt','loki',1),
  ('tt','loki',2),
  ('chess','wanda',1),
  ('chess','wanda',2),
  ('chess','wanda',3),
  ('chess','wanda',4),
  ('chess','thor',1),
  ('chess','thor',2),
  ('chess','thor',3),
  ('chess','thor',4),
  ('chess','ironman',1),
  ('chess','ironman',2),
  ('chess','ironman',3),
  ('chess','ironman',4),
  ('chess','loki',1),
  ('chess','loki',2),
  ('chess','loki',3),
  ('chess','loki',4),
  ('cricket','wanda',1),
  ('cricket','thor',1),
  ('cricket','ironman',1),
  ('cricket','loki',1);

insert into public.entries(id,season_id,sport_id,team_id)
select d.id,v_season,s.id,t.id from mpl_seed_entries d
join public.sports s on s.season_id = v_season and s.code = d.code
join public.teams t on t.season_id = v_season and t.slug = d.slug;

insert into public.entry_members(season_id,sport_id,team_id,entry_id,player_id,position,tier)
select v_season,e.sport_id,e.team_id,e.id,p.id,m.position,m.tier from (values
  ('carrom','wanda',1,'Vanshika Jain',1,'B'),
  ('carrom','wanda',1,'Raj Yadav',2,'A'),
  ('carrom','wanda',2,'Rohit',1,'B'),
  ('carrom','wanda',2,'Pankaj Patel',2,'I'),
  ('carrom','wanda',3,'Harshita Vaishnav',1,'I'),
  ('carrom','wanda',3,'Ojaswa Dubey',2,'I'),
  ('carrom','thor',1,'Ajit Sharan',1,'B'),
  ('carrom','thor',1,'Himanshu Chandrol',2,'A'),
  ('carrom','thor',2,'Aman Tomar',1,'I'),
  ('carrom','thor',2,'Priti Vishwakarma',2,'B'),
  ('carrom','thor',3,'Kratika Gupta',1,'I'),
  ('carrom','thor',3,'Prayag Bhawsar',2,'I'),
  ('carrom','ironman',1,'Vikas Patidar',1,'I'),
  ('carrom','ironman',1,'Shubham Bansod',2,'I'),
  ('carrom','ironman',2,'Chetan Mandloi',1,'B'),
  ('carrom','ironman',2,'Ansh Agrawal',2,'I'),
  ('carrom','ironman',3,'Anjali Rathore',1,'B'),
  ('carrom','ironman',3,'Adesh K. Vishwakarma',2,'I'),
  ('carrom','loki',1,'Kirtiraj Chouhan',1,'I'),
  ('carrom','loki',1,'Shivani Soni',2,'I'),
  ('carrom','loki',2,'Vinay Panwar',1,'B'),
  ('carrom','loki',2,'Amit Rai',2,'I'),
  ('carrom','loki',3,'Suraj Kharsodiya',1,'I'),
  ('carrom','loki',3,'Ishita Jain',2,'B'),
  ('tt','wanda',1,'Trashika Mukati',1,'B'),
  ('tt','wanda',1,'Vishal Parmar',2,'A'),
  ('tt','wanda',2,'Vikash Kushwaha',1,'B'),
  ('tt','wanda',2,'Suyash Tripathi',2,'I'),
  ('tt','thor',1,'Sagar Sain',1,'I'),
  ('tt','thor',1,'Rohan Sohani',2,'I'),
  ('tt','thor',2,'Gurusharan S. Rajput',1,'I'),
  ('tt','thor',2,'Suraj Choudhary',2,'A'),
  ('tt','ironman',1,'Mayank Tamrkar',1,'A'),
  ('tt','ironman',1,'Karishma Saklecha',2,'B'),
  ('tt','ironman',2,'Nikhil Pathade',1,'B'),
  ('tt','ironman',2,'Divya',2,'A'),
  ('tt','loki',1,'Mohit Patidar',1,'A'),
  ('tt','loki',1,'Gopal Kharsodiya',2,'I'),
  ('tt','loki',2,'Aman Patel',1,'I'),
  ('tt','loki',2,'Harshwardhan Songirkar',2,'I'),
  ('chess','wanda',1,'Vikash Kushwaha',1,'A'),
  ('chess','wanda',2,'Raj Yadav',1,'B'),
  ('chess','wanda',3,'Ojaswa Dubey',1,'I'),
  ('chess','wanda',4,'Alok Chaturvedi',1,'I'),
  ('chess','thor',1,'Suraj Choudhary',1,'A'),
  ('chess','thor',2,'Aman Tomar',1,'B'),
  ('chess','thor',3,'Sagar Sain',1,'B'),
  ('chess','thor',4,'Vivek Patidar',1,'I'),
  ('chess','ironman',1,'Lavish Dani',1,'A'),
  ('chess','ironman',2,'Adesh K. Vishwakarma',1,'I'),
  ('chess','ironman',3,'Mayank Tamrkar',1,'I'),
  ('chess','ironman',4,'Nikhil Pathade',1,'B'),
  ('chess','loki',1,'Ashish Sharma',1,'A'),
  ('chess','loki',2,'Mohit Patidar',1,'B'),
  ('chess','loki',3,'Aman Patel',1,'I'),
  ('chess','loki',4,'Harshwardhan Songirkar',1,'B'),
  ('cricket','wanda',1,'Alok Chaturvedi',1,null),
  ('cricket','wanda',1,'Harshita Vaishnav',2,null),
  ('cricket','wanda',1,'Ojaswa Dubey',3,null),
  ('cricket','wanda',1,'Pankaj Patel',4,null),
  ('cricket','wanda',1,'Raj Yadav',5,null),
  ('cricket','wanda',1,'Suyash Tripathi',6,null),
  ('cricket','wanda',1,'Vanshika Jain',7,null),
  ('cricket','wanda',1,'Vikash Kushwaha',8,null),
  ('cricket','wanda',1,'Vishal Parmar',9,null),
  ('cricket','wanda',1,'Krishan',10,null),
  ('cricket','thor',1,'Ajit Sharan',1,null),
  ('cricket','thor',1,'Aman Tomar',2,null),
  ('cricket','thor',1,'Gurusharan S. Rajput',3,null),
  ('cricket','thor',1,'Himanshu Chandrol',4,null),
  ('cricket','thor',1,'Kratika Gupta',5,null),
  ('cricket','thor',1,'Prayag Bhawsar',6,null),
  ('cricket','thor',1,'Rohan Sohani',7,null),
  ('cricket','thor',1,'Sagar Sain',8,null),
  ('cricket','thor',1,'Suraj Choudhary',9,null),
  ('cricket','thor',1,'Vivek Patidar',10,null),
  ('cricket','ironman',1,'Adesh K. Vishwakarma',1,null),
  ('cricket','ironman',1,'Anjali Rathore',2,null),
  ('cricket','ironman',1,'Ansh Agrawal',3,null),
  ('cricket','ironman',1,'Divya',4,null),
  ('cricket','ironman',1,'Karishma Saklecha',5,null),
  ('cricket','ironman',1,'Lavish Dani',6,null),
  ('cricket','ironman',1,'Mayank Tamrkar',7,null),
  ('cricket','ironman',1,'Nikhil Pathade',8,null),
  ('cricket','ironman',1,'Shubham Bansod',9,null),
  ('cricket','ironman',1,'Vikas Patidar',10,null),
  ('cricket','loki',1,'Aman Patel',1,null),
  ('cricket','loki',1,'Amit Rai',2,null),
  ('cricket','loki',1,'Ashish Sharma',3,null),
  ('cricket','loki',1,'Gopal Kharsodiya',4,null),
  ('cricket','loki',1,'Harshwardhan Songirkar',5,null),
  ('cricket','loki',1,'Ishita Jain',6,null),
  ('cricket','loki',1,'Mohit Patidar',7,null),
  ('cricket','loki',1,'Shivani Soni',8,null),
  ('cricket','loki',1,'Suraj Kharsodiya',9,null),
  ('cricket','loki',1,'Vinay Panwar',10,null)
) m(code,slug,entry_number,name,position,tier)
join mpl_seed_entries d on (d.code,d.slug,d.number) = (m.code,m.slug,m.entry_number)
join public.entries e on e.id = d.id
join public.players p on p.season_id = v_season and p.name = m.name;
end $seed$;
commit;
