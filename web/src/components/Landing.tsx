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

      <div className="hero-overlay">
        <div>
          <h1>
            pick a car by what <em>you</em> need
          </h1>
          <p className="hero-sub">9 questions &middot; 150 cars &middot; every score explained</p>
        </div>

        <div className="hero-cta">
          <button className="btn btn-primary" onClick={onStartWizard}>
            &#9660; start &#9660;
          </button>
          <button className="hero-link" onClick={onStartChat}>
            or describe what you want in words
          </button>
        </div>
      </div>
    </div>
  );
}
