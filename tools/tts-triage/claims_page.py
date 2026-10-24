"""A listening page that shows, under each clip, what Gemini claims it heard,
so Ben can listen for it. Self-contained (audio embedded), with a 0.75-speed
button, a "now I hear it" toggle and a summary to paste back.

Usage: python claims_page.py <answer-key.json> <out.html> --n 1,3,6 [--title ...]
(<answer-key.json> as written for a blind page: n, id, ar, gemini answers.)
"""
import argparse
import base64
import html
import json
from pathlib import Path

KINDS = {"qaf": "ק", "msa_ending": "סיומת ספרותית", "taa_marbuta": "סיומת ה", "wrong_consonant": "עיצור",
         "wrong_vowel": "תנועה", "missing_or_extra_word": "מילה חסרה או מיותרת", "stress": "הטעמה",
         "pause": "הפסקה", "intonation": "אינטונציה", "other": "אחר"}

CSS = """:root{--bg:#f6f5f1;--card:#fff;--fg:#1d1d1b;--mute:#6b6a65;--line:#dedcd4;--acc:#1f6f5c;--bad:#a8402f}
@media (prefers-color-scheme:dark){:root{--bg:#171715;--card:#22221f;--fg:#ecebe6;--mute:#a3a29b;--line:#3a3a35;--acc:#5fc2a8;--bad:#e08a78}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,"Segoe UI",sans-serif}
main{max-width:760px;margin:0 auto;padding:20px 16px 60px}h1{font-size:22px;margin:0 0 4px}.lead{color:var(--mute);margin:0 0 12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:10px 0}
.top{display:flex;gap:10px;align-items:baseline}.num{font-weight:700;color:var(--acc);min-width:1.6em}.ar{font-size:22px}.he{color:var(--mute)}
.claim{margin-top:8px;padding:8px 10px;border-radius:8px;background:color-mix(in srgb,var(--bad) 10%,transparent)}
.claim b{color:var(--bad)}.lat{direction:ltr;unicode-bidi:isolate;font-family:ui-monospace,Consolas,monospace}
.take{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin-top:8px}audio{max-width:100%}
button{font:inherit;padding:6px 12px;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--fg);cursor:pointer}
button.on{background:var(--bad);border-color:var(--bad);color:var(--bg)}button.slow.on{background:var(--fg);border-color:var(--fg)}
input[type=text]{width:100%;margin-top:8px;font:inherit;padding:6px 10px;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--fg)}
textarea{width:100%;height:180px;font:14px/1.5 ui-monospace,Consolas,monospace;padding:10px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--fg)}
#copy{background:var(--acc);border-color:var(--acc);color:var(--bg);margin-top:8px}"""

JS = """document.querySelectorAll('.card').forEach(c=>{
 const a=c.querySelector('audio'),s=c.querySelector('.slow'),h=c.querySelector('.hear');
 s.onclick=()=>{const on=!s.classList.contains('on');s.classList.toggle('on',on);a.playbackRate=on?0.75:1;a.preservesPitch=true;if(on){a.currentTime=0;a.play()}};
 h.onclick=()=>{h.classList.toggle('on');sum()};c.querySelector('input').oninput=sum});
function sum(){document.getElementById('out').value=[...document.querySelectorAll('.card')].map(c=>{
 const n=c.dataset.n,on=c.querySelector('.hear').classList.contains('on'),t=c.querySelector('input').value.trim();
 return `${n}. ${on?'שומע':'-'}${t?' | '+t:''}  [${c.dataset.key}]`}).join('\\n')}
document.getElementById('copy').onclick=()=>{sum();navigator.clipboard.writeText(document.getElementById('out').value)};sum();"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("key")
    ap.add_argument("out")
    ap.add_argument("--n", required=True)
    ap.add_argument("--title", default="מה Gemini שמע")
    ap.add_argument("--lead", default="")
    ap.add_argument("--dataset", default=str(Path(__file__).parent / "out" / "dataset.jsonl"))
    args = ap.parse_args()
    rows = {f"{r['unit']}-{r['key']}": r for r in map(json.loads, Path(args.dataset).read_text(encoding="utf-8").splitlines())}
    entries = {e["n"]: e for e in json.loads(Path(args.key).read_text(encoding="utf-8"))}
    cards = []
    for i, n in enumerate(int(x) for x in args.n.split(",")):
        e = entries[n]
        r = rows[e["id"]]
        claims = []
        seen = set()
        for a in e["gemini"]:
            for iss in a["issues"]:
                k = (iss["word"], iss["heard"])
                if k in seen:
                    continue
                seen.add(k)
                claims.append(f'<div><b>{html.escape(iss["word"])}</b> נשמע כמו <span class="lat">{html.escape(iss["heard"])}</span>'
                              f' ({KINDS.get(iss["kind"], html.escape(iss["kind"]))})</div>')
        audio = base64.b64encode(Path(r["mp3"]).read_bytes()).decode()
        cards.append(f"""<div class="card" data-n="{i + 1}" data-key="{r['key']}">
<div class="top"><span class="num">{i + 1}</span><span class="ar" dir="rtl">{html.escape(r['ar'])}</span></div>
<div class="he">{html.escape(r['heTranslit'])} · {r['unit']}</div>
<div class="claim">Gemini: {''.join(claims) or 'בלי פירוט'}</div>
<div class="take"><audio controls preload="none" src="data:audio/mpeg;base64,{audio}"></audio>
<button class="slow" type="button">לאט</button><button class="hear" type="button">עכשיו אני שומע את זה</button></div>
<input type="text" placeholder="הערה (לא חובה)"></div>""")
    page = f"""<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(args.title)}</title><style>{CSS}</style></head>
<body><main><h1>{html.escape(args.title)}</h1><p class="lead">{html.escape(args.lead)}</p>{''.join(cards)}
<h2>סיכום</h2><textarea id="out" readonly></textarea><button id="copy" type="button">העתק</button></main><script>{JS}</script></body></html>"""
    Path(args.out).write_text(page, encoding="utf-8")
    print(f"{len(cards)} clips, {len(page)} bytes -> {args.out}")


if __name__ == "__main__":
    main()
