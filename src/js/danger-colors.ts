// The colours of the Yeti danger diamond (DangerLevel.vue, IconBra.vue), shared with the colours of the avalanche
// bulletin layer (AvalancheBulletinsLayer.vue): #fff, #cbdb45, #fff100, #f6921e, #ec1c24, #ec1c24, by danger number
// (0 = no rating).
export const DANGER_COLORS: readonly string[] = [
  '255, 255, 255',
  '203, 219, 69',
  '255, 241, 0',
  '246, 146, 30',
  '236, 28, 36',
  '236, 28, 36',
];

/** `rgb(...)`, white when there is no danger number (0, undefined) */
export function dangerColor(level?: number | null): string {
  return `rgb(${DANGER_COLORS[level ?? 0] ?? DANGER_COLORS[0]})`;
}
