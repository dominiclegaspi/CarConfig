import { PixelCar } from "./PixelCar";

// Question progress shown as a road: the car drives further along it with every
// answered question and stops at the finish line on the last one.
export function RoadProgress({ step, total }: { step: number; total: number }) {
  const frac = total > 1 ? step / (total - 1) : 0;
  return (
    <div className="road" role="progressbar" aria-label="Question progress" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step + 1}>
      <div className="road-lane">
        <div className="road-dash" />
        <div className="road-car" style={{ left: `calc((100% - 60px) * ${frac})` }}>
          <PixelCar className="road-car-svg" />
        </div>
        <div className="road-finish" />
      </div>
      <div className="road-ticks">
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i <= step ? "on" : ""} />
        ))}
      </div>
    </div>
  );
}
