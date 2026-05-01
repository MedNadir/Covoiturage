import { Link } from 'react-router';

export interface PassengerQuickLinkCounts {
  pending: number;
  confirmed: number;
  payable: number;
  available: number;
  closed: number;
}

interface PassengerQuickLinksProps {
  counts: PassengerQuickLinkCounts;
}

interface QuickLink {
  to: string;
  label: string;
  help: string;
  helpAria: string;
  count: number;
}

export function PassengerQuickLinks({ counts }: PassengerQuickLinksProps) {
  const links: QuickLink[] = [
    {
      to: '/dashboard#mes-demandes',
      label: 'Mes demandes',
      help: 'Demande envoyee au conducteur, en attente de reponse.',
      helpAria: 'Aide Mes demandes',
      count: counts.pending,
    },
    {
      to: '/dashboard#mes-trajets-confirmes',
      label: 'Mes trajets confirmes',
      help: 'Trajets acceptes et confirmes (siege reserve).',
      helpAria: 'Aide Mes trajets confirmes',
      count: counts.confirmed,
    },
    {
      to: '/dashboard#mes-reservations-payer',
      label: 'Mes reservations a payer',
      help: 'Reservation acceptee, paiement en attente.',
      helpAria: 'Aide Mes reservations a payer',
      count: counts.payable,
    },
    {
      to: '/dashboard#trajets-disponibles',
      label: 'Trajets disponibles',
      help: 'Trajets que vous pouvez reserver maintenant.',
      helpAria: 'Aide Trajets disponibles',
      count: counts.available,
    },
    {
      to: '/dashboard#trajets-annules',
      label: 'Trajets annules',
      help: 'Reservations refusees, expirees ou annulees.',
      helpAria: 'Aide Trajets annules',
      count: counts.closed,
    },
  ];

  return (
    <div className="rounded-2xl border border-white/70 bg-white/95 p-4 shadow-2xl backdrop-blur-md sm:p-6 lg:order-2 lg:h-full">
      <div className="space-y-3">
        {links.map((link) => (
          <Link
            key={link.to}
            to={link.to}
            className="flex items-center justify-between rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm text-gray-700 transition-colors hover:bg-emerald-50"
          >
            <span className="flex items-center gap-2">
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-emerald-300 text-[10px] font-semibold text-emerald-700"
                title={link.help}
                aria-label={link.helpAria}
              >
                ?
              </span>
              {link.label}
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
              {link.count}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
