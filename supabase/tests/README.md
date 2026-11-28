# Database tests

`scripts/test-db.sh` (`npm run test:db`) applies `supabase_shim.sql` and the migrations to a throwaway
database, then runs every `NNN_<feature>.sql` file here in name order, in one psql session. Each check
is `select t.ok(<condition>, '<label>')`, which raises on failure and stops the run with the file and
line. Helpers (`t.as_user`, `t.ok`, `t.err`), the fixture users and listings, and the scratch table
`seen` are in `000_setup.sql`.

## Adding tests

- **Changing an existing feature:** add checks to that feature's file.
- **New feature:** add a new file `NNN_<feature>.sql`, with `NNN` ten more than the
  last file on main (today `190`), and a two-line header comment like the others. Two pull requests
  that pick the same number do not conflict: the files have different names and run in name order.
- Start the file from a known state (`reset role;`) and undo the settings you change (for example
  `app_settings` switches, suspensions) at the end, so the order of new files does not matter.
- Prefer your own fixture rows (new user ids) over the shared ones when a check changes their state.
- Do not create one test file per check, and do not edit `000_setup.sql` for one feature's fixtures.
