import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ScoreBar } from '../components/ui/ScoreBar';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n } from '../i18n';

interface HealthDimension {
  id: string;
  title: string;
  score: number;
  status: 'pass' | 'warning' | 'fail';
  summary: string;
  actionLabel: string;
  actionRoute: string;
}

export function HealthCheckPage() {
  const navigate = useNavigate();
  const { activeBrief, getScores } = useBriefStore();
  const { t } = useI18n();
  if (!activeBrief) return null;
  const scores = getScores(activeBrief);

  const totalReqs = Math.max(1, activeBrief.requirements.length);
  const verifiedReqs = activeBrief.requirements.filter(
    (r) => r.category === 'confirmed' && r.verificationStatus === 'confirmed' && Boolean(r.sourceEvidence)
  ).length;
  const confirmedReqs = activeBrief.requirements.filter((r) => r.category === 'confirmed').length;

  // 1. Completeness
  const completenessScore = Math.round(
    Math.max(
      10,
      Math.min(
        100,
        (confirmedReqs / totalReqs) * 80 +
          (activeBrief.finalBrief.acceptanceCriteria.length >= 2 ? 20 : 5) -
          scores.missingCount * 12
      )
    )
  );

  // 2. Clarity
  const clarityScore = Math.round(
    Math.max(
      10,
      Math.min(100, 100 - scores.unclearCount * 18 - scores.unresolvedRisksCount * 20)
    )
  );

  // 3. Unresolved Decisions
  const totalDecs = activeBrief.decisions.length;
  const answeredDecs = activeBrief.decisions.filter((d) => d.status === 'answered').length;
  const decisionScore =
    totalDecs === 0
      ? 100
      : Math.round((answeredDecs / totalDecs) * 100);

  // 4. Evidence Coverage
  const evidenceScore =
    confirmedReqs === 0
      ? 0
      : Math.round((verifiedReqs / Math.max(1, confirmedReqs)) * 100);

  const toStatus = (score: number): 'pass' | 'warning' | 'fail' =>
    score >= 80 ? 'pass' : score >= 55 ? 'warning' : 'fail';

  const dimensions: HealthDimension[] = [
    {
      id: 'completeness',
      title: t('health.completenessTitle'),
      score: completenessScore,
      status: toStatus(completenessScore),
      summary:
        scores.missingCount === 0
          ? t('health.completenessOk', {
              confirmed: confirmedReqs,
              criteria: activeBrief.finalBrief.acceptanceCriteria.length,
            })
          : t('health.completenessMissing', { count: scores.missingCount }),
      actionLabel: t('health.completenessAction'),
      actionRoute: '/app/analysis',
    },
    {
      id: 'clarity',
      title: t('health.clarityTitle'),
      score: clarityScore,
      status: toStatus(clarityScore),
      summary:
        scores.unclearCount === 0 && scores.unresolvedRisksCount === 0
          ? t('health.clarityOk')
          : t('health.clarityIssues', {
              unclear: scores.unclearCount,
              risks: scores.unresolvedRisksCount,
            }),
      actionLabel: t('health.clarityAction'),
      actionRoute: '/app/analysis',
    },
    {
      id: 'decisions',
      title: t('health.decisionsTitle'),
      score: decisionScore,
      status: toStatus(decisionScore),
      summary:
        scores.openDecisionsCount === 0
          ? t('health.decisionsOk')
          : t('health.decisionsOpen', {
              count: scores.openDecisionsCount,
              highImpact: scores.highImpactOpenCount,
            }),
      actionLabel: t('health.decisionsAction'),
      actionRoute: '/app/assumption-debt',
    },
      {
        id: 'evidence',
        title: t('health.evidenceTitle'),
        score: evidenceScore,
        status: toStatus(evidenceScore),
        summary: t('health.evidenceSummary', { verified: verifiedReqs, confirmed: confirmedReqs }),
        actionLabel: t('health.evidenceAction'),
        actionRoute: '/app/evidence',
      },
  ];

  const overallHealth = Math.round(
    (completenessScore + clarityScore + decisionScore + evidenceScore) / 4
  );

  const verdict =
    overallHealth >= 80 && scores.highImpactOpenCount === 0 && scores.unresolvedRisksCount === 0
      ? {
          label: t('health.verdictGo'),
          tone: 'success' as const,
          detail: t('health.verdictGoDetail'),
        }
      : overallHealth >= 55
      ? {
          label: t('health.verdictAlmost'),
          tone: 'warning' as const,
          detail: t('health.verdictAlmostDetail'),
        }
      : {
          label: t('health.verdictWait'),
          tone: 'error' as const,
          detail: t('health.verdictWaitDetail'),
        };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold text-[#171b3c]">{t('health.title')}</h1>
          <p className="text-[14px] text-[#66708f] mt-1">
            {t('health.subtitle')}{' '}
            <strong className="text-[#171b3c]">{activeBrief.name}</strong>.
          </p>
        </div>
        <Button
          variant="lime"
          rightIcon={<ArrowRight className="h-4 w-4" />}
          onClick={() => navigate('/app/final-brief')}
        >
          {t('health.viewFinalBrief')}
        </Button>
      </div>

      {/* Verdict Banner */}
      <Card dark padding="lg" className="flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[#c8c4f5] text-[11.5px] font-semibold uppercase">
              <Activity className="h-3.5 w-3.5" />
              {t('health.preBuildGate')}
            </span>
            <Badge tone={verdict.tone} dot>
              {verdict.label}
            </Badge>
          </div>
          <h2 className="text-[22px] font-semibold text-white">{activeBrief.name}</h2>
          <p className="text-[13.5px] text-[#b4bce0] max-w-2xl">{verdict.detail}</p>
        </div>

        <div className="rounded-xl bg-white/8 border border-white/14 px-6 py-4 text-center shrink-0">
          <div className="text-[11.5px] text-[#b4bce0] uppercase tracking-wider font-semibold">
            {t('health.compositeHealth')}
          </div>
          <div className="text-[36px] font-semibold text-[#c8c4f5] tabular-nums leading-tight mt-1">
            {overallHealth}%
          </div>
        </div>
      </Card>

      {/* 4 Dimension Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {dimensions.map((dim) => (
          <Card key={dim.id} padding="lg" className="flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[16px] font-semibold text-[#171b3c] flex items-center gap-2">
                  {dim.status === 'pass' ? (
                    <CheckCircle2 className="h-4 w-4 text-[#18A957]" />
                  ) : dim.status === 'warning' ? (
                    <AlertTriangle className="h-4 w-4 text-[#E6A23C]" />
                  ) : (
                    <XCircle className="h-4 w-4 text-[#D9534F]" />
                  )}
                  {dim.title}
                </h3>
                <span className="text-[18px] font-semibold text-[#171b3c] tabular-nums">
                  {dim.score}%
                </span>
              </div>

              <ScoreBar value={dim.score} height="md" />

              <p className="text-[13.5px] text-[#303653] leading-relaxed">{dim.summary}</p>
            </div>

            <div className="pt-3 border-t border-[#e6e9f7] flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                onClick={() => navigate(dim.actionRoute)}
              >
                {dim.actionLabel}
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
