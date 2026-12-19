'use client';

import {useEffect, useState} from 'react';
import {trendList, type Trend} from '../lib/rankings';
import {matchesSignalTrend, type SignalTrendLink} from '../lib/signal-trends';

export default function SignalTrendFields({links, onChange}: {
  links: SignalTrendLink[];
  onChange: (links: SignalTrendLink[]) => void;
}) {
  const [trends, setTrends] = useState<Trend[] | null>(null);
  const [failed, setFailed] = useState(false);

  function load() {
    setFailed(false);
    fetch('/api/trends').then(async response => {
      if (!response.ok) throw new Error();
      setTrends(trendList(await response.json()));
    }).catch(() => setFailed(true));
  }

  useEffect(load, []);
  const active = trends ? links.filter(link => trends.some(t => matchesSignalTrend(link, t.category, t.statement))) : links;

  return <fieldset>
    <legend>Linked trends</legend>
    <p>Choose the trend statements this announcement directly supports. Eligible signals count as soon as you save.</p>
    {failed && <p role="alert">Could not load trends. <button type="button" onClick={load}>Retry</button></p>}
    {!failed && !trends && <p>Loading trends…</p>}
    {trends?.length === 0 && <p>No saved trends are available.</p>}
    {trends && links.length > active.length && <p>Some linked statements have changed. Select the current wording to link this signal again.</p>}
    {[...new Set(trends?.map(t => t.category))].map(category => {
      const choices = trends?.filter(t => t.category === category) ?? [];
      const selected = choices.filter(t => active.some(link => matchesSignalTrend(link, t.category, t.statement)));
      return <details key={category} open={selected.length > 0 || undefined}>
        <summary>{category}{selected.length > 0 && ` (${selected.length} linked)`}</summary>
        {choices.map(t => <label className="field" key={t.key}>
          <span><input type="checkbox" checked={selected.includes(t)} onChange={e => {
            const remaining = active.filter(link => !matchesSignalTrend(link, t.category, t.statement));
            if (e.target.checked) remaining.push({category: t.category, statement: t.statement});
            onChange(remaining);
          }}/> {t.statement}</span>
        </label>)}
      </details>;
    })}
  </fieldset>;
}
