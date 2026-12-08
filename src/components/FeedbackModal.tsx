import { useEffect } from 'react';
import { CheckCircle2, Meh, MinusCircle, Smile } from 'lucide-react';
import { getExerciseMeta } from '../store/storage';
import type { FeedbackRating, SessionRecord } from '../types/vision';

export interface FeedbackModalProps {
  session: SessionRecord | null;
  onRate: (sessionId: string, rating: FeedbackRating) => void;
  onSkip: () => void;
}

function formatDurationBadge(totalSec: number): string {
  if (totalSec < 60) {
    return `共 ${totalSec} 秒`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `共 ${mins} 分 ${secs} 秒` : `共 ${mins} 分钟`;
}

export function FeedbackModal({
  session,
  onRate,
  onSkip,
}: FeedbackModalProps) {
  useEffect(() => {
    if (!session) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [session, onSkip]);

  if (!session) {
    return null;
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onSkip();
        }
      }}
    >
      <div className="modal-dialog feedback-dialog">
        <div className="modal-body">
          <div className="feedback-summary">
            <div className="feedback-check-icon" aria-hidden="true">
              <CheckCircle2 size={24} />
            </div>
            {session.planName && (
              <span className="feedback-plan-name">
                已完成方案「{session.planName}」
              </span>
            )}
            <div className="feedback-badges">
              {session.exerciseIds.map((id, idx) => (
                <span key={`${id}-${idx}`} className="badge badge-accent">
                  {getExerciseMeta(id).name}
                </span>
              ))}
            </div>
            <span className="feedback-duration tabular-nums">
              {formatDurationBadge(session.totalDurationSec)} · 下一轮用眼计时将自动开启
            </span>
          </div>

          <h2 id="feedback-modal-title" className="feedback-question">
            这次训练后，眼部体感如何？
          </h2>

          <div className="feedback-options">
            <button
              type="button"
              className="feedback-option-btn"
              onClick={() => onRate(session.id, 'helpful')}
            >
              <Smile size={24} />
              <span className="feedback-option-label">缓解明显</span>
              <span className="feedback-option-hint">眼部轻松清晰</span>
            </button>

            <button
              type="button"
              className="feedback-option-btn"
              onClick={() => onRate(session.id, 'neutral')}
            >
              <Meh size={24} />
              <span className="feedback-option-label">一般</span>
              <span className="feedback-option-hint">略有舒缓</span>
            </button>

            <button
              type="button"
              className="feedback-option-btn"
              onClick={() => onRate(session.id, 'none')}
            >
              <MinusCircle size={24} />
              <span className="feedback-option-label">无感</span>
              <span className="feedback-option-hint">下次换其他项</span>
            </button>
          </div>

          <div className="feedback-skip-row">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onSkip}>
              跳过评价，直接继续工作
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
