// The app's own look. Colors come from the dashboard theme's variables, and a
// background is always set together with its text color, so every theme reads well.
//
// Three grounds are told apart by their fill, and by a frame: the page, a card on
// it, and what is chosen or read inside a card. In many themes the dashboard's
// own colors for these are the same or nearly so, so the page makes its own from
// them: the theme's color, a step darker or lighter, which keeps its hue. (In
// oklab: Chrome 159 drops the hue of a near-gray color read through oklch.) A
// browser that cannot do that shows the theme's colors as they are.
//
// A tone (the person's move, AI-DLC's) is a tint over the card with the tone's
// own color as text and line, never a solid fill: not every theme names a text
// color for every fill.

export const STYLES = `
.ab-page { --ab-ground: var(--bg); --ab-card: var(--card); --ab-well: var(--bg-elevated); --ab-track: var(--bg-hover); --ab-quiet: var(--muted); --ab-line: var(--border-strong, var(--border)); }
@supports (color: oklab(from red l a b)) {
  /* Dark themes: the page goes down a step. A card is as the theme has it, but never so near to black that the page cannot be told from it. */
  .ab-page { --ab-ground: oklab(from var(--bg) calc(l - 0.05) a b); --ab-card: oklab(from var(--card) max(l, 0.195) a b); --ab-well: oklab(from var(--ab-card) calc(l - 0.03) a b); }
  /* Light themes: the page goes down to a pale gray of the theme's hue, and no further, so that words on it stay easy to read. */
  [data-mode="light"] .ab-page { --ab-ground: oklab(from var(--bg) min(l, max(calc(l - 0.05), 0.94)) a b); --ab-track: color-mix(in srgb, var(--ab-ground) 94%, var(--text)); --ab-quiet: color-mix(in srgb, var(--muted) 60%, var(--text-strong, var(--text))); }
}
.ab-page { padding: 16px 24px 40px; overflow-y: auto; flex: 1; min-height: 0; background: var(--ab-ground); color: var(--text); }
.ab-request { color: var(--text); font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }
.ab-request:hover { color: var(--text-strong, var(--text)); }
.ab-page input[type="radio"], .ab-page input[type="checkbox"] { accent-color: var(--accent); }
.ab-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 16px; }
.ab-path { font-family: var(--mono, monospace); font-size: 12px; color: var(--ab-quiet); overflow-wrap: anywhere; }
.ab-grow { flex: 1; min-width: 0; }
.ab-bar > [role="status"] { flex: 1 0 auto; white-space: nowrap; }
.ab-muted { color: var(--muted); font-size: 13px; }
.ab-notice { border: 1px solid var(--ab-line); border-radius: 8px; padding: 10px 12px; margin: 0 0 12px; font-size: 13px; background: var(--ab-card); color: var(--text); }
.ab-notice[data-tone="error"] { border-color: var(--danger); }
.ab-notice[data-tone="ok"] { border-color: var(--ok, var(--border-strong, var(--border))); }
.ab-next { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.ab-next > span { flex: 1 1 240px; min-width: 0; }
.ab-cards > .ab-muted { color: var(--ab-quiet); }
.ab-layout { display: grid; grid-template-columns: minmax(200px, 280px) minmax(0, 1fr); gap: 20px; align-items: start; }
@media (max-width: 760px) { .ab-layout { grid-template-columns: minmax(0, 1fr); } }
.ab-files { display: flex; flex-direction: column; gap: 2px; padding: 10px 8px; border: 1px solid var(--ab-line); border-radius: 12px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); }
.ab-group { font-size: 11px; color: var(--muted); margin: 12px 10px 4px; overflow-wrap: anywhere; }
.ab-group:first-child { margin-top: 0; }
.ab-file { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 7px 10px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }
.ab-file:hover { background: var(--bg-hover); color: var(--text); }
.ab-file[aria-current="true"] { background: var(--accent-subtle); color: var(--text-strong); border-color: var(--border); }
.ab-file-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ab-file-sub { display: block; font-size: 11px; color: var(--muted); }
.ab-cards { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.ab-card { border: 1px solid var(--ab-line); border-radius: 12px; padding: 16px 18px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); min-width: 0; }
.ab-card[data-open="true"] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent), var(--shadow-md, 0 0 0 0 transparent); }
.ab-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-bottom: 6px; }
.ab-id { font-family: var(--mono, monospace); font-size: 12px; color: var(--muted); }
.ab-title { font-size: 15px; font-weight: 600; margin: 0 0 8px; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }
.ab-context { font-size: 13px; margin-bottom: 10px; overflow-wrap: anywhere; }
.ab-options { border: 0; padding: 0; margin: 0; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.ab-option { display: grid; grid-template-columns: auto auto minmax(0, 1fr); gap: 4px 8px; align-items: baseline; padding: 8px 10px; border: 1px solid var(--ab-line); border-radius: 8px; cursor: pointer; background: var(--ab-well); color: var(--text); }
.ab-option:hover { background: var(--bg-hover); color: var(--text); }
.ab-option:hover, .ab-choice:hover { border-color: var(--muted); }
.ab-option[data-picked="true"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }
.ab-key { font-family: var(--mono, monospace); font-size: 12px; font-weight: 600; color: var(--muted); }
.ab-text { font-size: 14px; overflow-wrap: anywhere; }
.ab-detail { grid-column: 3; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }
.ab-note { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; font-size: 12px; color: var(--muted); }
.ab-note input { width: 100%; box-sizing: border-box; padding: 7px 10px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; }
.ab-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.ab-answer { font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; padding: 8px 10px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--ab-well); color: var(--text); }
.ab-summary { padding: 8px 12px; margin: 0 0 8px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--ab-well); color: var(--text); font-size: 13px; overflow-wrap: anywhere; }
.ab-summary[data-cut] { overflow: hidden; -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 48px), transparent); mask-image: linear-gradient(to bottom, #000 calc(100% - 48px), transparent); }
.ab-summary-more { margin: 0 0 8px; }
.ab-warn { color: var(--danger); font-size: 13px; }
.ab-setup { border: 1px solid var(--ab-line); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); }
.ab-facts { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0; }
.ab-fact { display: flex; align-items: baseline; gap: 8px; margin: 0; }
.ab-fact dt { font-size: 12px; color: var(--muted); }
.ab-fact dd { margin: 0; font-size: 14px; }
.ab-setup p { margin: 8px 0 0; font-size: 13px; }
.ab-setup details { margin-top: 8px; font-size: 13px; }
.ab-setup summary { cursor: pointer; color: var(--muted); }
.ab-table { border-collapse: collapse; margin-top: 8px; font-size: 13px; }
.ab-table th, .ab-table td { text-align: left; padding: 4px 16px 4px 0; border-bottom: 1px solid var(--border); }
.ab-table th { font-weight: 500; color: var(--muted); font-size: 12px; }
.ab-choices fieldset { border: 0; padding: 0; margin: 12px 0 0; min-width: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 6px; }
.ab-choices legend { padding: 0; margin-bottom: 6px; font-size: 12px; color: var(--muted); }
.ab-choice { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 8px; align-items: baseline; padding: 6px 10px; border: 1px solid var(--ab-line); border-radius: 8px; cursor: pointer; background: var(--ab-well); color: var(--text); }
.ab-choice:hover { background: var(--bg-hover); color: var(--text); }
.ab-choice[data-picked="true"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }
.ab-choice-name { font-family: var(--mono, monospace); font-size: 13px; }
.ab-choice-about { grid-column: 2; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }
.ab-ok { color: var(--ok, var(--text)); font-size: 13px; }
.ab-install { margin-top: 4px; }
.ab-plan { border: 1px solid var(--ab-line); border-radius: 8px; padding: 10px 12px; margin-top: 12px; background: var(--ab-well); color: var(--text); }
.ab-plan > :first-child { margin-top: 0; }
.ab-plan .ab-facts { margin-top: 8px; }
.ab-paths { margin: 6px 0 0; padding-left: 20px; font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }
.ab-said { font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }
.ab-typed { font-family: var(--mono, monospace); font-size: 12px; white-space: nowrap; letter-spacing: 0.06em; padding: 0 5px; border-radius: 4px; background: var(--bg-hover); color: var(--text); }
.ab-start { border: 1px solid var(--ab-line); border-radius: 12px; padding: 14px 16px; margin-bottom: 16px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); display: flex; flex-direction: column; gap: 6px; }
.ab-start label { font-size: 12px; color: var(--muted); }
.ab-start textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; resize: vertical; }
.ab-start:focus { outline: none; }
.ab-start .ab-section-name { margin: 0; }
.ab-start .ab-wish { margin: 0; font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--text-strong, var(--text)); }
.ab-start .ab-foot { margin-top: 4px; }
.ab-start p { margin: 4px 0 0; }
.ab-progress { border: 1px solid var(--ab-line); border-radius: 12px; padding: 14px 18px; margin-bottom: 16px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); }
.ab-progress p { margin: 8px 0 0; font-size: 13px; }
.ab-progress-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.ab-progress-title { flex: 1 1 240px; min-width: 0; margin: 0; font-size: 15px; font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }
.ab-progress select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }
.ab-progress progress { -webkit-appearance: none; appearance: none; width: 220px; max-width: 100%; height: 8px; margin-left: 6px; border: 0; border-radius: 999px; overflow: hidden; vertical-align: middle; background: var(--bg-hover); color: var(--accent); }
.ab-progress progress::-webkit-progress-bar { background: var(--bg-hover); }
.ab-progress progress::-webkit-progress-value { background: var(--accent); border-radius: 999px; }
.ab-progress progress::-moz-progress-bar { background: var(--accent); border-radius: 999px; }
.ab-steps { list-style: none; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px 24px; padding: 12px 0 2px; margin: 12px 0 0; border-top: 1px solid var(--border); font-size: 13px; }
.ab-steps-phase { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.ab-steps-head { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }
.ab-steps-phase[aria-current="step"] > .ab-steps-head { font-weight: 600; color: var(--text-strong, var(--text)); }
.ab-steps-status { font-weight: 400; color: var(--muted); }
.ab-steps-status::before { content: "·"; margin-right: 6px; }
.ab-steps-track { list-style: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 0; padding: 0; margin: 0; }
.ab-step { display: flex; align-items: center; min-width: 0; min-height: 32px; }
/* The line is drawn after a step, not before the next one: where the row wraps, the end of a line says that it goes on. */
.ab-step:not(:last-child)::after { content: ""; flex: none; width: 12px; height: 2px; background: var(--border); background: color-mix(in srgb, var(--muted) 60%, transparent); }
.ab-step[data-step="done"]:not(:last-child)::after { background: var(--ok, var(--accent)); }
.ab-step-dot { box-sizing: border-box; flex: none; width: 22px; height: 22px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; border: 1.5px solid var(--border); border-color: color-mix(in srgb, var(--muted) 70%, transparent); background: var(--ab-card); color: var(--muted); font-size: 11px; font-weight: 500; line-height: 1; font-variant-numeric: tabular-nums; }
.ab-step[data-step="done"] .ab-step-dot { border-color: var(--ok, var(--accent)); color: var(--ok, var(--text)); }
.ab-step-now { display: inline-flex; align-items: center; gap: 6px; min-width: 0; padding: 3px 10px 3px 3px; border: 1.5px solid var(--accent); border-radius: 999px; background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-weight: 600; overflow-wrap: anywhere; }
.ab-step-span { width: auto; min-width: 22px; padding: 0 6px; border-radius: 999px; }
.ab-stages [data-by-unit] { margin: 0 0 4px; font-size: 12px; }
.ab-step-name { flex: 0 1 auto; word-break: keep-all; }
.ab-step-unit { flex: 1 1 0; min-width: min(8ch, 100%); font-weight: 400; font-family: var(--mono, monospace); font-size: 11px; color: var(--muted); }
.ab-step-now .ab-step-dot { border-color: var(--accent); color: var(--card-fg, var(--text)); }
.ab-progress [data-next] { display: inline-block; color: var(--muted); }
.ab-progress details { margin-top: 10px; font-size: 13px; }
.ab-progress summary { cursor: pointer; color: var(--muted); }
.ab-stages h4 { margin: 12px 0 4px; font-size: 12px; font-weight: 500; color: var(--muted); }
.ab-stages ul { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 2px 12px; align-items: start; }
.ab-stage { display: flex; align-items: baseline; gap: 8px; padding: 4px 8px; border: 1px solid transparent; border-radius: 8px; }
.ab-stage[aria-current="step"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }
.ab-stage-number { flex: none; width: 2ch; text-align: right; font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
.ab-stage-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ab-stage[data-kind="left"] .ab-stage-name, .ab-stage[data-kind="skipped"] .ab-stage-name { color: var(--muted); }
.ab-stage-slug { font-family: var(--mono, monospace); font-size: 11px; color: var(--muted); }
.ab-tabs { display: flex; flex-wrap: wrap; gap: 4px; width: fit-content; max-width: 100%; box-sizing: border-box; padding: 4px; margin: 24px 0 16px; border: 1px solid var(--ab-line); border-radius: 12px; background: var(--ab-track); color: var(--text); }
.ab-tab { display: inline-flex; align-items: center; gap: 6px; padding: 6px 16px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--ab-quiet); font: inherit; font-size: 14px; cursor: pointer; }
.ab-tab:hover { color: var(--text); }
.ab-tab[aria-selected="true"] { border-color: var(--border-strong, var(--border)); background: var(--ab-card); color: var(--text-strong, var(--text)); font-weight: 600; box-shadow: var(--shadow-sm, none); }
.ab-count { min-width: 18px; padding: 0 5px; border: 1px solid var(--warn); border-radius: 999px; background: var(--ab-card); color: var(--warn); font-size: 11px; font-weight: 600; line-height: 16px; text-align: center; font-variant-numeric: tabular-nums; }
.ab-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--ab-quiet); }
.ab-bar select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--ab-card); color: var(--text); font: inherit; font-size: 13px; }
.ab-subgroup { font-size: 12px; font-weight: 600; color: var(--text); margin: 8px 10px 2px; overflow-wrap: anywhere; }
.ab-doc { min-height: 96px; overflow-wrap: anywhere; }
.ab-doc-head { margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid var(--border); font-size: 13px; }
.ab-doc-head p { margin: 0 0 4px; }
.ab-doc-missing p { margin: 0 0 8px; font-size: 13px; }
.ab-doc-missing p:last-child { margin-bottom: 0; }
.ab-chat { height: min(70vh, 640px); min-height: 360px; display: flex; flex-direction: column; }
/* The dashboard draws the chat from the theme's own names: here they stand for the card, and for what lies in it. */
.ab-chat { --bg: var(--ab-card); --card: var(--ab-well); --bg-accent: var(--ab-well); --border: var(--ab-line); border-radius: 12px; box-shadow: var(--shadow-sm, none); }
.ab-chat > * { flex: 1 1 auto; min-height: 0; }
.ab-approvals { margin-bottom: 20px; }
.ab-approvals:focus { outline: none; }
.ab-section-name { margin: 0 0 8px; font-size: 12px; font-weight: 600; color: var(--ab-quiet); }
.ab-reply { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--border); }
.ab-reply > :first-child { margin-top: 0; }
.ab-reply select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }
.ab-reply textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; resize: none; }
.ab-card > .ab-ok, .ab-card > .ab-warn, .ab-card > .ab-muted { margin: 10px 0 0; }
.ab-review { margin-top: 20px; padding: 14px 16px; border: 1px solid var(--accent); border-radius: 10px; background: var(--ab-card); color: var(--text); }
.ab-review > .ab-ok, .ab-review > .ab-warn, .ab-review > .ab-muted { margin: 10px 0 0; }
.ab-link { padding: 0; margin: 0; border: 0; background: transparent; color: var(--accent); font: inherit; font-size: 13px; text-decoration: underline; cursor: pointer; }
.ab-review [data-more] { margin-left: 8px; }
.ab-link:hover { color: var(--text-strong, var(--text)); }
.ab-guide { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 14px 18px 14px 16px; margin-bottom: 20px; border: 1px solid var(--ab-line); border-left: 4px solid var(--muted); border-radius: 12px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-md, none); }
.ab-guide[data-turn="you"] { border-color: var(--warn); background: linear-gradient(var(--warn-subtle, transparent), var(--warn-subtle, transparent)), var(--ab-card); }
.ab-guide[data-turn="aidlc"] { border-color: var(--aim, var(--accent)); background: linear-gradient(var(--aim-subtle, transparent), var(--aim-subtle, transparent)), var(--ab-card); }
.ab-guide-mark { display: inline-flex; align-items: center; gap: 6px; flex: none; padding: 3px 12px; border: 1.5px solid currentColor; border-radius: 999px; color: var(--muted); font-size: 13px; font-weight: 700; white-space: nowrap; }
.ab-guide[data-turn="you"] .ab-guide-mark { color: var(--warn); }
.ab-guide[data-turn="aidlc"] .ab-guide-mark { color: var(--aim, var(--accent)); }
.ab-guide-mark[data-live]::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; animation: ab-live 1.6s ease-in-out infinite; }
@keyframes ab-live { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
@media (prefers-reduced-motion: reduce) { .ab-guide-mark[data-live]::before { animation: none; } }
.ab-guide-text { flex: 1 1 320px; min-width: 0; }
.ab-guide-title { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }
.ab-guide-text p { margin: 2px 0 0; font-size: 13px; overflow-wrap: anywhere; }
.ab-guide-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ab-guide-ask { flex: 1 0 100%; min-width: 0; }
.ab-guide-ask > .ab-foot { margin-top: 0; }
.ab-guide-ask > .ab-ok, .ab-guide-ask > .ab-warn, .ab-guide-ask > .ab-muted { margin: 10px 0 0; }
.ab-fold { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; width: 100%; box-sizing: border-box; padding: 10px 14px; margin-bottom: 16px; border: 1px solid var(--ab-line); border-radius: 12px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.ab-fold:hover { background: var(--bg-hover); color: var(--text); }
.ab-fold::before { content: "▸"; color: var(--muted); }
.ab-fold[aria-expanded="true"]::before { content: "▾"; }
.ab-fold-name { font-weight: 600; color: var(--text-strong, var(--text)); }
.ab-fold-facts { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
.ab-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`
