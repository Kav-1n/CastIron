import { useNavigate, useSearch } from '@tanstack/react-router';
import type { Day } from '@/lib/dates';
import { CardBoundary, PageShell } from '../chrome';
import { COPY } from '../copy';
import { DEFAULT_VOLUME_MODE, validateVolumeSearch, volumeHref, type VolumeMode } from '../search';
import { VolumeDetail } from '../volume/VolumeDetail';

/** `/progress/volume?mode=&week=`: weekly hard sets per muscle, or the estimated freshness. */
export function VolumePage() {
  const search: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const { mode = DEFAULT_VOLUME_MODE, week } = validateVolumeSearch(search);
  const go = (state: { mode?: VolumeMode; week?: Day | undefined }) => {
    void navigate({ href: volumeHref({ mode, week, ...state }), replace: true });
  };
  return (
    <PageShell
      title={COPY.volume.pageTitle}
      active="volume"
      testId="progress-volume"
      back={{ to: '/progress', label: COPY.back.progress }}
    >
      <CardBoundary name={COPY.volume.pageTitle}>
        <VolumeDetail
          mode={mode}
          week={week}
          onModeChange={(next) => {
            go({ mode: next });
          }}
          onWeekChange={(next) => {
            go({ week: next });
          }}
        />
      </CardBoundary>
    </PageShell>
  );
}
