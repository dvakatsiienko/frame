create table g as select * from read_csv(getenv('HOME') || '/.local/state/x/gate-steps.log', delim='\t', header=false, columns={'ts':'VARCHAR','load':'DOUBLE','kind':'VARCHAR','ref':'VARCHAR','sha':'VARCHAR','secs':'DOUBLE','code':'VARCHAR','step':'VARCHAR','cpu':'VARCHAR','remote':'VARCHAR'}, null_padding=true, ignore_errors=true, quote='', strict_mode=false, auto_detect=false);
create table w as select * from g where ts >= '2026-11-30' and ts < '2026-12-14T17:20';
select 'twin ran' k, count(*) n, round(median(secs),1) med, round(avg(secs),1) mean, round(quantile_cont(secs,0.9),1) p90 from w where step='test:twin' and kind='push'
union all select 'twin skipped', count(*), null, null, null from w where step='test:twin:skipped'
union all select 'x-go at commit (ran, >5s)', count(*), round(median(secs),1), round(avg(secs),1), round(quantile_cont(secs,0.9),1) from w where kind='commit' and step like '%test-cpu-budget.sh --log-only x-go%' and secs>5
union all select 'x-go at commit all rows', count(*), round(median(secs),1), round(avg(secs),1), sum(secs) from w where kind='commit' and step like '%test-cpu-budget.sh --log-only x-go%'
union all select 'mods vitest at commit', count(*), round(median(secs),1), round(avg(secs),1), sum(secs) from w where kind='commit' and step like '%vitest run home/.claude/plugin-x/mods/%'
union all select 'days', count(distinct substr(ts,1,10)), null,null,null from w;
