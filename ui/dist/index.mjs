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
// src/chats.ts
var v = 4e3;
function y(e) {
	return `AI-DLC を始めてください。作りたいもの:\n\n${e.trim()}`;
}
function b(e) {
	return e.replace(/[\\/]+$/, "") || e;
}
function x(e, t) {
	return { async begin(n, r) {
		let i = await e.post("/api/chat/slots", { project: n });
		if (typeof i?.key != "string" || !i.key) throw Error("the dashboard did not open a chat");
		let a = typeof i.project == "string" && b(i.project) === b(n);
		return t({
			slotKey: i.key,
			message: y(r),
			...a ? {} : { autoSend: !1 }
		}), a ? "sent" : "draft";
	} };
}
var S = {
	selected: [],
	note: ""
};
function C(e) {
	return {
		selected: [...e.selected],
		note: e.note
	};
}
function w(e) {
	return e.lettered || e.options.length === 0;
}
function T(e, t, n) {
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
function E(e, t, n) {
	let r = e.lettered && e.options.some((e) => e.key === "X");
	return {
		selected: n.trim() && t.selected.length === 0 && r ? ["X"] : t.selected,
		note: n
	};
}
function D(e, t) {
	return t.note.trim() === e.note && t.selected.length === e.selected.length && t.selected.every((t, n) => t === e.selected[n]);
}
function O(e, t) {
	return e.lettered && t.selected.includes("X") && !t.note.trim() ? "「その他」を選んだときは、内容を書いてください。" : null;
}
// src/QuestionCard.tsx
function k({ item: e, busy: i = !1, error: a = null, onSave: c }) {
	let l = s(), [m, h] = u(() => C(e));
	o(() => h(C(e)), [e.id, e.answer]);
	let g = e.kind === "question" ? e.id : e.kind === "record" ? "記録" : "確認", _ = D(e, m), v = O(e, m), y = m.selected.length === 0 && !m.note.trim();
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
									onChange: () => h(T(e, m, t.key))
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
					w(e) ? /* @__PURE__ */ p("label", {
						className: "ab-note",
						children: [e.options.length ? "その他・補足（1 行）" : "答え（1 行）", /* @__PURE__ */ f("input", {
							type: "text",
							value: m.note,
							maxLength: 2e3,
							onChange: (t) => h(E(e, m, t.target.value))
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
						onClick: () => h(S),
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
function A({ project: e, board: t }) {
	let [r, i] = u(null), [s, c] = u(null), [m, h] = u(null), [g, v] = u(null), [y, b] = u(null), [x, S] = u(null), C = l(0), w = l(0), T = l(null), E = a(async () => {
		let n = ++C.current;
		v(null);
		try {
			let r = await t.files(e);
			if (n !== C.current) return;
			i(r), c((e) => e && r.some((t) => t.path === e) ? e : (r.find((e) => e.unanswered > 0) ?? r[0])?.path ?? null);
		} catch (e) {
			if (n !== C.current) return;
			let t = _(e);
			i([]), c(null), v(t.code === "not_found" ? "このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。" : t.message);
		}
	}, [t, e]), D = a(async (n) => {
		let r = ++w.current;
		try {
			let i = await t.file(e, n);
			r === w.current && T.current === n && h(i);
		} catch (e) {
			r === w.current && T.current === n && v(_(e).message);
		}
	}, [t, e]);
	o(() => {
		i(null), h(null), c(null), E();
	}, [E]), o(() => {
		T.current = s, h(null), S(null), s && D(s);
	}, [s, D]);
	let O = () => {
		E(), s && D(s);
	}, A = async (n, r) => {
		if (m) {
			b(n), S(null);
			try {
				let a = await t.answer(e, m, n, r);
				T.current === a.path && (w.current += 1, h(a)), i((e) => e?.map((e) => e.path === a.path ? {
					...e,
					total: a.total,
					unanswered: a.unanswered
				} : e) ?? e);
			} catch (e) {
				let t = _(e);
				T.current === m.path && S({
					id: n,
					message: t.message
				}), t.status === 409 && D(m.path);
			} finally {
				b(null);
			}
		}
	}, j = (r ?? []).reduce((e, t) => e + t.unanswered, 0);
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ p("div", {
			className: "ab-bar",
			children: [/* @__PURE__ */ f("span", {
				className: "ab-grow",
				role: "status",
				children: r === null ? "読み込んでいます…" : `未回答 ${j} 件`
			}), /* @__PURE__ */ f(n, {
				onClick: O,
				children: "更新"
			})]
		}),
		g ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			"data-tone": "error",
			role: "alert",
			children: g
		}) : null,
		r !== null && r.length === 0 && !g ? /* @__PURE__ */ f("p", {
			className: "ab-notice",
			children: "質問ファイルはまだありません。AI-DLC が質問を書くと、ここに並びます。"
		}) : null,
		r && r.length > 0 ? /* @__PURE__ */ p("div", {
			className: "ab-layout",
			children: [/* @__PURE__ */ f("nav", {
				className: "ab-files",
				"aria-label": "質問ファイル",
				children: r.map((e, t) => /* @__PURE__ */ f(ee, {
					entry: e,
					heading: t === 0 || r[t - 1].intent !== e.intent,
					current: e.path === s,
					onOpen: c
				}, e.path))
			}), /* @__PURE__ */ p("div", {
				className: "ab-cards",
				children: [
					m === null ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "読み込んでいます…"
					}) : null,
					m && m.items.length === 0 ? /* @__PURE__ */ f("p", {
						className: "ab-muted",
						children: "このファイルに質問はありません。"
					}) : null,
					m?.items.map((e) => /* @__PURE__ */ f(k, {
						item: e,
						busy: y === e.id,
						error: x?.id === e.id ? x.message : null,
						onSave: A
					}, e.id))
				]
			})]
		}) : null
	] });
}
function ee({ entry: e, heading: n, current: r, onOpen: i }) {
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
var j = {
	claude: "Claude Code",
	codex: "Codex CLI",
	copilot: "GitHub Copilot",
	cursor: "Cursor",
	kiro: "Kiro CLI（v2）",
	"kiro-ide": "Kiro（Kiro IDE、Kiro CLI v3）",
	opencode: "opencode"
};
function M(e) {
	return j[e] ?? e;
}
var N = [
	["create", "新しく作る"],
	["merge", "今あるファイルに書き足す"],
	["update", "今あるファイルを書きかえる"],
	["remove", "消す"],
	["preserve", "今のまま残す"]
];
function P({ project: e, board: t, state: r, onDone: i, onStale: a }) {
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
					children: M(e)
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
			d ? /* @__PURE__ */ f(F, { plan: d }) : null,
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
function F({ plan: e }) {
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
			/* @__PURE__ */ p("p", { children: [M(e.harness), " 用の AI-DLC を、このプロジェクトのフォルダに入れます。まだ何も書いていません。"] }),
			t ? /* @__PURE__ */ f("dl", {
				className: "ab-facts",
				children: N.filter(([e]) => t[e] > 0).map(([e, n]) => /* @__PURE__ */ p("div", {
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
function I({ done: e }) {
	let { result: t, state: n } = e, r = t.message ? /* @__PURE__ */ p("span", {
		className: "ab-said",
		children: [" aidlc の答え: ", t.message]
	}) : null;
	return t.ok === !0 && n.installed === !0 ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("p", {
		className: "ab-ok",
		role: "status",
		children: [
			M(t.harness),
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
var L = {
	scope: "スコープ",
	preset: "モデルの決まり"
}, R = {
	scope: "flags",
	preset: "models"
}, z = {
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
function B({ project: e, board: t, state: r, onChanged: i }) {
	let a = s(), o = {
		scope: r.scope.value ?? "",
		preset: r.models.preset ?? ""
	}, [c, l] = u(o), [d, m] = u(!1), [h, g] = u(null), [v, y] = u(null), [b] = u(() => !o.scope && !o.preset), x = Object.keys(L), S = Object.fromEntries(x.filter((e) => c[e] && c[e] !== o[e]).map((e) => [e, c[e]])), C = Object.keys(S).length > 0;
	return /* @__PURE__ */ p("details", {
		className: "ab-choices",
		open: b,
		children: [
			/* @__PURE__ */ f("summary", { children: "設定を変える" }),
			x.map((e) => /* @__PURE__ */ p("fieldset", { children: [/* @__PURE__ */ f("legend", { children: L[e] }), r.choices[e].map((t) => /* @__PURE__ */ p("label", {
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
					z[e][t] ? /* @__PURE__ */ f("span", {
						className: "ab-choice-about",
						children: z[e][t]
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
			h?.map((e) => /* @__PURE__ */ f(V, {
				result: e,
				now: o[e.setting],
				unread: r.problems.includes(R[e.setting])
			}, e.setting))
		]
	});
}
function V({ result: e, now: t, unread: n }) {
	let r = L[e.setting];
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
var H = {
	not_a_directory: "このプロジェクトのフォルダが見つかりません。",
	sensitive_path: "このフォルダではチャットを開けません。",
	workspace_overlaps_data_home: "このフォルダではチャットを開けません。"
};
function U({ project: e, chats: t }) {
	let r = s(), [i, a] = u(""), [o, c] = u(!1), [l, d] = u(null), [m, h] = u(!1), g = i.trim() !== "" && !o;
	return /* @__PURE__ */ p("form", {
		className: "ab-start",
		"aria-label": "作りたいものから始める",
		onSubmit: async (n) => {
			if (n.preventDefault(), g) {
				c(!0), d(null), h(!1);
				try {
					await t.begin(e, i) === "draft" && h(!0);
				} catch (e) {
					let t = _(e);
					d(H[t.code] ?? t.message);
				} finally {
					c(!1);
				}
			}
		},
		children: [
			/* @__PURE__ */ f("label", {
				htmlFor: r,
				children: "作りたいもの"
			}),
			/* @__PURE__ */ f("textarea", {
				id: r,
				rows: 3,
				maxLength: v,
				value: i,
				placeholder: "例: 社内の備品を予約できる小さな Web アプリ",
				onChange: (e) => a(e.target.value)
			}),
			/* @__PURE__ */ p("div", {
				className: "ab-foot",
				children: [/* @__PURE__ */ f(n, {
					primary: !0,
					type: "submit",
					busy: o,
					disabled: i.trim() === "",
					children: "チャットで始める"
				}), /* @__PURE__ */ f("span", {
					className: "ab-muted",
					children: "このプロジェクトの新しいチャットに送ります。続きは AI-DLC が質問します。"
				})]
			}),
			l ? /* @__PURE__ */ p("p", {
				className: "ab-warn",
				role: "alert",
				children: ["チャットを開けませんでした。", l]
			}) : null,
			m ? /* @__PURE__ */ f("p", {
				className: "ab-warn",
				role: "alert",
				children: "チャットのフォルダが、このプロジェクトと同じか確かめられませんでした。文は送っていません。チャットのフォルダを見てから、送ってください。"
			}) : null
		]
	});
}
// src/SetupPanel.tsx
function W({ project: e, board: t, chats: n }) {
	let [r, i] = u(null), [a, s] = u(null), [c, l] = u(null), [m, h] = u(0);
	return o(() => {
		let n = !0;
		return i(null), s(null), t.setup(e).then((e) => n && i(e), (e) => n && s(_(e).message)), () => {
			n = !1;
		};
	}, [
		t,
		e,
		m
	]), a ? /* @__PURE__ */ f("section", {
		className: "ab-setup",
		"aria-label": "AI-DLC のセットアップ",
		children: /* @__PURE__ */ p("p", {
			role: "alert",
			children: ["セットアップの状態を読めませんでした。", a]
		})
	}) : /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p(X, {
		state: r,
		children: [
			r && c ? /* @__PURE__ */ f(I, { done: c }) : null,
			r?.installed ? /* @__PURE__ */ f(B, {
				project: e,
				board: t,
				state: r,
				onChanged: i
			}) : null,
			r?.installed === !1 && r.cli.found ? /* @__PURE__ */ f(P, {
				project: e,
				board: t,
				state: r,
				onDone: (e) => {
					l(e), e && i(e.state);
				},
				onStale: () => h((e) => e + 1)
			}) : null
		]
	}), r?.installed && n ? /* @__PURE__ */ f(U, {
		project: e,
		chats: n
	}) : null] });
}
var G = {
	deciding: "決める",
	reviewing: "レビューする",
	"writing-up": "まとめる"
}, K = {
	project: "チームの設定",
	local: "自分だけの設定",
	global: "この機械の設定"
}, q = {
	version: "ツールの版",
	flags: "スコープ",
	models: "モデルの決まり"
}, J = "読めませんでした", Y = "決めていません";
function X({ state: e, children: n }) {
	if (e === null) return /* @__PURE__ */ f("section", {
		className: "ab-setup",
		"aria-label": "AI-DLC のセットアップ",
		children: /* @__PURE__ */ f("p", {
			className: "ab-muted",
			children: "セットアップの状態を読んでいます…"
		})
	});
	let r = (t) => e.problems.includes(t), i = K[e.scope.source], a = e.scope.value ? `${e.scope.value}${i ? `（${i}）` : ""}` : Y;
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
						children: [/* @__PURE__ */ f("dt", { children: "スコープ" }), /* @__PURE__ */ f("dd", { children: r("flags") ? J : a })]
					}), /* @__PURE__ */ p("div", {
						className: "ab-fact",
						children: [/* @__PURE__ */ f("dt", { children: "モデルの決まり" }), /* @__PURE__ */ f("dd", { children: r("models") ? J : e.models.preset ?? Y })]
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
				children: [e.installed === null ? "このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。" : null, e.problems.length > 0 ? `aidlc から読めなかったもの: ${e.problems.map((e) => q[e] ?? e).join("、")}。` : null]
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
					/* @__PURE__ */ f("td", { children: G[e.group] ?? e.group }),
					/* @__PURE__ */ f("td", { children: e.model === "inherit" ? "チャットと同じ" : e.model }),
					/* @__PURE__ */ f("td", { children: e.effort })
				] }, e.agent)) })]
			})] }) : null,
			n
		]
	});
}
// src/styles.ts
var Z = "\n.ab-page { padding: 0 24px 32px; overflow-y: auto; flex: 1; min-height: 0; color: var(--text); }\n.ab-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 16px; }\n.ab-path { font-family: var(--mono, monospace); font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-grow { flex: 1; min-width: 0; }\n.ab-muted { color: var(--muted); font-size: 13px; }\n.ab-notice { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; margin: 0 0 12px; font-size: 13px; background: var(--bg-elevated); color: var(--text); }\n.ab-notice[data-tone=\"error\"] { border-color: var(--danger); }\n.ab-layout { display: grid; grid-template-columns: minmax(200px, 280px) minmax(0, 1fr); gap: 20px; align-items: start; }\n@media (max-width: 760px) { .ab-layout { grid-template-columns: minmax(0, 1fr); } }\n.ab-files { display: flex; flex-direction: column; gap: 2px; }\n.ab-group { font-size: 11px; color: var(--muted); margin: 12px 0 4px; overflow-wrap: anywhere; }\n.ab-group:first-child { margin-top: 0; }\n.ab-file { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 7px 10px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }\n.ab-file:hover { background: var(--bg-hover); color: var(--text); }\n.ab-file[aria-current=\"true\"] { background: var(--accent-subtle); color: var(--text-strong); border-color: var(--border); }\n.ab-file-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }\n.ab-file-sub { display: block; font-size: 11px; color: var(--muted); }\n.ab-cards { display: flex; flex-direction: column; gap: 14px; min-width: 0; }\n.ab-card { border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; background: var(--card); color: var(--card-fg, var(--text)); min-width: 0; }\n.ab-card[data-open=\"true\"] { border-color: var(--accent); }\n.ab-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-bottom: 6px; }\n.ab-id { font-family: var(--mono, monospace); font-size: 12px; color: var(--muted); }\n.ab-title { font-size: 15px; font-weight: 600; margin: 0 0 8px; color: var(--text-strong, var(--text)); overflow-wrap: anywhere; }\n.ab-context { font-size: 13px; margin-bottom: 10px; overflow-wrap: anywhere; }\n.ab-options { border: 0; padding: 0; margin: 0; min-width: 0; display: flex; flex-direction: column; gap: 6px; }\n.ab-option { display: grid; grid-template-columns: auto auto minmax(0, 1fr); gap: 4px 8px; align-items: baseline; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer; background: var(--bg-elevated); color: var(--text); }\n.ab-option:hover { background: var(--bg-hover); color: var(--text); }\n.ab-option[data-picked=\"true\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-key { font-family: var(--mono, monospace); font-size: 12px; font-weight: 600; color: var(--muted); }\n.ab-text { font-size: 14px; overflow-wrap: anywhere; }\n.ab-detail { grid-column: 3; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-note { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; font-size: 12px; color: var(--muted); }\n.ab-note input { width: 100%; box-sizing: border-box; padding: 7px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; }\n.ab-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }\n.ab-answer { font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; padding: 8px 10px; border-radius: 8px; background: var(--bg-elevated); color: var(--text); }\n.ab-warn { color: var(--danger); font-size: 13px; }\n.ab-setup { border: 1px solid var(--border); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; background: var(--card); color: var(--card-fg, var(--text)); }\n.ab-facts { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0; }\n.ab-fact { display: flex; align-items: baseline; gap: 8px; margin: 0; }\n.ab-fact dt { font-size: 12px; color: var(--muted); }\n.ab-fact dd { margin: 0; font-size: 14px; }\n.ab-setup p { margin: 8px 0 0; font-size: 13px; }\n.ab-setup details { margin-top: 8px; font-size: 13px; }\n.ab-setup summary { cursor: pointer; color: var(--muted); }\n.ab-table { border-collapse: collapse; margin-top: 8px; font-size: 13px; }\n.ab-table th, .ab-table td { text-align: left; padding: 4px 16px 4px 0; border-bottom: 1px solid var(--border); }\n.ab-table th { font-weight: 500; color: var(--muted); font-size: 12px; }\n.ab-choices fieldset { border: 0; padding: 0; margin: 12px 0 0; min-width: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 6px; }\n.ab-choices legend { padding: 0; margin-bottom: 6px; font-size: 12px; color: var(--muted); }\n.ab-choice { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 8px; align-items: baseline; padding: 6px 10px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer; background: var(--bg-elevated); color: var(--text); }\n.ab-choice:hover { background: var(--bg-hover); color: var(--text); }\n.ab-choice[data-picked=\"true\"] { border-color: var(--accent); background: var(--accent-subtle); color: var(--text-strong, var(--text)); }\n.ab-choice-name { font-family: var(--mono, monospace); font-size: 13px; }\n.ab-choice-about { grid-column: 2; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n.ab-ok { color: var(--ok, var(--text)); font-size: 13px; }\n.ab-install { margin-top: 4px; }\n.ab-plan { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; margin-top: 12px; background: var(--bg-elevated); color: var(--text); }\n.ab-plan > :first-child { margin-top: 0; }\n.ab-plan .ab-facts { margin-top: 8px; }\n.ab-paths { margin: 6px 0 0; padding-left: 20px; font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }\n.ab-said { font-family: var(--mono, monospace); font-size: 12px; overflow-wrap: anywhere; }\n.ab-start { border: 1px solid var(--border); border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; background: var(--card); color: var(--card-fg, var(--text)); display: flex; flex-direction: column; gap: 6px; }\n.ab-start label { font-size: 12px; color: var(--muted); }\n.ab-start textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; resize: vertical; }\n.ab-start .ab-foot { margin-top: 4px; }\n.ab-start p { margin: 4px 0 0; }\n.ab-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }\n", Q = "aidlc-board:project";
function $(t) {
	return e[t];
}
function te() {
	try {
		return window.localStorage.getItem(Q) ?? "";
	} catch {
		return "";
	}
}
function ne() {
	let t = e.useAppApi(), r = c(() => h(t), [t]), [a, o] = u(te), [s, m] = u(!1), [g, _] = u(""), v = l(null), y = $("useChatLauncher")?.().openChat, b = c(() => y ? x(t, y) : null, [t, y]), S = ($("APP_SDK_LEVEL") ?? 0) >= 7 ? $("ProjectPicker") : void 0, C = (e) => {
		o(e), m(!1);
		try {
			window.localStorage.setItem(Q, e);
		} catch {}
	};
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ f("style", { children: Z }),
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
				}), S ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f(n, {
					ref: v,
					onClick: () => m(!0),
					children: "プロジェクトを選ぶ"
				}), /* @__PURE__ */ f(S, {
					open: s,
					onOpenChange: m,
					anchorRef: v,
					startPath: a,
					onSelect: C
				})] }) : /* @__PURE__ */ p("form", {
					className: "ab-bar",
					onSubmit: (e) => {
						e.preventDefault(), g.trim() && C(g.trim());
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
			}), a ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f(W, {
				project: a,
				board: r,
				chats: b
			}, `setup:${a}`), /* @__PURE__ */ f(A, {
				project: a,
				board: r
			}, a)] }) : null]
		})
	] });
}
export { ne as default };
