-- Let every age-range option the site offers actually be saved.
--
-- profiles.age_range was constrained in 0017 to '', 18-22, 23-25, 26-30, 31-35, 36-40, 41-50,
-- 51-60, 61-70, 71-80, 81+. The site (src/lib/profile-options.ts AGE_RANGES) offers
-- beis_medrash, kollel, 18-20, 21-23, 24-26, 27-30, 31-35, ... so a member choosing Beis Medrash,
-- Kollel, 18-20, 21-23 or 24-26 got a failed save.
--
-- The new list is the union of the two, so nothing already stored becomes invalid and no row is
-- changed: the legacy 18-22, 23-25 and 26-30 stay allowed (the site no longer offers them, and a
-- member who still has one keeps it until they choose a new range). Production holds only
-- '', 31-35, 36-40 and 81+ today. Privacy is untouched: no grant, policy, view or function changes
-- (hidden_fields and profile_age_ranges from 0071/0072 work on any value). Independent of 0072; may
-- run before or after it. Safe to re-run.
begin;
set local lock_timeout = '5s';

alter table public.profiles drop constraint if exists profiles_age_range_check;
alter table public.profiles
  add constraint profiles_age_range_check
  check (age_range in (
    '', 'beis_medrash', 'kollel',
    '18-20', '21-23', '24-26', '27-30',
    '31-35', '36-40', '41-50', '51-60', '61-70', '71-80', '81+',
    '18-22', '23-25', '26-30'
  ));

commit;
