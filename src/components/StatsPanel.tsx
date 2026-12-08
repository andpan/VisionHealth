import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { getExerciseMeta } from '../store/storage';
import type { DailyStats } from '../types/vision';

export interface StatsPanelProps {
  stats: DailyStats;
  onClearHistory: () => void;
}

function formatTotalDuration(totalSec: number): { value: string; unit: string } {
  if (totalSec < 60) {
    return { value: String(totalSec), unit: '秒' };
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (secs === 0) {
    return { value: String(mins), unit: '分钟' };
  }
  return { value: `${mins} 分 ${secs}`, unit: '秒' };
}

export function StatsPanel({ stats, onClearHistory }: StatsPanelProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  const todayDuration = formatTotalDuration(stats.todayDurationSec);

  return (
    <section className="stats-view" aria-label="效果统计">
      <div className="vh-view-head" style={{ marginBottom: 0 }}>
        <h2 className="vh-view-title">效果统计</h2>

        {stats.totalSessions > 0 && (
          <div className="stats-danger-group">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmClear(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-danger-soft btn-sm"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                >
                  确认清空
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 size={14} />
                清空记录
              </button>
            )}
          </div>
        )}
      </div>

      <div className="stats-summary-grid">
        <div className="stat-metric-box">
          <span className="stat-metric-label">今日休息</span>
          <span className="stat-metric-value tabular-nums">
            {stats.todaySessions}
            <span className="stat-metric-unit">次</span>
          </span>
        </div>

        <div className="stat-metric-box">
          <span className="stat-metric-label">今日时长</span>
          <span className="stat-metric-value tabular-nums">
            {todayDuration.value}
            <span className="stat-metric-unit">{todayDuration.unit}</span>
          </span>
        </div>

        <div className="stat-metric-box">
          <span className="stat-metric-label">累计次数</span>
          <span className="stat-metric-value tabular-nums">
            {stats.totalSessions}
            <span className="stat-metric-unit">次</span>
          </span>
        </div>
      </div>

      <div className="card stats-card">
        <div className="stats-table-head">
          <span className="stats-table-title">模块体感有效率</span>
          <span className="stats-table-hint">「缓解明显」占已评价比例 · 本地保存</span>
        </div>

        <div className="stats-module-list">
          {stats.moduleStats.map((item) => {
            const meta = getExerciseMeta(item.exerciseId);
            const pct =
              item.helpfulRate !== null
                ? Math.round(item.helpfulRate * 100)
                : null;

            return (
              <div key={item.exerciseId} className="stats-module-row">
                <span className="stats-module-name">{meta.name}</span>
                <span className="stats-module-runs tabular-nums">
                  {item.totalRuns} 次
                </span>
                <div
                  className="stats-bar-track"
                  role="progressbar"
                  aria-label={`${meta.name} 缓解明显率`}
                  aria-valuenow={pct ?? 0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="stats-bar-fill"
                    style={{ width: `${pct ?? 0}%` }}
                  />
                </div>
                <span
                  className={`stats-rate-label tabular-nums${
                    pct !== null ? ' has-rate' : ''
                  }`}
                >
                  {pct !== null
                    ? `缓解 ${pct}% (${item.helpfulCount}/${item.ratedRuns})`
                    : '待评价'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
