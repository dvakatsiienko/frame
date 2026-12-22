# a made-up home for the probe's panels: five threads, their asks, a plan, lanes; nothing of dima's
import json,os,subprocess,sys,time
H=os.path.expanduser('~/.cache/herdr-probe/scene'); C=H+'/.claude'; S=C+'/shelf'
for d in('sessions','shelf/board/herdr-state','shelf/board/orbit-ticks','shelf/board/herdr-settings','shelf/board/reactions','shelf/board/herdr-joins','shelf/board/band-presses','shelf/seen/you-should-know','shelf/fleet'): os.makedirs(f'{C}/{d}',exist_ok=True)
scene=sys.argv[1] if len(sys.argv)>1 else 'main'
pf=H+'/pids.json'
pids=json.load(open(pf)) if os.path.exists(pf) else []
def start(p): return subprocess.run(['env','LC_ALL=C','TZ=UTC','ps','-o','lstart=','-p',str(p)],capture_output=True,text=True).stdout.strip()
if len(pids)<5 or any(not start(p) for p in pids):
    pids=[subprocess.Popen(['sleep','5400'],start_new_session=True,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).pid for _ in range(5)]
    json.dump(pids,open(pf,'w'))
now=int(time.time()*1000); M=60000
sid=lambda i:f'00000000-0000-4000-8000-00000000000{i+1}'
T=[('🦉 clio','working',0,43,'opus 5.6 · medium',True,None),
('🔧 herdr codie','waiting',2,49,'opus 5.6 · high',False,'waiting on **🦉 clio**'),
('🎨 designer','blocked',0,61,'opus 5.6 · xhigh',True,None),
('🐦‍⬛ crow','idle',25,12,'haiku 5.5 · low',False,None),
('⭐ starry',None,0,None,None,False,None)]
def ask(id,title,body,pick,**k):
    kind=k.get('kind'); t=(f'{kind}: ' if kind else '')+f'{title}\n\n{body}'
    return {'id':id,'title':title,'body':body,'text':t,'pick':pick,'area':k.pop('area','herdr'),'areaEmoji':k.pop('e','🐑'),'why':'a made-up ask',**k}
A=[ask('o1','🧭 which start screen?','An **open** ask, not pressed yet.','the quiet one, with the threads to pick up'),
 ask('o2','🔤 one font everywhere?','**Ticked** by him, no turn took it yet.','Inter in every panel'),
 ask('o3','🧱 keep the thick edges?','Sent back for **another round**.','thin edges on every card'),
 ask('o4','🧹 drop the old theme?','Ticked, and the thread **took it**.','drop it',mark='accepted',isLocked=True),
 ask('o5','🪟 a second window?','Replayed, and the thread **took it**.','one window',mark='rejected',isLocked=True)]
B=[ask('o6','the new settings window','A **look** card: something is ready, only his eyes are left.','it reads well',kind='look'),
 ask('o7','drag a tab to the end','A **test** card: he tries it himself.','it lands where I drop it',kind='test'),
 ask('o8','⚠️ a land restarts the chat','A **hazard**, sorted first.','land it when the quill is empty'),
 ask('o9','🛡️ a command the guard refused','It carries the exact line it would run.','run `git push --force-with-lease origin demo` once',link='https://herdr.dev'),
 ask('o10','📎 files on a card','One file is there, one is gone: `~/frame/README.md` and `~/frame/not-there.md`','open the first')]
asks={0:A,1:B}
if scene=='empty': asks={}
if scene=='asks1': asks={0:A}
if scene=='asks3': asks={0:A[:3]}
if scene=='asks2': asks={1:B[2:]+B[:2]}
if scene=='round': asks={0:[ask('o3','🧱 keep the thick edges?','Sent back once; the **strip** stays, the edges go thin.','thin edges, the strip kept',round=2,asked='thin edges, but keep the strip',before={'title':'🧱 keep the thick edges?','body':'Sent back for **another round**.','pick':'thin edges on every card','text':'x'}),ask('o11','🧱 the round twice over','A third round.','three rounds in',round=3,asked='once more',before={'title':'🧱 the round twice over','body':'A second round.','pick':'two rounds in','text':'x'})]}
plans={0:['tabs: the last row lines up','sidebar: the meter at a row’s end','siesta: he looks at the three','chat: the reply’s edge','orbit: one head for every card','light theme first, then dark']}
for i,(n,st,ago,ctx,model,hot,wait) in enumerate(T):
    json.dump({'pid':pids[i],'sessionId':sid(i),'name':n,'cwd':H,'status':'busy' if st=='working' else 'idle'},open(f'{C}/sessions/{pids[i]}.json','w'))
    f=f'{S}/board/herdr-state/{sid(i)}.json'
    if st is None:
        continue
    json.dump({'v':1,'at':now,'sid':sid(i),'pid':pids[i],'name':n,'label':'demo','state':'idle' if st=='blocked' else st,'since':now-ago*M-5000,'ctx':ctx,'model':model,'hot':{'since':now} if hot else None,'wait':wait,'asks':asks.get(i,[]),'hiddenAsks':[],'plan':{'lines':plans.get(i,[])},'taken':0,'joins':{'joined':[],'push':[],'taken':[],'waiting':[]},'rounds':None,'succ':None,'wind':None},open(f,'w'))
open(f'{S}/board/orbit-ticks/{sid(0)}.jsonl','w').write('' if scene=='empty' else json.dumps({'at':now,'id':'o2','verdict':'tick','text':'x'})+'\n'+json.dumps({'at':now+1,'id':'o3','verdict':'replay','text':'x'})+'\n')
json.dump({'threads':[{'sessionId':sid(i),'pid':pids[i],'name':t[0],'display':t[0],'cwd':H,'procStart':start(pids[i]),'at':now} for i,t in enumerate(T)]},open(S+'/fleet/threads.json','w'))
L=lambda id,title,tk,n,cur,done:{'id':id,'title':title,'ticket':tk,'items':[{'text':x,'isDone':j<done} for j,x in enumerate(n)],'current':cur,'endedAt':None}
json.dump({'lanes':[] if scene=='empty' else [L('l1','herdr — the new look','FRM-100',['the sheet of parts','three drawings','he picks one','the window is built'],2,2),L('l2','speak — a calmer voice','FRM-101',['a list of voices','his pick'],2,2)]},open(S+'/fleet/lanes.json','w'))
json.dump({'rate_limits':{'five_hour':{'used_percentage':34,'resets_at':now//1000+6100},'seven_day':{'used_percentage':40,'resets_at':now//1000+300000}},'at':now},open(S+'/fleet/cc-usage-window.json','w'))
json.dump({'v':1,'afk':{'at':now,'on':False}},open(S+'/board/herdr-state/fleet.json','w'))
json.dump(json.load(open(os.path.expanduser('~/.claude/shelf/board/second-wind.json'))),open(S+'/board/second-wind.json','w'))
rows=json.load(open(os.path.expanduser('~/.claude/shelf/board/herdr-settings/settings.json')))
for a in sys.argv[2:]:
    k,v=a.split('=',1); rows['rows'][k]=json.loads(v)
json.dump(rows,open(S+'/board/herdr-settings/settings.json','w'))
json.dump({'pids':pids},open(H+'/ok.json','w')); print(pids)
