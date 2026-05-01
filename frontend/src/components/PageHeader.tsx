import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { Button } from './ui/button';

interface PageHeaderProps {
  title: string;
  subtitle: string;
  backTo?: string;
  action?: ReactNode;
}

export function PageHeader({
  title,
  subtitle,
  backTo = '/dashboard',
  action,
}: PageHeaderProps) {
  const navigate = useNavigate();

  return (
    <div className="mb-6 rounded-2xl bg-gradient-to-br from-green-600 to-green-700 p-6 text-white shadow-lg sm:mb-8 sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <Button
            type="button"
            onClick={() => navigate(backTo)}
            variant="ghost"
            size="icon"
            className="h-10 w-10 rounded-xl bg-white/15 text-white hover:bg-white/25 hover:text-white"
            aria-label="Retour"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-white">{title}</h1>
            <p className="mt-1 text-green-50">{subtitle}</p>
          </div>
        </div>
        {action ? <div className="sm:pt-1">{action}</div> : null}
      </div>
    </div>
  );
}

