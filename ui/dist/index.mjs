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
// src/approvals.ts
var v = 4e3;
function y(e) {
	return e.kind === "gate" ? `gate:${e.stage}:${e.unit}` : `plan:${e.stage}:${e.units.join(",")}`;
}
function b(e) {
	if (e.kind === "gate") {
		let t = `「${e.stage}」${e.unit ? `（ユニット ${e.unit}）` : ""}`;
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
	let t = `コードの計画${e.units.length ? `（${e.units.join("、")}）` : ""}`;
	return e.choices.map((e) => ({
		label: e,
		words: `${t}への答え: ${e}`,
		wordsNeeded: !1
	}));
}
function x(e, t) {
	return e.trim() !== t.words.trim();
}
function S(e) {
	return e === "dispatched" || e === "queued" ? "sent" : e === "refused" ? "refused" : e === "transport-error" ? "failed" : "unsure";
}
// src/chats.ts
var C = 4e3, w = "aidlc-board:chat:", T = (e) => e.title || "無題のチャット", E = "質問には、質問ファイルに直接書いて答えます（I'll edit the file）。";
function D(e) {
	return `AI-DLC を始めてください。${E}\n\n作りたいもの:\n\n${e.trim()}`;
}
function O(e) {
	return e.replace(/[\\/]+$/, "") || e;
}
function k(e) {
	for (let t of [e.last_activity_ts, e.created]) {
		let e = typeof t == "number" ? t : typeof t == "string" && t ? Number(t) || Date.parse(t) : 0;
		if (Number.isFinite(e) && e > 0) return e < 1e11 ? e * 1e3 : e;
	}
	return 0;
}
function A(e, t, n) {
	return {
		async begin(r, i) {
			let a = await e.post("/api/chat/slots", { project: r });
			if (typeof a?.key != "string" || !a.key) throw Error("the dashboard did not open a chat");
			let o = a.key;
			if (typeof a.project != "string" || O(a.project) !== O(r)) return t({
				slotKey: o,
				message: D(i),
				autoSend: !1
			}), {
				key: o,
				how: "draft"
			};
			let s = () => {
				try {
					window.localStorage.setItem(w + O(r), o);
				} catch {}
			};
			if (!n) return s(), t({
				slotKey: o,
				message: D(i)
			}), {
				key: o,
				how: "opened"
			};
			let c, l;
			try {
				let e = await n(o, D(i));
				c = S(e.status), l = e.reason;
			} catch {
				c = "unsure";
			}
			return c === "sent" || c === "unsure" ? (s(), {
				key: o,
				how: c
			}) : {
				key: o,
				how: "unsent",
				...l ? { reason: l } : {}
			};
		},
		async list(t) {
			let n = await e.get("/api/chat/slots");
			if (!Array.isArray(n)) throw Error("the dashboard gave no list of chats");
			return n.filter((e) => typeof e == "object" && !!e && typeof e.key == "string" && e.key !== "" && typeof e.project == "string" && O(e.project) === O(t)).map((e, t) => ({
				row: e,
				index: t,
				time: k(e)
			})).sort((e, t) => t.time - e.time || e.index - t.index).map(({ row: e }) => ({
				key: e.key,
				title: typeof e.title == "string" ? e.title : "",
				running: e.running === !0,
				elsewhere: e.needs_full_chat === !0
			}));
		},
		begun(e) {
			try {
				return window.localStorage.getItem(w + O(e));
			} catch {
				return null;
			}
		},
		answered(e, t) {
			try {
				window.localStorage.setItem(w + O(e), t);
			} catch {}
		},
		open(e) {
			t({ slotKey: e });
		}
	};
}
// src/words.ts
var j = {
	initialization: "準備",
	ideation: "構想",
	inception: "要件と設計",
	construction: "作る",
	operation: "運用"
}, M = {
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
}, N = (e) => M[e] ?? e, P = (e) => j[e] ?? e;
// src/ApprovalsView.tsx
function F(e, t, n) {
	let r = (t) => t !== null && e.some((e) => e.key === t) ? t : null;
	return r(t) ?? r(n) ?? e[0]?.key ?? null;
}
function I(e) {
	let t = new Date(e);
	return e && !Number.isNaN(t.getTime()) ? t.toLocaleString("ja-JP") : null;
}
function L({ approval: e, project: r, chats: i, send: a, onDocuments: s, onAnswered: c }) {
	let [m, h] = u(null), [g, y] = u(""), [C, w] = u(null), [E, D] = u(null), [O, k] = u(null), [A, j] = u(!1), M = l(!1), P = l(!0);
	o(() => () => {
		P.current = !1;
	}, []);
	let L = e.kind === "gate", R = L ? `「${N(e.stage)}」の承認` : "コードの計画の承認", z = L ? null : I(e.asked), B = async (e) => {
		if (h(e), y(e.words), k(null), i && !M.current) {
			M.current = !0, j(!0);
			try {
				let e = await i.list(r);
				if (!P.current) return;
				w(e), D((t) => F(e, t, i.begun(r)));
			} catch (e) {
				P.current && k({
					tone: "error",
					text: `チャットの一覧を読めませんでした。${_(e).message}`
				});
			} finally {
				M.current = !1, P.current && j(!1);
			}
		}
	}, V = m !== null && g.trim() !== "" && (!m.wordsNeeded || x(g, m)), H = async (e) => {
		if (e.preventDefault(), i && a && V && !M.current) {
			M.current = !0, j(!0), k(null);
			try {
				let e = await i.list(r);
				if (!P.current) return;
				w(e);
				let t = e.find((e) => e.key === E);
				if (!t) {
					D(F(e, null, i.begun(r))), k({
						tone: "error",
						text: "選んだチャットは、もうありません。送り先を確かめて、もう一度送ってください。"
					});
					return;
				}
				if (t.running) {
					k({
						tone: "error",
						text: "そのチャットは今動いています。止まってから、もう一度送ってください。"
					});
					return;
				}
				let n = await a(t.key, g.trim());
				if (!P.current) return;
				let o = S(n.status);
				o === "refused" ? k({
					tone: "error",
					text: `チャットが受け取りませんでした${n.reason ? `（${n.reason}）` : ""}。`
				}) : o === "failed" ? k({
					tone: "error",
					text: "送れませんでした。もう一度試してください。"
				}) : (i.answered(r, t.key), h(null), k(o === "sent" ? {
					tone: "ok",
					text: "答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。"
				} : {
					tone: "error",
					text: "送れたかどうかが分かりません。もう一度送る前に、「対話」でチャットを確かめてください。"
				}), c(t.key));
			} catch (e) {
				P.current && k({
					tone: "error",
					text: `送れませんでした。${_(e).message}`
				});
			} finally {
				M.current = !1, P.current && j(!1);
			}
		}
	};
	return /* @__PURE__ */ p("article", {
		className: "ab-card",
		"data-open": "true",
		"aria-label": R,
		children: [
			/* @__PURE__ */ p("div", {
				className: "ab-head",
				children: [
					/* @__PURE__ */ f(t, {
						variant: "warn",
						children: "承認待ち"
					}),
					/* @__PURE__ */ f("span", {
						className: "ab-id",
						children: e.stage
					}),
					L ? e.unit ? /* @__PURE__ */ p("span", {
						className: "ab-id",
						children: ["ユニット ", e.unit]
					}) : null : e.units.map((e) => /* @__PURE__ */ p("span", {
						className: "ab-id",
						children: ["ユニット ", e]
					}, e))
				]
			}),
			L ? /* @__PURE__ */ p("h3", {
				className: "ab-title",
				children: [
					"「",
					N(e.stage),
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
				z ? /* @__PURE__ */ p("p", {
					className: "ab-muted",
					children: ["聞かれた時刻: ", z]
				}) : null
			] }),
			/* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: [/* @__PURE__ */ f(n, {
					onClick: s,
					children: "文書を読む"
				}), i && a ? b(e).map((e, t) => /* @__PURE__ */ f(n, {
					primary: t === 0,
					"aria-pressed": m?.label === e.label,
					onClick: () => void B(e),
					children: e.label
				}, e.label)) : null]
			}),
			i && a ? null : /* @__PURE__ */ f("p", {
				className: "ab-muted",
				children: "この版の Kiro Crew では、ここから答えを送れません。AI-DLC を動かしているチャットで答えてください。"
			}),
			m && i && a ? /* @__PURE__ */ f("form", {
				className: "ab-reply",
				"aria-label": `${R}への答え`,
				onSubmit: (e) => void H(e),
				children: C === null ? A ? /* @__PURE__ */ f("p", {
					className: "ab-muted",
					children: "チャットを読んでいます…"
				}) : null : C.length === 0 ? /* @__PURE__ */ f("p", {
					className: "ab-notice",
					children: "このプロジェクトのチャットがありません。AI-DLC を動かしているチャットで答えてください。"
				}) : /* @__PURE__ */ p(d, { children: [
					C.length > 1 ? /* @__PURE__ */ p("label", {
						className: "ab-note",
						children: ["送り先のチャット", /* @__PURE__ */ f("select", {
							value: E ?? "",
							onChange: (e) => D(e.target.value),
							children: C.map((e) => /* @__PURE__ */ p("option", {
								value: e.key,
								children: [T(e), e.running ? "（進行中）" : ""]
							}, e.key))
						})]
					}) : /* @__PURE__ */ p("p", {
						className: "ab-muted",
						children: [
							"送り先のチャット: ",
							T(C[0]),
							C[0].running ? "（進行中）" : ""
						]
					}),
					/* @__PURE__ */ p("label", {
						className: "ab-note",
						children: ["チャットへ送る文（あなたの文として送ります。書き足したり、書きかえたりできます）", /* @__PURE__ */ f("textarea", {
							rows: 4,
							maxLength: v,
							value: g,
							onChange: (e) => y(e.target.value)
						})]
					}),
					m.wordsNeeded && !x(g, m) ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "何を直してほしいかを、文に書き足してください。"
					}) : null,
					/* @__PURE__ */ p("div", {
						className: "ab-foot",
						children: [/* @__PURE__ */ f(n, {
							type: "submit",
							primary: !0,
							busy: A,
							disabled: !V,
							children: "チャットへ送る"
						}), /* @__PURE__ */ f(n, {
							onClick: () => h(null),
							children: "やめる"
						})]
					})
				] })
			}) : null,
			O ? /* @__PURE__ */ f("p", {
				className: O.tone === "ok" ? "ab-ok" : "ab-warn",
				role: O.tone === "ok" ? "status" : "alert",
				children: O.text
			}) : null
		]
	});
}
function R({ project: e, board: t, chats: r, send: i, again: s, onDocuments: c, onAnswered: d }) {
	let [m, h] = u(null), [g, v] = u(null), [b, x] = u(!1), S = l(0), C = a(async () => {
		let n = ++S.current;
		x(!0), v(null);
		try {
			let r = await t.approvals(e);
			n === S.current && h(r);
		} catch (e) {
			if (n !== S.current) return;
			let t = _(e);
			t.code === "not_found" ? h(null) : v(t.message);
		} finally {
			n === S.current && x(!1);
		}
	}, [t, e]);
	if (o(() => {
		C();
	}, [C, s]), !m && !g) return null;
	let w = m?.approvals ?? [];
	return /* @__PURE__ */ p("section", {
		className: "ab-approvals",
		"aria-label": "承認待ち",
		children: [
			/* @__PURE__ */ p("div", {
				className: "ab-progress-head",
				children: [/* @__PURE__ */ f("h3", {
					className: "ab-progress-title",
					children: m ? w.length ? `あなたの承認を待っているものが ${w.length} 件あります` : "承認待ちはありません" : "承認待ち"
				}), /* @__PURE__ */ f(n, {
					busy: b,
					onClick: () => void C(),
					children: "承認待ちを読み直す"
				})]
			}),
			g ? /* @__PURE__ */ p("p", {
				className: "ab-notice",
				"data-tone": "error",
				role: "alert",
				children: [m ? "承認待ちを読み直せませんでした。前に読んだままです。" : "承認待ちを読めませんでした。", g]
			}) : null,
			w.length ? /* @__PURE__ */ f("div", {
				className: "ab-cards",
				children: w.map((t) => /* @__PURE__ */ f(L, {
					approval: t,
					project: e,
					chats: r,
					send: i,
					onDocuments: c,
					onAnswered: d
				}, y(t)))
			}) : null
		]
	});
}
// src/ChatView.tsx
var z = ["attach"];
function B(e, t, n, r, i = null) {
	let a = (t) => t !== null && e.some((e) => e.key === t) ? t : null;
	return a(i) ?? (n === r ? null : a(n)) ?? a(t) ?? a(n) ?? e[0]?.key ?? null;
}
function V({ project: e, chats: t, Embed: r, shown: i, sent: s = null, onTurnEnd: c }) {
	let [m, h] = u(null), [g, v] = u(null), [y, b] = u(!1), [x, S] = u(null), C = l(0), w = l(void 0), E = l(null), D = l(/* @__PURE__ */ new Set()), O = l(t);
	O.current = t;
	let k = t !== null && r !== void 0, A = a(async () => {
		let t = O.current;
		if (!t || !k) return;
		let n = ++C.current;
		b(!0), v(null);
		try {
			let r = await t.list(e);
			if (n !== C.current) return;
			let i = t.begun(e), a = w.current;
			w.current = i;
			let o = E.current;
			E.current = null, h(r), S((e) => B(r, e, i, a, o));
		} catch (e) {
			if (n !== C.current) return;
			v(_(e).message);
		} finally {
			n === C.current && b(!1);
		}
	}, [e, k]);
	o(() => {
		s && (E.current = s.key);
	}, [s]), o(() => {
		i && A();
	}, [
		i,
		A,
		s
	]);
	let j = m?.find((e) => e.key === x), M = l(null);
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
				m && m.length > 1 && j ? /* @__PURE__ */ f("select", {
					"aria-label": "見るチャット",
					value: j.key,
					onChange: (e) => S(e.target.value),
					children: m.map((e) => /* @__PURE__ */ p("option", {
						value: e.key,
						children: [T(e), e.running ? "（進行中）" : ""]
					}, e.key))
				}) : null,
				j ? /* @__PURE__ */ f(n, {
					onClick: () => t.open(j.key),
					children: "チャットのページで開く"
				}) : null,
				/* @__PURE__ */ f(n, {
					busy: y,
					onClick: () => void A(),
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
		j?.elsewhere ? /* @__PURE__ */ f("p", {
			className: "ab-warn",
			children: "このチャットは、ここには出ないカードで止まっています。「チャットのページで開く」を押して、そこで答えてください。"
		}) : null,
		j ? /* @__PURE__ */ f("section", {
			className: "ab-chat",
			"aria-label": T(j),
			children: /* @__PURE__ */ f(r, {
				slotKey: j.key,
				startAtBottom: !0,
				hide: z,
				composerMaxHeight: 160,
				onRead: ({ running: e }) => {
					if (!j) return;
					let t = M.current?.key === j.key ? M.current.running : j.running;
					M.current = {
						key: j.key,
						running: e
					}, t !== e && A(), t && !e && c?.();
				},
				onStatus: ({ state: e }) => {
					j && e === "gone" && !D.current.has(j.key) && (D.current.add(j.key), A());
				}
			}, j.key)
		}) : null
	] });
}
// src/DocumentsView.tsx
var H = {
	document: "",
	review: "レビュー",
	questions: "質問",
	memory: "メモ"
}, U = (e) => `${e.space}/${e.intent}`;
function ee(e) {
	return [
		P(e.phase),
		e.unit,
		e.stage ? N(e.stage) : "",
		e.folder
	].filter(Boolean).join(" › ");
}
function te({ project: e, board: t }) {
	let [i, s] = u(null), [c, m] = u(null), [h, g] = u(!1), [v, y] = u(!1), [b, x] = u(null), S = b?.project === e ? b.path : null, [C, w] = u(0), [T, E] = u(null), [D, O] = u(null), k = l(0), A = l(0), j = a(async (n) => {
		let r = ++k.current;
		g(!0), m(null);
		try {
			let i;
			try {
				i = await t.documents(e, n);
			} catch (r) {
				if (!n || _(r).code !== "not_found") throw r;
				i = await t.documents(e);
			}
			if (r !== k.current) return;
			s(i), x((t) => t?.project === e && i.documents.some((e) => e.path === t.path) ? t : null);
		} catch (e) {
			if (r !== k.current) return;
			let t = _(e);
			s(null), x(null), m(t.code === "not_found" ? "このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。" : t.message);
		} finally {
			r === k.current && g(!1);
		}
	}, [t, e]);
	o(() => {
		s(null), j();
	}, [j]), o(() => {
		let n = ++A.current;
		E(null), O(null), S && t.document(e, S).then((e) => {
			n === A.current && E(e);
		}, (e) => {
			if (n !== A.current) return;
			let t = _(e);
			O(t.code === "not_found" ? "この文書は見つかりませんでした。一覧を読み直してください。" : t.message);
		});
	}, [
		t,
		e,
		S,
		C
	]);
	let M = i && i.intent ? {
		space: i.space,
		intent: i.intent
	} : void 0, N = () => {
		j(M), w((e) => e + 1);
	}, P = (e) => {
		let t = i?.records.find((t) => U(t) === e);
		t && j({
			space: t.space,
			intent: t.intent
		});
	}, F = (i?.documents ?? []).filter((e) => v || e.kind === "document" || e.kind === "review"), I = (i?.documents.length ?? 0) - F.length;
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ p("div", {
			className: "ab-bar",
			children: [
				/* @__PURE__ */ f("span", {
					className: "ab-grow",
					role: "status",
					children: i ? `文書 ${F.length} 件` : c ? "" : "読み込んでいます…"
				}),
				i && i.records.length > 1 && M ? /* @__PURE__ */ f("select", {
					"aria-label": "文書を見る作業",
					value: U(M),
					onChange: (e) => P(e.target.value),
					children: i.records.map((e) => /* @__PURE__ */ p("option", {
						value: U(e),
						children: [e.intent, e.active ? "（今の作業）" : ""]
					}, U(e)))
				}) : null,
				/* @__PURE__ */ p("label", {
					className: "ab-check",
					children: [/* @__PURE__ */ f("input", {
						type: "checkbox",
						checked: v,
						onChange: (e) => y(e.target.checked)
					}), "質問とメモも出す"]
				}),
				/* @__PURE__ */ f(n, {
					busy: h,
					onClick: N,
					children: "一覧を読み直す"
				})
			]
		}),
		c ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			"data-tone": "error",
			role: "alert",
			children: c
		}) : null,
		i && i.records.length === 0 ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			children: "AI-DLC の作業がまだありません。作業が始まると、その文書がここに並びます。"
		}) : null,
		i && i.records.length > 0 && F.length === 0 ? /* @__PURE__ */ p("p", {
			className: "ab-notice",
			children: ["この作業の文書は、まだありません。", I > 0 ? `質問とメモは ${I} 件あります。` : ""]
		}) : null,
		i?.cut ? /* @__PURE__ */ p("p", {
			className: "ab-notice",
			children: [
				"文書が多いので、はじめの ",
				i.documents.length,
				" 件だけを並べています。"
			]
		}) : null,
		F.length > 0 ? /* @__PURE__ */ p("div", {
			className: "ab-layout",
			children: [/* @__PURE__ */ f("nav", {
				className: "ab-files",
				"aria-label": "文書の一覧",
				children: F.map((t, n) => /* @__PURE__ */ f(ne, {
					file: t,
					before: F[n - 1],
					current: t.path === S,
					onOpen: (t) => x({
						project: e,
						path: t
					})
				}, t.path))
			}), /* @__PURE__ */ p("article", {
				className: "ab-card ab-doc",
				"aria-label": T ? T.title || T.name : "文書の中身",
				children: [
					S === null ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "一覧から文書を選ぶと、ここに出ます。"
					}) : null,
					S !== null && D ? /* @__PURE__ */ f("p", {
						className: "ab-warn",
						role: "alert",
						children: D
					}) : null,
					S !== null && !D && T === null ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "読み込んでいます…"
					}) : null,
					T ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("header", {
						className: "ab-doc-head",
						children: [/* @__PURE__ */ f("p", { children: ee(T) }), /* @__PURE__ */ p("p", {
							className: "ab-path",
							children: ["aidlc/", T.path]
						})]
					}), T.text.trim() ? /* @__PURE__ */ f(r, {
						content: T.text,
						readOnlyCode: !0
					}) : /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "この文書は空です。"
					})] }) : null
				]
			})]
		}) : null
	] });
}
function ne({ file: e, before: n, current: r, onOpen: i }) {
	let a = [e.unit, e.stage ? N(e.stage) : ""].filter(Boolean).join(" / ") || "そのほか", o = !n || n.phase !== e.phase, s = o || n.unit !== e.unit || n.stage !== e.stage;
	return /* @__PURE__ */ p(d, { children: [
		o ? /* @__PURE__ */ f("div", {
			className: "ab-group",
			children: P(e.phase)
		}) : null,
		s ? /* @__PURE__ */ f("div", {
			className: "ab-subgroup",
			children: a
		}) : null,
		/* @__PURE__ */ p("button", {
			type: "button",
			className: "ab-file",
			"aria-current": r,
			onClick: () => i(e.path),
			children: [/* @__PURE__ */ p("span", {
				className: "ab-file-name",
				children: [e.title || e.name, /* @__PURE__ */ f("span", {
					className: "ab-file-sub",
					children: [e.folder, `${e.name}.md`].filter(Boolean).join("/")
				})]
			}), H[e.kind] ? /* @__PURE__ */ f(t, {
				variant: "muted",
				children: H[e.kind]
			}) : null]
		})
	] });
}
// src/ProgressView.tsx
var W = {
	verified: ["ok", "済み"],
	active: ["aim", "進行中"],
	pending: ["muted", "これから"],
	skipped: ["muted", "やらない"]
};
function G(e) {
	return e.phase === "initialization" ? "setup" : e.state === "completed" ? "run" : e.state === "skipped" ? "skipped" : e.plan === "execute" ? "run" : e.plan === "skip" ? "left" : "unread";
}
function K(e) {
	switch (e.state) {
		case "completed": return ["ok", "済み"];
		case "in-progress": return ["aim", "進行中"];
		case "awaiting-approval": return ["warn", "承認待ち"];
		case "revising": return ["warn", "直し中"];
		case "skipped": return ["muted", "飛ばした"];
		default: return ["muted", e.plan === "skip" ? "やらない" : e.plan === "execute" ? "これから" : "まだ"];
	}
}
function re(e) {
	if (e.current.status === "Completed") return "この作業は終わりました。";
	if (e.current.status === "Archived") return "この作業は、しまってあります。";
	let t = e.stages.find((t) => t.name === e.current.stage);
	if (!e.current.stage) return null;
	let n = `「${N(e.current.stage)}」`;
	switch (t?.state) {
		case "awaiting-approval": return `今は${n}の承認を待っています。`;
		case "revising": return `今は${n}を直しています。`;
		case "in-progress": return `今は${n}を進めています。`;
		default: return `今の段階は${n}です。`;
	}
}
function ie(e) {
	if (e.current.status === "Completed" || e.current.status === "Archived" || !e.current.stage) return null;
	let t = e.current.next;
	return t && t !== e.current.stage && e.stages.some((e) => e.name === t) ? t : null;
}
function ae({ work: e }) {
	let n = e.current.stage, r = e.stages.filter((e) => G(e) === "run" || e.name === n), i = 0, a = new Map(r.map((e) => [e, G(e) === "run" ? ++i : 0])), o = [.../* @__PURE__ */ new Set([...e.stages.map((e) => e.phase), ...e.phases.map((e) => e.name)])].map((t) => ({
		name: t,
		status: e.phases.find((e) => e.name === t)?.status ?? ""
	}));
	return o.length === 0 ? null : /* @__PURE__ */ f("ol", {
		className: "ab-steps",
		"aria-label": "フェーズ",
		children: o.map((i, o) => {
			let s = r.filter((e) => e.phase === i.name), c = P(i.name) || "そのほか";
			return /* @__PURE__ */ p("li", {
				className: "ab-steps-phase",
				"aria-current": i.name === e.current.phase ? "step" : void 0,
				children: [/* @__PURE__ */ p("span", {
					className: "ab-steps-head",
					children: [c, W[i.status] ? /* @__PURE__ */ f(t, {
						variant: W[i.status][0],
						children: W[i.status][1]
					}) : null]
				}), s.length > 0 ? /* @__PURE__ */ f("ol", {
					className: "ab-steps-track",
					"aria-label": `${c}の段階`,
					children: s.map((e, r) => {
						let [i, o] = K(e), s = a.get(e) || null, c = e.state === "completed" ? "✓" : s ?? "•";
						return e.name === n ? /* @__PURE__ */ f("li", {
							className: "ab-step",
							"data-step": "now",
							"aria-current": "step",
							children: /* @__PURE__ */ p("span", {
								className: "ab-step-now",
								children: [
									/* @__PURE__ */ f("span", {
										className: "ab-step-dot",
										"aria-hidden": "true",
										children: c
									}),
									N(e.name),
									/* @__PURE__ */ f(t, {
										variant: i,
										children: o
									})
								]
							})
						}, `${r}:${e.name}`) : /* @__PURE__ */ p("li", {
							className: "ab-step",
							"data-step": e.state === "completed" ? "done" : "todo",
							title: `${N(e.name)}（${o}）`,
							children: [/* @__PURE__ */ f("span", {
								className: "ab-step-dot",
								"aria-hidden": "true",
								children: c
							}), /* @__PURE__ */ p("span", {
								className: "ab-hidden",
								children: [
									N(e.name),
									"（",
									o,
									"）"
								]
							})]
						}, `${r}:${e.name}`);
					})
				}) : null]
			}, `${o}:${i.name}`);
		})
	});
}
function oe({ project: e, board: r, again: i = 0 }) {
	let [s, c] = u(null), [d, m] = u(null), [h, g] = u(null), [v, y] = u(!1), b = l(0), x = a(async () => {
		let t = ++b.current;
		y(!0), g(null);
		try {
			let n = await r.progress(e);
			t === b.current && c(n);
		} catch (e) {
			if (t !== b.current) return;
			let n = _(e);
			c([]), g(n.code === "not_found" ? null : n.message);
		} finally {
			y(!1);
		}
	}, [r, e]);
	o(() => {
		c(null), m(null), x();
	}, [x]);
	let S = l(!0);
	if (o(() => {
		S.current ? S.current = !1 : x();
	}, [i]), h) return /* @__PURE__ */ p("section", {
		className: "ab-progress",
		"aria-label": "進みぐあい",
		children: [/* @__PURE__ */ p("p", {
			className: "ab-warn",
			role: "alert",
			children: ["進みぐあいを読めませんでした。", h]
		}), /* @__PURE__ */ f("p", { children: /* @__PURE__ */ f(n, {
			busy: v,
			onClick: () => void x(),
			children: "読み直す"
		}) })]
	});
	if (!s || s.length === 0) return null;
	let C = (e) => `${e.space}/${e.intent}`, w = s.find((e) => C(e) === d) ?? s.find((e) => e.active) ?? s[0], T = re(w), E = ie(w), D = [...new Set(w.stages.map((e) => e.phase))], O = (e) => w.stages.filter((t) => G(t) === e).length, k = [`やる ${w.counts.planned}`, `やらない ${O("left")}`];
	return O("skipped") > 0 && k.push(`飛ばした ${O("skipped")}`), O("setup") > 0 && k.push(`準備 ${O("setup")}`), /* @__PURE__ */ p("section", {
		className: "ab-progress",
		"aria-label": "進みぐあい",
		children: [
			/* @__PURE__ */ p("div", {
				className: "ab-progress-head",
				children: [
					/* @__PURE__ */ f("h3", {
						className: "ab-progress-title",
						children: w.title || w.intent
					}),
					w.scope ? /* @__PURE__ */ f(t, {
						variant: "muted",
						children: w.scope
					}) : null,
					s.length > 1 ? /* @__PURE__ */ f("select", {
						"aria-label": "作業を選ぶ",
						value: C(w),
						onChange: (e) => m(e.target.value),
						children: s.map((e) => /* @__PURE__ */ p("option", {
							value: C(e),
							children: [e.intent, e.active ? "（今の作業）" : ""]
						}, C(e)))
					}) : null,
					/* @__PURE__ */ f(n, {
						busy: v,
						onClick: () => void x(),
						children: "読み直す"
					})
				]
			}),
			w.stages.length > 0 ? /* @__PURE__ */ p("p", { children: [
				"やる段階 ",
				w.counts.planned,
				" のうち ",
				w.counts.completed,
				" が済み。",
				" ",
				/* @__PURE__ */ f("progress", {
					max: w.counts.planned,
					value: w.counts.completed,
					"aria-label": "済んだ段階"
				})
			] }) : /* @__PURE__ */ f("p", {
				className: "ab-warn",
				role: "alert",
				children: "段階の一覧を読めませんでした。"
			}),
			T ? /* @__PURE__ */ p("p", {
				"data-now": !0,
				children: [T, E ? /* @__PURE__ */ p("span", {
					"data-next": !0,
					children: [
						"次は「",
						N(E),
						"」です。"
					]
				}) : null]
			}) : null,
			w.unit ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: ["今のユニット: ", w.unit.name]
			}) : null,
			/* @__PURE__ */ f(ae, { work: w }),
			w.stages.length > 0 ? /* @__PURE__ */ p("details", {
				className: "ab-stages",
				children: [/* @__PURE__ */ p("summary", { children: [
					"段階の一覧（",
					k.join("・"),
					"）"
				] }), D.map((e) => /* @__PURE__ */ p("div", {
					role: "group",
					"aria-label": P(e) || "そのほか",
					children: [/* @__PURE__ */ f("h4", { children: P(e) || "そのほか" }), /* @__PURE__ */ f("ul", { children: w.stages.filter((t) => t.phase === e).map((e, n) => {
						let [r, i] = K(e);
						return /* @__PURE__ */ p("li", {
							className: "ab-stage",
							"data-kind": G(e),
							"aria-current": e.name === w.current.stage ? "step" : void 0,
							children: [
								/* @__PURE__ */ f("span", {
									className: "ab-stage-name",
									children: N(e.name)
								}),
								M[e.name] ? /* @__PURE__ */ f("span", {
									className: "ab-stage-slug",
									children: e.name
								}) : null,
								/* @__PURE__ */ f(t, {
									variant: r,
									children: i
								})
							]
						}, `${n}:${e.name}`);
					}) })]
				}, e))]
			}) : null,
			w.current.updated ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: ["最後の更新: ", /* @__PURE__ */ f("time", {
					dateTime: w.current.updated,
					children: se(w.current.updated)
				})]
			}) : null
		]
	});
}
function se(e) {
	let t = new Date(e);
	return Number.isNaN(t.getTime()) ? e : t.toLocaleString("ja-JP", {
		dateStyle: "medium",
		timeStyle: "short"
	});
}
var ce = {
	selected: [],
	note: ""
};
function q(e) {
	return {
		selected: [...e.selected],
		note: e.note
	};
}
function le(e) {
	return e.lettered || e.options.length === 0;
}
function ue(e, t, n) {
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
function de(e, t, n) {
	let r = e.lettered && e.options.some((e) => e.key === "X");
	return {
		selected: n.trim() && t.selected.length === 0 && r ? ["X"] : t.selected,
		note: n
	};
}
function fe(e, t) {
	return t.note.trim() === e.note && t.selected.length === e.selected.length && t.selected.every((t, n) => t === e.selected[n]);
}
function pe(e, t) {
	return e.lettered && t.selected.includes("X") && !t.note.trim() ? "「その他」を選んだときは、内容を書いてください。" : null;
}
// src/QuestionCard.tsx
function me({ item: e, busy: i = !1, error: a = null, onSave: c }) {
	let l = s(), [m, h] = u(() => q(e));
	o(() => h(q(e)), [e.id, e.answer]);
	let g = e.kind === "question" ? e.id : e.kind === "record" ? "記録" : "確認", _ = fe(e, m), v = pe(e, m), y = m.selected.length === 0 && !m.note.trim();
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
									onChange: () => h(ue(e, m, t.key))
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
					le(e) ? /* @__PURE__ */ p("label", {
						className: "ab-note",
						children: [e.options.length ? "その他・補足（1 行）" : "答え（1 行）", /* @__PURE__ */ f("input", {
							type: "text",
							value: m.note,
							maxLength: 2e3,
							onChange: (t) => h(de(e, m, t.target.value))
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
						onClick: () => h(ce),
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
function he({ project: e, board: t, again: r = 0 }) {
	let [i, s] = u(null), [c, m] = u(null), [h, g] = u(null), [v, y] = u(null), [b, x] = u(null), [S, C] = u(null), w = l(0), T = l(0), E = l(null), D = a(async () => {
		let n = ++w.current;
		y(null);
		try {
			let r = await t.files(e);
			if (n !== w.current) return;
			s(r), m((e) => e && r.some((t) => t.path === e) ? e : (r.find((e) => e.unanswered > 0) ?? r[0])?.path ?? null);
		} catch (e) {
			if (n !== w.current) return;
			let t = _(e);
			s([]), m(null), y(t.code === "not_found" ? "このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。" : t.message);
		}
	}, [t, e]), O = a(async (n) => {
		let r = ++T.current;
		try {
			let i = await t.file(e, n);
			r === T.current && E.current === n && g(i);
		} catch (e) {
			r === T.current && E.current === n && y(_(e).message);
		}
	}, [t, e]);
	o(() => {
		s(null), g(null), m(null), D();
	}, [D]), o(() => {
		E.current = c, g(null), C(null), c && O(c);
	}, [c, O]);
	let k = () => {
		D(), c && O(c);
	}, A = l(!0);
	o(() => {
		A.current ? A.current = !1 : k();
	}, [r]);
	let j = async (n, r) => {
		if (h) {
			x(n), C(null);
			try {
				let i = await t.answer(e, h, n, r);
				E.current === i.path && (T.current += 1, g(i)), s((e) => e?.map((e) => e.path === i.path ? {
					...e,
					total: i.total,
					unanswered: i.unanswered
				} : e) ?? e);
			} catch (e) {
				let t = _(e);
				E.current === h.path && C({
					id: n,
					message: t.message
				}), t.status === 409 && O(h.path);
			} finally {
				x(null);
			}
		}
	}, M = (i ?? []).reduce((e, t) => e + t.unanswered, 0);
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ p("div", {
			className: "ab-bar",
			children: [/* @__PURE__ */ f("span", {
				className: "ab-grow",
				role: "status",
				children: i === null ? "読み込んでいます…" : `未回答 ${M} 件`
			}), /* @__PURE__ */ f(n, {
				onClick: k,
				children: "更新"
			})]
		}),
		v ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			"data-tone": "error",
			role: "alert",
			children: v
		}) : null,
		i !== null && i.length === 0 && !v ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			children: "質問ファイルはまだありません。AI-DLC が質問を書くと、ここに並びます。"
		}) : null,
		i && i.length > 0 ? /* @__PURE__ */ p("div", {
			className: "ab-layout",
			children: [/* @__PURE__ */ f("nav", {
				className: "ab-files",
				"aria-label": "質問ファイル",
				children: i.map((e, t) => /* @__PURE__ */ f(ge, {
					entry: e,
					heading: t === 0 || i[t - 1].intent !== e.intent,
					current: e.path === c,
					onOpen: m
				}, e.path))
			}), /* @__PURE__ */ p("div", {
				className: "ab-cards",
				children: [
					h === null ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "読み込んでいます…"
					}) : null,
					h && h.items.length === 0 ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "このファイルに質問はありません。"
					}) : null,
					h?.items.map((e) => /* @__PURE__ */ f(me, {
						item: e,
						busy: b === e.id,
						error: S?.id === e.id ? S.message : null,
						onSave: j
					}, e.id))
				]
			})]
		}) : null
	] });
}
function ge({ entry: e, heading: n, current: r, onOpen: i }) {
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
var _e = {
	claude: "Claude Code",
	codex: "Codex CLI",
	copilot: "GitHub Copilot",
	cursor: "Cursor",
	kiro: "Kiro CLI（v2）",
	"kiro-ide": "Kiro（Kiro IDE、Kiro CLI v3）",
	opencode: "opencode"
};
function J(e) {
	return _e[e] ?? e;
}
var ve = [
	["create", "新しく作る"],
	["merge", "今あるファイルに書き足す"],
	["update", "今あるファイルを書きかえる"],
	["remove", "消す"],
	["preserve", "今のまま残す"]
];
function ye({ project: e, board: t, state: r, onDone: i, onStale: a }) {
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
					children: J(e)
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
			d ? /* @__PURE__ */ f(be, { plan: d }) : null,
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
function be({ plan: e }) {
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
			/* @__PURE__ */ p("p", { children: [J(e.harness), " 用の AI-DLC を、このプロジェクトのフォルダに入れます。まだ何も書いていません。"] }),
			t ? /* @__PURE__ */ f("dl", {
				className: "ab-facts",
				children: ve.filter(([e]) => t[e] > 0).map(([e, n]) => /* @__PURE__ */ p("div", {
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
function xe({ done: e }) {
	let { result: t, state: n } = e, r = t.message ? /* @__PURE__ */ p("span", {
		className: "ab-said",
		children: [" aidlc の答え: ", t.message]
	}) : null;
	return t.ok === !0 && n.installed === !0 ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("p", {
		className: "ab-ok",
		role: "status",
		children: [
			J(t.harness),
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
var Y = {
	scope: "スコープ",
	preset: "モデルの決まり"
}, Se = {
	scope: "flags",
	preset: "models"
}, X = {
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
function Ce({ project: e, board: t, state: r, onChanged: i }) {
	let a = s(), o = {
		scope: r.scope.value ?? "",
		preset: r.models.preset ?? ""
	}, [c, l] = u(o), [d, m] = u(!1), [h, g] = u(null), [v, y] = u(null), [b] = u(() => !o.scope && !o.preset), x = Object.keys(Y), S = Object.fromEntries(x.filter((e) => c[e] && c[e] !== o[e]).map((e) => [e, c[e]])), C = Object.keys(S).length > 0;
	return /* @__PURE__ */ p("details", {
		className: "ab-choices",
		open: b,
		children: [
			/* @__PURE__ */ f("summary", { children: "設定を変える" }),
			x.map((e) => /* @__PURE__ */ p("fieldset", { children: [/* @__PURE__ */ f("legend", { children: Y[e] }), r.choices[e].map((t) => /* @__PURE__ */ p("label", {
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
					X[e][t] ? /* @__PURE__ */ f("span", {
						className: "ab-choice-about",
						children: X[e][t]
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
			h?.map((e) => /* @__PURE__ */ f(we, {
				result: e,
				now: o[e.setting],
				unread: r.problems.includes(Se[e.setting])
			}, e.setting))
		]
	});
}
function we({ result: e, now: t, unread: n }) {
	let r = Y[e.setting];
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
var Te = {
	not_a_directory: "このプロジェクトのフォルダが見つかりません。",
	sensitive_path: "このフォルダではチャットを開けません。",
	workspace_overlaps_data_home: "このフォルダではチャットを開けません。"
};
function Ee({ project: e, chats: t, onBegun: r }) {
	let i = s(), [a, o] = u(""), [c, l] = u(!1), [d, m] = u(null), [h, g] = u(null), v = a.trim() !== "" && !c;
	return /* @__PURE__ */ p("form", {
		className: "ab-start",
		"aria-label": "作りたいものから始める",
		onSubmit: async (n) => {
			if (n.preventDefault(), v) {
				l(!0), m(null), g(null);
				try {
					let n = await t.begin(e, a);
					g(n), n.how === "sent" && o(""), (n.how === "sent" || n.how === "unsure") && r?.(n.key);
				} catch (e) {
					let t = _(e);
					m(Te[t.code] ?? t.message);
				} finally {
					l(!1);
				}
			}
		},
		children: [
			/* @__PURE__ */ f("label", {
				htmlFor: i,
				children: "作りたいもの"
			}),
			/* @__PURE__ */ f("textarea", {
				id: i,
				rows: 3,
				maxLength: C,
				value: a,
				placeholder: "例: 社内の備品を予約できる小さな Web アプリ",
				onChange: (e) => o(e.target.value)
			}),
			/* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: [/* @__PURE__ */ f(n, {
					primary: !0,
					type: "submit",
					busy: c,
					disabled: a.trim() === "",
					children: "AI-DLC を始める"
				}), /* @__PURE__ */ f("span", {
					className: "ab-muted",
					children: "このプロジェクトの新しいチャットに送ります。「質問には、質問ファイルに書いて答える」と添えます。質問には、この画面の「質問」で答えます。"
				})]
			}),
			d ? /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: ["チャットを開けませんでした。", d]
			}) : null,
			h?.how === "sent" ? /* @__PURE__ */ f("p", {
				className: "ab-notice",
				role: "status",
				children: "始めました。AI-DLC の動きは「対話」に出ます。質問ができたら「質問」で答えます。"
			}) : null,
			h?.how === "unsure" ? /* @__PURE__ */ f("p", {
				className: "ab-warn",
				role: "alert",
				children: "文が届いたか確かめられませんでした。「対話」で確かめてください。届いていれば、もう一度送らないでください。"
			}) : null,
			h?.how === "unsent" ? /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: [
					"チャットに文を送れませんでした。",
					h.reason ? `${h.reason} ` : "",
					"空のチャットが 1 つ残りました。もう一度押すと、新しいチャットで送ります。"
				]
			}) : null,
			h?.how === "draft" ? /* @__PURE__ */ f("p", {
				className: "ab-warn",
				role: "alert",
				children: "チャットのフォルダが、このプロジェクトと同じか確かめられませんでした。文は送っていません。チャットのフォルダを見てから、送ってください。"
			}) : null
		]
	});
}
// src/SetupPanel.tsx
function De({ project: e, board: t, chats: n, onBegun: r }) {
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
	}) : /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p(Me, {
		state: i,
		children: [
			i && l ? /* @__PURE__ */ f(xe, { done: l }) : null,
			i?.installed ? /* @__PURE__ */ f(Ce, {
				project: e,
				board: t,
				state: i,
				onChanged: a
			}) : null,
			i?.installed === !1 && i.cli.found ? /* @__PURE__ */ f(ye, {
				project: e,
				board: t,
				state: i,
				onDone: (e) => {
					m(e), e && a(e.state);
				},
				onStale: () => g((e) => e + 1)
			}) : null
		]
	}), i?.installed && n ? /* @__PURE__ */ f(Ee, {
		project: e,
		chats: n,
		onBegun: r
	}) : null] });
}
var Oe = {
	deciding: "決める",
	reviewing: "レビューする",
	"writing-up": "まとめる"
}, ke = {
	project: "チームの設定",
	local: "自分だけの設定",
	global: "この機械の設定"
}, Ae = {
	version: "ツールの版",
	flags: "スコープ",
	models: "モデルの決まり"
}, Z = "読めませんでした", je = "決めていません";
function Me({ state: e, children: n }) {
	if (e === null) return /* @__PURE__ */ f("section", {
		className: "ab-setup",
		"aria-label": "AI-DLC のセットアップ",
		children: /* @__PURE__ */ f("p", {
			className: "ab-muted",
			children: "セットアップの状態を読んでいます…"
		})
	});
	let r = (t) => e.problems.includes(t), i = ke[e.scope.source], a = e.scope.value ? `${e.scope.value}${i ? `（${i}）` : ""}` : je;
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
						children: [/* @__PURE__ */ f("dt", { children: "スコープ" }), /* @__PURE__ */ f("dd", { children: r("flags") ? Z : a })]
					}), /* @__PURE__ */ p("div", {
						className: "ab-fact",
						children: [/* @__PURE__ */ f("dt", { children: "モデルの決まり" }), /* @__PURE__ */ f("dd", { children: r("models") ? Z : e.models.preset ?? je })]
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
				children: [e.installed === null ? "このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。" : null, e.problems.length > 0 ? `aidlc から読めなかったもの: ${e.problems.map((e) => Ae[e] ?? e).join("、")}。` : null]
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
					/* @__PURE__ */ f("td", { children: Oe[e.group] ?? e.group }),
					/* @__PURE__ */ f("td", { children: e.model === "inherit" ? "チャットと同じ" : e.model }),
					/* @__PURE__ */ f("td", { children: e.effort })
				] }, e.agent)) })]
			})] }) : null,
			n
		]
	});
}
// src/styles.ts
var Ne = "\n.ab-page { padding: 0 24px 32px; overflow-y: auto; flex: 1; min-height: 0; color: var(--text); }\n.ab-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 16px; }\n.ab-path { font-family: var(--mono, monospace); font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-grow { flex: 1; min-width: 0; }\n.ab-muted { color: var(--muted); font-size: 13px; }\n.ab-notice { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; margin: 0 0 12px; font-size: 13px; background: var(--bg-elevated); color: var(--text); }\n.ab-notice[data-tone=\"error\"] { border-color: var(--danger); }\n.ab-layout { display: grid; grid-template-columns: minmax(200px, 280px) minmax(0, 1fr); gap: 20px; align-items: start; }\n@media (max-width: 760px) { .ab-layout { grid-template-columns: minmax(0, 1fr); } }\n.ab-files { display: flex; flex-direction: column; gap: 2px; }\n.ab-group { font-size: 11px; color: var(--muted); margin: 12px 0 4px; overflow-wrap: anywhere; }\n.ab-group:first-child { margin-top: 0; }\n.ab-file { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 7px 10px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }\n.ab-file:hover { background: var(--bg-hover); color: var(--text); }\n.ab-file[aria-current=\"true\"] { background: var(--accent-subtle); color: var(--text-strong); border-color: var(--border); }\n.ab-file-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }\n.ab-file-sub { display: block; font-size: 11px; color: var(--muted); }\n.ab-cards { display: flex; flex-direction: column; gap: 14px; min-width: 0; }\n.ab-card { border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; background: var(--card); color: var(--card-fg, var(--text)); min-width: 0; }\n.ab-card[data-open=\"true\"] { border-color: var(--accent); }\n.ab-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-bottom: 6px; }\n.ab-id { font-family: var(--mono, monospace); font-size: 12px; color: var(--muted); }\n.ab-title { font-size: 15px; font-weight: 600; margin: 0 0 8px; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }\n.ab-context { font-size: 13px; margin-bottom: 10px; overflow-wrap: anywhere; }\n.ab-options { border: 0; padding: 0; margin: 0; min-width: 0; display: flex; flex-direction: column; gap: 6px; }\n.ab-option { display: grid; grid-template-columns: auto auto minmax(0, 1fr); gap: 4px 8px; align-items: baseline; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer; background: var(--bg-elevated); color: var(--text); }\n.ab-option:hover { background: var(--bg-hover); color: var(--text); }\n.ab-option[data-picked=\"true\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-key { font-family: var(--mono, monospace); font-size: 12px; font-weight: 600; color: var(--muted); }\n.ab-text { font-size: 14px; overflow-wrap: anywhere; }\n.ab-detail { grid-column: 3; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-note { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; font-size: 12px; color: var(--muted); }\n.ab-note input { width: 100%; box-sizing: border-box; padding: 7px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; }\n.ab-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }\n.ab-answer { font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; padding: 8px 10px; border-radius: 8px; background: var(--bg-elevated); color: var(--text); }\n.ab-warn { color: var(--danger); font-size: 13px; }\n.ab-setup { border: 1px solid var(--border); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; background: var(--card); color: var(--card-fg, var(--text)); }\n.ab-facts { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0; }\n.ab-fact { display: flex; align-items: baseline; gap: 8px; margin: 0; }\n.ab-fact dt { font-size: 12px; color: var(--muted); }\n.ab-fact dd { margin: 0; font-size: 14px; }\n.ab-setup p { margin: 8px 0 0; font-size: 13px; }\n.ab-setup details { margin-top: 8px; font-size: 13px; }\n.ab-setup summary { cursor: pointer; color: var(--muted); }\n.ab-table { border-collapse: collapse; margin-top: 8px; font-size: 13px; }\n.ab-table th, .ab-table td { text-align: left; padding: 4px 16px 4px 0; border-bottom: 1px solid var(--border); }\n.ab-table th { font-weight: 500; color: var(--muted); font-size: 12px; }\n.ab-choices fieldset { border: 0; padding: 0; margin: 12px 0 0; min-width: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 6px; }\n.ab-choices legend { padding: 0; margin-bottom: 6px; font-size: 12px; color: var(--muted); }\n.ab-choice { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 8px; align-items: baseline; padding: 6px 10px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer; background: var(--bg-elevated); color: var(--text); }\n.ab-choice:hover { background: var(--bg-hover); color: var(--text); }\n.ab-choice[data-picked=\"true\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-choice-name { font-family: var(--mono, monospace); font-size: 13px; }\n.ab-choice-about { grid-column: 2; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-ok { color: var(--ok, var(--text)); font-size: 13px; }\n.ab-install { margin-top: 4px; }\n.ab-plan { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; margin-top: 12px; background: var(--bg-elevated); color: var(--text); }\n.ab-plan > :first-child { margin-top: 0; }\n.ab-plan .ab-facts { margin-top: 8px; }\n.ab-paths { margin: 6px 0 0; padding-left: 20px; font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }\n.ab-said { font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }\n.ab-start { border: 1px solid var(--border); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; background: var(--card); color: var(--card-fg, var(--text)); display: flex; flex-direction: column; gap: 6px; }\n.ab-start label { font-size: 12px; color: var(--muted); }\n.ab-start textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; resize: vertical; }\n.ab-start .ab-foot { margin-top: 4px; }\n.ab-start p { margin: 4px 0 0; }\n.ab-progress { border: 1px solid var(--border); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; background: var(--card); color: var(--card-fg, var(--text)); }\n.ab-progress p { margin: 8px 0 0; font-size: 13px; }\n.ab-progress-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }\n.ab-progress-title { flex: 1; min-width: 0; margin: 0; font-size: 15px; font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }\n.ab-progress select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }\n.ab-progress progress { width: 160px; max-width: 100%; height: 8px; vertical-align: middle; accent-color: var(--accent); }\n.ab-steps { list-style: none; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px 24px; padding: 12px 0 2px; margin: 12px 0 0; border-top: 1px solid var(--border); font-size: 13px; }\n.ab-steps-phase { display: flex; flex-direction: column; gap: 8px; min-width: 0; }\n.ab-steps-head { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }\n.ab-steps-phase[aria-current=\"step\"] > .ab-steps-head { font-weight: 600; color: var(--text-strong, var(--text)); }\n.ab-steps-track { list-style: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 0; padding: 0; margin: 0; }\n.ab-step { display: flex; align-items: center; min-width: 0; min-height: 32px; }\n.ab-step + .ab-step::before { content: \"\"; flex: none; width: 12px; height: 2px; background: var(--border); background: color-mix(in srgb, var(--muted) 45%, transparent); }\n.ab-step[data-step=\"done\"] + .ab-step::before { background: var(--ok, var(--accent)); }\n.ab-step-dot { box-sizing: border-box; flex: none; width: 22px; height: 22px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; border: 1.5px solid var(--border); border-color: color-mix(in srgb, var(--muted) 55%, transparent); background: var(--card); color: var(--muted); font-size: 11px; font-weight: 500; line-height: 1; font-variant-numeric: tabular-nums; }\n.ab-step[data-step=\"done\"] .ab-step-dot { border-color: var(--ok, var(--accent)); color: var(--ok, var(--text)); }\n.ab-step-now { display: inline-flex; align-items: center; gap: 6px; min-width: 0; padding: 3px 10px 3px 3px; border: 1.5px solid var(--accent); border-radius: 999px; background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-weight: 600; overflow-wrap: anywhere; }\n.ab-step-now .ab-step-dot { border-color: var(--accent); color: var(--card-fg, var(--text)); }\n[data-next] { margin-left: 6px; color: var(--muted); }\n.ab-progress details { margin-top: 10px; font-size: 13px; }\n.ab-progress summary { cursor: pointer; color: var(--muted); }\n.ab-stages h4 { margin: 12px 0 4px; font-size: 12px; font-weight: 500; color: var(--muted); }\n.ab-stages ul { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 2px 12px; }\n.ab-stage { display: flex; align-items: baseline; gap: 8px; padding: 4px 8px; border: 1px solid transparent; border-radius: 8px; }\n.ab-stage[aria-current=\"step\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-stage-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }\n.ab-stage[data-kind=\"left\"] .ab-stage-name, .ab-stage[data-kind=\"skipped\"] .ab-stage-name { color: var(--muted); }\n.ab-stage-slug { font-family: var(--mono, monospace); font-size: 11px; color: var(--muted); }\n.ab-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--border); margin-bottom: 16px; }\n.ab-tab { padding: 8px 14px; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; background: transparent; color: var(--muted); font: inherit; font-size: 14px; cursor: pointer; }\n.ab-tab:hover { color: var(--text); }\n.ab-tab[aria-selected=\"true\"] { color: var(--text-strong, var(--text)); border-bottom-color: var(--accent); }\n.ab-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); }\n.ab-bar select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }\n.ab-subgroup { font-size: 12px; font-weight: 600; color: var(--text); margin: 8px 0 2px; overflow-wrap: anywhere; }\n.ab-doc { min-height: 96px; overflow-wrap: anywhere; }\n.ab-doc-head { margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid var(--border); font-size: 13px; }\n.ab-doc-head p { margin: 0 0 4px; }\n.ab-chat { height: min(70vh, 640px); min-height: 360px; display: flex; flex-direction: column; }\n.ab-chat > * { flex: 1 1 auto; min-height: 0; }\n.ab-approvals { margin-bottom: 16px; }\n.ab-approvals .ab-progress-head { margin-bottom: 10px; }\n.ab-reply { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--border); }\n.ab-reply > :first-child { margin-top: 0; }\n.ab-reply select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }\n.ab-reply textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; resize: vertical; }\n.ab-card > .ab-ok, .ab-card > .ab-warn, .ab-card > .ab-muted { margin: 10px 0 0; }\n.ab-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }\n", Pe = "aidlc-board:project", Q = [
	["questions", "質問"],
	["documents", "文書"],
	["chat", "対話"]
];
function $(t) {
	return e[t];
}
function Fe() {
	try {
		return window.localStorage.getItem(Pe) ?? "";
	} catch {
		return "";
	}
}
function Ie() {
	let t = e.useAppApi(), r = c(() => h(t), [t]), [a, o] = u(Fe), [s, m] = u(!1), [g, _] = u(""), v = l(null), [y, b] = u("questions"), [x, S] = u(["questions"]), C = l(null), w = (e) => {
		b(e), S((t) => t.includes(e) ? t : [...t, e]);
	}, T = (e) => {
		let t = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (!t) return;
		e.preventDefault();
		let n = Q[(Q.findIndex(([e]) => e === y) + t + Q.length) % Q.length][0];
		w(n), C.current?.querySelector(`#ab-tab-${n}`)?.focus();
	}, E = $("useChatLauncher")?.().openChat, D = $("useHostSessions")?.(), O = l(D);
	O.current = D;
	let k = D?.can.send === !0, j = c(() => k ? (e, t) => O.current.send(e, t) : void 0, [k]), M = c(() => E ? A(t, E, j) : null, [
		t,
		E,
		j
	]), [N, P] = u(0), [F, I] = u(null), L = (e) => {
		I({ key: e }), w("chat");
	}, z = ($("APP_SDK_LEVEL") ?? 0) >= 7 ? $("ProjectPicker") : void 0, B = $("ChatEmbed"), H = (e) => {
		o(e), m(!1), I(null);
		try {
			window.localStorage.setItem(Pe, e);
		} catch {}
	};
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ f("style", { children: Ne }),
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
					children: a || "プロジェクトを選んでください"
				}), z ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f(n, {
					ref: v,
					onClick: () => m(!0),
					children: "プロジェクトを選ぶ"
				}), /* @__PURE__ */ f(z, {
					open: s,
					onOpenChange: m,
					anchorRef: v,
					startPath: a,
					onSelect: H
				})] }) : /* @__PURE__ */ p("form", {
					className: "ab-bar",
					onSubmit: (e) => {
						e.preventDefault(), g.trim() && H(g.trim());
					},
					children: [/* @__PURE__ */ p("label", {
						className: "ab-note",
						children: ["プロジェクトのフォルダ（絶対パス）", /* @__PURE__ */ f("input", {
							type: "text",
							value: g,
							onChange: (e) => _(e.target.value)
						})]
					}), /* @__PURE__ */ f(n, {
						type: "submit",
						children: "開く"
					})]
				})]
			}), a ? /* @__PURE__ */ p(d, { children: [
				/* @__PURE__ */ f(De, {
					project: a,
					board: r,
					chats: M,
					onBegun: L
				}, `setup:${a}`),
				/* @__PURE__ */ f(oe, {
					project: a,
					board: r,
					again: N
				}, `progress:${a}`),
				/* @__PURE__ */ f(R, {
					project: a,
					board: r,
					chats: M,
					send: j,
					again: N,
					onDocuments: () => w("documents"),
					onAnswered: L
				}, `approvals:${a}`),
				/* @__PURE__ */ f("div", {
					className: "ab-tabs",
					role: "tablist",
					"aria-label": "見るもの",
					ref: C,
					onKeyDown: T,
					children: Q.map(([e, t]) => /* @__PURE__ */ f("button", {
						type: "button",
						role: "tab",
						id: `ab-tab-${e}`,
						className: "ab-tab",
						"aria-selected": y === e,
						"aria-controls": `ab-panel-${e}`,
						tabIndex: y === e ? 0 : -1,
						onClick: () => w(e),
						children: t
					}, e))
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ab-panel-questions",
					"aria-labelledby": "ab-tab-questions",
					hidden: y !== "questions",
					children: /* @__PURE__ */ f(he, {
						project: a,
						board: r,
						again: N
					}, a)
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ab-panel-documents",
					"aria-labelledby": "ab-tab-documents",
					hidden: y !== "documents",
					children: x.includes("documents") ? /* @__PURE__ */ f(te, {
						project: a,
						board: r
					}, `documents:${a}`) : null
				}),
				/* @__PURE__ */ f("div", {
					role: "tabpanel",
					id: "ab-panel-chat",
					"aria-labelledby": "ab-tab-chat",
					hidden: y !== "chat",
					children: x.includes("chat") ? /* @__PURE__ */ f(V, {
						project: a,
						chats: M,
						Embed: B,
						shown: y === "chat",
						sent: F,
						onTurnEnd: () => P((e) => e + 1)
					}, `chat:${a}`) : null
				})
			] }) : null]
		})
	] });
}
export { Ie as default };
