import { CalendarX2, CircleAlert, Info, Minus } from 'lucide-react';
import { priorityLabels } from '../shared/priority';

export const posterStatuses = {
  important: { label: priorityLabels.important, Icon: CircleAlert },
  potential: { label: priorityLabels.potential, Icon: Info },
  expired: { label: 'Expired', Icon: CalendarX2 },
  skippable: { label: priorityLabels.skippable, Icon: Minus },
};

export type PosterStatus = keyof typeof posterStatuses;
