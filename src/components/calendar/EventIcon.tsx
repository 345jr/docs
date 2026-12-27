import React from 'react';
import {CalendarDays} from 'lucide-react';
import {findEventIcon} from './eventIcons';

export function EventIcon({
  name,
  size = 14,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}): React.ReactNode {
  const option = findEventIcon(name);
  const Icon = option?.Icon ?? CalendarDays;
  return <Icon size={size} className={className} aria-hidden="true" />;
}
