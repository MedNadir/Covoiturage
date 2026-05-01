import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

interface PageTitleBarProps {
  title: string;
  description?: string;
  backFallback?: string;
}

export function PageTitleBar({
  title,
  description,
  backFallback = '/dashboard',
}: PageTitleBarProps) {
  return (
    <div className="mb-6 sm:mb-8">
      <div className="flex items-center gap-3 mb-2">
        <Link
          to={backFallback}
          aria-label="Retour en arriere"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-input bg-background hover:bg-accent"
        >
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <h1 className="text-foreground">{title}</h1>
      </div>
      {description && <p className="text-muted-foreground ml-12">{description}</p>}
    </div>
  );
}
