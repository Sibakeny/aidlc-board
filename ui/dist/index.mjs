import * as e from "@kirocrew/app-sdk";
import { Badge as t, Btn as n, MarkdownRenderer as r, PageHeader as i } from "@kirocrew/app-sdk/ui";
import { useCallback as a, useEffect as o, useId as s, useLayoutEffect as c, useMemo as l, useRef as u, useState as d } from "react";
import { Fragment as f, jsx as p, jsxs as m } from "react/jsx-runtime";
// src/api.ts
var h = "/apps/aidlc-board/api";
function g(e) {
	let t = (e) => new URLSearchParams(e).toString();
	return {
		async files(n) {
			return (await e.get(`${h}/questions?${t({ project: n })}`)).files;
		},
		file(n, r) {
			return e.get(`${h}/questions/file?${t({
				project: n,
				path: r
			})}`);
		},
		answer(t, n, r, i) {
			return e.post(`${h}/questions/answer`, {
				project: t,
				path: n.path,
				version: n.version,
				id: r,
				selected: i.selected,
				note: i.note.trim()
			});
		},
		async progress(n) {
			let r = await e.get(`${h}/progress?${t({ project: n })}`);
			return Array.isArray(r?.records) ? r.records : [];
		},
		async approvals(n) {
			let r = await e.get(`${h}/approvals?${t({ project: n })}`);
			return {
				work: r.work ?? null,
				way: r.way ?? null,
				approvals: Array.isArray(r.approvals) ? r.approvals : []
			};
		},
		documents(n, r) {
			return e.get(`${h}/documents?${t(r ? {
				project: n,
				space: r.space,
				intent: r.intent
			} : { project: n })}`);
		},
		document(n, r) {
			return e.get(`${h}/documents/file?${t({
				project: n,
				path: r
			})}`);
		},
		setup(n) {
			return e.get(`${h}/setup?${t({ project: n })}`);
		},
		choose(t, n) {
			return e.post(`${h}/setup/choices`, {
				project: t,
				...n
			});
		},
		plan(n, r) {
			return e.get(`${h}/setup/plan?${t({
				project: n,
				harness: r
			})}`);
		},
		install(t, n) {
			return e.post(`${h}/setup/install`, {
				project: t,
				harness: n
			});
		}
	};
}
var _ = {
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
	inside_records: "このフォルダは、AI-DLC が記録を置く aidlc フォルダの中です。その上にある、プロジェクトのフォルダを選んでください。",
	no_tool: "この機械に AI-DLC のツール（aidlc）がありません。",
	already_set_up: "このプロジェクトには、もう AI-DLC が入っています。",
	state_unread: "このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。",
	no_plan: "書きこむ内容を、もう一度見てください。"
};
function v(e) {
	let t = typeof e?.status == "number" ? e.status : 0, n = "", r = "";
	try {
		let t = JSON.parse(String(e?.body ?? "")), i = (e) => typeof e == "string" ? e : "";
		n = i(t.code) || i(t.error), r = i(t.code) ? i(t.error) : i(t.message);
	} catch {}
	let i = _[n] ?? (r ? `できませんでした（${r}）` : "通信に失敗しました。もう一度試してください。");
	return {
		status: t,
		code: n,
		message: i
	};
}
// src/words.ts
var y = {
	initialization: "準備",
	ideation: "構想",
	inception: "要件と設計",
	construction: "作る",
	operation: "運用"
}, b = {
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
}, x = (e) => b[e] ?? e, S = (e) => y[e] ?? e, C = 4e3, w = "質問には、質問ファイルに直接書いて答えます（I'll edit the file）。", T = "質問ファイルに答えを書きました。ファイルの答えを読んで、続けてください（done）。", E = {
	label: "続きを頼む",
	words: "AI-DLC の続きをお願いします。",
	wordsNeeded: !1,
	where: "送り先は、この作業で AI-DLC を動かしていたチャットにしてください。",
	elsewhere: {
		before: "新しいチャットで続けるときは、そこで「",
		typed: "/aidlc --resume",
		after: "」と打ちます。"
	}
}, D = [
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
], O = "Looks correct", k = "Request changes", A = (e, t) => e.trim().replace(/’/g, "'").toLowerCase() === t.toLowerCase();
function j(e, t = "") {
	let n = x(e);
	return `「${n === e ? e : `${n}（${e}）`}」${t ? `（ユニット ${t}）` : ""}`;
}
function M(e) {
	return `どのユニットの、どの段階を、どう直すかを書き足してください。書けば、そこからやり直します。書かなければ、「${x(e)}」の直しになります。「文書を読む」で開いた文書の下で頼むと、ユニットと段階が文に入ります。`;
}
function N(e) {
	return `承認も直しの頼みも、この ${e.length} つの段階にまとめて効きます: ${e.map((e) => `「${x(e)}」`).join("")}`;
}
function P(e) {
	return e.together && e.together.length > 1 ? e.together : [];
}
function F(e) {
	switch (e.kind) {
		case "gate": return `gate:${e.stage}:${e.unit}`;
		case "plan": return `plan:${e.stage}:${e.units.join(",")}`;
		case "ask": return `ask:${e.stage}:${e.unit}:${e.type}:${e.asked}`;
		case "answers": return `answers:${e.stage}:${e.unit}`;
		case "chat": return `chat:${e.type}:${e.stage}`;
	}
}
function I(e) {
	return e === "file" ? T : `${w}${T}`;
}
function L(e) {
	return e.length > 0 && e.every((e) => /^[A-Za-z0-9]$/.test(e.trim()));
}
function R(e) {
	let t = e.trim().split("\n")[0].trim();
	return t.length > 60 ? `${t.slice(0, 60)}…` : t;
}
function z(e, t) {
	if (e.type === "answer-mode") {
		let t = D.filter((t) => e.choices.some((e) => A(e, t.choice))).map((e) => ({
			label: e.label,
			words: `質問への答え方: ${e.choice}（${e.means}）。`,
			wordsNeeded: !1
		})), n = e.choices.filter((e) => !D.some((t) => A(e, t.choice)));
		return [...t, ...n.map((e) => ({
			label: e,
			words: `質問への答え方: ${e}`,
			wordsNeeded: !1
		}))];
	}
	if (e.type === "summary-confirmation") {
		let t = `${j(e.stage, e.unit)}の答えのまとめ`;
		return e.choices.map((e) => A(e, O) ? {
			label: "この答えで作る",
			words: `${t}: ${O}（この内容で作ってください）。`,
			wordsNeeded: !1
		} : A(e, k) ? {
			label: "答えを直してもらう",
			words: `${t}: ${k}（直してほしいところ）:\n\n`,
			wordsNeeded: !0
		} : {
			label: e,
			words: `${t}: ${e}`,
			wordsNeeded: !1
		});
	}
	let n = e.question.trim() ? `「${R(e.question)}」への答え` : `${j(e.stage)}の問いへの答え`, r = {
		label: "自分の言葉で答える",
		words: `${n}:\n\n`,
		wordsNeeded: !0,
		hint: "答えを、文に書き足してください。"
	};
	return L(e.choices) ? [{
		label: "「質問」に書いた答えを使ってもらう",
		words: I(t),
		wordsNeeded: !1
	}, r] : [...e.choices.map((e) => ({
		label: e,
		words: `${n}: ${e}`,
		wordsNeeded: !1
	})), r];
}
function B(e, t = null) {
	switch (e.kind) {
		case "gate": {
			let t = P(e).length > 0, n = t ? P(e).map((e) => j(e)).join("、") : j(e.stage, e.unit);
			return [{
				label: "承認する",
				words: `${n}を${t ? "まとめて" : ""}承認します（Approve）。`,
				wordsNeeded: !1
			}, {
				label: "直しを頼む",
				words: `${n}に直しをお願いします（Request Changes）。\n\n`,
				wordsNeeded: !0,
				...t ? { hint: M(e.stage) } : {}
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
		case "ask": return z(e, t);
		case "answers": return e.open > 0 ? [] : [{
			label: "答え終えたと伝える",
			words: I(t),
			wordsNeeded: !1
		}];
		case "chat": return [];
	}
}
function V(e) {
	switch (e.kind) {
		case "gate": return P(e).length > 0 ? `「${x(e.stage)}」など ${P(e).length} つの段階の承認` : `「${x(e.stage)}」の承認`;
		case "plan": return "コードの計画の承認";
		case "ask": return e.type === "answer-mode" ? "質問への答え方" : e.type === "summary-confirmation" ? `「${x(e.stage)}」の答えの確認` : "AI-DLC からの問い";
		case "answers": return e.open > 0 ? `「${x(e.stage)}」の質問` : `「${x(e.stage)}」の質問に答え終えた`;
		case "chat": return "チャットでの確認";
	}
}
function H(e, t) {
	return e.trim() !== t.words.trim();
}
function U(e) {
	return e === "dispatched" || e === "queued" ? "sent" : e === "refused" ? "refused" : e === "transport-error" ? "failed" : "unsure";
}
// src/chats.ts
var ee = 4e3, W = "aidlc-board:chat:", G = "aidlc-board:started:", te = (e) => e.title || "無題のチャット", ne = /^[a-z][a-z0-9-]{0,39}$/;
function K(e) {
	return typeof e == "string" && ne.test(e) ? e : null;
}
function q(e, t) {
	let n = K(t);
	return `AI-DLC を始めてください。${n ? `スコープは「${n}」で進めてください。` : ""}${w}\n\n作りたいもの:\n\n${e.trim()}`;
}
var J = "AI-DLC で、このプロジェクトの今の作業の続きをお願いします。新しい作業ではありません（--resume）。";
function Y(e) {
	return e.replace(/[\\/]+$/, "") || e;
}
function X(e) {
	for (let t of [e.last_activity_ts, e.created]) {
		let e = typeof t == "number" ? t : typeof t == "string" && t ? Number(t) || Date.parse(t) : 0;
		if (Number.isFinite(e) && e > 0) return e < 1e11 ? e * 1e3 : e;
	}
	return 0;
}
function re(e, t, n) {
	let r = (e, t, n) => {
		try {
			window.localStorage.setItem(e + Y(t), n);
		} catch {}
	}, i = (e, t) => {
		try {
			return window.localStorage.getItem(e + Y(t));
		} catch {
			return null;
		}
	}, a = async (r, i, a) => {
		let o = await e.post("/api/chat/slots", { project: r });
		if (typeof o?.key != "string" || !o.key) throw Error("the dashboard did not open a chat");
		let s = o.key;
		if (typeof o.project != "string" || Y(o.project) !== Y(r)) return t({
			slotKey: s,
			message: i,
			autoSend: !1
		}), {
			key: s,
			how: "draft"
		};
		if (!n) return a(s), t({
			slotKey: s,
			message: i
		}), {
			key: s,
			how: "opened"
		};
		let c, l;
		try {
			let e = await n(s, i);
			c = U(e.status), l = e.reason;
		} catch {
			c = "unsure";
		}
		return c === "sent" || c === "unsure" ? (a(s), {
			key: s,
			how: c
		}) : {
			key: s,
			how: "unsent",
			...l ? { reason: l } : {}
		};
	};
	return {
		begin(e, t, n, i = null) {
			return a(e, q(t, n), (t) => {
				r(W, e, t), r(G, e, i === null ? "" : JSON.stringify({
					key: t,
					works: i
				}));
			});
		},
		resume(e) {
			return a(e, J, (t) => r(W, e, t));
		},
		started(e) {
			try {
				let { key: t, works: n } = JSON.parse(i(G, e) || "null") ?? {};
				return typeof t == "string" && t && Number.isInteger(n) ? {
					key: t,
					works: n
				} : null;
			} catch {
				return null;
			}
		},
		async list(t) {
			let n = await e.get("/api/chat/slots");
			if (!Array.isArray(n)) throw Error("the dashboard gave no list of chats");
			return n.filter((e) => typeof e == "object" && !!e && typeof e.key == "string" && e.key !== "" && typeof e.project == "string" && Y(e.project) === Y(t)).map((e, t) => ({
				row: e,
				index: t,
				time: X(e)
			})).sort((e, t) => t.time - e.time || e.index - t.index).map(({ row: e }) => ({
				key: e.key,
				title: typeof e.title == "string" ? e.title : "",
				running: e.running === !0,
				elsewhere: e.needs_full_chat === !0
			}));
		},
		begun(e) {
			return i(W, e);
		},
		answered(e, t) {
			r(W, e, t);
		},
		open(e) {
			t({ slotKey: e });
		}
	};
}
// src/ReplyBox.tsx
var ie = 280;
function ae(e, t, n) {
	let r = (t) => t !== null && e.some((e) => e.key === t) ? t : null;
	return r(t) ?? r(n) ?? e[0]?.key ?? null;
}
function Z({ project: e, chats: t, send: r, name: i, called: a, options: l, before: h, after: g, quiet: _ = !1, asksAgain: y = !0, resumed: b = "続きは「対話」に出ます。", sent: x, onAnswered: S }) {
	let w = s(), [T, E] = d(null), [D, O] = d(""), [k, A] = d(null), [j, M] = d(null), [N, P] = d(null), [F, I] = d(!1), L = u(!1), R = u(!0);
	o(() => () => {
		R.current = !1;
	}, []);
	let z = async (n) => {
		if (E(n), O(n.words), P(null), t && !L.current) {
			L.current = !0, I(!0);
			try {
				let n = await W();
				if (!R.current) return;
				A(n), M((r) => ae(n, r, t.begun(e)));
			} catch (e) {
				R.current && P({
					tone: "error",
					text: `チャットの一覧を読めませんでした。${v(e).message}`
				});
			} finally {
				L.current = !1, R.current && I(!1);
			}
		}
	}, B = u(null);
	c(() => {
		let e = B.current;
		e && (e.style.height = "auto", e.scrollHeight > e.clientHeight && (e.style.height = `${Math.min(e.scrollHeight + 2, ie)}px`));
	}, [D, k]);
	let V = u(null);
	o(() => {
		let e = B.current;
		e && T && V.current !== T && (V.current = T, e.setSelectionRange(e.value.length, e.value.length), e.scrollTop = e.scrollHeight);
	}, [T, k]);
	let ee = u(/* @__PURE__ */ new Set()), W = async () => (await t.list(e)).filter((e) => !ee.current.has(e.key)), G = T !== null && D.trim() !== "" && (!T.wordsNeeded || H(D, T)), ne = async (n) => {
		if (n.preventDefault(), t && r && G && !L.current) {
			L.current = !0, I(!0), P(null);
			try {
				let n = await W();
				if (!R.current) return;
				A(n);
				let i = n.find((e) => e.key === j);
				if (!i) {
					M(ae(n, null, t.begun(e))), P({
						tone: "error",
						text: "選んだチャットは、もうありません。送り先を確かめて、もう一度送ってください。"
					});
					return;
				}
				if (i.running) {
					P({
						tone: "error",
						text: "そのチャットは今動いています。止まってから、もう一度送ってください。"
					});
					return;
				}
				let a = await r(i.key, D.trim());
				if (!R.current) return;
				let o = U(a.status);
				o === "refused" ? P({
					tone: "error",
					text: `チャットが受け取りませんでした${a.reason ? `（${a.reason}）` : ""}。`
				}) : o === "failed" ? P({
					tone: "error",
					text: "送れませんでした。もう一度試してください。"
				}) : (t.answered(e, i.key), E(null), P(o === "sent" ? {
					tone: "ok",
					text: x
				} : {
					tone: "error",
					text: "送れたかどうかが分かりません。もう一度送る前に、「対話」でチャットを確かめてください。"
				}), S(i.key, o));
			} catch (e) {
				R.current && P({
					tone: "error",
					text: `送れませんでした。${v(e).message}`
				});
			} finally {
				L.current = !1, R.current && I(!1);
			}
		}
	}, K = async (n) => {
		if (n.preventDefault(), t && !L.current) {
			L.current = !0, I(!0), P(null);
			try {
				let n = await W();
				if (!R.current) return;
				if (n.length > 0) {
					A(n), M(ae(n, null, t.begun(e))), P({
						tone: "error",
						text: "このプロジェクトのチャットが見つかりました。送り先を確かめて、送ってください。"
					});
					return;
				}
				let r = await t.resume(e);
				if (r.how === "unsent" && ee.current.add(r.key), !R.current) return;
				if (r.how === "unsent") P({
					tone: "error",
					text: `新しいチャットに文を送れませんでした${r.reason ? `（${r.reason}）` : ""}。空のチャットが 1 つ残りました。もう一度押すと、別のチャットで送ります。`
				});
				else if (r.how === "draft") P({
					tone: "error",
					text: "チャットのフォルダが、このプロジェクトと同じか確かめられませんでした。文は送っていません。チャットのフォルダを見てから、送ってください。"
				});
				else {
					let e = r.how === "unsure" ? "unsure" : "sent";
					E(null), P(e === "sent" ? {
						tone: "ok",
						text: `新しいチャットで、続きを頼みました。${y ? "AI-DLC がもう一度聞いたら、ここから答えてください。" : b}`
					} : {
						tone: "error",
						text: "送れたかどうかが分かりません。「対話」で確かめてください。文が届いていなければ、そのチャットで「/aidlc --resume」と打ってください。"
					}), S(r.key, e);
				}
			} catch (e) {
				R.current && P({
					tone: "error",
					text: `新しいチャットを開けませんでした。${v(e).message}`
				});
			} finally {
				L.current = !1, R.current && I(!1);
			}
		}
	}, q = t !== null && r !== void 0, Y = k !== null && k.length === 0;
	return /* @__PURE__ */ m(f, { children: [
		/* @__PURE__ */ m("div", {
			className: "ab-foot",
			children: [
				h,
				q ? l.map((e, t) => /* @__PURE__ */ p(n, {
					primary: t === 0 && !_,
					"aria-pressed": T?.label === e.label,
					onClick: () => void z(e),
					children: e.label
				}, e.label)) : null,
				g
			]
		}),
		q ? null : /* @__PURE__ */ p("p", {
			className: "ab-muted",
			children: "この版の Kiro Crew では、ここから答えを送れません。AI-DLC を動かしているチャットで答えてください。"
		}),
		T && q ? /* @__PURE__ */ p("form", {
			className: "ab-reply",
			"aria-label": a ?? `${i}への答え`,
			onSubmit: (e) => void (Y ? K(e) : ne(e)),
			children: k === null ? F ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: "チャットを読んでいます…"
			}) : null : k.length === 0 ? /* @__PURE__ */ m(f, { children: [
				/* @__PURE__ */ m("p", { children: ["このプロジェクトのチャットがありません。先に新しいチャットを開いて、AI-DLC に作業の続きを頼みます。", y ? "答えは、まだ送りません。AI-DLC がそこでもう一度聞いたら、ここから答えてください。" : null] }),
				/* @__PURE__ */ m("p", {
					className: "ab-muted",
					children: [
						"あなたの文として送る文: 「",
						J,
						"」"
					]
				}),
				/* @__PURE__ */ m("div", {
					className: "ab-foot",
					children: [/* @__PURE__ */ p(n, {
						type: "submit",
						primary: !0,
						busy: F,
						children: "新しいチャットで続きを頼む"
					}), /* @__PURE__ */ p(n, {
						onClick: () => E(null),
						children: "やめる"
					})]
				})
			] }) : /* @__PURE__ */ m(f, { children: [
				k.length > 1 ? /* @__PURE__ */ m("label", {
					className: "ab-note",
					children: ["送り先のチャット", /* @__PURE__ */ p("select", {
						value: j ?? "",
						onChange: (e) => M(e.target.value),
						children: k.map((e) => /* @__PURE__ */ m("option", {
							value: e.key,
							children: [te(e), e.running ? "（進行中）" : ""]
						}, e.key))
					})]
				}) : /* @__PURE__ */ m("p", {
					className: "ab-muted",
					children: [
						"送り先のチャット: ",
						te(k[0]),
						k[0].running ? "（進行中）" : ""
					]
				}),
				k.length > 1 && T.where || T.elsewhere ? /* @__PURE__ */ m("p", {
					className: "ab-muted",
					children: [k.length > 1 ? T.where : null, T.elsewhere ? /* @__PURE__ */ m(f, { children: [
						T.elsewhere.before,
						/* @__PURE__ */ p("code", {
							className: "ab-typed",
							children: T.elsewhere.typed
						}),
						T.elsewhere.after
					] }) : null]
				}) : null,
				/* @__PURE__ */ m("label", {
					className: "ab-note",
					children: ["チャットへ送る文（あなたの文として送ります。書き足したり、書きかえたりできます）", /* @__PURE__ */ p("textarea", {
						ref: B,
						rows: 4,
						maxLength: C,
						value: D,
						"aria-describedby": T.wordsNeeded && !H(D, T) ? w : void 0,
						onChange: (e) => O(e.target.value)
					})]
				}),
				T.wordsNeeded && !H(D, T) ? /* @__PURE__ */ p("p", {
					className: "ab-muted",
					id: w,
					children: T.hint ?? "何を直してほしいかを、文に書き足してください。"
				}) : null,
				/* @__PURE__ */ m("div", {
					className: "ab-foot",
					children: [/* @__PURE__ */ p(n, {
						type: "submit",
						primary: !0,
						busy: F,
						disabled: !G,
						children: "チャットへ送る"
					}), /* @__PURE__ */ p(n, {
						onClick: () => E(null),
						children: "やめる"
					})]
				})
			] })
		}) : null,
		N ? /* @__PURE__ */ p("p", {
			className: N.tone === "ok" ? "ab-ok" : "ab-warn",
			role: N.tone === "ok" ? "status" : "alert",
			children: N.text
		}) : null
	] });
}
// src/ApprovalsView.tsx
var oe = {
	gate: "答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。",
	plan: "答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。",
	ask: "答えを送りました。AI-DLC が読むと、この問いは消えます。続きは「対話」に出ます。",
	answers: "伝えました。AI-DLC が答えを読んで、続きを始めます。続きは「対話」に出ます。",
	chat: ""
}, se = "答え方を送りました。AI-DLC が質問を書き終えたら、「質問」で答えます。", ce = {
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
}, le = {
	answers: 0,
	ask: 1,
	gate: 2,
	plan: 2,
	chat: 3
};
function ue(e) {
	let t = new Date(e);
	return e && !Number.isNaN(t.getTime()) ? t.toLocaleString("ja-JP") : null;
}
function de({ approval: e, first: t, badge: n, ids: r, children: i }) {
	return /* @__PURE__ */ m("article", {
		className: "ab-card",
		"data-open": t,
		"aria-label": V(e),
		children: [/* @__PURE__ */ m("div", {
			className: "ab-head",
			children: [n, r.filter(Boolean).map((e) => /* @__PURE__ */ p("span", {
				className: "ab-id",
				children: e
			}, e))]
		}), i]
	});
}
var fe = "code-generation-plan";
function pe({ approval: e, first: r, project: i, chats: a, send: o, onDocuments: s, onAnswered: c }) {
	let l = e.kind === "gate", u = l ? null : ue(e.asked), d = l ? e.unit ? [e.unit] : [] : e.units, h = l ? P(e) : [];
	return /* @__PURE__ */ m(de, {
		approval: e,
		first: r,
		badge: /* @__PURE__ */ p(t, {
			variant: "warn",
			children: "承認待ち"
		}),
		ids: [...h.length > 0 ? [h[0], `ほか ${h.length - 1}`] : [e.stage], ...d.map((e) => `ユニット ${e}`)],
		children: [h.length > 0 ? /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ m("h3", {
			className: "ab-title",
			children: [
				"「",
				x(e.stage),
				"」など ",
				h.length,
				" つの段階ができました。読んで、まとめて承認するか、直しを頼んでください。"
			]
		}), /* @__PURE__ */ p("p", {
			className: "ab-muted",
			"data-together": !0,
			children: N(h)
		})] }) : l ? /* @__PURE__ */ m("h3", {
			className: "ab-title",
			children: [
				"「",
				x(e.stage),
				"」ができました。読んで、承認するか、直しを頼んでください。"
			]
		}) : /* @__PURE__ */ m(f, { children: [
			/* @__PURE__ */ p("h3", {
				className: "ab-title",
				children: "コードの計画ができました。作り始める前に、答えてください。"
			}),
			/* @__PURE__ */ p("p", {
				className: "ab-answer",
				children: e.question
			}),
			u ? /* @__PURE__ */ m("p", {
				className: "ab-muted",
				children: ["聞かれた時刻: ", u]
			}) : null
		] }), /* @__PURE__ */ p(Z, {
			project: i,
			chats: a,
			send: o,
			name: V(e),
			options: B(e),
			before: /* @__PURE__ */ p(n, {
				onClick: () => s(l ? {
					stage: e.stage,
					unit: e.unit
				} : {
					stage: e.stage,
					unit: e.units[0] ?? "",
					name: fe,
					label: "計画の文書"
				}),
				children: "文書を読む"
			}),
			sent: oe[e.kind],
			onAnswered: c
		})]
	});
}
var me = 320;
function he({ text: e }) {
	let t = u(null), [i, a] = d(!1), [o, s] = d(!1);
	c(() => {
		let e = t.current;
		if (!e) return;
		let n = () => s(e.scrollHeight > 400);
		if (n(), typeof ResizeObserver > "u") return;
		let r = new ResizeObserver(n);
		return r.observe(e), () => r.disconnect();
	}, [e]);
	let l = o && !i;
	return /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ p("div", {
		ref: t,
		className: "ab-summary",
		role: "group",
		"aria-label": "答えのまとめ",
		"data-cut": l ? "" : void 0,
		style: l ? { maxHeight: me } : void 0,
		onScroll: () => l ? a(!0) : void 0,
		children: /* @__PURE__ */ p(r, {
			content: e,
			readOnlyCode: !0
		})
	}), o ? /* @__PURE__ */ p("p", {
		className: "ab-summary-more",
		children: /* @__PURE__ */ p(n, {
			"aria-expanded": i,
			onClick: () => a(!i),
			children: i ? "まとめをたたむ" : "まとめをすべて読む"
		})
	}) : null] });
}
function ge({ approval: e, first: r, way: i, project: a, chats: o, send: s, onQuestions: c, onChat: l, onAnswered: u }) {
	let d = ue(e.asked), h = e.type === "answer-mode", g = e.type === "summary-confirmation", _ = !h && !g && L(e.choices), v = _ && c !== void 0;
	return /* @__PURE__ */ m(de, {
		approval: e,
		first: r,
		badge: /* @__PURE__ */ p(t, {
			variant: "warn",
			children: "返事待ち"
		}),
		ids: [e.stage, e.unit ? `ユニット ${e.unit}` : ""],
		children: [
			h ? /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ p("h3", {
				className: "ab-title",
				children: "AI-DLC が、質問への答え方を聞いています。"
			}), /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: "「この画面で答える」を選ぶと、質問にはこの画面の「質問」で答えられます。"
			})] }) : g ? /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ m("h3", {
				className: "ab-title",
				children: [
					"「",
					x(e.stage),
					"」の答えを、AI-DLC がまとめました。この内容で文書を作ってよいですか。"
				]
			}), e.summary.trim() ? /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ p(he, { text: e.summary }, e.summary), /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: "ここで答えれば、「質問」の確認の欄は書かなくてかまいません。"
			})] }) : /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: "まとめは「対話」に出ています。答えそのものは「質問」で見られます。"
			})] }) : _ ? /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ m("h3", {
				className: "ab-title",
				children: [
					"「",
					x(e.stage),
					"」の質問に、「質問」で答えてください。答え終えたら、ここから伝えます。"
				]
			}), e.question.trim() ? /* @__PURE__ */ p("p", {
				className: "ab-answer",
				children: e.question
			}) : null] }) : /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ p("h3", {
				className: "ab-title",
				children: "AI-DLC が、チャットで聞いています。"
			}), e.question.trim() ? /* @__PURE__ */ p("p", {
				className: "ab-answer",
				children: e.question
			}) : null] }),
			e.more > 0 ? /* @__PURE__ */ m("p", {
				className: "ab-muted",
				children: [
					"ほかに ",
					e.more,
					" 件の問いが、同じ返事を待っています。「対話」で確かめてください。"
				]
			}) : null,
			d ? /* @__PURE__ */ m("p", {
				className: "ab-muted",
				children: ["聞かれた時刻: ", d]
			}) : null,
			/* @__PURE__ */ p(Z, {
				project: a,
				chats: o,
				send: s,
				name: V(e),
				options: B(e, i),
				before: /* @__PURE__ */ m(f, { children: [(g || _) && c ? /* @__PURE__ */ p(n, {
					primary: v,
					onClick: () => c(e.file || void 0),
					children: g ? "答えを見る" : "質問を開く"
				}) : null, (g && !e.summary.trim() || e.more > 0) && l ? /* @__PURE__ */ p(n, {
					onClick: l,
					children: "対話を見る"
				}) : null] }),
				quiet: v,
				sent: h ? se : oe.ask,
				onAnswered: u
			})
		]
	});
}
function _e({ approval: e, first: r, way: i, project: a, chats: o, send: s, onQuestions: c, onAnswered: l }) {
	return e.open > 0 ? /* @__PURE__ */ m(de, {
		approval: e,
		first: r,
		badge: /* @__PURE__ */ p(t, {
			variant: "warn",
			children: "答える番"
		}),
		ids: [e.stage, e.unit ? `ユニット ${e.unit}` : ""],
		children: [
			/* @__PURE__ */ m("h3", {
				className: "ab-title",
				children: [
					"「",
					x(e.stage),
					"」の質問が ",
					e.open,
					" 件、答えを待っています。"
				]
			}),
			/* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: "全部に答えると、ここから AI-DLC に伝えられます。"
			}),
			c ? /* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: /* @__PURE__ */ p(n, {
					primary: !0,
					onClick: () => c(e.path),
					children: "質問を開く"
				})
			}) : null
		]
	}) : /* @__PURE__ */ m(de, {
		approval: e,
		first: r,
		badge: /* @__PURE__ */ p(t, {
			variant: "warn",
			children: "伝える番"
		}),
		ids: [e.stage, e.unit ? `ユニット ${e.unit}` : ""],
		children: [
			/* @__PURE__ */ m("h3", {
				className: "ab-title",
				children: [
					"「",
					x(e.stage),
					"」の質問 ",
					e.total,
					" 件に、全部答えました。AI-DLC に伝えると、続きが始まります。"
				]
			}),
			/* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: "AI-DLC は、伝えられるまで答えを読みません。"
			}),
			/* @__PURE__ */ p(Z, {
				project: a,
				chats: o,
				send: s,
				name: V(e),
				options: B(e, i),
				before: c ? /* @__PURE__ */ p(n, {
					onClick: () => c(e.path),
					children: "答えを見直す"
				}) : null,
				asksAgain: !1,
				resumed: "AI-DLC が答えを読まずに待っていたら、もう一度ここから伝えてください。",
				sent: oe.answers,
				onAnswered: l
			})
		]
	});
}
function ve({ approval: e, first: r, onChat: i }) {
	return /* @__PURE__ */ m(de, {
		approval: e,
		first: r,
		badge: /* @__PURE__ */ p(t, {
			variant: "warn",
			children: "チャットで確認"
		}),
		ids: [e.stage],
		children: [
			/* @__PURE__ */ m("h3", {
				className: "ab-title",
				title: e.type,
				children: [
					"AI-DLC が、チャットで",
					ce[e.type] ?? "確認",
					"を待っています。"
				]
			}),
			/* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: "この問いの文は、チャットにだけ出ます。「対話」を開いて、そこで答えてください。"
			}),
			i ? /* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: /* @__PURE__ */ p(n, {
					primary: !0,
					onClick: i,
					children: "対話を開く"
				})
			}) : null
		]
	});
}
function ye(e) {
	let { approval: t } = e;
	switch (t.kind) {
		case "gate":
		case "plan": return /* @__PURE__ */ p(pe, {
			...e,
			approval: t
		});
		case "ask": return /* @__PURE__ */ p(ge, {
			...e,
			approval: t
		});
		case "answers": return /* @__PURE__ */ p(_e, {
			...e,
			approval: t
		});
		case "chat": return /* @__PURE__ */ p(ve, {
			...e,
			approval: t
		});
	}
}
function be({ project: e, board: t, chats: n, send: r, again: i, onDocuments: s, onQuestions: c, onChat: l, onAnswered: f, onFound: h }) {
	let [g, _] = d(null), [y, b] = d(null), x = u(0), S = u(h);
	S.current = h;
	let C = u(!0);
	o(() => (C.current = !0, () => {
		C.current = !1;
	}), []);
	let w = a(async () => {
		let n = ++x.current;
		b(null);
		try {
			let r = await t.approvals(e);
			if (n !== x.current || !C.current) return;
			_(r), S.current?.(r);
		} catch (e) {
			if (n !== x.current || !C.current) return;
			let t = v(e);
			t.code === "not_found" ? (_(null), S.current?.(null)) : b(t.message);
		}
	}, [t, e]);
	o(() => {
		w();
	}, [w, i]);
	let T = (g?.approvals ?? []).map((e, t) => ({
		approval: e,
		place: t
	})).sort((e, t) => le[e.approval.kind] - le[t.approval.kind] || e.place - t.place).map(({ approval: e }) => e);
	return T.length === 0 && !y ? null : /* @__PURE__ */ m("section", {
		className: "ab-approvals",
		"aria-label": "あなたを待っているもの",
		tabIndex: -1,
		children: [
			/* @__PURE__ */ p("h3", {
				className: "ab-section-name",
				children: "あなたを待っているもの"
			}),
			y ? /* @__PURE__ */ m("p", {
				className: "ab-notice",
				"data-tone": "error",
				role: "alert",
				children: [g ? "待っているものを読み直せませんでした。前に読んだままです。" : "待っているものを読めませんでした。", y]
			}) : null,
			T.length ? /* @__PURE__ */ p("div", {
				className: "ab-cards",
				children: T.map((t, i) => /* @__PURE__ */ p(ye, {
					approval: t,
					first: i === 0,
					way: g?.way ?? null,
					project: e,
					chats: n,
					send: r,
					onDocuments: s,
					onQuestions: c,
					onChat: l,
					onAnswered: f
				}, F(t)))
			}) : null
		]
	});
}
// src/ChatView.tsx
var xe = ["attach"];
function Se(e, t, n, r, i = null) {
	let a = (t) => t !== null && e.some((e) => e.key === t) ? t : null;
	return a(i) ?? (n === r ? null : a(n)) ?? a(t) ?? a(n) ?? e[0]?.key ?? null;
}
function Ce({ project: e, chats: t, Embed: r, shown: i, sent: s = null, onTurnEnd: c }) {
	let [l, h] = d(null), [g, _] = d(null), [y, b] = d(!1), [x, S] = d(null), C = u(0), w = u(void 0), T = u(null), E = u(/* @__PURE__ */ new Set()), D = u(t);
	D.current = t;
	let O = t !== null && r !== void 0, k = a(async () => {
		let t = D.current;
		if (!t || !O) return;
		let n = ++C.current;
		b(!0), _(null);
		try {
			let r = await t.list(e);
			if (n !== C.current) return;
			let i = t.begun(e), a = w.current;
			w.current = i;
			let o = T.current;
			T.current = null, h(r), S((e) => Se(r, e, i, a, o));
		} catch (e) {
			if (n !== C.current) return;
			_(v(e).message);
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
	let A = l?.find((e) => e.key === x), j = u(null);
	return !t || !r ? /* @__PURE__ */ p("p", {
		className: "ab-notice",
		children: "この版の Kiro Crew では、チャットをここに出せません。Kiro Crew のチャットのページで見てください。"
	}) : /* @__PURE__ */ m(f, { children: [
		/* @__PURE__ */ m("div", {
			className: "ab-bar",
			children: [
				/* @__PURE__ */ p("span", {
					className: "ab-grow",
					role: "status",
					children: l ? `チャット ${l.length} 件` : g ? "" : "読み込んでいます…"
				}),
				l && l.length > 1 && A ? /* @__PURE__ */ p("select", {
					"aria-label": "見るチャット",
					value: A.key,
					onChange: (e) => S(e.target.value),
					children: l.map((e) => /* @__PURE__ */ m("option", {
						value: e.key,
						children: [te(e), e.running ? "（進行中）" : ""]
					}, e.key))
				}) : null,
				A ? /* @__PURE__ */ p(n, {
					onClick: () => t.open(A.key),
					children: "チャットのページで開く"
				}) : null,
				/* @__PURE__ */ p(n, {
					busy: y,
					onClick: () => void k(),
					children: "チャットを読み直す"
				})
			]
		}),
		g ? /* @__PURE__ */ m("p", {
			className: "ab-notice",
			"data-tone": "error",
			role: "alert",
			children: [l ? "チャットの一覧を読み直せませんでした。前に読んだ一覧のままです。" : "チャットの一覧を読めませんでした。", g]
		}) : null,
		l && l.length === 0 ? /* @__PURE__ */ p("p", {
			className: "ab-notice",
			children: "このプロジェクトのチャットは、まだありません。「作りたいもの」から始めると、ここに出ます。"
		}) : null,
		A?.elsewhere ? /* @__PURE__ */ p("p", {
			className: "ab-warn",
			children: "このチャットは、ここには出ないカードで止まっています。「チャットのページで開く」を押して、そこで答えてください。"
		}) : null,
		A ? /* @__PURE__ */ p("section", {
			className: "ab-chat",
			"aria-label": te(A),
			children: /* @__PURE__ */ p(r, {
				slotKey: A.key,
				startAtBottom: !0,
				hide: xe,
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
var we = {
	document: "",
	review: "レビュー",
	questions: "質問",
	memory: "メモ"
}, Q = (e) => `${e.space}/${e.intent}`, Te = { "reverse-engineering": "codekb" };
function Ee({ stage: e, space: t }) {
	return /* @__PURE__ */ m("code", { children: [
		"aidlc/spaces/",
		t || "<スペース>",
		"/",
		Te[e],
		"/"
	] });
}
function De(e) {
	return [
		S(e.phase),
		e.unit,
		e.stage ? x(e.stage) : "",
		e.folder
	].filter(Boolean).join(" › ");
}
var Oe = 8;
function ke(e, t, n) {
	if (n?.work && t && Q(n.work) === Q(t) && e.stage) return n.gates.find((t) => (t.stage === e.stage || P(t).includes(e.stage)) && (t.unit === "" || t.unit === e.unit));
}
function Ae({ project: e, board: t, review: i, again: s = 0, show: c = null }) {
	let [l, h] = d(null), [g, _] = d(null), [y, b] = d(!1), [S, C] = d(!1), [w, T] = d(null), E = w?.project === e ? w.path : null, [D, O] = d(0), [k, A] = d(null), [j, M] = d(null), N = u(0), P = u(0), F = u(null), I = u(null), [L, R] = d(null), z = u(null), [B, V] = d(0), H = u(!1), U = a(async (n) => {
		let r = ++N.current;
		b(!0), _(null);
		try {
			let i;
			try {
				i = await t.documents(e, n);
			} catch (r) {
				if (!n || v(r).code !== "not_found") throw r;
				i = await t.documents(e);
			}
			if (r !== N.current) return;
			h(i), (n && !i.records.some((e) => e.active && e.space === i.space && e.intent === i.intent) || I.current !== null && I.current !== Q(i)) && (F.current = null, I.current = null, R(null));
			let a = F.current, o = a ? i.documents.filter((e) => e.kind === "document" && e.stage === a.stage && (a.unit === "" || e.unit === a.unit)) : [], s = a?.name ? o.find((e) => e.name === a.name && e.folder === "") : o[0];
			s && (F.current = null), a && H.current && V((e) => e + 1), H.current = !1, a && R(s ? null : a), T((t) => s ? {
				project: e,
				path: s.path
			} : !a && t?.project === e && i.documents.some((e) => e.path === t.path) ? t : null);
		} catch (e) {
			if (r !== N.current) return;
			let t = v(e);
			H.current = !1, h(null), T(null), R(null), _(t.code === "not_found" ? "このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。" : t.message);
		} finally {
			r === N.current && b(!1);
		}
	}, [t, e]);
	o(() => {
		h(null), F.current = null, I.current = null, R(null), U();
	}, [U]), o(() => {
		let n = ++P.current;
		A(null), M(null), E && t.document(e, E).then((e) => {
			n === P.current && A(e);
		}, (e) => {
			if (n !== P.current) return;
			let t = v(e);
			M(t.code === "not_found" ? "この文書は見つかりませんでした。一覧を読み直してください。" : t.message);
		});
	}, [
		t,
		e,
		E,
		D
	]);
	let ee = u(null);
	ee.current = i?.work ? Q(i.work) : null, o(() => {
		c && (F.current = c, I.current = ee.current, H.current = !0, U());
	}, [c, U]), o(() => {
		B > 0 && z.current?.scrollIntoView?.({ block: "nearest" });
	}, [B]);
	let W = l && l.intent ? {
		space: l.space,
		intent: l.intent
	} : void 0, G = () => {
		U(W), O((e) => e + 1);
	}, te = (e) => {
		let t = l?.records.find((t) => Q(t) === e);
		t && U({
			space: t.space,
			intent: t.intent
		});
	}, ne = (t) => {
		F.current = null, I.current = null, R(null), T({
			project: e,
			path: t
		});
	}, K = u(!0), q = u(G);
	q.current = G, o(() => {
		K.current ? K.current = !1 : q.current();
	}, [s]);
	let J = (l?.documents ?? []).filter((e) => S || e.kind === "document" || e.kind === "review"), Y = (l?.documents.length ?? 0) - J.length, X = k && k.kind === "document" ? ke(k, {
		space: k.space,
		intent: k.intent
	}, i) : void 0;
	return /* @__PURE__ */ m(f, { children: [
		/* @__PURE__ */ m("div", {
			className: "ab-bar",
			children: [
				/* @__PURE__ */ p("span", {
					className: "ab-grow",
					role: "status",
					children: l ? `文書 ${J.length} 件` : g ? "" : "読み込んでいます…"
				}),
				l && l.records.length > 1 && W ? /* @__PURE__ */ p("select", {
					"aria-label": "文書を見る作業",
					value: Q(W),
					onChange: (e) => te(e.target.value),
					children: l.records.map((e) => /* @__PURE__ */ m("option", {
						value: Q(e),
						children: [e.intent, e.active ? "（今の作業）" : ""]
					}, Q(e)))
				}) : null,
				/* @__PURE__ */ m("label", {
					className: "ab-check",
					children: [/* @__PURE__ */ p("input", {
						type: "checkbox",
						checked: S,
						onChange: (e) => C(e.target.checked)
					}), "質問とメモも出す"]
				}),
				/* @__PURE__ */ p(n, {
					busy: y,
					onClick: () => {
						H.current = F.current !== null, G();
					},
					children: "一覧を読み直す"
				})
			]
		}),
		g ? /* @__PURE__ */ p("p", {
			className: "ab-notice",
			"data-tone": "error",
			role: "alert",
			children: g
		}) : null,
		l && l.records.length === 0 ? /* @__PURE__ */ p("p", {
			className: "ab-notice",
			children: "AI-DLC の作業がまだありません。作業が始まると、その文書がここに並びます。"
		}) : null,
		l && l.records.length > 0 && J.length === 0 ? /* @__PURE__ */ m("p", {
			className: "ab-notice",
			children: ["この作業の文書は、まだありません。", Y > 0 ? `質問とメモは ${Y} 件あります。` : ""]
		}) : null,
		l?.cut ? /* @__PURE__ */ m("p", {
			className: "ab-notice",
			children: [
				"文書が多いので、はじめの ",
				l.documents.length,
				" 件だけを並べています。"
			]
		}) : null,
		J.length > 0 ? /* @__PURE__ */ m("div", {
			className: "ab-layout",
			children: [/* @__PURE__ */ p("nav", {
				className: "ab-files",
				"aria-label": "文書の一覧",
				children: J.map((e, t) => /* @__PURE__ */ p(Me, {
					file: e,
					before: J[t - 1],
					current: e.path === E,
					waits: e.kind === "document" && ke(e, W, i) !== void 0,
					onOpen: ne
				}, e.path))
			}), /* @__PURE__ */ m("article", {
				ref: z,
				className: "ab-card ab-doc",
				"aria-label": k ? k.title || k.name : "文書の中身",
				children: [
					E === null && L ? /* @__PURE__ */ m("div", {
						className: "ab-doc-missing",
						role: "status",
						children: [/* @__PURE__ */ m("p", {
							className: "ab-muted",
							children: [
								L.unit ? `ユニット「${L.unit}」の` : "",
								"「",
								x(L.stage),
								"」の",
								Te[L.stage] ? /* @__PURE__ */ m(f, { children: [
									"結果の文書は、この作業の記録の外（",
									/* @__PURE__ */ p(Ee, {
										stage: L.stage,
										space: l?.space ?? ""
									}),
									"）に書かれます。この画面には出ません。"
								] }) : L.name ? /* @__PURE__ */ m(f, { children: [
									L.label || "文書",
									"（",
									L.name,
									"）は、まだありません。書かれたら、「一覧を読み直す」で出ます。"
								] }) : "文書は、まだありません。書かれたら、「一覧を読み直す」で出ます。"
							]
						}), Te[L.stage] ? /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ p("p", { children: "読むときは、プロジェクトのそのフォルダをエディタで開いてください。" }), /* @__PURE__ */ p("p", { children: "読み終えたら、「あなたを待っているもの」のカードで、承認するか、直しを頼んでください。" })] }) : null]
					}) : null,
					E === null && !L ? /* @__PURE__ */ p("p", {
						className: "ab-muted",
						children: "一覧から文書を選ぶと、ここに出ます。"
					}) : null,
					E !== null && j ? /* @__PURE__ */ p("p", {
						className: "ab-warn",
						role: "alert",
						children: j
					}) : null,
					E !== null && !j && k === null ? /* @__PURE__ */ p("p", {
						className: "ab-muted",
						children: "読み込んでいます…"
					}) : null,
					k ? /* @__PURE__ */ m(f, { children: [
						/* @__PURE__ */ m("header", {
							className: "ab-doc-head",
							children: [/* @__PURE__ */ p("p", { children: De(k) }), /* @__PURE__ */ m("p", {
								className: "ab-path",
								children: ["aidlc/", k.path]
							})]
						}),
						k.kind === "document" && Te[k.stage] ? /* @__PURE__ */ m("p", {
							className: "ab-notice",
							"data-outside": !0,
							children: [
								"この段階の結果の文書は、この作業の記録の外（",
								/* @__PURE__ */ p(Ee, {
									stage: k.stage,
									space: k.space
								}),
								"）に書かれます。この画面には出ません。"
							]
						}) : null,
						k.text.trim() ? /* @__PURE__ */ p(r, {
							content: k.text,
							readOnlyCode: !0
						}) : /* @__PURE__ */ p("p", {
							className: "ab-muted",
							children: "この文書は空です。"
						}),
						X && i ? /* @__PURE__ */ p(je, {
							project: e,
							gate: X,
							review: i,
							text: k,
							others: J.filter((e) => e.kind === "document" && e.path !== k.path && ke(e, W, i) === X),
							onOpen: ne
						}) : null
					] }) : null
				]
			})]
		}) : null
	] });
}
function je({ project: e, gate: t, review: n, text: r, others: i, onOpen: a }) {
	let o = r.title || r.name, s = P(t), c = `文書「${o}」（${r.name}.md）について:\n`, l = B(t).map(({ hint: e, ...t }) => t.wordsNeeded ? {
		...t,
		words: `${t.words}${s.length > 0 && r.stage ? `${j(r.stage, r.unit)}の` : ""}${c}`
	} : t);
	return /* @__PURE__ */ m("section", {
		className: "ab-review",
		"aria-label": "この文書のレビュー",
		children: [
			/* @__PURE__ */ m("h3", {
				className: "ab-title",
				children: [s.length > 0 ? `「${x(t.stage)}」など ${s.length} つの段階は、まとめてあなたの承認を待っています。` : `「${x(t.stage)}」は、あなたの承認を待っています。`, "読み終えたら、ここで答えられます。"]
			}),
			s.length > 0 ? /* @__PURE__ */ p("p", {
				className: "ab-muted",
				"data-together": !0,
				children: N(s)
			}) : null,
			i.length > 0 ? /* @__PURE__ */ m("p", {
				className: "ab-muted",
				children: [
					"承認は、",
					s.length > 0 ? "これらの段階" : "この段階",
					"の文書ぜんぶへの答えです。ほかの文書:",
					" ",
					i.slice(0, Oe).map((e, t) => /* @__PURE__ */ m("span", { children: [t > 0 ? "・" : null, /* @__PURE__ */ p("button", {
						type: "button",
						className: "ab-link",
						onClick: () => a(e.path),
						children: e.title || e.name
					})] }, e.path)),
					i.length > Oe ? /* @__PURE__ */ m("span", {
						"data-more": !0,
						children: [
							"ほか ",
							i.length - Oe,
							" 件は、一覧にあります。"
						]
					}) : null
				]
			}) : null,
			/* @__PURE__ */ p(Z, {
				project: e,
				chats: n.chats,
				send: n.send,
				name: V(t),
				options: l,
				sent: "答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。",
				onAnswered: n.onAnswered
			})
		]
	});
}
function Me({ file: e, before: n, current: r, waits: i, onOpen: a }) {
	let o = [e.unit, e.stage ? x(e.stage) : ""].filter(Boolean).join(" / ") || "そのほか", s = !n || n.phase !== e.phase, c = s || n.unit !== e.unit || n.stage !== e.stage;
	return /* @__PURE__ */ m(f, { children: [
		s ? /* @__PURE__ */ p("div", {
			className: "ab-group",
			children: S(e.phase)
		}) : null,
		c ? /* @__PURE__ */ p("div", {
			className: "ab-subgroup",
			children: o
		}) : null,
		/* @__PURE__ */ m("button", {
			type: "button",
			className: "ab-file",
			"aria-current": r,
			onClick: () => a(e.path),
			children: [/* @__PURE__ */ m("span", {
				className: "ab-file-name",
				children: [e.title || e.name, /* @__PURE__ */ p("span", {
					className: "ab-file-sub",
					children: [e.folder, `${e.name}.md`].filter(Boolean).join("/")
				})]
			}), i ? /* @__PURE__ */ p(t, {
				variant: "warn",
				children: "承認待ち"
			}) : we[e.kind] ? /* @__PURE__ */ p(t, {
				variant: "muted",
				children: we[e.kind]
			}) : null]
		})
	] });
}
// src/next.ts
function Ne(e) {
	return e.current.status === "Completed" || e.current.status === "Archived";
}
function Pe(e) {
	return !Ne(e) && e.parked;
}
function Fe(e) {
	return e?.find((e) => e.active && !Ne(e)) ?? null;
}
function Ie({ setup: e, records: t, waiting: n, running: r, told: i, started: a }) {
	if (i && r === !0) return {
		turn: "aidlc",
		mark: "AI-DLC の番",
		title: "送りました。あとは AI-DLC が進めます。",
		detail: "あなたの番になると、ここに出ます。",
		leads: ["chat"]
	};
	let o = n?.approvals ?? [], s = o.length;
	if (s > 0) {
		let e = s === 1 && o[0].kind === "answers" ? o[0] : null;
		return e ? e.open > 0 ? {
			turn: "you",
			mark: "あなたの番",
			title: `残りの質問 ${e.open} 件に答えてください。`,
			detail: "下の「質問を開く」から答えられます。",
			leads: []
		} : {
			turn: "you",
			mark: "あなたの番",
			title: "下の 1 件を、AI-DLC に伝えてください。",
			detail: "伝えると、AI-DLC が先へ進みます。",
			leads: []
		} : {
			turn: "you",
			mark: "あなたの番",
			title: s === 1 ? "下の 1 件に答えてください。" : `下の ${s} 件に、上から順に答えてください。`,
			detail: "答えると、AI-DLC が先へ進みます。",
			leads: []
		};
	}
	if (t === null) return null;
	let c = Fe(t);
	if (c) return r === !0 ? {
		turn: "aidlc",
		mark: "AI-DLC の番",
		title: "今は、AI-DLC が進めています。",
		detail: "あなたの番になると、ここに出ます。",
		leads: ["chat"]
	} : Pe(c) ? {
		turn: "you",
		mark: "止めてあります",
		title: "この作業は、いったん止めてあります。",
		detail: "進んだところは残っています。続きを頼むと、そこから進みます。",
		leads: ["continue"]
	} : r === !1 ? {
		turn: "you",
		mark: "止まっています",
		title: "AI-DLC は今、動いていません。",
		detail: "「対話」で、何か聞かれていないかを見てください。聞かれていなければ、「続きを頼む」で先へ進みます。",
		leads: ["chat", "continue"]
	} : {
		turn: "none",
		mark: "待つものなし",
		title: "今、あなたを待っているものはありません。",
		detail: "AI-DLC の動きは「対話」で見られます。",
		leads: ["chat"]
	};
	if (!e) return null;
	if (!e.cli.found) return {
		turn: "none",
		mark: "準備",
		title: "この機械に AI-DLC のツール（aidlc）がありません。",
		detail: "aidlc を入れてから、プロジェクトを選び直してください。",
		leads: []
	};
	if (e.installed === null) return {
		turn: "none",
		mark: "準備",
		title: "このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。",
		detail: "少し待って、プロジェクトを選び直してください。",
		leads: []
	};
	if (!e.installed) return {
		turn: "you",
		mark: "あなたの番",
		title: "まず、このプロジェクトに AI-DLC を入れます。",
		detail: "下で、使うツールを選んでください。書きこむ内容を見てから入れられます。",
		leads: []
	};
	if (r === !0) return {
		turn: "aidlc",
		mark: "AI-DLC の番",
		title: "このプロジェクトのチャットが動いています。",
		detail: "AI-DLC を始めたところなら、記録ができると、ここに進みぐあいが出ます。",
		leads: ["chat"]
	};
	if (a && r === !1) return {
		turn: "you",
		mark: "止まっています",
		title: "始めたチャットは今、動いていません。",
		detail: "「対話」で、何か聞かれていないかを見てください。記録ができると、ここに進みぐあいが出ます。",
		leads: ["chat"]
	};
	if (t.some((e) => e.active)) return {
		turn: "none",
		mark: "完了",
		title: "この作業は終わりました。",
		detail: "次に作りたいものがあれば、下の「作りたいもの」に書いて、「AI-DLC を始める」を押してください。",
		leads: []
	};
	let l = "1 つの文でかまいません。くわしいことは、あとで AI-DLC が質問します。";
	return {
		turn: "you",
		mark: "あなたの番",
		title: "下の「作りたいもの」に書いて、AI-DLC を始めます。",
		detail: !e.problems.includes("flags") && e.scope.value === null ? `${l}スコープは、決めなくても始められます。` : l,
		leads: []
	};
}
// src/GuideView.tsx
var Le = 2500, Re = 5e3, ze = 1e4, Be = Symbol("late");
function Ve(e, t) {
	return new Promise((n, r) => {
		let i = window.setTimeout(() => r(Be), t);
		e.then((e) => {
			window.clearTimeout(i), n(e);
		}, (e) => {
			window.clearTimeout(i), r(e);
		});
	});
}
function He({ project: e, known: t, chats: r, send: i, again: s, sent: c, onChat: l, onAgain: f, onAnswered: h }) {
	let [g, _] = d(null), [v, y] = d(!1), [b, x] = d(null), [S, C] = d(!1), w = u(r);
	w.current = r;
	let T = u(f);
	T.current = f;
	let D = u(0), O = u(null), k = u(0), A = u(!1), j = r !== null;
	o(() => () => {
		D.current += 1;
	}, []);
	let M = a(async (t) => {
		let n = w.current;
		if (!n) return;
		let r = ++D.current;
		k.current += 1;
		let i, a = null;
		try {
			let t = await Ve(n.list(e), ze);
			i = t.some((e) => e.running);
			let r = n.started(e);
			a = r && t.some((e) => e.key === r.key) ? r : null;
		} catch (e) {
			if (e === Be) return;
			i = null;
		} finally {
			--k.current;
		}
		if (r !== D.current || A.current) return;
		let o = O.current === !0 && i === !1;
		O.current = i, _(i), x(a), i !== !0 && y(!1), o && t && T.current();
	}, [e, j]), N = u(M);
	N.current = M, o(() => {
		M(!1);
	}, [M, s]), o(() => {
		if (!c) return;
		D.current += 1, O.current = !0, c.sure && (_(!0), y(!0)), A.current = !0;
		let e = window.setTimeout(() => {
			A.current = !1, N.current(!0);
		}, Le);
		return () => {
			A.current = !1, window.clearTimeout(e);
		};
	}, [c]), o(() => {
		if (g !== !0) return;
		let e = window.setInterval(() => {
			document.visibilityState !== "hidden" && k.current === 0 && M(!0);
		}, Re);
		return () => window.clearInterval(e);
	}, [g, M]), o(() => {
		let e = () => {
			document.visibilityState === "visible" && T.current();
		};
		return document.addEventListener("visibilitychange", e), () => document.removeEventListener("visibilitychange", e);
	}, []), o(() => {
		if (!S) return;
		let e = window.setTimeout(() => C(!1), 800);
		return () => window.clearTimeout(e);
	}, [S]);
	let P = b !== null && t.records !== null && t.records.length <= b.works, F = Ie({
		...t,
		running: g,
		told: v,
		started: P
	});
	if (!F) return null;
	let I = F.leads.includes("chat"), L = F.leads.includes("continue"), R = L && r !== null && i !== void 0, z = /* @__PURE__ */ p(n, {
		primary: F.turn === "you",
		onClick: l,
		children: "対話を見る"
	}), B = /* @__PURE__ */ p(n, {
		busy: S,
		onClick: () => {
			C(!0), f();
		},
		children: "読み直す"
	});
	return /* @__PURE__ */ m("section", {
		className: "ab-guide",
		"aria-label": "次にすること",
		"data-turn": F.turn,
		children: [
			/* @__PURE__ */ p("span", {
				className: "ab-guide-mark",
				"aria-hidden": "true",
				"data-live": F.turn === "aidlc" && g === !0 ? "" : void 0,
				children: F.mark
			}),
			/* @__PURE__ */ m("div", {
				className: "ab-guide-text",
				role: "status",
				children: [
					/* @__PURE__ */ m("span", {
						className: "ab-hidden",
						children: [F.mark, "。"]
					}),
					/* @__PURE__ */ p("h2", {
						className: "ab-guide-title",
						children: F.title
					}),
					/* @__PURE__ */ p("p", { children: F.detail })
				]
			}),
			R ? /* @__PURE__ */ p("div", {
				className: "ab-guide-ask",
				children: /* @__PURE__ */ p(Z, {
					project: e,
					chats: r,
					send: i,
					name: "AI-DLC の続き",
					called: "AI-DLC に続きを頼む文",
					options: [E],
					asksAgain: !1,
					before: I ? z : null,
					after: B,
					quiet: I,
					sent: "AI-DLC に頼みました。続きは「対話」に出ます。",
					onAnswered: h
				})
			}) : /* @__PURE__ */ m("div", {
				className: "ab-guide-foot",
				children: [I || L ? z : null, B]
			})
		]
	});
}
// src/ProgressView.tsx
var Ue = {
	verified: "済み",
	active: "進行中",
	pending: "これから",
	skipped: "やらない"
};
function We(e) {
	return e.phase === "initialization" ? "setup" : e.state === "completed" ? "run" : e.state === "skipped" ? "skipped" : e.plan === "execute" ? "run" : e.plan === "skip" ? "left" : "unread";
}
function Ge(e, t = !1) {
	switch (e.state) {
		case "completed": return ["ok", "済み"];
		case "in-progress": return t ? ["warn", "止めています"] : ["aim", "進行中"];
		case "awaiting-approval": return ["warn", "承認待ち"];
		case "revising": return ["warn", "直し中"];
		case "skipped": return ["muted", "飛ばした"];
		default: return ["muted", e.plan === "skip" ? "やらない" : e.plan === "execute" ? "これから" : "まだ"];
	}
}
function Ke(e) {
	return Ne(e) ? null : e.walk;
}
function qe(e) {
	return Ne(e) ? "" : e.walk ? $(e) ? e.current.stage : e.walk.stage : e.current.stage;
}
function $(e) {
	if (!Ke(e)) return null;
	let t = e.stages.find((t) => t.name === e.current.stage);
	return t && (t.state === "awaiting-approval" || t.state === "revising") ? t : null;
}
function Je(e, t) {
	let n = e.stages.filter((t) => Ke(e)?.stages.includes(t.name)).map((e) => t.get(e) ?? 0).filter((e) => e > 0);
	return n.length === 0 ? "" : n.length === 1 ? String(n[0]) : `${n[0]}-${n[n.length - 1]}`;
}
function Ye(e) {
	return e.unit?.state === "paused" || Pe(e) ? ["warn", "止めています"] : ["aim", "進行中"];
}
function Xe(e) {
	let t = 0;
	return new Map(e.stages.filter((e) => We(e) === "run").map((e) => [e, ++t]));
}
function Ze(e) {
	if (e.current.status === "Completed") return "この作業は終わりました。";
	if (e.current.status === "Archived") return "この作業は、しまってあります。";
	if (e.walk) {
		let t = $(e);
		if (t) {
			let e = `ユニットごとの段階「${x(t.name)}」`;
			return t.state === "awaiting-approval" ? `今は、${e}の承認を待っています。` : `今は、${e}を直しています。`;
		}
		return e.unit && e.walk.stage ? `今は、ユニット「${e.unit.name}」の「${x(e.walk.stage)}」を${e.unit.state === "paused" || Pe(e) ? "止めています" : "進めています"}。` : e.unit ? `今は、ユニット「${e.unit.name}」の、ユニットごとの段階の途中です。` : "今は、ユニットごとの段階の途中です。どのユニットのどこかは、この画面では分かりません。";
	}
	let t = e.stages.find((t) => t.name === e.current.stage);
	if (!e.current.stage) return null;
	let n = `「${x(e.current.stage)}」`;
	switch (t?.state) {
		case "awaiting-approval": return `今は${n}の承認を待っています。`;
		case "revising": return `今は${n}を直しています。`;
		case "in-progress": return Pe(e) ? `今は${n}を止めています。` : `今は${n}を進めています。`;
		default: return `今の段階は${n}です。`;
	}
}
function Qe(e) {
	if (Ne(e) || e.walk || !e.current.stage) return null;
	let t = e.current.next;
	return t && t !== e.current.stage && e.stages.some((e) => e.name === t) ? t : null;
}
function $e({ work: e, numbers: n }) {
	let r = qe(e), i = Ke(e)?.stages ?? [], a = e.stages.filter((e) => i.includes(e.name) ? e.name === i[0] : We(e) === "run" || e.name === r), o = [.../* @__PURE__ */ new Set([...e.stages.map((e) => e.phase), ...e.phases.map((e) => e.name)])].map((t) => ({
		name: t,
		status: e.phases.find((e) => e.name === t)?.status ?? ""
	}));
	return o.length === 0 ? null : /* @__PURE__ */ p("ol", {
		className: "ab-steps",
		"aria-label": "フェーズ",
		children: o.map((o, s) => {
			let c = a.filter((e) => e.phase === o.name), l = S(o.name) || "そのほか";
			return /* @__PURE__ */ m("li", {
				className: "ab-steps-phase",
				"aria-current": !Ne(e) && o.name === e.current.phase ? "step" : void 0,
				children: [/* @__PURE__ */ m("span", {
					className: "ab-steps-head",
					children: [l, Ue[o.status] ? /* @__PURE__ */ p("span", {
						className: c.length > 0 ? "ab-hidden" : "ab-steps-status",
						children: Ue[o.status]
					}) : null]
				}), c.length > 0 ? /* @__PURE__ */ p("ol", {
					className: "ab-steps-track",
					"aria-label": `${l}の段階`,
					children: c.map((a, o) => {
						if (i.includes(a.name)) {
							let r = $(e), s = r ? r.name : e.unit && e.walk?.stage ? e.walk.stage : "", [c, l] = r ? Ge(r) : s ? Ye(e) : ["muted", "途中"];
							return /* @__PURE__ */ p("li", {
								className: "ab-step",
								"data-step": "now",
								"aria-current": "step",
								children: /* @__PURE__ */ m("span", {
									className: "ab-step-now",
									children: [
										/* @__PURE__ */ p("span", {
											className: "ab-step-dot ab-step-span",
											"aria-hidden": "true",
											children: Je(e, n) || "•"
										}),
										/* @__PURE__ */ p("span", {
											className: "ab-step-name",
											children: s ? x(s) : i.length === 1 ? x(i[0]) : "ユニットごとの段階"
										}),
										!r && e.unit ? /* @__PURE__ */ p("span", {
											className: "ab-step-unit",
											children: e.unit.name
										}) : null,
										/* @__PURE__ */ p(t, {
											variant: c,
											children: l
										})
									]
								})
							}, `${o}:${a.name}`);
						}
						let [s, c] = Ge(a, Pe(e) && a.name === r), l = n.get(a) ?? null, u = a.state === "completed" ? "✓" : l ?? "•";
						return a.name === r ? /* @__PURE__ */ p("li", {
							className: "ab-step",
							"data-step": "now",
							"aria-current": "step",
							children: /* @__PURE__ */ m("span", {
								className: "ab-step-now",
								children: [
									/* @__PURE__ */ p("span", {
										className: "ab-step-dot",
										"aria-hidden": "true",
										children: u
									}),
									/* @__PURE__ */ p("span", {
										className: "ab-step-name",
										children: x(a.name)
									}),
									/* @__PURE__ */ p(t, {
										variant: s,
										children: c
									})
								]
							})
						}, `${o}:${a.name}`) : /* @__PURE__ */ m("li", {
							className: "ab-step",
							"data-step": a.state === "completed" ? "done" : "todo",
							title: `${x(a.name)}（${c}）`,
							children: [/* @__PURE__ */ p("span", {
								className: "ab-step-dot",
								"aria-hidden": "true",
								children: u
							}), /* @__PURE__ */ m("span", {
								className: "ab-hidden",
								children: [
									x(a.name),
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
function et({ project: e, board: r, again: i = 0, onFound: s }) {
	let [c, l] = d(null), [f, h] = d(null), [g, _] = d(null), [y, C] = d(!1), w = u(0), T = u(s);
	T.current = s;
	let E = u(!0);
	o(() => (E.current = !0, () => {
		E.current = !1;
	}), []);
	let D = a(async () => {
		let t = ++w.current;
		C(!0), _(null);
		try {
			let n = await r.progress(e);
			if (t !== w.current || !E.current) return;
			l(n), T.current?.(n);
		} catch (e) {
			if (t !== w.current || !E.current) return;
			let n = v(e);
			l([]), T.current?.([]), _(n.code === "not_found" ? null : n.message);
		} finally {
			C(!1);
		}
	}, [r, e]);
	o(() => {
		l(null), h(null), D();
	}, [D]);
	let O = u(!0);
	if (o(() => {
		O.current ? O.current = !1 : D();
	}, [i]), g) return /* @__PURE__ */ m("section", {
		className: "ab-progress",
		"aria-label": "進みぐあい",
		children: [/* @__PURE__ */ m("p", {
			className: "ab-warn",
			role: "alert",
			children: ["進みぐあいを読めませんでした。", g]
		}), /* @__PURE__ */ p("p", { children: /* @__PURE__ */ p(n, {
			busy: y,
			onClick: () => void D(),
			children: "読み直す"
		}) })]
	});
	if (!c || c.length === 0) return null;
	let k = (e) => `${e.space}/${e.intent}`, A = c.find((e) => k(e) === f) ?? c.find((e) => e.active) ?? c[0], j = Ze(A), M = Qe(A), N = Xe(A), P = Ke(A)?.stages ?? [], F = [...new Set(A.stages.map((e) => e.phase))], I = (e) => A.stages.filter((t) => We(t) === e).length, L = [`やる ${A.counts.planned}`, `やらない ${I("left")}`];
	return I("skipped") > 0 && L.push(`飛ばした ${I("skipped")}`), I("setup") > 0 && L.push(`準備 ${I("setup")}`), /* @__PURE__ */ m("section", {
		className: "ab-progress",
		"aria-label": "進みぐあい",
		children: [
			/* @__PURE__ */ m("div", {
				className: "ab-progress-head",
				children: [
					/* @__PURE__ */ p("h3", {
						className: "ab-progress-title",
						children: A.title || A.intent
					}),
					A.scope ? /* @__PURE__ */ p(t, {
						variant: "muted",
						children: A.scope
					}) : null,
					c.length > 1 ? /* @__PURE__ */ p("select", {
						"aria-label": "作業を選ぶ",
						value: k(A),
						onChange: (e) => h(e.target.value),
						children: c.map((e) => /* @__PURE__ */ m("option", {
							value: k(e),
							children: [e.intent, e.active ? "（今の作業）" : ""]
						}, k(e)))
					}) : null
				]
			}),
			A.stages.length > 0 ? /* @__PURE__ */ m("p", { children: [
				"やる段階 ",
				A.counts.planned,
				" のうち ",
				A.counts.completed,
				" が済み。",
				" ",
				/* @__PURE__ */ p("progress", {
					max: A.counts.planned,
					value: A.counts.completed,
					"aria-label": "済んだ段階"
				})
			] }) : /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: "段階の一覧を読めませんでした。"
			}),
			j ? /* @__PURE__ */ m("p", {
				"data-now": !0,
				children: [
					j,
					M ? " " : null,
					M ? /* @__PURE__ */ m("span", {
						"data-next": !0,
						children: [
							"次は「",
							x(M),
							"」です。"
						]
					}) : null
				]
			}) : null,
			A.unit && (!Ke(A) || $(A)) ? /* @__PURE__ */ m("p", {
				className: "ab-muted",
				children: [
					"今のユニット: ",
					A.unit.name,
					$(A) && A.walk?.stage ? `（${x(A.walk.stage)}）` : ""
				]
			}) : null,
			/* @__PURE__ */ p($e, {
				work: A,
				numbers: N
			}),
			A.stages.length > 0 ? /* @__PURE__ */ m("details", {
				className: "ab-stages",
				children: [/* @__PURE__ */ m("summary", { children: [
					"段階の一覧（",
					L.join("・"),
					"）"
				] }), F.map((e) => /* @__PURE__ */ m("div", {
					role: "group",
					"aria-label": S(e) || "そのほか",
					children: [
						/* @__PURE__ */ p("h4", { children: S(e) || "そのほか" }),
						A.stages.some((t) => t.phase === e && P.includes(t.name)) ? /* @__PURE__ */ m("p", {
							className: "ab-muted",
							"data-by-unit": !0,
							children: [
								Je(A, N) ? `番号 ${Je(A, N)} の段階` : "この段階",
								"は、ユニットごとに",
								P.length > 1 ? "順に" : "",
								"通ります。",
								$(A) ? null : "どのユニットが済んだかは、この画面では分かりません。"
							]
						}) : null,
						/* @__PURE__ */ p("ul", { children: A.stages.filter((t) => t.phase === e).map((e, n) => {
							let [r, i] = P.includes(e.name) && e !== $(A) ? ["aim", "ユニットごと"] : Ge(e, Pe(A) && e.name === qe(A));
							return /* @__PURE__ */ m("li", {
								className: "ab-stage",
								"data-kind": We(e),
								"aria-current": e.name === qe(A) ? "step" : void 0,
								children: [
									/* @__PURE__ */ p("span", {
										className: "ab-stage-number",
										children: N.get(e) ?? ""
									}),
									/* @__PURE__ */ p("span", {
										className: "ab-stage-name",
										children: x(e.name)
									}),
									b[e.name] ? /* @__PURE__ */ p("span", {
										className: "ab-stage-slug",
										children: e.name
									}) : null,
									/* @__PURE__ */ p(t, {
										variant: r,
										children: i
									})
								]
							}, `${n}:${e.name}`);
						}) })
					]
				}, e))]
			}) : null,
			A.current.updated ? /* @__PURE__ */ m("p", {
				className: "ab-muted",
				children: ["最後の更新: ", /* @__PURE__ */ p("time", {
					dateTime: A.current.updated,
					children: tt(A.current.updated)
				})]
			}) : null
		]
	});
}
function tt(e) {
	let t = new Date(e);
	return Number.isNaN(t.getTime()) ? e : t.toLocaleString("ja-JP", {
		dateStyle: "medium",
		timeStyle: "short"
	});
}
var nt = {
	selected: [],
	note: ""
};
function rt(e) {
	return {
		selected: [...e.selected],
		note: e.note
	};
}
function it(e) {
	return e.lettered || e.options.length === 0;
}
function at(e, t, n) {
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
function ot(e, t, n) {
	let r = e.lettered && e.options.some((e) => e.key === "X");
	return {
		selected: n.trim() && t.selected.length === 0 && r ? ["X"] : t.selected,
		note: n
	};
}
function st(e, t) {
	return t.note.trim() === e.note && t.selected.length === e.selected.length && t.selected.every((t, n) => t === e.selected[n]);
}
function ct(e, t) {
	return e.lettered && t.selected.includes("X") && !t.note.trim() ? "「その他」を選んだときは、内容を書いてください。" : null;
}
// src/QuestionCard.tsx
function lt({ item: e, busy: i = !1, error: a = null, onSave: c }) {
	let l = s(), [u, h] = d(() => rt(e));
	o(() => h(rt(e)), [e.id, e.answer]);
	let g = e.kind === "question" ? e.id : e.kind === "record" ? "記録" : "確認", _ = st(e, u), v = ct(e, u), y = u.selected.length === 0 && !u.note.trim();
	return /* @__PURE__ */ m("section", {
		className: "ab-card",
		"aria-labelledby": `${l}-title`,
		"data-open": e.writable && !e.answered,
		children: [
			/* @__PURE__ */ m("div", {
				className: "ab-head",
				children: [
					/* @__PURE__ */ p("span", {
						className: "ab-id",
						children: g
					}),
					e.tag ? /* @__PURE__ */ p(t, {
						variant: "muted",
						children: e.tag
					}) : null,
					e.writable ? /* @__PURE__ */ p(t, {
						variant: e.answered ? "ok" : "warn",
						children: e.answered ? "回答済み" : "未回答"
					}) : /* @__PURE__ */ p(t, {
						variant: "muted",
						children: "読むだけ"
					}),
					e.multiple ? /* @__PURE__ */ p(t, {
						variant: "aim",
						children: "いくつでも選べます"
					}) : null
				]
			}),
			/* @__PURE__ */ p("h3", {
				className: "ab-title",
				id: `${l}-title`,
				children: e.title
			}),
			e.context ? /* @__PURE__ */ p("div", {
				className: "ab-context",
				children: /* @__PURE__ */ p(r, {
					content: e.context,
					readOnlyCode: !0
				})
			}) : null,
			e.writable ? /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ m("fieldset", {
				className: "ab-options",
				disabled: i,
				children: [
					/* @__PURE__ */ p("legend", {
						className: "ab-hidden",
						children: e.title
					}),
					e.options.map((t) => {
						let n = u.selected.includes(t.key);
						return /* @__PURE__ */ m("label", {
							className: "ab-option",
							"data-picked": n,
							children: [
								/* @__PURE__ */ p("input", {
									type: e.multiple ? "checkbox" : "radio",
									name: `${l}-option`,
									checked: n,
									onChange: () => h(at(e, u, t.key))
								}),
								/* @__PURE__ */ p("span", {
									className: "ab-key",
									children: e.lettered ? t.key : ""
								}),
								/* @__PURE__ */ p("span", {
									className: "ab-text",
									children: t.text
								}),
								t.detail ? /* @__PURE__ */ p("div", {
									className: "ab-detail",
									children: /* @__PURE__ */ p(r, {
										content: t.detail,
										readOnlyCode: !0
									})
								}) : null
							]
						}, t.key);
					}),
					it(e) ? /* @__PURE__ */ m("label", {
						className: "ab-note",
						children: [e.options.length ? "その他・補足（1 行）" : "答え（1 行）", /* @__PURE__ */ p("input", {
							type: "text",
							value: u.note,
							maxLength: 2e3,
							onChange: (t) => h(ot(e, u, t.target.value))
						})]
					}) : null
				]
			}), /* @__PURE__ */ m("div", {
				className: "ab-foot",
				children: [
					/* @__PURE__ */ p(n, {
						primary: !0,
						busy: i,
						disabled: _ || v !== null,
						onClick: () => c(e.id, u),
						children: "保存"
					}),
					/* @__PURE__ */ p(n, {
						disabled: i || y,
						onClick: () => h(nt),
						children: "選択を外す"
					}),
					v ? /* @__PURE__ */ p("span", {
						className: "ab-warn",
						children: v
					}) : null,
					a ? /* @__PURE__ */ p("span", {
						className: "ab-warn",
						role: "alert",
						children: a
					}) : null
				]
			})] }) : /* @__PURE__ */ m(f, { children: [e.answer ? /* @__PURE__ */ p("div", {
				className: "ab-answer",
				children: e.answer
			}) : null, /* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: e.problem ? "この質問には答えの行がいくつもあります。ファイルを直してから答えてください。" : "AI-DLC が自分で書いた記録です。ここでは変えられません。"
			})] })
		]
	});
}
// src/QuestionsView.tsx
function ut({ project: e, board: t, again: r = 0, open: i = null, onCount: s, onSaved: c, ready: l = null, onTell: h }) {
	let [g, _] = d(null), [y, b] = d(null), [x, S] = d(null), [C, w] = d(null), [T, E] = d(null), [D, O] = d(null), k = u(0), A = u(0), j = u(null), M = u(null), N = a(async () => {
		let n = ++k.current;
		w(null);
		try {
			let r = await t.files(e);
			if (n !== k.current) return;
			_(r);
			let i = M.current !== null && r.some((e) => e.path === M.current) ? M.current : null;
			i !== null && (M.current = null), b((e) => i ?? (e && r.some((t) => t.path === e) ? e : (r.find((e) => e.unanswered > 0) ?? r[0])?.path ?? null));
		} catch (e) {
			if (n !== k.current) return;
			let t = v(e);
			_([]), b(null), w(t.code === "not_found" ? "このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。" : t.message);
		}
	}, [t, e]), P = a(async (n) => {
		let r = ++A.current;
		try {
			let i = await t.file(e, n);
			r === A.current && j.current === n && S(i);
		} catch (e) {
			r === A.current && j.current === n && w(v(e).message);
		}
	}, [t, e]);
	o(() => {
		_(null), S(null), b(null), N();
	}, [N]), o(() => {
		j.current = y, S(null), O(null), y && P(y);
	}, [y, P]), o(() => {
		i && (M.current = i.path, N());
	}, [i, N]);
	let F = () => {
		N(), y && P(y);
	}, I = u(!0);
	o(() => {
		I.current ? I.current = !1 : F();
	}, [r]);
	let L = async (n, r) => {
		if (x) {
			E(n), O(null);
			try {
				let i = await t.answer(e, x, n, r);
				j.current === i.path && (A.current += 1, S(i)), _((e) => e?.map((e) => e.path === i.path ? {
					...e,
					total: i.total,
					unanswered: i.unanswered
				} : e) ?? e), c?.();
			} catch (e) {
				let t = v(e);
				j.current === x.path && O({
					id: n,
					message: t.message
				}), t.status === 409 && P(x.path);
			} finally {
				E(null);
			}
		}
	}, R = (g ?? []).reduce((e, t) => e + t.unanswered, 0), z = u(s);
	return z.current = s, o(() => {
		z.current?.(R);
	}, [R]), /* @__PURE__ */ m(f, { children: [
		/* @__PURE__ */ m("div", {
			className: "ab-bar",
			children: [/* @__PURE__ */ p("span", {
				className: "ab-grow",
				role: "status",
				children: g === null ? "読み込んでいます…" : `未回答 ${R} 件`
			}), /* @__PURE__ */ p(n, {
				onClick: F,
				children: "更新"
			})]
		}),
		C ? /* @__PURE__ */ p("p", {
			className: "ab-notice",
			"data-tone": "error",
			role: "alert",
			children: C
		}) : null,
		l === null ? null : /* @__PURE__ */ m("p", {
			className: "ab-notice ab-next",
			"data-tone": "ok",
			children: [/* @__PURE__ */ m("span", { children: [
				"「",
				l,
				"」の質問に全部答えました。AI-DLC は、伝えられるまで答えを読みません。"
			] }), h ? /* @__PURE__ */ p(n, {
				primary: !0,
				onClick: h,
				children: "伝えるところへ"
			}) : null]
		}),
		g !== null && g.length === 0 && !C ? /* @__PURE__ */ p("p", {
			className: "ab-notice",
			children: "質問ファイルはまだありません。AI-DLC が質問を書くと、ここに並びます。"
		}) : null,
		g && g.length > 0 ? /* @__PURE__ */ m("div", {
			className: "ab-layout",
			children: [/* @__PURE__ */ p("nav", {
				className: "ab-files",
				"aria-label": "質問ファイル",
				children: g.map((e, t) => /* @__PURE__ */ p(dt, {
					entry: e,
					heading: t === 0 || g[t - 1].intent !== e.intent,
					current: e.path === y,
					onOpen: b
				}, e.path))
			}), /* @__PURE__ */ m("div", {
				className: "ab-cards",
				children: [
					x === null ? /* @__PURE__ */ p("p", {
						className: "ab-muted",
						children: "読み込んでいます…"
					}) : null,
					x && x.items.length === 0 ? /* @__PURE__ */ p("p", {
						className: "ab-muted",
						children: "このファイルに質問はありません。"
					}) : null,
					x?.items.map((e) => /* @__PURE__ */ p(lt, {
						item: e,
						busy: T === e.id,
						error: D?.id === e.id ? D.message : null,
						onSave: L
					}, e.id))
				]
			})]
		}) : null
	] });
}
function dt({ entry: e, heading: n, current: r, onOpen: i }) {
	let a = [e.phase, e.unit].filter(Boolean).join(" / ");
	return /* @__PURE__ */ m(f, { children: [n ? /* @__PURE__ */ p("div", {
		className: "ab-group",
		children: e.intent || "その他"
	}) : null, /* @__PURE__ */ m("button", {
		type: "button",
		className: "ab-file",
		"aria-current": r,
		onClick: () => i(e.path),
		children: [/* @__PURE__ */ m("span", {
			className: "ab-file-name",
			children: [e.stage, a ? /* @__PURE__ */ p("span", {
				className: "ab-file-sub",
				children: a
			}) : null]
		}), e.unanswered > 0 ? /* @__PURE__ */ m(t, {
			variant: "warn",
			children: ["未回答 ", e.unanswered]
		}) : e.total > 0 ? /* @__PURE__ */ p(t, {
			variant: "ok",
			children: "済"
		}) : null]
	})] });
}
// src/request.ts
var ft = "https://github.com/Sibakeny/aidlc-board/issues/new";
function pt(e) {
	let t = new URLSearchParams({ template: "request.yml" });
	return e && t.set("version", e), `${ft}?${t}`;
}
// src/InstallPanel.tsx
var mt = {
	claude: "Claude Code",
	codex: "Codex CLI",
	copilot: "GitHub Copilot",
	cursor: "Cursor",
	kiro: "Kiro CLI（v2）",
	"kiro-ide": "Kiro（Kiro IDE、Kiro CLI v3）",
	opencode: "opencode"
};
function ht(e) {
	return mt[e] ?? e;
}
var gt = [
	["create", "新しく作る"],
	["merge", "今あるファイルに書き足す"],
	["update", "今あるファイルを書きかえる"],
	["remove", "消す"],
	["preserve", "今のまま残す"]
];
function _t({ project: e, board: t, state: r, onDone: i, onStale: a }) {
	let o = s(), [c, l] = d(""), [u, f] = d(null), [h, g] = d(null), [_, y] = d(null), b = (e) => {
		l(e), f(null), y(null);
	}, x = async (n) => {
		g(n), y(null), i(null);
		try {
			if (n === "plan") f(await t.plan(e, c));
			else {
				let n = await t.install(e, c);
				f(null), i(n);
			}
		} catch (e) {
			let t = v(e);
			f(null), y(`${n === "plan" ? "書きこむ内容を出せませんでした。" : "導入できませんでした。"}${t.message}`), t.code === "already_set_up" && a();
		} finally {
			g(null);
		}
	};
	return /* @__PURE__ */ m("div", {
		className: "ab-choices ab-install",
		children: [
			/* @__PURE__ */ m("fieldset", { children: [/* @__PURE__ */ p("legend", { children: "AI-DLC を使う AI ツール" }), r.harnesses.map((e) => /* @__PURE__ */ m("label", {
				className: "ab-choice",
				"data-picked": c === e,
				children: [/* @__PURE__ */ p("input", {
					type: "radio",
					name: `${o}-harness`,
					value: e,
					checked: c === e,
					disabled: h !== null,
					onChange: () => b(e)
				}), /* @__PURE__ */ p("span", {
					className: "ab-choice-name",
					children: ht(e)
				})]
			}, e))] }),
			/* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: "この画面から始めるなら、Kiro Crew のチャットで使っているツールを選んでください。"
			}),
			/* @__PURE__ */ m("div", {
				className: "ab-foot",
				children: [/* @__PURE__ */ p(n, {
					busy: h === "plan",
					disabled: !c || h === "install",
					onClick: () => x("plan"),
					children: "書きこむ内容を見る"
				}), /* @__PURE__ */ p("span", {
					className: "ab-muted",
					children: "見るだけでは、何も書きません。"
				})]
			}),
			_ ? /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: _
			}) : null,
			u ? /* @__PURE__ */ p(vt, { plan: u }) : null,
			u?.ready ? /* @__PURE__ */ m("div", {
				className: "ab-foot",
				children: [/* @__PURE__ */ p(n, {
					primary: !0,
					busy: h === "install",
					disabled: h === "plan",
					onClick: () => x("install"),
					children: "導入する"
				}), /* @__PURE__ */ m("span", {
					className: "ab-muted",
					children: [
						"ファイルを書くのは aidlc です。上の数のほかに、AI-DLC の決まりの写しを ",
						/* @__PURE__ */ p("code", { children: "aidlc/active-memory/" }),
						" に置きます。そこに自分で置いた .md ファイルは、置きかわるか消えます。"
					]
				})]
			}) : null
		]
	});
}
function vt({ plan: e }) {
	if (e.ok === null) return /* @__PURE__ */ p("p", {
		className: "ab-warn",
		role: "alert",
		children: "aidlc の答えを読めませんでした。もう一度試してください。"
	});
	if (!e.ready) {
		let t = (e.counts?.conflict ?? 0) - e.conflicts.length;
		return /* @__PURE__ */ m("div", {
			className: "ab-plan",
			role: "alert",
			children: [
				/* @__PURE__ */ p("p", {
					className: "ab-warn",
					children: "このままでは導入できません。まだ何も書いていません。"
				}),
				e.conflicts.length > 0 ? /* @__PURE__ */ m(f, { children: [
					/* @__PURE__ */ p("p", { children: "AI-DLC が置くファイルと同じ場所に、もうファイルがあります。" }),
					/* @__PURE__ */ m("ul", {
						className: "ab-paths",
						children: [e.conflicts.map((e) => /* @__PURE__ */ p("li", { children: e }, e)), t > 0 ? /* @__PURE__ */ m("li", { children: [
							"ほか ",
							t,
							" 個"
						] }) : null]
					}),
					/* @__PURE__ */ p("p", { children: "残したいファイルは別の場所へ移してから、もう一度内容を見てください。" })
				] }) : null,
				e.message ? /* @__PURE__ */ m("p", {
					className: "ab-said",
					children: ["aidlc の答え: ", e.message]
				}) : null
			]
		});
	}
	let t = e.counts;
	return /* @__PURE__ */ m("div", {
		className: "ab-plan",
		role: "status",
		children: [
			/* @__PURE__ */ m("p", { children: [ht(e.harness), " 用の AI-DLC を、このプロジェクトのフォルダに入れます。まだ何も書いていません。"] }),
			t ? /* @__PURE__ */ p("dl", {
				className: "ab-facts",
				children: gt.filter(([e]) => t[e] > 0).map(([e, n]) => /* @__PURE__ */ m("div", {
					className: "ab-fact",
					children: [/* @__PURE__ */ p("dt", { children: n }), /* @__PURE__ */ m("dd", { children: [t[e], " 個"] })]
				}, e))
			}) : null,
			e.places.length > 0 ? /* @__PURE__ */ m("p", { children: ["書く場所: ", /* @__PURE__ */ p("span", {
				className: "ab-said",
				children: e.places.join("、")
			})] }) : null
		]
	});
}
function yt({ done: e }) {
	let { result: t, state: n } = e, r = t.message ? /* @__PURE__ */ m("span", {
		className: "ab-said",
		children: [" aidlc の答え: ", t.message]
	}) : null;
	return t.ok === !0 && n.installed === !0 ? /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ m("p", {
		className: "ab-ok",
		role: "status",
		children: [
			ht(t.harness),
			" 用の AI-DLC を入れました。次にすることは、aidlc の答えにあります。",
			r
		]
	}), t.notes.map((e) => /* @__PURE__ */ p("p", {
		className: "ab-warn",
		role: "alert",
		children: /* @__PURE__ */ m("span", {
			className: "ab-said",
			children: ["aidlc の注意: ", e]
		})
	}, e))] }) : /* @__PURE__ */ m("p", {
		className: "ab-warn",
		role: "alert",
		children: [t.ok === !1 ? "導入できませんでした。書きこむ内容をもう一度見てから、やり直してください。" : t.ok === null ? "導入できたかどうか、読めませんでした。上の表示を確かめてください。" : "aidlc は入れたと答えましたが、入ったことを確かめられませんでした。上の表示を確かめてください。", r]
	});
}
// src/SetupChoices.tsx
var bt = {
	scope: "スコープ",
	preset: "モデルの決まり"
}, xt = {
	scope: "flags",
	preset: "models"
}, St = {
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
function Ct({ project: e, board: t, state: r, onChanged: i }) {
	let a = s(), o = {
		scope: r.scope.value ?? "",
		preset: r.models.preset ?? ""
	}, [c, l] = d(o), [u, f] = d(!1), [h, g] = d(null), [_, y] = d(null), [b] = d(() => !o.scope && !o.preset), x = Object.keys(bt), S = Object.fromEntries(x.filter((e) => c[e] && c[e] !== o[e]).map((e) => [e, c[e]])), C = Object.keys(S).length > 0;
	return /* @__PURE__ */ m("details", {
		className: "ab-choices",
		open: b,
		children: [
			/* @__PURE__ */ p("summary", { children: "設定を変える" }),
			x.map((e) => /* @__PURE__ */ m("fieldset", { children: [/* @__PURE__ */ p("legend", { children: bt[e] }), r.choices[e].map((t) => /* @__PURE__ */ m("label", {
				className: "ab-choice",
				"data-picked": c[e] === t,
				children: [
					/* @__PURE__ */ p("input", {
						type: "radio",
						name: `${a}-${e}`,
						value: t,
						checked: c[e] === t,
						onChange: () => l((n) => ({
							...n,
							[e]: t
						}))
					}),
					/* @__PURE__ */ p("span", {
						className: "ab-choice-name",
						children: t
					}),
					St[e][t] ? /* @__PURE__ */ p("span", {
						className: "ab-choice-about",
						children: St[e][t]
					}) : null
				]
			}, t))] }, e)),
			/* @__PURE__ */ p("p", {
				className: "ab-muted",
				children: "プロジェクトの設定ファイルに書きます。git に入れると、チームで同じ設定になります。"
			}),
			/* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: /* @__PURE__ */ p(n, {
					primary: !0,
					busy: u,
					disabled: !C,
					onClick: async () => {
						f(!0), g(null), y(null);
						try {
							let n = await t.choose(e, S);
							g(n.results), i(n.state);
						} catch (e) {
							y(v(e).message);
						} finally {
							f(!1);
						}
					},
					children: "保存"
				})
			}),
			_ ? /* @__PURE__ */ m("p", {
				className: "ab-warn",
				role: "alert",
				children: ["保存できませんでした。", _]
			}) : null,
			h?.map((e) => /* @__PURE__ */ p(wt, {
				result: e,
				now: o[e.setting],
				unread: r.problems.includes(xt[e.setting])
			}, e.setting))
		]
	});
}
function wt({ result: e, now: t, unread: n }) {
	let r = bt[e.setting];
	if (e.ok === !0) {
		let i = n ? "変えたあとの状態は読めませんでした。上の表示を確かめてください。" : t === e.value ? null : `ただし、別の設定が先に効いています（今は ${t || "未設定"}）。`;
		return /* @__PURE__ */ m("p", {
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
	return /* @__PURE__ */ m("p", {
		className: "ab-warn",
		role: "alert",
		children: [e.ok === !1 ? `${r}は変えられませんでした。` : `${r}を変えられたかどうか、読めませんでした。上の表示を確かめてください。`, e.message ? /* @__PURE__ */ m("span", {
			className: "ab-said",
			children: [" aidlc の答え: ", e.message]
		}) : null]
	});
}
// src/StartPanel.tsx
var Tt = {
	not_a_directory: "このプロジェクトのフォルダが見つかりません。",
	sensitive_path: "このフォルダではチャットを開けません。",
	workspace_overlaps_data_home: "このフォルダではチャットを開けません。"
};
function Et({ project: e, chats: t, scope: r = null, works: i = null, inHand: a = null, onBegun: c }) {
	let l = s(), [h, g] = d(""), [_, y] = d(!1), [b, x] = d(null), [S, C] = d(null), [w, T] = d(null), [E, D] = d(!1), [O, k] = d(!1), A = u(null);
	o(() => {
		S?.how === "sent" && document.activeElement === document.body && A.current?.focus({ preventScroll: !0 });
	}, [S]), o(() => {
		T(null), k(!1), C((e) => e?.how === "sent" ? null : e);
	}, [a]);
	let j = w ?? a, M = j === null || E || h !== "", N = h.trim() !== "" && !_, P = K(r);
	return /* @__PURE__ */ m(f, { children: [j === null ? null : /* @__PURE__ */ m("section", {
		ref: A,
		tabIndex: -1,
		className: "ab-start",
		"aria-label": "始めた作業の「作りたいもの」",
		children: [
			/* @__PURE__ */ m("h3", {
				className: "ab-section-name",
				children: ["作りたいもの", w === null && j ? "（AI-DLC の記録から）" : ""]
			}),
			/* @__PURE__ */ p("p", {
				className: "ab-wish",
				children: j || "記録に書かれていません。"
			}),
			S?.how === "sent" ? /* @__PURE__ */ p("p", {
				className: "ab-ok",
				role: "status",
				children: w === null ? "送りました。AI-DLC が、今の作業の一部か、別の作業かを聞いたら、「対話」で「別の作業」と答えてください。そこで新しい作業になります。" : "始めました。AI-DLC の動きは「対話」に出ます。質問ができたら「質問」で答えます。"
			}) : null,
			M ? null : /* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: /* @__PURE__ */ p(n, {
					autoFocus: O,
					onClick: () => D(!0),
					children: "別の作業を新しく始める"
				})
			})
		]
	}), M ? /* @__PURE__ */ m("form", {
		className: "ab-start",
		"aria-label": "作りたいものから始める",
		onSubmit: async (n) => {
			if (n.preventDefault(), N) {
				y(!0), x(null), C(null);
				try {
					let n = await t.begin(e, h, P, i);
					C(n), n.how === "sent" && (T(a === null ? h.trim() : null), g(""), D(!1), k(!1)), (n.how === "sent" || n.how === "unsure") && c?.(n.key);
				} catch (e) {
					let t = v(e);
					x(Tt[t.code] ?? t.message);
				} finally {
					y(!1);
				}
			}
		},
		children: [
			/* @__PURE__ */ p("label", {
				htmlFor: l,
				children: j === null ? "作りたいもの" : "新しく作りたいもの"
			}),
			/* @__PURE__ */ p("textarea", {
				id: l,
				autoFocus: E,
				rows: 3,
				maxLength: ee,
				value: h,
				placeholder: "例: 社内の備品を予約できる小さな Web アプリ",
				onChange: (e) => g(e.target.value)
			}),
			/* @__PURE__ */ m("div", {
				className: "ab-foot",
				children: [
					/* @__PURE__ */ p(n, {
						primary: !0,
						type: "submit",
						busy: _,
						disabled: h.trim() === "",
						children: "AI-DLC を始める"
					}),
					j === null ? null : /* @__PURE__ */ p(n, {
						disabled: _,
						onClick: () => {
							D(!1), k(!0), g(""), x(null), C(null);
						},
						children: "やめる"
					}),
					/* @__PURE__ */ m("span", {
						className: "ab-muted",
						children: [
							"このプロジェクトの新しいチャットに送ります。",
							P ? `「スコープは ${P}」と、` : "",
							"「質問には、質問ファイルに書いて答える」と添えます。質問には、この画面の「質問」で答えます。",
							P ? "" : "スコープは添えません。AI-DLC が進め方を提案して、チャットで聞きます。",
							j === null ? "" : "今の作業があるので、AI-DLC は先に、その一部か、別の作業かを聞きます。"
						]
					})
				]
			}),
			b ? /* @__PURE__ */ m("p", {
				className: "ab-warn",
				role: "alert",
				children: ["チャットを開けませんでした。", b]
			}) : null,
			S?.how === "unsure" ? /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: "文が届いたか確かめられませんでした。「対話」で確かめてください。届いていれば、もう一度送らないでください。"
			}) : null,
			S?.how === "unsent" ? /* @__PURE__ */ m("p", {
				className: "ab-warn",
				role: "alert",
				children: [
					"チャットに文を送れませんでした。",
					S.reason ? `${S.reason} ` : "",
					"空のチャットが 1 つ残りました。もう一度押すと、新しいチャットで送ります。"
				]
			}) : null,
			S?.how === "draft" ? /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: "チャットのフォルダが、このプロジェクトと同じか確かめられませんでした。文は送っていません。チャットのフォルダを見てから、送ってください。"
			}) : null
		]
	}) : null] });
}
// src/SetupPanel.tsx
function Dt({ project: e, board: t, chats: n, works: r = null, wish: i = null, onBegun: a, onState: c, folded: l = !1 }) {
	let [h, g] = d(null), [_, y] = d(null), [b, x] = d(null), [S, C] = d(0), [w, T] = d(!1), E = s(), D = u(c);
	D.current = c, o(() => {
		D.current?.(h);
	}, [h]), o(() => {
		let n = !0;
		return g(null), y(null), t.setup(e).then((e) => n && g(e), (e) => n && y(v(e).message)), () => {
			n = !1;
		};
	}, [
		t,
		e,
		S
	]);
	let O = (e) => {
		x(e), e && g(e.state);
	}, k = _ ? "状態を読めませんでした" : h === null ? "読んでいます…" : h.installed ? [`スコープ ${h.problems.includes("flags") ? jt : h.scope.value ?? Mt}`, `モデルの決まり ${h.problems.includes("models") ? jt : h.models.preset ?? Mt}`].join("・") : "";
	return /* @__PURE__ */ m("div", {
		className: "ab-more",
		"data-folded": l ? "" : void 0,
		children: [l ? /* @__PURE__ */ m("button", {
			type: "button",
			className: "ab-fold",
			"aria-expanded": w,
			"aria-controls": E,
			onClick: () => T(!w),
			children: [/* @__PURE__ */ p("span", {
				className: "ab-fold-name",
				children: n ? "設定・作りたいもの" : "設定"
			}), k ? /* @__PURE__ */ p("span", {
				className: "ab-fold-facts",
				children: k
			}) : null]
		}) : null, /* @__PURE__ */ p("div", {
			id: E,
			hidden: l && !w,
			children: _ ? /* @__PURE__ */ p("section", {
				className: "ab-setup",
				"aria-label": "AI-DLC のセットアップ",
				children: /* @__PURE__ */ m("p", {
					role: "alert",
					children: ["セットアップの状態を読めませんでした。", _]
				})
			}) : /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ m(Nt, {
				state: h,
				children: [
					h && b ? /* @__PURE__ */ p(yt, { done: b }) : null,
					h?.installed ? /* @__PURE__ */ p(Ct, {
						project: e,
						board: t,
						state: h,
						onChanged: g
					}) : null,
					h?.installed === !1 && h.cli.found ? /* @__PURE__ */ p(_t, {
						project: e,
						board: t,
						state: h,
						onDone: O,
						onStale: () => C((e) => e + 1)
					}) : null
				]
			}), h?.installed && n ? /* @__PURE__ */ p(Et, {
				project: e,
				chats: n,
				scope: h.problems.includes("flags") ? null : h.scope.value,
				works: r,
				inHand: i,
				onBegun: a
			}) : null] })
		})]
	});
}
var Ot = {
	deciding: "決める",
	reviewing: "レビューする",
	"writing-up": "まとめる"
}, kt = {
	project: "チームの設定",
	local: "自分だけの設定",
	global: "この機械の設定"
}, At = {
	version: "ツールの版",
	flags: "スコープ",
	models: "モデルの決まり"
}, jt = "読めませんでした", Mt = "決めていません";
function Nt({ state: e, children: n }) {
	if (e === null) return /* @__PURE__ */ p("section", {
		className: "ab-setup",
		"aria-label": "AI-DLC のセットアップ",
		children: /* @__PURE__ */ p("p", {
			className: "ab-muted",
			children: "セットアップの状態を読んでいます…"
		})
	});
	let r = (t) => e.problems.includes(t), i = kt[e.scope.source], a = e.scope.value ? `${e.scope.value}${i ? `（${i}）` : ""}` : Mt;
	return /* @__PURE__ */ m("section", {
		className: "ab-setup",
		"aria-label": "AI-DLC のセットアップ",
		children: [
			/* @__PURE__ */ m("dl", {
				className: "ab-facts",
				children: [
					/* @__PURE__ */ m("div", {
						className: "ab-fact",
						children: [/* @__PURE__ */ p("dt", { children: "AI-DLC" }), /* @__PURE__ */ p("dd", { children: e.installed === null ? /* @__PURE__ */ p(t, {
							variant: "muted",
							children: "不明"
						}) : e.installed ? /* @__PURE__ */ p(t, {
							variant: "ok",
							children: "導入済み"
						}) : /* @__PURE__ */ p(t, {
							variant: "warn",
							children: "未導入"
						}) })]
					}),
					e.installed ? /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ m("div", {
						className: "ab-fact",
						children: [/* @__PURE__ */ p("dt", { children: "スコープ" }), /* @__PURE__ */ p("dd", { children: r("flags") ? jt : a })]
					}), /* @__PURE__ */ m("div", {
						className: "ab-fact",
						children: [/* @__PURE__ */ p("dt", { children: "モデルの決まり" }), /* @__PURE__ */ p("dd", { children: r("models") ? jt : e.models.preset ?? Mt })]
					})] }) : null,
					e.cli.found ? /* @__PURE__ */ m("div", {
						className: "ab-fact",
						children: [/* @__PURE__ */ p("dt", { children: "ツール" }), /* @__PURE__ */ p("dd", { children: e.cli.version ? `aidlc ${e.cli.version}` : "aidlc" })]
					}) : null
				]
			}),
			e.cli.found ? null : /* @__PURE__ */ p("p", { children: "この機械に AI-DLC のツール（aidlc）がありません。" }),
			e.cli.found && e.installed === !1 ? /* @__PURE__ */ p("p", { children: "このプロジェクトには、まだ AI-DLC が入っていません。" }) : null,
			e.installed === null || e.problems.length > 0 ? /* @__PURE__ */ m("p", {
				className: "ab-warn",
				role: "alert",
				children: [e.installed === null ? "このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。" : null, e.problems.length > 0 ? `aidlc から読めなかったもの: ${e.problems.map((e) => At[e] ?? e).join("、")}。` : null]
			}) : null,
			e.models.agents.length > 0 ? /* @__PURE__ */ m("details", { children: [/* @__PURE__ */ m("summary", { children: [
				"エージェントごとのモデルと強さ（",
				e.models.agents.length,
				"）"
			] }), /* @__PURE__ */ m("table", {
				className: "ab-table",
				children: [/* @__PURE__ */ p("thead", { children: /* @__PURE__ */ m("tr", { children: [
					/* @__PURE__ */ p("th", {
						scope: "col",
						children: "エージェント"
					}),
					/* @__PURE__ */ p("th", {
						scope: "col",
						children: "役割"
					}),
					/* @__PURE__ */ p("th", {
						scope: "col",
						children: "モデル"
					}),
					/* @__PURE__ */ p("th", {
						scope: "col",
						children: "強さ"
					})
				] }) }), /* @__PURE__ */ p("tbody", { children: e.models.agents.map((e) => /* @__PURE__ */ m("tr", { children: [
					/* @__PURE__ */ p("td", { children: e.agent }),
					/* @__PURE__ */ p("td", { children: Ot[e.group] ?? e.group }),
					/* @__PURE__ */ p("td", { children: e.model === "inherit" ? "チャットと同じ" : e.model }),
					/* @__PURE__ */ p("td", { children: e.effort })
				] }, e.agent)) })]
			})] }) : null,
			n
		]
	});
}
// src/styles.ts
var Pt = "\n.ab-page { --ab-ground: var(--bg); --ab-card: var(--card); --ab-well: var(--bg-elevated); --ab-track: var(--bg-hover); --ab-quiet: var(--muted); --ab-line: var(--border-strong, var(--border)); }\n@supports (color: oklab(from red l a b)) {\n  /* Dark themes: the page goes down a step. A card is as the theme has it, but never so near to black that the page cannot be told from it. */\n  .ab-page { --ab-ground: oklab(from var(--bg) calc(l - 0.05) a b); --ab-card: oklab(from var(--card) max(l, 0.195) a b); --ab-well: oklab(from var(--ab-card) calc(l - 0.03) a b); }\n  /* Light themes: the page goes down to a pale gray of the theme's hue, and no further, so that words on it stay easy to read. */\n  [data-mode=\"light\"] .ab-page { --ab-ground: oklab(from var(--bg) min(l, max(calc(l - 0.05), 0.94)) a b); --ab-track: color-mix(in srgb, var(--ab-ground) 94%, var(--text)); --ab-quiet: color-mix(in srgb, var(--muted) 60%, var(--text-strong, var(--text))); }\n}\n.ab-page { padding: 16px 24px 40px; overflow-y: auto; flex: 1; min-height: 0; background: var(--ab-ground); color: var(--text); }\n.ab-request { color: var(--text); font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }\n.ab-request:hover { color: var(--text-strong, var(--text)); }\n.ab-page input[type=\"radio\"], .ab-page input[type=\"checkbox\"] { accent-color: var(--accent); }\n.ab-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 16px; }\n.ab-path { font-family: var(--mono, monospace); font-size: 12px; color: var(--ab-quiet); overflow-wrap: anywhere; }\n.ab-grow { flex: 1; min-width: 0; }\n.ab-bar > [role=\"status\"] { flex: 1 0 auto; white-space: nowrap; }\n.ab-muted { color: var(--muted); font-size: 13px; }\n.ab-notice { border: 1px solid var(--ab-line); border-radius: 8px; padding: 10px 12px; margin: 0 0 12px; font-size: 13px; background: var(--ab-card); color: var(--text); }\n.ab-notice[data-tone=\"error\"] { border-color: var(--danger); }\n.ab-notice[data-tone=\"ok\"] { border-color: var(--ok, var(--border-strong, var(--border))); }\n.ab-next { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }\n.ab-next > span { flex: 1 1 240px; min-width: 0; }\n.ab-cards > .ab-muted { color: var(--ab-quiet); }\n.ab-layout { display: grid; grid-template-columns: minmax(200px, 280px) minmax(0, 1fr); gap: 20px; align-items: start; }\n@media (max-width: 760px) { .ab-layout { grid-template-columns: minmax(0, 1fr); } }\n.ab-files { display: flex; flex-direction: column; gap: 2px; padding: 10px 8px; border: 1px solid var(--ab-line); border-radius: 12px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); }\n.ab-group { font-size: 11px; color: var(--muted); margin: 12px 10px 4px; overflow-wrap: anywhere; }\n.ab-group:first-child { margin-top: 0; }\n.ab-file { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 7px 10px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }\n.ab-file:hover { background: var(--bg-hover); color: var(--text); }\n.ab-file[aria-current=\"true\"] { background: var(--accent-subtle); color: var(--text-strong); border-color: var(--border); }\n.ab-file-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }\n.ab-file-sub { display: block; font-size: 11px; color: var(--muted); }\n.ab-cards { display: flex; flex-direction: column; gap: 14px; min-width: 0; }\n.ab-card { border: 1px solid var(--ab-line); border-radius: 12px; padding: 16px 18px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); min-width: 0; }\n.ab-card[data-open=\"true\"] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent), var(--shadow-md, 0 0 0 0 transparent); }\n.ab-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-bottom: 6px; }\n.ab-id { font-family: var(--mono, monospace); font-size: 12px; color: var(--muted); }\n.ab-title { font-size: 15px; font-weight: 600; margin: 0 0 8px; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }\n.ab-context { font-size: 13px; margin-bottom: 10px; overflow-wrap: anywhere; }\n.ab-options { border: 0; padding: 0; margin: 0; min-width: 0; display: flex; flex-direction: column; gap: 6px; }\n.ab-option { display: grid; grid-template-columns: auto auto minmax(0, 1fr); gap: 4px 8px; align-items: baseline; padding: 8px 10px; border: 1px solid var(--ab-line); border-radius: 8px; cursor: pointer; background: var(--ab-well); color: var(--text); }\n.ab-option:hover { background: var(--bg-hover); color: var(--text); }\n.ab-option:hover, .ab-choice:hover { border-color: var(--muted); }\n.ab-option[data-picked=\"true\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-key { font-family: var(--mono, monospace); font-size: 12px; font-weight: 600; color: var(--muted); }\n.ab-text { font-size: 14px; overflow-wrap: anywhere; }\n.ab-detail { grid-column: 3; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-note { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; font-size: 12px; color: var(--muted); }\n.ab-note input { width: 100%; box-sizing: border-box; padding: 7px 10px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; }\n.ab-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }\n.ab-answer { font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; padding: 8px 10px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--ab-well); color: var(--text); }\n.ab-summary { padding: 8px 12px; margin: 0 0 8px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--ab-well); color: var(--text); font-size: 13px; overflow-wrap: anywhere; }\n.ab-summary[data-cut] { overflow: hidden; -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 48px), transparent); mask-image: linear-gradient(to bottom, #000 calc(100% - 48px), transparent); }\n.ab-summary-more { margin: 0 0 8px; }\n.ab-warn { color: var(--danger); font-size: 13px; }\n.ab-setup { border: 1px solid var(--ab-line); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); }\n.ab-facts { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0; }\n.ab-fact { display: flex; align-items: baseline; gap: 8px; margin: 0; }\n.ab-fact dt { font-size: 12px; color: var(--muted); }\n.ab-fact dd { margin: 0; font-size: 14px; }\n.ab-setup p { margin: 8px 0 0; font-size: 13px; }\n.ab-setup details { margin-top: 8px; font-size: 13px; }\n.ab-setup summary { cursor: pointer; color: var(--muted); }\n.ab-table { border-collapse: collapse; margin-top: 8px; font-size: 13px; }\n.ab-table th, .ab-table td { text-align: left; padding: 4px 16px 4px 0; border-bottom: 1px solid var(--border); }\n.ab-table th { font-weight: 500; color: var(--muted); font-size: 12px; }\n.ab-choices fieldset { border: 0; padding: 0; margin: 12px 0 0; min-width: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 6px; }\n.ab-choices legend { padding: 0; margin-bottom: 6px; font-size: 12px; color: var(--muted); }\n.ab-choice { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 8px; align-items: baseline; padding: 6px 10px; border: 1px solid var(--ab-line); border-radius: 8px; cursor: pointer; background: var(--ab-well); color: var(--text); }\n.ab-choice:hover { background: var(--bg-hover); color: var(--text); }\n.ab-choice[data-picked=\"true\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-choice-name { font-family: var(--mono, monospace); font-size: 13px; }\n.ab-choice-about { grid-column: 2; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-ok { color: var(--ok, var(--text)); font-size: 13px; }\n.ab-install { margin-top: 4px; }\n.ab-plan { border: 1px solid var(--ab-line); border-radius: 8px; padding: 10px 12px; margin-top: 12px; background: var(--ab-well); color: var(--text); }\n.ab-plan > :first-child { margin-top: 0; }\n.ab-plan .ab-facts { margin-top: 8px; }\n.ab-paths { margin: 6px 0 0; padding-left: 20px; font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }\n.ab-said { font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }\n.ab-typed { font-family: var(--mono, monospace); font-size: 12px; white-space: nowrap; letter-spacing: 0.06em; padding: 0 5px; border-radius: 4px; background: var(--bg-hover); color: var(--text); }\n.ab-start { border: 1px solid var(--ab-line); border-radius: 12px; padding: 14px 16px; margin-bottom: 16px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); display: flex; flex-direction: column; gap: 6px; }\n.ab-start label { font-size: 12px; color: var(--muted); }\n.ab-start textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; resize: vertical; }\n.ab-start:focus { outline: none; }\n.ab-start .ab-section-name { margin: 0; }\n.ab-start .ab-wish { margin: 0; font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--text-strong, var(--text)); }\n.ab-start .ab-foot { margin-top: 4px; }\n.ab-start p { margin: 4px 0 0; }\n.ab-progress { border: 1px solid var(--ab-line); border-radius: 12px; padding: 14px 18px; margin-bottom: 16px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); }\n.ab-progress p { margin: 8px 0 0; font-size: 13px; }\n.ab-progress-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }\n.ab-progress-title { flex: 1 1 240px; min-width: 0; margin: 0; font-size: 15px; font-weight: 600; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }\n.ab-progress select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }\n.ab-progress progress { -webkit-appearance: none; appearance: none; width: 220px; max-width: 100%; height: 8px; margin-left: 6px; border: 0; border-radius: 999px; overflow: hidden; vertical-align: middle; background: var(--bg-hover); color: var(--accent); }\n.ab-progress progress::-webkit-progress-bar { background: var(--bg-hover); }\n.ab-progress progress::-webkit-progress-value { background: var(--accent); border-radius: 999px; }\n.ab-progress progress::-moz-progress-bar { background: var(--accent); border-radius: 999px; }\n.ab-steps { list-style: none; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px 24px; padding: 12px 0 2px; margin: 12px 0 0; border-top: 1px solid var(--border); font-size: 13px; }\n.ab-steps-phase { display: flex; flex-direction: column; gap: 8px; min-width: 0; }\n.ab-steps-head { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }\n.ab-steps-phase[aria-current=\"step\"] > .ab-steps-head { font-weight: 600; color: var(--text-strong, var(--text)); }\n.ab-steps-status { font-weight: 400; color: var(--muted); }\n.ab-steps-status::before { content: \"·\"; margin-right: 6px; }\n.ab-steps-track { list-style: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 0; padding: 0; margin: 0; }\n.ab-step { display: flex; align-items: center; min-width: 0; min-height: 32px; }\n/* The line is drawn after a step, not before the next one: where the row wraps, the end of a line says that it goes on. */\n.ab-step:not(:last-child)::after { content: \"\"; flex: none; width: 12px; height: 2px; background: var(--border); background: color-mix(in srgb, var(--muted) 60%, transparent); }\n.ab-step[data-step=\"done\"]:not(:last-child)::after { background: var(--ok, var(--accent)); }\n.ab-step-dot { box-sizing: border-box; flex: none; width: 22px; height: 22px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; border: 1.5px solid var(--border); border-color: color-mix(in srgb, var(--muted) 70%, transparent); background: var(--ab-card); color: var(--muted); font-size: 11px; font-weight: 500; line-height: 1; font-variant-numeric: tabular-nums; }\n.ab-step[data-step=\"done\"] .ab-step-dot { border-color: var(--ok, var(--accent)); color: var(--ok, var(--text)); }\n.ab-step-now { display: inline-flex; align-items: center; gap: 6px; min-width: 0; padding: 3px 10px 3px 3px; border: 1.5px solid var(--accent); border-radius: 999px; background: var(--accent-subtle); color: var(--text-strong, var(--text)); font-weight: 600; overflow-wrap: anywhere; }\n.ab-step-span { width: auto; min-width: 22px; padding: 0 6px; border-radius: 999px; }\n.ab-stages [data-by-unit] { margin: 0 0 4px; font-size: 12px; }\n.ab-step-name { flex: 0 1 auto; word-break: keep-all; }\n.ab-step-unit { flex: 1 1 0; min-width: min(8ch, 100%); font-weight: 400; font-family: var(--mono, monospace); font-size: 11px; color: var(--muted); }\n.ab-step-now .ab-step-dot { border-color: var(--accent); color: var(--card-fg, var(--text)); }\n.ab-progress [data-next] { display: inline-block; color: var(--muted); }\n.ab-progress details { margin-top: 10px; font-size: 13px; }\n.ab-progress summary { cursor: pointer; color: var(--muted); }\n.ab-stages h4 { margin: 12px 0 4px; font-size: 12px; font-weight: 500; color: var(--muted); }\n.ab-stages ul { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 2px 12px; align-items: start; }\n.ab-stage { display: flex; align-items: baseline; gap: 8px; padding: 4px 8px; border: 1px solid transparent; border-radius: 8px; }\n.ab-stage[aria-current=\"step\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-stage-number { flex: none; width: 2ch; text-align: right; font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }\n.ab-stage-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }\n.ab-stage[data-kind=\"left\"] .ab-stage-name, .ab-stage[data-kind=\"skipped\"] .ab-stage-name { color: var(--muted); }\n.ab-stage-slug { font-family: var(--mono, monospace); font-size: 11px; color: var(--muted); }\n.ab-tabs { display: flex; flex-wrap: wrap; gap: 4px; width: fit-content; max-width: 100%; box-sizing: border-box; padding: 4px; margin: 24px 0 16px; border: 1px solid var(--ab-line); border-radius: 12px; background: var(--ab-track); color: var(--text); }\n.ab-tab { display: inline-flex; align-items: center; gap: 6px; padding: 6px 16px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--ab-quiet); font: inherit; font-size: 14px; cursor: pointer; }\n.ab-tab:hover { color: var(--text); }\n.ab-tab[aria-selected=\"true\"] { border-color: var(--border-strong, var(--border)); background: var(--ab-card); color: var(--text-strong, var(--text)); font-weight: 600; box-shadow: var(--shadow-sm, none); }\n.ab-count { min-width: 18px; padding: 0 5px; border: 1px solid var(--warn); border-radius: 999px; background: var(--ab-card); color: var(--warn); font-size: 11px; font-weight: 600; line-height: 16px; text-align: center; font-variant-numeric: tabular-nums; }\n.ab-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--ab-quiet); }\n.ab-bar select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--ab-card); color: var(--text); font: inherit; font-size: 13px; }\n.ab-subgroup { font-size: 12px; font-weight: 600; color: var(--text); margin: 8px 10px 2px; overflow-wrap: anywhere; }\n.ab-doc { min-height: 96px; overflow-wrap: anywhere; }\n.ab-doc-head { margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid var(--border); font-size: 13px; }\n.ab-doc-head p { margin: 0 0 4px; }\n.ab-doc-missing p { margin: 0 0 8px; font-size: 13px; }\n.ab-doc-missing p:last-child { margin-bottom: 0; }\n.ab-chat { height: min(70vh, 640px); min-height: 360px; display: flex; flex-direction: column; }\n/* The dashboard draws the chat from the theme's own names: here they stand for the card, and for what lies in it. */\n.ab-chat { --bg: var(--ab-card); --card: var(--ab-well); --bg-accent: var(--ab-well); --border: var(--ab-line); border-radius: 12px; box-shadow: var(--shadow-sm, none); }\n.ab-chat > * { flex: 1 1 auto; min-height: 0; }\n.ab-approvals { margin-bottom: 20px; }\n.ab-approvals:focus { outline: none; }\n.ab-section-name { margin: 0 0 8px; font-size: 12px; font-weight: 600; color: var(--ab-quiet); }\n.ab-reply { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--border); }\n.ab-reply > :first-child { margin-top: 0; }\n.ab-reply select { max-width: 100%; padding: 5px 8px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }\n.ab-reply textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--ab-line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; resize: none; }\n.ab-card > .ab-ok, .ab-card > .ab-warn, .ab-card > .ab-muted { margin: 10px 0 0; }\n.ab-review { margin-top: 20px; padding: 14px 16px; border: 1px solid var(--accent); border-radius: 10px; background: var(--ab-card); color: var(--text); }\n.ab-review > .ab-ok, .ab-review > .ab-warn, .ab-review > .ab-muted { margin: 10px 0 0; }\n.ab-link { padding: 0; margin: 0; border: 0; background: transparent; color: var(--accent); font: inherit; font-size: 13px; text-decoration: underline; cursor: pointer; }\n.ab-review [data-more] { margin-left: 8px; }\n.ab-link:hover { color: var(--text-strong, var(--text)); }\n.ab-guide { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 14px 18px 14px 16px; margin-bottom: 20px; border: 1px solid var(--ab-line); border-left: 4px solid var(--muted); border-radius: 12px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-md, none); }\n.ab-guide[data-turn=\"you\"] { border-color: var(--warn); background: linear-gradient(var(--warn-subtle, transparent), var(--warn-subtle, transparent)), var(--ab-card); }\n.ab-guide[data-turn=\"aidlc\"] { border-color: var(--aim, var(--accent)); background: linear-gradient(var(--aim-subtle, transparent), var(--aim-subtle, transparent)), var(--ab-card); }\n.ab-guide-mark { display: inline-flex; align-items: center; gap: 6px; flex: none; padding: 3px 12px; border: 1.5px solid currentColor; border-radius: 999px; color: var(--muted); font-size: 13px; font-weight: 700; white-space: nowrap; }\n.ab-guide[data-turn=\"you\"] .ab-guide-mark { color: var(--warn); }\n.ab-guide[data-turn=\"aidlc\"] .ab-guide-mark { color: var(--aim, var(--accent)); }\n.ab-guide-mark[data-live]::before { content: \"\"; width: 7px; height: 7px; border-radius: 50%; background: currentColor; animation: ab-live 1.6s ease-in-out infinite; }\n@keyframes ab-live { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }\n@media (prefers-reduced-motion: reduce) { .ab-guide-mark[data-live]::before { animation: none; } }\n.ab-guide-text { flex: 1 1 320px; min-width: 0; }\n.ab-guide-title { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }\n.ab-guide-text p { margin: 2px 0 0; font-size: 13px; overflow-wrap: anywhere; }\n.ab-guide-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }\n.ab-guide-ask { flex: 1 0 100%; min-width: 0; }\n.ab-guide-ask > .ab-foot { margin-top: 0; }\n.ab-guide-ask > .ab-ok, .ab-guide-ask > .ab-warn, .ab-guide-ask > .ab-muted { margin: 10px 0 0; }\n.ab-fold { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; width: 100%; box-sizing: border-box; padding: 10px 14px; margin-bottom: 16px; border: 1px solid var(--ab-line); border-radius: 12px; background: var(--ab-card); color: var(--card-fg, var(--text)); box-shadow: var(--shadow-sm, none); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }\n.ab-fold:hover { background: var(--bg-hover); color: var(--text); }\n.ab-fold::before { content: \"▸\"; color: var(--muted); }\n.ab-fold[aria-expanded=\"true\"]::before { content: \"▾\"; }\n.ab-fold-name { font-weight: 600; color: var(--text-strong, var(--text)); }\n.ab-fold-facts { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }\n.ab-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }\n", Ft = "aidlc-board:project", It = [
	["questions", "質問"],
	["documents", "文書"],
	["chat", "対話"]
];
function Lt(t) {
	return e[t];
}
function Rt() {
	try {
		return window.localStorage.getItem(Ft) ?? "";
	} catch {
		return "";
	}
}
function zt() {
	let t = e.useAppApi(), r = l(() => g(t), [t]), [o, c] = d(Rt), [h, _] = d(!1), [v, y] = d(""), b = u(null), [S, C] = d("questions"), [w, T] = d(["questions"]), E = u(null), D = (e) => {
		C(e), T((t) => t.includes(e) ? t : [...t, e]);
	}, O = (e) => {
		let t = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (!t) return;
		e.preventDefault();
		let n = It[(It.findIndex(([e]) => e === S) + t + It.length) % It.length][0];
		D(n), E.current?.querySelector(`#ab-tab-${n}`)?.focus();
	}, k = Lt("useChatLauncher")?.().openChat, A = Lt("useAppInfo")?.()?.version, j = Lt("useHostSessions")?.(), M = u(j);
	M.current = j;
	let N = j?.can.send === !0, P = l(() => N ? (e, t) => M.current.send(e, t) : void 0, [N]), F = l(() => k ? re(t, k, P) : null, [
		t,
		k,
		P
	]), [I, L] = d(0), R = a(() => L((e) => e + 1), []), [z, B] = d(null), V = (e, t = "sent") => {
		B({
			key: e,
			sure: t === "sent"
		}), D("chat");
	}, [H, U] = d(0), ee = a(() => U((e) => e + 1), []), [W, G] = d(null), te = a((e) => G(e), []), ne = l(() => (W?.approvals ?? []).filter((e) => e.kind === "gate"), [W]), [K, q] = d(null), [J, Y] = d(null), [X, ie] = d(0), ae = s(), Z = (W?.approvals ?? []).find((e) => e.kind === "answers" && e.open === 0), oe = Z ? x(Z.stage) : null, se = u(null), ce = () => {
		let e = se.current?.querySelector(".ab-approvals");
		e?.focus(), e?.scrollIntoView?.({ block: "start" });
	}, [le, ue] = d(null), de = (e) => {
		e && ue({ path: e }), D("questions");
	}, [fe, pe] = d(null), me = (e) => {
		e && pe({ ...e }), D("documents");
	}, he = (Lt("APP_SDK_LEVEL") ?? 0) >= 7 ? Lt("ProjectPicker") : void 0, ge = Lt("ChatEmbed"), _e = (e) => {
		c(e), _(!1), B(null), G(null), ue(null), pe(null), q(null), Y(null), ie(0);
		try {
			window.localStorage.setItem(Ft, e);
		} catch {}
	}, ve = (e) => {
		e.preventDefault(), v.trim() && _e(v.trim());
	}, ye = Fe(J), xe = /* @__PURE__ */ p(He, {
		project: o,
		known: {
			setup: K,
			records: J,
			waiting: W
		},
		chats: F,
		send: P,
		again: I,
		sent: z,
		onChat: () => D("chat"),
		onAgain: R,
		onAnswered: V
	}, `guide:${o}`), Se = /* @__PURE__ */ p("div", {
		hidden: J === null,
		children: /* @__PURE__ */ p(Dt, {
			project: o,
			board: r,
			chats: F,
			works: J?.length ?? null,
			onBegun: V,
			onState: q,
			folded: ye !== null,
			wish: ye && (ye.wish || ye.title)
		}, `setup:${o}`)
	}), we = /* @__PURE__ */ p(be, {
		project: o,
		board: r,
		chats: F,
		send: P,
		again: I + H,
		onDocuments: me,
		onQuestions: de,
		onChat: () => D("chat"),
		onAnswered: V,
		onFound: te
	}, `approvals:${o}`), Q = /* @__PURE__ */ p(et, {
		project: o,
		board: r,
		again: I,
		onFound: Y
	}, `progress:${o}`), Te = /* @__PURE__ */ m("div", { children: [
		/* @__PURE__ */ p("div", {
			className: "ab-tabs",
			role: "tablist",
			"aria-label": "見るもの",
			ref: E,
			onKeyDown: O,
			children: It.map(([e, t]) => /* @__PURE__ */ m("button", {
				type: "button",
				role: "tab",
				id: `ab-tab-${e}`,
				className: "ab-tab",
				"aria-selected": S === e,
				"aria-controls": `ab-panel-${e}`,
				tabIndex: S === e ? 0 : -1,
				title: e === "questions" && X > 0 ? `未回答 ${X} 件` : void 0,
				"aria-describedby": e === "questions" && X > 0 ? ae : void 0,
				onClick: () => D(e),
				children: [t, e === "questions" && X > 0 ? /* @__PURE__ */ p("span", {
					className: "ab-count",
					"aria-hidden": "true",
					children: X
				}) : null]
			}, e))
		}),
		X > 0 ? /* @__PURE__ */ m("span", {
			className: "ab-hidden",
			id: ae,
			children: [
				"未回答 ",
				X,
				" 件"
			]
		}) : null,
		/* @__PURE__ */ p("div", {
			role: "tabpanel",
			id: "ab-panel-questions",
			"aria-labelledby": "ab-tab-questions",
			hidden: S !== "questions",
			children: /* @__PURE__ */ p(ut, {
				project: o,
				board: r,
				again: I,
				open: le,
				onCount: ie,
				onSaved: ee,
				ready: oe,
				onTell: ce
			}, o)
		}),
		/* @__PURE__ */ p("div", {
			role: "tabpanel",
			id: "ab-panel-documents",
			"aria-labelledby": "ab-tab-documents",
			hidden: S !== "documents",
			children: w.includes("documents") ? /* @__PURE__ */ p(Ae, {
				project: o,
				board: r,
				again: I,
				show: fe,
				review: {
					work: W?.work ?? null,
					gates: ne,
					chats: F,
					send: P,
					onAnswered: V
				}
			}, `documents:${o}`) : null
		}),
		/* @__PURE__ */ p("div", {
			role: "tabpanel",
			id: "ab-panel-chat",
			"aria-labelledby": "ab-tab-chat",
			hidden: S !== "chat",
			children: w.includes("chat") ? /* @__PURE__ */ p(Ce, {
				project: o,
				chats: F,
				Embed: ge,
				shown: S === "chat",
				sent: z,
				onTurnEnd: R
			}, `chat:${o}`) : null
		})
	] });
	return /* @__PURE__ */ m(f, { children: [
		/* @__PURE__ */ p("style", { children: Pt }),
		/* @__PURE__ */ p(i, {
			title: "AI-DLC ボード",
			subtitle: "作りたいものから始めて、AI-DLC の質問に画面で答えます",
			actions: /* @__PURE__ */ m("a", {
				className: "ab-request",
				href: pt(A),
				target: "_blank",
				rel: "noopener noreferrer",
				children: ["GitHub で要望・不具合を送る", /* @__PURE__ */ p("span", {
					className: "ab-hidden",
					children: "（別の画面で開きます）"
				})]
			})
		}),
		/* @__PURE__ */ m("div", {
			className: "ab-page",
			ref: se,
			children: [/* @__PURE__ */ m("div", {
				className: "ab-bar",
				children: [/* @__PURE__ */ p("span", {
					className: "ab-path ab-grow",
					children: o || "プロジェクトを選んでください"
				}), he ? /* @__PURE__ */ m(f, { children: [/* @__PURE__ */ p(n, {
					ref: b,
					onClick: () => _(!0),
					children: "プロジェクトを選ぶ"
				}), /* @__PURE__ */ p(he, {
					open: h,
					onOpenChange: _,
					anchorRef: b,
					startPath: o,
					onSelect: _e
				})] }) : /* @__PURE__ */ m("form", {
					className: "ab-bar",
					onSubmit: ve,
					children: [/* @__PURE__ */ m("label", {
						className: "ab-note",
						children: ["プロジェクトのフォルダ（絶対パス）", /* @__PURE__ */ p("input", {
							type: "text",
							value: v,
							onChange: (e) => y(e.target.value)
						})]
					}), /* @__PURE__ */ p(n, {
						type: "submit",
						children: "開く"
					})]
				})]
			}), o ? /* @__PURE__ */ m(f, { children: [
				xe,
				Se,
				we,
				Q,
				Te
			] }) : null]
		})
	] });
}
export { zt as default };
