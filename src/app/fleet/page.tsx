import type { Metadata } from 'next';
import { DEFAULT_SETTINGS } from '@/config/constants';
import { DriverSettings } from '@/types/domain';
import { SessionInfo } from '@/components/Navbar';
import { FleetRadarClient } from './FleetRadarClient';

export const metadata: Metadata = {
  title: 'Ferrugia Fleet Radar — Fleet Oversight',
  description: "God's-eye fleet oversight for Ferrugia Bundy Drivers: live shared feed, source health, recommended zone, and financial pacing.",
};

interface FleetRadarPageProps {
  session?: SessionInfo | null;
  settings?: DriverSettings;
}

export default function FleetRadarPage({
  session = null,
  settings = DEFAULT_SETTINGS,
}: FleetRadarPageProps) {
  return <FleetRadarClient session={session} settings={settings} />;
}
