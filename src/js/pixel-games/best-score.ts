// The best score of a hut game, kept on the device only
export function loadBestScore(key: string): number {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(key: string, score: number) {
  try {
    localStorage.setItem(key, String(score));
  } catch {
    // storage blocked: the best score is not kept
  }
}
