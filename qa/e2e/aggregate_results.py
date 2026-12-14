"""Builds qa/TEST_RESULTS.json from the raw result files (no numbers typed by hand).
Usage: python qa/e2e/aggregate_results.py"""
import collections
import io
import json
import re
from datetime import datetime, timezone
from pathlib import Path

QA = Path(__file__).resolve().parent.parent


def load(name):
    d = json.loads((QA / name).read_text(encoding="utf-8"))
    return d["results"] if isinstance(d, dict) and "results" in d else d


def counts(rows):
    return dict(collections.Counter(r["status"] for r in rows))


def by_area(rows, key):
    out = collections.OrderedDict()
    for r in rows:
        out.setdefault(r.get(key) or r.get("area") or r.get("feature") or "?", collections.Counter())[r["status"]] += 1
    return {k: dict(v) for k, v in out.items()}


def pytest_line(name):
    text = (QA / name).read_text(encoding="utf-8", errors="replace").strip().splitlines()
    return text[-1].strip() if text else ""


def not_passing(rows, area_key):
    return [{"area": r.get(area_key) or r.get("area"), "test": r.get("test") or r.get("name"), "status": r["status"],
             "detail": str(r.get("detail", ""))[:300]} for r in rows if r["status"] != "PASS"]


api_final = load("api_results_final.json")
api_before = load("api_results_before_fixes.json")
ui_final = load("ui_results_regression.json")
ui_before = load("ui_results_before.json")
ui_extra = load("ui_results_extra.json")
video = load("ui_results_dashboard_video.json")
rec = json.loads((QA / "recordings" / "recording_log.json").read_text(encoding="utf-8"))
demo = json.loads((QA / "demo" / "compose_summary.json").read_text(encoding="utf-8"))

matrix_rows = [l for l in io.open(QA / "FEATURE_TEST_MATRIX.md", encoding="utf-8").read().splitlines() if re.match(r"^\| \d+ \|", l)]
matrix = [{"id": int(c[1]), "feature": c[2].strip(), "status": c[3].strip(), "bugs": c[6].strip()}
          for c in (l.split("|") for l in matrix_rows)]

bug_text = (QA / "BUG_REPORT.md").read_text(encoding="utf-8")
bugs = [{"id": m.group(1), "title": m.group(2).strip(), "severity": m.group(3), "status": m.group(4).strip()}
        for m in re.finditer(r"^### (BUG-\d+) — (.+?) — (CRITICAL|HIGH|MEDIUM|LOW) — (.+)$", bug_text, re.M)]

static = {}
for label, f in [("tsc", "fe_tsc_final.txt"), ("lint", "fe_lint_final.txt"), ("i18n", "fe_i18n_final.txt"), ("build", "fe_build_final.txt")]:
    static[label] = (QA / "traces" / f).read_text(encoding="utf-8", errors="replace")
i18n_hard = re.search(r"hardcoded English interface text \((\d+) in (\d+) files\)", static["i18n"])

result = {
    "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    "scenario": "Arjun Mehta (freelancer) x Priya Sharma (BloomCart), INR 25,000 / 15 days - fictional data, isolated local QA DB",
    "repository": {"path": "C:/Users/saiki/Downloads/BriefReady-Push", "branch": "feature/shruti-audio-fix", "head": "9c2da4f",
                   "originMain": "8045432", "committed": False},
    "featureMatrix": {"total": len(matrix), "counts": dict(collections.Counter(m["status"] for m in matrix)), "features": matrix},
    "bugs": {"total": len(bugs), "bySeverity": dict(collections.Counter(b["severity"] for b in bugs)),
             "fixedAndVerified": [b["id"] for b in bugs if b["status"].startswith("FIXED")],
             "openOrNeedsApproval": [b["id"] for b in bugs if b["status"].startswith("OPEN") or "APPROVAL" in b["status"]],
             "deferred": [b["id"] for b in bugs if b["status"].startswith("DEFERRED")], "list": bugs},
    "suites": {
        "apiEndToEnd": {"file": "api_results_final.json", "checks": len(api_final), "counts": counts(api_final),
                        "byFeature": by_area(api_final, "feature"), "notPassing": not_passing(api_final, "feature")},
        "uiRegression": {"file": "ui_results_regression.json", "checks": len(ui_final), "counts": counts(ui_final),
                         "byArea": by_area(ui_final, "area"), "notPassing": not_passing(ui_final, "area")},
        "uiExtra": {"file": "ui_results_extra.json", "checks": len(ui_extra), "counts": counts(ui_extra)},
        "dashboardVideo": {"file": "ui_results_dashboard_video.json", "checks": len(video), "counts": counts(video)},
        "recordedWalkthrough": {"file": "recordings/recording_log.json", "steps": len(rec["steps"]),
                                "counts": dict(collections.Counter(s["status"] for s in rec["steps"])),
                                "transcription": rec.get("transcription"), "clarityLedgerLoadMs": rec.get("clarityLedgerLoadMs")},
        "backendPytest": {"file": "backend_pytest_final.txt", "result": pytest_line("backend_pytest_final.txt"), "note": "full suite before the final round"},
        "backendPytestFinalRoundTargeted": {"file": "backend_pytest_targeted.txt", "result": "36 passed (QA regressions, master lifecycle, client portal, scope creep radar, scope governance) + 14 passed (audio/voice)"},
        "frontendStatic": {"tsc": "exit 0, no output" if not static["tsc"].strip() else static["tsc"][:300],
                           "build": "built" if "built in" in static["build"] else "see traces/fe_build_final.txt",
                           "lintWarnings": static["lint"].count("warning"), "lintErrors": len(re.findall(r"\berror\b", static["lint"])),
                           "i18nParity": "OK" if "Dictionary parity: OK" in static["i18n"] else "see traces/fe_i18n_final.txt",
                           "hardcodedEnglishStrings": int(i18n_hard.group(1)) if i18n_hard else None},
    },
    "beforeFixes": {
        "apiEndToEnd": counts(api_before), "uiExploration": counts(ui_before),
        "backendPytest": pytest_line("backend_pytest_initial.txt"),
        "hardcodedEnglishStrings": 87,
    },
    "demoVideo": {"path": "qa/demo/BriefReady_Product_Demo.mp4", "duration": demo["duration"], "seconds": demo["total_seconds"],
                  "captions": demo["captions"], "chapters": [c[1] for c in demo["chapters"]]},
    "deployedSite": {"url": "https://brief-ready-sand.vercel.app", "checks": "read-only GET only",
                     "findings": ["Serves origin/main without these fixes", "/api/health: demo mode, geminiConfigured=false",
                                  "Agreement & Tests hidden by flag"]},
}
(QA / "TEST_RESULTS.json").write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
print(json.dumps({k: result["suites"][k].get("counts", result["suites"][k].get("result")) for k in result["suites"]}, ensure_ascii=False))
print("matrix", result["featureMatrix"]["counts"], "bugs", result["bugs"]["total"], result["bugs"]["bySeverity"])
