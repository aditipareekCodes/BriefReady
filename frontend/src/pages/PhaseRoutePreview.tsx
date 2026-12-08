import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Construction } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { useBriefStore } from '../hooks/briefContext';

interface PhaseRoutePreviewProps {
  title: string;
  description: string;
  phaseNote?: string;
}

export function PhaseRoutePreview({
  title,
  description,
  phaseNote = 'Scheduled for Phase 3 build',
}: PhaseRoutePreviewProps) {
  const navigate = useNavigate();
  const { activeBrief } = useBriefStore();

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <Badge tone="neutral">{phaseNote}</Badge>
          <h1 className="text-[26px] font-semibold text-[#171b3c] mt-2">{title}</h1>
          <p className="text-[14px] text-[#66708f] mt-1">{description}</p>
        </div>
        <Button
          variant="secondary"
          leftIcon={<ArrowLeft className="h-4 w-4" />}
          onClick={() => navigate('/app')}
        >
          Back to Overview
        </Button>
      </div>

      <Card padding="lg" className="flex flex-col items-start gap-3">
        <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-white to-[#e6e9ff] border border-[#d6dbf5] flex items-center justify-center text-[#6d65c2]">
          <Construction className="h-5 w-5" />
        </div>
        <h2 className="text-[16px] font-semibold text-[#171b3c]">
          Active Context Ready: {activeBrief?.name ?? 'No project selected'}
        </h2>
        <p className="text-[13.5px] text-[#66708f] max-w-2xl">
          Navigation and shared project state are wired up for this screen. Once you verify the Design System and Overview Dashboard, Phase 3 will populate this full interactive screen.
        </p>
      </Card>
    </div>
  );
}
