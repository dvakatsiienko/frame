import json,sys
last=0;notice=None;out=[]
for l in open(sys.argv[1]):
    try:d=json.loads(l)
    except:continue
    if d.get('isSidechain'):continue
    t=d.get('timestamp','')
    u=(d.get('message') or {}).get('usage') if d.get('type')=='assistant' else None
    if u: last=u.get('input_tokens',0)+u.get('cache_read_input_tokens',0)+u.get('cache_creation_input_tokens',0)
    if ('a second wind is coming' in l or 'get ready for your second wind' in l) and d.get('type')=='attachment' and 'context at ' in l and 'hook_additional_context' in l and not notice: notice=(t,last)
    if d.get('subtype')=='compact_boundary':
        m=d.get('compactMetadata',{})
        out.append((t,m.get('trigger'),m.get('preTokens'),notice)); notice=None
for o in out: print(*o)
