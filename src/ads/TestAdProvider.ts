import type { AdProvider, AdRewardEvent } from './types';

export class TestAdProvider implements AdProvider {
  readonly name = 'TestAdProvider' as const;

  private timer: number | null = null;

  showRewardedAd(onReward: (event: AdRewardEvent) => void, onUnavailable: (message: string) => void): void {
    if (typeof window === 'undefined') {
      onUnavailable('No ad is available right now. Please use coins or try again.');
      return;
    }

    // Test provider intentionally has no network/ad SDK dependency.
    // The event is emitted only after the visible countdown completes.
    let seconds = 5;
    window.dispatchEvent(new CustomEvent('couponloop:test-ad-tick', { detail: { seconds } }));

    this.timer = window.setInterval(() => {
      seconds -= 1;
      window.dispatchEvent(new CustomEvent('couponloop:test-ad-tick', { detail: { seconds } }));

      if (seconds <= 0) {
        if (this.timer !== null) window.clearInterval(this.timer);
        this.timer = null;
        onReward({ provider: 'test', completed: true });
      }
    }, 1000);
  }

  cancel(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }
}

export const testAdProvider = new TestAdProvider();
