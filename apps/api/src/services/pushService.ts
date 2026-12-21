import webPush from 'web-push';
import type { AppConfig } from '../config/env.js';
import type { PushRepository } from '../repositories/pushRepository.js';
import type { WicketEvent } from './matchService.js';

/**
 * Bonus: Free Web Push Notifications for wickets using self-generated VAPID keys.
 * Zero paid SaaS (no OneSignal/Firebase required). Safely no-ops if VAPID keys are unset.
 */
export class PushService {
  readonly enabled: boolean;
  readonly publicKey: string | null;

  constructor(
    private readonly repo: PushRepository,
    config: Pick<AppConfig, 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'VAPID_SUBJECT'>,
  ) {
    const pub = config.VAPID_PUBLIC_KEY?.trim();
    const priv = config.VAPID_PRIVATE_KEY?.trim();
    if (pub && priv) {
      webPush.setVapidDetails(config.VAPID_SUBJECT, pub, priv);
      this.enabled = true;
      this.publicKey = pub;
    } else {
      this.enabled = false;
      this.publicKey = null;
    }
  }

  async subscribe(params: {
    userId: string;
    matchId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
  }) {
    return this.repo.save(params);
  }

  async notifyWicket(event: WicketEvent): Promise<void> {
    if (!this.enabled) return;

    const subs = await this.repo.listByMatch(event.matchId);
    if (subs.length === 0) return;

    const payload = JSON.stringify({
      title: `Wicket · ${event.scorecard.battingTeam} ${event.scorecard.runs}/${event.scorecard.wickets}`,
      body: `${event.ball.striker} out (${event.ball.wicketType}) in over ${event.scorecard.overs}`,
      matchId: event.matchId,
      seq: event.ball.seq,
    });

    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webPush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload,
            { TTL: 60 },
          );
        } catch (err: unknown) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await this.repo.removeByEndpoint(sub.endpoint);
          }
        }
      }),
    );
  }
}
