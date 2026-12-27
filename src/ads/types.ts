export type AdRewardEvent = {
  provider: 'test';
  completed: true;
};

export interface AdProvider {
  readonly name: 'TestAdProvider';
  showRewardedAd(onReward: (event: AdRewardEvent) => void, onUnavailable: (message: string) => void): void;
  cancel(): void;
}
