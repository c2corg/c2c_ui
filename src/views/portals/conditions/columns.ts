// The columns of the table of the conditions: the star, the region, the danger and the new snow are always there, the
// others as the screen allows. What is not in the table is in the unfolded row.
import { computed, type ComputedRef } from 'vue';

import { useScreenStore } from '@/stores/screen';

export type Columns = {
  trend: boolean;
  problems: boolean;
  aspects: boolean;
  depth: boolean;
  line: boolean;
  distance: boolean;
  links: boolean;
  // how many cells a row then has
  count: number;
};

export function useColumns(hasPosition: () => boolean): ComputedRef<Columns> {
  const screen = useScreenStore();
  return computed(() => {
    const tablet = !screen.isMobile;
    const desktop = screen.isDesktopOrWider;
    const shown = {
      trend: tablet,
      problems: tablet,
      aspects: screen.isWidescreen,
      depth: tablet,
      line: desktop,
      distance: tablet && hasPosition(),
      links: desktop,
    };
    // depth and snow line are two cells each: north and south
    const cells = Object.entries(shown).reduce(
      (sum, [key, on]) => sum + (on ? (key === 'depth' || key === 'line' ? 2 : 1) : 0),
      0
    );
    return { ...shown, count: 4 + cells };
  });
}
