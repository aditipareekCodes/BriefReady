import React from 'react';
import { Card } from './Card';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <Card padding="lg" className="text-center flex flex-col items-center justify-center py-12">
      <div className="h-11 w-11 rounded-xl bg-[#EEECE8] text-[#0C0A08] flex items-center justify-center mb-3">
        {icon}
      </div>
      <h3 className="text-[16px] font-semibold text-[#0C0A08]">{title}</h3>
      <p className="text-[13.5px] text-[#6D6C6B] mt-1 max-w-md">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </Card>
  );
}
