"""Concurrency probe for the 'database is locked' 500 seen once in the UI regression.
Parallel writers (project analysis) and readers (/api/auth/me, /api/briefs) against the local QA backend.
Fresh fictional account on the isolated QA DB. Usage: python qa/e2e/probe_sqlite_concurrency.py http://127.0.0.1:8000 [rounds]"""
import collections, json, os, sys, threading, time
import httpx
sys.path.insert(0, os.path.dirname(__file__))
import api_bloomcart_flow as f

base = sys.argv[1]; rounds = int(sys.argv[2]) if len(sys.argv) > 2 else 3
c = httpx.Client(base_url=base, timeout=120)
r = c.post("/api/auth/register", json={"fullName": "Arjun Mehta", "email": f"arjun.lock{int(time.time())}@bloomcart-qa.test", "password": f.PASSWORD, "confirmPassword": f.PASSWORD})
c.headers["X-CSRF-Token"] = r.json()["csrfToken"]
cookies, headers = c.cookies, dict(c.headers)
stats = collections.Counter(); lock = threading.Lock(); slow = []

def worker(kind):
    w = httpx.Client(base_url=base, timeout=120, cookies=cookies, headers=headers)
    t = time.perf_counter()
    if kind == "write":
        resp = w.post("/api/briefs/analyze", json={"name": "BloomCart", "clientName": "Priya Sharma", "rawClientRequest": f.CLIENT_REQUEST, "mode": "demo"})
    else:
        resp = w.get("/api/auth/me" if kind == "me" else "/api/briefs")
    dt = time.perf_counter() - t
    with lock:
        stats[f"{kind}:{resp.status_code}"] += 1
        if dt > 2: slow.append((kind, resp.status_code, round(dt, 2)))

for _ in range(rounds):
    ts = [threading.Thread(target=worker, args=(k,)) for k in ["write"] * 6 + ["me"] * 12 + ["list"] * 6]
    [t.start() for t in ts]; [t.join() for t in ts]
print(json.dumps({"counts": stats, "slowOver2s": slow[:20]}, indent=1))
