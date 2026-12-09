import { useState } from "react";
import type { Preferences, RecommendResponse } from "./types";
import { DEFAULT_PREFERENCES } from "./defaultPreferences";
import { fetchRecommendations } from "./api";
import { Landing } from "./components/Landing";
import { Wizard } from "./components/Wizard";
import { ChatIntake } from "./components/ChatIntake";
import { Results } from "./components/Results";

type Screen = "landing" | "wizard" | "chat" | "results";

// 20x10 pixel-grid car icon, drawn with crisp SVG rects in the UI palette
function PixelCar() {
  return (
    <svg className="brand-icon" viewBox="0 0 20 10" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="6" y="1" width="7" height="1" fill="#ff7ab8" />
      <rect x="5" y="2" width="9" height="2" fill="#ff3d9a" />
      <rect x="6" y="2" width="3" height="1" fill="#3de7ff" />
      <rect x="10" y="2" width="3" height="1" fill="#3de7ff" />
      <rect x="1" y="4" width="18" height="3" fill="#ff3d9a" />
      <rect x="18" y="4" width="1" height="1" fill="#ffd23f" />
      <rect x="1" y="5" width="1" height="1" fill="#ffd23f" />
      <rect x="3" y="6" width="4" height="3" fill="#0a0618" />
      <rect x="13" y="6" width="4" height="3" fill="#0a0618" />
      <rect x="4" y="7" width="2" height="1" fill="#fff1e0" />
      <rect x="14" y="7" width="2" height="1" fill="#fff1e0" />
    </svg>
  );
}

export function App() {
  const [screen, setScreen] = useState<Screen>("landing");
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [results, setResults] = useState<RecommendResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runSearch() {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchRecommendations(preferences);
      setResults(data);
      setScreen("results");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <button className="brand" onClick={() => setScreen("landing")} type="button">
          <PixelCar />
          <span>
            Car<b>Config</b>
          </span>
        </button>
        {screen !== "landing" && (
          <span className="app-header-sub">
            {screen === "wizard" && "Guided questions"}
            {screen === "chat" && "Describe what you want"}
            {screen === "results" && "Your matches"}
          </span>
        )}
      </header>

      <main className={screen === "landing" ? "app-main app-main-full" : "app-main"}>
        {screen === "landing" && (
          <Landing onStartWizard={() => setScreen("wizard")} onStartChat={() => setScreen("chat")} />
        )}

        {screen === "wizard" && (
          <Wizard
            preferences={preferences}
            onChange={setPreferences}
            onComplete={runSearch}
            onBack={() => setScreen("landing")}
          />
        )}

        {screen === "chat" && (
          <ChatIntake
            preferences={preferences}
            onChange={setPreferences}
            onFineTune={() => setScreen("wizard")}
            onSeeMatches={runSearch}
            onBack={() => setScreen("landing")}
          />
        )}

        {screen === "results" && results && (
          <Results data={results} preferences={preferences} onEdit={() => setScreen("wizard")} />
        )}

        {loading && (
          <div className="loading-overlay">
            <div className="spinner" />
            <p>Scoring candidates…</p>
          </div>
        )}
        {error && <div className="error-banner">{error}</div>}
      </main>
    </div>
  );
}
