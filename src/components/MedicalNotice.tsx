import { useState } from 'react';
import { ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';

export function MedicalNotice() {
  const [expanded, setExpanded] = useState(false);

  return (
    <section className="card medical-card" aria-label="科学边界与安全说明">
      <button
        type="button"
        className="medical-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <span className="medical-toggle-left">
          <ShieldCheck size={16} className="medical-icon" />
          <span className="medical-title">科学边界与安全说明</span>
          <span className="medical-brief">· 缓解视疲劳，不替代医学诊疗</span>
        </span>
        {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {expanded && (
        <div className="medical-body">
          <div className="medical-grid">
            <div className="medical-point">
              <h3 className="medical-point-title">眨眼与追视</h3>
              <p className="medical-point-text">
                完整眨眼促进泪膜涂布以缓解干涩；平滑追视与扫视活动眼外肌，打破固定凝视僵硬。
              </p>
            </div>

            <div className="medical-point">
              <h3 className="medical-point-title">睫状肌放松</h3>
              <p className="medical-point-text">
                需借助「工位双焦切换」远眺 3–6 米外或「闭眼暗休」隔绝光刺激，单纯盯屏无法放松睫状肌。
              </p>
            </div>

            <div className="medical-point">
              <h3 className="medical-point-title">医学边界</h3>
              <p className="medical-point-text">
                本工具仅用于缓解日常视疲劳症状，无法治愈结构性散光或真性近视，不能替代医学验光。
              </p>
            </div>

            <div className="medical-point">
              <h3 className="medical-point-title">裸眼 3D 安全提示</h3>
              <p className="medical-point-text">
                双点融合属进阶聚散练习，若感头晕、重影不散或眼胀请立即停止并切换闭眼暗休。
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
