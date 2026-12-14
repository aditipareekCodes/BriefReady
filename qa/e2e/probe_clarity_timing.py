"""Times the Clarification Tracker requests (GET clarity-loop) on the local QA backend after a client submission.
Fresh fictional account on the isolated QA DB. Usage: python qa/e2e/probe_clarity_timing.py http://127.0.0.1:8000"""
import sys, time, json, httpx, os
sys.path.insert(0, os.path.dirname(__file__))
import api_bloomcart_flow as f

base = sys.argv[1]
c = httpx.Client(base_url=base, timeout=300)
stamp = int(time.time())
r = c.post("/api/auth/register", json={"fullName": "Arjun Mehta", "email": f"arjun.timing{stamp}@bloomcart-qa.test", "password": f.PASSWORD, "confirmPassword": f.PASSWORD})
c.headers["X-CSRF-Token"] = r.json()["csrfToken"]
b = c.post("/api/briefs/analyze", json={"name": "BloomCart", "clientName": "Priya Sharma", "rawClientRequest": f.CLIENT_REQUEST if hasattr(f, "CLIENT_REQUEST") else f.REQUEST,
                                        "budgetRange": "₹25,000", "targetDeadline": "15 days", "mode": "demo"}).json()
bid = b["id"]
out = {}
def timed(label, fn):
    t = time.perf_counter(); r = fn(); out[label] = {"status": r.status_code, "seconds": round(time.perf_counter() - t, 2)}; return r
timed("GET clarity-loop (before client answers, 1st)", lambda: c.get(f"/api/briefs/{bid}/clarity-loop"))
timed("GET clarity-loop (before client answers, 2nd)", lambda: c.get(f"/api/briefs/{bid}/clarity-loop"))
inv = c.post(f"/api/briefs/{bid}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
cl = httpx.Client(base_url=base, timeout=300)
p = cl.post(f"/api/client-portal/{inv['invitationToken']}/verify", json={"accessCode": inv["accessCode"]}).json()
resp = [{"questionId": q["id"], "textAnswer": "Fresh flower bouquets and gift boxes; UPI and cash on delivery; same-day delivery in Thane."} for q in p["questions"]]
budget = {"approximateBudget": "Not sure yet", "budgetFlexibility": "strict", "preferredTimeline": "2-4 weeks (Urgent MVP)", "willingToPhase": "yes", "essentialOverOptional": "yes"}
timed("POST client submit", lambda: cl.post(f"/api/client-portal/{inv['invitationToken']}/submit", json={"accessCode": inv["accessCode"], "responses": resp, "featurePriorities": [], "budgetPreference": budget}))
for i in (1, 2, 3):
    timed(f"GET clarity-loop (after answers, #{i})", lambda: c.get(f"/api/briefs/{bid}/clarity-loop"))
timed("GET brief", lambda: c.get(f"/api/briefs/{bid}"))
print(json.dumps(out, indent=1, ensure_ascii=False))
for mode in ("demo", "auto"):
    timed(f"POST clarity-loop/evaluate mode={mode}", lambda: c.post(f"/api/briefs/{bid}/clarity-loop/evaluate", json={"mode": mode}))
print(json.dumps({k: v for k, v in out.items() if "evaluate" in k}, indent=1))
