import { MaterialCommunityIcons } from '@expo/vector-icons';

export type CoachSport = 'cricket' | 'badminton' | 'padel' | 'football';

export const SPORT_CONFIG: Record<
  CoachSport,
  {
    label: string;
    icon: keyof typeof MaterialCommunityIcons.glyphMap;
    courtType: string;
    circuitFocus: string;
    color: string;
    defaultVoiceQuery: string;
  }
> = {
  cricket: {
    label: 'CRICKET',
    icon: 'cricket',
    courtType: 'Tape-Ball & Nets',
    circuitFocus: 'Death Overs & Powerplay Execution',
    color: '#875646',
    defaultVoiceQuery: 'How can I bowl better yorkers at the death?',
  },
  badminton: {
    label: 'BADMINTON',
    icon: 'badminton',
    courtType: 'Wooden & Synthetic Courts',
    circuitFocus: 'Doubles Rotations & Net Kills',
    color: '#525C4B',
    defaultVoiceQuery: 'How do I improve my rear court footwork and jump smash?',
  },
  padel: {
    label: 'PADEL',
    icon: 'tennis',
    courtType: 'Enclosed Glass & Mesh',
    circuitFocus: 'Bandeja Depth & Rebound Reads',
    color: '#6E5B4B',
    defaultVoiceQuery: 'How should I position after hitting a bandeja to maintain the net?',
  },
  football: {
    label: 'FOOTBALL',
    icon: 'soccer',
    courtType: '7v7 Floodlit Turf',
    circuitFocus: 'Press Resistance & Half-Turn Passes',
    color: '#3D4438',
    defaultVoiceQuery: 'How can I improve my first touch under pressure on turf?',
  },
};
