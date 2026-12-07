/**
 * Today's water card (order 21): progress toward the water target and one-tap presets (NU-5). Loaded lazily inside
 * its own Suspense (index.ts).
 */
import { useByDay, useSettings, useTargets } from '@/db';
import { Card } from '@/ui/Card';
import { WaterPanel } from '../diary/WaterPanel';
import { useCurrentDay } from '../useCurrentDay';

export function WaterCard() {
  const today = useCurrentDay();
  const settings = useSettings();
  const targets = useTargets();
  const logs = useByDay('waterLogs', today);
  return (
    <Card>
      <WaterPanel
        day={today}
        logs={logs}
        settings={settings}
        targetMl={targets.waterMl}
        compact
        headingLevel={2}
      />
    </Card>
  );
}

export default WaterCard;
