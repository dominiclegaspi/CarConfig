import { HeroScene } from "./HeroScene";

export function Landing({
  onStartWizard,
  onStartChat,
}: {
  onStartWizard: () => void;
  onStartChat: () => void;
}) {
  return (
    <div className="hero">
      <HeroScene />

      <div className="hero-content">
        <h1>
          pick a car by what <em>you</em> need.
        </h1>
        <div className="hero-body">
          <p className="hero-lede">
            tell us your budget, how you drive and what matters. we score 150 cars against it and show the math.
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary" onClick={onStartWizard}>
              answer questions
            </button>
            <button className="btn btn-secondary" onClick={onStartChat}>
              describe it in words
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
