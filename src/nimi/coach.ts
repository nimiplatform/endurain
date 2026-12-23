import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import type { EndurainLiveSnapshot } from '../endurain/types';
import {
  ENDURAIN_AI_MAX_TOKENS,
  getAccountEpoch,
  getRequireRuntimeFn,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  SLOT_COACH,
  type RequireRuntimeFn,
} from './runtime';

export const COACH_PRIVACY_AND_SAFETY_NOTICE =
  'On-Device Only (local_only) — Your sensitive workout and health metrics stay strictly on this device and are never uploaded to cloud AI providers. Training feedback is advisory only and is not medical advice.';

export const COACH_QUICK_PROMPTS = [
  {
    id: 'weekly-load',
    label: 'Weekly load & 10% rule',
    prompt:
      'Analyze my recent workout mileage, duration, elevation, and heart-rate trends for overtraining signals or ramp-rate risk.',
  },
  {
    id: 'gear-check',
    label: 'Gear wear audit',
    prompt:
      'Review my active shoes and bikes mileage and suggest when to rotate or inspect equipment.',
  },
  {
    id: 'recovery-brief',
    label: 'Recovery & sleep balance',
    prompt:
      'Compare my recent training volume against my daily sleep, steps, and resting HR metrics and propose a balanced next week.',
  },
] as const;

export type CoachStreamResult =
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'canceled'; readonly text: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'failed'; readonly message: string; readonly text: string };

export interface StreamCoachOptions {
  readonly prompt: string;
  readonly snapshot: EndurainLiveSnapshot | null;
  readonly signal?: AbortSignal;
  readonly onDelta?: (chunk: string, fullText: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}

export function buildCoachMessages(
  prompt: string,
  snapshot: EndurainLiveSnapshot | null,
): readonly NimiLocalAppTextMessage[] {
  const context = snapshot
    ? {
        connected: true,
        fetchedAt: snapshot.fetchedAt,
        units: snapshot.profile.units ?? 'metric',
        activities: snapshot.activities.slice(0, 20).map((a) => ({
          name: a.name,
          type: a.activityType,
          startTime: a.startTime,
          distanceKm: Number((a.distanceMeters / 1000).toFixed(2)),
          durationMin: Math.round(a.durationSeconds / 60),
          elevationGainM: a.elevationGainMeters,
          averageHr: a.averageHr,
          maxHr: a.maxHr,
        })),
        gears: snapshot.gears.slice(0, 12).map((g) => ({
          nickname: g.nickname,
          type: g.gearType,
          totalKm: g.totalKm,
          isActive: g.isActive,
        })),
        healthDaily: snapshot.healthDaily.slice(0, 14),
      }
    : {
        connected: false,
        note: 'No Endurain server is currently connected. Do not fabricate workout or health measurements.',
      };

  return [
    {
      role: 'system',
      text: [
        'You are the Endurain On-Device AI Training Coach running strictly locally (`local_only`).',
        'Provide practical endurance training and recovery guidance grounded strictly in the fetched metrics below.',
        'Include a brief reminder that this is general training advice and not medical advice.',
      ].join('\n'),
    },
    {
      role: 'user',
      text: [
        `Athlete Question: ${prompt.trim() || 'Review my recent training load, gear wear, and recovery.'}`,
        '',
        'Fetched Endurain Metrics (on-device only, credentials & emails excluded):',
        JSON.stringify(context, null, 2),
      ].join('\n'),
    },
  ];
}

export async function streamCoachAdvice(options: StreamCoachOptions): Promise<CoachStreamResult> {
  const startEpoch = getAccountEpoch();
  const requireFn = getRequireRuntimeFn(options.requireRuntimeFn);
  const runtime = await requireFn({
    feature: 'On-Device AI Training Coach',
    action: 'ai',
    slotId: SLOT_COACH,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (startEpoch !== getAccountEpoch()) return { status: 'canceled', text: '' };
  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) return { status: 'connection-required' };

  const { scope } = runtime;
  if (options.signal?.aborted || scope.signal.aborted) return { status: 'canceled', text: '' };

  const turnInput: NimiLocalAppTextTurnInput = {
    selection: { slotId: SLOT_COACH },
    messages: buildCoachMessages(options.prompt, options.snapshot),
    maxTokens: ENDURAIN_AI_MAX_TOKENS,
    temperature: 0.35,
  };

  let fullText = '';
  let aborted = false;
  let cancelStreamFn: (() => Promise<void>) | null = null;

  const cancelStream = () => {
    if (aborted) return;
    aborted = true;
    void cancelStreamFn?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(cancelStream);
  options.signal?.addEventListener('abort', cancelStream, { once: true });
  scope.signal.addEventListener('abort', cancelStream, { once: true });

  try {
    const stream = await scope.client.ai.text.streamTurn(turnInput);
    cancelStreamFn = () => Promise.resolve(stream.cancel());

    if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
      await Promise.resolve(stream.cancel()).catch(() => undefined);
      return { status: 'canceled', text: fullText };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
        await Promise.resolve(stream.cancel()).catch(() => undefined);
        return { status: 'canceled', text: fullText };
      }
      if (event.type === 'delta' && event.text) {
        fullText += event.text;
        options.onDelta?.(event.text, fullText);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'On-Device AI Coach failed'}${hint}`,
          text: fullText,
        };
      } else if (event.type === 'completed') {
        return startEpoch !== getAccountEpoch()
          ? { status: 'canceled', text: '' }
          : { status: 'completed', text: fullText };
      }
    }
    return aborted || startEpoch !== getAccountEpoch()
      ? { status: 'canceled', text: '' }
      : { status: 'completed', text: fullText };
  } catch (error) {
    if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'canceled', text: fullText };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      text: fullText,
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', cancelStream);
    scope.signal.removeEventListener('abort', cancelStream);
  }
}
