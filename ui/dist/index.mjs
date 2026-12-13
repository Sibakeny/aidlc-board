import { jsxs as t, Fragment as i, jsx as e } from "react/jsx-runtime";
import { useAppApi as d } from "@kirocrew/app-sdk";
import { PageHeader as l, StatCard as o, Card as s, CardTitle as c } from "@kirocrew/app-sdk/ui";
import { useState as m, useEffect as n } from "react";
function g() {
  d();
  const [r, a] = m(!0);
  return n(() => {
    a(!1);
  }, []), /* @__PURE__ */ t(i, { children: [
    /* @__PURE__ */ e(l, { title: "Aidlc Board", subtitle: "A Kiro Crew app: Aidlc Board" }),
    /* @__PURE__ */ t("div", { className: "px-6 pb-8 overflow-y-auto flex-1 min-h-0", children: [
      /* @__PURE__ */ e("div", { className: "grid gap-3.5 grid-cols-[repeat(auto-fit,minmax(150px,1fr))] mb-6", children: /* @__PURE__ */ e(o, { label: "Status", value: "OK", accent: !0 }) }),
      /* @__PURE__ */ t(s, { children: [
        /* @__PURE__ */ e(c, { children: "Overview" }),
        r ? /* @__PURE__ */ e("p", { className: "text-sm text-muted", children: "Loading…" }) : /* @__PURE__ */ e("p", { className: "text-sm text-muted", children: "Your app content goes here." })
      ] })
    ] })
  ] });
}
export {
  g as default
};
