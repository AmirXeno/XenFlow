import { memo } from 'react';

export interface SensorRulerRow {
  id: string;
  label: string;
  currentText: string;
  peakText: string;
  ratio: number;
  dotColor: string;
  alert?: boolean;
  onClick?: () => void;
}

interface SensorRulerTableProps {
  rows: SensorRulerRow[];
  colSensor: string;
  colCurrent: string;
  colPeak: string;
  selectedId?: string | null;
}



export const SensorRulerTable = memo(function SensorRulerTable({
  rows,
  colSensor,
  colCurrent,
  colPeak,
  selectedId,
}: SensorRulerTableProps) {
  return (
    <div className="ff-sensors" data-testid="sensor-ruler-table">
      <div className="ff-sensor-head">
        <span>{colSensor}</span><span>{colCurrent}</span><span>{colPeak}</span>
      </div>
      <div className="ff-sensor-body">
        {rows.map(row=>(
          <button type="button" key={row.id} aria-pressed={selectedId===row.id}
            onClick={row.onClick} style={{'--meter':row.alert?'var(--ws-rose-text)':row.dotColor} as React.CSSProperties}>
            <span title={row.label}>{row.label}</span>
            <strong dir="auto">{row.currentText}</strong>
            <span dir="auto">{row.peakText}</span>
            <i aria-hidden="true"><i style={{width:Math.max(0,Math.min(100,row.ratio))+'%'}}/></i>
          </button>
        ))}
      </div>
    </div>
  );
});
