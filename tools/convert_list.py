# Converts an Adblock-syntax filter list (EasyList format) into Chrome declarativeNetRequest rules
# plus element-hiding CSS / per-domain selector maps (the files bundled with the extension).
#
# usage: python3 tools/convert_list.py <max-rules-in-first-file> <list.txt> <output-prefix>
#   writes <prefix>_a.json (rules), <prefix>_b.json (overflow), <prefix>_generic.css, <prefix>_cosmetic.json
# The runtime parser in filters.js mirrors this logic; both produced identical rule sets in testing.
import json,re,sys,collections
TYPES={'script':'script','image':'image','stylesheet':'stylesheet','object':'object','xmlhttprequest':'xmlhttprequest','subdocument':'sub_frame','ping':'ping','media':'media','font':'font','websocket':'websocket','other':'other','document':'main_frame'}
ALLTYPES=['script','image','stylesheet','object','xmlhttprequest','sub_frame','ping','media','font','websocket','other']
IGN={'important','match-case'}  # handled/ignored
def parse(line):
    exc=line.startswith('@@')
    if exc: line=line[2:]
    if '$' in line:
        i=line.rfind('$'); pat,opts=line[:i],line[i+1:]
        # '$' inside regex etc; only treat as options if looks like options
        if not re.fullmatch(r'[a-z0-9_\-~=|.,*/\' ]*|.*', opts): pat,opts=line,''
    else: pat,opts=line,''
    if not pat or pat.startswith('/') and pat.endswith('/') and len(pat)>1: return None  # regex skipped
    cond={}
    inc=[];exl=[];dinc=[];dexl=[];tp=None;case=False
    for o in filter(None,opts.split(',')):
        neg=o.startswith('~'); k=o.lstrip('~')
        if k=='third-party' or k=='3p': tp='thirdParty' if not neg else 'firstParty'
        elif k=='first-party' or k=='1p': tp='firstParty' if not neg else 'thirdParty'
        elif k in TYPES:
            (exl if neg else inc).append(TYPES[k])
        elif k=='match-case': case=True
        elif k=='important': pass
        elif k=='all': inc+=ALLTYPES+['sub_frame']
        elif k.startswith('domain='):
            for d in k[7:].split('|'):
                if not d: continue
                if d.startswith('~'): dexl.append(d[1:])
                else: dinc.append(d)
        else: return None
    if not exc and 'main_frame' in inc and len(inc)==1: return None
    cond['urlFilter']=pat
    if inc: cond['resourceTypes']=sorted(set(inc))
    elif exl: cond['excludedResourceTypes']=sorted(set(exl))
    if tp: cond['domainType']=tp
    if dinc: cond['initiatorDomains']=dinc
    if dexl: cond['excludedInitiatorDomains']=dexl
    if case: cond['isUrlFilterCaseSensitive']=True
    if exc and not ('resourceTypes' in cond or 'excludedResourceTypes' in cond): pass
    if not pat.isascii() or pat.strip('*|^')=='' or len(pat)>500: return None
    if cond.get('urlFilter','').startswith('||') and cond['urlFilter'][2:3] in ('','*','^'): return None
    return exc,cond
net=[];exceptions=[];generic=[];domcos=collections.defaultdict(list)
seen=set()
for line in open(sys.argv[2],encoding='utf8',errors='ignore'):
    line=line.strip()
    if not line or line[0]=='!' or line[0]=='[': continue
    m=re.match(r'^([^#$]*?)(#@?\??\$?#)(.+)$',line)
    if '##' in line and not '#@#' in line and not '#?#' in line and not '#$#' in line and not line.startswith('@@'):
        doms,sel=line.split('##',1)
        if any(x in sel for x in (':-abp-',':has-text','[-ext-','script:inject','+js(',':xpath(',':matches-css')): continue
        if not sel or '{' in sel or '}' in sel: continue
        if not doms or doms=='*': generic.append(sel)
        else:
            ds=doms.split(','); inc=[d for d in ds if not d.startswith('~')]
            if not inc or '*' in inc: generic.append(sel); continue
            for d in inc: domcos[d].append(sel)
        continue
    if '#' in line and re.search(r'#[@?$%]?#',line): continue
    r=parse(line)
    if not r: continue
    exc,cond=r
    key=(exc,json.dumps(cond,sort_keys=True))
    if key in seen: continue
    seen.add(key)
    (exceptions if exc else net).append(cond)
print('net',len(net),'exc',len(exceptions),'generic',len(generic),'domcos',len(domcos),file=sys.stderr)
rules=[]
for c in exceptions: rules.append({'priority':2,'action':{'type':'allow'},'condition':c})
net.sort(key=lambda c: 0 if c['urlFilter'].startswith('||') else 1)
for c in net: rules.append({'priority':1,'action':{'type':'block'},'condition':c})
# main_frame exceptions would be allowAllRequests; keep plain allow
LIMIT=int(sys.argv[1])
core,more=rules[:LIMIT],rules[LIMIT:]
OUT=sys.argv[3]
for part,name in ((core,OUT+'_a.json'),(more,OUT+'_b.json')):
    for i,r in enumerate(part): r['id']=i+1
    json.dump(part,open(name,'w'),separators=(',',':'))
print('core',len(core),'more',len(more),file=sys.stderr)
rules=core
open(OUT+'_generic.css','w').write('\n'.join(s+'{display:none!important}' for s in dict.fromkeys(generic)))
json.dump({k:list(dict.fromkeys(v)) for k,v in domcos.items()},open(OUT+'_cosmetic.json','w'),separators=(',',':'))
print('rules written',len(rules),file=sys.stderr)
