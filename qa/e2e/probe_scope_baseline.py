"""BUG-004 check on the local QA backend: lock a scope baseline (freelancer, then client), then classify the
four BloomCart change requests. Fresh fictional account. Usage: python qa/e2e/probe_scope_baseline.py http://127.0.0.1:8000"""
import json, os, sys, time
import httpx
sys.path.insert(0, os.path.dirname(__file__))
import api_bloomcart_flow as f

base = sys.argv[1]
c = httpx.Client(base_url=base, timeout=120)
r = c.post("/api/auth/register", json={"fullName": "Arjun Mehta", "email": f"arjun.baseline{int(time.time())}@bloomcart-qa.test", "password": f.PASSWORD, "confirmPassword": f.PASSWORD})
c.headers["X-CSRF-Token"] = r.json()["csrfToken"]
b = c.post("/api/briefs/analyze", json={"name": "BloomCart", "clientName": "Priya Sharma", "rawClientRequest": f.CLIENT_REQUEST, "budgetRange": "₹25,000", "targetDeadline": "15 days", "mode": "demo"}).json()
inv = c.post(f"/api/briefs/{b['id']}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
cl = httpx.Client(base_url=base, timeout=120)
tok, code = inv["invitationToken"], inv["accessCode"]
p = cl.post(f"/api/client-portal/{tok}/verify", json={"accessCode": code}).json()
resp = [{"questionId": q["id"], "textAnswer": "Fresh bouquets and gift boxes; UPI and cash on delivery; same-day delivery in Thane and Mulund."} for q in p["questions"]]
cl.post(f"/api/client-portal/{tok}/submit", json={"accessCode": code, "responses": resp, "featurePriorities": [],
        "budgetPreference": {"approximateBudget": "₹25,000", "budgetFlexibility": "strict", "preferredTimeline": "2-4 weeks (Urgent MVP)", "willingToPhase": "yes", "essentialOverOptional": "yes"}})
out = {}
ver = c.post(f"/api/briefs/{b['id']}/agreements/versions", json={"changeSummary": "Lock scope baseline"}).json()
out["clientApproveBeforeFreelancer"] = cl.post(f"/api/client-portal/{tok}/agreement/approve", json={"accessCode": code, "versionId": ver["id"]}).status_code
out["freelancerApprove"] = c.post(f"/api/briefs/{b['id']}/agreements/approve", json={"versionId": ver["id"]}).json()["status"]
out["clientApprove"] = cl.post(f"/api/client-portal/{tok}/agreement/approve", json={"accessCode": code, "versionId": ver["id"]}).json()["status"]
out["radarBasis"] = c.get(f"/api/briefs/{b['id']}/scope-creep/summary").json()["reference"]["basis"]
reqs = {"A_color": "Can you change the website colour from pink to purple?", "B_loyalty": "Please add a loyalty points system for repeat customers.",
        "C_native": "Please develop a native Android and iOS application too.", "D_vague": "Make the website better and more advanced."}
for k, txt in reqs.items():
    o = c.post(f"/api/briefs/{b['id']}/scope-creep/analyze", json={"title": k, "requestText": txt, "hourlyRate": 600, "currencyCode": "INR", "mode": "auto",
                                                                   "source": "client_message", "submittedByName": "Priya Sharma"}).json()
    out[k] = o.get("classification") or o.get("scopeStatus") or (o.get("analysis") or {}).get("classification")
out["scopeVersions"] = len(c.get(f"/api/briefs/{b['id']}/scope-versions").json())
print(json.dumps(out, indent=1))
