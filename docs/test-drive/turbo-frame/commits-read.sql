-- frame's commits by day, from x's traces: the gate queue's log names no repo. run: FROM_DAY=2026-11-26 TO_DAY=2026-12-10T12 duckdb < commits-read.sql
-- w the wait for a turn, h the hook and the commit, all in ms; landed commits only
create view c as
select start_time ts, duration_ms d,
  coalesce(list_filter("x.steps", lambda s: s.name = 'turn')[1].duration_ms, 0) w,
  list_filter("x.steps", lambda s: s.name = 'commit')[1].duration_ms h
from read_json(getenv('HOME') || '/.local/state/x/traces/*.jsonl', format = 'newline_delimited', ignore_errors = true,
  columns = {start_time: 'VARCHAR', name: 'VARCHAR', duration_ms: 'BIGINT', "x.flags": 'VARCHAR[]',
    "x.steps": 'STRUCT(name VARCHAR, duration_ms BIGINT)[]', "vcs.repository.name": 'VARCHAR', "process.exit.code": 'INT'})
where name = 'lane commit' and "vcs.repository.name" = 'frame' and "process.exit.code" = 0 and not list_contains("x.flags", 'dry')
  and start_time >= getenv('FROM_DAY') and start_time < getenv('TO_DAY');
select coalesce(substr(ts, 1, 10), 'all') as day, count(*) commits, round(median(d) / 1000, 1) median_s,
  round(quantile_cont(d, 0.9) / 1000, 1) p90_s, round(avg(w) / 1000, 1) waited_per_commit_s, round(sum(w) / 3.6e6, 2) waited_h,
  round(median(h) / 1000, 1) hook_median_s
from c group by rollup (substr(ts, 1, 10)) order by 1;
