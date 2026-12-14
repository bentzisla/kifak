import json, os, subprocess, re, sys, collections
os.chdir('/home/user/arabic-duolingo')
W='wip-takes/u35/'
lines=json.load(open('tts-samples/eleven-u35/lines.json'))
cur={l['key']:l for l in lines}
def git_json(rev,path): return json.loads(subprocess.check_output(['git','show',f'{rev}:{path}']))
h248=git_json('5454dc90',W+'heard.json'); h289=git_json('c7ecbffb',W+'heard.json'); h432=json.load(open(W+'heard.json'))
assert h289[:248]==h248 and h432[:289]==h289, 'heard.json was not append-only'
H1=h248; H2=h289[248:]; H3=h432[289:]
print('H1',len(H1),'H2',len(H2),'H3',len(H3),'dups',len(h432)-len(set(h432)))
# elsewhere (other units' applied lists)
elsewhere={}
for f in os.listdir('tools/tts-eleven/applied'):
    if f.endswith('.json') and f!='eleven-u35.json':
        for r in json.load(open('tools/tts-eleven/applied/'+f)): elsewhere[r['key']]=f
print('u35 applied list exists:', os.path.exists('tools/tts-eleven/applied/eleven-u35.json'))
# pilots
pilot={}
for d in ['v4','v4-r2']:
    s=json.load(open(W+d+'/sent.json'))
    for f in os.listdir(W+d):
        if f.endswith('.mp3'):
            k=f[:-4]
            if k in pilot: print('PILOT OVERLAP',k,pilot[k][0],d)
            pilot.setdefault(k,(d,s.get(k)))
print('pilot clips',len(pilot))
# take logs per folder
logs={}
for d in ['marked','r1','rest1']:
    for f in sorted(os.listdir(W+d)):
        if f.startswith('takes-') and f.endswith('.json'):
            for e in json.load(open(W+d+'/'+f)):
                logs.setdefault((d,e['key'],e['take']),[]).append((f,e))
dupl=[k for k,v in logs.items() if len(v)>1]
print('take logs',len(logs),'duplicate (folder,key,take):',dupl[:5])
for (d,k,t),v in logs.items():
    if not os.path.exists(f'{W}{d}/{k}.t{t}.mp3'): print('MISSING mp3',d,k,t)
# picks in order
order=['r1','r2','r3','r4','r5','r6','rest1','rest3','rest4','rest5','rest6','rest7','rest8']
final={}; history=collections.defaultdict(list)
for r in order:
    folder='r1' if r.startswith('r') and not r.startswith('rest') else 'rest1'
    for ln in open(f'{W}picks-{r}.txt'):
        ln=ln.rstrip('\n')
        if not ln or ln.startswith('#'): continue
        if '|' in ln: k,t,*_=ln.split('|')
        else: k,t=ln.split()[:2]
        k=k.strip(); t=t.strip()
        history[k].append((r,t))
        final[k]=None if t=='-' else (folder,int(t))
# marks
marked=set()
for ln in open(W+'marks-r1.txt'):
    p=ln.strip().split('|')
    if len(p)>=4: marked.add(p[3])
for f in ['marks-rest1.txt','marks-rest2.txt']:
    for ln in open(W+f):
        if ln.strip() and not ln.startswith('#'): marked.add(ln.split('|')[0])
print('marked/noted keys',len(marked))
# stale retakes shown on the unheard page: marked/ (Dec 6) and rest1 Dec-7 logs
stale_rest=set()
for f in ['takes-1796622062403.json','takes-1796622067843.json']:
    for e in json.load(open(W+'rest1/'+f)): stale_rest.add((e['key'],e['take']))
stale_marked={(k,t) for (d,k,t) in logs if d=='marked'}
def latest(pairs,k):
    ts=[t for kk,t in pairs if kk==k]
    return max(ts) if ts else None
# sanity: folder keys vs heard groups
H1s,H23=set(H1),set(H2+H3)
for (d,k,t) in logs:
    if d=='r1' and k in H23: print('r1 take for an unheard-page key',k,t)
    if d=='marked' and k in H1s: print('marked take for a first-page key',k,t)
for k,t in stale_rest:
    if k in H1s: print('Dec-7 stale take for a first-page key',k,t)
res={}; problems=[]
for k,l in cur.items():
    if k in final and final[k] is not None:
        d,t=final[k]
        if t==0:
            if k not in pilot: problems.append(f'{k}: picked t0 but no pilot clip'); continue
            res[k]=('pilot',pilot[k][0],0,'picked t0 (the first take)'); continue
        if (d,k,t) not in logs: problems.append(f'{k}: picked {d} t{t} but no log'); continue
        res[k]=('take',d,t,'picked')
    elif k in final and final[k] is None:
        problems.append(f'{k}: last decision is none ({history[k]})')
    elif k in marked:
        problems.append(f'{k}: marked/noted but never picked')
    elif k in H1s:
        if k not in pilot: problems.append(f'{k}: first-page key without pilot clip'); continue
        res[k]=('pilot',pilot[k][0],0,'first page')
    elif k in H23:
        t=latest(stale_rest,k)
        if t is not None: res[k]=('take','rest1',t,'unheard page, Dec-7 retake'); continue
        t=latest(stale_marked,k)
        if t is not None: res[k]=('take','marked',t,'unheard page, Dec-6 retake'); continue
        if k not in pilot: problems.append(f'{k}: unheard-page key without pilot clip'); continue
        res[k]=('pilot',pilot[k][0],0,'unheard page, pilot')
    elif k in elsewhere:
        res[k]=('elsewhere',elsewhere[k],0,'')
    else:
        problems.append(f'{k}: never heard, not elsewhere ({l["ar"]})')
print('resolved',collections.Counter((v[0],v[1],v[3]) for v in res.values()))
print('PROBLEMS',len(problems)); [print(' ',p) for p in problems]
# keys heard but no longer in the unit
gone=[k for k in h432 if k not in cur]
print('heard keys no longer in the unit:',len(gone),gone)
json.dump(res,open('wip-takes/u35/picked.json.raw','w'),indent=1)
