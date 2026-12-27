import { useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { RamCleaner } from '../components/RamCleaner';
import { ToggleSwitch } from '../components/ui/WorkspacePrimitives';
import { AutoCleanOptions } from './BehaviorTab';
import type { AppSettings } from '../types';

export function RamControls({ settings, patch, demo }: {
  settings: AppSettings;
  patch: (v: Partial<AppSettings>) => void;
  demo: boolean;
}) {
  const { t } = useI18n();
  const c = t.ramClean;
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const exclusions = settings.ram_exclusions ?? [];
  function add() {
    const value = name.trim().toLowerCase();
    if (!/^[^\\/:*?"<>|\x00-\x1f]+\.exe$/u.test(value) || new TextEncoder().encode(value).length > 255) {
      setError(c.invalid);
    } else if (exclusions.includes(value)) {
      setError(c.duplicate);
    } else if (exclusions.length >= 64) {
      setError(c.limit);
    } else {
      patch({ ram_exclusions: [...exclusions, value] });
      setName('');
      setError('');
    }
  }
  return (
    <div className="ram-controls">
      <div className="ram-layout">
        <div>
          <strong>{c.heading}{demo && ' · ' + c.demo}</strong>
          <p>{c.explain}</p>
        </div>
        <RamCleaner key={String(demo)} demo={demo} />
      </div>
      <details>
        <summary>
          <SlidersHorizontal size={14} /> {c.options}
          {settings.ram_auto_clean_enabled && <bdi>{t.studio.ramAutoCleanTitle} · {settings.ram_auto_clean_threshold_pct}%</bdi>}
        </summary>
        <div className="ram-options">
          <div className="ram-rules">
            <div className="ram-layout">
              <strong>{c.protect}</strong>
              <ToggleSwitch ariaLabel={c.protect} checked={settings.ram_skip_foreground}
                onChange={(v) => patch({ ram_skip_foreground: v })} />
            </div>
            <form onSubmit={(e) => { e.preventDefault(); add(); }}>
              <label htmlFor="ram-exe">{c.exclude}</label>
              <div>
                <input id="ram-exe" dir="ltr" autoComplete="off" spellCheck={false} placeholder="game.exe"
                  value={name} onChange={(e) => { setName(e.target.value); setError(''); }} />
                <button className="nf-action" type="submit" disabled={!name.trim()}>{c.add}</button>
              </div>
              {error && <span role="alert">{error}</span>}
            </form>
            <div className="ram-tags">
              {exclusions.map((item) => <button key={item} type="button" aria-label={c.remove + ' ' + item}
                onClick={() => { setError(''); patch({ ram_exclusions: exclusions.filter(x => x !== item) }); }}>
                <bdi dir="ltr">{item}</bdi><X size={12} />
              </button>)}
            </div>
            <p>{c.applies}</p>
          </div>
          <AutoCleanOptions settings={settings} onPatch={patch} />
        </div>
      </details>
    </div>
  );
}
