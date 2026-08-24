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
      <div className="hero-vignette" />

      <div className="hero-content">
        <p className="hero-eyebrow">Explainable vehicle recommendation engine</p>
        <h1>Find the car that actually fits you.</h1>
        <p className="hero-lede">
          Answer a few questions — or just describe what you want — and a weighted-scoring engine ranks real
          vehicles against your priorities, with the exact reasoning behind every match and live listings near you.
        </p>
        <div className="hero-actions">
          <button className="btn btn-primary" onClick={onStartWizard}>
            Answer guided questions
          </button>
          <button className="btn btn-secondary" onClick={onStartChat}>
            Describe what you want
          </button>
        </div>
        <p className="hero-footnote">
          <b>150</b> current-generation vehicles &middot; no account, no tracking, nothing sent to a paid API by
          default
        </p>
      </div>
    </div>
  );
}
