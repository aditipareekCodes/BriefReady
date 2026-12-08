import re
import uuid
from datetime import datetime, timezone
from typing import Literal

from ..exceptions import GeminiAPIError, GeminiUnavailableError
from ..schemas import ProjectBriefSchema, ScopeScenarioSchema
from .evidence_service import EvidenceService
from .gemini_service import GeminiService


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _split_clauses(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n+|;\s*", text.strip())
    return [p.strip(" -•*") for p in parts if len(p.strip(" -•*")) >= 5]


class ComparisonService:
    """
    Scope Time Machine service: compares two project scope versions and
    identifies added, removed, and modified requirements + downstream risks.
    """

    def __init__(self, gemini_service: GeminiService | None = None):
        self.gemini = gemini_service or GeminiService()

    def compare_versions(
        self,
        *,
        brief: ProjectBriefSchema,
        title: str,
        original_summary: str,
        proposed_change: str,
        mode: Literal["auto", "demo", "gemini"] = "auto",
    ) -> ScopeScenarioSchema:
        now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

        if mode == "gemini":
            output = self.gemini.compare_scopes(
                project_name=brief.name,
                title=title,
                original_summary=original_summary,
                proposed_change=proposed_change,
            )
            added, removed, modified = EvidenceService.verify_scope_comparison(
                original_summary=original_summary,
                proposed_change=proposed_change,
                added=output.added_requirements,
                removed=output.removed_requirements,
                modified=output.modified_requirements,
            )
            return ScopeScenarioSchema(
                id=_uid("sc"),
                title=title.strip(),
                original_summary=original_summary.strip(),
                proposed_change=proposed_change.strip(),
                created_at=now,
                status="proposed",
                added_requirements=added,
                removed_requirements=removed,
                modified_requirements=modified,
                affected_components=output.affected_components,
                dependencies=output.dependencies,
                new_decisions_required=output.new_decisions_required,
                possible_risks=output.possible_risks,
                questions_for_client=output.questions_for_client,
                consequence_summary=output.consequence_summary,
                estimated_debt_delta=output.estimated_debt_delta,
            )

        if mode == "auto" and self.gemini.settings.is_gemini_configured:
            try:
                output = self.gemini.compare_scopes(
                    project_name=brief.name,
                    title=title,
                    original_summary=original_summary,
                    proposed_change=proposed_change,
                )
                added, removed, modified = EvidenceService.verify_scope_comparison(
                    original_summary=original_summary,
                    proposed_change=proposed_change,
                    added=output.added_requirements,
                    removed=output.removed_requirements,
                    modified=output.modified_requirements,
                )
                return ScopeScenarioSchema(
                    id=_uid("sc"),
                    title=title.strip(),
                    original_summary=original_summary.strip(),
                    proposed_change=proposed_change.strip(),
                    created_at=now,
                    status="proposed",
                    added_requirements=added,
                    removed_requirements=removed,
                    modified_requirements=modified,
                    affected_components=output.affected_components,
                    dependencies=output.dependencies,
                    new_decisions_required=output.new_decisions_required,
                    possible_risks=output.possible_risks,
                    questions_for_client=output.questions_for_client,
                    consequence_summary=output.consequence_summary,
                    estimated_debt_delta=output.estimated_debt_delta,
                )
            except (GeminiUnavailableError, GeminiAPIError):
                pass

        # Deterministic Demo Mode comparison
        orig_clauses = _split_clauses(original_summary)
        prop_clauses = _split_clauses(proposed_change)

        orig_lower = {c.lower() for c in orig_clauses}
        prop_lower = {c.lower() for c in prop_clauses}

        added = [c for c in prop_clauses if c.lower() not in orig_lower]
        removed = [c for c in orig_clauses if c.lower() not in prop_lower]

        # Find existing brief requirements whose keywords overlap with proposed change
        prop_words = set(re.findall(r"[a-z0-9]{4,}", proposed_change.lower()))
        modified: list[str] = []
        for req in brief.requirements:
            req_words = set(re.findall(r"[a-z0-9]{4,}", req.title.lower()))
            if req_words & prop_words:
                modified.append(req.title)

        if not modified and brief.requirements:
            modified = [r.title for r in brief.requirements[:2]]

        if not added:
            added = [proposed_change.strip()]

        debt_delta = min(30, max(-20, len(added) * 5 - len(removed) * 4))

        return ScopeScenarioSchema(
            id=_uid("sc"),
            title=title.strip(),
            original_summary=original_summary.strip(),
            proposed_change=proposed_change.strip(),
            created_at=now,
            status="proposed",
            added_requirements=added,
            removed_requirements=removed,
            modified_requirements=modified,
            affected_components=["Core Application Flow", "Data Model & API", "Acceptance Tests"],
            dependencies=[r.title for r in brief.requirements[:2]],
            new_decisions_required=[
                f"Confirm timeline & cost impact of '{title.strip()}' with {brief.client_name}"
            ],
            possible_risks=[
                "Adding or removing requirements mid-stream may invalidate prior QA acceptance criteria."
            ],
            questions_for_client=[
                f"Should '{title.strip()}' ship in v1 (adjusting deadline) or move to Phase 2?"
            ],
            consequence_summary=(
                f"Detected {len(added)} added requirement(s), {len(removed)} removed item(s), "
                f"and {len(modified)} impacted existing requirement(s)."
            ),
            estimated_debt_delta=debt_delta,
        )
