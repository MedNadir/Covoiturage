import { Calendar, Clock } from 'lucide-react';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

interface DateTimeSectionProps {
  date: string;
  time: string;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
}

export function DateTimeSection({
  date,
  time,
  onDateChange,
  onTimeChange,
}: DateTimeSectionProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <Label htmlFor="date">Date</Label>
        <div className="relative mt-2">
          <Calendar className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="date"
            type="date"
            value={date}
            onChange={(e) => onDateChange(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>
      <div>
        <Label htmlFor="time">Heure</Label>
        <div className="relative mt-2">
          <Clock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="time"
            type="time"
            value={time}
            onChange={(e) => onTimeChange(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>
    </div>
  );
}

