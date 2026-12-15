import * as e from "@kirocrew/app-sdk";
import { Badge as t, Btn as n, MarkdownRenderer as r, PageHeader as i } from "@kirocrew/app-sdk/ui";
import { useCallback as a, useEffect as o, useId as s, useMemo as c, useRef as l, useState as u } from "react";
import { Fragment as d, jsx as f, jsxs as p } from "react/jsx-runtime";
// src/api.ts
var m = "/apps/aidlc-board/api";
function h(e) {
	let t = (e) => new URLSearchParams(e).toString();
	return {
		async files(n) {
			return (await e.get(`${m}/questions?${t({ project: n })}`)).files;
		},
		file(n, r) {
			return e.get(`${m}/questions/file?${t({
				project: n,
				path: r
			})}`);
		},
		answer(t, n, r, i) {
			return e.post(`${m}/questions/answer`, {
				project: t,
				path: n.path,
				version: n.version,
				id: r,
				selected: i.selected,
				note: i.note.trim()
			});
		},
		async progress(n) {
			return (await e.get(`${m}/progress?${t({ project: n })}`)).records;
		},
		async approvals(n) {
			let r = await e.get(`${m}/approvals?${t({ project: n })}`);
			return {
				work: r.work,
				way: r.way ?? null,
				approvals: r.approvals
			};
		},
		documents(n, r) {
			return e.get(`${m}/documents?${t(r ? {
				project: n,
				space: r.space,
				intent: r.intent
			} : { project: n })}`);
		},
		document(n, r) {
			return e.get(`${m}/documents/file?${t({
				project: n,
				path: r
			})}`);
		},
		setup(n) {
			return e.get(`${m}/setup?${t({ project: n })}`);
		},
		choose(t, n) {
			return e.post(`${m}/setup/choices`, {
				project: t,
				...n
			});
		},
		plan(n, r) {
			return e.get(`${m}/setup/plan?${t({
				project: n,
				harness: r
			})}`);
		},
		install(t, n) {
			return e.post(`${m}/setup/install`, {
				project: t,
				harness: n
			});
		}
	};
}
var g = {
	conflict: "ファイルが変わっていました。読み直したので、もう一度選んでください。",
	person_only: "これは、この画面を開いている本人だけができます。",
	not_found: "見つかりませんでした。",
	server_error: "バックエンドで問題が起きました。もう一度試してください。",
	not_from_gateway: "Kiro Crew を通していない呼び出しは受け付けません。",
	file_error: "ファイルを読み書きできませんでした。",
	too_large: "送る内容が大きすぎます。",
	not_set_up: "このプロジェクトに AI-DLC が入っていることを確かめられませんでした。",
	busy: "ほかの変更を書いているところです。少し待って、もう一度試してください。",
	home_folder: "ホームフォルダと、その上のフォルダには入れられません。プロジェクトのフォルダを選んでください。",
	no_tool: "この機械に AI-DLC のツール（aidlc）がありません。",
	already_set_up: "このプロジェクトには、もう AI-DLC が入っています。",
	state_unread: "このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。",
	no_plan: "書きこむ内容を、もう一度見てください。"
};
function _(e) {
	let t = typeof e?.status == "number" ? e.status : 0, n = "", r = "";
	try {
		let t = JSON.parse(String(e?.body ?? "")), i = (e) => typeof e == "string" ? e : "";
		n = i(t.code) || i(t.error), r = i(t.code) ? i(t.error) : i(t.message);
	} catch {}
	let i = g[n] ?? (r ? `できませんでした（${r}）` : "通信に失敗しました。もう一度試してください。");
	return {
		status: t,
		code: n,
		message: i
	};
}
// src/words.ts
var v = {
	initialization: "準備",
	ideation: "構想",
	inception: "要件と設計",
	construction: "作る",
	operation: "運用"
}, y = {
	"workspace-scaffold": "作業場所の用意",
	"workspace-detection": "今あるものの確認",
	"state-init": "記録の用意",
	"intent-capture": "やりたいことの聞き取り",
	"market-research": "市場の調査",
	feasibility: "できるかどうかと制約",
	"scope-definition": "範囲を決める",
	"team-formation": "チームを組む",
	"rough-mockups": "ざっくりした画面案",
	"approval-handoff": "承認と引きつぎ",
	"reverse-engineering": "今あるコードを読み解く",
	"practices-discovery": "チームのやり方の確認",
	"requirements-analysis": "要件の整理",
	"user-stories": "ユーザーストーリー",
	"refined-mockups": "くわしい画面案",
	"domain-design": "全体の設計",
	"units-generation": "作業の単位に分ける",
	"contract-design": "つなぎ目の設計",
	"delivery-planning": "進め方の計画",
	"functional-design": "機能の設計",
	"nfr-requirements": "品質の要件",
	"nfr-design": "品質の設計",
	"infrastructure-design": "インフラの設計",
	"code-generation": "コードを書く",
	"build-and-test": "ビルドとテスト",
	"ci-pipeline": "CI の用意",
	"deployment-pipeline": "デプロイの仕組み",
	"environment-provisioning": "環境の用意",
	"deployment-execution": "デプロイの実行",
	"observability-setup": "見張りの用意",
	"incident-response": "障害対応の用意",
	"performance-validation": "性能の確認",
	"feedback-optimization": "ふり返りと改善"
}, b = (e) => y[e] ?? e, x = (e) => v[e] ?? e, S = 4e3, C = "質問には、質問ファイルに直接書いて答えます（I'll edit the file）。", w = "質問ファイルに答えを書きました。ファイルの答えを読んで、続けてください（done）。", T = [
	{
		choice: "I'll edit the file",
		label: "この画面で答える",
		means: "質問ファイルに直接書いて答えます"
	},
	{
		choice: "Guide me",
		label: "チャットで 1 問ずつ答える",
		means: "チャットで 1 問ずつ聞いてください"
	},
	{
		choice: "Chat",
		label: "チャットで話して決める",
		means: "チャットで話しながら決めます"
	}
], E = "Looks correct", D = "Request changes", O = (e, t) => e.trim().replace(/’/g, "'").toLowerCase() === t.toLowerCase();
function k(e, t = "") {
	let n = b(e);
	return `「${n === e ? e : `${n}（${e}）`}」${t ? `（ユニット ${t}）` : ""}`;
}
function A(e) {
	switch (e.kind) {
		case "gate": return `gate:${e.stage}:${e.unit}`;
		case "plan": return `plan:${e.stage}:${e.units.join(",")}`;
		case "ask": return `ask:${e.stage}:${e.unit}:${e.type}:${e.asked}`;
		case "answers": return `answers:${e.stage}:${e.unit}`;
		case "chat": return `chat:${e.type}:${e.stage}`;
	}
}
function j(e) {
	return e === "file" ? w : `${C}${w}`;
}
function M(e) {
	return e.length > 0 && e.every((e) => /^[A-Za-z0-9]$/.test(e.trim()));
}
function N(e) {
	let t = e.trim().split("\n")[0].trim();
	return t.length > 60 ? `${t.slice(0, 60)}…` : t;
}
function P(e, t) {
	if (e.type === "answer-mode") {
		let t = T.filter((t) => e.choices.some((e) => O(e, t.choice))).map((e) => ({
			label: e.label,
			words: `質問への答え方: ${e.choice}（${e.means}）。`,
			wordsNeeded: !1
		})), n = e.choices.filter((e) => !T.some((t) => O(e, t.choice)));
		return [...t, ...n.map((e) => ({
			label: e,
			words: `質問への答え方: ${e}`,
			wordsNeeded: !1
		}))];
	}
	if (e.type === "summary-confirmation") {
		let t = `${k(e.stage, e.unit)}の答えのまとめ`;
		return e.choices.map((e) => O(e, E) ? {
			label: "この答えで作る",
			words: `${t}: ${E}（この内容で作ってください）。`,
			wordsNeeded: !1
		} : O(e, D) ? {
			label: "答えを直してもらう",
			words: `${t}: ${D}（直してほしいところ）:\n\n`,
			wordsNeeded: !0
		} : {
			label: e,
			words: `${t}: ${e}`,
			wordsNeeded: !1
		});
	}
	let n = e.question.trim() ? `「${N(e.question)}」への答え` : `${k(e.stage)}の問いへの答え`, r = {
		label: "自分の言葉で答える",
		words: `${n}:\n\n`,
		wordsNeeded: !0,
		hint: "答えを、文に書き足してください。"
	};
	return M(e.choices) ? [{
		label: "「質問」に書いた答えを使ってもらう",
		words: j(t),
		wordsNeeded: !1
	}, r] : [...e.choices.map((e) => ({
		label: e,
		words: `${n}: ${e}`,
		wordsNeeded: !1
	})), r];
}
function F(e, t = null) {
	switch (e.kind) {
		case "gate": {
			let t = k(e.stage, e.unit);
			return [{
				label: "承認する",
				words: `${t}を承認します（Approve）。`,
				wordsNeeded: !1
			}, {
				label: "直しを頼む",
				words: `${t}に直しをお願いします（Request Changes）。\n\n`,
				wordsNeeded: !0
			}];
		}
		case "plan": {
			let t = `コードの計画${e.units.length ? `（${e.units.join("、")}）` : ""}`;
			return e.choices.map((e) => ({
				label: e,
				words: `${t}への答え: ${e}`,
				wordsNeeded: !1
			}));
		}
		case "ask": return P(e, t);
		case "answers": return [{
			label: "答え終えたと伝える",
			words: j(t),
			wordsNeeded: !1
		}];
		case "chat": return [];
	}
}
function I(e) {
	switch (e.kind) {
		case "gate": return `「${b(e.stage)}」の承認`;
		case "plan": return "コードの計画の承認";
		case "ask": return e.type === "answer-mode" ? "質問への答え方" : e.type === "summary-confirmation" ? `「${b(e.stage)}」の答えの確認` : "AI-DLC からの問い";
		case "answers": return `「${b(e.stage)}」の質問に答え終えた`;
		case "chat": return "チャットでの確認";
	}
}
function L(e, t) {
	return e.trim() !== t.words.trim();
}
function R(e) {
	return e === "dispatched" || e === "queued" ? "sent" : e === "refused" ? "refused" : e === "transport-error" ? "failed" : "unsure";
}
// src/chats.ts
var z = 4e3, B = "aidlc-board:chat:", V = (e) => e.title || "無題のチャット", H = /^[a-z][a-z0-9-]{0,39}$/;
function U(e) {
	return typeof e == "string" && H.test(e) ? e : null;
}
function ee(e, t) {
	let n = U(t);
	return `AI-DLC を始めてください。${n ? `スコープは「${n}」で進めてください。` : ""}${C}\n\n作りたいもの:\n\n${e.trim()}`;
}
function W(e) {
	return e.replace(/[\\/]+$/, "") || e;
}
function te(e) {
	for (let t of [e.last_activity_ts, e.created]) {
		let e = typeof t == "number" ? t : typeof t == "string" && t ? Number(t) || Date.parse(t) : 0;
		if (Number.isFinite(e) && e > 0) return e < 1e11 ? e * 1e3 : e;
	}
	return 0;
}
function ne(e, t, n) {
	return {
		async begin(r, i, a) {
			let o = ee(i, a), s = await e.post("/api/chat/slots", { project: r });
			if (typeof s?.key != "string" || !s.key) throw Error("the dashboard did not open a chat");
			let c = s.key;
			if (typeof s.project != "string" || W(s.project) !== W(r)) return t({
				slotKey: c,
				message: o,
				autoSend: !1
			}), {
				key: c,
				how: "draft"
			};
			let l = () => {
				try {
					window.localStorage.setItem(B + W(r), c);
				} catch {}
			};
			if (!n) return l(), t({
				slotKey: c,
				message: o
			}), {
				key: c,
				how: "opened"
			};
			let u, d;
			try {
				let e = await n(c, o);
				u = R(e.status), d = e.reason;
			} catch {
				u = "unsure";
			}
			return u === "sent" || u === "unsure" ? (l(), {
				key: c,
				how: u
			}) : {
				key: c,
				how: "unsent",
				...d ? { reason: d } : {}
			};
		},
		async list(t) {
			let n = await e.get("/api/chat/slots");
			if (!Array.isArray(n)) throw Error("the dashboard gave no list of chats");
			return n.filter((e) => typeof e == "object" && !!e && typeof e.key == "string" && e.key !== "" && typeof e.project == "string" && W(e.project) === W(t)).map((e, t) => ({
				row: e,
				index: t,
				time: te(e)
			})).sort((e, t) => t.time - e.time || e.index - t.index).map(({ row: e }) => ({
				key: e.key,
				title: typeof e.title == "string" ? e.title : "",
				running: e.running === !0,
				elsewhere: e.needs_full_chat === !0
			}));
		},
		begun(e) {
			try {
				return window.localStorage.getItem(B + W(e));
			} catch {
				return null;
			}
		},
		answered(e, t) {
			try {
				window.localStorage.setItem(B + W(e), t);
			} catch {}
		},
		open(e) {
			t({ slotKey: e });
		}
	};
}
// src/ReplyBox.tsx
function re(e, t, n) {
	let r = (t) => t !== null && e.some((e) => e.key === t) ? t : null;
	return r(t) ?? r(n) ?? e[0]?.key ?? null;
}
function G({ project: e, chats: t, send: r, name: i, options: a, before: s, quiet: c = !1, sent: m, onAnswered: h }) {
	let [g, v] = u(null), [y, b] = u(""), [x, C] = u(null), [w, T] = u(null), [E, D] = u(null), [O, k] = u(!1), A = l(!1), j = l(!0);
	o(() => () => {
		j.current = !1;
	}, []);
	let M = async (n) => {
		if (v(n), b(n.words), D(null), t && !A.current) {
			A.current = !0, k(!0);
			try {
				let n = await t.list(e);
				if (!j.current) return;
				C(n), T((r) => re(n, r, t.begun(e)));
			} catch (e) {
				j.current && D({
					tone: "error",
					text: `チャットの一覧を読めませんでした。${_(e).message}`
				});
			} finally {
				A.current = !1, j.current && k(!1);
			}
		}
	}, N = g !== null && y.trim() !== "" && (!g.wordsNeeded || L(y, g)), P = async (n) => {
		if (n.preventDefault(), t && r && N && !A.current) {
			A.current = !0, k(!0), D(null);
			try {
				let n = await t.list(e);
				if (!j.current) return;
				C(n);
				let i = n.find((e) => e.key === w);
				if (!i) {
					T(re(n, null, t.begun(e))), D({
						tone: "error",
						text: "選んだチャットは、もうありません。送り先を確かめて、もう一度送ってください。"
					});
					return;
				}
				if (i.running) {
					D({
						tone: "error",
						text: "そのチャットは今動いています。止まってから、もう一度送ってください。"
					});
					return;
				}
				let a = await r(i.key, y.trim());
				if (!j.current) return;
				let o = R(a.status);
				o === "refused" ? D({
					tone: "error",
					text: `チャットが受け取りませんでした${a.reason ? `（${a.reason}）` : ""}。`
				}) : o === "failed" ? D({
					tone: "error",
					text: "送れませんでした。もう一度試してください。"
				}) : (t.answered(e, i.key), v(null), D(o === "sent" ? {
					tone: "ok",
					text: m
				} : {
					tone: "error",
					text: "送れたかどうかが分かりません。もう一度送る前に、「対話」でチャットを確かめてください。"
				}), h(i.key));
			} catch (e) {
				j.current && D({
					tone: "error",
					text: `送れませんでした。${_(e).message}`
				});
			} finally {
				A.current = !1, j.current && k(!1);
			}
		}
	}, F = t !== null && r !== void 0;
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ p("div", {
			className: "ab-foot",
			children: [s, F ? a.map((e, t) => /* @__PURE__ */ f(n, {
				primary: t === 0 && !c,
				"aria-pressed": g?.label === e.label,
				onClick: () => void M(e),
				children: e.label
			}, e.label)) : null]
		}),
		F ? null : /* @__PURE__ */ f("p", {
			className: "ab-muted",
			children: "この版の Kiro Crew では、ここから答えを送れません。AI-DLC を動かしているチャットで答えてください。"
		}),
		g && F ? /* @__PURE__ */ f("form", {
			className: "ab-reply",
			"aria-label": `${i}への答え`,
			onSubmit: (e) => void P(e),
			children: x === null ? O ? /* @__PURE__ */ f("p", {
				className: "ab-muted",
				children: "チャットを読んでいます…"
			}) : null : x.length === 0 ? /* @__PURE__ */ f("p", {
				className: "ab-notice",
				children: "このプロジェクトのチャットがありません。AI-DLC を動かしているチャットで答えてください。"
			}) : /* @__PURE__ */ p(d, { children: [
				x.length > 1 ? /* @__PURE__ */ p("label", {
					className: "ab-note",
					children: ["送り先のチャット", /* @__PURE__ */ f("select", {
						value: w ?? "",
						onChange: (e) => T(e.target.value),
						children: x.map((e) => /* @__PURE__ */ p("option", {
							value: e.key,
							children: [V(e), e.running ? "（進行中）" : ""]
						}, e.key))
					})]
				}) : /* @__PURE__ */ p("p", {
					className: "ab-muted",
					children: [
						"送り先のチャット: ",
						V(x[0]),
						x[0].running ? "（進行中）" : ""
					]
				}),
				/* @__PURE__ */ p("label", {
					className: "ab-note",
					children: ["チャットへ送る文（あなたの文として送ります。書き足したり、書きかえたりできます）", /* @__PURE__ */ f("textarea", {
						rows: 4,
						maxLength: S,
						value: y,
						onChange: (e) => b(e.target.value)
					})]
				}),
				g.wordsNeeded && !L(y, g) ? /* @__PURE__ */ f("p", {
					className: "ab-muted",
					children: g.hint ?? "何を直してほしいかを、文に書き足してください。"
				}) : null,
				/* @__PURE__ */ p("div", {
					className: "ab-foot",
					children: [/* @__PURE__ */ f(n, {
						type: "submit",
						primary: !0,
						busy: O,
						disabled: !N,
						children: "チャットへ送る"
					}), /* @__PURE__ */ f(n, {
						onClick: () => v(null),
						children: "やめる"
					})]
				})
			] })
		}) : null,
		E ? /* @__PURE__ */ f("p", {
			className: E.tone === "ok" ? "ab-ok" : "ab-warn",
			role: E.tone === "ok" ? "status" : "alert",
			children: E.text
		}) : null
	] });
}
// src/ApprovalsView.tsx
var K = {
	gate: "答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。",
	plan: "答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。",
	ask: "答えを送りました。AI-DLC が読むと、この問いは消えます。続きは「対話」に出ます。",
	answers: "伝えました。AI-DLC が答えを読んで、続きを始めます。続きは「対話」に出ます。",
	chat: ""
}, ie = "答え方を送りました。AI-DLC が質問を書き終えたら、「質問」で答えます。", ae = {
	"scope-confirm": "進め方（スコープ）の確認",
	"compose-offer": "進め方の提案への返事",
	"intent-pick": "どの作業の続きかの確認",
	"unit-paused": "止まっているユニットの確認",
	"new-work-routing": "新しい作業にするかどうかの確認",
	"project-type": "プロジェクトの種類の確認",
	"construction-staffing": "ユニットをだれが作るかの確認",
	"repo-scope": "どのリポジトリを読むかの確認",
	"units-repos": "リポジトリが変わったあとのユニットの確認",
	"unit-plan-change": "ユニットの分け方を変えるかの確認",
	"guard-recovery": "ガードで止まった作業の進め方の確認",
	"unit-claim": "ユニットの受け持ちの確認",
	"legacy-plan-approval-recovery": "コードの計画の承認についての確認",
	"team-handover": "チームへの引きつぎの確認",
	"ai-dlc-update": "AI-DLC を更新するかどうかの確認"
}, oe = {
	answers: 0,
	ask: 1,
	gate: 2,
	plan: 2,
	chat: 3
};
function se(e) {
	let t = new Date(e);
	return e && !Number.isNaN(t.getTime()) ? t.toLocaleString("ja-JP") : null;
}
function q({ approval: e, first: t, badge: n, ids: r, children: i }) {
	return /* @__PURE__ */ p("article", {
		className: "ab-card",
		"data-open": t,
		"aria-label": I(e),
		children: [/* @__PURE__ */ p("div", {
			className: "ab-head",
			children: [n, r.filter(Boolean).map((e) => /* @__PURE__ */ f("span", {
				className: "ab-id",
				children: e
			}, e))]
		}), i]
	});
}
function ce({ approval: e, first: r, project: i, chats: a, send: o, onDocuments: s, onAnswered: c }) {
	let l = e.kind === "gate", u = l ? null : se(e.asked), m = l ? e.unit ? [e.unit] : [] : e.units;
	return /* @__PURE__ */ p(q, {
		approval: e,
		first: r,
		badge: /* @__PURE__ */ f(t, {
			variant: "warn",
			children: "承認待ち"
		}),
		ids: [e.stage, ...m.map((e) => `ユニット ${e}`)],
		children: [l ? /* @__PURE__ */ p("h3", {
			className: "ab-title",
			children: [
				"「",
				b(e.stage),
				"」ができました。読んで、承認するか、直しを頼んでください。"
			]
		}) : /* @__PURE__ */ p(d, { children: [
			/* @__PURE__ */ f("h3", {
				className: "ab-title",
				children: "コードの計画ができました。作り始める前に、答えてください。"
			}),
			/* @__PURE__ */ f("p", {
				className: "ab-answer",
				children: e.question
			}),
			u ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: ["聞かれた時刻: ", u]
			}) : null
		] }), /* @__PURE__ */ f(G, {
			project: i,
			chats: a,
			send: o,
			name: I(e),
			options: F(e),
			before: /* @__PURE__ */ f(n, {
				onClick: () => s({
					stage: e.stage,
					unit: l ? e.unit : e.units[0] ?? ""
				}),
				children: "文書を読む"
			}),
			sent: K[e.kind],
			onAnswered: c
		})]
	});
}
function le({ approval: e, first: i, way: a, project: o, chats: s, send: c, onQuestions: l, onChat: u, onAnswered: m }) {
	let h = se(e.asked), g = e.type === "answer-mode", _ = e.type === "summary-confirmation", v = !g && !_ && M(e.choices), y = v && l !== void 0;
	return /* @__PURE__ */ p(q, {
		approval: e,
		first: i,
		badge: /* @__PURE__ */ f(t, {
			variant: "warn",
			children: "返事待ち"
		}),
		ids: [e.stage, e.unit ? `ユニット ${e.unit}` : ""],
		children: [
			g ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("h3", {
				className: "ab-title",
				children: "AI-DLC が、質問への答え方を聞いています。"
			}), /* @__PURE__ */ f("p", {
				className: "ab-muted",
				children: "「この画面で答える」を選ぶと、質問にはこの画面の「質問」で答えられます。"
			})] }) : _ ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("h3", {
				className: "ab-title",
				children: [
					"「",
					b(e.stage),
					"」の答えを、AI-DLC がまとめました。この内容で文書を作ってよいですか。"
				]
			}), e.summary.trim() ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("div", {
				className: "ab-summary",
				role: "group",
				"aria-label": "答えのまとめ",
				children: /* @__PURE__ */ f(r, {
					content: e.summary,
					readOnlyCode: !0
				})
			}), /* @__PURE__ */ f("p", {
				className: "ab-muted",
				children: "ここで答えれば、「質問」の確認の欄は書かなくてかまいません。"
			})] }) : /* @__PURE__ */ f("p", {
				className: "ab-muted",
				children: "まとめは「対話」に出ています。答えそのものは「質問」で見られます。"
			})] }) : v ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("h3", {
				className: "ab-title",
				children: [
					"「",
					b(e.stage),
					"」の質問に、「質問」で答えてください。答え終えたら、ここから伝えます。"
				]
			}), e.question.trim() ? /* @__PURE__ */ f("p", {
				className: "ab-answer",
				children: e.question
			}) : null] }) : /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("h3", {
				className: "ab-title",
				children: "AI-DLC が、チャットで聞いています。"
			}), e.question.trim() ? /* @__PURE__ */ f("p", {
				className: "ab-answer",
				children: e.question
			}) : null] }),
			e.more > 0 ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: [
					"ほかに ",
					e.more,
					" 件の問いが、同じ返事を待っています。「対話」で確かめてください。"
				]
			}) : null,
			h ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: ["聞かれた時刻: ", h]
			}) : null,
			/* @__PURE__ */ f(G, {
				project: o,
				chats: s,
				send: c,
				name: I(e),
				options: F(e, a),
				before: /* @__PURE__ */ p(d, { children: [(_ || v) && l ? /* @__PURE__ */ f(n, {
					primary: y,
					onClick: () => l(e.file || void 0),
					children: _ ? "答えを見る" : "質問を開く"
				}) : null, (_ && !e.summary.trim() || e.more > 0) && u ? /* @__PURE__ */ f(n, {
					onClick: u,
					children: "対話を見る"
				}) : null] }),
				quiet: y,
				sent: g ? ie : K.ask,
				onAnswered: m
			})
		]
	});
}
function ue({ approval: e, first: r, way: i, project: a, chats: o, send: s, onQuestions: c, onAnswered: l }) {
	return /* @__PURE__ */ p(q, {
		approval: e,
		first: r,
		badge: /* @__PURE__ */ f(t, {
			variant: "warn",
			children: "伝える番"
		}),
		ids: [e.stage, e.unit ? `ユニット ${e.unit}` : ""],
		children: [
			/* @__PURE__ */ p("h3", {
				className: "ab-title",
				children: [
					"「",
					b(e.stage),
					"」の質問 ",
					e.total,
					" 件に、全部答えました。AI-DLC に伝えると、続きが始まります。"
				]
			}),
			/* @__PURE__ */ f("p", {
				className: "ab-muted",
				children: "AI-DLC は、伝えられるまで答えを読みません。"
			}),
			/* @__PURE__ */ f(G, {
				project: a,
				chats: o,
				send: s,
				name: I(e),
				options: F(e, i),
				before: c ? /* @__PURE__ */ f(n, {
					onClick: () => c(e.path),
					children: "答えを見直す"
				}) : null,
				sent: K.answers,
				onAnswered: l
			})
		]
	});
}
function de({ approval: e, first: r, onChat: i }) {
	return /* @__PURE__ */ p(q, {
		approval: e,
		first: r,
		badge: /* @__PURE__ */ f(t, {
			variant: "warn",
			children: "チャットで確認"
		}),
		ids: [e.stage],
		children: [
			/* @__PURE__ */ p("h3", {
				className: "ab-title",
				title: e.type,
				children: [
					"AI-DLC が、チャットで",
					ae[e.type] ?? "確認",
					"を待っています。"
				]
			}),
			/* @__PURE__ */ f("p", {
				className: "ab-muted",
				children: "この問いの文は、チャットにだけ出ます。「対話」を開いて、そこで答えてください。"
			}),
			i ? /* @__PURE__ */ f("div", {
				className: "ab-foot",
				children: /* @__PURE__ */ f(n, {
					primary: !0,
					onClick: i,
					children: "対話を開く"
				})
			}) : null
		]
	});
}
function fe(e) {
	let { approval: t } = e;
	switch (t.kind) {
		case "gate":
		case "plan": return /* @__PURE__ */ f(ce, {
			...e,
			approval: t
		});
		case "ask": return /* @__PURE__ */ f(le, {
			...e,
			approval: t
		});
		case "answers": return /* @__PURE__ */ f(ue, {
			...e,
			approval: t
		});
		case "chat": return /* @__PURE__ */ f(de, {
			...e,
			approval: t
		});
	}
}
function pe({ project: e, board: t, chats: r, send: i, again: s, onDocuments: c, onQuestions: d, onChat: m, onAnswered: h, onFound: g }) {
	let [v, y] = u(null), [b, x] = u(null), [S, C] = u(!1), w = l(0), T = l(g);
	T.current = g;
	let E = a(async () => {
		let n = ++w.current;
		C(!0), x(null);
		try {
			let r = await t.approvals(e);
			if (n !== w.current) return;
			y(r), T.current?.(r);
		} catch (e) {
			if (n !== w.current) return;
			let t = _(e);
			t.code === "not_found" ? (y(null), T.current?.(null)) : x(t.message);
		} finally {
			n === w.current && C(!1);
		}
	}, [t, e]);
	if (o(() => {
		E();
	}, [E, s]), !v && !b) return null;
	let D = (v?.approvals ?? []).map((e, t) => ({
		approval: e,
		place: t
	})).sort((e, t) => oe[e.approval.kind] - oe[t.approval.kind] || e.place - t.place).map(({ approval: e }) => e);
	return /* @__PURE__ */ p("section", {
		className: "ab-approvals",
		"aria-label": "あなたを待っているもの",
		children: [
			/* @__PURE__ */ p("div", {
				className: "ab-progress-head",
				children: [/* @__PURE__ */ f("h3", {
					className: "ab-progress-title",
					children: v ? D.length ? `あなたを待っているものが ${D.length} 件あります` : "今、あなたを待っているものはありません" : "あなたを待っているもの"
				}), /* @__PURE__ */ f(n, {
					busy: S,
					onClick: () => void E(),
					children: "待っているものを読み直す"
				})]
			}),
			b ? /* @__PURE__ */ p("p", {
				className: "ab-notice",
				"data-tone": "error",
				role: "alert",
				children: [v ? "待っているものを読み直せませんでした。前に読んだままです。" : "待っているものを読めませんでした。", b]
			}) : null,
			v?.work && D.length === 0 && m ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: [
					"AI-DLC が何をしているかは、「対話」で見られます。",
					" ",
					/* @__PURE__ */ f("button", {
						type: "button",
						className: "ab-link",
						onClick: m,
						children: "対話を見る"
					})
				]
			}) : null,
			D.length ? /* @__PURE__ */ f("div", {
				className: "ab-cards",
				children: D.map((t, n) => /* @__PURE__ */ f(fe, {
					approval: t,
					first: n === 0,
					way: v?.way ?? null,
					project: e,
					chats: r,
					send: i,
					onDocuments: c,
					onQuestions: d,
					onChat: m,
					onAnswered: h
				}, A(t)))
			}) : null
		]
	});
}
// src/ChatView.tsx
var me = ["attach"];
function he(e, t, n, r, i = null) {
	let a = (t) => t !== null && e.some((e) => e.key === t) ? t : null;
	return a(i) ?? (n === r ? null : a(n)) ?? a(t) ?? a(n) ?? e[0]?.key ?? null;
}
function ge({ project: e, chats: t, Embed: r, shown: i, sent: s = null, onTurnEnd: c }) {
	let [m, h] = u(null), [g, v] = u(null), [y, b] = u(!1), [x, S] = u(null), C = l(0), w = l(void 0), T = l(null), E = l(/* @__PURE__ */ new Set()), D = l(t);
	D.current = t;
	let O = t !== null && r !== void 0, k = a(async () => {
		let t = D.current;
		if (!t || !O) return;
		let n = ++C.current;
		b(!0), v(null);
		try {
			let r = await t.list(e);
			if (n !== C.current) return;
			let i = t.begun(e), a = w.current;
			w.current = i;
			let o = T.current;
			T.current = null, h(r), S((e) => he(r, e, i, a, o));
		} catch (e) {
			if (n !== C.current) return;
			v(_(e).message);
		} finally {
			n === C.current && b(!1);
		}
	}, [e, O]);
	o(() => {
		s && (T.current = s.key);
	}, [s]), o(() => {
		i && k();
	}, [
		i,
		k,
		s
	]);
	let A = m?.find((e) => e.key === x), j = l(null);
	return !t || !r ? /* @__PURE__ */ f("p", {
		className: "ab-notice",
		children: "この版の Kiro Crew では、チャットをここに出せません。Kiro Crew のチャットのページで見てください。"
	}) : /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ p("div", {
			className: "ab-bar",
			children: [
				/* @__PURE__ */ f("span", {
					className: "ab-grow",
					role: "status",
					children: m ? `チャット ${m.length} 件` : g ? "" : "読み込んでいます…"
				}),
				m && m.length > 1 && A ? /* @__PURE__ */ f("select", {
					"aria-label": "見るチャット",
					value: A.key,
					onChange: (e) => S(e.target.value),
					children: m.map((e) => /* @__PURE__ */ p("option", {
						value: e.key,
						children: [V(e), e.running ? "（進行中）" : ""]
					}, e.key))
				}) : null,
				A ? /* @__PURE__ */ f(n, {
					onClick: () => t.open(A.key),
					children: "チャットのページで開く"
				}) : null,
				/* @__PURE__ */ f(n, {
					busy: y,
					onClick: () => void k(),
					children: "チャットを読み直す"
				})
			]
		}),
		g ? /* @__PURE__ */ p("p", {
			className: "ab-notice",
			"data-tone": "error",
			role: "alert",
			children: [m ? "チャットの一覧を読み直せませんでした。前に読んだ一覧のままです。" : "チャットの一覧を読めませんでした。", g]
		}) : null,
		m && m.length === 0 ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			children: "このプロジェクトのチャットは、まだありません。上の「作りたいもの」から始めると、ここに出ます。"
		}) : null,
		A?.elsewhere ? /* @__PURE__ */ f("p", {
			className: "ab-warn",
			children: "このチャットは、ここには出ないカードで止まっています。「チャットのページで開く」を押して、そこで答えてください。"
		}) : null,
		A ? /* @__PURE__ */ f("section", {
			className: "ab-chat",
			"aria-label": V(A),
			children: /* @__PURE__ */ f(r, {
				slotKey: A.key,
				startAtBottom: !0,
				hide: me,
				composerMaxHeight: 160,
				onRead: ({ running: e }) => {
					if (!A) return;
					let t = j.current?.key === A.key ? j.current.running : A.running;
					j.current = {
						key: A.key,
						running: e
					}, t !== e && k(), t && !e && c?.();
				},
				onStatus: ({ state: e }) => {
					A && e === "gone" && !E.current.has(A.key) && (E.current.add(A.key), k());
				}
			}, A.key)
		}) : null
	] });
}
// src/DocumentsView.tsx
var _e = {
	document: "",
	review: "レビュー",
	questions: "質問",
	memory: "メモ"
}, J = (e) => `${e.space}/${e.intent}`;
function ve(e) {
	return [
		x(e.phase),
		e.unit,
		e.stage ? b(e.stage) : "",
		e.folder
	].filter(Boolean).join(" › ");
}
function ye(e, t, n) {
	if (n?.work && t && J(n.work) === J(t) && e.stage) return n.gates.find((t) => t.stage === e.stage && (t.unit === "" || t.unit === e.unit));
}
function be({ project: e, board: t, review: i, again: s = 0, show: c = null }) {
	let [m, h] = u(null), [g, v] = u(null), [y, b] = u(!1), [x, S] = u(!1), [C, w] = u(null), T = C?.project === e ? C.path : null, [E, D] = u(0), [O, k] = u(null), [A, j] = u(null), M = l(0), N = l(0), P = l(null), F = a(async (n) => {
		let r = ++M.current;
		b(!0), v(null);
		try {
			let i;
			try {
				i = await t.documents(e, n);
			} catch (r) {
				if (!n || _(r).code !== "not_found") throw r;
				i = await t.documents(e);
			}
			if (r !== M.current) return;
			h(i);
			let a = n ? null : P.current;
			n || (P.current = null);
			let o = a ? i.documents.find((e) => e.kind === "document" && e.stage === a.stage && (a.unit === "" || e.unit === a.unit)) : void 0;
			w((t) => o ? {
				project: e,
				path: o.path
			} : t?.project === e && i.documents.some((e) => e.path === t.path) ? t : null);
		} catch (e) {
			if (r !== M.current) return;
			let t = _(e);
			h(null), w(null), v(t.code === "not_found" ? "このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。" : t.message);
		} finally {
			r === M.current && b(!1);
		}
	}, [t, e]);
	o(() => {
		h(null), F();
	}, [F]), o(() => {
		let n = ++N.current;
		k(null), j(null), T && t.document(e, T).then((e) => {
			n === N.current && k(e);
		}, (e) => {
			if (n !== N.current) return;
			let t = _(e);
			j(t.code === "not_found" ? "この文書は見つかりませんでした。一覧を読み直してください。" : t.message);
		});
	}, [
		t,
		e,
		T,
		E
	]), o(() => {
		c && (P.current = c, F());
	}, [c, F]);
	let I = m && m.intent ? {
		space: m.space,
		intent: m.intent
	} : void 0, L = () => {
		F(I), D((e) => e + 1);
	}, R = (e) => {
		let t = m?.records.find((t) => J(t) === e);
		t && F({
			space: t.space,
			intent: t.intent
		});
	}, z = l(!0), B = l(L);
	B.current = L, o(() => {
		z.current ? z.current = !1 : B.current();
	}, [s]);
	let V = (m?.documents ?? []).filter((e) => x || e.kind === "document" || e.kind === "review"), H = (m?.documents.length ?? 0) - V.length, U = O && O.kind === "document" ? ye(O, {
		space: O.space,
		intent: O.intent
	}, i) : void 0;
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ p("div", {
			className: "ab-bar",
			children: [
				/* @__PURE__ */ f("span", {
					className: "ab-grow",
					role: "status",
					children: m ? `文書 ${V.length} 件` : g ? "" : "読み込んでいます…"
				}),
				m && m.records.length > 1 && I ? /* @__PURE__ */ f("select", {
					"aria-label": "文書を見る作業",
					value: J(I),
					onChange: (e) => R(e.target.value),
					children: m.records.map((e) => /* @__PURE__ */ p("option", {
						value: J(e),
						children: [e.intent, e.active ? "（今の作業）" : ""]
					}, J(e)))
				}) : null,
				/* @__PURE__ */ p("label", {
					className: "ab-check",
					children: [/* @__PURE__ */ f("input", {
						type: "checkbox",
						checked: x,
						onChange: (e) => S(e.target.checked)
					}), "質問とメモも出す"]
				}),
				/* @__PURE__ */ f(n, {
					busy: y,
					onClick: L,
					children: "一覧を読み直す"
				})
			]
		}),
		g ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			"data-tone": "error",
			role: "alert",
			children: g
		}) : null,
		m && m.records.length === 0 ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			children: "AI-DLC の作業がまだありません。作業が始まると、その文書がここに並びます。"
		}) : null,
		m && m.records.length > 0 && V.length === 0 ? /* @__PURE__ */ p("p", {
			className: "ab-notice",
			children: ["この作業の文書は、まだありません。", H > 0 ? `質問とメモは ${H} 件あります。` : ""]
		}) : null,
		m?.cut ? /* @__PURE__ */ p("p", {
			className: "ab-notice",
			children: [
				"文書が多いので、はじめの ",
				m.documents.length,
				" 件だけを並べています。"
			]
		}) : null,
		V.length > 0 ? /* @__PURE__ */ p("div", {
			className: "ab-layout",
			children: [/* @__PURE__ */ f("nav", {
				className: "ab-files",
				"aria-label": "文書の一覧",
				children: V.map((t, n) => /* @__PURE__ */ f(Se, {
					file: t,
					before: V[n - 1],
					current: t.path === T,
					waits: t.kind === "document" && ye(t, I, i) !== void 0,
					onOpen: (t) => w({
						project: e,
						path: t
					})
				}, t.path))
			}), /* @__PURE__ */ p("article", {
				className: "ab-card ab-doc",
				"aria-label": O ? O.title || O.name : "文書の中身",
				children: [
					T === null ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "一覧から文書を選ぶと、ここに出ます。"
					}) : null,
					T !== null && A ? /* @__PURE__ */ f("p", {
						className: "ab-warn",
						role: "alert",
						children: A
					}) : null,
					T !== null && !A && O === null ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "読み込んでいます…"
					}) : null,
					O ? /* @__PURE__ */ p(d, { children: [
						/* @__PURE__ */ p("header", {
							className: "ab-doc-head",
							children: [/* @__PURE__ */ f("p", { children: ve(O) }), /* @__PURE__ */ p("p", {
								className: "ab-path",
								children: ["aidlc/", O.path]
							})]
						}),
						O.text.trim() ? /* @__PURE__ */ f(r, {
							content: O.text,
							readOnlyCode: !0
						}) : /* @__PURE__ */ f("p", {
							className: "ab-muted",
							children: "この文書は空です。"
						}),
						U && i ? /* @__PURE__ */ f(xe, {
							project: e,
							gate: U,
							review: i,
							text: O,
							others: V.filter((e) => e.kind === "document" && e.path !== O.path && ye(e, I, i) === U),
							onOpen: (t) => w({
								project: e,
								path: t
							})
						}) : null
					] }) : null
				]
			})]
		}) : null
	] });
}
function xe({ project: e, gate: t, review: n, text: r, others: i, onOpen: a }) {
	let o = r.title || r.name, s = F(t).map((e) => e.wordsNeeded ? {
		...e,
		words: `${e.words}文書「${o}」（${r.name}.md）について:\n`
	} : e);
	return /* @__PURE__ */ p("section", {
		className: "ab-review",
		"aria-label": "この文書のレビュー",
		children: [
			/* @__PURE__ */ p("h3", {
				className: "ab-title",
				children: [
					"「",
					b(t.stage),
					"」は、あなたの承認を待っています。読み終えたら、ここで答えられます。"
				]
			}),
			i.length > 0 ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: [
					"承認は、この段階の文書ぜんぶへの答えです。ほかの文書:",
					" ",
					i.map((e) => /* @__PURE__ */ f("button", {
						type: "button",
						className: "ab-link",
						onClick: () => a(e.path),
						children: e.title || e.name
					}, e.path))
				]
			}) : null,
			/* @__PURE__ */ f(G, {
				project: e,
				chats: n.chats,
				send: n.send,
				name: I(t),
				options: s,
				sent: "答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。",
				onAnswered: n.onAnswered
			})
		]
	});
}
function Se({ file: e, before: n, current: r, waits: i, onOpen: a }) {
	let o = [e.unit, e.stage ? b(e.stage) : ""].filter(Boolean).join(" / ") || "そのほか", s = !n || n.phase !== e.phase, c = s || n.unit !== e.unit || n.stage !== e.stage;
	return /* @__PURE__ */ p(d, { children: [
		s ? /* @__PURE__ */ f("div", {
			className: "ab-group",
			children: x(e.phase)
		}) : null,
		c ? /* @__PURE__ */ f("div", {
			className: "ab-subgroup",
			children: o
		}) : null,
		/* @__PURE__ */ p("button", {
			type: "button",
			className: "ab-file",
			"aria-current": r,
			onClick: () => a(e.path),
			children: [/* @__PURE__ */ p("span", {
				className: "ab-file-name",
				children: [e.title || e.name, /* @__PURE__ */ f("span", {
					className: "ab-file-sub",
					children: [e.folder, `${e.name}.md`].filter(Boolean).join("/")
				})]
			}), i ? /* @__PURE__ */ f(t, {
				variant: "warn",
				children: "承認待ち"
			}) : _e[e.kind] ? /* @__PURE__ */ f(t, {
				variant: "muted",
				children: _e[e.kind]
			}) : null]
		})
	] });
}
// src/ProgressView.tsx
var Ce = {
	verified: "済み",
	active: "進行中",
	pending: "これから",
	skipped: "やらない"
};
function Y(e) {
	return e.phase === "initialization" ? "setup" : e.state === "completed" ? "run" : e.state === "skipped" ? "skipped" : e.plan === "execute" ? "run" : e.plan === "skip" ? "left" : "unread";
}
function we(e) {
	switch (e.state) {
		case "completed": return ["ok", "済み"];
		case "in-progress": return ["aim", "進行中"];
		case "awaiting-approval": return ["warn", "承認待ち"];
		case "revising": return ["warn", "直し中"];
		case "skipped": return ["muted", "飛ばした"];
		default: return ["muted", e.plan === "skip" ? "やらない" : e.plan === "execute" ? "これから" : "まだ"];
	}
}
function X(e) {
	return e.current.status === "Completed" || e.current.status === "Archived";
}
function Z(e) {
	return X(e) ? null : e.walk;
}
function Te(e) {
	return X(e) ? "" : e.walk ? Ee(e) ? e.current.stage : e.walk.stage : e.current.stage;
}
function Ee(e) {
	if (!Z(e)) return null;
	let t = e.stages.find((t) => t.name === e.current.stage);
	return t && (t.state === "awaiting-approval" || t.state === "revising") ? t : null;
}
function De(e, t) {
	let n = e.stages.filter((t) => Z(e)?.stages.includes(t.name)).map((e) => t.get(e) ?? 0).filter((e) => e > 0);
	return n.length === 0 ? "" : n.length === 1 ? String(n[0]) : `${n[0]}-${n[n.length - 1]}`;
}
function Oe(e) {
	return e.unit?.state === "paused" ? ["warn", "止めています"] : ["aim", "進行中"];
}
function ke(e) {
	let t = 0;
	return new Map(e.stages.filter((e) => Y(e) === "run").map((e) => [e, ++t]));
}
function Ae(e) {
	if (e.current.status === "Completed") return "この作業は終わりました。";
	if (e.current.status === "Archived") return "この作業は、しまってあります。";
	if (e.walk) {
		let t = Ee(e);
		if (t) {
			let n = e.walk.stages.length > 1 ? `「${b(t.name)}」など、ユニットごとの段階` : `「${b(t.name)}」`;
			return t.state === "awaiting-approval" ? `今は${n}の承認を待っています。` : `今は${n}を直しています。`;
		}
		return e.unit && e.walk.stage ? `今は、ユニット「${e.unit.name}」の「${b(e.walk.stage)}」を${e.unit.state === "paused" ? "止めています" : "進めています"}。` : e.unit ? `今は、ユニット「${e.unit.name}」の、ユニットごとの段階の途中です。` : "今は、ユニットごとの段階の途中です。どのユニットのどこかは、この画面では分かりません。";
	}
	let t = e.stages.find((t) => t.name === e.current.stage);
	if (!e.current.stage) return null;
	let n = `「${b(e.current.stage)}」`;
	switch (t?.state) {
		case "awaiting-approval": return `今は${n}の承認を待っています。`;
		case "revising": return `今は${n}を直しています。`;
		case "in-progress": return `今は${n}を進めています。`;
		default: return `今の段階は${n}です。`;
	}
}
function je(e) {
	if (X(e) || e.walk || !e.current.stage) return null;
	let t = e.current.next;
	return t && t !== e.current.stage && e.stages.some((e) => e.name === t) ? t : null;
}
function Me({ work: e, numbers: n }) {
	let r = Te(e), i = Z(e)?.stages ?? [], a = e.stages.filter((e) => i.includes(e.name) ? e.name === i[0] : Y(e) === "run" || e.name === r), o = [.../* @__PURE__ */ new Set([...e.stages.map((e) => e.phase), ...e.phases.map((e) => e.name)])].map((t) => ({
		name: t,
		status: e.phases.find((e) => e.name === t)?.status ?? ""
	}));
	return o.length === 0 ? null : /* @__PURE__ */ f("ol", {
		className: "ab-steps",
		"aria-label": "フェーズ",
		children: o.map((o, s) => {
			let c = a.filter((e) => e.phase === o.name), l = x(o.name) || "そのほか";
			return /* @__PURE__ */ p("li", {
				className: "ab-steps-phase",
				"aria-current": !X(e) && o.name === e.current.phase ? "step" : void 0,
				children: [/* @__PURE__ */ p("span", {
					className: "ab-steps-head",
					children: [l, Ce[o.status] ? /* @__PURE__ */ f("span", {
						className: c.length > 0 ? "ab-hidden" : "ab-steps-status",
						children: Ce[o.status]
					}) : null]
				}), c.length > 0 ? /* @__PURE__ */ f("ol", {
					className: "ab-steps-track",
					"aria-label": `${l}の段階`,
					children: c.map((a, o) => {
						if (i.includes(a.name)) {
							let r = Ee(e), s = !r && e.unit && e.walk?.stage ? e.walk.stage : "", [c, l] = s ? Oe(e) : we(e.stages.find((t) => t.name === e.current.stage) ?? a);
							return /* @__PURE__ */ f("li", {
								className: "ab-step",
								"data-step": "now",
								"aria-current": "step",
								children: /* @__PURE__ */ p("span", {
									className: "ab-step-now",
									children: [
										/* @__PURE__ */ f("span", {
											className: "ab-step-dot ab-step-span",
											"aria-hidden": "true",
											children: De(e, n) || "•"
										}),
										s ? b(s) : i.length === 1 ? b(i[0]) : "ユニットごとの段階",
										!r && e.unit ? /* @__PURE__ */ f("span", {
											className: "ab-step-unit",
											children: e.unit.name
										}) : null,
										/* @__PURE__ */ f(t, {
											variant: c,
											children: l
										})
									]
								})
							}, `${o}:${a.name}`);
						}
						let [s, c] = we(a), l = n.get(a) ?? null, u = a.state === "completed" ? "✓" : l ?? "•";
						return a.name === r ? /* @__PURE__ */ f("li", {
							className: "ab-step",
							"data-step": "now",
							"aria-current": "step",
							children: /* @__PURE__ */ p("span", {
								className: "ab-step-now",
								children: [
									/* @__PURE__ */ f("span", {
										className: "ab-step-dot",
										"aria-hidden": "true",
										children: u
									}),
									b(a.name),
									/* @__PURE__ */ f(t, {
										variant: s,
										children: c
									})
								]
							})
						}, `${o}:${a.name}`) : /* @__PURE__ */ p("li", {
							className: "ab-step",
							"data-step": a.state === "completed" ? "done" : "todo",
							title: `${b(a.name)}（${c}）`,
							children: [/* @__PURE__ */ f("span", {
								className: "ab-step-dot",
								"aria-hidden": "true",
								children: u
							}), /* @__PURE__ */ p("span", {
								className: "ab-hidden",
								children: [
									b(a.name),
									"（",
									c,
									"）"
								]
							})]
						}, `${o}:${a.name}`);
					})
				}) : null]
			}, `${s}:${o.name}`);
		})
	});
}
function Ne({ project: e, board: r, again: i = 0 }) {
	let [s, c] = u(null), [d, m] = u(null), [h, g] = u(null), [v, S] = u(!1), C = l(0), w = a(async () => {
		let t = ++C.current;
		S(!0), g(null);
		try {
			let n = await r.progress(e);
			t === C.current && c(n);
		} catch (e) {
			if (t !== C.current) return;
			let n = _(e);
			c([]), g(n.code === "not_found" ? null : n.message);
		} finally {
			S(!1);
		}
	}, [r, e]);
	o(() => {
		c(null), m(null), w();
	}, [w]);
	let T = l(!0);
	if (o(() => {
		T.current ? T.current = !1 : w();
	}, [i]), h) return /* @__PURE__ */ p("section", {
		className: "ab-progress",
		"aria-label": "進みぐあい",
		children: [/* @__PURE__ */ p("p", {
			className: "ab-warn",
			role: "alert",
			children: ["進みぐあいを読めませんでした。", h]
		}), /* @__PURE__ */ f("p", { children: /* @__PURE__ */ f(n, {
			busy: v,
			onClick: () => void w(),
			children: "読み直す"
		}) })]
	});
	if (!s || s.length === 0) return null;
	let E = (e) => `${e.space}/${e.intent}`, D = s.find((e) => E(e) === d) ?? s.find((e) => e.active) ?? s[0], O = Ae(D), k = je(D), A = ke(D), j = Z(D)?.stages ?? [], M = [...new Set(D.stages.map((e) => e.phase))], N = (e) => D.stages.filter((t) => Y(t) === e).length, P = [`やる ${D.counts.planned}`, `やらない ${N("left")}`];
	return N("skipped") > 0 && P.push(`飛ばした ${N("skipped")}`), N("setup") > 0 && P.push(`準備 ${N("setup")}`), /* @__PURE__ */ p("section", {
		className: "ab-progress",
		"aria-label": "進みぐあい",
		children: [
			/* @__PURE__ */ p("div", {
				className: "ab-progress-head",
				children: [
					/* @__PURE__ */ f("h3", {
						className: "ab-progress-title",
						children: D.title || D.intent
					}),
					D.scope ? /* @__PURE__ */ f(t, {
						variant: "muted",
						children: D.scope
					}) : null,
					s.length > 1 ? /* @__PURE__ */ f("select", {
						"aria-label": "作業を選ぶ",
						value: E(D),
						onChange: (e) => m(e.target.value),
						children: s.map((e) => /* @__PURE__ */ p("option", {
							value: E(e),
							children: [e.intent, e.active ? "（今の作業）" : ""]
						}, E(e)))
					}) : null,
					/* @__PURE__ */ f(n, {
						busy: v,
						onClick: () => void w(),
						children: "読み直す"
					})
				]
			}),
			D.stages.length > 0 ? /* @__PURE__ */ p("p", { children: [
				"やる段階 ",
				D.counts.planned,
				" のうち ",
				D.counts.completed,
				" が済み。",
				" ",
				/* @__PURE__ */ f("progress", {
					max: D.counts.planned,
					value: D.counts.completed,
					"aria-label": "済んだ段階"
				})
			] }) : /* @__PURE__ */ f("p", {
				className: "ab-warn",
				role: "alert",
				children: "段階の一覧を読めませんでした。"
			}),
			O ? /* @__PURE__ */ p("p", {
				"data-now": !0,
				children: [
					O,
					k ? " " : null,
					k ? /* @__PURE__ */ p("span", {
						"data-next": !0,
						children: [
							"次は「",
							b(k),
							"」です。"
						]
					}) : null
				]
			}) : null,
			D.unit && !Z(D) ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: ["今のユニット: ", D.unit.name]
			}) : null,
			/* @__PURE__ */ f(Me, {
				work: D,
				numbers: A
			}),
			D.stages.length > 0 ? /* @__PURE__ */ p("details", {
				className: "ab-stages",
				children: [/* @__PURE__ */ p("summary", { children: [
					"段階の一覧（",
					P.join("・"),
					"）"
				] }), M.map((e) => /* @__PURE__ */ p("div", {
					role: "group",
					"aria-label": x(e) || "そのほか",
					children: [
						/* @__PURE__ */ f("h4", { children: x(e) || "そのほか" }),
						D.stages.some((t) => t.phase === e && j.includes(t.name)) ? /* @__PURE__ */ p("p", {
							className: "ab-muted",
							"data-by-unit": !0,
							children: [
								De(D, A) ? `番号 ${De(D, A)} の段階` : "この段階",
								"は、ユニットごとに",
								j.length > 1 ? "順に" : "",
								"通ります。どのユニットが済んだかは、この画面では分かりません。"
							]
						}) : null,
						/* @__PURE__ */ f("ul", { children: D.stages.filter((t) => t.phase === e).map((e, n) => {
							let [r, i] = j.includes(e.name) && e !== Ee(D) ? ["aim", "ユニットごと"] : we(e);
							return /* @__PURE__ */ p("li", {
								className: "ab-stage",
								"data-kind": Y(e),
								"aria-current": e.name === Te(D) ? "step" : void 0,
								children: [
									/* @__PURE__ */ f("span", {
										className: "ab-stage-number",
										children: A.get(e) ?? ""
									}),
									/* @__PURE__ */ f("span", {
										className: "ab-stage-name",
										children: b(e.name)
									}),
									y[e.name] ? /* @__PURE__ */ f("span", {
										className: "ab-stage-slug",
										children: e.name
									}) : null,
									/* @__PURE__ */ f(t, {
										variant: r,
										children: i
									})
								]
							}, `${n}:${e.name}`);
						}) })
					]
				}, e))]
			}) : null,
			D.current.updated ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: ["最後の更新: ", /* @__PURE__ */ f("time", {
					dateTime: D.current.updated,
					children: Pe(D.current.updated)
				})]
			}) : null
		]
	});
}
function Pe(e) {
	let t = new Date(e);
	return Number.isNaN(t.getTime()) ? e : t.toLocaleString("ja-JP", {
		dateStyle: "medium",
		timeStyle: "short"
	});
}
var Fe = {
	selected: [],
	note: ""
};
function Ie(e) {
	return {
		selected: [...e.selected],
		note: e.note
	};
}
function Le(e) {
	return e.lettered || e.options.length === 0;
}
function Re(e, t, n) {
	if (!e.multiple) return {
		...t,
		selected: [n]
	};
	let r = t.selected.includes(n) ? t.selected.filter((e) => e !== n) : [...t.selected, n];
	return {
		...t,
		selected: e.options.map((e) => e.key).filter((e) => r.includes(e))
	};
}
function ze(e, t, n) {
	let r = e.lettered && e.options.some((e) => e.key === "X");
	return {
		selected: n.trim() && t.selected.length === 0 && r ? ["X"] : t.selected,
		note: n
	};
}
function Be(e, t) {
	return t.note.trim() === e.note && t.selected.length === e.selected.length && t.selected.every((t, n) => t === e.selected[n]);
}
function Ve(e, t) {
	return e.lettered && t.selected.includes("X") && !t.note.trim() ? "「その他」を選んだときは、内容を書いてください。" : null;
}
// src/QuestionCard.tsx
function He({ item: e, busy: i = !1, error: a = null, onSave: c }) {
	let l = s(), [m, h] = u(() => Ie(e));
	o(() => h(Ie(e)), [e.id, e.answer]);
	let g = e.kind === "question" ? e.id : e.kind === "record" ? "記録" : "確認", _ = Be(e, m), v = Ve(e, m), y = m.selected.length === 0 && !m.note.trim();
	return /* @__PURE__ */ p("section", {
		className: "ab-card",
		"aria-labelledby": `${l}-title`,
		"data-open": e.writable && !e.answered,
		children: [
			/* @__PURE__ */ p("div", {
				className: "ab-head",
				children: [
					/* @__PURE__ */ f("span", {
						className: "ab-id",
						children: g
					}),
					e.tag ? /* @__PURE__ */ f(t, {
						variant: "muted",
						children: e.tag
					}) : null,
					e.writable ? /* @__PURE__ */ f(t, {
						variant: e.answered ? "ok" : "warn",
						children: e.answered ? "回答済み" : "未回答"
					}) : /* @__PURE__ */ f(t, {
						variant: "muted",
						children: "読むだけ"
					}),
					e.multiple ? /* @__PURE__ */ f(t, {
						variant: "aim",
						children: "いくつでも選べます"
					}) : null
				]
			}),
			/* @__PURE__ */ f("h3", {
				className: "ab-title",
				id: `${l}-title`,
				children: e.title
			}),
			e.context ? /* @__PURE__ */ f("div", {
				className: "ab-context",
				children: /* @__PURE__ */ f(r, {
					content: e.context,
					readOnlyCode: !0
				})
			}) : null,
			e.writable ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("fieldset", {
				className: "ab-options",
				disabled: i,
				children: [
					/* @__PURE__ */ f("legend", {
						className: "ab-hidden",
						children: e.title
					}),
					e.options.map((t) => {
						let n = m.selected.includes(t.key);
						return /* @__PURE__ */ p("label", {
							className: "ab-option",
							"data-picked": n,
							children: [
								/* @__PURE__ */ f("input", {
									type: e.multiple ? "checkbox" : "radio",
									name: `${l}-option`,
									checked: n,
									onChange: () => h(Re(e, m, t.key))
								}),
								/* @__PURE__ */ f("span", {
									className: "ab-key",
									children: e.lettered ? t.key : ""
								}),
								/* @__PURE__ */ f("span", {
									className: "ab-text",
									children: t.text
								}),
								t.detail ? /* @__PURE__ */ f("div", {
									className: "ab-detail",
									children: /* @__PURE__ */ f(r, {
										content: t.detail,
										readOnlyCode: !0
									})
								}) : null
							]
						}, t.key);
					}),
					Le(e) ? /* @__PURE__ */ p("label", {
						className: "ab-note",
						children: [e.options.length ? "その他・補足（1 行）" : "答え（1 行）", /* @__PURE__ */ f("input", {
							type: "text",
							value: m.note,
							maxLength: 2e3,
							onChange: (t) => h(ze(e, m, t.target.value))
						})]
					}) : null
				]
			}), /* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: [
					/* @__PURE__ */ f(n, {
						primary: !0,
						busy: i,
						disabled: _ || v !== null,
						onClick: () => c(e.id, m),
						children: "保存"
					}),
					/* @__PURE__ */ f(n, {
						disabled: i || y,
						onClick: () => h(Fe),
						children: "選択を外す"
					}),
					v ? /* @__PURE__ */ f("span", {
						className: "ab-warn",
						children: v
					}) : null,
					a ? /* @__PURE__ */ f("span", {
						className: "ab-warn",
						role: "alert",
						children: a
					}) : null
				]
			})] }) : /* @__PURE__ */ p(d, { children: [e.answer ? /* @__PURE__ */ f("div", {
				className: "ab-answer",
				children: e.answer
			}) : null, /* @__PURE__ */ f("p", {
				className: "ab-muted",
				children: e.problem ? "この質問には答えの行がいくつもあります。ファイルを直してから答えてください。" : "AI-DLC が自分で書いた記録です。ここでは変えられません。"
			})] })
		]
	});
}
// src/QuestionsView.tsx
function Ue({ project: e, board: t, again: r = 0, open: i = null }) {
	let [s, c] = u(null), [m, h] = u(null), [g, v] = u(null), [y, b] = u(null), [x, S] = u(null), [C, w] = u(null), T = l(0), E = l(0), D = l(null), O = l(null), k = a(async () => {
		let n = ++T.current;
		b(null);
		try {
			let r = await t.files(e);
			if (n !== T.current) return;
			c(r);
			let i = O.current !== null && r.some((e) => e.path === O.current) ? O.current : null;
			i !== null && (O.current = null), h((e) => i ?? (e && r.some((t) => t.path === e) ? e : (r.find((e) => e.unanswered > 0) ?? r[0])?.path ?? null));
		} catch (e) {
			if (n !== T.current) return;
			let t = _(e);
			c([]), h(null), b(t.code === "not_found" ? "このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。" : t.message);
		}
	}, [t, e]), A = a(async (n) => {
		let r = ++E.current;
		try {
			let i = await t.file(e, n);
			r === E.current && D.current === n && v(i);
		} catch (e) {
			r === E.current && D.current === n && b(_(e).message);
		}
	}, [t, e]);
	o(() => {
		c(null), v(null), h(null), k();
	}, [k]), o(() => {
		D.current = m, v(null), w(null), m && A(m);
	}, [m, A]), o(() => {
		i && (O.current = i.path, k());
	}, [i, k]);
	let j = () => {
		k(), m && A(m);
	}, M = l(!0);
	o(() => {
		M.current ? M.current = !1 : j();
	}, [r]);
	let N = async (n, r) => {
		if (g) {
			S(n), w(null);
			try {
				let i = await t.answer(e, g, n, r);
				D.current === i.path && (E.current += 1, v(i)), c((e) => e?.map((e) => e.path === i.path ? {
					...e,
					total: i.total,
					unanswered: i.unanswered
				} : e) ?? e);
			} catch (e) {
				let t = _(e);
				D.current === g.path && w({
					id: n,
					message: t.message
				}), t.status === 409 && A(g.path);
			} finally {
				S(null);
			}
		}
	}, P = (s ?? []).reduce((e, t) => e + t.unanswered, 0);
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ p("div", {
			className: "ab-bar",
			children: [/* @__PURE__ */ f("span", {
				className: "ab-grow",
				role: "status",
				children: s === null ? "読み込んでいます…" : `未回答 ${P} 件`
			}), /* @__PURE__ */ f(n, {
				onClick: j,
				children: "更新"
			})]
		}),
		y ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			"data-tone": "error",
			role: "alert",
			children: y
		}) : null,
		s !== null && s.length === 0 && !y ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			children: "質問ファイルはまだありません。AI-DLC が質問を書くと、ここに並びます。"
		}) : null,
		s && s.length > 0 ? /* @__PURE__ */ p("div", {
			className: "ab-layout",
			children: [/* @__PURE__ */ f("nav", {
				className: "ab-files",
				"aria-label": "質問ファイル",
				children: s.map((e, t) => /* @__PURE__ */ f(We, {
					entry: e,
					heading: t === 0 || s[t - 1].intent !== e.intent,
					current: e.path === m,
					onOpen: h
				}, e.path))
			}), /* @__PURE__ */ p("div", {
				className: "ab-cards",
				children: [
					g === null ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "読み込んでいます…"
					}) : null,
					g && g.items.length === 0 ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "このファイルに質問はありません。"
					}) : null,
					g?.items.map((e) => /* @__PURE__ */ f(He, {
						item: e,
						busy: x === e.id,
						error: C?.id === e.id ? C.message : null,
						onSave: N
					}, e.id))
				]
			})]
		}) : null
	] });
}
function We({ entry: e, heading: n, current: r, onOpen: i }) {
	let a = [e.phase, e.unit].filter(Boolean).join(" / ");
	return /* @__PURE__ */ p(d, { children: [n ? /* @__PURE__ */ f("div", {
		className: "ab-group",
		children: e.intent || "その他"
	}) : null, /* @__PURE__ */ p("button", {
		type: "button",
		className: "ab-file",
		"aria-current": r,
		onClick: () => i(e.path),
		children: [/* @__PURE__ */ p("span", {
			className: "ab-file-name",
			children: [e.stage, a ? /* @__PURE__ */ f("span", {
				className: "ab-file-sub",
				children: a
			}) : null]
		}), e.unanswered > 0 ? /* @__PURE__ */ p(t, {
			variant: "warn",
			children: ["未回答 ", e.unanswered]
		}) : e.total > 0 ? /* @__PURE__ */ f(t, {
			variant: "ok",
			children: "済"
		}) : null]
	})] });
}
// src/InstallPanel.tsx
var Ge = {
	claude: "Claude Code",
	codex: "Codex CLI",
	copilot: "GitHub Copilot",
	cursor: "Cursor",
	kiro: "Kiro CLI（v2）",
	"kiro-ide": "Kiro（Kiro IDE、Kiro CLI v3）",
	opencode: "opencode"
};
function Ke(e) {
	return Ge[e] ?? e;
}
var qe = [
	["create", "新しく作る"],
	["merge", "今あるファイルに書き足す"],
	["update", "今あるファイルを書きかえる"],
	["remove", "消す"],
	["preserve", "今のまま残す"]
];
function Je({ project: e, board: t, state: r, onDone: i, onStale: a }) {
	let o = s(), [c, l] = u(""), [d, m] = u(null), [h, g] = u(null), [v, y] = u(null), b = (e) => {
		l(e), m(null), y(null);
	}, x = async (n) => {
		g(n), y(null), i(null);
		try {
			if (n === "plan") m(await t.plan(e, c));
			else {
				let n = await t.install(e, c);
				m(null), i(n);
			}
		} catch (e) {
			let t = _(e);
			m(null), y(`${n === "plan" ? "書きこむ内容を出せませんでした。" : "導入できませんでした。"}${t.message}`), t.code === "already_set_up" && a();
		} finally {
			g(null);
		}
	};
	return /* @__PURE__ */ p("div", {
		className: "ab-choices ab-install",
		children: [
			/* @__PURE__ */ p("fieldset", { children: [/* @__PURE__ */ f("legend", { children: "AI-DLC を使う AI ツール" }), r.harnesses.map((e) => /* @__PURE__ */ p("label", {
				className: "ab-choice",
				"data-picked": c === e,
				children: [/* @__PURE__ */ f("input", {
					type: "radio",
					name: `${o}-harness`,
					value: e,
					checked: c === e,
					disabled: h !== null,
					onChange: () => b(e)
				}), /* @__PURE__ */ f("span", {
					className: "ab-choice-name",
					children: Ke(e)
				})]
			}, e))] }),
			/* @__PURE__ */ f("p", {
				className: "ab-muted",
				children: "この画面から始めるなら、Kiro Crew のチャットで使っているツールを選んでください。"
			}),
			/* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: [/* @__PURE__ */ f(n, {
					busy: h === "plan",
					disabled: !c || h === "install",
					onClick: () => x("plan"),
					children: "書きこむ内容を見る"
				}), /* @__PURE__ */ f("span", {
					className: "ab-muted",
					children: "見るだけでは、何も書きません。"
				})]
			}),
			v ? /* @__PURE__ */ f("p", {
				className: "ab-warn",
				role: "alert",
				children: v
			}) : null,
			d ? /* @__PURE__ */ f(Ye, { plan: d }) : null,
			d?.ready ? /* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: [/* @__PURE__ */ f(n, {
					primary: !0,
					busy: h === "install",
					disabled: h === "plan",
					onClick: () => x("install"),
					children: "導入する"
				}), /* @__PURE__ */ f("span", {
					className: "ab-muted",
					children: "ファイルを書くのは aidlc です。上の内容のとおりに書きます。"
				})]
			}) : null
		]
	});
}
function Ye({ plan: e }) {
	if (e.ok === null) return /* @__PURE__ */ f("p", {
		className: "ab-warn",
		role: "alert",
		children: "aidlc の答えを読めませんでした。もう一度試してください。"
	});
	if (!e.ready) {
		let t = (e.counts?.conflict ?? 0) - e.conflicts.length;
		return /* @__PURE__ */ p("div", {
			className: "ab-plan",
			role: "alert",
			children: [
				/* @__PURE__ */ f("p", {
					className: "ab-warn",
					children: "このままでは導入できません。まだ何も書いていません。"
				}),
				e.conflicts.length > 0 ? /* @__PURE__ */ p(d, { children: [
					/* @__PURE__ */ f("p", { children: "AI-DLC が置くファイルと同じ場所に、もうファイルがあります。" }),
					/* @__PURE__ */ p("ul", {
						className: "ab-paths",
						children: [e.conflicts.map((e) => /* @__PURE__ */ f("li", { children: e }, e)), t > 0 ? /* @__PURE__ */ p("li", { children: [
							"ほか ",
							t,
							" 個"
						] }) : null]
					}),
					/* @__PURE__ */ f("p", { children: "残したいファイルは別の場所へ移してから、もう一度内容を見てください。" })
				] }) : null,
				e.message ? /* @__PURE__ */ p("p", {
					className: "ab-said",
					children: ["aidlc の答え: ", e.message]
				}) : null
			]
		});
	}
	let t = e.counts;
	return /* @__PURE__ */ p("div", {
		className: "ab-plan",
		role: "status",
		children: [
			/* @__PURE__ */ p("p", { children: [Ke(e.harness), " 用の AI-DLC を、このプロジェクトのフォルダに入れます。まだ何も書いていません。"] }),
			t ? /* @__PURE__ */ f("dl", {
				className: "ab-facts",
				children: qe.filter(([e]) => t[e] > 0).map(([e, n]) => /* @__PURE__ */ p("div", {
					className: "ab-fact",
					children: [/* @__PURE__ */ f("dt", { children: n }), /* @__PURE__ */ p("dd", { children: [t[e], " 個"] })]
				}, e))
			}) : null,
			e.places.length > 0 ? /* @__PURE__ */ p("p", { children: ["書く場所: ", /* @__PURE__ */ f("span", {
				className: "ab-said",
				children: e.places.join("、")
			})] }) : null
		]
	});
}
function Xe({ done: e }) {
	let { result: t, state: n } = e, r = t.message ? /* @__PURE__ */ p("span", {
		className: "ab-said",
		children: [" aidlc の答え: ", t.message]
	}) : null;
	return t.ok === !0 && n.installed === !0 ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("p", {
		className: "ab-ok",
		role: "status",
		children: [
			Ke(t.harness),
			" 用の AI-DLC を入れました。次にすることは、aidlc の答えにあります。",
			r
		]
	}), t.notes.map((e) => /* @__PURE__ */ f("p", {
		className: "ab-warn",
		role: "alert",
		children: /* @__PURE__ */ p("span", {
			className: "ab-said",
			children: ["aidlc の注意: ", e]
		})
	}, e))] }) : /* @__PURE__ */ p("p", {
		className: "ab-warn",
		role: "alert",
		children: [t.ok === !1 ? "導入できませんでした。書きこむ内容をもう一度見てから、やり直してください。" : t.ok === null ? "導入できたかどうか、読めませんでした。上の表示を確かめてください。" : "aidlc は入れたと答えましたが、入ったことを確かめられませんでした。上の表示を確かめてください。", r]
	});
}
// src/SetupChoices.tsx
var Ze = {
	scope: "スコープ",
	preset: "モデルの決まり"
}, Qe = {
	scope: "flags",
	preset: "models"
}, $e = {
	scope: {
		express: "いちばん軽い。設計とレビューを省いて、要件から公開まで",
		poc: "軽い。できるかどうかを早く確かめる（試作）",
		bugfix: "軽い。決まったバグを直す",
		refactor: "軽い。今あるコードを整える",
		"security-patch": "軽い。脆弱性（CVE）に対応する",
		mvp: "ふつう。中心の機能だけ作って出す。運用は省く",
		feature: "ふつう。新しい機能を、ひととおりの流れで作る",
		infra: "ふつう。インフラを変える",
		classic: "ふつう。以前の版と同じ進め方",
		workshop: "ふつう。集まって進める。承認は必ず通る",
		enterprise: "重い。規制のある大きな機能。記録をすべて残す"
	},
	preset: {
		thorough: "しっかり。レビューを特に念入りに考える",
		balanced: "ふつう。どの役割も中くらいに考える",
		minimal: "軽め。まとめは軽く考える"
	}
};
function et({ project: e, board: t, state: r, onChanged: i }) {
	let a = s(), o = {
		scope: r.scope.value ?? "",
		preset: r.models.preset ?? ""
	}, [c, l] = u(o), [d, m] = u(!1), [h, g] = u(null), [v, y] = u(null), [b] = u(() => !o.scope && !o.preset), x = Object.keys(Ze), S = Object.fromEntries(x.filter((e) => c[e] && c[e] !== o[e]).map((e) => [e, c[e]])), C = Object.keys(S).length > 0;
	return /* @__PURE__ */ p("details", {
		className: "ab-choices",
		open: b,
		children: [
			/* @__PURE__ */ f("summary", { children: "設定を変える" }),
			x.map((e) => /* @__PURE__ */ p("fieldset", { children: [/* @__PURE__ */ f("legend", { children: Ze[e] }), r.choices[e].map((t) => /* @__PURE__ */ p("label", {
				className: "ab-choice",
				"data-picked": c[e] === t,
				children: [
					/* @__PURE__ */ f("input", {
						type: "radio",
						name: `${a}-${e}`,
						value: t,
						checked: c[e] === t,
						onChange: () => l((n) => ({
							...n,
							[e]: t
						}))
					}),
					/* @__PURE__ */ f("span", {
						className: "ab-choice-name",
						children: t
					}),
					$e[e][t] ? /* @__PURE__ */ f("span", {
						className: "ab-choice-about",
						children: $e[e][t]
					}) : null
				]
			}, t))] }, e)),
			/* @__PURE__ */ f("p", {
				className: "ab-muted",
				children: "プロジェクトの設定ファイルに書きます。git に入れると、チームで同じ設定になります。"
			}),
			/* @__PURE__ */ f("div", {
				className: "ab-foot",
				children: /* @__PURE__ */ f(n, {
					primary: !0,
					busy: d,
					disabled: !C,
					onClick: async () => {
						m(!0), g(null), y(null);
						try {
							let n = await t.choose(e, S);
							g(n.results), i(n.state);
						} catch (e) {
							y(_(e).message);
						} finally {
							m(!1);
						}
					},
					children: "保存"
				})
			}),
			v ? /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: ["保存できませんでした。", v]
			}) : null,
			h?.map((e) => /* @__PURE__ */ f(tt, {
				result: e,
				now: o[e.setting],
				unread: r.problems.includes(Qe[e.setting])
			}, e.setting))
		]
	});
}
function tt({ result: e, now: t, unread: n }) {
	let r = Ze[e.setting];
	if (e.ok === !0) {
		let i = n ? "変えたあとの状態は読めませんでした。上の表示を確かめてください。" : t === e.value ? null : `ただし、別の設定が先に効いています（今は ${t || "未設定"}）。`;
		return /* @__PURE__ */ p("p", {
			className: "ab-ok",
			role: "status",
			children: [
				r,
				"を ",
				e.value,
				" にしました。",
				i
			]
		});
	}
	return /* @__PURE__ */ p("p", {
		className: "ab-warn",
		role: "alert",
		children: [e.ok === !1 ? `${r}は変えられませんでした。` : `${r}を変えられたかどうか、読めませんでした。上の表示を確かめてください。`, e.message ? /* @__PURE__ */ p("span", {
			className: "ab-said",
			children: [" aidlc の答え: ", e.message]
		}) : null]
	});
}
// src/StartPanel.tsx
var nt = {
	not_a_directory: "このプロジェクトのフォルダが見つかりません。",
	sensitive_path: "このフォルダではチャットを開けません。",
	workspace_overlaps_data_home: "このフォルダではチャットを開けません。"
};
function rt({ project: e, chats: t, scope: r = null, onBegun: i }) {
	let a = s(), [o, c] = u(""), [l, d] = u(!1), [m, h] = u(null), [g, v] = u(null), y = o.trim() !== "" && !l, b = U(r);
	return /* @__PURE__ */ p("form", {
		className: "ab-start",
		"aria-label": "作りたいものから始める",
		onSubmit: async (n) => {
			if (n.preventDefault(), y) {
				d(!0), h(null), v(null);
				try {
					let n = await t.begin(e, o, b);
					v(n), n.how === "sent" && c(""), (n.how === "sent" || n.how === "unsure") && i?.(n.key);
				} catch (e) {
					let t = _(e);
					h(nt[t.code] ?? t.message);
				} finally {
					d(!1);
				}
			}
		},
		children: [
			/* @__PURE__ */ f("label", {
				htmlFor: a,
				children: "作りたいもの"
			}),
			/* @__PURE__ */ f("textarea", {
				id: a,
				rows: 3,
				maxLength: z,
				value: o,
				placeholder: "例: 社内の備品を予約できる小さな Web アプリ",
				onChange: (e) => c(e.target.value)
			}),
			/* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: [/* @__PURE__ */ f(n, {
					primary: !0,
					type: "submit",
					busy: l,
					disabled: o.trim() === "",
					children: "AI-DLC を始める"
				}), /* @__PURE__ */ p("span", {
					className: "ab-muted",
					children: [
						"このプロジェクトの新しいチャットに送ります。",
						b ? `「スコープは ${b}」と、` : "",
						"「質問には、質問ファイルに書いて答える」と添えます。質問には、この画面の「質問」で答えます。",
						b ? "" : "スコープは添えません。AI-DLC が進め方を提案して、チャットで聞きます。"
					]
				})]
			}),
			m ? /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: ["チャットを開けませんでした。", m]
			}) : null,
			g?.how === "sent" ? /* @__PURE__ */ f("p", {
				className: "ab-notice",
				role: "status",
				children: "始めました。AI-DLC の動きは「対話」に出ます。質問ができたら「質問」で答えます。"
			}) : null,
			g?.how === "unsure" ? /* @__PURE__ */ f("p", {
				className: "ab-warn",
				role: "alert",
				children: "文が届いたか確かめられませんでした。「対話」で確かめてください。届いていれば、もう一度送らないでください。"
			}) : null,
			g?.how === "unsent" ? /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: [
					"チャットに文を送れませんでした。",
					g.reason ? `${g.reason} ` : "",
					"空のチャットが 1 つ残りました。もう一度押すと、新しいチャットで送ります。"
				]
			}) : null,
			g?.how === "draft" ? /* @__PURE__ */ f("p", {
				className: "ab-warn",
				role: "alert",
				children: "チャットのフォルダが、このプロジェクトと同じか確かめられませんでした。文は送っていません。チャットのフォルダを見てから、送ってください。"
			}) : null
		]
	});
}
// src/SetupPanel.tsx
function it({ project: e, board: t, chats: n, onBegun: r }) {
	let [i, a] = u(null), [s, c] = u(null), [l, m] = u(null), [h, g] = u(0);
	return o(() => {
		let n = !0;
		return a(null), c(null), t.setup(e).then((e) => n && a(e), (e) => n && c(_(e).message)), () => {
			n = !1;
		};
	}, [
		t,
		e,
		h
	]), s ? /* @__PURE__ */ f("section", {
		className: "ab-setup",
		"aria-label": "AI-DLC のセットアップ",
		children: /* @__PURE__ */ p("p", {
			role: "alert",
			children: ["セットアップの状態を読めませんでした。", s]
		})
	}) : /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p(ut, {
		state: i,
		children: [
			i && l ? /* @__PURE__ */ f(Xe, { done: l }) : null,
			i?.installed ? /* @__PURE__ */ f(et, {
				project: e,
				board: t,
				state: i,
				onChanged: a
			}) : null,
			i?.installed === !1 && i.cli.found ? /* @__PURE__ */ f(Je, {
				project: e,
				board: t,
				state: i,
				onDone: (e) => {
					m(e), e && a(e.state);
				},
				onStale: () => g((e) => e + 1)
			}) : null
		]
	}), i?.installed && n ? /* @__PURE__ */ f(rt, {
		project: e,
		chats: n,
		scope: i.problems.includes("flags") ? null : i.scope.value,
		onBegun: r
	}) : null] });
}
var at = {
	deciding: "決める",
	reviewing: "レビューする",
	"writing-up": "まとめる"
}, ot = {
	project: "チームの設定",
	local: "自分だけの設定",
	global: "この機械の設定"
}, st = {
	version: "ツールの版",
	flags: "スコープ",
	models: "モデルの決まり"
}, ct = "読めませんでした", lt = "決めていません";
function ut({ state: e, children: n }) {
	if (e === null) return /* @__PURE__ */ f("section", {
		className: "ab-setup",
		"aria-label": "AI-DLC のセットアップ",
		children: /* @__PURE__ */ f("p", {
			className: "ab-muted",
			children: "セットアップの状態を読んでいます…"
		})
	});
	let r = (t) => e.problems.includes(t), i = ot[e.scope.source], a = e.scope.value ? `${e.scope.value}${i ? `（${i}）` : ""}` : lt;
	return /* @__PURE__ */ p("section", {
		className: "ab-setup",
		"aria-label": "AI-DLC のセットアップ",
		children: [
			/* @__PURE__ */ p("dl", {
				className: "ab-facts",
				children: [
					/* @__PURE__ */ p("div", {
						className: "ab-fact",
						children: [/* @__PURE__ */ f("dt", { children: "AI-DLC" }), /* @__PURE__ */ f("dd", { children: e.installed === null ? /* @__PURE__ */ f(t, {
							variant: "muted",
							children: "不明"
						}) : e.installed ? /* @__PURE__ */ f(t, {
							variant: "ok",
							children: "導入済み"
						}) : /* @__PURE__ */ f(t, {
							variant: "warn",
							children: "未導入"
						}) })]
					}),
					e.installed ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("div", {
						className: "ab-fact",
						children: [/* @__PURE__ */ f("dt", { children: "スコープ" }), /* @__PURE__ */ f("dd", { children: r("flags") ? ct : a })]
					}), /* @__PURE__ */ p("div", {
						className: "ab-fact",
						children: [/* @__PURE__ */ f("dt", { children: "モデルの決まり" }), /* @__PURE__ */ f("dd", { children: r("models") ? ct : e.models.preset ?? lt })]
					})] }) : null,
					e.cli.found ? /* @__PURE__ */ p("div", {
						className: "ab-fact",
						children: [/* @__PURE__ */ f("dt", { children: "ツール" }), /* @__PURE__ */ f("dd", { children: e.cli.version ? `aidlc ${e.cli.version}` : "aidlc" })]
					}) : null
				]
			}),
			e.cli.found ? null : /* @__PURE__ */ f("p", { children: "この機械に AI-DLC のツール（aidlc）がありません。" }),
			e.cli.found && e.installed === !1 ? /* @__PURE__ */ f("p", { children: "このプロジェクトには、まだ AI-DLC が入っていません。" }) : null,
			e.installed === null || e.problems.length > 0 ? /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: [e.installed === null ? "このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。" : null, e.problems.length > 0 ? `aidlc から読めなかったもの: ${e.problems.map((e) => st[e] ?? e).join("、")}。` : null]
			}) : null,
			e.models.agents.length > 0 ? /* @__PURE__ */ p("details", { children: [/* @__PURE__ */ p("summary", { children: [
				"エージェントごとのモデルと強さ（",
				e.models.agents.length,
				"）"
			] }), /* @__PURE__ */ p("table", {
				className: "ab-table",
				children: [/* @__PURE__ */ f("thead", { children: /* @__PURE__ */ p("tr", { children: [
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: "エージェント"
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: "役割"
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: "モデル"
					}),
					/* @__PURE__ */ f("th", {
						scope: "col",
						children: "強さ"
					})
				] }) }), /* @__PURE__ */ f("tbody", { children: e.models.agents.map((e) => /* @__PURE__ */ p("tr", { children: [
					/* @__PURE__ */ f("td", { children: e.agent }),
					/* @__PURE__ */ f("td", { children: at[e.group] ?? e.group }),
					/* @__PURE__ */ f("td", { children: e.model === "inherit" ? "チャットと同じ" : e.model }),
					/* @__PURE__ */ f("td", { children: e.effort })
				] }, e.agent)) })]
			})] }) : null,
			n
		]
	});
}
// src/styles.ts
var dt = "\n.ab-page { padding: 0 24px 32px; overflow-y: auto; flex: 1; min-height: 0; color: var(--text); }\n.ab-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 16px; }\n.ab-path { font-family: var(--mono, monospace); font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-grow { flex: 1; min-width: 0; }\n.ab-muted { color: var(--muted); font-size: 13px; }\n.ab-notice { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; margin: 0 0 12px; font-size: 13px; background: var(--bg-elevated); color: var(--text); }\n.ab-notice[data-tone=\"error\"] { border-color: var(--danger); }\n.ab-layout { display: grid; grid-template-columns: minmax(200px, 280px) minmax(0, 1fr); gap: 20px; align-items: start; }\n@media (max-width: 760px) { .ab-layout { grid-template-columns: minmax(0, 1fr); } }\n.ab-files { display: flex; flex-direction: column; gap: 2px; }\n.ab-group { font-size: 11px; color: var(--muted); margin: 12px 0 4px; overflow-wrap: anywhere; }\n.ab-group:first-child { margin-top: 0; }\n.ab-file { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 7px 10px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }\n.ab-file:hover { background: var(--bg-hover); color: var(--text); }\n.ab-file[aria-current=\"true\"] { background: var(--accent-subtle); color: var(--text-strong); border-color: var(--border); }\n.ab-file-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }\n.ab-file-sub { display: block; font-size: 11px; color: var(--muted); }\n.ab-cards { display: flex; flex-direction: column; gap: 14px; min-width: 0; }\n.ab-card { border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; background: var(--card); color: var(--card-fg, var(--text)); min-width: 0; }\n.ab-card[data-open=\"true\"] { border-color: var(--accent); }\n.ab-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-bottom: 6px; }\n.ab-id { font-family: var(--mono, monospace); font-size: 12px; color: var(--muted); }\n.ab-title { font-size: 15px; font-weight: 600; margin: 0 0 8px; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }\n.ab-context { font-size: 13px; margin-bottom: 10px; overflow-wrap: anywhere; }\n.ab-options { border: 0; padding: 0; margin: 0; min-width: 0; display: flex; flex-direction: column; gap: 6px; }\n.ab-option { display: grid; grid-template-columns: auto auto minmax(0, 1fr); gap: 4px 8px; align-items: baseline; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer; background: var(--bg-elevated); color: var(--text); }\n.ab-option:hover { background: var(--bg-hover); color: var(--text); }\n.ab-option[data-picked=\"true\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-key { font-family: var(--mono, monospace); font-size: 12px; font-weight: 600; color: var(--muted); }\n.ab-text { font-size: 14px; overflow-wrap: anywhere; }\n.ab-detail { grid-column: 3; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-note { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; font-size: 12px; color: var(--muted); }\n.ab-note input { width: 100%; box-sizing: border-box; padding: 7px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; }\n.ab-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }\n.ab-answer { font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; padding: 8px 10px; border-radius: 8px; background: var(--bg-elevated); color: var(--text); }\n.ab-summary { padding: 8px 12px; margin: 0 0 8px; border-radius: 8px; background: var(--bg-elevated); color: var(--text); font-size: 13px; overflow-wrap: anywhere; }\n.ab-warn { color: var(--danger); font-size: 13px; }\n.ab-setup { border: 1px solid var(--border); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; background: var(--card); color: var(--card-fg, var(--text)); }\n.ab-facts { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0; }\n.ab-fact { display: flex; align-items: baseline; gap: 8px; margin: 0; }\n.ab-fact dt { font-size: 12px; color: var(--muted); }\n.ab-fact dd { margin: 0; font-size: 14px; }\n.ab-setup p { margin: 8px 0 0; font-size: 13px; }\n.ab-setup details { margin-top: 8px; font-size: 13px; }\n.ab-setup summary { cursor: pointer; color: var(--muted); }\n.ab-table { border-collapse: collapse; margin-top: 8px; font-size: 13px; }\n.ab-table th, .ab-table td { text-align: left; padding: 4px 16px 4px 0; border-bottom: 1px solid var(--border); }\n.ab-table th { font-weight: 500; color: var(--muted); font-size: 12px; }\n.ab-choices fieldset { border: 0; padding: 0; margin: 12px 0 0; min-width: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 6px; }\n.ab-choices legend { padding: 0; margin-bottom: 6px; font-size: 12px; color: var(--muted); }\n.ab-choice { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 8px; align-items: baseline; padding: 6px 10px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer; background: var(--bg-elevated); color: var(--text); }\n.ab-choice:hover { background: var(--bg-hover); color: var(--text); }\n.ab-choice[data-picked=\"true\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-choice-name { font-family: var(--mono, monospace); font-size: 13px; }\n.ab-choice-about { grid-column: 2; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-ok { color: var(--ok, var(--text)); font-size: 13px; }\n.ab-install { margin-top: 4px; }\n.ab-plan { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; margin-top: 12px; background: var(--bg-elevated); color: var(--text); }\n.ab-plan > :first-child { margin-top: 0; }\n.ab-plan .ab-facts { margin-top: 8px; }\n.ab-paths { margin: 6px 0 0; padding-left: 20px; font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }\n.ab-said { font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }\n.ab-start { border: 1px solid var(--border); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; background: var(--card); color: var(--card-fg, var(--text)); display: flex; flex-direction: column; gap: 6px; }\n.ab-start label { font-size: 12px; color: var(--muted); }\n.ab-start textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; resize: vertical; }\n.ab-start .ab-foot { margin-top: 4px; }\n.ab-start p { margin: 4px 0 0; }\n.ab-progress { border: 1px solid var(--border); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; background: var(--card); color: var(--card-fg, var(--text)); }\n.ab-progress p { margin: 8px 0 0; font-size: 13px; }\n.ab-progress-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }\n.ab-progress-title { flex: 1; min-width: 0; margin: 0; font-size: 15px; font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }\n.ab-progress select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }\n.ab-progress progress { width: 160px; max-width: 100%; height: 8px; vertical-align: middle; accent-color: var(--accent); }\n.ab-steps { list-style: none; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px 24px; padding: 12px 0 2px; margin: 12px 0 0; border-top: 1px solid var(--border); font-size: 13px; }\n.ab-steps-phase { display: flex; flex-direction: column; gap: 8px; min-width: 0; }\n.ab-steps-head { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }\n.ab-steps-phase[aria-current=\"step\"] > .ab-steps-head { font-weight: 600; color: var(--text-strong, var(--text)); }\n.ab-steps-status { font-weight: 400; color: var(--muted); }\n.ab-steps-status::before { content: \"·\"; margin-right: 6px; }\n.ab-steps-track { list-style: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 0; padding: 0; margin: 0; }\n.ab-step { display: flex; align-items: center; min-width: 0; min-height: 32px; }\n/* The line is drawn after a step, not before the next one: where the row wraps, the end of a line says that it goes on. */\n.ab-step:not(:last-child)::after { content: \"\"; flex: none; width: 12px; height: 2px; background: var(--border); background: color-mix(in srgb, var(--muted) 60%, transparent); }\n.ab-step[data-step=\"done\"]:not(:last-child)::after { background: var(--ok, var(--accent)); }\n.ab-step-dot { box-sizing: border-box; flex: none; width: 22px; height: 22px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; border: 1.5px solid var(--border); border-color: color-mix(in srgb, var(--muted) 70%, transparent); background: var(--card); color: var(--muted); font-size: 11px; font-weight: 500; line-height: 1; font-variant-numeric: tabular-nums; }\n.ab-step[data-step=\"done\"] .ab-step-dot { border-color: var(--ok, var(--accent)); color: var(--ok, var(--text)); }\n.ab-step-now { display: inline-flex; align-items: center; gap: 6px; min-width: 0; padding: 3px 10px 3px 3px; border: 1.5px solid var(--accent); border-radius: 999px; background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-weight: 600; overflow-wrap: anywhere; }\n.ab-step-span { width: auto; min-width: 22px; padding: 0 6px; border-radius: 999px; }\n.ab-stages [data-by-unit] { margin: 0 0 4px; font-size: 12px; }\n.ab-step-unit { font-weight: 400; font-family: var(--mono, monospace); font-size: 11px; color: var(--muted); }\n.ab-step-now .ab-step-dot { border-color: var(--accent); color: var(--card-fg, var(--text)); }\n.ab-progress [data-next] { display: inline-block; color: var(--muted); }\n.ab-progress details { margin-top: 10px; font-size: 13px; }\n.ab-progress summary { cursor: pointer; color: var(--muted); }\n.ab-stages h4 { margin: 12px 0 4px; font-size: 12px; font-weight: 500; color: var(--muted); }\n.ab-stages ul { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 2px 12px; align-items: start; }\n.ab-stage { display: flex; align-items: baseline; gap: 8px; padding: 4px 8px; border: 1px solid transparent; border-radius: 8px; }\n.ab-stage[aria-current=\"step\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-stage-number { flex: none; width: 2ch; text-align: right; font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }\n.ab-stage-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }\n.ab-stage[data-kind=\"left\"] .ab-stage-name, .ab-stage[data-kind=\"skipped\"] .ab-stage-name { color: var(--muted); }\n.ab-stage-slug { font-family: var(--mono, monospace); font-size: 11px; color: var(--muted); }\n.ab-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--border); margin-bottom: 16px; }\n.ab-tab { padding: 8px 14px; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; background: transparent; color: var(--muted); font: inherit; font-size: 14px; cursor: pointer; }\n.ab-tab:hover { color: var(--text); }\n.ab-tab[aria-selected=\"true\"] { color: var(--text-strong, var(--text)); border-bottom-color: var(--accent); }\n.ab-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); }\n.ab-bar select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }\n.ab-subgroup { font-size: 12px; font-weight: 600; color: var(--text); margin: 8px 0 2px; overflow-wrap: anywhere; }\n.ab-doc { min-height: 96px; overflow-wrap: anywhere; }\n.ab-doc-head { margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid var(--border); font-size: 13px; }\n.ab-doc-head p { margin: 0 0 4px; }\n.ab-chat { height: min(70vh, 640px); min-height: 360px; display: flex; flex-direction: column; }\n.ab-chat > * { flex: 1 1 auto; min-height: 0; }\n.ab-approvals { margin-bottom: 16px; }\n.ab-approvals .ab-progress-head { margin-bottom: 10px; }\n.ab-reply { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--border); }\n.ab-reply > :first-child { margin-top: 0; }\n.ab-reply select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }\n.ab-reply textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; resize: vertical; }\n.ab-card > .ab-ok, .ab-card > .ab-warn, .ab-card > .ab-muted { margin: 10px 0 0; }\n.ab-review { margin-top: 20px; padding: 14px 16px; border: 1px solid var(--accent); border-radius: 10px; background: var(--bg-elevated); color: var(--text); }\n.ab-review > .ab-ok, .ab-review > .ab-warn, .ab-review > .ab-muted { margin: 10px 0 0; }\n.ab-link { padding: 0; margin: 0 10px 0 0; border: 0; background: transparent; color: var(--accent); font: inherit; font-size: 13px; text-decoration: underline; cursor: pointer; }\n.ab-link:hover { color: var(--text-strong, var(--text)); }\n.ab-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }\n", ft = "aidlc-board:project", Q = [
	["questions", "質問"],
	["documents", "文書"],
	["chat", "対話"]
];
function $(t) {
	return e[t];
}
function pt() {
	try {
		return window.localStorage.getItem(ft) ?? "";
	} catch {
		return "";
	}
}
function mt() {
	let t = e.useAppApi(), r = c(() => h(t), [t]), [o, s] = u(pt), [m, g] = u(!1), [_, v] = u(""), y = l(null), [b, x] = u("questions"), [S, C] = u(["questions"]), w = l(null), T = (e) => {
		x(e), C((t) => t.includes(e) ? t : [...t, e]);
	}, E = (e) => {
		let t = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (!t) return;
		e.preventDefault();
		let n = Q[(Q.findIndex(([e]) => e === b) + t + Q.length) % Q.length][0];
		T(n), w.current?.querySelector(`#ab-tab-${n}`)?.focus();
	}, D = $("useChatLauncher")?.().openChat, O = $("useHostSessions")?.(), k = l(O);
	k.current = O;
	let A = O?.can.send === !0, j = c(() => A ? (e, t) => k.current.send(e, t) : void 0, [A]), M = c(() => D ? ne(t, D, j) : null, [
		t,
		D,
		j
	]), [N, P] = u(0), [F, I] = u(null), L = (e) => {
		I({ key: e }), T("chat");
	}, [R, z] = u(null), B = a((e) => z(e), []), V = c(() => (R?.approvals ?? []).filter((e) => e.kind === "gate"), [R]), [H, U] = u(null), ee = (e) => {
		e && U({ path: e }), T("questions");
	}, [W, te] = u(null), re = (e) => {
		e && te({ ...e }), T("documents");
	}, G = ($("APP_SDK_LEVEL") ?? 0) >= 7 ? $("ProjectPicker") : void 0, K = $("ChatEmbed"), ie = (e) => {
		s(e), g(!1), I(null), z(null), U(null), te(null);
		try {
			window.localStorage.setItem(ft, e);
		} catch {}
	};
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ f("style", { children: dt }),
		/* @__PURE__ */ f(i, {
			title: "AI-DLC ボード",
			subtitle: "作りたいものから始めて、AI-DLC の質問に画面で答えます"
		}),
		/* @__PURE__ */ p("div", {
			className: "ab-page",
			children: [/* @__PURE__ */ p("div", {
				className: "ab-bar",
				children: [/* @__PURE__ */ f("span", {
					className: "ab-path ab-grow",
					children: o || "プロジェクトを選んでください"
				}), G ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f(n, {
					ref: y,
					onClick: () => g(!0),
					children: "プロジェクトを選ぶ"
				}), /* @__PURE__ */ f(G, {
					open: m,
					onOpenChange: g,
					anchorRef: y,
					startPath: o,
					onSelect: ie
				})] }) : /* @__PURE__ */ p("form", {
					className: "ab-bar",
					onSubmit: (e) => {
						e.preventDefault(), _.trim() && ie(_.trim());
					},
					children: [/* @__PURE__ */ p("label", {
						className: "ab-note",
						children: ["プロジェクトのフォルダ（絶対パス）", /* @__PURE__ */ f("input", {
							type: "text",
							value: _,
							onChange: (e) => v(e.target.value)
						})]
					}), /* @__PURE__ */ f(n, {
						type: "submit",
						children: "開く"
					})]
				})]
			}), o ? /* @__PURE__ */ p(d, { children: [
				/* @__PURE__ */ f(it, {
					project: o,
					board: r,
					chats: M,
					onBegun: L
				}, `setup:${o}`),
				/* @__PURE__ */ f(Ne, {
					project: o,
					board: r,
					again: N
				}, `progress:${o}`),
				/* @__PURE__ */ f(pe, {
					project: o,
					board: r,
					chats: M,
					send: j,
					again: N,
					onDocuments: re,
					onQuestions: ee,
					onChat: () => T("chat"),
					onAnswered: L,
					onFound: B
				}, `approvals:${o}`),
				/* @__PURE__ */ f("div", {
					className: "ab-tabs",
					role: "tablist",
					"aria-label": "見るもの",
					ref: w,
					onKeyDown: E,
					children: Q.map(([e, t]) => /* @__PURE__ */ f("button", {
						type: "button",
						role: "tab",
						id: `ab-tab-${e}`,
						className: "ab-tab",
						"aria-selected": b === e,
						"aria-controls": `ab-panel-${e}`,
						tabIndex: b === e ? 0 : -1,
						onClick: () => T(e),
						children: t
					}, e))
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ab-panel-questions",
					"aria-labelledby": "ab-tab-questions",
					hidden: b !== "questions",
					children: /* @__PURE__ */ f(Ue, {
						project: o,
						board: r,
						again: N,
						open: H
					}, o)
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ab-panel-documents",
					"aria-labelledby": "ab-tab-documents",
					hidden: b !== "documents",
					children: S.includes("documents") ? /* @__PURE__ */ f(be, {
						project: o,
						board: r,
						again: N,
						show: W,
						review: {
							work: R?.work ?? null,
							gates: V,
							chats: M,
							send: j,
							onAnswered: L
						}
					}, `documents:${o}`) : null
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ab-panel-chat",
					"aria-labelledby": "ab-tab-chat",
					hidden: b !== "chat",
					children: S.includes("chat") ? /* @__PURE__ */ f(ge, {
						project: o,
						chats: M,
						Embed: K,
						shown: b === "chat",
						sent: F,
						onTurnEnd: () => P((e) => e + 1)
					}, `chat:${o}`) : null
				})
			] }) : null]
		})
	] });
}
export { mt as default };
