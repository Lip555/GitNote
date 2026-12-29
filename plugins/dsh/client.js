// GitNote DSH 侧栏插件。
// PAGES_URL 必须与实际部署的 GitHub Pages 地址一致（打包脚本会按 --pages-url 重写）。
const PAGES_URL = "https://lip520.github.io/GitNote/";

window.__ModuleLoader__.load({
  id: "dsh-gitnote",
  factory(require) {
    const h = require("react").createElement;
    function Panel() {
      return h(
        "div",
        { style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0, width: "100%" } },
        h(
          "a",
          {
            href: PAGES_URL,
            target: "_blank",
            rel: "noopener noreferrer",
            style: { padding: "6px 14px", fontSize: 12, alignSelf: "flex-end" },
          },
          "在浏览器打开 GitNote ↗",
        ),
        h("iframe", {
          title: "GitNote",
          src: PAGES_URL,
          referrerPolicy: "no-referrer",
          sandbox:
            "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads",
          style: { border: 0, width: "100%", flex: 1, minHeight: "65vh" },
        }),
      );
    }
    function Icon({ size = 16 } = {}) {
      return h(
        "svg",
        { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2 },
        h("path", {
          d: "M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15",
        }),
      );
    }
    return {
      inject: ["slots"],
      apply(ctx) {
        ctx.slots.inject("main", () =>
          ctx.slots.register({ name: "main", key: "gitnote" }, Panel),
        );
        ctx.slots.inject("sidebar.panellist", () =>
          ctx.slots.register(
            { name: "sidebar.panellist", id: "gitnote", order: 22, label: "GitNote" },
            Icon,
          ),
        );
      },
    };
  },
});
