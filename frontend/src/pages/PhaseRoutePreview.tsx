import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Construction } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n } from '../i18n';

interface PhaseRoutePreviewProps {
  title: string;
  description: string;
  phaseNote?: string;
}

export function PhaseRoutePreview({
  title,
  description,
  phaseNote,
}: PhaseRoutePreviewProps) {
  const navigate = useNavigate();
  const { activeBrief } = useBriefStore();
  const { t } = useI18n();

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <Badge tone="neutral">{phaseNote ?? t('app.phaseNoteDefault')}</Badge>
          <h1 className="text-[26px] font-semibold text-[#0C0A08] mt-2">{title}</h1>
          <p className="text-[14px] text-[#6D6C6B] mt-1">{description}</p>
        </div>
        <Button
          variant="secondary"
          leftIcon={<ArrowLeft className="h-4 w-4" />}
          onClick={() => navigate('/app')}
        >
          {t('app.backToOverview')}
        </Button>
      </div>

      <Card padding="lg" className="flex flex-col items-start gap-3">
        <div className="h-10 w-10 rounded-lg bg-[#EEECE8] border border-[#D2CECB] flex items-center justify-center text-[#0C0A08]">
          <Construction className="h-5 w-5" />
        </div>
        <h2 className="text-[16px] font-semibold text-[#0C0A08]">
          {t('app.activeContextReady', { name: activeBrief?.name ?? t('app.noProjectSelected') })}
        </h2>
        <p className="text-[13.5px] text-[#6D6C6B] max-w-2xl">
          {t('app.previewDescription')}
        </p>
      </Card>
    </div>
  );
}
