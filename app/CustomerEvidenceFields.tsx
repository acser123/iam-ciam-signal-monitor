'use client';

import {useEffect, useState} from 'react';
import {blankCustomerEvidence, evidenceLevels, type CustomerEvidence} from '../lib/customer-evidence';
import {trendList, type Trend} from '../lib/rankings';

export default function CustomerEvidenceFields({value, onChange}: {
  value?: CustomerEvidence;
  onChange: (value: CustomerEvidence) => void;
}) {
  const entry = value ?? blankCustomerEvidence();
  const [trends, setTrends] = useState<Trend[] | null>(null);
  const [error, setError] = useState(false);
  function load() {
    setError(false);
    fetch('/api/trends').then(async response => {
      if (!response.ok) throw new Error();
      setTrends(trendList(await response.json()));
    }).catch(() => setError(true));
  }
  useEffect(load, []);
  const set = (patch: Partial<CustomerEvidence>) => onChange({...entry, ...patch});
  const inputs = [
    ['customer', 'Customer or published anonymized name'],
    ['deployment', 'Deployment name (reuse across sources for the same rollout)'],
    ['product', 'Product or service'],
    ['reporter', 'Who reported the result'],
  ] as const;
  return <fieldset>
    <legend>Customer deployment</legend>
    {inputs.map(([key,label]) => <label className="field" key={key}><span>{label}</span><input required value={entry[key]} onChange={e => set({[key]: e.target.value})}/></label>)}
    <label className="field"><span>Deployment stage</span><select value={entry.stage} onChange={e => {
      const stage = e.target.value as CustomerEvidence['stage'];
      set({stage, scores: entry.scores.map(score => ({...score, points: Math.min(score.points, stage === 'Production' ? 3 : 1)}))});
    }}><option>Unknown</option><option>Pilot</option><option>Production</option></select></label>
    <label className="field"><span>Outcome and comparison period or baseline, if reported</span><textarea rows={3} required={entry.scores.some(s => s.points === 3)} value={entry.outcome} onChange={e => set({outcome: e.target.value})}/></label>
    <p>Score each supported trend. Source-confirmed records with a positive score contribute to rankings.</p>
    {error && <p role="alert">Could not load the current trends. <button type="button" onClick={load}>Retry</button></p>}
    {!trends && !error && <p>Loading current trends…</p>}
    {trends?.length === 0 && <p>No saved trends are available yet.</p>}
    {entry.scores.filter(score => !trends?.some(t => t.category === score.category && t.statement === score.statement)).length > 0 && trends &&
      <p>Some previously scored trend statements have changed. Score the current wording below to include the case in those rankings.</p>}
    {[...new Set(trends?.map(t => t.category))].map(category => <details key={category}>
      <summary>{category}</summary>
      {trends?.filter(t => t.category === category).map(t => {
        const matches = (score: CustomerEvidence['scores'][number]) => score.category === category && score.statement === t.statement;
        return <label className="field" key={t.key}><span>{t.statement}</span><select value={entry.scores.find(matches)?.points ?? 0} onChange={e => {
          const points = Number(e.target.value);
          const scores = entry.scores.filter(score => !matches(score));
          if (points) scores.push({category, statement: t.statement, points});
          set({scores});
        }}>{evidenceLevels.map((label,i) => <option key={i} value={i} disabled={i > 1 && entry.stage !== 'Production'}>{label}</option>)}</select></label>;
      })}
    </details>)}
  </fieldset>;
}
