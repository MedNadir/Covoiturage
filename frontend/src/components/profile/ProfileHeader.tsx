import { Camera, Edit } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';

interface ProfileHeaderProps {
  fullName: string;
  email?: string;
  image?: string;
  onEdit: () => void;
}

export function ProfileHeader({
  fullName,
  email,
  image,
  onEdit,
}: ProfileHeaderProps) {
  return (
    <Card className="p-6 border border-green-100 bg-gradient-to-br from-green-50 to-white">
      <div className="flex flex-col md:flex-row items-start md:items-center gap-5">
        <div className="relative">
          <img
            src={
              image ||
              'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400'
            }
            alt={fullName}
            className="w-24 h-24 rounded-full object-cover border-4 border-white shadow"
          />
          <button className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-green-600 text-white flex items-center justify-center shadow">
            <Camera className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1">
          <h2 className="text-xl text-foreground font-semibold">{fullName}</h2>
          <p className="text-sm text-muted-foreground">{email || '-'}</p>

          <div className="mt-3 flex flex-wrap gap-2">
            <div className="px-3 py-2 rounded-md border bg-white text-xs text-muted-foreground">
              Fonctionnalite en cours de developpement
            </div>
          </div>
        </div>

        <Button className="bg-green-600 hover:bg-green-700" onClick={onEdit}>
          <Edit className="w-4 h-4 mr-2" />
          Modifier
        </Button>
      </div>
    </Card>
  );
}

