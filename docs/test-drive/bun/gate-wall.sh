#!/bin/zsh
# a frame commit's gate wall time from gate-steps.log: per sha, the pre-commit phase (its test-commit row) plus the
# commit-msg phase (its commit-msg-lint row); p50 and p90 between two times, frame shas only
# usage: gate-wall.sh <from> <to>   e.g. gate-wall.sh '2026-11-23 15:09:02+02' '2026-11-30 15:09:02+02'
from=${1:?from} to=${2:?to}
work=$(mktemp -d "${TMPDIR:-/tmp}/gate-wall.XXXX")
trap 'rm -rf "$work"' EXIT
awk -F'\t' '$3=="commit" && ($8 ~ /test-commit/ || $8 ~ /commit-msg-lint/) {print $1"\t"$2"\t"$5"\t"($8 ~ /test-commit/ ? "pre" : "msg")}' \
  ~/.local/state/x/gate-steps.log > $work/phases.tsv
cut -f3 $work/phases.tsv | sort -u | git -C ~/frame cat-file --batch-check 2>/dev/null |
  awk '$2=="commit"{print substr($1,1,8)}' > $work/frame-shas.txt
duckdb -json -c "
with p as (select * from read_csv('$work/phases.tsv', delim='\t', header=false,
  columns={'t':'timestamptz','wall':'double','sha':'varchar','phase':'varchar'})),
c as (select sha, min(t) t, max(wall) filter (where phase='pre') pre, max(wall) filter (where phase='msg') msg
  from p where sha in (select column0 from read_csv('$work/frame-shas.txt', header=false, columns={'column0':'varchar'}))
  group by sha having pre is not null and msg is not null)
select count(*) commits, round(median(pre+msg),1) p50, round(quantile_cont(pre+msg,0.9),1) p90
from c where t >= timestamptz '$from' and t < timestamptz '$to'"
