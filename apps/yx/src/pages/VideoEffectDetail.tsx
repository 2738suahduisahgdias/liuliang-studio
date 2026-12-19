import {effectIndex, clock, label, duration} from "./videoEffects";

export function VideoEffectDetail({ id }: { id: string }) {
  const row = effectIndex.get(id);
  if (!row) return null;
  return <div className="library-official-details">
    <section><h3>{row.group} · {duration(row)} 秒</h3><p>{row.usage}</p></section>
    <section><h3>复刻步骤 · {row.method}</h3>
      {row.steps.map((step, index) => <p key={step}>{index + 1}. {step}</p>)}
    </section>
    <section><h3>参考来源 · 30 帧 / 秒</h3><p>{label(row)}<br/>{clock(row.startFrame)} — {clock(row.endFrame)} · 关键帧 {clock(row.keyFrame)}</p>
    <p>本地静音片段用于观察动作，混搭与提示词使用复刻步骤。</p></section>
  </div>;
}

