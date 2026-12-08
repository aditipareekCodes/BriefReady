import uuid
from ..schemas import (
    ClientQuestionSchema,
    RequirementItemSchema,
    RiskContradictionSchema,
)


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


PRIORITY_RANK = {"high": 0, "medium": 1, "low": 2}


class QuestionService:
    """
    Generates and prioritizes client questions from missing prerequisites,
    unclear clauses, and detected contradictions.
    """

    @staticmethod
    def ensure_questions(
        requirements: list[RequirementItemSchema],
        risks: list[RiskContradictionSchema],
        existing_questions: list[ClientQuestionSchema],
    ) -> list[ClientQuestionSchema]:
        questions = list(existing_questions)
        covered = {q.affected_requirement.lower() for q in questions}

        for req in requirements:
            if req.category in {"missing", "unclear"} and req.title.lower() not in covered:
                is_missing = req.category == "missing"
                questions.append(
                    ClientQuestionSchema(
                        id=_uid("q"),
                        question=(
                            f"Could you clarify the exact requirements for '{req.title}'?"
                            if not is_missing
                            else f"We noticed '{req.title}' was not specified—what is your expectation for v1?"
                        ),
                        why_it_matters=req.explanation,
                        affected_requirement=req.title,
                        priority=req.impact_level,
                        suggested_choices=(
                            ["Include in v1 with standard defaults", "Defer to Phase 2"]
                            if not is_missing
                            else ["Provide specification now", "Defer to Phase 2"]
                        ),
                        status="pending",
                    )
                )
                covered.add(req.title.lower())

        for risk in risks:
            if risk.kind == "contradiction" and risk.title.lower() not in covered:
                questions.append(
                    ClientQuestionSchema(
                        id=_uid("q"),
                        question=f"How should we resolve the conflict in '{risk.title}' for v1?",
                        why_it_matters=risk.description,
                        affected_requirement=risk.title,
                        priority=risk.severity,
                        suggested_choices=[
                            "Prioritize lean timeline & defer heavy feature",
                            "Expand timeline/budget to support full capability",
                        ],
                        status="pending",
                    )
                )
                covered.add(risk.title.lower())

        questions.sort(key=lambda q: PRIORITY_RANK.get(q.priority, 1))
        return questions
