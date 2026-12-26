import React from 'react';
import { Loader2 } from 'lucide-react';

export const LoadingSpinner: React.FC<{ label?: string }> = ({ label = 'Loading...' }) => (
  <div className="flex flex-col items-center justify-center py-16 gap-3 text-[#E8D9C5]/80">
    <Loader2 className="w-8 h-8 text-[#FF6B2C] animate-spin" />
    <p className="text-sm font-medium">{label}</p>
  </div>
);
