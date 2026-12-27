import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Brush, LoaderCircle, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { formatBytes, isTauriRuntime } from '../lib/format';
import type { RamCleanResult } from '../types';

export function RamCleaner({ compact = false, demo }: { compact?: boolean; demo: boolean }) {
  const { t } = useI18n();
  const c = t.ramClean;
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RamCleanResult | null>(null);
  const [error, setError] = useState('');
  const [cooling, setCooling] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    if (!result) return;
    const ready = setTimeout(() => setCooling(false), 5000);
    const hide = compact ? setTimeout(() => setResult(null), 8000) : undefined;
    return () => { clearTimeout(ready); clearTimeout(hide); };
  }, [result, compact]);
  useEffect(() => {
    if (!compact || !confirm) return;
    const timeout = setTimeout(() => setConfirm(false), 12000);
    return () => clearTimeout(timeout);
  }, [confirm, compact]);

  async function clean() {
    if (pending.current || !confirm || cooling) return;
    pending.current = true;
    setConfirm(false);
    setBusy(true);
    try {
      const value = await invoke<RamCleanResult>('clean_ram', { confirmed: true, demo });
      setResult(value);
      setCooling(true);
    } catch (e) {
      setError(String(e));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={compact ? 'ram-quick' : 'ram-manual'}>
      <button type="button" className="ram-brush" data-testid="ram-clean-trigger"
        title={cooling ? c.cooldown : c.action} aria-label={c.action} aria-expanded={confirm}
        disabled={!isTauriRuntime() || busy || cooling}
        onClick={() => { setError(''); setResult(null); setConfirm(!confirm); }}>
        {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Brush size={15} />}
        {!compact && (busy ? c.cleaning : c.action)}
      </button>
      {confirm && <div className="ram-question">
        <span>{demo ? c.simulate : c.warning}</span>
        <div>
          <button type="button" onClick={() => setConfirm(false)}>{c.cancel}</button>
          <button type="button" className="ram-yes" onClick={() => void clean()}>{c.confirm}</button>
        </div>
      </div>}
      {(busy || result || error) && <div className="ram-feedback" role="status">
        {busy && c.cleaning}
        {error && <>{error}<button type="button" aria-label={c.dismiss} onClick={() => setError('')}><X size={14} /></button></>}
        {result && <span>
          {demo && c.demo + ' · '}
          {result.trimmed_processes === 0 ? c.none : <>
            {result.freed_bytes > 0 ? <>{c.freed} <bdi dir="ltr">{formatBytes(result.freed_bytes)}</bdi></> : c.noChange}
            {' · '}{result.trimmed_processes} {c.processes}
          </>}
          {!compact && result.before_used_bytes > 0 && result.after_used_bytes > 0 &&
            <bdi dir="ltr"> · {formatBytes(result.before_used_bytes)} → {formatBytes(result.after_used_bytes)}</bdi>}
        </span>}
      </div>}
    </div>
  );
}
