import React, { useState, useEffect } from "react";
import "./App.css";

const API_BASE: string = import.meta.env.VITE_API_URL || "http://localhost:8000";

type SeriesKey = "90s" | "kids" | "puranas";

interface Scene {
  scene_number: number;
  duration_seconds: number;
  telugu_scene_title: string;
  visual_description: string;
  animation_prompt: string;
  telugu_narration_and_dialogue: string;
  narration_voice: string;
  audio_cues: string;
  image_1_start_prompt: string;
  image_2_end_prompt: string;
}

interface EpisodeScript {
  episode_number: number;
  series_key: SeriesKey;
  total_duration_seconds: number;
  telugu_title: string;
  english_theme_summary: string;
  hook_telugu: string;
  scenes: Scene[];
  youtube_shorts_title: string;
  instagram_caption_and_hashtags: string;
}

interface HistoryEntry {
  episode_number: number;
  telugu_title: string;
  english_theme_summary: string;
  duration: string;
}

type HistoryMap = Record<SeriesKey, HistoryEntry[]>;

function formatTimestamp(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

interface CopyBlockProps {
  label: string;
  text: string;
  accent?: string;
}

function CopyBlock({ label, text, accent = "#2563eb" }: CopyBlockProps) {
  const [copied, setCopied] = useState<boolean>(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="copy-block" style={{ "--block-accent": accent } as React.CSSProperties}>
      <div className="copy-block-top">
        <span className="copy-block-label">{label}</span>
        <div className="copy-block-tools">
          <span className="char-count">{text.length} / 900</span>
          <button
            type="button"
            className={`copy-button${copied ? " is-copied" : ""}`}
            onClick={handleCopy}
            aria-label={`Copy ${label}`}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      <p className="copy-block-text">{text}</p>
    </div>
  );
}

export default function App() {
  const [seriesKey, setSeriesKey] = useState<SeriesKey>("kids");
  const [topicIdea, setTopicIdea] = useState<string>("");
  const [settingLocation, setSettingLocation] = useState<string>("");
  const [durationSeconds, setDurationSeconds] = useState<number>(90);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [episode, setEpisode] = useState<EpisodeScript | null>(null);
  const [history, setHistory] = useState<HistoryMap>({
    "90s": [],
    kids: [],
    puranas: [],
  });

  const fetchHistory = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/history`);
      if (res.ok) {
        const data: HistoryMap = await res.json();
        setHistory(data);
      }
    } catch {
      // Ignore initial network errors when backend is starting up
    }
  };

  useEffect(() => {
    const loadHistory = async () => {
      await fetchHistory();
    };
    void loadHistory();
  }, []);

  const handleGenerate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!topicIdea.trim()) return;

    setLoading(true);
    setError("");
    setEpisode(null);

    try {
      const res = await fetch(`${API_BASE}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          series_key: seriesKey,
          topic_idea: topicIdea,
          setting_location: settingLocation,
          duration_seconds: durationSeconds,
        }),
      });

      if (!res.ok) {
        const errData: { detail?: string } = await res.json();
        throw new Error(errData.detail || "Failed to generate script");
      }

      const data: EpisodeScript = await res.json();
      setEpisode(data);
      await fetchHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  const downloadTxt = () => {
    if (!episode) return;

    const lines: string[] = [
      `EPISODE #${episode.episode_number}: ${episode.telugu_title}`,
      `Duration: ${episode.total_duration_seconds}s (${episode.scenes.length} scenes x 10s)`,
      `Hook: ${episode.hook_telugu}`,
      "=".repeat(60),
      "",
    ];

    episode.scenes.forEach((s) => {
      const startSeconds = (s.scene_number - 1) * s.duration_seconds + 1;
      const endSeconds = s.scene_number * s.duration_seconds;
      lines.push(
        `### Scene ${s.scene_number} – ${s.telugu_scene_title} (${formatTimestamp(startSeconds)}–${formatTimestamp(endSeconds)})`,
        `**Visual:** ${s.visual_description}`,
        `**Animation prompt:** ${s.animation_prompt}`,
        `**Telugu narration (${s.narration_voice}):** "${s.telugu_narration_and_dialogue}"`,
        `**Audio:** ${s.audio_cues}`,
        "",
        `[Image 1 · Start frame (0s) - ${s.image_1_start_prompt.length} chars]:\n${s.image_1_start_prompt}\n`,
        `[Image 2 · End frame (10s) - ${s.image_2_end_prompt.length} chars]:\n${s.image_2_end_prompt}\n`
      );
    });

    lines.push(
      "=".repeat(60),
      `YouTube Title: ${episode.youtube_shorts_title}`,
      `Instagram Caption:\n${episode.instagram_caption_and_hashtags}`
    );

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${episode.series_key}_ep_${String(episode.episode_number).padStart(3, "0")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">క</span>
          <span>Mana Katha Studio</span>
        </div>
        <div className="topbar-meta">
          <span className="status-dot" aria-hidden="true" />
          Telugu story workspace
        </div>
      </header>

      <main className="page-wrap">
        <section className="intro">
          <div>
            <div className="eyebrow"><span className="eyebrow-mark" /> Your next story starts here</div>
            <h1>Little moments.<br /><span>Big stories.</span></h1>
            <p className="intro-copy">
            Turn a simple idea into a scene-by-scene Telugu short, ready for narration, animation, and your next video.
            </p>
          </div>
          <div className="intro-art" aria-hidden="true">
            <span className="art-sun" />
            <span className="art-letter">క</span>
            <span className="art-caption">STORIES FROM THE HEART</span>
          </div>
        </section>

        <div className="workspace">
          <aside className="control-column">
            <form className="panel setup-panel" onSubmit={handleGenerate}>
            <div className="panel-heading">
              <span className="step-number">01</span>
              <div>
                <h2>Set the scene</h2>
                <p>Shape the world your story lives in.</p>
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="series">Story series</label>
              <select
                id="series"
                value={seriesKey}
                onChange={(e) => setSeriesKey(e.target.value as SeriesKey)}
              >
                <option value="kids">Chintu, Bunty & Bujji · Comedy</option>
                <option value="90s">Village Childhood · Nostalgia</option>
                <option value="puranas">Mana Purana Lokam · Mythology</option>
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="duration">Episode length</label>
              <select
                id="duration"
                value={durationSeconds}
                onChange={(e) => setDurationSeconds(Number(e.target.value))}
              >
                <option value={30}>30 seconds · 3 scenes</option>
                <option value={60}>60 seconds · 6 scenes</option>
                <option value={90}>90 seconds · 9 scenes</option>
                <option value={100}>100 seconds · 10 scenes</option>
                <option value={110}>110 seconds · 11 scenes</option>
                <option value={120}>120 seconds · 12 scenes</option>
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="setting">Where does it happen?</label>
              <input
                id="setting"
                type="text"
                value={settingLocation}
                onChange={(e) => setSettingLocation(e.target.value)}
                placeholder="A village well, a mango grove..."
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="story-idea">Your story idea</label>
              <textarea
                id="story-idea"
                required
                value={topicIdea}
                onChange={(e) => setTopicIdea(e.target.value)}
                placeholder="What happens in this episode? Give us the little spark..."
              />
              <p className="field-hint">A simple situation is enough. We’ll shape it into a complete story arc.</p>
            </div>

            <button className="generate-button" type="submit" disabled={loading}>
              {loading ? `Weaving ${durationSeconds / 10} scenes…` : "Create my episode"}
              {!loading && <span className="button-arrow" aria-hidden="true">↗</span>}
            </button>
            </form>

            <section className="panel history-card" aria-label="Recent episodes">
            <div className="history-topline">
              <span>Recent in this series</span>
              <span className="history-count">{(history[seriesKey] || []).length}</span>
            </div>
            {(history[seriesKey] || []).length > 0 ? (
              <ul className="history-list">
                {[...history[seriesKey]].reverse().slice(0, 3).map((entry) => (
                  <li className="history-item" key={`${entry.episode_number}-${entry.telugu_title}`}>
                    <span className="history-episode">{String(entry.episode_number).padStart(2, "0")}</span>
                    <div>
                      <strong title={entry.telugu_title}>{entry.telugu_title}</strong>
                      <span>{entry.duration} · {entry.english_theme_summary}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="history-empty">Your created episodes will find a home here.</p>
            )}
            </section>
          </aside>

          <section className="output-column" aria-live="polite">
            <div className="output-heading">
            <div>
              <h2>Your story canvas</h2>
              <p>Each beat, ready to bring to life.</p>
            </div>
            {episode && (
              <button className="download-button" type="button" onClick={downloadTxt}>
                <span className="download-icon" aria-hidden="true">↓</span>
                Download script
              </button>
            )}
            </div>

            {error && <div className="error-banner" role="alert">Couldn’t create the episode: {error}</div>}

            {episode ? (
            <>
              <header className="episode-banner">
                <div>
                  <div className="episode-kicker">Episode {String(episode.episode_number).padStart(2, "0")}</div>
                  <h2>{episode.telugu_title}</h2>
                  <p className="episode-summary">{episode.english_theme_summary}</p>
                  <p className="episode-hook">“{episode.hook_telugu}”</p>
                </div>
                <div className="episode-stats">
                  <span className="stat-pill">{episode.total_duration_seconds}s</span>
                  <span className="stat-pill">{episode.scenes.length} scenes</span>
                </div>
              </header>

              {episode.scenes.map((scene) => (
                <article className="scene-card" key={scene.scene_number}>
                  <header className="scene-header">
                    <span className="scene-index">{String(scene.scene_number).padStart(2, "0")}</span>
                    <div className="scene-heading-text">
                      <h3>{scene.telugu_scene_title}</h3>
                      <span>
                        {formatTimestamp((scene.scene_number - 1) * scene.duration_seconds + 1)}–
                        {formatTimestamp(scene.scene_number * scene.duration_seconds)} · {scene.duration_seconds} sec
                      </span>
                    </div>
                  </header>
                  <div className="scene-content">
                    <CopyBlock label="Visual" text={scene.visual_description} accent="#43816d" />
                    <CopyBlock label="Animation prompt" text={scene.animation_prompt} accent="#527f9a" />
                    <CopyBlock
                      label={`Telugu narration · ${scene.narration_voice}`}
                      text={scene.telugu_narration_and_dialogue}
                      accent="#9a6b9b"
                    />
                    <CopyBlock label="Audio cues" text={scene.audio_cues} accent="#bd7952" />
                    <CopyBlock label="Image 1 · Start frame (0s)" text={scene.image_1_start_prompt} accent="#527f9a" />
                    <CopyBlock label="Image 2 · End frame (10s)" text={scene.image_2_end_prompt} accent="#527f9a" />
                  </div>
                </article>
              ))}

              <section className="panel social-panel">
                <h3>Ready to share</h3>
                <div className="social-grid">
                  <CopyBlock label="YouTube Shorts title" text={episode.youtube_shorts_title} accent="#bd5547" />
                  <CopyBlock label="Instagram caption & hashtags" text={episode.instagram_caption_and_hashtags} accent="#a36d8e" />
                </div>
              </section>
            </>
            ) : (
            <div className="empty-state">
              <div className="empty-icon" aria-hidden="true">✳</div>
              <h3>Your next episode is waiting</h3>
              <p>Choose a series, share a story idea, and your scene-by-scene script will appear right here.</p>
              <span className="empty-tip">A kite caught in a neem tree. A secret ladoo. Start anywhere.</span>
            </div>
            )}
          </section>
        </div>

        <footer className="app-footer">
          <span>Made for stories worth telling.</span>
          <span>Telugu Episode Script Studio</span>
        </footer>
      </main>
    </div>
  );
}