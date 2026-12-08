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
      <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-white to-[#e6e9ff] border border-[#d6dbf5] text-[#6d65c2] shadow-[0_6px_16px_rgba(91,103,161,0.1)] flex items-center justify-center mb-3">
        {icon}
      </div>
      <h3 className="text-[16px] font-semibold text-[#171b3c]">{title}</h3>
      <p className="text-[13.5px] text-[#66708f] mt-1 max-w-md">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </Card>
  );
}
