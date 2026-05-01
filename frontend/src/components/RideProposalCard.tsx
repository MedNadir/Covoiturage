import { MapPin, Calendar, Clock, Users, DollarSign, Check, X } from 'lucide-react';
import { Button } from './ui/button';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { Card } from './ui/card';

interface RideProposal {
  id: string;
  passengerName: string;
  passengerImage: string;
  passengerRating: number;
  from: string;
  to: string;
  date: string;
  time: string;
  requestedSeats: number;
  proposedPrice: number;
  message?: string;
  timestamp: string;
}

interface RideProposalCardProps {
  proposal: RideProposal;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  isLoading?: boolean;
}

export function RideProposalCard({ proposal, onAccept, onReject, isLoading = false }: RideProposalCardProps) {
  const handleAccept = () => {
    onAccept(proposal.id);
  };

  const handleReject = () => {
    onReject(proposal.id);
  };

  return (
    <Card className="p-4 sm:p-5 bg-card border-2 border-orange-200 dark:border-orange-800/50 hover:shadow-lg transition-all">
      {/* Header with passenger info */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <ImageWithFallback
            src={proposal.passengerImage}
            alt={proposal.passengerName}
            className="w-12 h-12 rounded-full object-cover"
          />
          <div>
            <p className="text-sm sm:text-base text-foreground font-medium">{proposal.passengerName}</p>
            <p className="text-xs text-muted-foreground">⭐ {proposal.passengerRating}</p>
          </div>
        </div>
        <span className="px-2 py-1 bg-orange-100 dark:bg-orange-950/30 text-orange-700 dark:text-orange-400 text-xs rounded-full font-medium">
          Proposition
        </span>
      </div>

      {/* Route */}
      <div className="space-y-2 mb-4">
        <div className="flex items-start gap-3">
          <div className="w-3 h-3 rounded-full bg-green-600 mt-1.5"></div>
          <div className="flex-1">
            <p className="text-xs text-muted-foreground">Départ</p>
            <p className="text-sm text-foreground font-medium">{proposal.from}</p>
          </div>
        </div>
        <div className="flex items-start gap-3 ml-1.5">
          <div className="w-0.5 h-6 bg-border"></div>
        </div>
        <div className="flex items-start gap-3">
          <MapPin className="w-3 h-3 text-red-600 mt-1.5" />
          <div className="flex-1">
            <p className="text-xs text-muted-foreground">Arrivée</p>
            <p className="text-sm text-foreground font-medium">{proposal.to}</p>
          </div>
        </div>
      </div>

      {/* Details */}
      <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Calendar className="w-4 h-4" />
          <span className="text-xs sm:text-sm">{proposal.date}</span>
        </div>
        <div className="flex items-center gap-2 text-muted-foreground">
          <Clock className="w-4 h-4" />
          <span className="text-xs sm:text-sm">{proposal.time}</span>
        </div>
        <div className="flex items-center gap-2 text-muted-foreground">
          <Users className="w-4 h-4" />
          <span className="text-xs sm:text-sm">{proposal.requestedSeats} place{proposal.requestedSeats > 1 ? 's' : ''}</span>
        </div>
        <div className="flex items-center gap-2 text-orange-600">
          <DollarSign className="w-4 h-4" />
          <span className="text-xs sm:text-sm">{proposal.proposedPrice}$</span>
        </div>
      </div>

      {/* Message */}
      {proposal.message && (
        <div className="bg-muted/50 p-3 rounded-lg mb-4">
          <p className="text-xs text-muted-foreground mb-1">Message :</p>
          <p className="text-sm text-foreground">{proposal.message}</p>
        </div>
      )}

      {/* Timestamp */}
      <p className="text-xs text-muted-foreground mb-4">Reçu {proposal.timestamp}</p>

      {/* Action buttons */}
      <div className="flex gap-2">
        <Button 
          onClick={handleReject}
          disabled={isLoading}
          variant="outline" 
          className="flex-1 border-red-600 text-red-600 hover:bg-red-600 hover:text-white"
        >
          <X className="w-4 h-4 mr-2" />
          Refuser
        </Button>
        <Button 
          onClick={handleAccept}
          disabled={isLoading}
          className="flex-1 bg-green-600 hover:bg-green-700"
        >
          <Check className="w-4 h-4 mr-2" />
          Accepter
        </Button>
      </div>
    </Card>
  );
}
