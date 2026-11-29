import { useEffect, useState } from 'react';

import { ANALYTICS_RANGES, type AnalyticsRange } from '../application/analyticsService';
import { ANALYTICS_METRICS, percent, type AnalyticsSummary } from '../domain/analytics';
import type { ModerationErrorCode } from '../domain/errors';
import { useApp } from './AppContext';
import { ErrorText } from './ErrorText';

/** Product totals per day. Read-only: counts of events, never who did them. */
export function AnalyticsView() {
  const { analytics, t } = useApp();
  const [range, setRange] = useState<AnalyticsRange>(30);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [error, setError] = useState<ModerationErrorCode | null>(null);

  useEffect(() => {
    let active = true;
    void analytics.load(range).then((result) => {
      if (!active) return;
      setSummary(result.ok ? result.value : null);
      setError(result.ok ? null : result.error);
    });
    return () => {
      active = false;
    };
  }, [analytics, range]);

  const totals = summary?.totals;
  const accepted = totals ? percent(totals.request_accepted, totals.request_sent) : null;
  const met = totals ? percent(totals.meeting_met, totals.meeting_booked) : null;

  return (
    <section aria-labelledby="stats-heading">
      <h2 id="stats-heading">{t('moderation.stats.heading')}</h2>
      <p className="hint">{t('moderation.stats.hint')}</p>
      <div role="group" aria-label={t('moderation.stats.range')}>
        {ANALYTICS_RANGES.map((days) => (
          <button key={days} type="button" aria-pressed={range === days} onClick={() => setRange(days)}>
            {t('moderation.stats.lastDays', { count: days })}
          </button>
        ))}
      </div>
      <ErrorText code={error} />
      {summary && totals ? (
        <>
          <dl className="stats">
            {ANALYTICS_METRICS.map((metric) => (
              <div key={metric} className="card">
                <dt>{t(`moderation.stats.metrics.${metric}`)}</dt>
                <dd>{totals[metric]}</dd>
              </div>
            ))}
          </dl>
          <p>
            {accepted === null ? t('moderation.stats.acceptedNone') : t('moderation.stats.accepted', { percent: accepted })}
            {' · '}
            {met === null ? t('moderation.stats.metNone') : t('moderation.stats.met', { percent: met })}
          </p>
          <div className="table-scroll">
            <table>
              <caption>{t('moderation.stats.perDay')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('moderation.stats.day')}</th>
                  {ANALYTICS_METRICS.map((metric) => <th key={metric} scope="col">{t(`moderation.stats.metrics.${metric}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                {summary.days.map(({ day, counts }) => (
                  <tr key={day}>
                    <th scope="row">{day}</th>
                    {ANALYTICS_METRICS.map((metric) => <td key={metric}>{counts[metric]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
