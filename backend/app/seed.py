from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import BriefRecord
from .schemas import ProjectBriefSchema
from .services.mapper import schema_to_brief_record

DEMO_BRIEF_DICTS = [
    {
        "id": "brief-veloce-b2b",
        "name": "Veloce B2B Ordering Portal",
        "clientName": "Veloce Roasters",
        "createdAt": "2026-11-28T09:30:00Z",
        "updatedAt": "2026-12-03T10:15:00Z",
        "status": "needs_clarification",
        "isDemo": True,
        "analysisMode": "demo",
        "projectContext": "Replacing spreadsheet wholesale orders for regional coffee shops.",
        "targetDeadline": "2027-02-15",
        "budgetRange": "$18,000 - $24,000",
        "rawClientRequest": "Hey team, we need a simple wholesale ordering portal for our cafe clients before mid-February. Cafes should log in, see their negotiated contract pricing, and reorder past shipments in two clicks. We want Stripe checkout for instant card payment, though our top 15 accounts pay by Net-30 invoice so they shouldn't enter a card. Also our ops manager wants live order tracking on a map once bags leave the roastery, and an admin panel to adjust SKU stock. Keep the v1 super lean and simple, no custom ERP integration yet—just CSV export for QuickBooks.",
        "requirements": [
            {
                "id": "req-v1",
                "title": "Cafe Account Login & Role Access",
                "explanation": "Wholesale cafe buyers authenticate into a dedicated portal separate from internal ops admins.",
                "category": "confirmed",
                "sourceEvidence": "Cafes should log in, see their negotiated contract pricing",
                "verificationStatus": "confirmed",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": ["req-v2"],
                "origin": "client_stated",
            },
            {
                "id": "req-v2",
                "title": "Account-Specific Negotiated Pricing",
                "explanation": "Each wholesale account sees custom unit pricing tiers instead of public retail rates.",
                "category": "confirmed",
                "sourceEvidence": "see their negotiated contract pricing",
                "verificationStatus": "confirmed",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": ["req-v1"],
                "origin": "client_stated",
            },
            {
                "id": "req-v3",
                "title": "Two-Click Past Shipment Reorder",
                "explanation": "Buyers can duplicate a previous wholesale order into their cart quickly.",
                "category": "confirmed",
                "sourceEvidence": "reorder past shipments in two clicks",
                "verificationStatus": "confirmed",
                "impactLevel": "medium",
                "scopeBucket": "must_have",
                "dependencies": ["req-v1", "req-v4"],
                "origin": "client_stated",
            },
            {
                "id": "req-v4",
                "title": "Dual Payment Flow (Stripe Card + Net-30 Invoice)",
                "explanation": "Standard accounts pay via Stripe card checkout; top 15 VIP accounts bypass card entry for Net-30 invoicing.",
                "category": "unclear",
                "sourceEvidence": "Stripe checkout for instant card payment, though our top 15 accounts pay by Net-30 invoice so they shouldn't enter a card",
                "verificationStatus": "needs_review",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": ["req-v1", "req-v6"],
                "origin": "client_stated",
            },
            {
                "id": "req-v5",
                "title": "Live Map Order Tracking",
                "explanation": "Real-time map tracking once coffee bags leave the roastery; carrier/GPS source is unspecified.",
                "category": "unclear",
                "sourceEvidence": "live order tracking on a map once bags leave the roastery",
                "verificationStatus": "needs_review",
                "impactLevel": "high",
                "scopeBucket": "needs_clarification",
                "dependencies": ["req-v6"],
                "origin": "client_stated",
            },
            {
                "id": "req-v6",
                "title": "QuickBooks CSV Export & Admin Stock Panel",
                "explanation": "Admin dashboard for adjusting SKU inventory and exporting invoice/order CSVs for QuickBooks.",
                "category": "confirmed",
                "sourceEvidence": "an admin panel to adjust SKU stock... just CSV export for QuickBooks",
                "verificationStatus": "confirmed",
                "impactLevel": "medium",
                "scopeBucket": "should_have",
                "dependencies": ["req-v4"],
                "origin": "client_stated",
            },
            {
                "id": "req-v7",
                "title": "Delivery Fleet / Carrier Webhook Provider",
                "explanation": "No shipping provider, courier API, or driver GPS mechanism is specified to power live map coordinates.",
                "category": "missing",
                "sourceEvidence": None,
                "verificationStatus": "unverified",
                "impactLevel": "high",
                "scopeBucket": "needs_clarification",
                "dependencies": ["req-v5"],
                "origin": "ai_inferred",
            },
            {
                "id": "req-v8",
                "title": "Net-30 Credit Limit & Overdue Enforcement Rules",
                "explanation": "Missing rules on whether overdue Net-30 accounts are blocked from reordering or flagged for manual approval.",
                "category": "missing",
                "sourceEvidence": None,
                "verificationStatus": "unverified",
                "impactLevel": "medium",
                "scopeBucket": "needs_clarification",
                "dependencies": ["req-v4"],
                "origin": "ai_inferred",
            },
        ],
        "risks": [
            {
                "id": "risk-v1",
                "title": '"Super lean v1" vs. Live Map Order Tracking',
                "description": 'Client asks to keep v1 "super lean and simple" for mid-February while also requesting real-time map tracking from roastery dispatch.',
                "kind": "contradiction",
                "severity": "high",
                "sourceEvidenceA": "Keep the v1 super lean and simple",
                "sourceEvidenceB": "live order tracking on a map once bags leave the roastery",
                "affectedRequirements": ["req-v5", "req-v7"],
                "resolved": False,
            },
            {
                "id": "risk-v2",
                "title": "QuickBooks CSV Column Format Ambiguity",
                "description": "QuickBooks Online and QuickBooks Desktop use different invoice/journal CSV schemas.",
                "kind": "scope_risk",
                "severity": "medium",
                "sourceEvidenceA": "just CSV export for QuickBooks",
                "affectedRequirements": ["req-v6"],
                "resolved": False,
            },
        ],
        "evidence": [
            {
                "id": "ev-v1",
                "requirementId": "req-v1",
                "requirementTitle": "Cafe Account Login & Role Access",
                "quote": "Cafes should log in, see their negotiated contract pricing",
                "startIndex": 96,
                "endIndex": 150,
                "verificationStatus": "verified",
            },
            {
                "id": "ev-v3",
                "requirementId": "req-v3",
                "requirementTitle": "Two-Click Past Shipment Reorder",
                "quote": "reorder past shipments in two clicks",
                "startIndex": 156,
                "endIndex": 192,
                "verificationStatus": "verified",
            },
            {
                "id": "ev-v4",
                "requirementId": "req-v4",
                "requirementTitle": "Dual Payment Flow (Stripe Card + Net-30 Invoice)",
                "quote": "Stripe checkout for instant card payment, though our top 15 accounts pay by Net-30 invoice so they shouldn't enter a card",
                "startIndex": 202,
                "endIndex": 320,
                "verificationStatus": "partial",
                "note": "Billing trigger and overdue rules require confirmation.",
            },
            {
                "id": "ev-v5",
                "requirementId": "req-v5",
                "requirementTitle": "Live Map Order Tracking",
                "quote": "live order tracking on a map once bags leave the roastery",
                "startIndex": 348,
                "endIndex": 405,
                "verificationStatus": "partial",
                "note": "No carrier API or GPS source stated in client message.",
            },
            {
                "id": "ev-v7",
                "requirementId": "req-v7",
                "requirementTitle": "Delivery Fleet / Carrier Webhook Provider",
                "quote": "No direct quote found in original request",
                "startIndex": None,
                "endIndex": None,
                "verificationStatus": "unverified",
                "note": "Identified as missing prerequisite for live map tracking.",
            },
        ],
        "decisions": [
            {
                "id": "dec-v1",
                "title": "Clarify Live Map Tracking vs. Milestone Status Links",
                "description": "Determine whether courier tracking links + milestone statuses satisfy ops, or if real GPS map telemetry is mandatory for v1.",
                "impactLevel": "high",
                "dependencyCount": 3,
                "urgency": "immediate",
                "status": "open",
                "affectedComponent": "Order Fulfillment & Tracking",
                "recommendedAction": "Propose courier tracking URL + dispatch status milestones for v1, deferring live GPS map to Phase 2.",
            },
            {
                "id": "dec-v2",
                "title": "Define Net-30 Eligibility & Overdue Order Policy",
                "description": "Confirm how the 15 Net-30 accounts are flagged in admin and whether unpaid overdue balances block checkout.",
                "impactLevel": "high",
                "dependencyCount": 2,
                "urgency": "immediate",
                "status": "open",
                "affectedComponent": "Checkout & Billing Engine",
                "recommendedAction": "Add per-account payment_terms field (card | net_30) controlled by ops admins.",
            },
            {
                "id": "dec-v3",
                "title": "Confirm QuickBooks Edition & CSV Schema",
                "description": "Verify QuickBooks Online vs. Desktop import format and whether line-item tax codes are included.",
                "impactLevel": "medium",
                "dependencyCount": 1,
                "urgency": "before_build",
                "status": "open",
                "affectedComponent": "Accounting Export",
                "recommendedAction": "Request one sample CSV currently imported by the bookkeeper.",
            },
        ],
        "questions": [
            {
                "id": "q-v1",
                "question": 'For "live order tracking on a map", do you use an existing courier (UPS/FedEx/local fleet) that provides tracking links, or internal delivery vans?',
                "whyItMatters": "Building custom driver GPS tracking changes mobile and backend architecture significantly vs. embedding carrier status updates.",
                "affectedRequirement": "Live Map Order Tracking",
                "priority": "high",
                "suggestedChoices": [
                    "Carrier tracking status + milestone timeline for v1",
                    "Internal fleet with driver location updates (Phase 2)",
                    "Courier API map embed if supported by carrier",
                ],
                "status": "pending",
            },
            {
                "id": "q-v2",
                "question": "When a Net-30 account places an order, should an invoice PDF be generated automatically on order placement or upon shipment?",
                "whyItMatters": "Determines accounting export timing and whether partial shipments split invoices.",
                "affectedRequirement": "Dual Payment Flow (Stripe Card + Net-30 Invoice)",
                "priority": "high",
                "suggestedChoices": [
                    "Generate invoice immediately at checkout",
                    "Generate invoice when admin marks shipment dispatched",
                ],
                "status": "pending",
            },
            {
                "id": "q-v3",
                "question": "Which version of QuickBooks do you use, and can your bookkeeper share a sample CSV import template?",
                "whyItMatters": "Prevents building an incompatible CSV column layout.",
                "affectedRequirement": "QuickBooks CSV Export & Admin Stock Panel",
                "priority": "medium",
                "suggestedChoices": ["QuickBooks Online (QBO)", "QuickBooks Desktop"],
                "status": "sent",
            },
        ],
        "scenarios": [
            {
                "id": "sc-v1",
                "title": "Defer Live Map Tracking to Phase 2 (Milestone Tracking in v1)",
                "originalSummary": "Simple wholesale ecommerce portal + live map tracking from roastery.",
                "proposedChange": "Replace real-time GPS map with dispatch status milestones (Confirmed -> Roasting -> Dispatched -> Delivered) and carrier tracking link.",
                "createdAt": "2026-12-02T14:20:00Z",
                "status": "proposed",
                "addedRequirements": [
                    "Dispatch status milestone timeline",
                    "Carrier tracking URL field on fulfillment",
                ],
                "removedRequirements": [
                    "Live GPS map UI",
                    "Driver telemetry ingestion endpoint",
                ],
                "modifiedRequirements": ["Order confirmation & status email templates"],
                "affectedComponents": [
                    "Order Detail Page",
                    "Admin Fulfillment Panel",
                    "Notification Service",
                ],
                "dependencies": ["Courier tracking ID entry during dispatch"],
                "newDecisionsRequired": ["Confirm list of 4-5 order status labels with ops manager"],
                "possibleRisks": ["Ops manager may still expect visual map pin for local van deliveries"],
                "questionsForClient": [
                    "Would dispatch milestones + carrier tracking link cover your mid-February launch?"
                ],
                "consequenceSummary": 'Reduces architectural complexity and removes the main contradiction with the "lean v1" mid-February target.',
                "estimatedDebtDelta": -14,
            }
        ],
        "finalBrief": {
            "projectOverview": "A focused B2B wholesale ordering portal enabling cafe partners of Veloce Roasters to view contract pricing, reorder past shipments in two clicks, and complete checkout via Stripe or approved Net-30 terms.",
            "objectives": [
                "Eliminate manual spreadsheet and email wholesale order entry before mid-February.",
                "Support account-level contract pricing and rapid two-click repeat ordering.",
                "Provide clean admin SKU inventory adjustments and QuickBooks-ready CSV exports.",
            ],
            "deliverables": [
                "Authenticated wholesale buyer portal with contract price lists",
                "Two-click reorder workflow and cart management",
                "Dual checkout flow (Stripe card + Net-30 invoice flag)",
                "Internal admin inventory & order export dashboard",
            ],
            "outOfScope": [
                "Direct bi-directional ERP / QuickBooks live API sync (CSV export only in v1)",
                "Public retail D2C storefront",
            ],
            "acceptanceCriteria": [
                "Approved wholesale buyer sees negotiated unit prices upon login.",
                "Past order can be duplicated to cart in 2 clicks or fewer.",
                "Top 15 Net-30 accounts complete checkout without card input.",
            ],
            "assumptionsAndLimitations": [
                "Live map tracking scope remains unverified pending carrier/fleet clarification.",
                "QuickBooks CSV format awaits sample file from client bookkeeper.",
            ],
        },
    },
    {
        "id": "brief-northstar-intake",
        "name": "Northstar Clinic Patient Intake",
        "clientName": "Northstar Health",
        "createdAt": "2026-11-21T11:00:00Z",
        "updatedAt": "2026-12-01T16:40:00Z",
        "status": "ready",
        "isDemo": True,
        "analysisMode": "demo",
        "projectContext": "Digital pre-visit forms and insurance card capture for 3 outpatient clinics.",
        "targetDeadline": "2027-01-30",
        "budgetRange": "$28,000 - $35,000",
        "rawClientRequest": "Patients should complete digital intake forms on their phone via an SMS link 24 hours before their visit, upload front and back photos of their insurance card, and sign our consent PDF. Receptionists need a daily queue showing who has completed intake and who still needs follow-up at check-in. No EHR write-back in phase 1—staff will download a clean intake summary PDF to attach manually.",
        "requirements": [
            {
                "id": "req-n1",
                "title": "SMS-Triggered Mobile Intake Link (T-24h)",
                "explanation": "Automated SMS reminder sent 24 hours prior to appointment with secure tokenized intake link.",
                "category": "confirmed",
                "sourceEvidence": "complete digital intake forms on their phone via an SMS link 24 hours before their visit",
                "verificationStatus": "confirmed",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": [],
                "origin": "client_stated",
            },
            {
                "id": "req-n2",
                "title": "Insurance Card Front/Back Photo Upload",
                "explanation": "Mobile camera/file upload for front and back insurance card images.",
                "category": "confirmed",
                "sourceEvidence": "upload front and back photos of their insurance card",
                "verificationStatus": "confirmed",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": ["req-n1"],
                "origin": "client_stated",
            },
            {
                "id": "req-n3",
                "title": "Consent PDF E-Signature",
                "explanation": "Patient reviews and signs clinic consent PDF directly inside the mobile flow.",
                "category": "confirmed",
                "sourceEvidence": "sign our consent PDF",
                "verificationStatus": "confirmed",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": ["req-n1"],
                "origin": "client_stated",
            },
            {
                "id": "req-n4",
                "title": "Receptionist Daily Intake Status Queue",
                "explanation": "Front-desk view listing today's appointments with completed/pending status and downloadable summary PDF.",
                "category": "confirmed",
                "sourceEvidence": "daily queue showing who has completed intake and who still needs follow-up at check-in... download a clean intake summary PDF",
                "verificationStatus": "confirmed",
                "impactLevel": "medium",
                "scopeBucket": "must_have",
                "dependencies": ["req-n1", "req-n3"],
                "origin": "client_stated",
            },
            {
                "id": "req-n5",
                "title": "Appointment Roster Import Method",
                "explanation": "How tomorrow's scheduled appointments enter the system without EHR write-back (CSV upload vs. read-only calendar feed).",
                "category": "unclear",
                "sourceEvidence": "No EHR write-back in phase 1",
                "verificationStatus": "needs_review",
                "impactLevel": "medium",
                "scopeBucket": "should_have",
                "dependencies": ["req-n1"],
                "origin": "ai_inferred",
            },
        ],
        "risks": [
            {
                "id": "risk-n1",
                "title": "PHI Encryption & Retention Compliance",
                "description": "Uploading insurance card photos and health intake responses requires HIPAA-aligned storage encryption.",
                "kind": "technical_dependency",
                "severity": "medium",
                "affectedRequirements": ["req-n1", "req-n2"],
                "resolved": True,
            }
        ],
        "evidence": [
            {
                "id": "ev-n1",
                "requirementId": "req-n1",
                "requirementTitle": "SMS-Triggered Mobile Intake Link (T-24h)",
                "quote": "complete digital intake forms on their phone via an SMS link 24 hours before their visit",
                "startIndex": 17,
                "endIndex": 105,
                "verificationStatus": "verified",
            }
        ],
        "decisions": [
            {
                "id": "dec-n1",
                "title": "Confirm Daily Appointment Schedule Upload Format",
                "description": "Confirm whether receptionists upload a daily EHR export CSV or sync via read-only HL7/FHIR feed.",
                "impactLevel": "medium",
                "dependencyCount": 1,
                "urgency": "before_build",
                "status": "open",
                "affectedComponent": "Scheduler Ingestion",
                "recommendedAction": "Support daily CSV upload in Phase 1 with schema validation.",
            },
            {
                "id": "dec-n2",
                "title": "Confirm BAA-Covered Cloud Storage Region",
                "description": "Compliance officer approved AWS US-East encrypted S3 bucket with 90-day image purge.",
                "impactLevel": "high",
                "dependencyCount": 2,
                "urgency": "immediate",
                "status": "answered",
                "affectedComponent": "Document Storage",
                "recommendedAction": "Provision encrypted storage bucket with lifecycle rule.",
                "resolvedAnswer": "Approved encrypted US-East storage with BAA.",
            },
        ],
        "questions": [
            {
                "id": "q-n1",
                "question": "Will front-desk staff upload tomorrow's appointment list via CSV each afternoon, or export from a specific EHR?",
                "whyItMatters": "Determines how the T-24h SMS trigger knows patient phone numbers and appointment times.",
                "affectedRequirement": "Appointment Roster Import Method",
                "priority": "medium",
                "suggestedChoices": ["Daily CSV upload by receptionist", "Read-only EHR calendar sync"],
                "status": "pending",
            }
        ],
        "scenarios": [],
        "finalBrief": {
            "projectOverview": "Mobile-first pre-visit patient intake and receptionist readiness queue for three Northstar outpatient clinics.",
            "objectives": [
                "Reduce waiting room clipboard bottlenecks.",
                "Ensure signed consent and insurance card images are ready prior to check-in.",
            ],
            "deliverables": [
                "SMS reminder engine",
                "Mobile intake & photo upload web flow",
                "Receptionist queue & PDF summary generator",
            ],
            "outOfScope": ["Bi-directional EHR write-back in Phase 1"],
            "acceptanceCriteria": [
                "Patients receive SMS 24h before appointment and submit signed PDF + insurance photos."
            ],
            "assumptionsAndLimitations": [
                "Requires BAA-compliant SMS and object storage accounts provided by client."
            ],
        },
    },
    {
        "id": "brief-harbor-quote",
        "name": "Harbor Freight Quote Estimator",
        "clientName": "Harbor Marine Logistics",
        "createdAt": "2026-11-18T14:15:00Z",
        "updatedAt": "2026-11-30T09:10:00Z",
        "status": "in_review",
        "isDemo": True,
        "analysisMode": "demo",
        "projectContext": "Internal sales quoting tool for sea/air cargo lanes.",
        "targetDeadline": "2027-03-01",
        "budgetRange": "$14,000 - $20,000",
        "rawClientRequest": "Our sales reps need an internal calculator to quote LCL and FCL freight shipments with configurable port surcharge tables, margin presets, and a branded PDF quote button. Multi-currency USD/EUR support is needed, though exchange rates can update once daily.",
        "requirements": [
            {
                "id": "req-h1",
                "title": "LCL & FCL Freight Rate Calculator",
                "explanation": "Internal calculator supporting container and volume-based freight lane calculations.",
                "category": "confirmed",
                "sourceEvidence": "internal calculator to quote LCL and FCL freight shipments",
                "verificationStatus": "confirmed",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": [],
                "origin": "client_stated",
            },
            {
                "id": "req-h2",
                "title": "Configurable Port Surcharge & Margin Presets",
                "explanation": "Admin-editable surcharge rules and sales margin tier presets.",
                "category": "confirmed",
                "sourceEvidence": "configurable port surcharge tables, margin presets",
                "verificationStatus": "confirmed",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": ["req-h1"],
                "origin": "client_stated",
            },
            {
                "id": "req-h3",
                "title": "Branded PDF Quote Export",
                "explanation": "One-click generation of customer-facing PDF quote documents.",
                "category": "confirmed",
                "sourceEvidence": "branded PDF quote button",
                "verificationStatus": "confirmed",
                "impactLevel": "medium",
                "scopeBucket": "must_have",
                "dependencies": ["req-h1"],
                "origin": "client_stated",
            },
            {
                "id": "req-h4",
                "title": "Daily USD/EUR Rate Refresh & Lock",
                "explanation": "Daily FX sync; unclear whether locked quotes retain the issuance date rate or re-price.",
                "category": "unclear",
                "sourceEvidence": "Multi-currency USD/EUR support is needed, though exchange rates can update once daily",
                "verificationStatus": "needs_review",
                "impactLevel": "medium",
                "scopeBucket": "should_have",
                "dependencies": ["req-h1"],
                "origin": "client_stated",
            },
        ],
        "risks": [
            {
                "id": "risk-h1",
                "title": "Historical Quote FX Rate Locking",
                "description": "If FX updates daily without freezing the rate on issued PDFs, revisiting a saved quote may display a different total.",
                "kind": "scope_risk",
                "severity": "medium",
                "affectedRequirements": ["req-h4", "req-h3"],
                "resolved": False,
            }
        ],
        "evidence": [
            {
                "id": "ev-h1",
                "requirementId": "req-h1",
                "requirementTitle": "LCL & FCL Freight Rate Calculator",
                "quote": "internal calculator to quote LCL and FCL freight shipments",
                "startIndex": 23,
                "endIndex": 82,
                "verificationStatus": "verified",
            }
        ],
        "decisions": [
            {
                "id": "dec-h1",
                "title": "Freeze FX Rate on Quote Issuance vs. Live Recalculation",
                "description": "Decide if saved quotes lock the USD/EUR rate for 14-day validity windows.",
                "impactLevel": "medium",
                "dependencyCount": 2,
                "urgency": "before_build",
                "status": "open",
                "affectedComponent": "Quote Persistence & FX",
                "recommendedAction": "Snapshot FX rate at quote save time and show expiration date on PDF.",
            },
            {
                "id": "dec-h2",
                "title": "Confirm Surcharge Rule Precedence",
                "description": "Define how port-specific overrides interact with global fuel surcharges.",
                "impactLevel": "low",
                "dependencyCount": 1,
                "urgency": "later",
                "status": "answered",
                "affectedComponent": "Pricing Engine",
                "recommendedAction": "Port override supersedes global default.",
                "resolvedAnswer": "Port-level surcharge overrides global default.",
            },
        ],
        "questions": [
            {
                "id": "q-h1",
                "question": "Once a PDF quote is generated for a customer, should its USD/EUR exchange rate remain locked for a quote validity window (e.g. 7 or 14 days)?",
                "whyItMatters": "Prevents discrepancies when a customer accepts a quote days later.",
                "affectedRequirement": "Daily USD/EUR Rate Refresh & Lock",
                "priority": "medium",
                "suggestedChoices": [
                    "Lock rate at quote creation for 14 days",
                    "Always recalculate at live daily rate",
                ],
                "status": "pending",
            }
        ],
        "scenarios": [],
        "finalBrief": {
            "projectOverview": "Internal multi-currency freight quoting web app for Harbor Marine Logistics sales reps.",
            "objectives": [
                "Standardize LCL/FCL quoting accuracy and margin controls.",
                "Speed up branded PDF quote delivery.",
            ],
            "deliverables": ["Quote builder UI", "Admin surcharge matrix", "PDF generator"],
            "outOfScope": ["Customer self-service booking portal"],
            "acceptanceCriteria": [
                "Sales rep generates accurate USD/EUR PDF quote under 60 seconds."
            ],
            "assumptionsAndLimitations": [
                "Daily FX feed source to be selected (ECB or OpenExchangeRates)."
            ],
        },
    },
    {
        "id": "brief-atelier-booking",
        "name": "Atelier Studio Booking & Deposits",
        "clientName": "Atelier Form",
        "createdAt": "2026-11-12T08:45:00Z",
        "updatedAt": "2026-11-26T17:20:00Z",
        "status": "ready",
        "isDemo": True,
        "analysisMode": "demo",
        "projectContext": "Appointment scheduling with 25% deposit capture for architectural consultations.",
        "targetDeadline": "2027-01-18",
        "budgetRange": "$9,000 - $12,000",
        "rawClientRequest": "Clients book 60-minute design consultations from our website, pick a senior or associate architect, pay a 25% deposit via Stripe, and get a Google Calendar invite automatically. Rescheduling up to 24 hours before should be free; inside 24 hours the deposit is forfeited.",
        "requirements": [
            {
                "id": "req-a1",
                "title": "Consultant Tier Availability Calendar",
                "explanation": "Public booking calendar separated by Senior vs. Associate architect availability.",
                "category": "confirmed",
                "sourceEvidence": "book 60-minute design consultations from our website, pick a senior or associate architect",
                "verificationStatus": "confirmed",
                "impactLevel": "medium",
                "scopeBucket": "must_have",
                "dependencies": [],
                "origin": "client_stated",
            },
            {
                "id": "req-a2",
                "title": "25% Stripe Deposit & 24h Cancellation Policy",
                "explanation": "Collect 25% upfront deposit and enforce automated 24-hour reschedule cutoff.",
                "category": "confirmed",
                "sourceEvidence": "pay a 25% deposit via Stripe... Rescheduling up to 24 hours before should be free; inside 24 hours the deposit is forfeited",
                "verificationStatus": "confirmed",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": ["req-a1"],
                "origin": "client_stated",
            },
            {
                "id": "req-a3",
                "title": "Automated Google Calendar Invite Sync",
                "explanation": "Two-way Google Calendar conflict check and automatic invite dispatch.",
                "category": "confirmed",
                "sourceEvidence": "get a Google Calendar invite automatically",
                "verificationStatus": "confirmed",
                "impactLevel": "medium",
                "scopeBucket": "must_have",
                "dependencies": ["req-a1"],
                "origin": "client_stated",
            },
        ],
        "risks": [],
        "evidence": [
            {
                "id": "ev-a1",
                "requirementId": "req-a2",
                "requirementTitle": "25% Stripe Deposit & 24h Cancellation Policy",
                "quote": "pay a 25% deposit via Stripe",
                "startIndex": 99,
                "endIndex": 127,
                "verificationStatus": "verified",
            }
        ],
        "decisions": [
            {
                "id": "dec-a1",
                "title": "Confirm Stripe Refund Automation vs. Credit Voucher",
                "description": "Client confirmed automatic Stripe partial/full credit on reschedule, forfeiture inside 24h.",
                "impactLevel": "low",
                "dependencyCount": 1,
                "urgency": "later",
                "status": "answered",
                "affectedComponent": "Payments",
                "recommendedAction": "Keep deposit held; allow free slot move >24h.",
                "resolvedAnswer": "Free slot reschedule >24h; no cash refund needed unless studio cancels.",
            }
        ],
        "questions": [],
        "scenarios": [],
        "finalBrief": {
            "projectOverview": "Streamlined consultation booking and 25% Stripe deposit portal synced with Google Calendar.",
            "objectives": [
                "Eliminate no-shows via upfront 25% deposits.",
                "Automate calendar scheduling across architect tiers.",
            ],
            "deliverables": [
                "Booking flow",
                "Stripe deposit checkout",
                "Google Calendar webhook sync",
            ],
            "outOfScope": ["Full project billing & invoicing"],
            "acceptanceCriteria": [
                "Double-bookings prevented via real-time Google Calendar free/busy check."
            ],
            "assumptionsAndLimitations": ["All architects maintain active Google Workspace calendars."],
        },
    },
    {
        "id": "brief-lumen-triage",
        "name": "Lumen Internal Support Triage",
        "clientName": "Lumen Cloud Ops",
        "createdAt": "2026-11-05T13:00:00Z",
        "updatedAt": "2026-11-29T11:30:00Z",
        "status": "needs_clarification",
        "isDemo": True,
        "analysisMode": "demo",
        "projectContext": "Consolidating Slack and email IT tickets into a single SLA queue.",
        "targetDeadline": "2027-02-28",
        "budgetRange": "$22,000 - $30,000",
        "rawClientRequest": "We get IT help requests in Slack #it-help and support@lumen.io. We want one triage dashboard with SLA timers, automatic category tagging, and SSO login. Also maybe an AI auto-responder that closes simple password tickets automatically without human review—actually wait, compliance might require an agent to approve before closing.",
        "requirements": [
            {
                "id": "req-l1",
                "title": "Unified Slack + Email Ticket Ingestion",
                "explanation": "Normalize incoming requests from #it-help Slack channel and support@lumen.io inbox into one queue.",
                "category": "confirmed",
                "sourceEvidence": "get IT help requests in Slack #it-help and support@lumen.io. We want one triage dashboard",
                "verificationStatus": "confirmed",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": [],
                "origin": "client_stated",
            },
            {
                "id": "req-l2",
                "title": "SLA Timers & SSO Authentication",
                "explanation": "Track response/resolution SLA timers and authenticate internal agents via company SSO.",
                "category": "confirmed",
                "sourceEvidence": "with SLA timers, automatic category tagging, and SSO login",
                "verificationStatus": "confirmed",
                "impactLevel": "high",
                "scopeBucket": "must_have",
                "dependencies": ["req-l1"],
                "origin": "client_stated",
            },
            {
                "id": "req-l3",
                "title": "Auto-Close Password Tickets vs. Human Approval",
                "explanation": "Client expressed conflicting expectations between zero-touch AI auto-closure and compliance-mandated agent approval.",
                "category": "unclear",
                "sourceEvidence": "closes simple password tickets automatically without human review—actually wait, compliance might require an agent to approve before closing",
                "verificationStatus": "needs_review",
                "impactLevel": "high",
                "scopeBucket": "needs_clarification",
                "dependencies": ["req-l1"],
                "origin": "client_stated",
            },
            {
                "id": "req-l4",
                "title": "Identity Provider (Okta / Google / Azure AD) & SLA Tiers",
                "explanation": "Specific SSO provider protocol (SAML vs. OIDC) and SLA minute thresholds per priority are missing.",
                "category": "missing",
                "sourceEvidence": None,
                "verificationStatus": "unverified",
                "impactLevel": "medium",
                "scopeBucket": "needs_clarification",
                "dependencies": ["req-l2"],
                "origin": "ai_inferred",
            },
        ],
        "risks": [
            {
                "id": "risk-l1",
                "title": "Direct Contradiction on Automated Ticket Closure",
                "description": 'Message both proposes closing password tickets "without human review" and immediately notes "compliance might require an agent to approve".',
                "kind": "contradiction",
                "severity": "high",
                "sourceEvidenceA": "closes simple password tickets automatically without human review",
                "sourceEvidenceB": "compliance might require an agent to approve before closing",
                "affectedRequirements": ["req-l3"],
                "resolved": False,
            }
        ],
        "evidence": [
            {
                "id": "ev-l1",
                "requirementId": "req-l3",
                "requirementTitle": "Auto-Close Password Tickets vs. Human Approval",
                "quote": "closes simple password tickets automatically without human review—actually wait, compliance might require an agent to approve before closing",
                "startIndex": 205,
                "endIndex": 344,
                "verificationStatus": "partial",
                "note": "Self-contradicting clause flagged for security/compliance sign-off.",
            }
        ],
        "decisions": [
            {
                "id": "dec-l1",
                "title": "Compliance Sign-Off on AI Auto-Reply vs. Draft-Only Mode",
                "description": "Determine if AI drafts replies for 1-click human approval rather than auto-closing tickets.",
                "impactLevel": "high",
                "dependencyCount": 2,
                "urgency": "immediate",
                "status": "open",
                "affectedComponent": "Triage Automation Rules",
                "recommendedAction": "Default v1 to AI-drafted reply + human 1-click approve/close.",
            },
            {
                "id": "dec-l2",
                "title": "Confirm Company SSO Provider & SLA Targets",
                "description": "Obtain IdP metadata (Okta/Entra/Google) and target P1/P2/P3 response times.",
                "impactLevel": "medium",
                "dependencyCount": 2,
                "urgency": "before_build",
                "status": "open",
                "affectedComponent": "Auth & SLA Engine",
                "recommendedAction": "Request IdP protocol and SLA table from IT lead.",
            },
        ],
        "questions": [
            {
                "id": "q-l1",
                "question": "For compliance, should password reset responses require 1-click agent approval before sending and closing?",
                "whyItMatters": "Determines whether automation acts autonomously or as an agent co-pilot.",
                "affectedRequirement": "Auto-Close Password Tickets vs. Human Approval",
                "priority": "high",
                "suggestedChoices": [
                    "Require 1-click agent approval (Draft mode)",
                    "Allow autonomous close for verified Slack users only",
                ],
                "status": "pending",
            }
        ],
        "scenarios": [],
        "finalBrief": {
            "projectOverview": "Unified Slack and email IT triage queue with SLA monitoring, SSO, and compliance-safe response drafting.",
            "objectives": [
                "Consolidate Slack and email intake.",
                "Enforce SLA visibility across IT support.",
            ],
            "deliverables": ["Slack & IMAP ingestion", "Triage queue with SLA timers", "SSO login"],
            "outOfScope": ["Autonomous ticket closure until compliance sign-off"],
            "acceptanceCriteria": [
                "Tickets from Slack and email appear in unified queue within 30 seconds."
            ],
            "assumptionsAndLimitations": [
                "Compliance policy on AI-assisted closure pending final sign-off."
            ],
        },
    },
]


def _scope_dict_ids(item: dict, prefix: str) -> dict:
    cloned = dict(item)
    cloned["id"] = f"{prefix}-{item['id']}"

    req_id_map: dict[str, str] = {}
    new_reqs = []
    for req in item.get("requirements", []):
        new_id = f"{prefix}-{req['id']}"
        req_id_map[req["id"]] = new_id
    for req in item.get("requirements", []):
        r_copy = dict(req)
        r_copy["id"] = req_id_map[req["id"]]
        r_copy["dependencies"] = [req_id_map.get(dep, dep) for dep in req.get("dependencies", [])]
        new_reqs.append(r_copy)
    cloned["requirements"] = new_reqs

    new_risks = []
    for rk in item.get("risks", []):
        rk_copy = dict(rk)
        rk_copy["id"] = f"{prefix}-{rk['id']}"
        rk_copy["affectedRequirements"] = [
            req_id_map.get(rid, rid) for rid in rk.get("affectedRequirements", [])
        ]
        new_risks.append(rk_copy)
    cloned["risks"] = new_risks

    new_ev = []
    for ev in item.get("evidence", []):
        ev_copy = dict(ev)
        ev_copy["id"] = f"{prefix}-{ev['id']}"
        ev_copy["requirementId"] = req_id_map.get(ev["requirementId"], ev["requirementId"])
        new_ev.append(ev_copy)
    cloned["evidence"] = new_ev

    cloned["decisions"] = [{**d, "id": f"{prefix}-{d['id']}"} for d in item.get("decisions", [])]
    cloned["questions"] = [{**q, "id": f"{prefix}-{q['id']}"} for q in item.get("questions", [])]
    cloned["scenarios"] = [{**s, "id": f"{prefix}-{s['id']}"} for s in item.get("scenarios", [])]
    return cloned


def seed_demo_briefs(
    db: Session,
    *,
    force_reset: bool = False,
    freelancer_id: str | None = None,
) -> None:
    if freelancer_id is None:
        return

    prefix = freelancer_id.replace("frl-", "")[:8]
    if force_reset:
        # Only replace the seeded sample projects (deterministic IDs). Never delete the freelancer's own projects,
        # including older ones that were stored with is_demo=True by the no-Gemini analysis path.
        seeded_ids = [f"{prefix}-{item['id']}" for item in DEMO_BRIEF_DICTS]
        existing = db.scalars(
            select(BriefRecord).where(
                BriefRecord.freelancer_id == freelancer_id,
                BriefRecord.is_demo.is_(True),
                BriefRecord.id.in_(seeded_ids),
            )
        ).all()
        for row in existing:
            db.delete(row)
        db.flush()
    else:
        existing_id = db.scalars(
            select(BriefRecord.id).where(BriefRecord.freelancer_id == freelancer_id).limit(1)
        ).first()
        if existing_id is not None:
            return

    for item in DEMO_BRIEF_DICTS:
        scoped = _scope_dict_ids(item, prefix)
        schema = ProjectBriefSchema.model_validate(scoped)
        db.add(schema_to_brief_record(schema, freelancer_id=freelancer_id))
    db.commit()
