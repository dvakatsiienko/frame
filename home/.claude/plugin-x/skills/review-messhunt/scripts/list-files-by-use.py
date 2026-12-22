# every tracked file of a repo with its size, last touch and who names it, for a mess hunt; no file body is printed
# usage: uv run -q python -I list-files-by-use.py <repo> <out dir>
import collections, hashlib, os, re, subprocess, sys
R, D = sys.argv[1], sys.argv[2]
sh=lambda *a: subprocess.run(a,cwd=R,capture_output=True,text=True).stdout
fs=[f for f in sh('git','ls-files','-z').split('\0') if f]
last={}
day=None
for l in sh('git','-c','core.quotepath=off','log','--format=@%cs','--name-only','--no-renames').split('\n'):
    if l.startswith('@'): day=l[1:]
    elif l and l not in last: last[l]=day
tok=re.compile(r'[A-Za-z0-9_][A-Za-z0-9_.\-]*')
by=collections.defaultdict(set)
for f in fs:
    p=os.path.join(R,f)
    if os.path.islink(p) or not os.path.isfile(p) or os.path.getsize(p)>2_000_000: continue
    if '/pocket/' in f or '/gazette/' in f: continue   # history names dead things
    try: s=open(p,encoding='utf-8').read()
    except Exception: continue
    for t in set(tok.findall(s)): by[t.rstrip('.')].add(f)
rows=[]
for f in fs:
    p=os.path.join(R,f)
    if not os.path.lexists(p): continue
    b=os.path.basename(f); st=b.rsplit('.',1)[0]
    who=(by.get(b,set())|(by.get(st,set()) if len(st)>5 else set()))-{f}
    rows.append((f,os.lstat(p).st_size,last.get(f,'?'),len(who),sorted(who)[:2]))
with open(D+'/names.tsv','w') as o:
    o.write('path\tbytes\tlast_touch\tnamed_by\tfirst_two\n')
    for r in rows: o.write(f'{r[0]}\t{r[1]}\t{r[2]}\t{r[3]}\t{", ".join(r[4])}\n')
z=[r for r in rows if r[3]==0]
c=collections.Counter('/'.join(r[0].split('/')[:3]) if r[0].startswith(('home/','_clio/')) else '/'.join(r[0].split('/')[:2]) for r in z)
print(len(rows),'files,',len(z),'named by nobody'); print(c.most_common(30))
dup=collections.defaultdict(list)
for r in rows:
    if r[1]>200 and not os.path.islink(os.path.join(R,r[0])): 
        dup[hashlib.sha1(open(os.path.join(R,r[0]),'rb').read()).hexdigest()].append(r[0])
d=[v for v in dup.values() if len(v)>1]; open(D+'/same-bytes.txt','w').write('\n'.join(' == '.join(v) for v in d)); print(len(d),'sets of identical files')
